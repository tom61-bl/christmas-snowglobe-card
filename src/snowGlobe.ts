import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { OrnamentDisplayItem } from './config';

export interface SnowGlobeOptions {
  canvas: HTMLCanvasElement;
  initialOrnaments: OrnamentDisplayItem[];
  year: string;
  onSelectOrnament: (index: number) => void;
  onEasterEgg: (kind: 'tree-shake' | 'star-sparkle' | 'globe-shake') => void;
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

const DEFAULT_CAMERA_POS = new THREE.Vector3(0, 1.22, 8.15);
const DEFAULT_TARGET = new THREE.Vector3(0, 0.44, 0);
const GLOBE_RADIUS = 2.08;
const GLOBE_CENTER_Y = 0.56;

export class SnowGlobeScene {
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls | null = null;
  private animFrameId = 0;
  private clock = new THREE.Clock();

  // Tree pivot for spring-damped physical wobble easter egg
  private treePivot = new THREE.Group();
  private ornamentsGroup = new THREE.Group();
  private pickableOrnaments: THREE.Object3D[] = [];
  private treeHitMeshes: THREE.Object3D[] = [];
  private starHitMesh: THREE.Object3D | null = null;
  private pedestalHitMesh: THREE.Object3D | null = null;
  private ornamentIds = new Set<string>();
  private popInQueue: PopInEntry[] = [];

  private lightBulbs: THREE.Mesh[] = [];
  private starMesh: THREE.Mesh | null = null;
  private starHalo: THREE.Sprite | null = null;
  private starPointLight: THREE.PointLight | null = null;
  private starWaveTime = -10;

  // Spring wobble physics state (2nd-order damped harmonic oscillator)
  private wobbleX = 0;
  private wobbleZ = 0;
  private wobbleVelX = 0;
  private wobbleVelZ = 0;

  // Custom GLSL snow particles
  private snowPoints: THREE.Points | null = null;
  private snowMaterial: THREE.ShaderMaterial | null = null;
  private snowData: SnowData | null = null;
  private snowBurst = 0;

  private autoOrbit = true;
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

  // Shared materials for ornaments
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
      renderer.toneMappingExposure = 1.18;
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
    this.scene.environmentIntensity = 0.58;
    pmrem.dispose();

    this.goldRimMat = new THREE.MeshStandardMaterial({
      color: 0xe6c684,
      metalness: 0.84,
      roughness: 0.2,
    });
    this.backPlateMat = new THREE.MeshStandardMaterial({
      color: 0xc9a562,
      metalness: 0.74,
      roughness: 0.3,
    });
    this.bowMat = new THREE.MeshStandardMaterial({
      color: 0x8b1e30,
      roughness: 0.44,
      metalness: 0.1,
    });
    this.creamPaperMat = new THREE.MeshStandardMaterial({
      color: 0xfcf6e8,
      roughness: 0.78,
      metalness: 0.02,
    });

    this.treePivot.position.y = -0.86;
    this.treePivot.add(this.ornamentsGroup);
    this.scene.add(this.treePivot);

    this.setupLights();
    this.buildBaseAndSnowFloor();
    this.buildSculptedPineTree();
    this.buildGifts();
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
    const hemi = new THREE.HemisphereLight(0xfff4df, 0x163127, 1.05);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffe7be, 1.75);
    key.position.set(4.5, 6.4, 5.2);
    this.scene.add(key);

    const coolFill = new THREE.DirectionalLight(0xcbe0d8, 0.88);
    coolFill.position.set(-5.0, 3.0, -3.2);
    this.scene.add(coolFill);

    const warmRim = new THREE.DirectionalLight(0xf6d594, 1.05);
    warmRim.position.set(0.4, 4.2, -5.6);
    this.scene.add(warmRim);

    this.starPointLight = new THREE.PointLight(0xffd67d, 1.65, 5.5, 1.5);
    this.starPointLight.position.set(0, 2.04, 0);
    this.scene.add(this.starPointLight);

