import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { OrnamentDisplayItem } from './config';

export type EasterEggKind = 'tree-shake' | 'star-sparkle' | 'star-wish' | 'globe-shake' | 'gift-fortune' | 'snowman-found';

export interface SnowGlobeOptions {
  canvas: HTMLCanvasElement;
  initialOrnaments: OrnamentDisplayItem[];
  pedestalText: string;
  onSelectOrnament: (index: number) => void;
  onMoveOrnament: (id: string, slotAngle: number, slotY: number, slotRadius: number) => void;
  onTapPedestal: () => void;
  onEasterEgg: (kind: EasterEggKind) => void;
  onReady: () => void;
  onError: (message: string) => void;
}

interface SnowData {
  baseSpeed: Float32Array;
  phases: Float32Array;
  swirlRadius: Float32Array;
}

interface PopInEntry {
  obj: THREE.Object3D;
  progress: number;
}

const DEFAULT_CAMERA_POS = new THREE.Vector3(0, 1.62, 9.65);
const DEFAULT_TARGET = new THREE.Vector3(0, 0.78, 0);
const GLOBE_RADIUS = 2.52;
const GLOBE_CENTER_Y = 0.88;

export class SnowGlobeScene {
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls | null = null;
  private animFrameId = 0;
  private clock = new THREE.Clock();

  private treePivot = new THREE.Group();
  private ornamentsGroup = new THREE.Group();
  private glassGroup = new THREE.Group();

  private pickableOrnaments: THREE.Object3D[] = [];
  private ornamentGroupsById = new Map<string, THREE.Group>();
  private treeHitMeshes: THREE.Object3D[] = [];
  private treeDragSurface: THREE.Mesh | null = null;
  private starHitMesh: THREE.Object3D | null = null;
  private pedestalHitMesh: THREE.Object3D | null = null;
  private giftHitMeshes: THREE.Object3D[] = [];
  private snowmanGroup: THREE.Group | null = null;
  private snowmanHitMeshes: THREE.Object3D[] = [];
  private lanternCores: THREE.MeshStandardMaterial[] = [];
  private plaqueMat: THREE.MeshStandardMaterial | null = null;

  // Lighting refs for Candlelight Night Mode
  private hemiLight: THREE.HemisphereLight | null = null;
  private keyLight: THREE.DirectionalLight | null = null;
  private fillLight: THREE.DirectionalLight | null = null;
  private candlelight = false;

  // Easter egg animations (gift lid open + jump, snowman spin-hop + wave, shooting star shower, 3D burst particles, star shockwave)
  private bounceTargets: { obj: THREE.Object3D; baseY: number; progress: number; height: number; spin?: boolean }[] = [];
  private giftLidAnims: { lidPivot: THREE.Group; progress: number }[] = [];
  private snowmanArms: { left: THREE.Mesh; right: THREE.Mesh } | null = null;
  private snowmanWaveProgress = -1;
  private starSpinProgress = -1;
  private starRingMesh: THREE.Mesh | null = null;
  private starRingProgress = -1;
  private meteors: { mesh: THREE.Mesh; start: THREE.Vector3; end: THREE.Vector3; progress: number; delay: number }[] = [];
  private burstParticles: {
    points: THREE.Points;
    velocities: Float32Array;
    age: number;
    maxAge: number;
    gravity: number;
  }[] = [];
  private starHoldTimer = 0;
  private starHoldTriggered = false;
  private ornamentIds = new Set<string>();
  private popInQueue: PopInEntry[] = [];

  private dragCandidate: { id: string; group: THREE.Group } | null = null;
  private isDraggingOrnament = false;
  private dragLatestSlot: { slotAngle: number; slotY: number; slotRadius: number } | null = null;
  private placingOrnamentId: string | null = null;
  private autoOrbitBeforePlacing = false;

  private berryDots: THREE.Mesh[] = [];
  private swayingOrnaments: { group: THREE.Group; baseRotZ: number; phase: number }[] = [];
  private causticsMesh: THREE.Mesh | null = null;
  private causticsMat: THREE.ShaderMaterial | null = null;
  private introProgress = 0;
  private starGroup: THREE.Group | null = null;
  private starHalo: THREE.Sprite | null = null;
  private starPointLight: THREE.PointLight | null = null;
  private starWaveTime = -10;

  // 2nd-order spring wobble physics
  private wobbleX = 0;
  private wobbleZ = 0;
  private wobbleVelX = 0;
  private wobbleVelZ = 0;

  // Delicate GLSL snow shader
  private snowPoints: THREE.Points | null = null;
  private snowMaterial: THREE.ShaderMaterial | null = null;
  private snowData: SnowData | null = null;
  private snowBurst = 0;

  private autoOrbit = true;
  private glassVisible = true;
  private reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private isResettingCamera = false;
  private resetProgress = 0;
  private resetStartPos = new THREE.Vector3();
  private resetStartTarget = new THREE.Vector3();

  private pointerDownPos = { x: 0, y: 0 };
  private pointerDownId: number | null = null;
  private isMultiTouch = false;
  private lastPedestalTap = 0;
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private resizeObserver: ResizeObserver | null = null;
  private disposed = false;

  private goldRimMat!: THREE.MeshStandardMaterial;
  private backPlateMat!: THREE.MeshStandardMaterial;
  private bowMat!: THREE.MeshStandardMaterial;
  private creamPaperMat!: THREE.MeshStandardMaterial;

  constructor(private readonly opts: SnowGlobeOptions) {
    this.camera = new THREE.PerspectiveCamera(36, 1, 0.1, 50);
    this.camera.position.copy(DEFAULT_CAMERA_POS);
    this.init();
  }

  private init(): void {
    try {
      const renderer = new THREE.WebGLRenderer({
        canvas: this.opts.canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer = renderer;

      this.opts.canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        this.opts.onError('WebGL context was lost. Please reload the page.');
      });
    } catch {
      this.opts.onError('WebGL is not supported on this device.');
      return;
    }

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = envTex;
    this.scene.environmentIntensity = 0.48;
    pmrem.dispose();

    this.goldRimMat = new THREE.MeshStandardMaterial({
      color: 0xe8c77f,
      metalness: 0.78,
      roughness: 0.24,
    });
    this.backPlateMat = new THREE.MeshStandardMaterial({
      color: 0xc9a562,
      metalness: 0.7,
      roughness: 0.34,
    });
    this.bowMat = new THREE.MeshStandardMaterial({
      color: 0x991f38,
      roughness: 0.56,
      metalness: 0.06,
    });
    this.creamPaperMat = new THREE.MeshStandardMaterial({
      color: 0xfdf8ec,
      roughness: 0.85,
      metalness: 0.01,
    });

    this.treePivot.position.y = -0.84;
    this.treePivot.add(this.ornamentsGroup);
    this.scene.add(this.treePivot);
    this.scene.add(this.glassGroup);

    this.setupLights();
    this.buildBaseAndTreeSkirt();
    this.buildHandcraftedFeltTree();
    this.buildStorybookCharmsAndBaubles();
    this.buildPatternedGifts();
    this.opts.initialOrnaments.forEach((item, idx) => this.mountOrnament(item, idx, false));
    this.buildCinematicSnow();
    this.buildGlassDome();
    this.setupControls();
    this.setupInteraction();
    this.handleResize();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    if (this.opts.canvas.parentElement) {
      this.resizeObserver.observe(this.opts.canvas.parentElement);
    }

    this.opts.onReady();
    this.animate();
  }

  private setupLights(): void {
    this.hemiLight = new THREE.HemisphereLight(0xfff6e8, 0x3b1521, 1.12);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff1d6, 1.65);
    this.keyLight.position.set(4.2, 6.2, 5.4);
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(0xe4eff2, 0.82);
    this.fillLight.position.set(-4.8, 3.4, 2.2);
    this.scene.add(this.fillLight);

    const backRim = new THREE.DirectionalLight(0xffdfb0, 0.95);
    backRim.position.set(-1.0, 4.2, -5.6);
    this.scene.add(backRim);

    this.starPointLight = new THREE.PointLight(0xffde88, 1.35, 5.4, 1.5);
    this.starPointLight.position.set(0, 2.28, 0);
    this.scene.add(this.starPointLight);

