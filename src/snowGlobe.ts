import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { PhotoAssetConfig } from './config';

export interface SnowGlobeOptions {
  canvas: HTMLCanvasElement;
  photos: PhotoAssetConfig[];
  year: string;
  onSelectPhoto: (index: number) => void;
  onReady: () => void;
  onError: (message: string) => void;
}

interface SnowParticleData {
  velocities: Float32Array;
  phases: Float32Array;
  baseSpeed: Float32Array;
}

const DEFAULT_CAMERA_POS = new THREE.Vector3(0, 1.25, 8.15);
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

  private pickableOrnaments: THREE.Object3D[] = [];
  private lightBulbs: THREE.Mesh[] = [];
  private snowPoints: THREE.Points | null = null;
  private snowData: SnowParticleData | null = null;
  private snowBurst = 0;
  private starMesh: THREE.Mesh | null = null;

  private autoOrbit = true;
  private reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private isResettingCamera = false;
  private resetProgress = 0;
  private resetStartPos = new THREE.Vector3();
  private resetStartTarget = new THREE.Vector3();

  private pointerDownPos = { x: 0, y: 0 };
  private pointerDownId: number | null = null;
  private isMultiTouch = false;
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private resizeObserver: ResizeObserver | null = null;
  private disposed = false;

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
      renderer.toneMappingExposure = 1.14;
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

    // Soft studio environment map for crisp champagne-gold metallic & glass reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = envTex;
    this.scene.environmentIntensity = 0.55;
    pmrem.dispose();

    this.setupLights();
    this.buildBaseAndSnowFloor();
    this.buildChristmasTree();
    this.buildGifts();
    this.buildPhotoOrnaments();
    this.buildSnowParticles();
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
    // Balanced warm festive lighting so tree foliage & photos stay rich and legible from all 360°
    const hemi = new THREE.HemisphereLight(0xfff5e4, 0x1b3a2e, 1.05);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xffe9c7, 1.65);
    key.position.set(4.5, 6.2, 5.0);
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0xd9e8df, 0.95);
    fill.position.set(-4.8, 3.2, -3.5);
    this.scene.add(fill);

    const backRim = new THREE.DirectionalLight(0xf6d89f, 0.9);
    backRim.position.set(0.5, 4.0, -5.5);
    this.scene.add(backRim);

    const starGlow = new THREE.PointLight(0xffd782, 1.4, 5.2, 1.6);
    starGlow.position.set(0, 2.02, 0);
    this.scene.add(starGlow);

    const interiorWarmth = new THREE.PointLight(0xffcb7a, 0.85, 4.5, 1.8);
    interiorWarmth.position.set(0, 0.55, 0.4);
    this.scene.add(interiorWarmth);
  }

  private buildBaseAndSnowFloor(): void {
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xd8b470,
      metalness: 0.78,
      roughness: 0.28,
    });
    const darkGoldMat = new THREE.MeshStandardMaterial({
      color: 0x9b7940,
      metalness: 0.72,
      roughness: 0.36,
    });

    // Stepped turned champagne-gold pedestal
    const profile: THREE.Vector2[] = [
      new THREE.Vector2(0.0, -1.68),
      new THREE.Vector2(1.64, -1.68),
      new THREE.Vector2(1.68, -1.56),
      new THREE.Vector2(1.56, -1.48),
      new THREE.Vector2(1.48, -1.20),
      new THREE.Vector2(1.40, -1.04),
      new THREE.Vector2(1.46, -0.96),
      new THREE.Vector2(1.36, -0.88),
      new THREE.Vector2(0.0, -0.88),
    ];
    const baseGeo = new THREE.LatheGeometry(profile, 64);
    const baseMesh = new THREE.Mesh(baseGeo, goldMat);
    this.scene.add(baseMesh);

    // Subtle dark-gold recessed collar ring
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.49, 0.032, 16, 64), darkGoldMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = -1.46;
    this.scene.add(ring);

    // Engraved year plaque on front of pedestal
    const plaqueTex = this.createYearPlaqueTexture(this.opts.year);
    const plaqueMat = new THREE.MeshStandardMaterial({
      map: plaqueTex,
      metalness: 0.55,
      roughness: 0.34,
    });
    const plaqueGeo = new THREE.CylinderGeometry(1.495, 1.54, 0.32, 32, 1, true, -0.34, 0.68);
    const plaque = new THREE.Mesh(plaqueGeo, plaqueMat);
    plaque.position.y = -1.26;
    this.scene.add(plaque);

    // Interior snow floor mound inside bottom of glass sphere
    const snowMat = new THREE.MeshStandardMaterial({
      color: 0xfbf7ee,
      roughness: 0.82,
      metalness: 0.04,
    });
    const floorGeo = new THREE.SphereGeometry(1.66, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.42);
    const floor = new THREE.Mesh(floorGeo, snowMat);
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
    grad.addColorStop(0, '#c7a25f');
    grad.addColorStop(0.5, '#ebd09a');
    grad.addColorStop(1, '#b8904c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 128);

    ctx.strokeStyle = 'rgba(65, 42, 14, 0.45)';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, 492, 108);

    ctx.fillStyle = '#3a2610';
    ctx.font = '600 44px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`✦  ${year}  ✦`, 256, 66);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildChristmasTree(): void {
    const treeGroup = new THREE.Group();

    // Trunk
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.21, 0.72, 16),
      new THREE.MeshStandardMaterial({ color: 0x5c3a24, roughness: 0.88 }),
    );
    trunk.position.y = -0.58;
    treeGroup.add(trunk);

    // 5 lush layered pine bough tiers with subtle snow rim highlights
    const tiers = [
      { y: -0.06, r: 1.04, h: 0.86, color: 0x1e4d3a },
      { y: 0.42, r: 0.88, h: 0.80, color: 0x245943 },
      { y: 0.88, r: 0.70, h: 0.72, color: 0x29644b },
      { y: 1.28, r: 0.51, h: 0.62, color: 0x2e6f53 },
      { y: 1.62, r: 0.31, h: 0.48, color: 0x357a5b },
    ];

    const snowTipMat = new THREE.MeshStandardMaterial({
      color: 0xf7f2e7,
      roughness: 0.85,
      metalness: 0.02,
    });

    for (const tier of tiers) {
      const mat = new THREE.MeshStandardMaterial({
        color: tier.color,
        roughness: 0.76,
        metalness: 0.05,
        flatShading: true,
      });
      const cone = new THREE.Mesh(new THREE.ConeGeometry(tier.r, tier.h, 14, 1), mat);
      cone.position.y = tier.y;
      treeGroup.add(cone);

      // Soft snowy fringe collar around each bough bottom
      const fringe = new THREE.Mesh(
        new THREE.TorusGeometry(tier.r * 0.92, 0.032, 8, 20),
        snowTipMat,
      );
      fringe.rotation.x = Math.PI / 2;
      fringe.position.y = tier.y - tier.h * 0.44;
      treeGroup.add(fringe);
    }

    // 3D Champagne-Gold Star Topper
    const starShape = new THREE.Shape();
    const outerR = 0.24;
    const innerR = 0.10;
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
      const sx = Math.cos(a) * r;
      const sy = Math.sin(a) * r;
      if (i === 0) starShape.moveTo(sx, sy);
      else starShape.lineTo(sx, sy);
    }
    starShape.closePath();

    const starGeo = new THREE.ExtrudeGeometry(starShape, {
      depth: 0.06,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.02,
      bevelSegments: 2,
    });
    starGeo.center();

    const starMat = new THREE.MeshStandardMaterial({
      color: 0xf4d58d,
      emissive: 0xd99b38,
      emissiveIntensity: 0.55,
      metalness: 0.82,
      roughness: 0.2,
    });
    this.starMesh = new THREE.Mesh(starGeo, starMat);
    this.starMesh.position.y = 2.02;
    treeGroup.add(this.starMesh);

    // Spiraling warm fairy light garland around all 360°
    const garlandPoints: THREE.Vector3[] = [];
    const turns = 4.2;
    const bulbCount = 42;
    const bulbGeo = new THREE.SphereGeometry(0.034, 10, 10);

    for (let i = 0; i <= bulbCount; i++) {
      const t = i / bulbCount;
      const angle = t * turns * Math.PI * 2;
      const y = -0.34 + t * 2.05;
      const radius = THREE.MathUtils.lerp(1.03, 0.2, t);
      const pt = new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
      garlandPoints.push(pt);

      if (i < bulbCount) {
        const bulbMat = new THREE.MeshStandardMaterial({
          color: 0xfff2cc,
          emissive: 0xffc663,
          emissiveIntensity: 1.15,
          roughness: 0.25,
        });
        const bulb = new THREE.Mesh(bulbGeo, bulbMat);
        bulb.position.copy(pt);
        bulb.userData.phase = i * 0.65;
        this.lightBulbs.push(bulb);
        treeGroup.add(bulb);
      }
    }

    const cordCurve = new THREE.CatmullRomCurve3(garlandPoints);
    const cordMesh = new THREE.Mesh(
      new THREE.TubeGeometry(cordCurve, 96, 0.011, 6, false),
      new THREE.MeshStandardMaterial({ color: 0xc9a86a, metalness: 0.65, roughness: 0.38 }),
    );
    treeGroup.add(cordMesh);

    // Festive baubles distributed evenly in 3D
    const baublePalette = [0xa82838, 0xe4c17a, 0xf6eedf, 0xc7424d, 0xd8b168];
    const baubleGeo = new THREE.SphereGeometry(0.075, 16, 16);
    for (let i = 0; i < 18; i++) {
      const t = 0.08 + (i / 18) * 0.78;
      const angle = i * 2.39996; // golden angle for natural 360° balance
      const y = -0.32 + t * 1.92;
      const r = THREE.MathUtils.lerp(0.98, 0.28, t);
      const mat = new THREE.MeshStandardMaterial({
        color: baublePalette[i % baublePalette.length],
        metalness: 0.55,
        roughness: 0.22,
      });
      const bauble = new THREE.Mesh(baubleGeo, mat);
      bauble.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
      treeGroup.add(bauble);
    }

    this.scene.add(treeGroup);
  }

  private buildGifts(): void {
    const giftSpecs = [
      { pos: [0.58, -0.68, 0.62], size: [0.36, 0.30, 0.36], rotY: 0.35, box: 0x8f2230, ribbon: 0xe5c47c },
      { pos: [-0.66, -0.70, 0.52], size: [0.32, 0.26, 0.34], rotY: -0.45, box: 0xf4ecd9, ribbon: 0x8f2230 },
      { pos: [-0.46, -0.68, -0.68], size: [0.38, 0.32, 0.34], rotY: 0.7, box: 0x265240, ribbon: 0xe5c47c },
      { pos: [0.62, -0.72, -0.52], size: [0.30, 0.24, 0.30], rotY: -0.25, box: 0xd4ae69, ribbon: 0x731a26 },
      { pos: [0.06, -0.73, 0.82], size: [0.28, 0.22, 0.26], rotY: 0.15, box: 0xb33845, ribbon: 0xf8f1e1 },
    ];

    for (const g of giftSpecs) {
      const group = new THREE.Group();
      const [w, h, d] = g.size;
      const boxMesh = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({ color: g.box, roughness: 0.58, metalness: 0.08 }),
      );
      group.add(boxMesh);

      const ribMat = new THREE.MeshStandardMaterial({ color: g.ribbon, metalness: 0.52, roughness: 0.32 });
      const rib1 = new THREE.Mesh(new THREE.BoxGeometry(w + 0.015, h + 0.015, 0.055), ribMat);
      const rib2 = new THREE.Mesh(new THREE.BoxGeometry(0.055, h + 0.015, d + 0.015), ribMat);
      group.add(rib1, rib2);

      // Small bow on top
      const bowL = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.016, 8, 16), ribMat);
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

  private buildPhotoOrnaments(): void {
    // 4 stereoscopic circular photo ornaments placed around front, sides, and back
    const placements = [
      { angle: 0.48, y: 0.62, r: 0.88 },   // Photo 1: Front-right
      { angle: -0.62, y: 0.18, r: 1.04 },  // Photo 2: Front-left
      { angle: 2.38, y: 0.72, r: 0.84 },   // Photo 3: Back-right
      { angle: -2.42, y: 0.24, r: 1.02 },  // Photo 4: Back-left
    ];

    const goldRimMat = new THREE.MeshStandardMaterial({
      color: 0xe2c07a,
      metalness: 0.82,
      roughness: 0.22,
    });
    const backPlateMat = new THREE.MeshStandardMaterial({
      color: 0xc9a45f,
      metalness: 0.72,
      roughness: 0.32,
    });
    const bowMat = new THREE.MeshStandardMaterial({
      color: 0x8f2230,
      roughness: 0.46,
      metalness: 0.12,
    });

    this.opts.photos.forEach((photo, idx) => {
      const slot = placements[idx];
      const ornament = new THREE.Group();
      ornament.userData.photoIndex = idx;

      const radius = 0.255;
      const thickness = 0.042;

      // Solid metallic medallion body (gives real 3D thickness & back face)
      const body = new THREE.Mesh(
        new THREE.CylinderGeometry(radius, radius, thickness, 36),
        backPlateMat,
      );
      body.rotation.x = Math.PI / 2;
      body.userData.photoIndex = idx;
      ornament.add(body);

      // Raised champagne-gold outer bezel ring
      const bezel = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.026, 14, 40), goldRimMat);
      bezel.position.z = thickness * 0.25;
      bezel.userData.photoIndex = idx;
      ornament.add(bezel);

      // Decorative back ring so viewing from behind looks finished
      const backRing = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.74, 0.012, 10, 32), goldRimMat);
      backRing.position.z = -thickness * 0.52;
      ornament.add(backRing);

      // Small hanging loop + burgundy ribbon bow at top
      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.01, 8, 18), goldRimMat);
      hook.position.y = radius + 0.03;
      ornament.add(hook);

      const bowL = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.015, 8, 16), bowMat);
      bowL.position.set(-0.045, radius + 0.04, 0.02);
      bowL.rotation.z = 0.45;
      const bowR = bowL.clone();
      bowR.position.x = 0.045;
      bowR.rotation.z = -0.45;
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 10), bowMat);
      knot.position.set(0, radius + 0.032, 0.026);
      ornament.add(bowL, bowR, knot);

      // Circular photo face (center-cropped for ornament clarity, full original shown in modal)
      const photoMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.42,
        metalness: 0.02,
      });
      const photoDisc = new THREE.Mesh(new THREE.CircleGeometry(radius - 0.014, 36), photoMat);
      photoDisc.position.z = thickness * 0.52;
      photoDisc.userData.photoIndex = idx;
      ornament.add(photoDisc);

      // Load and center-crop photo onto a square canvas texture
      this.loadCroppedOrnamentTexture(photo.src, (tex) => {
        if (this.disposed) {
          tex.dispose();
          return;
        }
        photoMat.map = tex;
        photoMat.needsUpdate = true;
      });

      // Position radially on tree and orient outward
      const px = Math.sin(slot.angle) * slot.r;
      const pz = Math.cos(slot.angle) * slot.r;
      ornament.position.set(px, slot.y, pz);
      ornament.lookAt(px * 2.4, slot.y + 0.08, pz * 2.4);

      this.pickableOrnaments.push(photoDisc, body, bezel);
      this.scene.add(ornament);
    });
  }

  private loadCroppedOrnamentTexture(src: string, onLoad: (tex: THREE.CanvasTexture) => void): void {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      const size = 512;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#fffcf1';
      ctx.fillRect(0, 0, size, size);

      const nw = img.naturalWidth || size;
      const nh = img.naturalHeight || size;
      // Cover-crop slightly biased upward (0.42) to keep faces centered in portrait/landscape photos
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

  private buildSnowParticles(): void {
    const isMobile = window.innerWidth < 768;
    const count = isMobile ? 280 : 540;
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count);
    const phases = new Float32Array(count);
    const baseSpeed = new Float32Array(count);

    const maxR = GLOBE_RADIUS - 0.16;
    for (let i = 0; i < count; i++) {
      const p = this.randomPointInGlobe(maxR);
      positions[i * 3] = p.x;
      positions[i * 3 + 1] = p.y;
      positions[i * 3 + 2] = p.z;
      const spd = 0.24 + Math.random() * 0.34;
      baseSpeed[i] = spd;
      velocities[i] = spd;
      phases[i] = Math.random() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const flakeTex = this.createSnowflakeSprite();
    const mat = new THREE.PointsMaterial({
      map: flakeTex,
      color: 0xfffcf5,
      size: isMobile ? 0.085 : 0.072,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });

    this.snowPoints = new THREE.Points(geo, mat);
    this.snowPoints.renderOrder = 6;
    this.snowData = { velocities, phases, baseSpeed };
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

  private createSnowflakeSprite(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, 'rgba(255, 253, 245, 1)');
    g.addColorStop(0.45, 'rgba(255, 252, 240, 0.72)');
    g.addColorStop(1, 'rgba(255, 252, 240, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildGlassDome(): void {
    // Complete 3D glass sphere shell tuned for clarity: crisp edge highlights without clouding photos
    const glassGeo = new THREE.SphereGeometry(GLOBE_RADIUS, 64, 48);
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.14,
      roughness: 0.06,
      metalness: 0.02,
      reflectivity: 0.85,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.15,
      depthWrite: false,
      side: THREE.FrontSide,
    });
    const glassShell = new THREE.Mesh(glassGeo, glassMat);
    glassShell.position.y = GLOBE_CENTER_Y;
    glassShell.renderOrder = 10;
    this.scene.add(glassShell);

    // Subtle Fresnel rim-glow shell for delicate champagne-glass edge definition
    const rimMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uColor: { value: new THREE.Color(0xf6e6c5) },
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
          float rim = pow(1.0 - ndotv, 3.6);
          gl_FragColor = vec4(uColor, rim * 0.32);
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
    controls.autoRotateSpeed = 0.65;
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
      const dx = e.clientX - this.pointerDownPos.x;
      const dy = e.clientY - this.pointerDownPos.y;
      const dist = Math.hypot(dx, dy);
      const wasMulti = this.isMultiTouch;
      this.pointerDownId = null;
      this.isMultiTouch = false;

      // Strict click-vs-drag distinction (< 6px single pointer) prevents accidental photo opens while rotating
      if (!wasMulti && dist < 6) {
        this.pickOrnamentAt(e.clientX, e.clientY);
      }
    });

    el.addEventListener('pointercancel', () => {
      this.pointerDownId = null;
      this.isMultiTouch = false;
    });

    el.addEventListener('pointermove', (e) => {
      if (this.pointerDownId !== null) return;
      const hit = this.raycastOrnament(e.clientX, e.clientY);
      el.style.cursor = hit !== null ? 'pointer' : 'grab';
    });
  }

  private raycastOrnament(clientX: number, clientY: number): number | null {
    const rect = this.opts.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    this.ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.pickableOrnaments, false);
    if (hits.length === 0) return null;
    const idx = hits[0].object.userData.photoIndex;
    return typeof idx === 'number' ? idx : null;
  }

  private pickOrnamentAt(clientX: number, clientY: number): void {
    const idx = this.raycastOrnament(clientX, clientY);
    if (idx !== null) {
      this.opts.onSelectPhoto(idx);
    }
  }

  public setAutoOrbit(enabled: boolean): void {
    this.autoOrbit = enabled;
    if (this.controls) {
      this.controls.autoRotate = enabled;
    }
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

  public triggerSnowBurst(): void {
    this.snowBurst = 1.0;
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

    // Smooth camera reset animation
    if (this.isResettingCamera && this.controls) {
      this.resetProgress = Math.min(1, this.resetProgress + dt * 1.9);
      const ease = 1 - Math.pow(1 - this.resetProgress, 3);
      this.camera.position.lerpVectors(this.resetStartPos, DEFAULT_CAMERA_POS, ease);
      this.controls.target.lerpVectors(this.resetStartTarget, DEFAULT_TARGET, ease);
      if (this.resetProgress >= 1) {
        this.isResettingCamera = false;
      }
    }

    // Gentle warm fairy light breathing
    if (!this.reducedMotion) {
      for (const bulb of this.lightBulbs) {
        const mat = bulb.material as THREE.MeshStandardMaterial;
        const p = bulb.userData.phase as number;
        mat.emissiveIntensity = 0.85 + Math.sin(elapsed * 2.1 + p) * 0.42;
      }
      if (this.starMesh) {
        this.starMesh.rotation.y = Math.sin(elapsed * 0.65) * 0.25;
      }
    }

    // 3D falling snow inside spherical glass bounds
    if (this.snowPoints && this.snowData) {
      const posAttr = this.snowPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      const count = this.snowData.velocities.length;
      const maxR = GLOBE_RADIUS - 0.16;

      if (this.snowBurst > 0) {
        this.snowBurst = Math.max(0, this.snowBurst - dt * 0.28);
      }
      const speedMult = this.reducedMotion ? 0.2 : 1 + this.snowBurst * 2.8;
      const swirlMult = this.reducedMotion ? 0.04 : 0.14 + this.snowBurst * 0.65;

      for (let i = 0; i < count; i++) {
        const idx = i * 3;
        let x = arr[idx];
        let y = arr[idx + 1];
        let z = arr[idx + 2];
        const phase = this.snowData.phases[i];

        y -= this.snowData.baseSpeed[i] * speedMult * dt;
        x += Math.sin(elapsed * 1.1 + phase) * swirlMult * dt;
        z += Math.cos(elapsed * 0.95 + phase) * swirlMult * dt;

        const dy = y - GLOBE_CENTER_Y;
        const r2 = x * x + dy * dy + z * z;
        if (y < -0.78 || r2 > maxR * maxR) {
          // Respawn near top dome interior
          const angle = Math.random() * Math.PI * 2;
          const rad = Math.sqrt(Math.random()) * (maxR * 0.72);
          x = Math.cos(angle) * rad;
          z = Math.sin(angle) * rad;
          y = GLOBE_CENTER_Y + Math.sqrt(Math.max(0.05, maxR * maxR - rad * rad)) * (0.65 + Math.random() * 0.3);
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