    const candleWarmth = new THREE.PointLight(0xffc971, 0.9, 4.4, 1.7);
    candleWarmth.position.set(0, 0.55, 0.45);
    this.scene.add(candleWarmth);
  }

  private buildBaseAndSnowFloor(): void {
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xdab672,
      metalness: 0.82,
      roughness: 0.24,
    });
    const darkGoldMat = new THREE.MeshStandardMaterial({
      color: 0x99763a,
      metalness: 0.76,
      roughness: 0.34,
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

    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.50, 0.028, 16, 64), darkGoldMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -1.46;
    this.scene.add(ring);

    const plaqueTex = this.createYearPlaqueTexture(this.opts.year);
    const plaque = new THREE.Mesh(
      new THREE.CylinderGeometry(1.495, 1.54, 0.32, 32, 1, true, -0.34, 0.68),
      new THREE.MeshStandardMaterial({ map: plaqueTex, metalness: 0.58, roughness: 0.3 }),
    );
    plaque.position.y = -1.26;
    this.scene.add(plaque);

    const snowMat = new THREE.MeshStandardMaterial({
      color: 0xfbf7ee,
      roughness: 0.84,
      metalness: 0.03,
    });
    const floor = new THREE.Mesh(
      new THREE.SphereGeometry(1.66, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.42),
      snowMat,
    );
    floor.scale.set(1, 0.32, 1);
    floor.position.y = -1.02;
    this.scene.add(floor);
  }

  private createYearPlaqueTexture(year: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 512, 128);
    grad.addColorStop(0, '#c8a35f');
    grad.addColorStop(0.5, '#f0d6a0');
    grad.addColorStop(1, '#b68e4a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 128);

    ctx.strokeStyle = 'rgba(58, 38, 14, 0.45)';
    ctx.lineWidth = 3;
    ctx.strokeRect(12, 12, 488, 104);

    ctx.fillStyle = '#33200c';
    ctx.font = '500 42px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`✦  ${year}  ✦`, 256, 66);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildSculptedPineTree(): void {
    // Trunk (local to treePivot which sits at y = -0.86)
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.21, 0.78, 16),
      new THREE.MeshStandardMaterial({ color: 0x4e301e, roughness: 0.88 }),
    );
    trunk.position.y = 0.28;
    this.treePivot.add(trunk);

    // Core inner foliage cone so no hollow gaps appear between fronds
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x16382b,
      roughness: 0.85,
      metalness: 0.04,
    });
    const core = new THREE.Mesh(new THREE.ConeGeometry(0.76, 2.38, 18), coreMat);
    core.position.y = 1.62;
    this.treePivot.add(core);
    this.treeHitMeshes.push(core);

    // 7 lush tiers of individually angled sculpted pine bough fronds (96 fronds total)
    const pineShades = [0x1b4736, 0x21523f, 0x265c47, 0x2c664f, 0x1f4c3a];
    const frondMaterials = pineShades.map(
      (c) =>
        new THREE.MeshStandardMaterial({
          color: c,
          roughness: 0.74,
          metalness: 0.05,
          flatShading: true,
        }),
    );
    const snowDustMat = new THREE.MeshStandardMaterial({
      color: 0xf8f4ea,
      roughness: 0.86,
      metalness: 0.02,
      flatShading: true,
    });

    const tierConfigs = [
      { y: 0.66, ringR: 0.78, frondLen: 0.54, frondW: 0.28, count: 16 },
      { y: 1.00, ringR: 0.68, frondLen: 0.50, frondW: 0.26, count: 15 },
      { y: 1.32, ringR: 0.58, frondLen: 0.45, frondW: 0.24, count: 14 },
      { y: 1.64, ringR: 0.47, frondLen: 0.40, frondW: 0.21, count: 13 },
      { y: 1.94, ringR: 0.36, frondLen: 0.34, frondW: 0.18, count: 12 },
      { y: 2.22, ringR: 0.25, frondLen: 0.28, frondW: 0.15, count: 10 },
      { y: 2.48, ringR: 0.14, frondLen: 0.22, frondW: 0.12, count: 8 },
    ];

    const baseFrondGeo = new THREE.ConeGeometry(1, 1, 5);
    baseFrondGeo.scale(1, 1, 0.52);

    tierConfigs.forEach((tier, tIdx) => {
      for (let i = 0; i < tier.count; i++) {
        const angle = (i / tier.count) * Math.PI * 2 + tIdx * 0.43;
        const mat = frondMaterials[(tIdx + i) % frondMaterials.length];
        const frond = new THREE.Mesh(baseFrondGeo, mat);
        frond.scale.set(tier.frondW, tier.frondLen, tier.frondW * 0.9);

        const jitterR = ((i * 37) % 10) * 0.008;
        const px = Math.cos(angle) * (tier.ringR + jitterR);
        const pz = Math.sin(angle) * (tier.ringR + jitterR);
        frond.position.set(px, tier.y, pz);

        // Angle outward & gently downward like natural fir boughs
        frond.lookAt(px * 2.5, tier.y - 0.34, pz * 2.5);
        frond.rotateX(Math.PI / 2);
        this.treePivot.add(frond);
        this.treeHitMeshes.push(frond);

        // Subtle snow-dusted tip on alternating boughs
        if ((i + tIdx) % 2 === 0) {
          const tip = new THREE.Mesh(baseFrondGeo, snowDustMat);
          tip.scale.set(tier.frondW * 0.56, tier.frondLen * 0.36, tier.frondW * 0.48);
          const tipR = tier.ringR + tier.frondLen * 0.34;
          tip.position.set(Math.cos(angle) * tipR, tier.y - 0.08, Math.sin(angle) * tipR);
          tip.lookAt(Math.cos(angle) * 3, tier.y - 0.42, Math.sin(angle) * 3);
          tip.rotateX(Math.PI / 2);
          this.treePivot.add(tip);
        }
      }
    });

    // Crown spire
    const crown = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.42, 7), frondMaterials[3]);
    crown.position.y = 2.66;
    this.treePivot.add(crown);

    // 3D Champagne-Gold Star Topper + Soft Halo Sprite
    const starShape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 0.24 : 0.095;
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      const sx = Math.cos(a) * r;
      const sy = Math.sin(a) * r;
      if (i === 0) starShape.moveTo(sx, sy);
      else starShape.lineTo(sx, sy);
    }
    starShape.closePath();

    const starGeo = new THREE.ExtrudeGeometry(starShape, {
      depth: 0.055,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.018,
      bevelSegments: 2,
    });
    starGeo.center();

    const starMat = new THREE.MeshStandardMaterial({
      color: 0xf7dca0,
      emissive: 0xe3a844,
      emissiveIntensity: 0.72,
      metalness: 0.85,
      roughness: 0.18,
    });
    this.starMesh = new THREE.Mesh(starGeo, starMat);
    this.starMesh.position.y = 2.90;
    this.starHitMesh = this.starMesh;
    this.treePivot.add(this.starMesh);

    const haloTex = this.createGlowSpriteTexture('#ffe8ad');
    this.starHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: haloTex,
        transparent: true,
        opacity: 0.58,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.starHalo.position.y = 2.90;
    this.starHalo.scale.set(0.95, 0.95, 1);
    this.treePivot.add(this.starHalo);

    // Spiraling warm fairy light garland (58 bulbs + soft halo glows)
    const garlandPoints: THREE.Vector3[] = [];
    const turns = 4.6;
    const bulbCount = 58;
    const bulbGeo = new THREE.SphereGeometry(0.03, 10, 10);
    const bulbHaloTex = this.createGlowSpriteTexture('#ffd884');

    for (let i = 0; i <= bulbCount; i++) {
      const t = i / bulbCount;
      const angle = t * turns * Math.PI * 2;
      const y = 0.50 + t * 2.15;
      const radius = THREE.MathUtils.lerp(1.06, 0.22, t);
      const pt = new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
      garlandPoints.push(pt);

      if (i < bulbCount) {
        const bulbMat = new THREE.MeshStandardMaterial({
          color: 0xfff5d8,
          emissive: 0xffc663,
          emissiveIntensity: 1.25,
          roughness: 0.2,
        });
        const bulb = new THREE.Mesh(bulbGeo, bulbMat);
        bulb.position.copy(pt);
        bulb.userData.phase = i * 0.52;
        bulb.userData.t = t;
        this.lightBulbs.push(bulb);
        this.treePivot.add(bulb);

        if (i % 3 === 0) {
          const glow = new THREE.Sprite(
            new THREE.SpriteMaterial({
              map: bulbHaloTex,
              transparent: true,
              opacity: 0.32,
              depthWrite: false,
              blending: THREE.AdditiveBlending,
            }),
          );
          glow.position.copy(pt);
          glow.scale.set(0.22, 0.22, 1);
          this.treePivot.add(glow);
        }
      }
    }

    const cordCurve = new THREE.CatmullRomCurve3(garlandPoints);
    const cordMesh = new THREE.Mesh(
      new THREE.TubeGeometry(cordCurve, 104, 0.009, 6, false),
      new THREE.MeshStandardMaterial({ color: 0xc9a86a, metalness: 0.68, roughness: 0.34 }),
    );
    this.treePivot.add(cordMesh);

    // Velvet crimson, champagne gold, and pearl baubles
    const baublePalette = [0x8f1d2e, 0xe6c47c, 0xf7f0e2, 0xb83344, 0xd4ad62];
    const baubleGeo = new THREE.SphereGeometry(0.068, 16, 16);
    for (let i = 0; i < 22; i++) {
      const t = 0.08 + (i / 22) * 0.78;
      const angle = i * 2.39996 + 0.3;
      const y = 0.54 + t * 1.98;
      const r = THREE.MathUtils.lerp(1.02, 0.28, t);
      const mat = new THREE.MeshStandardMaterial({
        color: baublePalette[i % baublePalette.length],
        metalness: 0.62,
        roughness: 0.18,
      });
      const bauble = new THREE.Mesh(baubleGeo, mat);
      bauble.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
      this.treePivot.add(bauble);
    }
  }

  private buildGifts(): void {
    const giftSpecs = [
      { pos: [0.58, -0.68, 0.62], size: [0.36, 0.30, 0.36], rotY: 0.35, box: 0x801c2b, ribbon: 0xe6c684 },
      { pos: [-0.66, -0.70, 0.52], size: [0.32, 0.26, 0.34], rotY: -0.45, box: 0xf6efe0, ribbon: 0x801c2b },
      { pos: [-0.46, -0.68, -0.68], size: [0.38, 0.32, 0.34], rotY: 0.7, box: 0x1e4736, ribbon: 0xe6c684 },
      { pos: [0.62, -0.72, -0.52], size: [0.30, 0.24, 0.30], rotY: -0.25, box: 0xd4ae69, ribbon: 0x6c1626 },
      { pos: [0.06, -0.73, 0.82], size: [0.28, 0.22, 0.26], rotY: 0.15, box: 0x9d2939, ribbon: 0xf9f3e6 },
    ];

    for (const g of giftSpecs) {
      const group = new THREE.Group();
      const [w, h, d] = g.size;
      group.add(
        new THREE.Mesh(
          new THREE.BoxGeometry(w, h, d),
          new THREE.MeshStandardMaterial({ color: g.box, roughness: 0.56, metalness: 0.08 }),
        ),
      );
      const ribMat = new THREE.MeshStandardMaterial({ color: g.ribbon, metalness: 0.56, roughness: 0.28 });
      group.add(
        new THREE.Mesh(new THREE.BoxGeometry(w + 0.015, h + 0.015, 0.052), ribMat),
        new THREE.Mesh(new THREE.BoxGeometry(0.052, h + 0.015, d + 0.015), ribMat),
      );
      const bowL = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.015, 8, 16), ribMat);
      bowL.position.set(-0.04, h / 2 + 0.03, 0);
      bowL.rotation.set(0.3, 0.4, 0.5);
      const bowR = bowL.clone();
      bowR.position.x = 0.04;
      bowR.rotation.set(0.3, -0.4, -0.5);
      group.add(bowL, bowR);

      group.position.set(g.pos[0], g.pos[1], g.pos[2]);
      group.rotation.y = g.rotY;
      this.scene.add(group);
    }
  }

  public addOrnament(item: OrnamentDisplayItem, index: number, animatePopIn = true): void {
    if (this.ornamentIds.has(item.id)) return;
    this.mountOrnament(item, index, animatePopIn);
    if (animatePopIn) {
      this.triggerTreeWobble(0.11, 0.06);
      this.triggerSnowBurst(0.55);
    }
  }

  private mountOrnament(item: OrnamentDisplayItem, idx: number, animatePopIn: boolean): void {
    this.ornamentIds.add(item.id);
    const ornament = new THREE.Group();
    ornament.userData.ornamentIndex = idx;

    if (item.style === 'polaroid' && item.photoUrl) {
      // 3D Cream Polaroid Photo Ornament
      const w = 0.42;
      const h = 0.48;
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

      const photoMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0.02 });
      const photoPlane = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.84, w * 0.84), photoMat);
      photoPlane.position.set(0, 0.035, depth * 0.55);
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

      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.009, 8, 16), this.bowMat);
      hook.position.y = h / 2 + 0.026;
      ornament.add(hook);

      this.pickableOrnaments.push(frame, photoPlane, border);
    } else if (item.style === 'note' || !item.photoUrl) {
      // 3D Cream Stationery Wish Tag
      const w = 0.38;
      const h = 0.28;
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

      const seal = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.012, 20), this.bowMat);
      seal.rotation.x = Math.PI / 2;
      seal.position.set(0, 0, depth * 0.65);
      seal.userData.ornamentIndex = idx;
      ornament.add(seal);

      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.009, 8, 16), this.goldRimMat);
      hook.position.y = h / 2 + 0.024;
      ornament.add(hook);

      this.pickableOrnaments.push(tag, trim, seal);
    } else {
      // 3D Gold-Rimmed Circular Photo Medallion
      const radius = 0.245;
      const thickness = 0.042;
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(radius, radius, thickness, 36),
        this.backPlateMat,
      );
      body.rotation.x = Math.PI / 2;
      body.userData.ornamentIndex = idx;
      ornament.add(body);

      const bezel = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.026, 14, 40), this.goldRimMat);
      bezel.position.z = thickness * 0.25;
      bezel.userData.ornamentIndex = idx;
      ornament.add(bezel);

      const backRing = new THREE.Mesh(
        new THREE.TorusGeometry(radius * 0.72, 0.012, 10, 32),
        this.goldRimMat,
      );
      backRing.position.z = -thickness * 0.52;
      ornament.add(backRing);

      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.009, 8, 16), this.goldRimMat);
      hook.position.y = radius + 0.028;
      ornament.add(hook);

      const bowL = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.014, 8, 16), this.bowMat);
      bowL.position.set(-0.042, radius + 0.038, 0.02);
      bowL.rotation.z = 0.45;
      const bowR = bowL.clone();
      bowR.position.x = 0.042;
      bowR.rotation.z = -0.45;
      ornament.add(bowL, bowR);

      const photoMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, metalness: 0.02 });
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

    // Position relative to treePivot (local Y = worldY + 0.86)
    const px = Math.sin(item.slotAngle) * item.slotRadius;
    const pz = Math.cos(item.slotAngle) * item.slotRadius;
    const localY = item.slotY + 0.86;
    ornament.position.set(px, localY, pz);
    ornament.lookAt(px * 2.6, localY + 0.08, pz * 2.6);

    if (animatePopIn && !this.reducedMotion) {
      ornament.scale.setScalar(0.01);
      this.popInQueue.push({ obj: ornament, progress: 0 });
    }

    this.ornamentsGroup.add(ornament);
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
    const count = isMobile ? 380 : 720;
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

      // 3 delicate crystalline depth tiers: fine stardust, crisp mid flakes, subtle foreground flakes
      const tier = Math.random();
      sizes[i] = tier < 0.62 ? 4.2 + Math.random() * 3.2 : tier < 0.90 ? 7.8 + Math.random() * 4.2 : 12.5 + Math.random() * 4.5;
      alphas[i] = tier < 0.62 ? 0.58 : tier < 0.90 ? 0.85 : 0.62;
      baseSpeed[i] = 0.16 + Math.random() * 0.28;
      phases[i] = Math.random() * Math.PI * 2;
      swirlRadius[i] = 0.12 + Math.random() * 0.26;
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
          gl_PointSize = aSize * uPixelRatio * (5.2 / max(1.0, -mvPosition.z));
          vAlpha = aAlpha;
          vSparkle = 0.72 + 0.28 * sin(uTime * 2.6 + aPhase * 3.1);
        }
      `,
      fragmentShader: `
        varying float vAlpha;
        varying float vSparkle;
        void main() {
          vec2 c = gl_PointCoord - vec2(0.5);
          float d = length(c);
          if (d > 0.5) discard;
          float soft = smoothstep(0.5, 0.08, d);
          float core = smoothstep(0.22, 0.0, d);
          vec3 col = mix(vec3(0.96, 0.95, 0.92), vec3(1.0, 0.98, 0.90), core);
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
    g.addColorStop(0.32, 'rgba(255, 224, 150, 0.45)');
    g.addColorStop(1, 'rgba(255, 224, 150, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildGlassDome(): void {
    const glassGeo = new THREE.SphereGeometry(GLOBE_RADIUS, 64, 48);
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.13,
      roughness: 0.05,
      metalness: 0.02,
      reflectivity: 0.9,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.2,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    const glassShell = new THREE.Mesh(glassGeo, glassMat);
    glassShell.position.y = GLOBE_CENTER_Y;
    glassShell.renderOrder = 10;
    this.scene.add(glassShell);

    const rimMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uColor: { value: new THREE.Color(0xf8e7c2) },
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
          float rim = pow(1.0 - ndotv, 3.8);
          gl_FragColor = vec4(uColor, rim * 0.36);
        }
      `,
    });
    const rimMesh = new THREE.Mesh(new THREE.SphereGeometry(GLOBE_RADIUS + 0.006, 64, 48), rimMat);
    rimMesh.position.y = GLOBE_CENTER_Y;
    rimMesh.renderOrder = 11;
    this.scene.add(rimMesh);
  }

  private setupControls(): void {
    const controls = new OrbitControls(this.camera, this.opts.canvas);
    controls.target.copy(DEFAULT_TARGET);
    controls.enableDamping = true;
    controls.dampingFactor = 0.065;
    controls.enablePan = false;
    controls.minDistance = 5.0;
    controls.maxDistance = 11.2;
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

  private setupInteraction(): void {
    const el = this.opts.canvas;

    el.addEventListener('pointerdown', (e) => {
      if (this.pointerDownId !== null && this.pointerDownId !== e.pointerId) {
        this.isMultiTouch = true;
        return;
      }
      this.pointerDownId = e.pointerId;
      this.isMultiTouch = false;
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
      this.isResettingCamera = false;
    });

    el.addEventListener('pointerup', (e) => {
      if (e.pointerId !== this.pointerDownId) return;
      const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      const wasMulti = this.isMultiTouch;
      this.pointerDownId = null;
      this.isMultiTouch = false;

      if (!wasMulti && dist < 6) {
        this.handleTapAt(e.clientX, e.clientY);
      }
    });

    el.addEventListener('pointercancel', () => {
      this.pointerDownId = null;
      this.isMultiTouch = false;
    });

    el.addEventListener('pointermove', (e) => {
      if (this.pointerDownId !== null) return;
      const hitKind = this.classifyHover(e.clientX, e.clientY);
      el.style.cursor = hitKind !== 'none' ? 'pointer' : 'grab';
    });
  }

  private updateRaycaster(clientX: number, clientY: number): boolean {
    const rect = this.opts.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return false;
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.camera);
    return true;
  }

  private classifyHover(clientX: number, clientY: number): 'ornament' | 'star' | 'tree' | 'none' {
    if (!this.updateRaycaster(clientX, clientY)) return 'none';
    if (this.raycaster.intersectObjects(this.pickableOrnaments, false).length > 0) return 'ornament';
    if (this.starHitMesh && this.raycaster.intersectObject(this.starHitMesh, false).length > 0) return 'star';
    if (this.raycaster.intersectObjects(this.treeHitMeshes, false).length > 0) return 'tree';
    return 'none';
  }

  private handleTapAt(clientX: number, clientY: number): void {
    if (!this.updateRaycaster(clientX, clientY)) return;

    // 1. Photo / wish ornament tap
    const ornHits = this.raycaster.intersectObjects(this.pickableOrnaments, false);
    if (ornHits.length > 0) {
      const idx = ornHits[0].object.userData.ornamentIndex;
      if (typeof idx === 'number') {
        this.opts.onSelectOrnament(idx);
        return;
      }
    }

    // 2. Top gold star tap easter egg
    if (this.starHitMesh && this.raycaster.intersectObject(this.starHitMesh, false).length > 0) {
      this.starWaveTime = this.clock.elapsedTime;
      this.triggerSnowBurst(0.45);
      this.opts.onEasterEgg('star-sparkle');
      return;
    }

    // 3. Christmas tree bough tap easter egg -> gentle spring wobble + snow flurry
    if (this.raycaster.intersectObjects(this.treeHitMeshes, false).length > 0) {
      const dir = Math.random() > 0.5 ? 1 : -1;
      this.triggerTreeWobble(0.14 * dir, (Math.random() - 0.5) * 0.08);
      this.triggerSnowBurst(0.65);
      this.opts.onEasterEgg('tree-shake');
      return;
    }

    // 4. Double-tap pedestal -> Shake Globe snow vortex
    if (this.pedestalHitMesh && this.raycaster.intersectObject(this.pedestalHitMesh, false).length > 0) {
      const now = performance.now();
      if (now - this.lastPedestalTap < 420) {
        this.triggerTreeWobble(0.18, -0.1);
        this.triggerSnowBurst(1.0);
        this.opts.onEasterEgg('globe-shake');
      }
      this.lastPedestalTap = now;
    }
  }

  public triggerTreeWobble(impulseZ = 0.14, impulseX = 0.05): void {
    if (this.reducedMotion) return;
    this.wobbleVelZ += impulseZ * 7.5;
    this.wobbleVelX += impulseX * 7.5;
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

    // 1. Smooth camera reset
    if (this.isResettingCamera && this.controls) {
      this.resetProgress = Math.min(1, this.resetProgress + dt * 1.85);
      const ease = 1 - Math.pow(1 - this.resetProgress, 3);
      this.camera.position.lerpVectors(this.resetStartPos, DEFAULT_CAMERA_POS, ease);
      this.controls.target.lerpVectors(this.resetStartTarget, DEFAULT_TARGET, ease);
      if (this.resetProgress >= 1) this.isResettingCamera = false;
    }

    // 2. Second-order spring physics for gentle tree wobble easter egg
    if (!this.reducedMotion) {
      const stiffness = 68;
      const damping = 5.4;
      const accZ = -stiffness * this.wobbleZ - damping * this.wobbleVelZ;
      const accX = -stiffness * this.wobbleX - damping * this.wobbleVelX;
      this.wobbleVelZ += accZ * dt;
      this.wobbleVelX += accX * dt;
      this.wobbleZ += this.wobbleVelZ * dt;
      this.wobbleX += this.wobbleVelX * dt;
      this.treePivot.rotation.z = THREE.MathUtils.clamp(this.wobbleZ, -0.14, 0.14);
      this.treePivot.rotation.x = THREE.MathUtils.clamp(this.wobbleX, -0.1, 0.1);
    }

    // 3. Elastic pop-in animation for newly hung ornaments
    for (let i = this.popInQueue.length - 1; i >= 0; i--) {
      const entry = this.popInQueue[i];
      entry.progress = Math.min(1, entry.progress + dt * 2.4);
      const t = entry.progress;
      const overshoot = 1 + Math.sin(t * Math.PI) * 0.22 * (1 - t);
      entry.obj.scale.setScalar(t < 1 ? t * overshoot : 1);
      if (t >= 1) this.popInQueue.splice(i, 1);
    }

    // 4. Fairy light breathing + cascading star-sparkle wave
    if (!this.reducedMotion) {
      const waveAge = elapsed - this.starWaveTime;
      const waveActive = waveAge >= 0 && waveAge < 2.2;
      for (const bulb of this.lightBulbs) {
        const mat = bulb.material as THREE.MeshStandardMaterial;
        const p = bulb.userData.phase as number;
        const t = bulb.userData.t as number;
        let intensity = 0.88 + Math.sin(elapsed * 2.0 + p) * 0.42;
        if (waveActive) {
          const wavePos = 1 - waveAge / 1.8;
          const dist = Math.abs(t - wavePos);
          if (dist < 0.22) {
            intensity += (1 - dist / 0.22) * 1.9;
          }
        }
        mat.emissiveIntensity = intensity;
      }
      if (this.starMesh && this.starHalo && this.starPointLight) {
        this.starMesh.rotation.y = Math.sin(elapsed * 0.6) * 0.26;
        const pulse = waveActive ? Math.sin((waveAge / 2.2) * Math.PI) : 0;
        const scale = 0.92 + Math.sin(elapsed * 2.2) * 0.08 + pulse * 0.65;
        this.starHalo.scale.set(scale, scale, 1);
        this.starPointLight.intensity = 1.65 + pulse * 2.1;
      }
    }

    // 5. Realistic figure-8 drifting & swirling snow inside glass sphere
    if (this.snowPoints && this.snowData && this.snowMaterial) {
      this.snowMaterial.uniforms.uTime.value = elapsed;
      const posAttr = this.snowPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const count = this.snowData.baseSpeed.length;
      const maxR = GLOBE_RADIUS - 0.14;

      if (this.snowBurst > 0) {
        this.snowBurst = Math.max(0, this.snowBurst - dt * 0.24);
      }

      const speedMult = this.reducedMotion ? 0.18 : 1.0 + this.snowBurst * 1.5;
      const swirlBoost = this.reducedMotion ? 0 : this.snowBurst;

      for (let i = 0; i < count; i++) {
        const idx = i * 3;
        let x = arr[idx];
        let y = arr[idx + 1];
        let z = arr[idx + 2];
        const phase = this.snowData.phases[i];
        const amp = this.snowData.swirlRadius[i];

        // Figure-8 natural winter drift
        x += Math.sin(elapsed * 0.9 + phase) * amp * dt;
        z += Math.cos(elapsed * 0.72 + phase * 1.4) * amp * dt;

        // Swirl upward vortex when snow globe is shaken
        if (swirlBoost > 0.05) {
          const ang = swirlBoost * 2.4 * dt;
          const cosA = Math.cos(ang);
          const sinA = Math.sin(ang);
          const nx = x * cosA - z * sinA;
          const nz = x * sinA + z * cosA;
          x = nx;
          z = nz;
          y += swirlBoost * 0.85 * dt;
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
