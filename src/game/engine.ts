import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { computeAiInput } from './ai';
import { ProceduralAudio } from './audio';
import { cycleCameraMode, getCameraRigParams, normalizeAngle, stepCameraYaw } from './camera';
import { createCarMesh, syncCarMesh, type CarMeshRig } from './carMesh';
import { getLiveryById, getRivalLiveries } from './liveries';
import { createCarState, FIXED_DT, MAX_SPEED, resolveCarCollisions, stepCarPhysics } from './physics';
import {
  clearAllTrackRecords,
  createSaveBackup,
  flushAllRecordsAndSettings,
  formatDelta,
  loadAllTrackRecords,
  loadCameraMode,
  loadGraphicsQuality,
  loadMuted,
  loadSelectedLiveryId,
  saveCameraMode,
  saveGraphicsQuality,
  saveMuted,
  saveSelectedLiveryId,
  saveTrackRecord,
  type ParsedBackupResult,
  type SaveBackupPayload,
} from './storage';
import { createTrackTextures, type TrackTextureSet } from './textures';
import { buildTrackScene, type BuiltTrack } from './trackBuilder';
import { getTrack } from './tracks';
import { TOKENS } from '../theme/tokens';
import type {
  BoostTier,
  CameraMode,
  CarInput,
  CarState,
  GamePhase,
  GhostFrame,
  GraphicsQuality,
  HudSnapshot,
  MinimapCar,
  Particle,
  PopupNotice,
  RaceMode,
  SavedTrackRecord,
  StandingRow,
  Track,
  TrackId,
} from './types';

export interface TouchInputState {
  left: boolean;
  right: boolean;
  throttle: boolean;
  brake: boolean;
  drift: boolean;
  boost: boolean;
}

const MAX_SKID_SEGMENTS = 1400;
const MAX_SMOKE_PARTICLES = 240;
const MAX_SPARK_PARTICLES = 180;
const BASE_FOV = 58;
const MAX_FOV = 72;

function detectSoftwareGl(): boolean {
  try {
    const c = document.createElement('canvas');
    const gl =
      (c.getContext('webgl2') as WebGL2RenderingContext | null) ||
      (c.getContext('webgl') as WebGLRenderingContext | null);
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    const isSw = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return isSw;
  } catch {
    return true;
  }
}

export class ApexDropEngine {
  private container: HTMLElement;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private audio: ProceduralAudio;

  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private skyMesh: THREE.Mesh | null = null;
  private cloudGroup: THREE.Group | null = null;
  private clouds: Array<{ mesh: THREE.Group; baseX: number; baseZ: number; baseY: number; speed: number; range: number }> = [];
  private envRT: THREE.WebGLRenderTarget | null = null;
  private pmrem: THREE.PMREMGenerator | null = null;

  private isSoftwareGl = false;
  private webglError: string | null = null;
  private webglFailed = false;
  private contextLost = false;
  private engineReady = false;
  private graphicsQuality: GraphicsQuality;
  private smokeCap = MAX_SMOKE_PARTICLES;
  private sparkCap = MAX_SPARK_PARTICLES;
  private isFullscreen = false;
  private fullscreenSupported = false;
  private maxAnisotropy = 4;
  private disposed = false;

  // Frame loop handles
  private rafId: number | null = null;
  private softTimerId: number | null = null;
  private syncTimerId: number | null = null;
  private lastTimeMs = 0;
  private accumulator = 0;
  private elapsedTime = 0;
  private lastHudEmitMs = 0;
  private tickCounter = 0;

  // Track scene assets
  private trackId: TrackId = 'sunburst';
  private track: Track;
  private textures: TrackTextureSet | null = null;
  private builtTrack: BuiltTrack | null = null;

  // Persistent 3D skid marks buffer
  private skidMesh: THREE.Mesh | null = null;
  private skidPositions: Float32Array;
  private skidColors: Float32Array;
  private skidCursor = 0;
  private skidCount = 0;

  // Pooled 3D particle instanced meshes
  private smokePool: Particle[] = [];
  private sparkPool: Particle[] = [];
  private smokeMesh: THREE.InstancedMesh | null = null;
  private sparkMesh: THREE.InstancedMesh | null = null;
  private smokeCursor = 0;
  private sparkCursor = 0;
  private dummyObj = new THREE.Object3D();
  private tmpColor = new THREE.Color();

  // Game state
  private phase: GamePhase = 'title';
  private mode: RaceMode = 'race';
  private cameraMode: CameraMode;
  private selectedLiveryId: string;
  private trackRecords: Record<TrackId, SavedTrackRecord>;

  private cars: CarState[] = [];
  private carRigs = new Map<string, CarMeshRig>();
  private ghostRig: CarMeshRig | null = null;
  private ghostState: { active: boolean; x: number; z: number; heading: number; steerAngle: number; drifting: boolean; boosting: boolean } = {
    active: false,
    x: 0,
    z: 0,
    heading: 0,
    steerAngle: 0,
    drifting: false,
    boosting: false,
  };

  private raceTime = 0;
  private countdownTimer = 0;
  private countdownValue = 3;
  private lastCountdownBeep = 4;
  private goLightTimer = 0;
  private hintAlpha = 1.0;
  private raceElapsedSinceGo = 0;
  private newLapRecord = false;
  private newRaceRecord = false;
  private playerTopSpeedKmh = 0;
  private driftBoostCount = 0;
  private previousBestRaceTime: number | null = null;
  private previousBestLapTime: number | null = null;
  private previousBestSectorSplits: number[] = [];
  private popup: PopupNotice | null = null;
  private popupTimer = 0;
  private popupSeq = 1;

  // Ghost recording
  private currentLapGhost: GhostFrame[] = [];
  private bestLapGhostRun: GhostFrame[] = [];
  private bestRunSplits: number[] = [];

  // Camera rig state
  private camYaw = 0;
  private camPos = new THREE.Vector3(0, 12, -20);
  private camLook = new THREE.Vector3(0, 0, 0);
  private camShake = 0;
  private demoCamAngle = 0;
  private curFov = BASE_FOV;

  // Inputs
  private keys = new Set<string>();
  private boostPressedThisTick = false;
  private touch: TouchInputState = {
    left: false,
    right: false,
    throttle: false,
    brake: false,
    drift: false,
    boost: false,
  };
  private touchBoostLatch = false;

  private resizeObserver: ResizeObserver | null = null;