    // Expanding golden shockwave ring for star tap
    this.starRingMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.18, 0.28, 36),
      new THREE.MeshBasicMaterial({
        color: 0xffe699,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.starRingMesh.position.set(0, 2.9, 0);
    this.starRingMesh.visible = false;
    this.scene.add(this.starRingMesh);
  }

  private spawnBurstParticles(
    worldPos: THREE.Vector3,
    palette: number[],
    count: number,
    upwardBias: number,
    speed: number,
    size: number,
  ): void {
    if (this.reducedMotion) return;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    const col = new THREE.Color();

    for (let i = 0; i < count; i++) {
      positions[i * 3] = worldPos.x + (Math.random() - 0.5) * 0.12;
      positions[i * 3 + 1] = worldPos.y + (Math.random() - 0.5) * 0.12;
      positions[i * 3 + 2] = worldPos.z + (Math.random() - 0.5) * 0.12;

      const theta = Math.random() * Math.PI * 2;
      const spread = (0.35 + Math.random() * 0.65) * speed;
      velocities[i * 3] = Math.cos(theta) * spread;
      velocities[i * 3 + 1] = (upwardBias + Math.random() * 0.9) * speed;
      velocities[i * 3 + 2] = Math.sin(theta) * spread;

      col.setHex(palette[i % palette.length]);
      colors[i * 3] = col.r;
      colors[i * 3 + 1] = col.g;
      colors[i * 3 + 2] = col.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size,
      vertexColors: true,
      transparent: true,
      opacity: 1,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    const points = new THREE.Points(geo, mat);
    points.renderOrder = 8;
    this.scene.add(points);
    this.burstParticles.push({ points, velocities, age: 0, maxAge: 1.45, gravity: 2.3 });
  }

  private launchMeteorShower(): void {
    if (this.reducedMotion) return;
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xfff0b8 : 0xffd578,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.78, 8), mat);
      const start = new THREE.Vector3(-2.6 - Math.random() * 1.2, 2.2 + Math.random() * 1.4, -1.5 - Math.random() * 0.8);
      const end = new THREE.Vector3(2.4 + Math.random() * 1.0, 0.5 + Math.random() * 1.1, -1.3 - Math.random() * 0.6);
      const dir = end.clone().sub(start).normalize();
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      mesh.visible = false;
      this.scene.add(mesh);
      this.meteors.push({ mesh, start, end, progress: 0, delay: i * 0.16 });
    }
  }

  public setCandlelightMode(enabled: boolean): void {
    this.candlelight = enabled;
    if (this.hemiLight) this.hemiLight.intensity = enabled ? 0.36 : 1.12;
    if (this.keyLight) this.keyLight.intensity = enabled ? 0.48 : 1.65;
    if (this.fillLight) this.fillLight.intensity = enabled ? 0.25 : 0.82;
    if (this.renderer) this.renderer.toneMappingExposure = enabled ? 1.02 : 1.15;
    for (const mat of this.lanternCores) {
      mat.emissiveIntensity = enabled ? 2.4 : 1.05;
    }
  }

  public getCandlelightMode(): boolean {
    return this.candlelight;
  }

  private buildBaseAndTreeSkirt(): void {
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xdcb872,
      metalness: 0.78,
      roughness: 0.28,
    });
    const darkGoldMat = new THREE.MeshStandardMaterial({
      color: 0x9b773c,
      metalness: 0.72,
      roughness: 0.36,
    });

    const profile: THREE.Vector2[] = [
      new THREE.Vector2(0.0, -1.68),
      new THREE.Vector2(1.66, -1.68),
      new THREE.Vector2(1.70, -1.56),
      new THREE.Vector2(1.58, -1.48),
      new THREE.Vector2(1.48, -1.20),
      new THREE.Vector2(1.40, -1.04),
      new THREE.Vector2(1.46, -0.96),
      new THREE.Vector2(1.36, -0.88),
      new THREE.Vector2(0.0, -0.88),
    ];
    const baseMesh = new THREE.Mesh(new THREE.LatheGeometry(profile, 64), goldMat);
    this.pedestalHitMesh = baseMesh;
    this.scene.add(baseMesh);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.50, 0.026, 16, 64), darkGoldMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -1.46;
    this.scene.add(ring);

    // Engraved pedestal plaque (supports custom prefix like "XXX2026")
    this.plaqueMat = new THREE.MeshStandardMaterial({
      map: this.createYearPlaqueTexture(this.opts.pedestalText),
      metalness: 0.55,
      roughness: 0.32,
    });
    const plaque = new THREE.Mesh(
      new THREE.CylinderGeometry(1.495, 1.54, 0.32, 32, 1, true, -0.44, 0.88),
      this.plaqueMat,
    );
    plaque.position.y = -1.26;
    this.scene.add(plaque);

    // Soft snow bed inside bottom of globe
    const floor = new THREE.Mesh(
      new THREE.SphereGeometry(1.68, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.42),
      new THREE.MeshStandardMaterial({ color: 0xfbf7ee, roughness: 0.88, metalness: 0.01 }),
    );
    floor.scale.set(1, 0.3, 1);
    floor.position.y = -1.02;
    this.scene.add(floor);

    // Golden starry tree skirt mat (matching reference photo's warm golden mat!)
    const matTex = this.createGoldenMatTexture();
    const treeMat = new THREE.Mesh(
      new THREE.CylinderGeometry(1.22, 1.24, 0.03, 48),
      new THREE.MeshStandardMaterial({ map: matTex, roughness: 0.84, metalness: 0.08 }),
    );
    treeMat.position.y = -0.83;
    this.scene.add(treeMat);

    // Subtle glass caustics ring cast onto the snow floor & golden mat (Motion Prompt #260 Caustics)
    this.causticsMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 } },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          vec2 p = (vUv - 0.5) * 2.0;
          float r = length(p);
          if (r > 1.0 || r < 0.35) discard;
          float angle = atan(p.y, p.x);
          float wave1 = sin(angle * 7.0 + uTime * 0.9 + r * 6.0);
          float wave2 = cos(angle * 5.0 - uTime * 0.7 + r * 9.0);
          float caustic = smoothstep(0.25, 0.95, (wave1 + wave2) * 0.5 + 0.5);
          float ringMask = smoothstep(0.35, 0.65, r) * smoothstep(1.0, 0.72, r);
          gl_FragColor = vec4(1.0, 0.92, 0.72, caustic * ringMask * 0.16);
        }
      `,
    });
    this.causticsMesh = new THREE.Mesh(new THREE.CircleGeometry(1.56, 48), this.causticsMat);
    this.causticsMesh.rotation.x = -Math.PI / 2;
    this.causticsMesh.position.y = -0.805;
    this.causticsMesh.renderOrder = 3;
    this.scene.add(this.causticsMesh);
  }

  public setPedestalText(text: string): void {
    if (!this.plaqueMat) return;
    const oldMap = this.plaqueMat.map;
    this.plaqueMat.map = this.createYearPlaqueTexture(text);
    this.plaqueMat.needsUpdate = true;
    oldMap?.dispose();
  }

  private createYearPlaqueTexture(label: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 640, 128);
    grad.addColorStop(0, '#c8a35f');
    grad.addColorStop(0.5, '#f0d6a0');
    grad.addColorStop(1, '#b68e4a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 640, 128);

    ctx.strokeStyle = 'rgba(58, 38, 14, 0.42)';
    ctx.lineWidth = 3;
    ctx.strokeRect(12, 12, 616, 104);

    const display = `✦  ${label.trim() || '2026'}  ✦`;
    let fontSize = 42;
    ctx.fillStyle = '#33200c';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    do {
      ctx.font = `600 ${fontSize}px Georgia, "Songti SC", serif`;
      if (ctx.measureText(display).width <= 560 || fontSize <= 22) break;
      fontSize -= 2;
    } while (fontSize > 22);
    ctx.fillText(display, 320, 66);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createGoldenMatTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(256, 256, 30, 256, 256, 256);
    g.addColorStop(0, '#eab949');
    g.addColorStop(0.84, '#dda73b');
    g.addColorStop(1, '#f3d16e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 512);

    // Draw crisp 5-point stars around the golden mat (matching reference photo!)
    const drawStar = (cx: number, cy: number, rOut: number, rIn: number) => {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? rOut : rIn;
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
    };

    ctx.fillStyle = 'rgba(176, 120, 22, 0.36)';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r = 186 + (i % 2) * 28;
      drawStar(256 + Math.cos(a) * r, 256 + Math.sin(a) * r, 14, 6);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /**
   * Generates a 1024x1024 hand-painted matte felt texture with fine wool grain
   * and organic dark-green pine needle hatch marks (matching the reference illustration).
   */
  private createHandPaintedFeltTexture(baseHex: string, darkHex: string): THREE.CanvasTexture {
    const size = 512;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;

    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, darkHex);
    grad.addColorStop(0.28, baseHex);
    grad.addColorStop(0.85, baseHex);
    grad.addColorStop(1, '#3b6d46');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 3200; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255, 248, 224, 0.048)' : 'rgba(14, 34, 20, 0.068)';
      ctx.fillRect(x, y, 2, 2);
    }

    ctx.strokeStyle = 'rgba(18, 42, 24, 0.42)';
    ctx.lineCap = 'round';
    for (let i = 0; i < 280; i++) {
      const x = Math.random() * size;
      const y = 45 + Math.random() * (size - 60);
      const len = 7 + Math.random() * 10;
      const lean = (Math.random() - 0.5) * 5;
      ctx.lineWidth = 1.1 + Math.random() * 1.0;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + lean * 0.5, y + len * 0.5, x + lean, y + len);
      ctx.stroke();
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  }

  private createWoolBumpTexture(): THREE.CanvasTexture {
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 4500; i++) {
      const v = 90 + Math.floor(Math.random() * 80);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  /**
   * Creates a thick, organically draped scalloped felt skirt geometry
   * with smooth sinusoidal hem waves and rounded felt rim thickness.
   */
  private createWavyFeltSkirtGeometry(
    topR: number,
    bottomR: number,
    height: number,
    waveCount: number,
    waveAmpY: number,
    waveAmpR: number,
    phase: number,
    thickness: number,
  ): THREE.BufferGeometry {
    const radialSegs = 12;
    const angularSegs = 72;

    // Build top surface + bottom surface + hem rim stitch
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const evalPoint = (u: number, theta: number, isBottom: boolean): THREE.Vector3 => {
      const waveInfluence = Math.pow(u, 1.75);
      const primaryWave = Math.sin(theta * waveCount + phase);
      const secondaryWave = 0.24 * Math.cos(theta * (waveCount + 1) - phase * 0.7);
      const w = primaryWave + secondaryWave;

      // Bell flare curve (gently concave like draped felt)
      const rBase = THREE.MathUtils.lerp(topR, bottomR, Math.pow(u, 1.08));
      const r = rBase + w * waveAmpR * waveInfluence;
      let y = height * (1 - Math.pow(u, 0.94)) + w * waveAmpY * waveInfluence;

      // Soft tucked underside thickness
      if (isBottom) {
        const edgeRound = Math.sin(u * Math.PI * 0.5);
        y -= thickness * (0.45 + 0.55 * edgeRound);
        const rIn = Math.max(0.01, r - thickness * 0.35 * edgeRound);
        return new THREE.Vector3(Math.cos(theta) * rIn, y, Math.sin(theta) * rIn);
      }
      return new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r);
    };

    const ringStride = angularSegs + 1;

    // Top surface vertices
    for (let ir = 0; ir <= radialSegs; ir++) {
      const u = ir / radialSegs;
      for (let ia = 0; ia <= angularSegs; ia++) {
        const v = ia / angularSegs;
        const theta = v * Math.PI * 2;
        const p = evalPoint(u, theta, false);
        positions.push(p.x, p.y, p.z);
        uvs.push(v * 2, u);
      }
    }

    const bottomOffset = (radialSegs + 1) * ringStride;
    // Bottom surface vertices
    for (let ir = 0; ir <= radialSegs; ir++) {
      const u = ir / radialSegs;
      for (let ia = 0; ia <= angularSegs; ia++) {
        const v = ia / angularSegs;
        const theta = v * Math.PI * 2;
        const p = evalPoint(u, theta, true);
        positions.push(p.x, p.y, p.z);
        uvs.push(v * 2, u);
      }
    }

    // Top faces
    for (let ir = 0; ir < radialSegs; ir++) {
      for (let ia = 0; ia < angularSegs; ia++) {
        const a = ir * ringStride + ia;
        const b = a + 1;
        const c = (ir + 1) * ringStride + ia;
        const d = c + 1;
        indices.push(a, b, d, a, d, c);
      }
    }

    // Bottom faces (reversed winding)
    for (let ir = 0; ir < radialSegs; ir++) {
      for (let ia = 0; ia < angularSegs; ia++) {
        const a = bottomOffset + ir * ringStride + ia;
        const b = a + 1;
        const c = bottomOffset + (ir + 1) * ringStride + ia;
        const d = c + 1;
        indices.push(a, d, b, a, c, d);
      }
    }

    // Stitch outer hem edge (ir === radialSegs) to give thick sculpted felt rim
    const topHemStart = radialSegs * ringStride;
    const botHemStart = bottomOffset + radialSegs * ringStride;
    for (let ia = 0; ia < angularSegs; ia++) {
      const t0 = topHemStart + ia;
      const t1 = t0 + 1;
      const b0 = botHemStart + ia;
      const b1 = b0 + 1;
      indices.push(t0, t1, b1, t0, b1, b0);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }

  private buildHandcraftedFeltTree(): void {
    // Tall dark ribbed wood trunk (clearly exposed beneath bottom felt skirt!)
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.21, 3.28, 22),
      new THREE.MeshStandardMaterial({ color: 0x3b2216, roughness: 0.92, metalness: 0.02 }),
    );
    trunk.position.y = 1.64;
    this.treePivot.add(trunk);

    // Invisible conical drag-surface collider for smooth 3D repositioning of user's own ornaments
    const dragSurfaceGeo = new THREE.ConeGeometry(1.40, 2.86, 36, 1, true);
    const dragSurfaceMat = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });
    this.treeDragSurface = new THREE.Mesh(dragSurfaceGeo, dragSurfaceMat);
    this.treeDragSurface.position.y = 2.15;
    this.treePivot.add(this.treeDragSurface);

    const feltTexA = this.createHandPaintedFeltTexture('#2e603d', '#1c3e26');
    const feltTexB = this.createHandPaintedFeltTexture('#346843', '#20452b');
    const feltBump = this.createWoolBumpTexture();

    const feltMatA = new THREE.MeshStandardMaterial({
      map: feltTexA,
      bumpMap: feltBump,
      bumpScale: 0.018,
      roughness: 0.94,
      metalness: 0.01,
    });
    const feltMatB = new THREE.MeshStandardMaterial({
      map: feltTexB,
      bumpMap: feltBump,
      bumpScale: 0.018,
      roughness: 0.92,
      metalness: 0.01,
    });

    // 6 taller, grander, gracefully spaced wavy felt skirts — ZERO overlap, proud exposed trunk!
    const skirts = [
      { y: 0.80, topR: 0.42, botR: 1.32, h: 0.36, waves: 7, ampY: 0.048, ampR: 0.088, phase: 0.2, thick: 0.042 },
      { y: 1.26, topR: 0.35, botR: 1.12, h: 0.35, waves: 7, ampY: 0.044, ampR: 0.080, phase: 1.1, thick: 0.040 },
      { y: 1.71, topR: 0.28, botR: 0.94, h: 0.34, waves: 6, ampY: 0.040, ampR: 0.072, phase: 2.0, thick: 0.038 },
      { y: 2.15, topR: 0.22, botR: 0.76, h: 0.33, waves: 6, ampY: 0.036, ampR: 0.064, phase: 0.6, thick: 0.036 },
      { y: 2.57, topR: 0.15, botR: 0.58, h: 0.32, waves: 5, ampY: 0.032, ampR: 0.056, phase: 1.7, thick: 0.034 },
      { y: 2.97, topR: 0.012, botR: 0.39, h: 0.58, waves: 5, ampY: 0.026, ampR: 0.042, phase: 0.9, thick: 0.030 },
    ];

    const berryGeo = new THREE.SphereGeometry(0.033, 12, 12);

    skirts.forEach((s, idx) => {
      const geo = this.createWavyFeltSkirtGeometry(
        s.topR,
        s.botR,
        s.h,
        s.waves,
        s.ampY,
        s.ampR,
        s.phase,
        s.thick,
      );
      const mesh = new THREE.Mesh(geo, idx % 2 === 0 ? feltMatA : feltMatB);
      mesh.position.y = s.y;
      this.treePivot.add(mesh);
      this.treeHitMeshes.push(mesh);

      const dotCount = Math.max(5, s.waves + 1);
      for (let i = 0; i < dotCount; i++) {
        const theta = (i / dotCount) * Math.PI * 2 + s.phase * 0.5 + 0.3;
        const u = 0.66 + (i % 2) * 0.14;
        const r = THREE.MathUtils.lerp(s.topR, s.botR, u) + 0.025;
        const y = s.y + s.h * (1 - u) + 0.026;
        const berryMat = new THREE.MeshStandardMaterial({
          color: 0xf4c85b,
          emissive: 0xe3a83b,
          emissiveIntensity: 0.65,
          roughness: 0.42,
          metalness: 0.18,
        });
        const dot = new THREE.Mesh(berryGeo, berryMat);
        dot.position.set(Math.cos(theta) * r, y, Math.sin(theta) * r);
        dot.userData.phase = idx * 1.1 + i * 0.7;
        dot.userData.t = idx / (skirts.length - 1);
        this.berryDots.push(dot);
        this.treePivot.add(dot);
      }
    });

    // Matte Golden Star Topper with Cream Inner Star Cut-Out
    this.starGroup = new THREE.Group();
    this.starGroup.position.y = 3.74;

    const pin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.016, 0.24, 10),
      this.goldRimMat,
    );
    pin.position.y = -0.14;
    this.starGroup.add(pin);

    const outerStarGeo = this.createFlatStarGeometry(0.25, 0.105, 0.044);
    const outerStarMat = new THREE.MeshStandardMaterial({
      color: 0xf5d678,
      emissive: 0xd9a13a,
      emissiveIntensity: 0.45,
      roughness: 0.46,
      metalness: 0.28,
    });
    const outerStar = new THREE.Mesh(outerStarGeo, outerStarMat);
    this.starHitMesh = outerStar;
    this.starGroup.add(outerStar);

    // Cream white inner star on both front and back faces
    const innerStarGeo = this.createFlatStarGeometry(0.088, 0.038, 0.052);
    const innerStar = new THREE.Mesh(innerStarGeo, this.creamPaperMat);
    this.starGroup.add(innerStar);

    const haloTex = this.createGlowSpriteTexture('#ffeaa8');
    this.starHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: haloTex,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.starHalo.scale.set(0.92, 0.92, 1);
    this.starGroup.add(this.starHalo);

    this.treePivot.add(this.starGroup);
  }

  private createFlatStarGeometry(outerR: number, innerR: number, depth: number): THREE.ExtrudeGeometry {
    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.01,
      bevelSegments: 2,
    });
    geo.center();
    return geo;
  }

  private buildStorybookCharmsAndBaubles(): void {
    // Matte pastel baubles matching the reference photo
    const baubleSpecs = [
      { angle: -0.95, y: 1.88, r: 0.70, color: 0x4b749c, size: 0.082 },
      { angle: 0.85, y: 1.86, r: 0.72, color: 0xc5dde2, size: 0.092 },
      { angle: 1.25, y: 1.84, r: 0.74, color: 0xd95042, size: 0.080 },
      { angle: 0.02, y: 1.56, r: 0.84, color: 0xf2ce6e, size: 0.088 },
      { angle: -1.05, y: 1.14, r: 0.98, color: 0xc5dde2, size: 0.090 },
      { angle: 2.95, y: 1.50, r: 0.84, color: 0xd95042, size: 0.085 },
      { angle: -2.85, y: 1.14, r: 1.00, color: 0xf2ce6e, size: 0.086 },
      { angle: 0.88, y: 0.76, r: 1.14, color: 0x4b749c, size: 0.084 },
      { angle: -1.35, y: 0.72, r: 1.16, color: 0xf2ce6e, size: 0.082 },
      { angle: 2.15, y: 0.78, r: 1.12, color: 0xc5dde2, size: 0.088 },
    ];

    const capGeo = new THREE.CylinderGeometry(0.022, 0.026, 0.024, 12);
    for (const b of baubleSpecs) {
      const grp = new THREE.Group();
      const sphere = new THREE.Mesh(
        new THREE.SphereGeometry(b.size, 20, 20),
        new THREE.MeshStandardMaterial({ color: b.color, roughness: 0.68, metalness: 0.08 }),
      );
      const cap = new THREE.Mesh(capGeo, this.goldRimMat);
      cap.position.y = b.size + 0.008;
      grp.add(sphere, cap);
      grp.position.set(Math.sin(b.angle) * b.r, b.y, Math.cos(b.angle) * b.r);
      this.treePivot.add(grp);
    }

    // --- Reference-Faithful Handcrafted Storybook Charms ---
    // 1. Miniature Santa Figurine (red velvet robe + white beard + gold staff)
    const santa = new THREE.Group();
    const robe = new THREE.Mesh(
      new THREE.ConeGeometry(0.072, 0.16, 16),
      new THREE.MeshStandardMaterial({ color: 0xd6483e, roughness: 0.78 }),
    );
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.04, 14, 14),
      new THREE.MeshStandardMaterial({ color: 0xf8d8be, roughness: 0.75 }),
    );
    head.position.y = 0.095;
    const beard = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.055, 12), this.creamPaperMat);
    beard.rotation.x = Math.PI;
    beard.position.set(0, 0.068, 0.025);
    const hat = new THREE.Mesh(
      new THREE.ConeGeometry(0.042, 0.08, 12),
      new THREE.MeshStandardMaterial({ color: 0xd6483e, roughness: 0.78 }),
    );
    hat.position.y = 0.145;
    santa.add(robe, head, beard, hat);
    santa.position.set(-0.08, 1.92, 0.68);
    this.treePivot.add(santa);

    // 2. Smiling White Ceramic Mug with Cocoa
    const mug = new THREE.Group();
    const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.064, 0.115, 20), this.creamPaperMat);
    const cocoa = new THREE.Mesh(
      new THREE.CircleGeometry(0.062, 16),
      new THREE.MeshStandardMaterial({ color: 0x6b3b24, roughness: 0.5 }),
    );
    cocoa.rotation.x = -Math.PI / 2;
    cocoa.position.y = 0.052;
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.011, 8, 16), this.creamPaperMat);
    handle.position.set(-0.07, 0, 0);
    mug.add(cup, cocoa, handle);
    mug.position.set(-0.18, 1.18, 0.96);
    mug.rotation.y = 0.25;
    this.treePivot.add(mug);

    // 3. Golden Bell with Red Ribbon Tie
    const bell = new THREE.Group();
    const bellBody = new THREE.Mesh(
      new THREE.ConeGeometry(0.078, 0.135, 18, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xe8bc4e, roughness: 0.42, metalness: 0.45, side: THREE.DoubleSide }),
    );
    const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 10), this.goldRimMat);
    clapper.position.y = -0.07;
    const bellBow = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 10), this.bowMat);
    bellBow.position.y = 0.072;
    bell.add(bellBody, clapper, bellBow);
    bell.position.set(-0.96, 1.32, 0.34);
    bell.rotation.z = 0.18;
    this.treePivot.add(bell);

    // 4. Musical Paper Scroll
    const scroll = new THREE.Group();
    const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.145, 0.014), this.creamPaperMat);
    const topRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.125, 12), this.creamPaperMat);
    topRoll.rotation.z = Math.PI / 2;
    topRoll.position.y = 0.072;
    const botRoll = topRoll.clone();
    botRoll.position.y = -0.072;
    scroll.add(sheet, topRoll, botRoll);
    scroll.position.set(0.76, 1.32, 0.66);
    scroll.rotation.y = 0.72;
    this.treePivot.add(scroll);

    // 5. Classical Wooden Violin
    const violin = new THREE.Group();
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x824c2a, roughness: 0.68 });
    const vBot = new THREE.Mesh(new THREE.SphereGeometry(0.056, 14, 14), woodMat);
    vBot.scale.set(1, 1.15, 0.42);
    vBot.position.y = -0.04;
    const vTop = new THREE.Mesh(new THREE.SphereGeometry(0.044, 14, 14), woodMat);
    vTop.scale.set(1, 1.1, 0.42);
    vTop.position.y = 0.032;
    const vNeck = new THREE.Mesh(
      new THREE.CylinderGeometry(0.01, 0.012, 0.12, 8),
      new THREE.MeshStandardMaterial({ color: 0x3b2113, roughness: 0.75 }),
    );
    vNeck.position.y = 0.11;
    violin.add(vBot, vTop, vNeck);
    violin.position.set(-0.62, 0.78, 0.96);
    violin.rotation.y = -0.55;
    this.treePivot.add(violin);

    // 6. Miniature Snowman Globe Charm
    const miniGlobe = new THREE.Group();
    const miniBase = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.075, 0.036, 16), this.creamPaperMat);
    miniBase.position.y = -0.056;
    const miniBody = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 12), this.creamPaperMat);
    miniBody.position.y = -0.015;
    const miniHead = new THREE.Mesh(new THREE.SphereGeometry(0.025, 12, 12), this.creamPaperMat);
    miniHead.position.y = 0.032;
    const miniGlass = new THREE.Mesh(
      new THREE.SphereGeometry(0.084, 18, 16),
      new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.25, roughness: 0.1, depthWrite: false }),
    );
    miniGlobe.add(miniBase, miniBody, miniHead, miniGlass);
    miniGlobe.position.set(-0.36, 1.88, 0.84);
    this.treePivot.add(miniGlobe);

    // 7. Golden Gothic Cathedral (iconic bottom-center charm from reference photo!)
    const cathedral = new THREE.Group();
    const cathMat = new THREE.MeshStandardMaterial({ color: 0xebc35b, roughness: 0.48, metalness: 0.32 });
    const cathBase = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.11, 0.055), cathMat);
    const spireCenter = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.17, 4), cathMat);
    spireCenter.position.y = 0.13;
    const spireL = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.11, 4), cathMat);
    spireL.position.set(-0.075, 0.10, 0);
    const spireR = spireL.clone();
    spireR.position.x = 0.075;
    cathedral.add(cathBase, spireCenter, spireL, spireR);
    cathedral.position.set(0.02, 0.92, 1.24);
    this.treePivot.add(cathedral);

    // 8. Golden Angel (near top crown, matching reference photo!)
    const angel = new THREE.Group();
    const angelMat = new THREE.MeshStandardMaterial({ color: 0xefc966, roughness: 0.45, metalness: 0.35 });
    const aRobe = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.14, 12), angelMat);
    const aHead = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 12), angelMat);
    aHead.position.y = 0.085;
    const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.036, 0.012), angelMat);
    wingL.position.set(-0.055, 0.035, -0.01);
    wingL.rotation.z = 0.35;
    const wingR = wingL.clone();
    wingR.position.x = 0.055;
    wingR.rotation.z = -0.35;
    angel.add(aRobe, aHead, wingL, wingR);
    angel.position.set(0.0, 2.76, 0.56);
    this.treePivot.add(angel);

    // 9. Teal Knit Christmas Stocking (upper right)
    const stocking = new THREE.Group();
    const tealMat = new THREE.MeshStandardMaterial({ color: 0x459296, roughness: 0.85 });
    const sLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.03, 0.11, 12), tealMat);
    const sFoot = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 10), tealMat);
    sFoot.scale.set(1.4, 0.8, 0.9);
    sFoot.position.set(0.026, -0.055, 0);
    const sCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.036, 0.026, 12), this.creamPaperMat);
    sCuff.position.y = 0.06;
    stocking.add(sLeg, sFoot, sCuff);
    stocking.position.set(0.46, 2.66, 0.36);
    stocking.rotation.y = 0.5;
    this.treePivot.add(stocking);

    // 10. Little Grey Elephant with Crimson Saddle (lower-mid left)
    const elephant = new THREE.Group();
    const greyMat = new THREE.MeshStandardMaterial({ color: 0x9fa3a6, roughness: 0.8 });
    const eBody = new THREE.Mesh(new THREE.SphereGeometry(0.068, 14, 12), greyMat);
    eBody.scale.set(1.25, 0.92, 0.8);
    const eHead = new THREE.Mesh(new THREE.SphereGeometry(0.044, 12, 12), greyMat);
    eHead.position.set(-0.068, 0.015, 0);
    const eTrunk = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.008, 0.07, 8), greyMat);
    eTrunk.position.set(-0.105, -0.015, 0);
    eTrunk.rotation.z = 0.45;
    const eSaddle = new THREE.Mesh(
      new THREE.BoxGeometry(0.075, 0.032, 0.11),
      new THREE.MeshStandardMaterial({ color: 0xd6483e, roughness: 0.78 }),
    );
    eSaddle.position.y = 0.048;
    elephant.add(eBody, eHead, eTrunk, eSaddle);
    elephant.position.set(-0.42, 1.38, 1.04);
    elephant.rotation.y = -0.35;
    this.treePivot.add(elephant);

    // 11. White Ice Skate (lower-mid right)
    const skate = new THREE.Group();
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.11, 0.048), this.creamPaperMat);
    const toe = new THREE.Mesh(new THREE.SphereGeometry(0.036, 10, 10), this.creamPaperMat);
    toe.scale.set(1.3, 0.75, 0.8);
    toe.position.set(0.04, -0.038, 0);
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.13, 0.014, 0.008),
      new THREE.MeshStandardMaterial({ color: 0xd8dee2, metalness: 0.85, roughness: 0.2 }),
    );
    blade.position.set(0.015, -0.068, 0);
    skate.add(boot, toe, blade);
    skate.position.set(0.68, 1.42, 0.88);
    skate.rotation.y = 0.55;
    this.treePivot.add(skate);

    // 12. Mini Red Vintage Tram (lower right)
    const tram = new THREE.Group();
    const tramBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.15, 0.095, 0.07),
      new THREE.MeshStandardMaterial({ color: 0xc93532, roughness: 0.62 }),
    );
    const tramWin = new THREE.Mesh(new THREE.BoxGeometry(0.132, 0.036, 0.074), this.creamPaperMat);
    tramWin.position.y = 0.012;
    const tramRoof = new THREE.Mesh(
      new THREE.BoxGeometry(0.156, 0.016, 0.074),
      new THREE.MeshStandardMaterial({ color: 0x3a241b, roughness: 0.8 }),
    );
    tramRoof.position.y = 0.052;
    tram.add(tramBody, tramWin, tramRoof);
    tram.position.set(1.06, 1.32, 0.38);
    tram.rotation.y = 1.1;
    this.treePivot.add(tram);

    // --- Chinese Winter Craft Accents (平安果 · 事事如意小柿子 · 暖光小红宫灯 · 腊梅枝) ---
    // A. 平安果 (Crimson Fuji Apple)
    const apple = new THREE.Group();
    const appleBody = new THREE.Mesh(
      new THREE.SphereGeometry(0.074, 18, 16),
      new THREE.MeshStandardMaterial({ color: 0xb8242e, roughness: 0.42, metalness: 0.04 }),
    );
    appleBody.scale.set(1.06, 0.94, 1.06);
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.007, 0.009, 0.042, 8),
      new THREE.MeshStandardMaterial({ color: 0x4b2c1a, roughness: 0.9 }),
    );
    stem.position.y = 0.072;
    const leaf = new THREE.Mesh(
      new THREE.SphereGeometry(0.03, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x3b7a48, roughness: 0.8 }),
    );
    leaf.scale.set(1.4, 0.25, 0.7);
    leaf.position.set(0.028, 0.078, 0);
    leaf.rotation.z = 0.4;
    apple.add(appleBody, stem, leaf);
    apple.position.set(0.56, 1.54, 0.68);
    this.treePivot.add(apple);

    // B. 小柿子 (Warm Persimmon — 事事如意)
    const persimmon = new THREE.Group();
    const persBody = new THREE.Mesh(
      new THREE.SphereGeometry(0.076, 18, 16),
      new THREE.MeshStandardMaterial({ color: 0xe36b2c, roughness: 0.56, metalness: 0.02 }),
    );
    persBody.scale.set(1.12, 0.82, 1.12);
    const calyxMat = new THREE.MeshStandardMaterial({ color: 0x2c5c34, roughness: 0.85 });
    for (let i = 0; i < 4; i++) {
      const petal = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.048, 5), calyxMat);
      const a = (i / 4) * Math.PI * 2;
      petal.position.set(Math.cos(a) * 0.024, 0.058, Math.sin(a) * 0.024);
      petal.rotation.z = -Math.cos(a) * 1.1;
      petal.rotation.x = Math.sin(a) * 1.1;
      persimmon.add(petal);
    }
    persimmon.add(persBody);
    persimmon.position.set(0.32, 0.78, 1.08);
    this.treePivot.add(persimmon);

    // C. 迷你暖光小红宫灯 × 2 (Glowing Palace Lanterns with Gold Tassel)
    const lanternSlots = [
      { pos: [0.84, 1.06, -0.52] },
      { pos: [-0.82, 1.52, -0.44] },
    ];
    for (const ls of lanternSlots) {
      const lantern = new THREE.Group();
      const lCoreMat = new THREE.MeshStandardMaterial({
        color: 0xc9252d,
        emissive: 0xff8f3d,
        emissiveIntensity: 1.05,
        roughness: 0.48,
      });
      this.lanternCores.push(lCoreMat);
      const lBody = new THREE.Mesh(new THREE.SphereGeometry(0.072, 16, 14), lCoreMat);
      lBody.scale.set(0.92, 1.18, 0.92);
      const lTop = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.02, 12), this.goldRimMat);
      lTop.position.y = 0.086;
      const lBot = lTop.clone();
      lBot.position.y = -0.086;
      const tassel = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.024, 0.075, 10), this.goldRimMat);
      tassel.position.y = -0.135;
      lantern.add(lBody, lTop, lBot, tassel);
      lantern.position.set(ls.pos[0], ls.pos[1], ls.pos[2]);
      this.treePivot.add(lantern);
    }

    // D. 冬日腊梅枝 (Winter Plum Blossom Twigs beside snow gifts)
    const twigMat = new THREE.MeshStandardMaterial({ color: 0x4a2c1c, roughness: 0.9 });
    const blossomMat = new THREE.MeshStandardMaterial({
      color: 0xf9dc7a,
      emissive: 0xd9a834,
      emissiveIntensity: 0.25,
      roughness: 0.6,
    });
    const twig = new THREE.Group();
    const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.014, 0.52, 8), twigMat);
    branch.rotation.z = -0.42;
    twig.add(branch);
    const budPos = [
      [0.06, 0.14, 0.02],
      [0.11, 0.22, -0.01],
      [-0.02, 0.02, 0.03],
      [0.08, 0.08, -0.02],
      [0.14, 0.17, 0.02],
    ];
    for (const bp of budPos) {
      const bud = new THREE.Mesh(new THREE.SphereGeometry(0.024, 10, 10), blossomMat);
      bud.position.set(bp[0], bp[1], bp[2]);
      twig.add(bud);
    }
    twig.position.set(0.92, -0.62, 0.24);
    this.scene.add(twig);

    // --- Hidden Interactive Felt Snowman Behind the Trunk (Easter Egg #4) ---
    this.snowmanGroup = new THREE.Group();
    const sBot = new THREE.Mesh(new THREE.SphereGeometry(0.15, 18, 16), this.creamPaperMat);
    sBot.position.y = 0.14;
    const sHead = new THREE.Mesh(new THREE.SphereGeometry(0.105, 18, 16), this.creamPaperMat);
    sHead.position.y = 0.34;
    const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.024, 10, 20), this.bowMat);
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 0.255;
    const nose = new THREE.Mesh(
      new THREE.ConeGeometry(0.02, 0.075, 10),
      new THREE.MeshStandardMaterial({ color: 0xe36b2c, roughness: 0.7 }),
    );
    nose.rotation.x = -Math.PI / 2;
    nose.position.set(0, 0.34, -0.115);
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x1e1815, roughness: 0.8 });
    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 8), eyeMat);
    eyeL.position.set(-0.035, 0.37, -0.094);
    const eyeR = eyeL.clone();
    eyeR.position.x = 0.035;
    // Cute twig arms that wave happily when tapped!
    const armMat = new THREE.MeshStandardMaterial({ color: 0x4b2c1a, roughness: 0.9 });
    const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.14, 6), armMat);
    armL.position.set(-0.15, 0.22, 0);
    armL.rotation.z = 0.75;
    const armR = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.14, 6), armMat);
    armR.position.set(0.15, 0.22, 0);
    armR.rotation.z = -0.75;
    this.snowmanArms = { left: armL, right: armR };
    this.snowmanGroup.add(sBot, sHead, scarf, nose, eyeL, eyeR, armL, armR);
    this.snowmanGroup.position.set(0.05, -0.82, -0.66);
    this.snowmanHitMeshes.push(sBot, sHead, scarf);
    this.scene.add(this.snowmanGroup);
  }

  private createPatternedGiftTexture(bg: string, dot: string, pattern: 'dots' | 'hearts'): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = dot;
    for (let y = 18; y < 256; y += 40) {
      for (let x = 18; x < 256; x += 40) {
        const px = x + ((y / 40) % 2) * 16;
        if (pattern === 'hearts') {
          ctx.beginPath();
          ctx.arc(px - 3.5, y - 2, 3.8, 0, Math.PI * 2);
          ctx.arc(px + 3.5, y - 2, 3.8, 0, Math.PI * 2);
          ctx.moveTo(px - 7.2, y - 0.5);
          ctx.lineTo(px, y + 7.5);
          ctx.lineTo(px + 7.2, y - 0.5);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(px, y, 4.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildPatternedGifts(): void {
    const specs: Array<{
      pos: [number, number, number];
      size: [number, number, number];
      rotY: number;
      bg: string;
      dot: string;
      pattern: 'dots' | 'hearts';
      rib: number | null;
    }> = [
      // Left front: tall crimson polka-dot box with wide gold woven ribbon & 4-loop bow (reference photo!)
      { pos: [-0.62, -0.58, 0.56], size: [0.42, 0.44, 0.42], rotY: 0.22, bg: '#c42e2a', dot: 'rgba(255,246,232,0.52)', pattern: 'dots', rib: 0xe6bc54 },
      // Center front: sage green white-heart patterned box (reference photo!)
      { pos: [0.06, -0.66, 0.80], size: [0.34, 0.30, 0.34], rotY: -0.16, bg: '#7ea59e', dot: 'rgba(255,252,245,0.78)', pattern: 'hearts', rib: null },
      // Right front: deep navy flat gift box with warm gold ribbon & bow (reference photo!)
      { pos: [0.68, -0.68, 0.46], size: [0.46, 0.26, 0.36], rotY: -0.34, bg: '#1b314e', dot: 'rgba(235,204,132,0.16)', pattern: 'dots', rib: 0xdca944 },
      // Back gifts for full 360° richness
      { pos: [-0.56, -0.64, -0.66], size: [0.38, 0.34, 0.36], rotY: 0.65, bg: '#c42e2a', dot: 'rgba(255,244,225,0.42)', pattern: 'dots', rib: 0xe6bc54 },
      { pos: [0.58, -0.68, -0.60], size: [0.34, 0.28, 0.32], rotY: -0.35, bg: '#f4ece0', dot: 'rgba(196,49,45,0.28)', pattern: 'hearts', rib: 0x991f38 },
    ];

    for (const g of specs) {
      const group = new THREE.Group();
      const [w, h, d] = g.size;
      const boxTex = this.createPatternedGiftTexture(g.bg, g.dot, g.pattern);
      const boxMat = new THREE.MeshStandardMaterial({ map: boxTex, roughness: 0.84, metalness: 0.03 });
      const boxMesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), boxMat);
      boxMesh.userData.giftGroup = group;
      group.add(boxMesh);
      this.giftHitMeshes.push(boxMesh);

      // Hinged lid pivot at the back edge so tapping the gift genuinely flips the lid open!
      const lidPivot = new THREE.Group();
      lidPivot.position.set(0, h / 2 - 0.015, -d / 2);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(w + 0.022, 0.048, d + 0.022), boxMat);
      lid.position.set(0, 0, d / 2);
      lid.userData.giftGroup = group;
      lid.userData.lidPivot = lidPivot;
      lidPivot.add(lid);
      this.giftHitMeshes.push(lid);

      if (g.rib !== null) {
        const ribMat = new THREE.MeshStandardMaterial({ color: g.rib, roughness: 0.42, metalness: 0.38 });
        group.add(
          new THREE.Mesh(new THREE.BoxGeometry(w + 0.03, h + 0.01, 0.068), ribMat),
          new THREE.Mesh(new THREE.BoxGeometry(0.068, h + 0.01, d + 0.03), ribMat),
        );
        // Sculpted 4-loop ribbon bow attached to lid so it flips open with the lid!
        for (let b = 0; b < 4; b++) {
          const loop = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.016, 8, 16), ribMat);
          const a = (b / 4) * Math.PI * 2 + 0.4;
          loop.position.set(Math.cos(a) * 0.042, 0.05, d / 2 + Math.sin(a) * 0.042);
          loop.rotation.set(0.35, -a, 0.45);
          lidPivot.add(loop);
        }
      }

      boxMesh.userData.lidPivot = lidPivot;
      group.add(lidPivot);
      group.position.set(g.pos[0], g.pos[1], g.pos[2]);
      group.rotation.y = g.rotY;
      this.scene.add(group);
    }
  }

  public addOrnament(item: OrnamentDisplayItem, index: number, animatePopIn = true): void {
    if (this.ornamentIds.has(item.id)) return;
    this.mountOrnament(item, index, animatePopIn);
    if (animatePopIn) {
      this.triggerTreeWobble(0.11, 0.05);
      this.triggerSnowBurst(0.5);
    }
  }

  private mountOrnament(item: OrnamentDisplayItem, idx: number, animatePopIn: boolean): void {
    this.ornamentIds.add(item.id);
    const ornament = new THREE.Group();
    ornament.userData.ornamentIndex = idx;
    ornament.userData.ornamentId = item.id;
    ornament.userData.isOwn = Boolean(item.isOwn);

    if (item.style === 'polaroid' && item.photoUrl) {
      const w = 0.4;
      const h = 0.46;
      const depth = 0.022;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), this.creamPaperMat);
      frame.userData.ornamentIndex = idx;
      ornament.add(frame);

      const border = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.014, h + 0.014, depth * 0.65),
        this.goldRimMat,
      );
      border.userData.ornamentIndex = idx;
      ornament.add(border);

      const photoMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.02 });
      const photoPlane = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.84, w * 0.84), photoMat);
      photoPlane.position.set(0, 0.032, depth * 0.55);
      photoPlane.userData.ornamentIndex = idx;
      ornament.add(photoPlane);

      this.loadCroppedOrnamentTexture(item.photoUrl, (tex) => {
        if (this.disposed) {
          tex.dispose();
          return;
        }
        photoMat.map = tex;
        photoMat.needsUpdate = true;
      });

      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.009, 8, 16), this.bowMat);
      hook.position.y = h / 2 + 0.024;
      ornament.add(hook);

      this.pickableOrnaments.push(frame, photoPlane, border);
    } else if (item.style === 'note' || !item.photoUrl) {
      const w = 0.36;
      const h = 0.27;
      const depth = 0.02;
      const tag = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), this.creamPaperMat);
      tag.userData.ornamentIndex = idx;
      ornament.add(tag);

      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.016, h + 0.016, depth * 0.6),
        this.goldRimMat,
      );
      trim.userData.ornamentIndex = idx;
      ornament.add(trim);

      const seal = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.012, 20), this.bowMat);
      seal.rotation.x = Math.PI / 2;
      seal.position.set(0, 0, depth * 0.65);
      seal.userData.ornamentIndex = idx;
      ornament.add(seal);

      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.009, 8, 16), this.goldRimMat);
      hook.position.y = h / 2 + 0.022;
      ornament.add(hook);

      this.pickableOrnaments.push(tag, trim, seal);
    } else {
      const radius = 0.24;
      const thickness = 0.04;
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(radius, radius, thickness, 36),
        this.backPlateMat,
      );
      body.rotation.x = Math.PI / 2;
      body.userData.ornamentIndex = idx;
      ornament.add(body);

      const bezel = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.025, 14, 40), this.goldRimMat);
      bezel.position.z = thickness * 0.25;
      bezel.userData.ornamentIndex = idx;
      ornament.add(bezel);

      const backRing = new THREE.Mesh(
        new THREE.TorusGeometry(radius * 0.72, 0.012, 10, 32),
        this.goldRimMat,
      );
      backRing.position.z = -thickness * 0.52;
      ornament.add(backRing);

      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.009, 8, 16), this.goldRimMat);
      hook.position.y = radius + 0.026;
      ornament.add(hook);

      const bowL = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.014, 8, 16), this.bowMat);
      bowL.position.set(-0.04, radius + 0.036, 0.02);
      bowL.rotation.z = 0.45;
      const bowR = bowL.clone();
      bowR.position.x = 0.04;
      bowR.rotation.z = -0.45;
      ornament.add(bowL, bowR);

      const photoMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.02 });
      const photoDisc = new THREE.Mesh(new THREE.CircleGeometry(radius - 0.014, 36), photoMat);
      photoDisc.position.z = thickness * 0.52;
      photoDisc.userData.ornamentIndex = idx;
      ornament.add(photoDisc);

      this.loadCroppedOrnamentTexture(item.photoUrl, (tex) => {
        if (this.disposed) {
          tex.dispose();
          return;
        }
        photoMat.map = tex;
        photoMat.needsUpdate = true;
      });

      this.pickableOrnaments.push(photoDisc, body, bezel);
    }

    this.placeOrnamentGroup(ornament, item.slotAngle, item.slotY, item.slotRadius);
    this.ornamentGroupsById.set(item.id, ornament);
    this.swayingOrnaments.push({
      group: ornament,
      baseRotZ: ornament.rotation.z,
      phase: idx * 1.37,
    });

    if (animatePopIn && !this.reducedMotion) {
      ornament.scale.setScalar(0.01);
      this.popInQueue.push({ obj: ornament, progress: 0 });
    }

    this.ornamentsGroup.add(ornament);
  }

  private placeOrnamentGroup(group: THREE.Group, slotAngle: number, slotY: number, slotRadius: number): void {
    const px = Math.sin(slotAngle) * slotRadius;
    const pz = Math.cos(slotAngle) * slotRadius;
    const localY = slotY + 0.84;
    group.position.set(px, localY, pz);
    group.lookAt(px * 2.6, localY + 0.08, pz * 2.6);
  }

  public updateOrnamentSlot(id: string, slotAngle: number, slotY: number, slotRadius: number): void {
    const grp = this.ornamentGroupsById.get(id);
    if (!grp) return;
    this.placeOrnamentGroup(grp, slotAngle, slotY, slotRadius);
  }

  private loadCroppedOrnamentTexture(src: string, onLoad: (tex: THREE.CanvasTexture) => void): void {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => {
      const size = 512;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fcf8ee';
      ctx.fillRect(0, 0, size, size);

      const nw = img.naturalWidth || size;
      const nh = img.naturalHeight || size;
      const side = Math.min(nw, nh);
      const sx = (nw - side) * 0.5;
      const sy = (nh - side) * 0.42;
      ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      onLoad(tex);
    };
    img.src = src;
  }

  private buildCinematicSnow(): void {
    const isMobile = window.innerWidth < 768;
    const count = isMobile ? 340 : 620;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const alphas = new Float32Array(count);
    const baseSpeed = new Float32Array(count);
    const phases = new Float32Array(count);
    const swirlRadius = new Float32Array(count);

    const maxR = GLOBE_RADIUS - 0.14;
    for (let i = 0; i < count; i++) {
      const p = this.randomPointInGlobe(maxR);
      positions[i * 3] = p.x;
      positions[i * 3 + 1] = p.y;
      positions[i * 3 + 2] = p.z;

      const tier = Math.random();
      sizes[i] = tier < 0.64 ? 4.0 + Math.random() * 2.8 : tier < 0.90 ? 7.2 + Math.random() * 3.8 : 11.5 + Math.random() * 4.0;
      alphas[i] = tier < 0.64 ? 0.55 : tier < 0.90 ? 0.85 : 0.62;
      baseSpeed[i] = 0.16 + Math.random() * 0.26;
      phases[i] = Math.random() * Math.PI * 2;
      swirlRadius[i] = 0.12 + Math.random() * 0.24;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.snowMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      vertexShader: `
        attribute float aSize;
        attribute float aAlpha;
        attribute float aPhase;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float vAlpha;
        varying float vSparkle;
        void main() {
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = aSize * uPixelRatio * (5.0 / max(1.0, -mvPosition.z));
          vAlpha = aAlpha;
          vSparkle = 0.74 + 0.26 * sin(uTime * 2.5 + aPhase * 3.1);
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        varying float vSparkle;
        void main() {
          vec2 c = gl_PointCoord - vec2(0.5);
          float d = length(c);
          if (d > 0.5) discard;
          float soft = smoothstep(0.5, 0.1, d);
          float core = smoothstep(0.22, 0.0, d);
          vec3 col = mix(vec3(0.98, 0.96, 0.93), vec3(1.0, 0.99, 0.92), core);
          gl_FragColor = vec4(col, soft * vAlpha * vSparkle);
        }
      `,
    });

    this.snowPoints = new THREE.Points(geo, this.snowMaterial);
    this.snowPoints.renderOrder = 7;
    this.snowData = { baseSpeed, phases, swirlRadius };
    this.scene.add(this.snowPoints);
  }

  private randomPointInGlobe(maxR: number): THREE.Vector3 {
    let x = 0;
    let y = 0;
    let z = 0;
    do {
      x = (Math.random() * 2 - 1) * maxR;
      y = (Math.random() * 2 - 1) * maxR;
      z = (Math.random() * 2 - 1) * maxR;
    } while (x * x + y * y + z * z > maxR * maxR || y + GLOBE_CENTER_Y < -0.78);
    return new THREE.Vector3(x, y + GLOBE_CENTER_Y, z);
  }

  private createGlowSpriteTexture(hex: string): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0, hex);
    g.addColorStop(0.32, 'rgba(255, 224, 150, 0.42)');
    g.addColorStop(1, 'rgba(255, 224, 150, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildGlassDome(): void {
    // Ultra-clear 3D glass sphere shell: luminous crystal edge without clouding the felt craft
    const glassShell = new THREE.Mesh(
      new THREE.SphereGeometry(GLOBE_RADIUS, 64, 48),
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.10,
        roughness: 0.04,
        metalness: 0.02,
        reflectivity: 0.92,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        envMapIntensity: 1.18,
        depthWrite: false,
        side: THREE.FrontSide,
      }),
    );
    glassShell.position.y = GLOBE_CENTER_Y;
    glassShell.renderOrder = 10;
    this.glassGroup.add(glassShell);

    const rimMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uColor: { value: new THREE.Color(0xfff0d4) },
      },
      vertexShader: `
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormal = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          float ndotv = clamp(dot(normalize(vNormal), normalize(vViewDir)), 0.0, 1.0);
          float rim = pow(1.0 - ndotv, 4.0);
          gl_FragColor = vec4(uColor, rim * 0.40);
        }
      `,
    });
    const rimMesh = new THREE.Mesh(new THREE.SphereGeometry(GLOBE_RADIUS + 0.006, 64, 48), rimMat);
    rimMesh.position.y = GLOBE_CENTER_Y;
    rimMesh.renderOrder = 11;
    this.glassGroup.add(rimMesh);
  }

  public setGlassDomeVisible(visible: boolean): void {
    this.glassVisible = visible;
    this.glassGroup.visible = visible;
  }

  public getGlassDomeVisible(): boolean {
    return this.glassVisible;
  }

  private setupControls(): void {
    const controls = new OrbitControls(this.camera, this.opts.canvas);
    controls.target.copy(DEFAULT_TARGET);
    // Start slightly pulled back for a cinematic Dolly-In entrance (Motion Prompt #027)
    if (!this.reducedMotion) {
      this.camera.position.set(0, 1.95, 11.4);
    }
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.enablePan = false;
    controls.minDistance = 5.4;
    controls.maxDistance = 13.2;
    controls.minPolarAngle = Math.PI * 0.22;
    controls.maxPolarAngle = Math.PI * 0.62;
    controls.rotateSpeed = 0.72;
    controls.zoomSpeed = 0.85;
    controls.autoRotate = !this.reducedMotion;
    controls.autoRotateSpeed = 0.55;
    this.autoOrbit = controls.autoRotate;
    controls.update();
    this.controls = controls;
  }

  public setPlacingOrnamentId(id: string | null): void {
    if (id && !this.placingOrnamentId) {
      this.autoOrbitBeforePlacing = this.autoOrbit;
      this.setAutoOrbit(false);
    } else if (!id && this.placingOrnamentId) {
      this.setAutoOrbit(this.autoOrbitBeforePlacing);
    }
    this.placingOrnamentId = id;
    this.opts.canvas.style.cursor = id ? 'crosshair' : 'grab';
  }

  private computeTreeSlotFromWorldPoint(worldPt: THREE.Vector3): {
    slotAngle: number;
    slotY: number;
    slotRadius: number;
  } {
    const localPt = this.treePivot.worldToLocal(worldPt.clone());
    const clampedLocalY = THREE.MathUtils.clamp(localPt.y, 0.82, 3.32);
    const slotAngle = Math.atan2(localPt.x, localPt.z);
    const t = Math.max(0, Math.min(1, (clampedLocalY - 0.80) / 2.65));
    const slotRadius = Math.max(0.44, 1.36 - t * 0.92);
    const slotY = clampedLocalY - 0.84;
    return { slotAngle, slotY, slotRadius };
  }

  private setupInteraction(): void {
    const el = this.opts.canvas;

    el.addEventListener('pointerdown', (e) => {
      if (this.pointerDownId !== null && this.pointerDownId !== e.pointerId) {
        this.isMultiTouch = true;
        this.cancelOrnamentDrag();
        return;
      }
      this.pointerDownId = e.pointerId;
      this.isMultiTouch = false;
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
      this.isResettingCamera = false;
      this.dragCandidate = null;
      this.isDraggingOrnament = false;
      this.dragLatestSlot = null;

      // Allow directly dragging ANY user ornament on the 3D tree
      if (!this.placingOrnamentId && this.updateRaycaster(e.clientX, e.clientY)) {
        const hits = this.raycaster.intersectObjects(this.pickableOrnaments, false);
        if (hits.length > 0) {
          let obj: THREE.Object3D | null = hits[0].object;
          while (obj && !obj.userData.ornamentId) obj = obj.parent;
          if (obj && typeof obj.userData.ornamentId === 'string') {
            this.dragCandidate = { id: obj.userData.ornamentId, group: obj as THREE.Group };
          }
        } else if (this.starHitMesh && this.raycaster.intersectObject(this.starHitMesh, false).length > 0) {
          this.starHoldTriggered = false;
          window.clearTimeout(this.starHoldTimer);
          this.starHoldTimer = window.setTimeout(() => {
            this.starHoldTriggered = true;
            this.starWaveTime = this.clock.elapsedTime;
            this.starSpinProgress = 0;
            this.starRingProgress = 0;
            this.launchMeteorShower();
            const starWorld = new THREE.Vector3();
            this.starGroup?.getWorldPosition(starWorld);
            this.spawnBurstParticles(starWorld, [0xfff2b2, 0xf5cc62, 0xffffff], 58, 0.65, 1.5, 0.075);
            this.triggerSnowBurst(0.75);
            this.opts.onEasterEgg('star-wish');
          }, 800);
        }
      }
    });

    el.addEventListener('pointermove', (e) => {
      if (this.pointerDownId === e.pointerId && this.dragCandidate && !this.isMultiTouch) {
        const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
        if (!this.isDraggingOrnament && dist >= 6) {
          this.isDraggingOrnament = true;
          if (this.controls) this.controls.enabled = false;
          el.style.cursor = 'grabbing';
        }
        if (this.isDraggingOrnament && this.treeDragSurface && this.updateRaycaster(e.clientX, e.clientY)) {
          const hits = this.raycaster.intersectObject(this.treeDragSurface, false);
          if (hits.length > 0) {
            const slot = this.computeTreeSlotFromWorldPoint(hits[0].point);
            this.placeOrnamentGroup(this.dragCandidate.group, slot.slotAngle, slot.slotY, slot.slotRadius);
            this.dragLatestSlot = slot;
          }
        }
        return;
      }

      if (this.pointerDownId !== null) return;
      if (this.placingOrnamentId) {
        el.style.cursor = 'crosshair';
        return;
      }
      const hitKind = this.classifyHover(e.clientX, e.clientY);
      el.style.cursor = hitKind !== 'none' ? 'pointer' : 'grab';
    });

    el.addEventListener('pointerup', (e) => {
      window.clearTimeout(this.starHoldTimer);
      if (e.pointerId !== this.pointerDownId) return;
      const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      const wasMulti = this.isMultiTouch;
      const finishedDrag = this.isDraggingOrnament;
      const draggedId = this.dragCandidate?.id ?? null;
      const latestSlot = this.dragLatestSlot;
      const wasStarHold = this.starHoldTriggered;

      this.pointerDownId = null;
      this.isMultiTouch = false;
      this.starHoldTriggered = false;
      this.cancelOrnamentDrag();

      if (wasStarHold) return;

      if (finishedDrag && draggedId && latestSlot) {
        this.triggerTreeWobble(0.08, 0.03);
        this.opts.onMoveOrnament(draggedId, latestSlot.slotAngle, latestSlot.slotY, latestSlot.slotRadius);
        return;
      }

      if (!wasMulti && dist < 6) {
        this.handleTapAt(e.clientX, e.clientY);
      }
    });

    el.addEventListener('pointercancel', () => {
      window.clearTimeout(this.starHoldTimer);
      this.pointerDownId = null;
      this.isMultiTouch = false;
      this.starHoldTriggered = false;
      this.cancelOrnamentDrag();
    });
  }

  private cancelOrnamentDrag(): void {
    this.dragCandidate = null;
    this.isDraggingOrnament = false;
    this.dragLatestSlot = null;
    if (this.controls) this.controls.enabled = true;
  }

  private updateRaycaster(clientX: number, clientY: number): boolean {
    const rect = this.opts.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return false;
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.camera);
    return true;
  }

  private classifyHover(clientX: number, clientY: number): 'ornament' | 'star' | 'tree' | 'gift' | 'snowman' | 'pedestal' | 'none' {
    if (!this.updateRaycaster(clientX, clientY)) return 'none';
    if (this.raycaster.intersectObjects(this.pickableOrnaments, false).length > 0) return 'ornament';
    if (this.starHitMesh && this.raycaster.intersectObject(this.starHitMesh, false).length > 0) return 'star';
    if (this.raycaster.intersectObjects(this.giftHitMeshes, false).length > 0) return 'gift';
    if (this.raycaster.intersectObjects(this.snowmanHitMeshes, false).length > 0) return 'snowman';
    if (this.raycaster.intersectObjects(this.treeHitMeshes, false).length > 0) return 'tree';
    if (this.pedestalHitMesh && this.raycaster.intersectObject(this.pedestalHitMesh, false).length > 0) return 'pedestal';
    return 'none';
  }

  private triggerBounce(obj: THREE.Object3D, height = 0.22, spin = false): void {
    if (this.reducedMotion) return;
    const existing = this.bounceTargets.find((b) => b.obj === obj);
    if (existing) {
      existing.progress = 0;
      existing.spin = spin;
      return;
    }
    this.bounceTargets.push({ obj, baseY: obj.position.y, progress: 0, height, spin });
  }

  private handleTapAt(clientX: number, clientY: number): void {
    if (!this.updateRaycaster(clientX, clientY)) return;

    // In Placement Mode: tapping anywhere on the tree immediately moves the active ornament to that exact 3D branch!
    if (this.placingOrnamentId) {
      const grp = this.ornamentGroupsById.get(this.placingOrnamentId);
      const targets = this.treeDragSurface ? [...this.treeHitMeshes, this.treeDragSurface] : this.treeHitMeshes;
      const hits = this.raycaster.intersectObjects(targets, false);
      if (grp && hits.length > 0) {
        const slot = this.computeTreeSlotFromWorldPoint(hits[0].point);
        this.placeOrnamentGroup(grp, slot.slotAngle, slot.slotY, slot.slotRadius);
        this.triggerTreeWobble(0.11, 0.04);
        this.spawnBurstParticles(hits[0].point, [0xfff2b2, 0xf4c95d, 0xffffff], 28, 0.45, 0.95, 0.06);
        this.opts.onMoveOrnament(this.placingOrnamentId, slot.slotAngle, slot.slotY, slot.slotRadius);
      }
      return;
    }

    const ornHits = this.raycaster.intersectObjects(this.pickableOrnaments, false);
    if (ornHits.length > 0) {
      const idx = ornHits[0].object.userData.ornamentIndex;
      if (typeof idx === 'number') {
        this.opts.onSelectOrnament(idx);
        return;
      }
    }

    if (this.starHitMesh && this.raycaster.intersectObject(this.starHitMesh, false).length > 0) {
      this.starWaveTime = this.clock.elapsedTime;
      this.starSpinProgress = 0;
      this.starRingProgress = 0;
      const starWorld = new THREE.Vector3();
      this.starGroup?.getWorldPosition(starWorld);
      this.spawnBurstParticles(starWorld, [0xfff0b2, 0xf4c95d, 0xffffff], 36, 0.5, 1.25, 0.068);
      this.triggerSnowBurst(0.45);
      this.opts.onEasterEgg('star-sparkle');
      return;
    }

    const giftHits = this.raycaster.intersectObjects(this.giftHitMeshes, false);
    if (giftHits.length > 0) {
      const hitObj = giftHits[0].object;
      const grp = hitObj.userData.giftGroup as THREE.Object3D | undefined;
      const lidPivot = hitObj.userData.lidPivot as THREE.Group | undefined;
      if (grp) {
        this.triggerBounce(grp, 0.22, false);
        const burstPos = grp.position.clone().add(new THREE.Vector3(0, 0.22, 0));
        this.spawnBurstParticles(burstPos, [0xf5d678, 0xd9483b, 0xfffcf1, 0x7ea59e], 52, 1.25, 1.45, 0.068);
      }
      if (lidPivot) {
        const existing = this.giftLidAnims.find((a) => a.lidPivot === lidPivot);
        if (existing) existing.progress = 0;
        else this.giftLidAnims.push({ lidPivot, progress: 0 });
      }
      this.opts.onEasterEgg('gift-fortune');
      return;
    }

    if (this.snowmanGroup && this.raycaster.intersectObjects(this.snowmanHitMeshes, false).length > 0) {
      this.triggerBounce(this.snowmanGroup, 0.3, true);
      this.snowmanWaveProgress = 0;
      const snowPos = this.snowmanGroup.position.clone().add(new THREE.Vector3(0, 0.42, 0));
      this.spawnBurstParticles(snowPos, [0xd9384a, 0xfffcf1, 0xf5d678], 38, 1.0, 1.15, 0.068);
      this.triggerSnowBurst(0.55);
      this.opts.onEasterEgg('snowman-found');
      return;
    }

    const treeHits = this.raycaster.intersectObjects(this.treeHitMeshes, false);
    if (treeHits.length > 0) {
      const dir = Math.random() > 0.5 ? 1 : -1;
      this.triggerTreeWobble(0.22 * dir, (Math.random() - 0.5) * 0.1);
      // Localized snow puff bursting directly off the tapped felt branch!
      this.spawnBurstParticles(treeHits[0].point, [0xfffcf5, 0xe8f3f7, 0xfff2c2], 42, 0.35, 1.05, 0.065);
      this.triggerSnowBurst(0.7);
      this.opts.onEasterEgg('tree-shake');
      return;
    }

    if (this.pedestalHitMesh && this.raycaster.intersectObject(this.pedestalHitMesh, false).length > 0) {
      const now = performance.now();
      if (now - this.lastPedestalTap < 360) {
        this.triggerTreeWobble(0.24, -0.11);
        this.triggerSnowBurst(1.0);
        this.opts.onEasterEgg('globe-shake');
      } else {
        this.opts.onTapPedestal();
      }
      this.lastPedestalTap = now;
    }
  }

  public triggerTreeWobble(impulseZ = 0.14, impulseX = 0.05): void {
    if (this.reducedMotion) return;
    this.wobbleVelZ += impulseZ * 7.4;
    this.wobbleVelX += impulseX * 7.4;
  }

  public setAutoOrbit(enabled: boolean): void {
    this.autoOrbit = enabled;
    if (this.controls) this.controls.autoRotate = enabled;
  }

  public getAutoOrbit(): boolean {
    return this.autoOrbit;
  }

  public resetFrontView(): void {
    if (!this.controls) return;
    if (this.reducedMotion) {
      this.camera.position.copy(DEFAULT_CAMERA_POS);
      this.controls.target.copy(DEFAULT_TARGET);
      this.controls.update();
      return;
    }
    this.resetStartPos.copy(this.camera.position);
    this.resetStartTarget.copy(this.controls.target);
    this.resetProgress = 0;
    this.isResettingCamera = true;
  }

  public triggerSnowBurst(intensity = 1.0): void {
    this.snowBurst = Math.max(this.snowBurst, intensity);
  }

  private handleResize(): void {
    if (!this.renderer) return;
    const parent = this.opts.canvas.parentElement;
    if (!parent) return;
    const w = Math.max(1, parent.clientWidth);
    const h = Math.max(1, parent.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.renderer.render(this.scene, this.camera);
  }

  private animate = (): void => {
    if (this.disposed || !this.renderer) return;
    this.animFrameId = requestAnimationFrame(this.animate);

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;

    // 0. Cinematic Dolly-In entrance (Motion Prompt #027 + #009 Easing)
    if (!this.reducedMotion && this.introProgress < 1) {
      this.introProgress = Math.min(1, this.introProgress + dt * 0.72);
      const ease = 1 - Math.pow(1 - this.introProgress, 3);
      const startPos = new THREE.Vector3(0, 1.95, 11.4);
      this.camera.position.lerpVectors(startPos, DEFAULT_CAMERA_POS, ease);
    }

    if (this.causticsMat) {
      this.causticsMat.uniforms.uTime.value = elapsed;
    }

    // Gentle pendulum breeze sway on all hanging photo & wish ornaments
    if (!this.reducedMotion) {
      for (const sw of this.swayingOrnaments) {
        sw.group.rotation.z = sw.baseRotZ + Math.sin(elapsed * 1.45 + sw.phase) * 0.035 + this.wobbleZ * 0.45;
      }
    }

    if (this.isResettingCamera && this.controls) {
      this.resetProgress = Math.min(1, this.resetProgress + dt * 1.85);
      const ease = 1 - Math.pow(1 - this.resetProgress, 3);
      this.camera.position.lerpVectors(this.resetStartPos, DEFAULT_CAMERA_POS, ease);
      this.controls.target.lerpVectors(this.resetStartTarget, DEFAULT_TARGET, ease);
      if (this.resetProgress >= 1) this.isResettingCamera = false;
    }

    if (!this.reducedMotion) {
      const stiffness = 66;
      const damping = 5.2;
      const accZ = -stiffness * this.wobbleZ - damping * this.wobbleVelZ;
      const accX = -stiffness * this.wobbleX - damping * this.wobbleVelX;
      this.wobbleVelZ += accZ * dt;
      this.wobbleVelX += accX * dt;
      this.wobbleZ += this.wobbleVelZ * dt;
      this.wobbleX += this.wobbleVelX * dt;
      this.treePivot.rotation.z = THREE.MathUtils.clamp(this.wobbleZ, -0.14, 0.14);
      this.treePivot.rotation.x = THREE.MathUtils.clamp(this.wobbleX, -0.1, 0.1);
    }

    for (let i = this.popInQueue.length - 1; i >= 0; i--) {
      const entry = this.popInQueue[i];
      entry.progress = Math.min(1, entry.progress + dt * 2.4);
      const t = entry.progress;
      const overshoot = 1 + Math.sin(t * Math.PI) * 0.22 * (1 - t);
      entry.obj.scale.setScalar(t < 1 ? t * overshoot : 1);
      if (t >= 1) this.popInQueue.splice(i, 1);
    }

    // Easter egg bounces (gifts & spinning double-hop snowman)
    for (let i = this.bounceTargets.length - 1; i >= 0; i--) {
      const b = this.bounceTargets[i];
      b.progress = Math.min(1, b.progress + dt * 2.1);
      const arc = Math.abs(Math.sin(b.progress * Math.PI * (b.spin ? 2 : 1)));
      b.obj.position.y = b.baseY + arc * b.height;
      if (b.spin) {
        b.obj.rotation.y = b.progress * Math.PI * 2;
      }
      if (b.progress >= 1) {
        b.obj.position.y = b.baseY;
        if (b.spin) b.obj.rotation.y = 0;
        this.bounceTargets.splice(i, 1);
      }
    }

    // Gift box hinged lid flip-open animation
    for (let i = this.giftLidAnims.length - 1; i >= 0; i--) {
      const a = this.giftLidAnims[i];
      a.progress = Math.min(1, a.progress + dt * 1.15);
      const openAngle = Math.sin(a.progress * Math.PI) * -1.35; // flips back ~77 deg then closes gently
      a.lidPivot.rotation.x = openAngle;
      if (a.progress >= 1) {
        a.lidPivot.rotation.x = 0;
        this.giftLidAnims.splice(i, 1);
      }
    }

    // Snowman happy waving twig arms
    if (this.snowmanArms && this.snowmanWaveProgress >= 0) {
      this.snowmanWaveProgress += dt * 1.3;
      const w = Math.sin(this.snowmanWaveProgress * Math.PI * 6) * 0.55 * (1 - this.snowmanWaveProgress);
      this.snowmanArms.left.rotation.z = 0.75 + w;
      this.snowmanArms.right.rotation.z = -0.75 - w;
      if (this.snowmanWaveProgress >= 1) {
        this.snowmanArms.left.rotation.z = 0.75;
        this.snowmanArms.right.rotation.z = -0.75;
        this.snowmanWaveProgress = -1;
      }
    }

    // Star celebratory spin & expanding golden shockwave ring
    if (this.starGroup && this.starSpinProgress >= 0) {
      this.starSpinProgress += dt * 1.6;
      this.starGroup.rotation.y = this.starSpinProgress * Math.PI * 2;
      const jump = Math.sin(this.starSpinProgress * Math.PI) * 0.16;
      this.starGroup.position.y = 3.74 + jump;
      if (this.starSpinProgress >= 1) {
        this.starGroup.position.y = 3.74;
        this.starSpinProgress = -1;
      }
    }

    if (this.starRingMesh && this.starRingProgress >= 0) {
      this.starRingProgress += dt * 1.45;
      const p = this.starRingProgress;
      const mat = this.starRingMesh.material as THREE.MeshBasicMaterial;
      if (p < 1) {
        this.starRingMesh.visible = true;
        this.starRingMesh.lookAt(this.camera.position);
        const s = 1 + p * 6.2;
        this.starRingMesh.scale.set(s, s, 1);
        mat.opacity = (1 - p) * 0.78;
      } else {
        this.starRingMesh.visible = false;
        mat.opacity = 0;
        this.starRingProgress = -1;
      }
    }

    // 6-comet golden meteor shower
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      if (m.delay > 0) {
        m.delay -= dt;
        continue;
      }
      m.progress += dt * 1.25;
      const mat = m.mesh.material as THREE.MeshBasicMaterial;
      if (m.progress < 1) {
        m.mesh.visible = true;
        m.mesh.position.lerpVectors(m.start, m.end, m.progress);
        mat.opacity = Math.sin(m.progress * Math.PI) * 0.95;
      } else {
        this.scene.remove(m.mesh);
        m.mesh.geometry.dispose();
        mat.dispose();
        this.meteors.splice(i, 1);
      }
    }

    // 3D particle bursts (confetti fountains, snow puffs, golden stardust, snowman hearts)
    for (let i = this.burstParticles.length - 1; i >= 0; i--) {
      const bp = this.burstParticles[i];
      bp.age += dt;
      if (bp.age >= bp.maxAge) {
        this.scene.remove(bp.points);
        bp.points.geometry.dispose();
        (bp.points.material as THREE.PointsMaterial).dispose();
        this.burstParticles.splice(i, 1);
        continue;
      }
      const posAttr = bp.points.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const count = bp.velocities.length / 3;
      for (let j = 0; j < count; j++) {
        const k = j * 3;
        bp.velocities[k + 1] -= bp.gravity * dt;
        arr[k] += bp.velocities[k] * dt;
        arr[k + 1] += bp.velocities[k + 1] * dt;
        arr[k + 2] += bp.velocities[k + 2] * dt;
      }
      posAttr.needsUpdate = true;
      (bp.points.material as THREE.PointsMaterial).opacity = Math.max(0, 1 - bp.age / bp.maxAge);
    }

    if (!this.reducedMotion) {
      const waveAge = elapsed - this.starWaveTime;
      const waveActive = waveAge >= 0 && waveAge < 2.2;
      for (const dot of this.berryDots) {
        const mat = dot.material as THREE.MeshStandardMaterial;
        const p = dot.userData.phase as number;
        const t = dot.userData.t as number;
        let intensity = 0.55 + Math.sin(elapsed * 2.0 + p) * 0.28;
        if (waveActive) {
          const wavePos = 1 - waveAge / 1.8;
          const dist = Math.abs(t - wavePos);
          if (dist < 0.24) intensity += (1 - dist / 0.24) * 1.8;
        }
        mat.emissiveIntensity = intensity;
      }
      if (this.starGroup && this.starHalo && this.starPointLight) {
        this.starGroup.rotation.y = Math.sin(elapsed * 0.65) * 0.22;
        const pulse = waveActive ? Math.sin((waveAge / 2.2) * Math.PI) : 0;
        const scale = 0.88 + Math.sin(elapsed * 2.1) * 0.08 + pulse * 0.62;
        this.starHalo.scale.set(scale, scale, 1);
        this.starPointLight.intensity = 1.35 + pulse * 2.0;
      }
    }

    if (this.snowPoints && this.snowData && this.snowMaterial) {
      this.snowMaterial.uniforms.uTime.value = elapsed;
      const posAttr = this.snowPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const count = this.snowData.baseSpeed.length;
      const maxR = GLOBE_RADIUS - 0.14;

      if (this.snowBurst > 0) this.snowBurst = Math.max(0, this.snowBurst - dt * 0.24);
      const speedMult = this.reducedMotion ? 0.18 : 1.0 + this.snowBurst * 1.45;
      const swirlBoost = this.reducedMotion ? 0 : this.snowBurst;

      for (let i = 0; i < count; i++) {
        const idx = i * 3;
        let x = arr[idx];
        let y = arr[idx + 1];
        let z = arr[idx + 2];
        const phase = this.snowData.phases[i];
        const amp = this.snowData.swirlRadius[i];

        x += Math.sin(elapsed * 0.88 + phase) * amp * dt;
        z += Math.cos(elapsed * 0.72 + phase * 1.35) * amp * dt;

        if (swirlBoost > 0.05) {
          const ang = swirlBoost * 2.4 * dt;
          const cosA = Math.cos(ang);
          const sinA = Math.sin(ang);
          const nx = x * cosA - z * sinA;
          const nz = x * sinA + z * cosA;
          x = nx;
          z = nz;
          y += swirlBoost * 0.82 * dt;
        } else {
          y -= this.snowData.baseSpeed[i] * speedMult * dt;
        }

        const dy = y - GLOBE_CENTER_Y;
        const r2 = x * x + dy * dy + z * z;
        if (y < -0.78 || r2 > maxR * maxR) {
          const angle = Math.random() * Math.PI * 2;
          const rad = Math.sqrt(Math.random()) * (maxR * 0.76);
          x = Math.cos(angle) * rad;
          z = Math.sin(angle) * rad;
          y = GLOBE_CENTER_Y + Math.sqrt(Math.max(0.05, maxR * maxR - rad * rad)) * (0.6 + Math.random() * 0.34);
        }

        arr[idx] = x;
        arr[idx + 1] = y;
        arr[idx + 2] = z;
      }
      posAttr.needsUpdate = true;
    }

    this.controls?.update();
    this.renderer.render(this.scene, this.camera);
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.animFrameId);
    this.resizeObserver?.disconnect();
    this.controls?.dispose();
    this.renderer?.dispose();
  }
}
