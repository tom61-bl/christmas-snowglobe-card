import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { OrnamentDisplayItem } from './config';
import { loadCachedImage } from './imageCache';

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
  private starChargeRing: THREE.Mesh | null = null;
  private starChargeStart = -1;
  private frontGifts: { group: THREE.Group; baseRotZ: number; glowMat: THREE.MeshBasicMaterial }[] = [];
  private nextGiftWiggleAt = 3.5;
  private activeGiftWiggle: { idx: number; progress: number } | null = null;
  private meteors: { mesh: THREE.Mesh; start: THREE.Vector3; end: THREE.Vector3; progress: number; delay: number }[] = [];
  private envelopeFrontTex: THREE.CanvasTexture | null = null;
  private envelopeBackTex: THREE.CanvasTexture | null = null;
  private spiralRibbon: THREE.Points | null = null;
  private readonly introStartPos = new THREE.Vector3(0, 1.95, 11.4);
  private readonly tempWorldPos = new THREE.Vector3();
  private isTabHidden = false;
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

  private berryInstancedMesh: THREE.InstancedMesh | null = null;
  private berryMeta: { phase: number; t: number }[] = [];
  private readonly tempColor = new THREE.Color();
  private readonly tempMatrix = new THREE.Matrix4();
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
      const isMobile = window.innerWidth < 768;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.75 : 2));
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
    this.buildSpiralStardustRibbon();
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
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.animate();
  }

  private handleVisibilityChange = (): void => {
    this.isTabHidden = document.visibilityState === 'hidden';
    if (!this.isTabHidden) {
      this.clock.getDelta();
    }
  };

  private setupLights(): void {
    this.hemiLight = new THREE.HemisphereLight(0xfff6e8, 0x3b1521, 1.12);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff1d6, 1.65);
    this.keyLight.position.set(4.2, 6.2, 5.4);
    this.scene.add(this.keyLight);

    this.fillLight = new THREE.DirectionalLight(0xc8dcff, 0.92);
    this.fillLight.position.set(-5.4, 5.8, 2.8);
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

    // Golden charge ring displayed while long-pressing the top star (0 -> 800ms)
    this.starChargeRing = new THREE.Mesh(
      new THREE.RingGeometry(0.22, 0.27, 36),
      new THREE.MeshBasicMaterial({
        color: 0xffeb9e,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.starChargeRing.position.set(0, 2.9, 0);
    this.starChargeRing.visible = false;
    this.scene.add(this.starChargeRing);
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

    const display = `✦  ${label.trim() || '2027'}  ✦`;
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
    const berryPlacements: { x: number; y: number; z: number; phase: number; t: number }[] = [];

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
        berryPlacements.push({
          x: Math.cos(theta) * r,
          y,
          z: Math.sin(theta) * r,
          phase: idx * 1.1 + i * 0.7,
          t: idx / (skirts.length - 1),
        });
      }
    });

    // Batch all 40+ fairy lights into 1 single Draw Call via THREE.InstancedMesh
    if (berryPlacements.length > 0) {
      const berryMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const inst = new THREE.InstancedMesh(berryGeo, berryMat, berryPlacements.length);
      inst.instanceMatrix.setUsage(THREE.StaticDrawUsage);
      berryPlacements.forEach((b, i) => {
        this.tempMatrix.makeTranslation(b.x, b.y, b.z);
        inst.setMatrixAt(i, this.tempMatrix);
        this.tempColor.setHex(0xffd778);
        inst.setColorAt(i, this.tempColor);
        this.berryMeta.push({ phase: b.phase, t: b.t });
      });
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      this.berryInstancedMesh = inst;
      this.treePivot.add(inst);
    }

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

  /**
   * Delicate golden stardust helix spiraling gently around the 6-tier felt tree
   * (inspired by christmas-tree-3d & motion-prompt #015 Particles).
   */
  private buildSpiralStardustRibbon(): void {
    const count = window.innerWidth < 768 ? 110 : 190;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const cGold = new THREE.Color(0xffe69c);
    const cCream = new THREE.Color(0xfff9e6);

    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const turns = 3.8;
      const angle = t * Math.PI * 2 * turns;
      const y = 0.86 + t * 2.58;
      const radius = THREE.MathUtils.lerp(1.42, 0.24, t) + (Math.random() - 0.5) * 0.08;
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = y + (Math.random() - 0.5) * 0.06;
      positions[i * 3 + 2] = Math.sin(angle) * radius;

      const c = i % 3 === 0 ? cCream : cGold;
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.068,
      map: this.createGlowSpriteTexture('#fff4cf'),
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.spiralRibbon = new THREE.Points(geo, mat);
    this.spiralRibbon.renderOrder = 5;
    this.treePivot.add(this.spiralRibbon);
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
    // Matte pastel baubles with metallic crown caps & hanging loops (matching reference photo)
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

    const capGeo = new THREE.CylinderGeometry(0.02, 0.026, 0.024, 14);
    const loopGeo = new THREE.TorusGeometry(0.014, 0.004, 8, 14);
    const makeCanvasTex = (w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      draw(c.getContext('2d')!);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };

    // Batch all 10 baubles (spheres + caps + loops = 30 meshes) into 3 InstancedMesh Draw Calls
    const bSpheres = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 22, 22),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0.1 }),
      baubleSpecs.length,
    );
    const bCaps = new THREE.InstancedMesh(capGeo, this.goldRimMat, baubleSpecs.length);
    const bLoops = new THREE.InstancedMesh(loopGeo, this.goldRimMat, baubleSpecs.length);
    const dummyQ = new THREE.Quaternion();
    const dummyPos = new THREE.Vector3();
    const dummyScale = new THREE.Vector3();

    baubleSpecs.forEach((b, i) => {
      const bx = Math.sin(b.angle) * b.r;
      const bz = Math.cos(b.angle) * b.r;
      dummyPos.set(bx, b.y, bz);
      dummyScale.setScalar(b.size);
      this.tempMatrix.compose(dummyPos, dummyQ, dummyScale);
      bSpheres.setMatrixAt(i, this.tempMatrix);
      this.tempColor.setHex(b.color);
      bSpheres.setColorAt(i, this.tempColor);

      dummyScale.setScalar(1);
      dummyPos.set(bx, b.y + b.size + 0.008, bz);
      this.tempMatrix.compose(dummyPos, dummyQ, dummyScale);
      bCaps.setMatrixAt(i, this.tempMatrix);

      dummyPos.set(bx, b.y + b.size + 0.028, bz);
      this.tempMatrix.compose(dummyPos, dummyQ, dummyScale);
      bLoops.setMatrixAt(i, this.tempMatrix);
    });
    bSpheres.instanceMatrix.needsUpdate = true;
    if (bSpheres.instanceColor) bSpheres.instanceColor.needsUpdate = true;
    bCaps.instanceMatrix.needsUpdate = true;
    bLoops.instanceMatrix.needsUpdate = true;
    this.treePivot.add(bSpheres, bCaps, bLoops);

    const darkInkMat = new THREE.MeshStandardMaterial({ color: 0x241916, roughness: 0.75 });

    // --- Handcrafted Multi-Part Storybook Miniatures (Lathe + Extrude + Tube + Painted Detail) ---

    // 1. Sculpted Santa Figurine (flared velvet cloak with painted gold/fur trim, rosy face, beard, gold crozier staff)
    const santa = new THREE.Group();
    const santaRobeTex = makeCanvasTex(128, 128, (ctx) => {
      ctx.fillStyle = '#cf3b35';
      ctx.fillRect(0, 0, 128, 128);
      ctx.fillStyle = '#faf4e6';
      ctx.fillRect(0, 108, 128, 20);
      ctx.fillStyle = '#ecc262';
      ctx.fillRect(58, 0, 12, 108);
      ctx.fillStyle = '#f6e1a4';
      ctx.fillRect(62, 0, 4, 108);
    });
    const robeProfile = [
      new THREE.Vector2(0.0, -0.09),
      new THREE.Vector2(0.076, -0.09),
      new THREE.Vector2(0.072, -0.02),
      new THREE.Vector2(0.056, 0.06),
      new THREE.Vector2(0.032, 0.085),
    ];
    const robe = new THREE.Mesh(
      new THREE.LatheGeometry(robeProfile, 22),
      new THREE.MeshStandardMaterial({ map: santaRobeTex, roughness: 0.76 }),
    );
    const santaHead = new THREE.Mesh(
      new THREE.SphereGeometry(0.042, 18, 16),
      new THREE.MeshStandardMaterial({ color: 0xf8d8be, roughness: 0.72 }),
    );
    santaHead.position.y = 0.108;
    const sEyeL = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 8, 8), darkInkMat);
    sEyeL.position.set(-0.014, 0.114, 0.036);
    const sEyeR = sEyeL.clone();
    sEyeR.position.x = 0.014;
    const beard = new THREE.Mesh(new THREE.SphereGeometry(0.038, 14, 12), this.creamPaperMat);
    beard.scale.set(1.02, 1.25, 0.65);
    beard.position.set(0, 0.078, 0.026);
    const hatBrim = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.012, 10, 20), this.creamPaperMat);
    hatBrim.rotation.x = Math.PI / 2;
    hatBrim.position.y = 0.136;
    const hat = new THREE.Mesh(
      new THREE.ConeGeometry(0.04, 0.095, 16),
      new THREE.MeshStandardMaterial({ color: 0xcf3b35, roughness: 0.78 }),
    );
    hat.position.set(0, 0.18, -0.005);
    hat.rotation.x = -0.14;
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 10), this.creamPaperMat);
    pom.position.set(0, 0.228, -0.012);
    // Curved golden crozier staff
    const staffCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.068, -0.08, 0.032),
      new THREE.Vector3(0.068, 0.075, 0.032),
      new THREE.Vector3(0.078, 0.112, 0.032),
      new THREE.Vector3(0.096, 0.105, 0.032),
    ]);
    const staff = new THREE.Mesh(new THREE.TubeGeometry(staffCurve, 16, 0.006, 8, false), this.goldRimMat);
    santa.add(robe, santaHead, sEyeL, sEyeR, beard, hatBrim, hat, pom, staff);
    santa.position.set(-0.08, 1.92, 0.68);
    this.treePivot.add(santa);

    // 2. Smiling White Ceramic Mug with Painted Face & Curved Handle
    const mug = new THREE.Group();
    const mugFaceTex = makeCanvasTex(256, 128, (ctx) => {
      ctx.fillStyle = '#fbf7ee';
      ctx.fillRect(0, 0, 256, 128);
      // Cute kawaii eyes + rosy cheeks + smile centered at front UV
      ctx.fillStyle = '#2d2320';
      ctx.beginPath(); ctx.arc(112, 62, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(144, 62, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(232, 134, 134, 0.65)';
      ctx.beginPath(); ctx.ellipse(102, 72, 7, 4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(154, 72, 7, 4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#2d2320';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.arc(128, 69, 8, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    });
    const cupProfile = [
      new THREE.Vector2(0.0, -0.058),
      new THREE.Vector2(0.056, -0.058),
      new THREE.Vector2(0.068, -0.032),
      new THREE.Vector2(0.072, 0.038),
      new THREE.Vector2(0.068, 0.060),
      new THREE.Vector2(0.058, 0.060),
    ];
    const cup = new THREE.Mesh(
      new THREE.LatheGeometry(cupProfile, 26),
      new THREE.MeshStandardMaterial({ map: mugFaceTex, roughness: 0.32, metalness: 0.04 }),
    );
    cup.rotation.y = -Math.PI / 2;
    const cocoa = new THREE.Mesh(
      new THREE.CircleGeometry(0.06, 20),
      new THREE.MeshStandardMaterial({ color: 0x5d311c, roughness: 0.35 }),
    );
    cocoa.rotation.x = -Math.PI / 2;
    cocoa.position.y = 0.054;
    const handleCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.066, 0.032, 0),
      new THREE.Vector3(-0.105, 0.028, 0),
      new THREE.Vector3(-0.105, -0.028, 0),
      new THREE.Vector3(-0.062, -0.032, 0),
    ]);
    const handle = new THREE.Mesh(new THREE.TubeGeometry(handleCurve, 14, 0.011, 8, false), this.creamPaperMat);
    mug.add(cup, cocoa, handle);
    mug.position.set(-0.18, 1.18, 0.96);
    mug.rotation.y = 0.22;
    this.treePivot.add(mug);

    // 3. Flared Lathe Golden Bell with Embossed Rim & Crimson Bow
    const bell = new THREE.Group();
    const bellProfile = [
      new THREE.Vector2(0.016, 0.072),
      new THREE.Vector2(0.034, 0.055),
      new THREE.Vector2(0.048, 0.008),
      new THREE.Vector2(0.076, -0.052),
      new THREE.Vector2(0.088, -0.066),
      new THREE.Vector2(0.076, -0.068),
    ];
    const bellMat = new THREE.MeshStandardMaterial({ color: 0xebbf50, roughness: 0.34, metalness: 0.56, side: THREE.DoubleSide });
    const bellBody = new THREE.Mesh(new THREE.LatheGeometry(bellProfile, 26), bellMat);
    const clapper = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 12), this.goldRimMat);
    clapper.position.y = -0.072;
    const bellLoop = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.006, 8, 14), this.goldRimMat);
    bellLoop.position.y = 0.084;
    const bowL = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.008, 8, 14), this.bowMat);
    bowL.position.set(-0.022, 0.072, 0.014);
    bowL.rotation.z = 0.4;
    const bowR = bowL.clone();
    bowR.position.x = 0.022;
    bowR.rotation.z = -0.4;
    bell.add(bellBody, clapper, bellLoop, bowL, bowR);
    bell.position.set(-0.96, 1.32, 0.34);
    bell.rotation.z = 0.18;
    this.treePivot.add(bell);

    // 4. Curved Musical Sheet Scroll with Painted Staff & Notes
    const scroll = new THREE.Group();
    const scoreTex = makeCanvasTex(128, 160, (ctx) => {
      ctx.fillStyle = '#fcf6e8';
      ctx.fillRect(0, 0, 128, 160);
      ctx.strokeStyle = 'rgba(72, 54, 42, 0.55)';
      ctx.lineWidth = 1.4;
      for (let group = 0; group < 3; group++) {
        const base = 24 + group * 44;
        for (let l = 0; l < 5; l++) {
          ctx.beginPath(); ctx.moveTo(14, base + l * 5); ctx.lineTo(114, base + l * 5); ctx.stroke();
        }
        ctx.fillStyle = '#3b261c';
        for (let n = 0; n < 4; n++) {
          const nx = 26 + n * 24;
          const ny = base + ((n * 7 + group * 3) % 18);
          ctx.beginPath(); ctx.ellipse(nx, ny, 4.2, 3, -0.3, 0, Math.PI * 2); ctx.fill();
          ctx.fillRect(nx + 3, ny - 15, 1.8, 15);
        }
      }
    });
    const sheet = new THREE.Mesh(
      new THREE.PlaneGeometry(0.115, 0.145, 6, 10),
      new THREE.MeshStandardMaterial({ map: scoreTex, roughness: 0.85, side: THREE.DoubleSide }),
    );
    // Gentle S-wave curve on the parchment
    const sPos = sheet.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < sPos.count; i++) {
      const py = sPos.getY(i);
      sPos.setZ(i, Math.sin(py * 24) * 0.012);
    }
    sheet.geometry.computeVertexNormals();
    const topRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.125, 14), this.creamPaperMat);
    topRoll.rotation.z = Math.PI / 2;
    topRoll.position.set(0, 0.072, 0.01);
    const botRoll = topRoll.clone();
    botRoll.position.set(0, -0.072, -0.01);
    scroll.add(sheet, topRoll, botRoll);
    scroll.position.set(0.76, 1.32, 0.66);
    scroll.rotation.y = 0.72;
    this.treePivot.add(scroll);

    // 5. Sculpted Classical Wooden Violin (Extruded figure-8 spruce body + painted f-holes + ebony neck + 4 strings)
    const violin = new THREE.Group();
    const violinShape = new THREE.Shape();
    violinShape.moveTo(0, -0.088);
    violinShape.bezierCurveTo(0.062, -0.088, 0.068, -0.032, 0.032, -0.008);
    violinShape.bezierCurveTo(0.022, 0.006, 0.022, 0.022, 0.042, 0.034);
    violinShape.bezierCurveTo(0.056, 0.052, 0.042, 0.086, 0, 0.086);
    violinShape.bezierCurveTo(-0.042, 0.086, -0.056, 0.052, -0.042, 0.034);
    violinShape.bezierCurveTo(-0.022, 0.022, -0.022, 0.006, -0.032, -0.008);
    violinShape.bezierCurveTo(-0.068, -0.032, -0.062, -0.088, 0, -0.088);
    const violinGeo = new THREE.ExtrudeGeometry(violinShape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.004,
      bevelSegments: 2,
    });
    violinGeo.center();
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x8d5029, roughness: 0.45, metalness: 0.08 });
    const vBody = new THREE.Mesh(violinGeo, woodMat);
    const vNeck = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.11, 0.012), darkInkMat);
    vNeck.position.set(0, 0.115, 0.008);
    const vFingerboard = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.12, 0.008), darkInkMat);
    vFingerboard.position.set(0, 0.065, 0.016);
    const vTail = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.036, 0.008), darkInkMat);
    vTail.position.set(0, -0.055, 0.016);
    const vBridge = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.006, 0.012), this.creamPaperMat);
    vBridge.position.set(0, -0.018, 0.018);
    const vScroll = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.005, 8, 12), woodMat);
    vScroll.position.set(0, 0.172, 0.006);
    violin.add(vBody, vNeck, vFingerboard, vTail, vBridge, vScroll);
    violin.position.set(-0.62, 0.78, 0.96);
    violin.rotation.y = -0.55;
    this.treePivot.add(violin);

    // 6. Miniature Snowman Globe Charm (wood plinth + top-hat snowman + glossy glass dome)
    const miniGlobe = new THREE.Group();
    const miniBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.064, 0.076, 0.038, 18),
      new THREE.MeshStandardMaterial({ color: 0xd9b366, roughness: 0.42, metalness: 0.4 }),
    );
    miniBase.position.y = -0.056;
    const miniBody = new THREE.Mesh(new THREE.SphereGeometry(0.036, 14, 14), this.creamPaperMat);
    miniBody.position.y = -0.014;
    const miniHead = new THREE.Mesh(new THREE.SphereGeometry(0.024, 14, 14), this.creamPaperMat);
    miniHead.position.y = 0.032;
    const miniScarf = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.006, 8, 14), this.bowMat);
    miniScarf.rotation.x = Math.PI / 2;
    miniScarf.position.y = 0.012;
    const miniHat = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.022, 12), darkInkMat);
    miniHat.position.y = 0.058;
    const miniGlass = new THREE.Mesh(
      new THREE.SphereGeometry(0.084, 20, 18),
      new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.24, roughness: 0.06, clearcoat: 1, depthWrite: false }),
    );
    miniGlobe.add(miniBase, miniBody, miniHead, miniScarf, miniHat, miniGlass);
    miniGlobe.position.set(-0.36, 1.88, 0.84);
    this.treePivot.add(miniGlobe);

    // 7. Golden Gothic Cathedral (multi-spire facade with painted arched windows — reference photo centerpiece!)
    const cathedral = new THREE.Group();
    const cathTex = makeCanvasTex(256, 160, (ctx) => {
      ctx.fillStyle = '#efc65d';
      ctx.fillRect(0, 0, 256, 160);
      ctx.fillStyle = '#5c4116';
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 7; col++) {
          const x = 18 + col * 34;
          const y = 34 + row * 62;
          ctx.beginPath();
          ctx.arc(x + 8, y, 8, Math.PI, 0);
          ctx.lineTo(x + 16, y + 32);
          ctx.lineTo(x, y + 32);
          ctx.closePath();
          ctx.fill();
        }
      }
    });
    const cathMat = new THREE.MeshStandardMaterial({ color: 0xefc65d, roughness: 0.42, metalness: 0.36 });
    const cathFrontMat = new THREE.MeshStandardMaterial({ map: cathTex, roughness: 0.45, metalness: 0.3 });
    const cathBase = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.115, 0.062), [
      cathMat, cathMat, cathMat, cathMat, cathFrontMat, cathFrontMat,
    ]);
    const centerTower = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.095, 0.066), cathMat);
    centerTower.position.y = 0.092;
    const spireCenter = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.145, 4), cathMat);
    spireCenter.position.y = 0.205;
    spireCenter.rotation.y = Math.PI / 4;
    const towerL = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.07, 0.056), cathMat);
    towerL.position.set(-0.082, 0.08, 0);
    const spireL = new THREE.Mesh(new THREE.ConeGeometry(0.026, 0.105, 4), cathMat);
    spireL.position.set(-0.082, 0.165, 0);
    spireL.rotation.y = Math.PI / 4;
    const towerR = towerL.clone();
    towerR.position.x = 0.082;
    const spireR = spireL.clone();
    spireR.position.x = 0.082;
    cathedral.add(cathBase, centerTower, spireCenter, towerL, spireL, towerR, spireR);
    cathedral.position.set(0.02, 0.92, 1.24);
    this.treePivot.add(cathedral);

    // 8. Sculpted Golden Angel (Lathe gown + curved extruded feathered wings + floating halo)
    const angel = new THREE.Group();
    const angelMat = new THREE.MeshStandardMaterial({ color: 0xf1cb68, roughness: 0.38, metalness: 0.42 });
    const aGown = new THREE.Mesh(
      new THREE.LatheGeometry(
        [new THREE.Vector2(0, -0.075), new THREE.Vector2(0.056, -0.075), new THREE.Vector2(0.032, 0.02), new THREE.Vector2(0.018, 0.06)],
        18,
      ),
      angelMat,
    );
    const aHead = new THREE.Mesh(new THREE.SphereGeometry(0.028, 14, 14), angelMat);
    aHead.position.y = 0.084;
    const aHalo = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.004, 8, 18), this.goldRimMat);
    aHalo.rotation.x = Math.PI / 2;
    aHalo.position.y = 0.118;
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0);
    wingShape.quadraticCurveTo(0.055, 0.048, 0.092, 0.018);
    wingShape.quadraticCurveTo(0.062, -0.018, 0, -0.024);
    wingShape.closePath();
    const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.002 });
    const wingR = new THREE.Mesh(wingGeo, angelMat);
    wingR.position.set(0.012, 0.04, -0.012);
    const wingL = wingR.clone();
    wingL.scale.x = -1;
    wingL.position.x = -0.012;
    angel.add(aGown, aHead, aHalo, wingL, wingR);
    angel.position.set(0.0, 2.76, 0.56);
    this.treePivot.add(angel);

    // 9. Teal Knit Christmas Stocking (curved extruded stocking + fluffy cream cuff + gold heel)
    const stocking = new THREE.Group();
    const sockShape = new THREE.Shape();
    sockShape.moveTo(-0.028, 0.06);
    sockShape.lineTo(0.028, 0.06);
    sockShape.lineTo(0.028, -0.022);
    sockShape.quadraticCurveTo(0.072, -0.032, 0.072, -0.064);
    sockShape.quadraticCurveTo(0.072, -0.092, 0.016, -0.092);
    sockShape.lineTo(-0.028, -0.086);
    sockShape.closePath();
    const sockGeo = new THREE.ExtrudeGeometry(sockShape, { depth: 0.028, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.008, bevelSegments: 2 });
    sockGeo.center();
    const tealMat = new THREE.MeshStandardMaterial({ color: 0x3f8f94, roughness: 0.86 });
    const sockMesh = new THREE.Mesh(sockGeo, tealMat);
    const sCuff = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.028, 0.052), this.creamPaperMat);
    sCuff.position.set(-0.018, 0.074, 0);
    stocking.add(sockMesh, sCuff);
    stocking.position.set(0.46, 2.66, 0.36);
    stocking.rotation.y = 0.5;
    this.treePivot.add(stocking);

    // 10. Sculpted Grey Elephant with Curved Trunk, Floppy Ears, 4 Legs & Embroidered Crimson Blanket
    const elephant = new THREE.Group();
    const greyMat = new THREE.MeshStandardMaterial({ color: 0xa2a7aa, roughness: 0.78 });
    const eBody = new THREE.Mesh(new THREE.SphereGeometry(0.062, 16, 14), greyMat);
    eBody.scale.set(1.25, 0.92, 0.78);
    const eHead = new THREE.Mesh(new THREE.SphereGeometry(0.042, 14, 14), greyMat);
    eHead.position.set(-0.068, 0.018, 0);
    const earL = new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 10), greyMat);
    earL.scale.set(0.85, 1.15, 0.25);
    earL.position.set(-0.056, 0.016, 0.036);
    const earR = earL.clone();
    earR.position.z = -0.036;
    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.098, 0.014, 0),
      new THREE.Vector3(-0.122, -0.012, 0),
      new THREE.Vector3(-0.132, 0.008, 0),
    ]);
    const eTrunk = new THREE.Mesh(new THREE.TubeGeometry(trunkCurve, 12, 0.011, 8, false), greyMat);
    const eLegGeo = new THREE.CylinderGeometry(0.014, 0.015, 0.052, 10);
    for (const [lx, lz] of [[-0.04, 0.025], [-0.04, -0.025], [0.042, 0.025], [0.042, -0.025]]) {
      const leg = new THREE.Mesh(eLegGeo, greyMat);
      leg.position.set(lx, -0.056, lz);
      elephant.add(leg);
    }
    const eSaddle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.056, 0.056, 0.068, 16, 1, false, -0.9, 1.8),
      new THREE.MeshStandardMaterial({ color: 0xd13e38, roughness: 0.76, side: THREE.DoubleSide }),
    );
    eSaddle.rotation.z = Math.PI / 2;
    eSaddle.position.set(0.004, 0.012, 0);
    elephant.add(eBody, eHead, earL, earR, eTrunk, eSaddle);
    elephant.position.set(-0.42, 1.38, 1.04);
    elephant.rotation.y = -0.35;
    this.treePivot.add(elephant);

    // 11. Sculpted White Figure Ice Skate (contoured boot + stanchions + chrome runner blade)
    const skate = new THREE.Group();
    const bootShape = new THREE.Shape();
    bootShape.moveTo(-0.036, 0.058);
    bootShape.lineTo(0.016, 0.058);
    bootShape.lineTo(0.022, -0.012);
    bootShape.quadraticCurveTo(0.072, -0.024, 0.074, -0.048);
    bootShape.lineTo(-0.036, -0.048);
    bootShape.closePath();
    const bootGeo = new THREE.ExtrudeGeometry(bootShape, { depth: 0.036, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.006, bevelSegments: 2 });
    bootGeo.center();
    const boot = new THREE.Mesh(bootGeo, this.creamPaperMat);
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe6ecef, metalness: 0.9, roughness: 0.16 });
    const bladeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.062, -0.072, 0),
      new THREE.Vector3(0.068, -0.072, 0),
      new THREE.Vector3(0.088, -0.056, 0),
    ]);
    const blade = new THREE.Mesh(new THREE.TubeGeometry(bladeCurve, 14, 0.0055, 8, false), chromeMat);
    const st1 = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.026, 8), chromeMat);
    st1.position.set(-0.024, -0.058, 0);
    const st2 = st1.clone();
    st2.position.x = 0.034;
    skate.add(boot, blade, st1, st2);
    skate.position.set(0.68, 1.42, 0.88);
    skate.rotation.y = 0.55;
    this.treePivot.add(skate);

    // 12. Mini Red Vintage Tram (multi-pane glowing cream windows + brass headlight + roof pantograph)
    const tram = new THREE.Group();
    const tramTex = makeCanvasTex(256, 128, (ctx) => {
      ctx.fillStyle = '#c93430';
      ctx.fillRect(0, 0, 256, 128);
      ctx.fillStyle = '#f2cc6c';
      ctx.fillRect(0, 74, 256, 8);
      ctx.fillStyle = '#fff3cf';
      for (let i = 0; i < 4; i++) {
        ctx.fillRect(20 + i * 56, 22, 42, 44);
      }
    });
    const tramSideMat = new THREE.MeshStandardMaterial({ map: tramTex, roughness: 0.52 });
    const tramRedMat = new THREE.MeshStandardMaterial({ color: 0xc93430, roughness: 0.55 });
    const tramBody = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.096, 0.072), [
      tramRedMat, tramRedMat, tramRedMat, tramRedMat, tramSideMat, tramSideMat,
    ]);
    const tramRoof = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.036, 0.162, 12, 1, false, 0, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0x3b241c, roughness: 0.78 }),
    );
    tramRoof.rotation.z = Math.PI / 2;
    tramRoof.rotation.x = -Math.PI / 2;
    tramRoof.scale.set(1, 1, 0.45);
    tramRoof.position.y = 0.048;
    const panto = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.004, 6, 4), this.goldRimMat);
    panto.position.y = 0.076;
    tram.add(tramBody, tramRoof, panto);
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

      // Subtle golden light seam peeking under front gift lids for interactive affordance
      if (g.pos[2] > 0) {
        const glowMat = new THREE.MeshBasicMaterial({
          color: 0xffe494,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const seam = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.022, d + 0.04), glowMat);
        seam.position.y = h / 2 - 0.012;
        group.add(seam);
        this.frontGifts.push({ group, baseRotZ: 0, glowMat });
      }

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

    if (item.style === 'stamp' && item.photoUrl) {
      // F2 · 复古齿孔邮票相框 (Perforated cotton stamp plaque + crimson postmark)
      const w = 0.42;
      const h = 0.48;
      const depth = 0.022;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), this.creamPaperMat);
      frame.userData.ornamentIndex = idx;
      ornament.add(frame);

      const innerTrim = new THREE.Mesh(
        new THREE.BoxGeometry(w - 0.036, h - 0.044, depth * 1.06),
        this.goldRimMat,
      );
      innerTrim.userData.ornamentIndex = idx;
      ornament.add(innerTrim);

      // Tiny postage stamp corner cancel ring
      const postmark = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.005, 8, 18), this.bowMat);
      postmark.position.set(w * 0.34, h * 0.35, depth * 0.64);
      ornament.add(postmark);

      const photoMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.02 });
      const photoPlane = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.8, h * 0.76), photoMat);
      photoPlane.position.set(0, 0.016, depth * 0.58);
      photoPlane.userData.ornamentIndex = idx;
      ornament.add(photoPlane);

      this.loadCroppedOrnamentTexture(item.photoUrl, (tex) => {
        if (this.disposed) { tex.dispose(); return; }
        photoMat.map = tex;
        photoMat.needsUpdate = true;
      });

      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.008, 8, 16), this.goldRimMat);
      hook.position.y = h / 2 + 0.024;
      ornament.add(hook);

      this.pickableOrnaments.push(frame, photoPlane, innerTrim);
    } else if (item.style === 'fluted' && item.photoUrl) {
      // F4 · 长虹液态玻璃折射框 (Translucent ribbed crystal glass slab)
      const w = 0.42;
      const h = 0.48;
      const depth = 0.032;
      const glassFrameMat = new THREE.MeshPhysicalMaterial({
        color: 0xeef6ff,
        transparent: true,
        opacity: 0.42,
        roughness: 0.14,
        metalness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.08,
      });
      const slab = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), glassFrameMat);
      slab.userData.ornamentIndex = idx;
      ornament.add(slab);

      const photoMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.38, metalness: 0.04 });
      const photoPlane = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.78, h * 0.78), photoMat);
      photoPlane.position.set(0, 0, depth * 0.54);
      photoPlane.userData.ornamentIndex = idx;
      ornament.add(photoPlane);

      this.loadCroppedOrnamentTexture(item.photoUrl, (tex) => {
        if (this.disposed) { tex.dispose(); return; }
        photoMat.map = tex;
        photoMat.needsUpdate = true;
      });

      const wireMat = new THREE.MeshStandardMaterial({ color: 0xe6eef4, metalness: 0.85, roughness: 0.2 });
      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.007, 8, 16), wireMat);
      hook.position.y = h / 2 + 0.024;
      ornament.add(hook);

      this.pickableOrnaments.push(slab, photoPlane);
    } else if (item.style === 'wreath' && item.photoUrl) {
      // F5 · 手工毛毡刺绣花环框 (Plush pine felt wreath + holly berries + crimson bow)
      const radius = 0.25;
      const feltWreathMat = new THREE.MeshStandardMaterial({ color: 0x2b5a3c, roughness: 0.94, metalness: 0.01 });
      const wreathRing = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.046, 14, 36), feltWreathMat);
      wreathRing.userData.ornamentIndex = idx;
      ornament.add(wreathRing);

      const backDisc = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, 0.026, 28), feltWreathMat);
      backDisc.rotation.x = Math.PI / 2;
      backDisc.position.z = -0.016;
      backDisc.userData.ornamentIndex = idx;
      ornament.add(backDisc);

      // 3 crimson holly berries at crown + gold embroidered knots around ring
      for (let b = -1; b <= 1; b++) {
        const berry = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 10), this.bowMat);
        berry.position.set(b * 0.026, radius + 0.012, 0.038);
        ornament.add(berry);
      }
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + 0.35;
        const knot = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 8), this.goldRimMat);
        knot.position.set(Math.cos(a) * radius, Math.sin(a) * radius, 0.042);
        ornament.add(knot);
      }

      const photoMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.02 });
      const photoDisc = new THREE.Mesh(new THREE.CircleGeometry(radius - 0.036, 32), photoMat);
      photoDisc.position.z = 0.014;
      photoDisc.userData.ornamentIndex = idx;
      ornament.add(photoDisc);

      this.loadCroppedOrnamentTexture(item.photoUrl, (tex) => {
        if (this.disposed) { tex.dispose(); return; }
        photoMat.map = tex;
        photoMat.needsUpdate = true;
      });

      this.pickableOrnaments.push(wreathRing, backDisc, photoDisc);
    } else if (item.style === 'film' && item.photoUrl) {
      // F6 · 35mm 复古暗房胶片框 (Matte black film slide + translucent sprocket holes)
      const w = 0.46;
      const h = 0.44;
      const depth = 0.018;
      const filmMat = new THREE.MeshStandardMaterial({ color: 0x181615, roughness: 0.52, metalness: 0.14 });
      const slide = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), filmMat);
      slide.userData.ornamentIndex = idx;
      ornament.add(slide);

      // Left & right sprocket hole markers
      const sprocketGeo = new THREE.BoxGeometry(0.026, 0.034, depth * 1.15);
      for (let s = -2; s <= 2; s++) {
        const sl = new THREE.Mesh(sprocketGeo, this.creamPaperMat);
        sl.position.set(-w * 0.43, s * 0.072, 0);
        const sr = sl.clone();
        sr.position.x = w * 0.43;
        ornament.add(sl, sr);
      }

      const photoMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.36, metalness: 0.02 });
      const photoPlane = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.68, h * 0.78), photoMat);
      photoPlane.position.set(0, 0, depth * 0.58);
      photoPlane.userData.ornamentIndex = idx;
      ornament.add(photoPlane);

      this.loadCroppedOrnamentTexture(item.photoUrl, (tex) => {
        if (this.disposed) { tex.dispose(); return; }
        photoMat.map = tex;
        photoMat.needsUpdate = true;
      });

      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.007, 8, 14), this.goldRimMat);
      hook.position.y = h / 2 + 0.022;
      ornament.add(hook);

      this.pickableOrnaments.push(slide, photoPlane);
    } else if (item.style === 'polaroid' && item.photoUrl) {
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
      // Exquisite Handcrafted Folded Holiday Envelope (burgundy-gold V-flap + golden star seal + twine, never a red dot on white!)
      if (!this.envelopeFrontTex) {
        const fc = document.createElement('canvas');
        fc.width = 256;
        fc.height = 192;
        const fctx = fc.getContext('2d')!;
        // Warm vintage linen base
        fctx.fillStyle = '#f5ead6';
        fctx.fillRect(0, 0, 256, 192);
        // Subtle diagonal fold lines at bottom
        fctx.strokeStyle = 'rgba(170, 134, 72, 0.45)';
        fctx.lineWidth = 2.5;
        fctx.beginPath();
        fctx.moveTo(0, 192);
        fctx.lineTo(128, 86);
        fctx.lineTo(256, 192);
        fctx.stroke();
        // Rich cranberry-burgundy V-flap with champagne-gold trim
        fctx.fillStyle = '#7e1830';
        fctx.beginPath();
        fctx.moveTo(0, 0);
        fctx.lineTo(256, 0);
        fctx.lineTo(128, 108);
        fctx.closePath();
        fctx.fill();
        fctx.strokeStyle = '#e8c474';
        fctx.lineWidth = 4;
        fctx.beginPath();
        fctx.moveTo(4, 4);
        fctx.lineTo(128, 106);
        fctx.lineTo(252, 4);
        fctx.stroke();
        // Outer gold border
        fctx.strokeStyle = '#cda352';
        fctx.lineWidth = 6;
        fctx.strokeRect(3, 3, 250, 186);
        // Bottom calligraphy flourish
        fctx.fillStyle = '#6c4f32';
        fctx.font = 'italic 20px Georgia, serif';
        fctx.textAlign = 'center';
        fctx.fillText('Merry Christmas', 128, 166);
        this.envelopeFrontTex = new THREE.CanvasTexture(fc);
        this.envelopeFrontTex.colorSpace = THREE.SRGBColorSpace;
      }
      if (!this.envelopeBackTex) {
        const bc = document.createElement('canvas');
        bc.width = 256;
        bc.height = 192;
        const bctx = bc.getContext('2d')!;
        bctx.fillStyle = '#f5ead6';
        bctx.fillRect(0, 0, 256, 192);
        bctx.strokeStyle = '#cda352';
        bctx.lineWidth = 6;
        bctx.strokeRect(3, 3, 250, 186);
        // Tiny postage stamp in top-right corner
        bctx.fillStyle = '#214c38';
        bctx.fillRect(194, 20, 38, 46);
        bctx.strokeStyle = '#f5ead6';
        bctx.lineWidth = 2;
        bctx.strokeRect(198, 24, 30, 38);
        // Address lines
        bctx.strokeStyle = 'rgba(130, 102, 68, 0.5)';
        bctx.lineWidth = 2;
        for (let l = 0; l < 3; l++) {
          bctx.beginPath();
          bctx.moveTo(34, 96 + l * 26);
          bctx.lineTo(212, 96 + l * 26);
          bctx.stroke();
        }
        this.envelopeBackTex = new THREE.CanvasTexture(bc);
        this.envelopeBackTex.colorSpace = THREE.SRGBColorSpace;
      }

      const w = 0.40;
      const h = 0.29;
      const depth = 0.024;
      const edgeMat = new THREE.MeshStandardMaterial({ color: 0xe2c382, roughness: 0.5, metalness: 0.28 });
      const frontMat = new THREE.MeshStandardMaterial({ map: this.envelopeFrontTex, roughness: 0.72, metalness: 0.06 });
      const backMat = new THREE.MeshStandardMaterial({ map: this.envelopeBackTex, roughness: 0.75, metalness: 0.04 });
      const envBox = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, depth),
        [edgeMat, edgeMat, edgeMat, edgeMat, frontMat, backMat],
      );
      envBox.userData.ornamentIndex = idx;
      ornament.add(envBox);

      // Raised champagne-gold star wax seal at the V-flap tip (replaces the red dot!)
      const goldSeal = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.038, 0.014, 18), this.goldRimMat);
      goldSeal.rotation.x = Math.PI / 2;
      goldSeal.position.set(0, -0.012, depth * 0.58);
      goldSeal.userData.ornamentIndex = idx;
      ornament.add(goldSeal);

      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.008, 8, 16), this.goldRimMat);
      hook.position.y = h / 2 + 0.022;
      ornament.add(hook);

      this.pickableOrnaments.push(envBox, goldSeal);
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
    void loadCachedImage(src)
      .then((img) => {
        if (this.disposed) return;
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
      })
      .catch(() => {
        // Ignore broken image
      });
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

    // Dual-layer hand-blown crystal Fresnel rim + lunar specular highlight
    const rimMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uWarmColor: { value: new THREE.Color(0xfff1cf) },
        uMoonColor: { value: new THREE.Color(0xc8e0ff) },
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
        uniform vec3 uWarmColor;
        uniform vec3 uMoonColor;
        varying vec3 vNormal;
        varying vec3 vViewDir;
        void main() {
          vec3 N = normalize(vNormal);
          vec3 V = normalize(vViewDir);
          float ndotv = clamp(dot(N, V), 0.0, 1.0);
          float rim = pow(1.0 - ndotv, 3.6);
          // Cool lunar rim on top-left, warm champagne highlight on top-right
          vec3 moonDir = normalize(vec3(-0.68, 0.62, 0.42));
          vec3 warmDir = normalize(vec3(0.58, 0.72, 0.44));
          float moonSpec = pow(max(dot(reflect(-moonDir, N), V), 0.0), 26.0);
          float warmSpec = pow(max(dot(reflect(-warmDir, N), V), 0.0), 34.0);
          float leftMask = smoothstep(0.2, -0.7, N.x);
          vec3 rimCol = mix(uWarmColor, uMoonColor, leftMask * 0.65);
          vec3 col = rimCol * (rim * 0.46) + uMoonColor * (moonSpec * 0.34) + uWarmColor * (warmSpec * 0.42);
          float alpha = clamp(rim * 0.48 + moonSpec * 0.34 + warmSpec * 0.42, 0.0, 0.72);
          gl_FragColor = vec4(col, alpha);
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
    controls.autoRotate = false;
    controls.autoRotateSpeed = 0.55;
    this.autoOrbit = false;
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
          this.starChargeStart = performance.now();
          window.clearTimeout(this.starHoldTimer);
          this.starHoldTimer = window.setTimeout(() => {
            this.starHoldTriggered = true;
            this.starChargeStart = -1;
            if (this.starChargeRing) this.starChargeRing.visible = false;
            this.starWaveTime = this.clock.elapsedTime;
            this.starSpinProgress = 0;
            this.starRingProgress = 0;
            this.launchMeteorShower();
            this.starGroup?.getWorldPosition(this.tempWorldPos);
            this.spawnBurstParticles(this.tempWorldPos, [0xfff2b2, 0xf5cc62, 0xffffff], 58, 0.65, 1.5, 0.075);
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
      this.starChargeStart = -1;
      if (this.starChargeRing) this.starChargeRing.visible = false;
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
      this.starChargeStart = -1;
      if (this.starChargeRing) this.starChargeRing.visible = false;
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
    if (this.isTabHidden) return;

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const elapsed = this.clock.elapsedTime;

    // 0. Cinematic Dolly-In entrance (zero per-frame allocations)
    if (!this.reducedMotion && this.introProgress < 1) {
      this.introProgress = Math.min(1, this.introProgress + dt * 0.72);
      const ease = 1 - Math.pow(1 - this.introProgress, 3);
      this.camera.position.lerpVectors(this.introStartPos, DEFAULT_CAMERA_POS, ease);
    }

    if (this.causticsMat) {
      this.causticsMat.uniforms.uTime.value = elapsed;
    }

    if (this.spiralRibbon && !this.reducedMotion) {
      this.spiralRibbon.rotation.y = elapsed * 0.16;
      (this.spiralRibbon.material as THREE.PointsMaterial).opacity = 0.62 + Math.sin(elapsed * 1.8) * 0.18;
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

    // Periodic Gift Box Affordance: every ~6s, 1 front gift gently wiggles + lid seam glows gold
    if (!this.reducedMotion && this.frontGifts.length > 0) {
      if (!this.activeGiftWiggle && elapsed >= this.nextGiftWiggleAt) {
        this.activeGiftWiggle = {
          idx: Math.floor(Math.random() * this.frontGifts.length),
          progress: 0,
        };
      }
      if (this.activeGiftWiggle) {
        const g = this.frontGifts[this.activeGiftWiggle.idx];
        this.activeGiftWiggle.progress += dt * 0.9;
        const p = this.activeGiftWiggle.progress;
        if (p < 1) {
          g.group.rotation.z = g.baseRotZ + Math.sin(p * Math.PI * 4) * 0.055 * (1 - p);
          g.glowMat.opacity = Math.sin(p * Math.PI) * 0.75;
        } else {
          g.group.rotation.z = g.baseRotZ;
          g.glowMat.opacity = 0;
          this.activeGiftWiggle = null;
          this.nextGiftWiggleAt = elapsed + 5.5 + Math.random() * 1.5;
        }
      }
    }

    // Star Long-Press Charging Ring (0 -> 800ms)
    if (this.starChargeRing && this.starChargeStart > 0) {
      const p = Math.min(1, (performance.now() - this.starChargeStart) / 800);
      this.starChargeRing.visible = true;
      this.starChargeRing.lookAt(this.camera.position);
      const scale = 2.4 - p * 1.55;
      this.starChargeRing.scale.set(scale, scale, 1);
      (this.starChargeRing.material as THREE.MeshBasicMaterial).opacity = 0.2 + p * 0.78;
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
      if (this.berryInstancedMesh && this.berryInstancedMesh.instanceColor) {
        for (let i = 0; i < this.berryMeta.length; i++) {
          const { phase: p, t } = this.berryMeta[i];
          let brightness = 0.72 + Math.sin(elapsed * 2.0 + p) * 0.24;
          if (waveActive) {
            const wavePos = 1 - waveAge / 1.8;
            const dist = Math.abs(t - wavePos);
            if (dist < 0.24) brightness += (1 - dist / 0.24) * 0.9;
          }
          this.tempColor.setRGB(
            Math.min(1, 0.98 * brightness),
            Math.min(1, 0.82 * brightness),
            Math.min(1, 0.38 * brightness),
          );
          this.berryInstancedMesh.setColorAt(i, this.tempColor);
        }
        this.berryInstancedMesh.instanceColor.needsUpdate = true;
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
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    cancelAnimationFrame(this.animFrameId);
    this.resizeObserver?.disconnect();
    this.controls?.dispose();
    this.renderer?.dispose();
  }
}