  constructor(container: HTMLElement, onHudUpdate: (snapshot: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.cameraMode = loadCameraMode();
    this.selectedLiveryId = loadSelectedLiveryId();
    this.graphicsQuality = loadGraphicsQuality();
    this.trackRecords = loadAllTrackRecords();
    this.track = getTrack(this.trackId);
    this.fullscreenSupported = this.detectFullscreenSupport();

    this.audio = new ProceduralAudio();
    this.audio.setMuted(loadMuted());

    // Pre-allocate skid buffer typed arrays
    this.skidPositions = new Float32Array(MAX_SKID_SEGMENTS * 4 * 3);
    this.skidColors = new Float32Array(MAX_SKID_SEGMENTS * 4 * 3);

    // Pre-allocate particle pools
    for (let i = 0; i < MAX_SMOKE_PARTICLES; i++) {
      this.smokePool.push({
        active: false,
        kind: 'smoke',
        x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0,
        size: 0.4, grow: 1.0, life: 0, maxLife: 0.6,
        colorHex: 0xffffff, alpha: 0.7, rotX: 0, rotY: 0, rotZ: 0, spin: 0,
      });
    }
    for (let i = 0; i < MAX_SPARK_PARTICLES; i++) {
      this.sparkPool.push({
        active: false,
        kind: 'spark',
        x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0,
        size: 0.14, grow: 0, life: 0, maxLife: 0.35,
        colorHex: 0xffb800, alpha: 1.0, rotX: 0, rotY: 0, rotZ: 0, spin: 0,
      });
    }

    // Core Three.js scene
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(BASE_FOV, 16 / 9, 0.4, 950);
    this.hemiLight = new THREE.HemisphereLight(TOKENS.hemiSky, TOKENS.hemiGround, 0.96);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(TOKENS.sunLight, 1.92);
    this.sunLight.position.set(60, 95, 50);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.initRenderer();
    this.initSkidBuffer();
    this.initParticlePools();
    this.loadTrack(this.trackId);
    this.setupDemoCars();
    this.applyGraphicsQualityToScene();
    this.bindEvents();
    this.setDomState('title');
    this.emitHud(true);

    if (this.webglFailed || !this.renderer) {
      this.engineReady = true;
      this.emitHud(true);
      return;
    }

    this.updateCamera(0.016);
    this.renderScene();
    void this.warmUpAndStart();
  }

  private detectFullscreenSupport(): boolean {
    if (typeof document === 'undefined') return false;
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
    const doc = document as Document & { webkitFullscreenEnabled?: boolean };
    const enabled = doc.fullscreenEnabled ?? doc.webkitFullscreenEnabled ?? false;
    return Boolean(enabled && (typeof el.requestFullscreen === 'function' || typeof el.webkitRequestFullscreen === 'function'));
  }

  private async warmUpAndStart(): Promise<void> {
    const renderer = this.renderer;
    if (renderer && !this.isSoftwareGl) {
      try {
        const compileTask =
          typeof renderer.compileAsync === 'function'
            ? renderer.compileAsync(this.scene, this.camera)
            : Promise.resolve().then(() => renderer.compile(this.scene, this.camera));
        await Promise.race([
          compileTask,
          new Promise<void>((resolve) => window.setTimeout(resolve, 1400)),
        ]);
      } catch {
        // Proceed gracefully even if async shader compilation isn't supported
      }
    }
    if (this.disposed) return;
    this.engineReady = true;
    this.lastTimeMs = performance.now();
    this.emitHud(true);
    this.scheduleNextFrame();
  }

  private initRenderer(): void {
    this.isSoftwareGl = detectSoftwareGl();
    const width = Math.max(1, this.container.clientWidth || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || window.innerHeight);

    try {
      const renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
      });
      const dprCap = this.graphicsQuality === 'low' ? 1.25 : 2;
      renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, dprCap));
      renderer.setSize(width, height, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.96;

      renderer.shadowMap.enabled = !this.isSoftwareGl;
      renderer.shadowMap.type = this.graphicsQuality === 'low' ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;

      if (!this.isSoftwareGl) {
        const shadowSize = this.graphicsQuality === 'low' ? 1024 : 2048;
        this.sunLight.castShadow = true;
        this.sunLight.shadow.mapSize.set(shadowSize, shadowSize);
        this.sunLight.shadow.camera.near = 15;
        this.sunLight.shadow.camera.far = 230;
        const frust = 52;
        this.sunLight.shadow.camera.left = -frust;
        this.sunLight.shadow.camera.right = frust;
        this.sunLight.shadow.camera.top = frust;
        this.sunLight.shadow.camera.bottom = -frust;
        this.sunLight.shadow.bias = -0.0005;
        this.sunLight.shadow.normalBias = 0.04;
      }

      this.maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);

      const canvas = renderer.domElement;
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.display = 'block';
      canvas.className = 'game-canvas-layer';
      canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
      canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);

      this.container.innerHTML = '';
      this.container.appendChild(canvas);

      this.rebuildEnvironment(renderer);

      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      this.renderer = renderer;
      this.webglFailed = false;
      this.webglError = null;
    } catch {
      this.webglFailed = true;
      this.webglError = 'WebGL is unavailable or disabled in this browser. Enable hardware acceleration or try a modern browser like Chrome, Firefox, Safari, or Edge.';
      this.renderer = null;
    }
  }

  private rebuildEnvironment(renderer: THREE.WebGLRenderer): void {
    try {
      this.envRT?.dispose();
      this.pmrem?.dispose();
      // Studio-balanced environment reflections for sweeping clearcoat car highlights
      this.pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      this.envRT = this.pmrem.fromScene(roomEnv, 0.04);
      this.scene.environment = this.envRT.texture;
      this.scene.environmentIntensity = 0.24;
      roomEnv.dispose();
    } catch {
      this.scene.environment = null;
    }
  }

  private applyGraphicsQualityToScene(): void {
    const isHigh = this.graphicsQuality === 'high';
    this.smokeCap = isHigh ? MAX_SMOKE_PARTICLES : 90;
    this.sparkCap = isHigh ? MAX_SPARK_PARTICLES : 70;
    if (this.cloudGroup) {
      this.cloudGroup.visible = isHigh;
    }
    if (this.renderer) {
      const dprCap = isHigh ? 2 : 1.25;
      this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, dprCap));
      if (!this.isSoftwareGl) {
        const nextType = isHigh ? THREE.PCFSoftShadowMap : THREE.BasicShadowMap;
        const nextSize = isHigh ? 2048 : 1024;
        this.sunLight.castShadow = isHigh;
        if (this.renderer.shadowMap.type !== nextType) {
          this.renderer.shadowMap.type = nextType;
        }
        if (this.sunLight.shadow.mapSize.x !== nextSize) {
          this.sunLight.shadow.mapSize.set(nextSize, nextSize);
          this.sunLight.shadow.map?.dispose();
          this.sunLight.shadow.map = null;
        }
        this.renderer.shadowMap.needsUpdate = true;
      }
      this.handleResize();
    }
  }

  private stopFrameTimers(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.softTimerId !== null) {
      clearTimeout(this.softTimerId);
      this.softTimerId = null;
    }
    if (this.syncTimerId !== null) {
      clearTimeout(this.syncTimerId);
      this.syncTimerId = null;
    }
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.stopFrameTimers();
    this.contextLost = true;
    this.webglError = 'Graphics context lost — restoring...';
    this.clearHeldKeys();
    if (this.phase === 'racing' || this.phase === 'countdown') {
      this.phase = 'paused';
      this.setDomState('paused');
    }
    this.audio.suspend();
    this.flushPersistentData();
    this.emitHud(true);
  };

  private handleContextRestored = (): void => {
    if (this.disposed || !this.renderer) return;
    try {
      this.rebuildEnvironment(this.renderer);
      const savedPhase = this.phase;
      const savedCars = this.cars;
      const savedSkidCount = this.skidCount;
      this.loadTrack(this.trackId);
      this.cars = savedCars;
      this.rebuildCarMeshes();
      if (this.skidMesh) {
        this.skidCount = savedSkidCount;
        this.skidMesh.geometry.attributes.position.needsUpdate = true;
        this.skidMesh.geometry.attributes.color.needsUpdate = true;
        this.skidMesh.geometry.setDrawRange(0, this.skidCount * 6);
      }
      if (this.smokeMesh) this.smokeMesh.instanceMatrix.needsUpdate = true;
      if (this.sparkMesh) this.sparkMesh.instanceMatrix.needsUpdate = true;
      this.applyGraphicsQualityToScene();
      this.phase = savedPhase === 'racing' || savedPhase === 'countdown' ? 'paused' : savedPhase;
      this.contextLost = false;
      this.webglError = null;
      this.lastTimeMs = performance.now();
      this.emitHud(true);
      this.scheduleNextFrame();
    } catch {
      this.webglError = 'Unable to restore graphics context. Try refreshing the page.';
      this.emitHud(true);
    }
  };

  private initSkidBuffer(): void {
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(this.skidPositions, 3));
    geom.setAttribute('color', new THREE.BufferAttribute(this.skidColors, 3));
    const indices = new Uint32Array(MAX_SKID_SEGMENTS * 6);
    for (let i = 0; i < MAX_SKID_SEGMENTS; i++) {
      const v = i * 4;
      const o = i * 6;
      indices[o + 0] = v + 0;
      indices[o + 1] = v + 1;
      indices[o + 2] = v + 2;
      indices[o + 3] = v + 1;
      indices[o + 4] = v + 3;
      indices[o + 5] = v + 2;
    }
    geom.setIndex(new THREE.BufferAttribute(indices, 1));
    geom.setDrawRange(0, 0);

    const mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.frustumCulled = false;
    this.skidMesh = mesh;
    this.scene.add(mesh);
  }

  private clearSkids(): void {
    this.skidCursor = 0;
    this.skidCount = 0;
    this.skidMesh?.geometry.setDrawRange(0, 0);
  }

  private addSkidSegment(
    x0: number, z0: number, x1: number, z1: number,
    halfWidth: number, colorHex: number
  ): void {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 0.08 || len > 5.0) return;

    const px = (-dz / len) * halfWidth;
    const pz = (dx / len) * halfWidth;
    const y = 0.042;

    const vBase = this.skidCursor * 12;
    this.skidPositions[vBase + 0] = x0 - px;
    this.skidPositions[vBase + 1] = y;
    this.skidPositions[vBase + 2] = z0 - pz;
    this.skidPositions[vBase + 3] = x0 + px;
    this.skidPositions[vBase + 4] = y;
    this.skidPositions[vBase + 5] = z0 + pz;
    this.skidPositions[vBase + 6] = x1 - px;
    this.skidPositions[vBase + 7] = y;
    this.skidPositions[vBase + 8] = z1 - pz;
    this.skidPositions[vBase + 9] = x1 + px;
    this.skidPositions[vBase + 10] = y;
    this.skidPositions[vBase + 11] = z1 + pz;

    this.tmpColor.setHex(colorHex);
    for (let k = 0; k < 4; k++) {
      this.skidColors[vBase + k * 3 + 0] = this.tmpColor.r;
      this.skidColors[vBase + k * 3 + 1] = this.tmpColor.g;
      this.skidColors[vBase + k * 3 + 2] = this.tmpColor.b;
    }

    this.skidCursor = (this.skidCursor + 1) % MAX_SKID_SEGMENTS;
    if (this.skidCount < MAX_SKID_SEGMENTS) this.skidCount++;

    if (this.skidMesh) {
      this.skidMesh.geometry.attributes.position.needsUpdate = true;
      this.skidMesh.geometry.attributes.color.needsUpdate = true;
      this.skidMesh.geometry.setDrawRange(0, this.skidCount * 6);
    }
  }

  private initParticlePools(): void {
    const smokeGeom = new THREE.IcosahedronGeometry(0.45, 0);
    const smokeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.96,
      metalness: 0.0,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    const smokeMesh = new THREE.InstancedMesh(smokeGeom, smokeMat, MAX_SMOKE_PARTICLES);
    smokeMesh.frustumCulled = false;
    this.smokeMesh = smokeMesh;
    this.scene.add(smokeMesh);

    const sparkGeom = new THREE.BoxGeometry(0.16, 0.16, 0.62);
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const sparkMesh = new THREE.InstancedMesh(sparkGeom, sparkMat, MAX_SPARK_PARTICLES);
    sparkMesh.frustumCulled = false;
    this.sparkMesh = sparkMesh;
    this.scene.add(sparkMesh);

    this.clearParticles();
  }

  private clearParticles(): void {
    this.dummyObj.position.set(0, -100, 0);
    this.dummyObj.scale.setScalar(0);
    this.dummyObj.updateMatrix();
    for (let i = 0; i < MAX_SMOKE_PARTICLES; i++) {
      this.smokePool[i].active = false;
      this.smokeMesh?.setMatrixAt(i, this.dummyObj.matrix);
    }
    for (let i = 0; i < MAX_SPARK_PARTICLES; i++) {
      this.sparkPool[i].active = false;
      this.sparkMesh?.setMatrixAt(i, this.dummyObj.matrix);
    }
    if (this.smokeMesh) this.smokeMesh.instanceMatrix.needsUpdate = true;
    if (this.sparkMesh) this.sparkMesh.instanceMatrix.needsUpdate = true;
  }

  private spawnSmoke(x: number, y: number, z: number, vx: number, vy: number, vz: number, colorHex: number, size = 0.72, maxLife = 0.65): void {
    const p = this.smokePool[this.smokeCursor];
    this.smokeCursor = (this.smokeCursor + 1) % this.smokeCap;
    p.active = true;
    p.kind = 'smoke';
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.size = size;
    p.grow = 1.9;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.colorHex = colorHex;
    p.rotX = Math.random() * 6;
    p.rotY = Math.random() * 6;
    p.rotZ = 0;
    p.spin = (Math.random() - 0.5) * 3.0;
  }

  private spawnSpark(x: number, y: number, z: number, vx: number, vy: number, vz: number, colorHex: number, kind: 'spark' | 'confetti' = 'spark', maxLife = 0.34, size = 0.85): void {
    const p = this.sparkPool[this.sparkCursor];
    this.sparkCursor = (this.sparkCursor + 1) % this.sparkCap;
    p.active = true;
    p.kind = kind;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.size = size;
    p.grow = 0;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.colorHex = colorHex;
    p.rotX = Math.random() * 6;
    p.rotY = Math.atan2(vx, vz);
    p.rotZ = Math.random() * 6;
    p.spin = kind === 'confetti' ? 7.5 : 1.5;
  }

  private stepParticles(dt: number): void {
    if (this.smokeMesh) {
      for (let i = 0; i < MAX_SMOKE_PARTICLES; i++) {
        const p = this.smokePool[i];
        if (!p.active) continue;
        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          this.dummyObj.position.set(0, -100, 0);
          this.dummyObj.scale.setScalar(0);
          this.dummyObj.updateMatrix();
          this.smokeMesh.setMatrixAt(i, this.dummyObj.matrix);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.vx *= 0.94;
        p.vz *= 0.94;
        p.rotY += p.spin * dt;
        const frac = 1 - p.life / p.maxLife;
        const sc = p.size * (0.65 + frac * p.grow) * Math.min(1, p.life / 0.2);
        this.dummyObj.position.set(p.x, p.y, p.z);
        this.dummyObj.rotation.set(p.rotX, p.rotY, p.rotZ);
        this.dummyObj.scale.setScalar(Math.max(0.01, sc));
        this.dummyObj.updateMatrix();
        this.smokeMesh.setMatrixAt(i, this.dummyObj.matrix);
        this.tmpColor.setHex(p.colorHex);
        this.smokeMesh.setColorAt(i, this.tmpColor);
      }
      this.smokeMesh.instanceMatrix.needsUpdate = true;
      if (this.smokeMesh.instanceColor) this.smokeMesh.instanceColor.needsUpdate = true;
    }

    if (this.sparkMesh) {
      for (let i = 0; i < MAX_SPARK_PARTICLES; i++) {
        const p = this.sparkPool[i];
        if (!p.active) continue;
        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          this.dummyObj.position.set(0, -100, 0);
          this.dummyObj.scale.setScalar(0);
          this.dummyObj.updateMatrix();
          this.sparkMesh.setMatrixAt(i, this.dummyObj.matrix);
          continue;
        }
        p.vy -= (p.kind === 'confetti' ? 6.5 : 15.0) * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        if (p.y < 0.08) {
          p.y = 0.08;
          p.vy = -p.vy * 0.35;
        }
        if (p.kind === 'confetti') {
          p.rotX += p.spin * dt;
          p.rotZ += p.spin * 0.7 * dt;
        }
        const sc = p.size * Math.min(1, p.life / (p.maxLife * 0.45));
        this.dummyObj.position.set(p.x, p.y, p.z);
        this.dummyObj.rotation.set(p.rotX, p.rotY, p.rotZ);
        this.dummyObj.scale.set(
          p.kind === 'confetti' ? sc * 1.4 : sc,
          p.kind === 'confetti' ? sc * 0.45 : sc,
          sc
        );
        this.dummyObj.updateMatrix();
        this.sparkMesh.setMatrixAt(i, this.dummyObj.matrix);
        this.tmpColor.setHex(p.colorHex);
        this.sparkMesh.setColorAt(i, this.tmpColor);
      }
      this.sparkMesh.instanceMatrix.needsUpdate = true;
      if (this.sparkMesh.instanceColor) this.sparkMesh.instanceColor.needsUpdate = true;
    }
  }

  private loadTrack(id: TrackId): void {
    this.trackId = id;
    this.track = getTrack(id);

    // Dispose old track assets cleanly
    if (this.builtTrack) {
      this.scene.remove(this.builtTrack.group);
      this.builtTrack.dispose();
      this.builtTrack = null;
    }
    if (this.skyMesh) {
      this.scene.remove(this.skyMesh);
      this.skyMesh.geometry.dispose();
      (this.skyMesh.material as THREE.Material).dispose();
      this.skyMesh = null;
    }
    if (this.textures) {
      this.textures.dispose();
      this.textures = null;
    }

    this.textures = createTrackTextures(this.track.palette, this.maxAnisotropy, id);
    this.builtTrack = buildTrackScene(this.track, this.textures);
    this.scene.add(this.builtTrack.group);

    // Custom GLSL gradient sky dome with soft morning sun disc halo
    const sunDir = new THREE.Vector3(0.54, 0.48, 0.69).normalize();
    const skyGeom = new THREE.SphereGeometry(620, 28, 16);
    const skyMat = new THREE.ShaderMaterial({
      uniforms: {
        uTopColor: { value: new THREE.Color(this.track.palette.sky) },
        uHorizonColor: { value: new THREE.Color(this.track.palette.horizon) },
        uSunColor: { value: new THREE.Color(0xfff4d4) },
        uSunDir: { value: sunDir },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        varying vec3 vWorldDir;
        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y * 1.15, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.62));
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float halo = pow(sunDot, 14.0) * 0.28;
          float disc = smoothstep(0.9965, 0.9988, sunDot) * 0.85;
          col = mix(col, uSunColor, clamp(halo + disc, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
    });
    this.skyMesh = new THREE.Mesh(skyGeom, skyMat);
    this.scene.add(this.skyMesh);

    // Build slow-drifting faceted low-poly cloud puffs high above circuit
    this.disposeCloudGroup();
    const cloudGroup = new THREE.Group();
    const puffGeom = new THREE.IcosahedronGeometry(1, 0);
    const puffMat = new THREE.MeshStandardMaterial({
      color: TOKENS.hex.ivory,
      roughness: 0.95,
      metalness: 0.0,
      fog: true,
    });
    for (let i = 0; i < 14; i++) {
      const cg = new THREE.Group();
      const clusters = 3 + (i % 2);
      for (let k = 0; k < clusters; k++) {
        const puff = new THREE.Mesh(puffGeom, puffMat);
        const rad = (k === 0 ? 11 : 7.5 + (k % 2) * 2.2) * (0.85 + (i % 3) * 0.22);
        puff.scale.set(rad * 1.4, rad * 0.55, rad * 1.1);
        puff.position.set((k - 1) * 10.5, k === 0 ? 2.0 : -0.6, (k % 2 === 0 ? -1 : 1) * 2.4);
        puff.rotation.y = (i + k) * 0.7;
        cg.add(puff);
      }
      const bx = -290 + ((i * 89) % 580);
      const bz = -270 + ((i * 113) % 520);
      const by = 82 + (i % 4) * 14;
      cg.position.set(bx, by, bz);
      cloudGroup.add(cg);
      this.clouds.push({ mesh: cg, baseX: bx, baseZ: bz, baseY: by, speed: 1.6 + (i % 4) * 0.45, range: 320 });
    }
    this.cloudGroup = cloudGroup;
    this.scene.add(cloudGroup);

    this.scene.background = new THREE.Color(this.track.palette.horizon);
    this.scene.fog = new THREE.Fog(this.track.palette.fog, 155, 500);
    this.hemiLight.color.set(TOKENS.hemiSky);
    this.hemiLight.groundColor.set(TOKENS.hemiGround);

    this.clearSkids();
    this.clearParticles();
    this.updateGantryLights();
  }

  private disposeCloudGroup(): void {
    if (!this.cloudGroup) return;
    this.scene.remove(this.cloudGroup);
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    this.cloudGroup.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      geometries.add(mesh.geometry);
      if (Array.isArray(mesh.material)) {
        for (const m of mesh.material) materials.add(m);
      } else if (mesh.material) {
        materials.add(mesh.material);
      }
    });
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    this.cloudGroup = null;
    this.clouds = [];
  }

  private clearCarMeshes(): void {
    for (const rig of this.carRigs.values()) {
      this.scene.remove(rig.root);
      rig.dispose();
    }
    this.carRigs.clear();
    if (this.ghostRig) {
      this.scene.remove(this.ghostRig.root);
      this.ghostRig.dispose();
      this.ghostRig = null;
    }
  }

  private rebuildCarMeshes(): void {
    this.clearCarMeshes();
    if (!this.textures) return;
    for (const car of this.cars) {
      const rig = createCarMesh(car.livery, this.textures.shadowDiscMap, false);
      this.carRigs.set(car.id, rig);
      this.scene.add(rig.root);
      syncCarMesh(rig, car, this.elapsedTime);
    }

    if (this.mode === 'timetrial' && this.phase !== 'title') {
      const rec = this.trackRecords[this.trackId];
      if (rec && rec.ghostFrames.length > 2) {
        const gLivery = getLiveryById(rec.ghostLiveryId ?? this.selectedLiveryId);
        this.ghostRig = createCarMesh(gLivery, this.textures.shadowDiscMap, true);
        this.ghostRig.root.visible = false;
        this.scene.add(this.ghostRig.root);
      }
    }
  }

  private setupDemoCars(): void {
    const playerLivery = getLiveryById(this.selectedLiveryId);
    const rivals = getRivalLiveries(this.selectedLiveryId);
    this.cars = [
      createCarState(this.track, { id: 'demo-0', name: 'APEX', isPlayer: false, livery: playerLivery, gridSlot: 0, aiSkill: 0.96 }),
      ...rivals.map((r, i) =>
        createCarState(this.track, { id: r.id, name: r.name, isPlayer: false, livery: r.livery, gridSlot: i + 1, aiSkill: r.skill })
      ),
    ];
    // Spawn demo pack further along the opening curve so the live Title Screen showcases drifting cars cleanly!
    const n = this.track.samples.length;
    this.cars.forEach((c, i) => {
      const startIdx = (14 + i * 3) % n;
      const sp = this.track.samples[startIdx];
      const lat = i % 2 === 0 ? -3.0 : 3.0;
      c.sampleIndex = startIdx;
      c.x = sp.x + sp.rx * lat;
      c.z = sp.z + sp.rz * lat;
      c.heading = Math.atan2(sp.tx, sp.tz);
      const fx = Math.sin(c.heading);
      const fz = Math.cos(c.heading);
      c.vx = fx * 38;
      c.vz = fz * 38;
      c.forwardSpeed = 38;
      c.speed = 38;
      c.totalProgress = sp.s / this.track.totalLength;
    });
    this.rebuildCarMeshes();
    this.snapCameraToCar(this.cars[0]);
  }

  private snapCameraToCar(car: CarState): void {
    this.camYaw = car.heading;
    const params = getCameraRigParams(this.cameraMode);
    const fx = Math.sin(this.camYaw);
    const fz = Math.cos(this.camYaw);
    this.camPos.set(car.x - fx * params.distance, params.height, car.z - fz * params.distance);
    this.camLook.set(car.x + fx * params.lookAhead, params.targetY, car.z + fz * params.lookAhead);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
  }

  private showPopup(text: string, tone: PopupNotice['tone'], duration = 1.4): void {
    this.popup = { id: this.popupSeq++, text, tone };
    this.popupTimer = duration;
  }

  private updateGantryLights(): void {
    if (!this.builtTrack) return;
    const lights = this.builtTrack.gantryLights;
    if (lights.length < 3) return;
    if (this.phase === 'countdown') {
      lights.forEach((mat, i) => {
        const lit =
          (this.countdownValue === 3 && i === 0) ||
          (this.countdownValue === 2 && i <= 1) ||
          (this.countdownValue === 1 && i <= 2);
        if (lit) {
          mat.color.setHex(0xff3b30);
          mat.emissive.setHex(0xff2d20);
          mat.emissiveIntensity = 2.6;
        } else {
          mat.color.setHex(0x2a2a2e);
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0;
        }
      });
    } else if (this.goLightTimer > 0) {
      lights.forEach((mat) => {
        mat.color.setHex(TOKENS.hex.mint);
        mat.emissive.setHex(TOKENS.hex.mint);
        mat.emissiveIntensity = 2.6;
      });
    } else {
      lights.forEach((mat) => {
        mat.color.setHex(0x2a2a2e);
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0;
      });
    }
  }

  private setDomState(state: 'title' | 'playing' | 'paused' | 'gameover'): void {
    document.body.dataset.state = state;
  }

  // --- Public API for React UI ---

  public selectTrack(id: TrackId): void {
    if (this.trackId === id && this.phase === 'title') return;
    this.loadTrack(id);
    if (this.phase === 'title') {
      this.setupDemoCars();
    }
    this.emitHud(true);
  }

  public selectMode(mode: RaceMode): void {
    this.mode = mode;
    this.emitHud(true);
  }

  public selectLivery(liveryId: string): void {
    this.selectedLiveryId = liveryId;
    saveSelectedLiveryId(liveryId);
    if (this.phase === 'title' && this.cars[0]) {
      this.cars[0].livery = getLiveryById(liveryId);
      this.rebuildCarMeshes();
    }
    this.emitHud(true);
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    saveCameraMode(mode);
    const player = this.cars.find((c) => c.isPlayer) ?? this.cars[0];
    if (player && this.phase !== 'title') {
      this.snapCameraToCar(player);
    }
    this.emitHud(true);
  }

  public cycleCamera(): void {
    this.setCameraMode(cycleCameraMode(this.cameraMode));
  }

  public toggleMute(): void {
    const next = !this.audio.isMuted();
    this.audio.setMuted(next);
    saveMuted(next);
    this.emitHud(true);
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.graphicsQuality = quality;
    saveGraphicsQuality(quality);
    this.applyGraphicsQualityToScene();
    this.emitHud(true);
  }

  public toggleFullscreen(): void {
    if (!this.fullscreenSupported) return;
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };
    const el = document.documentElement as HTMLElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    };
    try {
      const current = doc.fullscreenElement || doc.webkitFullscreenElement;
      if (!current) {
        if (typeof el.requestFullscreen === 'function') {
          void el.requestFullscreen().catch(() => {});
        } else if (typeof el.webkitRequestFullscreen === 'function') {
          void el.webkitRequestFullscreen();
        }
      } else {
        if (typeof doc.exitFullscreen === 'function') {
          void doc.exitFullscreen().catch(() => {});
        } else if (typeof doc.webkitExitFullscreen === 'function') {
          void doc.webkitExitFullscreen();
        }
      }
    } catch {
      // Ignore fullscreen denial cleanly
    }
  }

  public unlockAudioGesture(): void {
    this.audio.unlock();
  }

  public getSaveBackupPayload(): SaveBackupPayload {
    return createSaveBackup(this.trackRecords, {
      cameraMode: this.cameraMode,
      selectedLiveryId: this.selectedLiveryId,
      muted: this.audio.isMuted(),
      graphicsQuality: this.graphicsQuality,
    });
  }

  public resetAllRecords(): void {
    this.trackRecords = clearAllTrackRecords();
    this.emitHud(true);
  }

  public applyImportedBackup(parsed: ParsedBackupResult): void {
    this.trackRecords = parsed.records;
    if (parsed.settings.cameraMode) {
      this.cameraMode = parsed.settings.cameraMode;
    }
    if (parsed.settings.selectedLiveryId) {
      this.selectedLiveryId = parsed.settings.selectedLiveryId;
      if (this.phase === 'title' && this.cars[0]) {
        this.cars[0].livery = getLiveryById(this.selectedLiveryId);
        this.rebuildCarMeshes();
      }
    }
    if (typeof parsed.settings.muted === 'boolean') {
      this.audio.setMuted(parsed.settings.muted);
    }
    if (parsed.settings.graphicsQuality) {
      this.graphicsQuality = parsed.settings.graphicsQuality;
      this.applyGraphicsQualityToScene();
    }
    this.flushPersistentData();
    this.emitHud(true);
  }

  private flushPersistentData = (): void => {
    flushAllRecordsAndSettings(this.trackRecords, {
      cameraMode: this.cameraMode,
      selectedLiveryId: this.selectedLiveryId,
      muted: this.audio.isMuted(),
      graphicsQuality: this.graphicsQuality,
    });
  };

  public setTouchInput(partial: Partial<TouchInputState>): void {
    this.audio.unlock();
    if (partial.boost && !this.touch.boost) {
      this.touchBoostLatch = true;
    }
    Object.assign(this.touch, partial);
  }

  public clearTouchAndKeys(): void {
    this.clearHeldKeys();
  }

  public startRace(fromUserGesture = true): void {
    this.clearHeldKeys();
    if (fromUserGesture) {
      this.audio.unlock();
    }
    this.clearSkids();
    this.clearParticles();
    this.raceTime = 0;
    this.countdownTimer = 2.65;
    this.countdownValue = 3;
    this.lastCountdownBeep = 4;
    this.goLightTimer = 0;
    this.hintAlpha = 1.0;
    this.raceElapsedSinceGo = 0;
    this.newLapRecord = false;
    this.newRaceRecord = false;
    this.playerTopSpeedKmh = 0;
    this.driftBoostCount = 0;
    this.previousBestRaceTime = null;
    this.previousBestLapTime = null;
    this.previousBestSectorSplits = [];
    this.popup = null;
    this.popupTimer = 0;
    this.currentLapGhost = [];
    this.bestLapGhostRun = [];
    this.bestRunSplits = [];
    this.ghostState.active = false;
    this.camShake = 0;
    this.tickCounter = 0;

    const playerLivery = getLiveryById(this.selectedLiveryId);
    if (this.mode === 'timetrial') {
      this.cars = [
        createCarState(this.track, { id: 'player', name: 'YOU', isPlayer: true, livery: playerLivery, gridSlot: 0 }),
      ];
    } else {
      const rivals = getRivalLiveries(this.selectedLiveryId);
      this.cars = [
        createCarState(this.track, { id: 'player', name: 'YOU', isPlayer: true, livery: playerLivery, gridSlot: 0 }),
        ...rivals.map((r, i) =>
          createCarState(this.track, { id: r.id, name: r.name, isPlayer: false, livery: r.livery, gridSlot: i + 1, aiSkill: r.skill })
        ),
      ];
    }

    this.rebuildCarMeshes();
    const player = this.cars[0];
    this.snapCameraToCar(player);
    this.phase = 'countdown';
    this.setDomState('playing');
    this.updateGantryLights();
    this.renderScene();
    this.emitHud(true);
  }

  public restartRace(): void {
    this.startRace(true);
  }

  public togglePause(): void {
    if (this.phase === 'racing' || this.phase === 'countdown') {
      this.phase = 'paused';
      this.setDomState('paused');
      this.clearHeldKeys();
      this.audio.silenceLoops();
      this.emitHud(true);
    } else if (this.phase === 'paused' && !this.contextLost) {
      this.audio.unlock();
      this.phase = this.countdownTimer > 0 ? 'countdown' : 'racing';
      this.setDomState('playing');
      this.lastTimeMs = performance.now();
      this.accumulator = 0;
      this.emitHud(true);
    }
  }

  public returnToTitle(): void {
    this.clearHeldKeys();
    this.phase = 'title';
    this.audio.silenceLoops();
    this.goLightTimer = 0;
    this.popup = null;
    this.clearSkids();
    this.clearParticles();
    this.setupDemoCars();
    this.updateGantryLights();
    this.setDomState('title');
    this.emitHud(true);
  }

  // --- Input handling ---

  private isEditableTarget(target: EventTarget | null): boolean {
    if (!target || !(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    return target.isContentEditable;
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.isEditableTarget(e.target)) return;
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }
    if (code === 'KeyM' && !e.repeat) {
      this.toggleMute();
      return;
    }
    if (code === 'KeyF' && !e.repeat) {
      this.toggleFullscreen();
      return;
    }
    if (code === 'KeyC' && !e.repeat) {
      this.cycleCamera();
      return;
    }
    if ((code === 'KeyP' || code === 'Escape') && !e.repeat) {
      if (this.phase === 'racing' || this.phase === 'countdown' || this.phase === 'paused') {
        this.togglePause();
      }
      return;
    }
    if (code === 'KeyR' && !e.repeat) {
      if (this.phase === 'racing' || this.phase === 'countdown' || this.phase === 'paused' || this.phase === 'finished') {
        this.restartRace();
      }
      return;
    }
    if ((code === 'ShiftLeft' || code === 'ShiftRight') && !e.repeat) {
      this.boostPressedThisTick = true;
    }
    this.keys.add(code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onWindowBlur = (): void => {
    this.clearHeldKeys();
    if (this.phase === 'racing' || this.phase === 'countdown') {
      this.phase = 'paused';
      this.setDomState('paused');
      this.audio.suspend();
      this.flushPersistentData();
      this.emitHud(true);
    } else {
      this.audio.silenceLoops();
    }
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      this.onWindowBlur();
    }
  };

  private onFullscreenChange = (): void => {
    const doc = document as Document & { webkitFullscreenElement?: Element | null };
    this.isFullscreen = Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
    this.handleResize();
    this.emitHud(true);
  };

  private clearHeldKeys = (): void => {
    this.keys.clear();
    this.touch.left = false;
    this.touch.right = false;
    this.touch.throttle = false;
    this.touch.brake = false;
    this.touch.drift = false;
    this.touch.boost = false;
    this.touchBoostLatch = false;
  };

  private readPlayerInput(): CarInput {
    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.touch.left;
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.touch.right;
    const throttle = this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.touch.throttle ? 1 : 0;
    const brake = this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.touch.brake ? 1 : 0;
    const drift = this.keys.has('Space') || this.touch.drift;
    const boostRelease = this.boostPressedThisTick || this.touchBoostLatch;
    this.boostPressedThisTick = false;
    this.touchBoostLatch = false;
    return {
      throttle,
      brake,
      steer: (right ? 1 : 0) - (left ? 1 : 0),
      drift,
      boostRelease,
    };
  }

  private handleResize = (): void => {
    if (!this.renderer) return;
    const vv = window.visualViewport;
    const width = Math.max(1, this.container.clientWidth || vv?.width || window.innerWidth);
    const height = Math.max(1, this.container.clientHeight || vv?.height || window.innerHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown, { passive: false });
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('pagehide', this.flushPersistentData);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    document.addEventListener('fullscreenchange', this.onFullscreenChange);
    document.addEventListener('webkitfullscreenchange', this.onFullscreenChange);
    window.visualViewport?.addEventListener('resize', this.handleResize);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
  }

  // --- Simulation step ---

  private fixedUpdate(dt: number): void {
    this.elapsedTime += dt;
    this.tickCounter++;

    if (this.popupTimer > 0) {
      this.popupTimer = Math.max(0, this.popupTimer - dt);
      if (this.popupTimer === 0) this.popup = null;
    }

    if (this.goLightTimer > 0) {
      this.goLightTimer = Math.max(0, this.goLightTimer - dt);
      if (this.goLightTimer === 0) this.updateGantryLights();
    }

    // Animate boost pad UV scroll & offshore sailboats
    if (this.textures) {
      this.textures.boostMap.offset.y -= dt * 1.45;
      if (this.textures.waterMap) {
        this.textures.waterMap.offset.x += dt * 0.03;
      }
    }
    if (this.builtTrack && this.builtTrack.sailboats.length > 0) {
      for (const sb of this.builtTrack.sailboats) {
        sb.group.position.x = sb.baseX + Math.sin(this.elapsedTime * 0.14 + sb.phase) * 9.0;
        sb.group.position.y = sb.baseY + Math.sin(this.elapsedTime * 1.5 + sb.phase) * 0.22;
        sb.group.rotation.z = Math.sin(this.elapsedTime * 1.2 + sb.phase) * 0.045;
      }
    }
    if (this.clouds.length > 0) {
      for (const cl of this.clouds) {
        const span = cl.range * 2;
        const raw = cl.baseX + this.elapsedTime * cl.speed + cl.range;
        const wrapped = ((raw % span) + span) % span - cl.range;
        cl.mesh.position.x = wrapped;
        cl.mesh.position.y = cl.baseY + Math.sin(this.elapsedTime * 0.25 + cl.baseZ * 0.02) * 0.8;
      }
    }

    if (this.phase === 'paused') return;

    // Countdown sequence
    if (this.phase === 'countdown') {
      this.countdownTimer -= dt;
      const nextVal = Math.max(0, Math.ceil(this.countdownTimer));
      if (nextVal !== this.countdownValue) {
        this.countdownValue = nextVal;
        this.updateGantryLights();
      }
      if (nextVal <= 3 && nextVal >= 1 && nextVal < this.lastCountdownBeep) {
        this.lastCountdownBeep = nextVal;
        this.audio.playCountdown(nextVal);
      }
      if (this.countdownTimer <= 0) {
        this.countdownValue = 0;
        this.goLightTimer = 1.4;
        this.phase = 'racing';
        this.updateGantryLights();
        this.audio.playCountdown(0);
        this.showPopup('GO!', 'green', 0.9);
        this.emitHud(true);
      }
      this.stepParticles(dt);
      return;
    }

    const isDemo = this.phase === 'title';
    const playerCar = this.cars.find((c) => c.isPlayer) ?? null;

    if (this.phase === 'racing') {
      this.raceTime += dt;
      this.raceElapsedSinceGo += dt;
      if (this.raceElapsedSinceGo > 4.5) {
        this.hintAlpha = Math.max(0, this.hintAlpha - dt * 0.7);
      }
    }

    const bestSplits = this.trackRecords[this.trackId]?.bestSectorSplits ?? [];

    for (const car of this.cars) {
      let input: CarInput;
      if (isDemo || !car.isPlayer || car.finished) {
        input = computeAiInput(car, this.cars, this.track, isDemo ? null : playerCar, dt, isDemo);
      } else {
        input = this.readPlayerInput();
      }

      const ev = stepCarPhysics(car, input, this.track, this.raceTime, bestSplits, dt);

      // Emit skid marks & tire smoke/sparks
      this.emitCarEffects(car);

      if (car.isPlayer && this.phase === 'racing') {
        const curKmh = Math.round(car.speed * 3.6);
        if (curKmh > this.playerTopSpeedKmh) {
          this.playerTopSpeedKmh = curKmh;
        }
        if (ev.wallHitSpeed > 4.5) {
          this.camShake = Math.min(0.65, this.camShake + ev.wallHitSpeed * 0.018);
          this.audio.playWallHit(ev.wallHitSpeed / 30);
        }
        if (ev.boostStartedTier > 0) {
          this.driftBoostCount += 1;
          this.camShake = Math.min(0.55, this.camShake + 0.14 * ev.boostStartedTier);
          this.audio.playBoost(ev.boostStartedTier);
          const label =
            ev.boostStartedTier === 3 ? 'ULTRA BOOST!' : ev.boostStartedTier === 2 ? 'SUPER BOOST!' : 'DRIFT BOOST!';
          const tone = ev.boostStartedTier === 3 ? 'gold' : ev.boostStartedTier === 2 ? 'orange' : 'amber';
          this.showPopup(label, tone, 1.0);
        }
        if (ev.sectorCompleted !== null && ev.sectorDelta !== null) {
          this.showPopup(formatDelta(ev.sectorDelta), ev.sectorDelta <= 0 ? 'green' : 'red', 1.45);
          this.audio.playCheckpoint(ev.sectorDelta <= 0);
        }
        if (ev.lapCompleted !== null) {
          // Save best lap ghost when player completes a valid lap
          if (ev.newBestLap && this.currentLapGhost.length > 8) {
            this.bestLapGhostRun = this.currentLapGhost.slice();
            this.bestRunSplits = car.sectorTimes.slice();
          }
          if (ev.newBestLap && !ev.finished) {
            this.audio.playBestLap();
            this.showPopup('BEST LAP!', 'gold', 1.6);
          } else if (!ev.finished) {
            this.audio.playCheckpoint(true);
            this.showPopup(`LAP ${car.lap}/${this.track.laps}`, 'amber', 1.3);
          }
          this.currentLapGhost = [];
        }
        if (ev.finished) {
          this.handleRaceFinished(car);
        }
      }
    }

    // Car-to-car collisions
    const hits = resolveCarCollisions(this.cars);
    for (const h of hits) {
      if (h.impact > 3.5) {
        const mx = (h.a.x + h.b.x) * 0.5;
        const mz = (h.a.z + h.b.z) * 0.5;
        for (let s = 0; s < 5; s++) {
          this.spawnSpark(
            mx, 0.75, mz,
            (Math.random() - 0.5) * 14, 4 + Math.random() * 6, (Math.random() - 0.5) * 14,
            0xffd166, 'spark', 0.28, 0.7
          );
        }
        if ((h.a.isPlayer || h.b.isPlayer) && this.phase === 'racing') {
          this.camShake = Math.min(0.6, this.camShake + h.impact * 0.018);
          this.audio.playCarBump(h.impact / 22);
        }
      }
    }

    // Ghost recording (every 3 ticks) & Time Trial replay interpolation
    if (this.phase === 'racing' && playerCar && !playerCar.finished && this.tickCounter % 3 === 0) {
      this.currentLapGhost.push({
        t: this.raceTime - playerCar.lapStartTime,
        x: playerCar.x,
        z: playerCar.z,
        heading: playerCar.heading,
        steerAngle: playerCar.steerAngle,
        drifting: playerCar.drifting,
        boosting: playerCar.boostTimer > 0,
      });
    }

    if (this.mode === 'timetrial' && this.phase === 'racing' && playerCar) {
      this.updateGhostReplay(this.raceTime - playerCar.lapStartTime);
    } else {
      this.ghostState.active = false;
    }

    // Engine & tire audio for player car (scale metre speeds x10 to match audio synth curve)
    if (playerCar && this.phase === 'racing') {
      this.audio.updateContinuous(
        true,
        playerCar.speed * 10,
        playerCar.gear,
        playerCar.lateralSpeed * 10,
        playerCar.drifting,
        playerCar.boostTimer > 0,
        playerCar.surface === 'offroad',
        playerCar.surface === 'kerb'
      );
    } else if (this.phase === 'finished') {
      this.audio.silenceLoops();
    }

    this.stepParticles(dt);
  }

  private emitCarEffects(car: CarState): void {
    const fx = Math.sin(car.heading);
    const fz = Math.cos(car.heading);
    const rx = -Math.cos(car.heading);
    const rz = Math.sin(car.heading);

    const rlX = car.x - fx * 1.38 + rx * 0.98;
    const rlZ = car.z - fz * 1.38 + rz * 0.98;
    const rrX = car.x - fx * 1.38 - rx * 0.98;
    const rrZ = car.z - fz * 1.38 - rz * 0.98;

    const heavySlide = car.drifting || Math.abs(car.slipAngle) > 0.30 || (car.surface === 'offroad' && car.speed > 12);
    if (heavySlide && car.prevRearLeft && car.prevRearRight) {
      const col = car.surface === 'offroad' ? 0xb58d63 : 0x181a20;
      this.addSkidSegment(car.prevRearLeft.x, car.prevRearLeft.z, rlX, rlZ, 0.22, col);
      this.addSkidSegment(car.prevRearRight.x, car.prevRearRight.z, rrX, rrZ, 0.22, col);

      if (this.tickCounter % 2 === 0) {
        const smokeCol = car.surface === 'offroad' ? 0xd9be96 : 0xf1f5f9;
        this.spawnSmoke(rlX, 0.22, rlZ, (Math.random() - 0.5) * 2.5, 1.4 + Math.random() * 1.4, (Math.random() - 0.5) * 2.5, smokeCol, 0.65, 0.55);
        this.spawnSmoke(rrX, 0.22, rrZ, (Math.random() - 0.5) * 2.5, 1.4 + Math.random() * 1.4, (Math.random() - 0.5) * 2.5, smokeCol, 0.65, 0.55);
      }

      if (car.drifting && car.driftTier > 0 && this.tickCounter % 2 === 0) {
        const spCol = car.driftTier === 3 ? 0xfff8d6 : car.driftTier === 2 ? 0xff6b00 : 0xffb800;
        const sideX = car.driftDir >= 0 ? rlX : rrX;
        const sideZ = car.driftDir >= 0 ? rlZ : rrZ;
        this.spawnSpark(
          sideX, 0.22, sideZ,
          -fx * (8 + Math.random() * 5) + (Math.random() - 0.5) * 5,
          1.8 + Math.random() * 3.0,
          -fz * (8 + Math.random() * 5) + (Math.random() - 0.5) * 5,
          spCol, 'spark', 0.26, 0.72
        );
      }
    }

    if (car.wallScraping && this.tickCounter % 2 === 0) {
      this.spawnSpark(
        car.x, 0.55, car.z,
        (Math.random() - 0.5) * 10, 3 + Math.random() * 5, (Math.random() - 0.5) * 10,
        0xffa500, 'spark', 0.25, 0.65
      );
    }

    car.prevRearLeft = { x: rlX, z: rlZ };
    car.prevRearRight = { x: rrX, z: rrZ };
  }

  private updateGhostReplay(lapT: number): void {
    const frames = this.trackRecords[this.trackId]?.ghostFrames;
    if (!frames || frames.length < 2) {
      this.ghostState.active = false;
      return;
    }
    const maxT = frames[frames.length - 1].t;
    if (lapT < 0 || lapT > maxT + 1.5) {
      this.ghostState.active = false;
      return;
    }
    let idx = 0;
    while (idx < frames.length - 2 && frames[idx + 1].t < lapT) idx++;
    const a = frames[idx];
    const b = frames[idx + 1];
    const span = Math.max(0.0001, b.t - a.t);
    const f = Math.max(0, Math.min(1, (lapT - a.t) / span));
    this.ghostState.active = true;
    this.ghostState.x = a.x + (b.x - a.x) * f;
    this.ghostState.z = a.z + (b.z - a.z) * f;
    this.ghostState.heading = normalizeAngle(a.heading + normalizeAngle(b.heading - a.heading) * f);
    this.ghostState.steerAngle = a.steerAngle + (b.steerAngle - a.steerAngle) * f;
    this.ghostState.drifting = f < 0.5 ? a.drifting : b.drifting;
    this.ghostState.boosting = f < 0.5 ? a.boosting : b.boosting;
  }

  private handleRaceFinished(player: CarState): void {
    this.phase = 'finished';
    this.setDomState('gameover');
    this.audio.playFinishFanfare();

    // Confetti celebration burst over player car
    const paletteCols = [0xe6392e, 0xffb800, 0x2563eb, 0x22c55e, 0xf7f3eb];
    for (let i = 0; i < 48; i++) {
      this.spawnSpark(
        player.x + (Math.random() - 0.5) * 6,
        2.5 + Math.random() * 2.0,
        player.z + (Math.random() - 0.5) * 6,
        (Math.random() - 0.5) * 16,
        7 + Math.random() * 9,
        (Math.random() - 0.5) * 16,
        paletteCols[i % paletteCols.length],
        'confetti',
        1.8 + Math.random() * 0.8,
        0.95
      );
    }

    // Persist best times & ghost replay
    const existing = this.trackRecords[this.trackId];
    // Snapshot prior baselines BEFORE overwriting so poster cards show true PB deltas
    this.previousBestRaceTime = existing.bestRaceTime;
    this.previousBestLapTime = existing.bestLapTime;
    this.previousBestSectorSplits = existing.bestSectorSplits.slice();

    const updated: SavedTrackRecord = {
      bestRaceTime: existing.bestRaceTime,
      bestLapTime: existing.bestLapTime,
      bestSectorSplits: existing.bestSectorSplits.slice(),
      ghostFrames: existing.ghostFrames.slice(),
      ghostLiveryId: existing.ghostLiveryId,
    };

    if (player.finishTime !== null && (updated.bestRaceTime === null || player.finishTime < updated.bestRaceTime)) {
      updated.bestRaceTime = player.finishTime;
      this.newRaceRecord = true;
    }
    if (player.bestLapTime !== null && (updated.bestLapTime === null || player.bestLapTime < updated.bestLapTime)) {
      updated.bestLapTime = player.bestLapTime;
      this.newLapRecord = true;
      if (this.bestLapGhostRun.length > 8) {
        updated.ghostFrames = this.bestLapGhostRun.slice(0, 1200);
        updated.ghostLiveryId = this.selectedLiveryId;
      }
      if (this.bestRunSplits.length > 0) {
        updated.bestSectorSplits = this.bestRunSplits.slice();
      }
    }

    this.trackRecords[this.trackId] = updated;
    saveTrackRecord(this.trackId, updated);
    this.emitHud(true);
  }

  // --- Camera & Render ---

  private updateCamera(dt: number): void {
    const focusCar = this.cars.find((c) => c.isPlayer) ?? this.cars[0];
    if (!focusCar) return;

    this.camShake = Math.max(0, this.camShake - dt * 2.4);
    const sx = (Math.random() - 0.5) * this.camShake * 0.9;
    const sy = (Math.random() - 0.5) * this.camShake * 0.65;

    if (this.phase === 'title') {
      // Sweeping cinematic live chase/overhead camera around drifting AI demo pack
      this.demoCamAngle += dt * 0.14;
      const dist = 20.5 + Math.sin(this.demoCamAngle * 1.6) * 4.5;
      const height = 10.5 + Math.cos(this.demoCamAngle * 1.1) * 3.0;
      const targetPos = new THREE.Vector3(
        focusCar.x - Math.sin(focusCar.heading + Math.sin(this.demoCamAngle) * 0.55) * dist,
        height,
        focusCar.z - Math.cos(focusCar.heading + Math.sin(this.demoCamAngle) * 0.55) * dist
      );
      this.camPos.lerp(targetPos, 1 - Math.exp(-3.2 * dt));
      const lookT = new THREE.Vector3(focusCar.x, 1.0, focusCar.z);
      this.camLook.lerp(lookT, 1 - Math.exp(-5.0 * dt));
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      this.curFov += (56 - this.curFov) * (1 - Math.exp(-4 * dt));
    } else {
      const params = getCameraRigParams(this.cameraMode);
      this.camYaw = stepCameraYaw(this.camYaw, focusCar.heading, dt, focusCar.drifting);
      const fx = Math.sin(this.camYaw);
      const fz = Math.cos(this.camYaw);

      const speedRatio = Math.min(1, focusCar.speed / MAX_SPEED);
      const boostKick = focusCar.boostTimer > 0 ? 1.0 : 0.0;
      const desiredPos = new THREE.Vector3(
        focusCar.x - fx * (params.distance + boostKick * 1.15),
        params.height + boostKick * 0.25,
        focusCar.z - fz * (params.distance + boostKick * 1.15)
      );
      const desiredLook = new THREE.Vector3(
        focusCar.x + fx * params.lookAhead,
        params.targetY,
        focusCar.z + fz * params.lookAhead
      );

      const posAlpha = 1 - Math.exp(-params.posDamp * dt);
      this.camPos.lerp(desiredPos, posAlpha);
      this.camLook.lerp(desiredLook, posAlpha);
      this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
      this.camera.lookAt(this.camLook);

      const targetFov = BASE_FOV + (MAX_FOV - BASE_FOV) * (speedRatio * 0.55 + boostKick * 0.45);
      this.curFov += (targetFov - this.curFov) * (1 - Math.exp(-7.5 * dt));
    }

    if (Math.abs(this.camera.fov - this.curFov) > 0.08) {
      this.camera.fov = this.curFov;
      this.camera.updateProjectionMatrix();
    }

    // Keep shadow frustum tightly centered on active car
    this.sunLight.target.position.set(focusCar.x, 0, focusCar.z);
    this.sunLight.position.set(focusCar.x + 56, 88, focusCar.z + 44);
    this.sunLight.target.updateMatrixWorld();

    if (this.skyMesh) {
      this.skyMesh.position.set(focusCar.x, 0, focusCar.z);
    }
  }

  private renderScene(): void {
    // Sync all car rigs
    for (const car of this.cars) {
      const rig = this.carRigs.get(car.id);
      if (rig) syncCarMesh(rig, car, this.elapsedTime);
    }

    // Sync Time Trial ghost rig
    if (this.ghostRig) {
      this.ghostRig.root.visible = this.ghostState.active;
      if (this.ghostState.active) {
        this.ghostRig.root.position.set(this.ghostState.x, 0.02, this.ghostState.z);
        this.ghostRig.root.rotation.y = this.ghostState.heading;
        for (const p of this.ghostRig.frontWheelPivots) p.rotation.y = this.ghostState.steerAngle;
        this.ghostRig.flameLeft.visible = this.ghostState.boosting;
        this.ghostRig.flameRight.visible = this.ghostState.boosting;
      }
    }

    if (this.renderer) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  // --- Loop & Pacing ---

  private frame = (nowMs: number): void => {
    if (this.disposed) return;

    const rawDt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastTimeMs) / 1000));
    this.lastTimeMs = nowMs;
    this.accumulator += rawDt;

    while (this.accumulator >= FIXED_DT) {
      this.fixedUpdate(FIXED_DT);
      this.accumulator -= FIXED_DT;
    }

    this.updateCamera(rawDt);
    this.renderScene();

    if (nowMs - this.lastHudEmitMs >= 72) {
      this.emitHud(false);
    }

    this.scheduleNextFrame();
  };

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl && this.renderer) {
      this.afterDraw(() => {
        if (!this.disposed) this.frame(performance.now());
      });
    } else {
      this.rafId = requestAnimationFrame(this.frame);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer?.getContext() as WebGL2RenderingContext | undefined;
    if (gl && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const done =
          !sync ||
          gl.clientWaitSync(sync, 0, 0) !== gl.TIMEOUT_EXPIRED;
        if (done) {
          if (sync) gl.deleteSync(sync);
          this.softTimerId = window.setTimeout(cb, 70);
        } else {
          this.syncTimerId = window.setTimeout(poll, 5);
        }
      };
      this.syncTimerId = window.setTimeout(poll, 5);
    } else {
      this.softTimerId = window.setTimeout(cb, 70);
    }
  }

  // --- HUD Snapshot ---

  private computeStandings(): StandingRow[] {
    const sorted = this.cars.slice().sort((a, b) => {
      if (a.finished && b.finished) return (a.finishTime ?? 9999) - (b.finishTime ?? 9999);
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });
    const leaderProg = sorted[0]?.totalProgress ?? 0;
    const leaderTime = sorted[0]?.finishTime ?? this.raceTime;
    return sorted.map((c, idx) => ({
      id: c.id,
      name: c.name,
      isPlayer: c.isPlayer,
      livery: c.livery,
      position: idx + 1,
      finishTime: c.finishTime,
      bestLapTime: c.bestLapTime,
      finished: c.finished,
      gapSeconds:
        idx === 0
          ? 0
          : c.finished && c.finishTime !== null
            ? Math.max(0, c.finishTime - leaderTime)
            : Math.max(0, (leaderProg - c.totalProgress) * 18.0),
    }));
  }

  private emitHud(force: boolean): void {
    const now = performance.now();
    if (!force && now - this.lastHudEmitMs < 65) return;
    this.lastHudEmitMs = now;

    const player = this.cars.find((c) => c.isPlayer) ?? this.cars[0];
    const standings = this.computeStandings();
    const pos = standings.find((r) => r.isPlayer)?.position ?? 1;
    const sample = player ? this.track.samples[player.sampleIndex] : null;
    const wrongWay = Boolean(
      player &&
      sample &&
      player.speed > 7 &&
      Math.sin(player.heading) * sample.tx + Math.cos(player.heading) * sample.tz < -0.35
    );

    const minimapCars: MinimapCar[] = this.cars.map((c) => ({
      id: c.id,
      x: c.x,
      z: c.z,
      heading: c.heading,
      color: c.livery.body,
      isPlayer: c.isPlayer,
      isGhost: false,
    }));
    if (this.ghostState.active) {
      minimapCars.push({
        id: 'ghost',
        x: this.ghostState.x,
        z: this.ghostState.z,
        heading: this.ghostState.heading,
        color: '#38BDF8',
        isPlayer: false,
        isGhost: true,
      });
    }

    const rec = this.trackRecords[this.trackId];
    const snap: HudSnapshot = {
      phase: this.phase,
      mode: this.mode,
      cameraMode: this.cameraMode,
      trackId: this.trackId,
      trackName: this.track.name,
      selectedLiveryId: this.selectedLiveryId,
      muted: this.audio.isMuted(),
      countdownValue: this.countdownValue,
      position: pos,
      totalCars: this.cars.length,
      lap: player ? Math.min(this.track.laps, player.lap) : 1,
      totalLaps: this.track.laps,
      raceTime: this.raceTime,
      currentLapTime: player ? Math.max(0, this.raceTime - player.lapStartTime) : 0,
      bestLapTime: player?.bestLapTime ?? null,
      personalBestLap: rec?.bestLapTime ?? null,
      lastLapTime: player?.lastLapTime ?? null,
      speedKmh: player ? Math.round(player.speed * 3.6) : 0,
      gear: player?.gear ?? 1,
      driftChargeRatio: player ? Math.min(1, player.driftCharge / 2.35) : 0,
      driftTier: (player?.driftTier ?? 0) as BoostTier,
      storedBoostTier: (player?.storedBoostTier ?? 0) as BoostTier,
      boosting: player ? player.boostTimer > 0 : false,
      boostActiveTier: (player?.boostActiveTier ?? 0) as BoostTier,
      wrongWay,
      surface: player?.surface ?? 'asphalt',
      sectorDelta: player?.lastSectorDelta ?? null,
      sectorDeltaTimer: player?.lastSectorFlashTimer ?? 0,
      lapFlashTimer: 0,
      hasGhost: Boolean(rec && rec.ghostFrames.length > 2),
      hintAlpha: this.hintAlpha,
      newLapRecord: this.newLapRecord,
      newRaceRecord: this.newRaceRecord,
      bestSectorSplits: rec?.bestSectorSplits ?? [],
      playerLapSectorSplits: player?.sectorTimes ?? [],
      topSpeedKmh: this.playerTopSpeedKmh,
      driftBoostCount: this.driftBoostCount,
      previousBestRaceTime: this.previousBestRaceTime,
      previousBestLapTime: this.previousBestLapTime,
      previousBestSectorSplits: this.previousBestSectorSplits,
      standings,
      minimapCars,
      trackRecords: { ...this.trackRecords },
      popup: this.popup,
      webglError: this.webglError,
      webglFailed: this.webglFailed,
      contextLost: this.contextLost,
      engineReady: this.engineReady,
      graphicsQuality: this.graphicsQuality,
      isFullscreen: this.isFullscreen,
      fullscreenSupported: this.fullscreenSupported,
    };

    this.onHudUpdate(snap);
  }

  public dispose(): void {
    this.disposed = true;
    this.stopFrameTimers();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('pagehide', this.flushPersistentData);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    document.removeEventListener('fullscreenchange', this.onFullscreenChange);
    document.removeEventListener('webkitfullscreenchange', this.onFullscreenChange);
    window.visualViewport?.removeEventListener('resize', this.handleResize);
    this.resizeObserver?.disconnect();
    this.audio.dispose();

    this.clearCarMeshes();
    if (this.builtTrack) {
      this.scene.remove(this.builtTrack.group);
      this.builtTrack.dispose();
    }
    if (this.textures) this.textures.dispose();
    this.disposeCloudGroup();
    if (this.skyMesh) {
      this.skyMesh.geometry.dispose();
      (this.skyMesh.material as THREE.Material).dispose();
    }
    if (this.skidMesh) {
      this.skidMesh.geometry.dispose();
      (this.skidMesh.material as THREE.Material).dispose();
    }
    if (this.smokeMesh) {
      this.smokeMesh.geometry.dispose();
      (this.smokeMesh.material as THREE.Material).dispose();
    }
    if (this.sparkMesh) {
      this.sparkMesh.geometry.dispose();
      (this.sparkMesh.material as THREE.Material).dispose();
    }
    this.envRT?.dispose();
    this.pmrem?.dispose();
    if (this.renderer) {
      const c = this.renderer.domElement;
      c.removeEventListener('webglcontextlost', this.handleContextLost);
      c.removeEventListener('webglcontextrestored', this.handleContextRestored);
      this.renderer.dispose();
    }
  }
}
