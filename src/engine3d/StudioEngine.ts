/**
 * CircuitLoft — Direct Three.js 3D Engine Orchestrator (StudioEngine)
 *
 * Cycles-grade visual fidelity + Smart CAD WebGL2 performance with ZERO React re-renders inside RAF:
 * - Full Native HiDPI sharpness (up to 1.75x in auto/balanced, 2.0x in ultra) + smooth iGPU Dynamic Resolution Scaling (DRS) during active orbit/zoom
 * - Smart CAD Render-On-Demand (~0 idle WebGL renders/sec when settled -> zero iGPU thermal throttling!)
 * - On-demand 2048x2048 PCFSoftShadowMap baking (shadowMap.autoUpdate = false -> 0 shadow FBO passes during orbit/hover/idle!)
 * - Full hardware texture anisotropy (up to 16x) across all GLB assets, ESD mat & mipmapped instrument LCDs
 * - Coalesced 1/frame hover raycasting (skipped while orbiting) with Box3 broadphase & cached DOMRect
 * - Live ~2 Hz performance telemetry callback (onPerfStats: FPS, ms, draws, tris, GPU, DPR, qualityMode, rendersPerSec, isIdle)
 * - Clean mount(container) / dispose() lifecycle safe under React 18 StrictMode!
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  findNearestHoleLocal,
  getBreadboardConfig,
  getHoleById,
  getHoleWorldPosition,
  getModuleDimensions,
  makeHoleKey,
  resolveRigidPinHoles,
} from '../core/breadboardGeometry';
import { getBlackBoxDefinition, isBlackBoxCatalogId, isReal3dPcbBoardBlackBox } from '../core/blackbox';
import { getCatalogDevice } from '../core/catalog';
import type { LiveSimulationResult, RfWaveChannel, SignalSourceProvider } from '../core/contracts';
import { traceConnectedNet } from '../core/netlist';
import { resolveUnifiedRightClickAction } from '../core/wirePhysics';
import { isSceneObjectCatalogId } from '../core/phase14Catalog';
import {
  createSimulationSignalProvider,
  isWorkbenchCircuitDynamic,
} from '../core/simulation';
import {
  makeComponentPinEndpoint,
  parseComponentPinEndpoint,
  type BenchModuleKind,
  type CameraPreset,
  type HoverInfo,
  type PinConnection,
  type PlacedComponent,
  type PlacedSceneObject,
  type SceneObjectCatalogId,
  type Vec3Tuple,
  type ViewMouseControlMode,
  type WireEndpoint,
} from '../core/types';
import {
  checkBoardComponentWorldCollision,
  checkWireEndpointCollision,
  computeSceneObjectWorldBox,
  type WorkbenchCollisionResult,
} from '../core/workbenchCollision';
import { useStudioStore, type StudioStoreState } from '../store/useStudioStore';
import { AssetLoader, setSubtreeCrispReflections } from './AssetLoader';
import { AudioFoley } from './AudioFoley';
import {
  BenchInstrumentsController,
  isPhase2BenchInstrument,
} from './BenchInstrumentsController';
import { BreadboardManager, type ExtraHoleHighlight } from './BreadboardManager';
import { BurnoutEffects, FlirMaterialManager } from './BurnoutEffects';
import { CollisionVisualizer3D } from './CollisionVisualizer3D';
import { ComponentRig, type ComponentPinPick } from './ComponentRig';
import { classifyKnobSide, formatKnobSideHint } from './knobInteraction';
import {
  RigolController,
  type InteractiveHitInfo,
  type RigolHoverOverlay,
} from './RigolController';
import { RfWaveVisualizer3D } from './RfWaveVisualizer3D';
import { SceneObjectController } from './SceneObjectController';
import { WireRouter3D } from './WireRouter3D';
import type { Aabb3, SceneClearanceReport } from './wireCollisionSolver';
import {
  BENCH_MAT_CENTER_Z,
  BENCH_MAT_DEPTH,
  BENCH_MAT_WIDTH,
  WorkbenchEnvironment,
} from './WorkbenchEnvironment';
import {
  RIGHT_CLICK_MAX_DRAG_PX,
  clampOrbitTargetWithCamera,
  classifyWheelPanGesture,
  configureWorkbenchOrbitControls,
  isEditableKeyboardTarget,
  panCameraAndTargetOnBenchPlane,
} from './cameraNavigation';

export type QualityMode = 'auto' | 'performance' | 'balanced' | 'ultra';

export interface EnginePerfStats {
  fps: number;
  frameTimeMs: number;
  drawCalls: number;
  triangles: number;
  gpuRenderer: string;
  pixelRatio: number;
  qualityMode: QualityMode;
  effectiveTier: 'performance' | 'balanced' | 'ultra';
  /** Smart CAD render-on-demand: actual WebGL draws/sec (~0 when scene is settled!) */
  rendersPerSec?: number;
  /** True when Smart CAD idle sleep skipped redundant WebGL renders during the telemetry window */
  isIdle?: boolean;
  /** True when sustained active FPS stayed below 12 FPS for >3 seconds on non-Ultra / non-Eco mode */
  lowFpsSuggestEco?: boolean;
}

export interface StudioEngineCallbacks {
  /** Fired whenever user hovers/leaves an interactive 3D RIGOL knob, button, BNC, or CAL lug */
  onRigolHover?: (overlay: RigolHoverOverlay | null) => void;
  /** Throttled (~2 Hz) live FPS, frame time, draw calls & GPU telemetry callback */
  onPerfStats?: (stats: EnginePerfStats) => void;
}

interface CameraAnimation {
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  startTarget: THREE.Vector3;
  endTarget: THREE.Vector3;
  startOrthoHalfH: number;
  endOrthoHalfH: number;
  elapsed: number;
  duration: number;
  lockAfter: boolean;
}

const DEFAULT_HOME_POS = new THREE.Vector3(0.0, 0.34, 0.38);
const DEFAULT_HOME_TARGET = new THREE.Vector3(0.0, 0.012, -0.02);

/** Deterministic local 3D bounding extents (meters) matching asset-manifest.json for instant synchronous fit-bench! */
const INSTRUMENT_LOCAL_BOUNDS: Record<
  string,
  { minX: number; maxX: number; maxY: number; minZ: number; maxZ: number }
> = {
  'inst-rigol-ds1054z': { minX: -0.157, maxX: 0.157, maxY: 0.197, minZ: -0.122, maxZ: 0.018 },
  'inst-matrix-psu': { minX: -0.13, maxX: 0.13, maxY: 0.165, minZ: -0.255, maxZ: 0.017 },
  'inst-aps-500x': { minX: -0.12, maxX: 0.12, maxY: 0.18, minZ: -0.232, maxZ: 0.017 },
  'inst-rolls-mu118': { minX: -0.031, maxX: 0.031, maxY: 0.13, minZ: -0.031, maxZ: 0.009 },
  'inst-rigol-dg1022z': { minX: -0.132, maxX: 0.132, maxY: 0.141, minZ: -0.168, maxZ: 0.016 },
  'inst-rigol-dsa815': { minX: -0.156, maxX: 0.156, maxY: 0.239, minZ: -0.135, maxZ: 0.018 },
  'inst-rf-field-meter': { minX: -0.04, maxX: 0.04, maxY: 0.186, minZ: -0.034, maxZ: 0.004 },
};

const IGPU_PATTERN =
  /intel.*(uhd|hd graphics|iris|gma|xe)|swiftshader|llvmpipe|microsoft basic|software|mali|adreno|angle.*d3d11.*intel/i;

function detectGpuRenderer(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const r = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
      if (typeof r === 'string' && r.trim()) return r.trim();
    }
    const fallback = gl.getParameter(gl.RENDERER);
    return typeof fallback === 'string' ? fallback : 'WebGL2 GPU';
  } catch {
    return 'WebGL2 GPU';
  }
}

export class StudioEngine {
  private container: HTMLElement | null = null;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene | null = null;
  private camera: THREE.PerspectiveCamera | THREE.OrthographicCamera | null = null;
  private perspectiveCamera: THREE.PerspectiveCamera | null = null;
  private orthoCamera: THREE.OrthographicCamera | null = null;
  private orthoHalfHeight = 0.22;
  private controls: OrbitControls | null = null;

  // Phase 45: CST Studio Suite 2026 3D View Controls state & overlays
  private viewShowAxes = true;
  private viewShowBoundingBox = false;
  private viewWireframe = false;
  private viewShowGrid = true;
  private viewOrthographic = false;
  private viewMouseControl: ViewMouseControlMode = 'orbit';
  private axesScene: THREE.Scene | null = null;
  private axesCamera: THREE.OrthographicCamera | null = null;
  private axesRoot: THREE.Group | null = null;
  private bboxHelper: THREE.Box3Helper | null = null;
  private readonly bboxTarget = new THREE.Box3();
  private lastRenderDrawCalls = 0;
  private lastRenderTriangles = 0;

  private audio: AudioFoley | null = null;
  private workbench: WorkbenchEnvironment | null = null;
  private breadboards: BreadboardManager | null = null;
  private components: ComponentRig | null = null;
  private wires: WireRouter3D | null = null;
  private rigol: RigolController | null = null;
  private benchInstruments: BenchInstrumentsController | null = null;
  private sceneObjects: SceneObjectController | null = null;
  private collisionViz: CollisionVisualizer3D | null = null;
  private burnoutFx: BurnoutEffects | null = null;
  private flirManager: FlirMaterialManager | null = null;
  private rfWaveViz: RfWaveVisualizer3D | null = null;
  private lastCollisionWarningSig = '';

  // Phase 2 live MNA physics loop state (~16 Hz fixed cadence, zero RAF stutter)
  private simAccum = 0;
  private simDirty = true;
  private isSteppingSim = false;
  private prevComponentTemps = new Map<string, number>();
  private lastSimHadThermalDelta = false;
  private prevPowerShortActive = false;
  private flirReapplyPending = false;
  private rigolImmediateRefreshPending = false;
  private lastBenchScrubMs = 0;

  private callbacks: StudioEngineCallbacks = {};
  private resizeObserver: ResizeObserver | null = null;
  private unsubscribeStore: (() => void) | null = null;
  private rafId: number | null = null;
  private clock = new THREE.Clock();

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly boardPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.0095);
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly scratchVec = new THREE.Vector3();

  private cameraAnim: CameraAnimation | null = null;
  private cameraLocked = false;
  private rigolViewMode: 'panel' | 'screen' = 'panel';
  private lastCameraSeq = 0;
  private lastExternalPinchMs = -1000;

  // Quality, Sharpness & Crisp Reflections, Smart Render-On-Demand & On-demand shadows
  private qualityMode: QualityMode = 'auto';
  private effectiveTier: 'performance' | 'balanced' | 'ultra' = 'balanced';
  private crispEdges = true;
  private gpuRenderer = 'WebGL2 GPU';
  private isLowPowerGpu = false;
  private hwMaxAniso = 16;
  private activeMaxAniso = 16;
  private autoStepLevel: 0 | 1 | 2 | 3 = 0;
  private slowPerfWindowStreak = 0;
  private lowFpsEcoDurationMs = 0;
  private pendingQualityProfileApply = false;
  private pendingBenchInstrumentSync = false;
  private stationaryPixelRatio = 1;
  private activePixelRatio = 1;
  private drsActive = false;
  private drsRestoreTimer: number | null = null;
  private shadowsActive = true;
  private shadowDirty = true;
  private needsRender = true;
  private wasPlungeAnimActive = false;
  private lastPlungeShadowMs = 0;

  // Live FPS & Smart CAD render telemetry rolling window (~2 Hz emit)
  private perfRafCount = 0;
  private perfRenderCount = 0;
  private perfRenderTimedCount = 0;
  private perfRenderCpuSumMs = 0;
  private perfRenderMaxMs = 0;
  private perfSmoothedRenderMs = 2.0;
  private postSwapWarmupRenders = 0;
  private perfWindowStart = 0;
  private lastPerfStats: EnginePerfStats = {
    fps: 60,
    frameTimeMs: 2.0,
    drawCalls: 0,
    triangles: 0,
    gpuRenderer: 'WebGL2 GPU',
    pixelRatio: 1,
    qualityMode: 'auto',
    effectiveTier: 'balanced',
    rendersPerSec: 0,
    isIdle: false,
  };

  // Coalesced pointer & orbit tracking (1 hover raycast/frame max, 0 while orbiting!)
  private canvasRect: DOMRect | null = null;
  private isOrbitDragging = false;
  private pendingHoverClient: { x: number; y: number } | null = null;
  private pendingSceneObjectDragClient: { x: number; y: number } | null = null;
  private lastSceneDragShadowMs = 0;
  private lastSceneDragSimMs = 0;
  private lastSceneDragWireMs = 0;
  private pendingDragWireRebuild = false;
  private pointerDownPos: { x: number; y: number; button: number } | null = null;
  private lastPointerClient: { x: number; y: number } = { x: 0, y: 0 };
  private lastHoverSig = '';
  private lastRigolHoverId: string | null = null;
  private lastRotationDeg: number = 0;

  // Phase 54: Zero-allocation cursor-following optical flashlight tracking
  private readonly cursorLightPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.012);
  private readonly cursorLightHitPt = new THREE.Vector3();
  private lastCursorLightSyncMs = 0;
  private pendingCursorLightPose: { id: string; x: number; z: number } | null = null;
  private cursorLightFlushTimer: number | null = null;

  // Phase 23 CAD-Grade Camera Navigation state (Hold-Button+Wheel, Space+Drag, Arrow Keys)
  private isPointerOverCanvas = false;
  private heldMouseButtonsMask = 0;
  private wheelPannedDuringPointer = false;
  private spacePanActive = false;
  private spacePannedDuringPointer = false;
  private readonly heldArrowKeys = new Set<string>();
  private arrowShiftHeld = false;

  // Snapshot refs for efficient store diffing
  private prevState: StudioStoreState | null = null;
  private mounted = false;
  private geoReadyWireTimer: number | null = null;

  constructor(callbacks: StudioEngineCallbacks = {}) {
    this.callbacks = callbacks;
  }

  /** Update optional overlay/telemetry callbacks after construction */
  setCallbacks(callbacks: StudioEngineCallbacks): void {
    this.callbacks = callbacks;
  }

  /** Plug in a custom Phase 2 SignalSourceProvider (e.g. live MNA / ngspice-wasm waveforms) */
  setSignalSourceProvider(provider: SignalSourceProvider): void {
    this.rigol?.setSignalSourceProvider(provider);
    this.requestRender();
  }

  /** Access the live 1280x768 RIGOL oscilloscope screen canvas */
  getRigolScreenCanvas(): HTMLCanvasElement | null {
    return this.rigol?.getScreenCanvas() ?? null;
  }

  /** Run a live pure-math Zero-Intersection clearance audit across all scene wires, probes & bench leads */
  auditSceneWireClearances(): SceneClearanceReport | null {
    return this.wires?.auditSceneWireClearances() ?? null;
  }

  /** Access active Three.js OrbitControls instance for diagnostics/testing */
  getControls(): OrbitControls | null {
    return this.controls;
  }

  /**
   * Smoothly pan BOTH camera and OrbitControls target strictly parallel to the ESD workbench plane (XZ),
   * projecting the camera's local Right (+X_cam) and Forward (-Z_cam) axes onto XZ and softly clamping
   * within extended workbench bounds (X ∈ [-0.85, 0.85], Z ∈ [-0.65, 0.65]).
   */
  panCameraOnBenchPlane(rightDeltaM: number, forwardDeltaM: number): boolean {
    if (!this.camera || !this.controls || !this.controls.enabled || this.cameraLocked) {
      return false;
    }
    this.cameraAnim = null;
    const res = panCameraAndTargetOnBenchPlane(
      this.camera,
      this.controls.target,
      rightDeltaM,
      forwardDeltaM
    );
    if (res.moved) {
      this.requestRender();
    }
    return res.moved;
  }

  getQualityMode(): QualityMode {
    return this.qualityMode;
  }

  getCrispEdges(): boolean {
    return this.crispEdges;
  }

  /** Toggle Phase 26 Crisp Edges & Reflections (full crisp DPR up to 2.0x, glossy clearcoat, rim specular & tight shadows) */
  setCrispEdges(enabled: boolean): void {
    const next = Boolean(enabled);
    if (this.crispEdges === next) return;
    this.crispEdges = next;
    this.autoStepLevel = 0;
    this.slowPerfWindowStreak = 0;
    this.workbench?.setCrispReflections(next);
    this.applyQualityProfile();
    const envInt = this.workbench?.getEnvIntensity();
    if (envInt !== undefined) {
      this.breadboards?.setEnvIntensity(envInt);
      this.components?.setEnvIntensity(envInt);
      this.sceneObjects?.setEnvIntensity(envInt);
      this.rigol?.setEnvIntensity(envInt);
      this.benchInstruments?.setEnvIntensity(envInt);
    }
    if (this.scene) {
      setSubtreeCrispReflections(this.scene, next, envInt);
    }
    this.invalidateShadows();
    this.lastPerfStats = {
      ...this.lastPerfStats,
      pixelRatio: this.activePixelRatio,
    };
    this.callbacks.onPerfStats?.(this.getPerfStats());
    this.requestRender();
  }

  getPerfStats(): EnginePerfStats {
    return { ...this.lastPerfStats };
  }

  /** Switch live rendering quality mode ('auto' | 'performance' | 'balanced' | 'ultra') */
  setQualityMode(mode: QualityMode): void {
    this.qualityMode = mode;
    this.autoStepLevel = 0;
    this.slowPerfWindowStreak = 0;
    this.lowFpsEcoDurationMs = 0;
    this.applyQualityProfile();
    this.lastPerfStats = {
      ...this.lastPerfStats,
      qualityMode: this.qualityMode,
      effectiveTier: this.effectiveTier,
      pixelRatio: this.activePixelRatio,
      lowFpsSuggestEco: false,
    };
    this.callbacks.onPerfStats?.(this.getPerfStats());
  }

  /** Schedule a WebGL frame render on the next RAF tick (Smart CAD Render-On-Demand) */
  requestRender(): void {
    this.needsRender = true;
  }

  /**
   * Force a full viewport resize check, shadow refresh, and immediate WebGL render.
   * Called after closing fullscreen/heavy modals (Pick Devices, Full Datasheet, Labs)
   * so the main 3D canvas never stays solid dark until camera input.
   */
  forceResizeAndRender(): void {
    if (!this.mounted || !this.renderer || !this.scene || !this.camera) return;
    this.handleResize();
    this.invalidateShadows();
    this.needsRender = true;
    try {
      this.renderer.render(this.scene, this.camera);
    } catch {
      // Ignore transient WebGL context state while restoring
    }
  }

  /** Mark shadow map dirty so it bakes once on the next frame (0 cost during idle/orbit/hover!) */
  private invalidateShadows(): void {
    if (this.shadowsActive) {
      this.shadowDirty = true;
    }
    this.needsRender = true;
  }

  private applyRendererPixelRatio(dpr: number): void {
    if (!this.renderer) return;
    const clamped = Number(Math.max(1.0, dpr).toFixed(2));
    if (Math.abs(clamped - this.activePixelRatio) < 0.005) return;
    this.activePixelRatio = clamped;
    this.renderer.setPixelRatio(clamped);
    if (this.container) {
      const w = Math.max(this.container.clientWidth, 1);
      const h = Math.max(this.container.clientHeight, 1);
      this.renderer.setSize(w, h);
    }
    this.needsRender = true;
  }

  /**
   * Smooth Dynamic Resolution Scaling (DRS) during active orbit/zoom/arrow-pan:
   * Enabled in 'auto', 'balanced', and 'performance' modes on iGPUs or heavy frames (> 11 ms),
   * scaling DPR by 0.78x (floor 1.0) while moving and snapping back to full stationary DPR 100 ms after settle!
   */
  private enterDrsMode(): void {
    if (this.drsRestoreTimer !== null) {
      window.clearTimeout(this.drsRestoreTimer);
      this.drsRestoreTimer = null;
    }
    if (this.qualityMode === 'ultra' || this.stationaryPixelRatio <= 1.05) {
      return;
    }
    if (!this.isLowPowerGpu && this.perfSmoothedRenderMs <= 11) {
      return;
    }
    const drsDpr = Math.max(1.0, Number((this.stationaryPixelRatio * 0.78).toFixed(2)));
    if (drsDpr >= this.stationaryPixelRatio - 0.01) {
      return;
    }
    this.drsActive = true;
    this.applyRendererPixelRatio(drsDpr);
  }

  /** Snap back to 100% crisp stationary HiDPI DPR ~100ms after orbit/zoom/pan finishes */
  private scheduleDrsRestore(delayMs = 100): void {
    if (!this.drsActive) return;
    if (this.drsRestoreTimer !== null) {
      window.clearTimeout(this.drsRestoreTimer);
    }
    this.drsRestoreTimer = window.setTimeout(() => {
      this.drsRestoreTimer = null;
      if (!this.mounted || this.isOrbitDragging) return;
      this.drsActive = false;
      this.applyRendererPixelRatio(this.stationaryPixelRatio);
      this.lastPerfStats = {
        ...this.lastPerfStats,
        pixelRatio: this.activePixelRatio,
      };
      this.callbacks.onPerfStats?.(this.getPerfStats());
    }, delayMs);
  }

  private getTargetMaxAnisotropy(): number {
    if (this.qualityMode === 'ultra') {
      return this.hwMaxAniso;
    }
    if (this.qualityMode === 'performance' || (this.qualityMode === 'auto' && this.isLowPowerGpu)) {
      return Math.min(4, this.hwMaxAniso);
    }
    // Discrete GPUs (4 GB+): sharp 8x-16x hardware anisotropy across ESD mat, IC labels & PBR textures!
    return Math.min(16, this.hwMaxAniso);
  }

  private isEffectiveCrispReflectionsEnabled(): boolean {
    if (!this.crispEdges) return false;
    if (this.qualityMode === 'auto' && this.autoStepLevel >= 1) return false;
    return true;
  }

  private applyQualityProfile(): void {
    if (!this.renderer || !this.workbench) return;

    this.pendingQualityProfileApply = false;
    if (this.drsRestoreTimer !== null) {
      window.clearTimeout(this.drsRestoreTimer);
      this.drsRestoreTimer = null;
    }
    this.drsActive = false;

    const nativeDpr = Math.max(1, window.devicePixelRatio || 1);
    let targetDpr = 1;
    let shadows = true;
    let mapSize = 2048;
    let shadowType: THREE.ShadowMapType = THREE.PCFSoftShadowMap;
    let tier: 'performance' | 'balanced' | 'ultra' = 'balanced';

    if (this.qualityMode === 'performance') {
      tier = 'performance';
      targetDpr = 1.0;
      shadows = false;
      mapSize = 1024;
      shadowType = THREE.PCFShadowMap;
    } else if (this.qualityMode === 'ultra') {
      tier = 'ultra';
      targetDpr = Math.min(nativeDpr, 2.0);
      shadows = true;
      mapSize = 2048;
      shadowType = THREE.PCFSoftShadowMap;
    } else if (this.qualityMode === 'auto' && this.isLowPowerGpu) {
      // Smart iGPU profile: crisp 1.35x HiDPI (2.2x fewer pixels than 2.0x) + fast 4-tap 1024 PCF shadows!
      tier = 'balanced';
      targetDpr = Math.min(nativeDpr, 1.35);
      shadows = true;
      mapSize = 1024;
      shadowType = THREE.PCFShadowMap;
    } else {
      // Discrete GPU 'auto' or explicit 'balanced' profile (1.6-1.75x crisp HiDPI + 2048 PCFSoft shadows)
      tier = 'balanced';
      targetDpr = Math.min(nativeDpr, this.crispEdges ? 1.75 : 1.6);
      shadows = true;
      mapSize = 2048;
      shadowType = THREE.PCFSoftShadowMap;
    }

    // Auto-Adaptive FPS Watchdog runtime step-downs ('auto' mode ONLY, zero mesh geometry loss!)
    if (this.qualityMode === 'auto' && this.autoStepLevel > 0) {
      if (this.autoStepLevel >= 2) {
        mapSize = Math.min(mapSize, 1024);
        shadowType = THREE.PCFShadowMap;
        targetDpr = Math.min(targetDpr, 1.15);
      }
      if (this.autoStepLevel >= 3) {
        targetDpr = 1.0;
        shadows = false;
        tier = 'performance';
      }
    }

    const prevShadows = this.shadowsActive;
    const prevShadowType = this.renderer.shadowMap.type;
    const effectiveCrisp = this.isEffectiveCrispReflectionsEnabled();

    this.effectiveTier = tier;
    this.stationaryPixelRatio = Number(targetDpr.toFixed(2));
    this.activePixelRatio = this.stationaryPixelRatio;
    this.shadowsActive = shadows;
    this.activeMaxAniso = this.getTargetMaxAnisotropy();
    this.workbench.setMaxAnisotropy(this.activeMaxAniso);

    if (this.workbench.getCrispReflections() !== effectiveCrisp) {
      this.workbench.setCrispReflections(effectiveCrisp);
    }
    if (this.scene) {
      setSubtreeCrispReflections(this.scene, effectiveCrisp, this.workbench.getEnvIntensity());
    }

    this.renderer.setPixelRatio(this.activePixelRatio);
    if (this.container) {
      const w = Math.max(this.container.clientWidth, 1);
      const h = Math.max(this.container.clientHeight, 1);
      this.renderer.setSize(w, h);
    }

    this.renderer.shadowMap.enabled = shadows;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.type = shadowType;
    this.workbench.setShadowConfig(shadows, mapSize);

    // Recompile scene materials cleanly only when shadow enabled/type actually toggled
    if (this.scene && (prevShadows !== shadows || prevShadowType !== shadowType)) {
      this.scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) m.needsUpdate = true;
        }
      });
    }

    this.invalidateShadows();
  }

  /** Mount Direct Three.js WebGL2 renderer into a DOM container element */
  mount(container: HTMLElement): void {
    if (this.mounted) {
      this.dispose();
    }
    this.container = container;
    this.mounted = true;

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);
    const initialState = useStudioStore.getState();

    // 1. Direct WebGL2 Renderer with AgX Tone Mapping & On-Demand Shadow Map Baking
    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    const gl = renderer.getContext();
    this.gpuRenderer = detectGpuRenderer(gl);
    this.isLowPowerGpu = IGPU_PATTERN.test(this.gpuRenderer);
    if (typeof window !== 'undefined') {
      (window as unknown as { __voltcraftWebglRenderer?: string }).__voltcraftWebglRenderer =
        this.gpuRenderer;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.AgXToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.outline = 'none';
    renderer.domElement.tabIndex = 0;
    container.appendChild(renderer.domElement);
    this.renderer = renderer;

    // 2. Scene & Dual Perspective / Orthographic Cameras (34° FOV engineering studio lens, 4mm near clip)
    const scene = new THREE.Scene();
    this.scene = scene;

    const aspect = width / height;
    const perspCamera = new THREE.PerspectiveCamera(34, aspect, 0.004, 15);
    perspCamera.position.copy(DEFAULT_HOME_POS);
    this.perspectiveCamera = perspCamera;

    const initDist = DEFAULT_HOME_POS.distanceTo(DEFAULT_HOME_TARGET);
    this.orthoHalfHeight = initDist * Math.tan(THREE.MathUtils.degToRad(34 * 0.5));
    const orthoCamera = new THREE.OrthographicCamera(
      -this.orthoHalfHeight * aspect,
      this.orthoHalfHeight * aspect,
      this.orthoHalfHeight,
      -this.orthoHalfHeight,
      -1.5,
      15
    );
    orthoCamera.position.copy(DEFAULT_HOME_POS);
    orthoCamera.zoom = 1;
    orthoCamera.updateProjectionMatrix();
    this.orthoCamera = orthoCamera;

    this.camera = perspCamera;

    // 3. Phase 23 CAD-Grade Planar OrbitControls (strict XZ bench panning, Middle+Right pan, zoomToCursor, generous reach!)
    const controls = new OrbitControls(perspCamera, renderer.domElement);
    configureWorkbenchOrbitControls(controls);
    controls.minZoom = 0.25;
    controls.maxZoom = 16;
    controls.target.copy(DEFAULT_HOME_TARGET);
    controls.update();
    controls.addEventListener('start', () => {
      this.isOrbitDragging = true;
      this.pendingHoverClient = null;
      const st = useStudioStore.getState();
      if (st.contextMenu) {
        st.closeContextMenu();
      }
      this.enterDrsMode();
      this.requestRender();
      if (!this.cameraLocked) {
        this.cameraAnim = null;
      }
    });
    controls.addEventListener('change', () => {
      if (!this.cameraAnim && this.camera && controls.enabled) {
        clampOrbitTargetWithCamera(this.camera, controls.target);
      }
      this.requestRender();
    });
    controls.addEventListener('end', () => {
      this.isOrbitDragging = false;
      this.scheduleDrsRestore(100);
      this.flushDeferredPostOrbitWork();
      this.requestRender();
    });
    this.controls = controls;

    // 4. Subsystems (iGPU-aware texture anisotropy + debounced onGeoReady GLB wire/probe/shadow sync!)
    this.hwMaxAniso = Math.max(1, renderer.capabilities.getMaxAnisotropy());
    this.activeMaxAniso = this.getTargetMaxAnisotropy();
    const maxAniso = this.activeMaxAniso;
    const onGeoReady = () => {
      this.invalidateShadows();
      this.requestRender();
      const stNow = useStudioStore.getState();
      if (stNow.flirView) {
        this.flirReapplyPending = true;
      }
      if (this.viewWireframe) {
        this.applyWireframeMode(true);
      }
      if (this.viewShowBoundingBox) {
        this.refreshBoundingBoxHelper();
      }
      if (!this.isEffectiveCrispReflectionsEnabled() && this.scene) {
        setSubtreeCrispReflections(this.scene, false, this.workbench?.getEnvIntensity());
      }
      if (this.geoReadyWireTimer !== null) {
        window.clearTimeout(this.geoReadyWireTimer);
      }
      this.geoReadyWireTimer = window.setTimeout(() => {
        this.geoReadyWireTimer = null;
        if (!this.mounted) return;
        const st = useStudioStore.getState();
        this.wires?.syncRigolProbes(st.rigol, st.modules, this.rigol?.getPrimaryProbeAnchors() ?? null);
        this.wires?.syncBenchLeads(
          st.psu,
          st.acSource,
          st.multimeter,
          st.modules,
          this.benchInstruments?.getLeadAnchors() ?? null,
          st.funcGen,
          st.spectrumAnalyzer
        );
        this.wires?.invalidateFlatRoutesAndCables(st.wires, st.modules);
        if (this.viewWireframe) {
          this.applyWireframeMode(true);
        }
        if (this.viewShowBoundingBox) {
          this.refreshBoundingBoxHelper();
        }
        this.invalidateShadows();
        this.requestRender();
      }, 45);
    };
    this.audio = new AudioFoley();
    this.workbench = new WorkbenchEnvironment(scene, renderer, initialState.theme, maxAniso);
    this.workbench.setCrispReflections(this.crispEdges);
    this.workbench.setGridVisible(initialState.viewShowGrid);
    this.initAxesGizmo();
    this.breadboards = new BreadboardManager(scene, this.audio, maxAniso, onGeoReady);
    this.components = new ComponentRig(scene, this.audio, maxAniso, onGeoReady);
    this.wires = new WireRouter3D(scene, this.audio);
    this.wires.setComponentPinResolver(
      (compId, pinId) => this.components?.getComponentPinWorldPosition(compId, pinId) ?? null
    );
    this.wires.setObstacleProvider(() => [
      ...(this.components?.getObstacleAabbs() ?? []),
      ...(this.breadboards?.getObstacleAabbs() ?? []),
      ...(this.rigol?.getObstacleAabbs() ?? []),
      ...(this.benchInstruments?.getObstacleAabbs() ?? []),
      ...(this.sceneObjects?.getObstacleAabbs() ?? []),
    ]);
    this.rigol = new RigolController(scene, this.audio, maxAniso, onGeoReady);
    this.benchInstruments = new BenchInstrumentsController(scene, this.audio, maxAniso, onGeoReady);
    this.sceneObjects = new SceneObjectController(scene, this.audio);
    this.collisionViz = new CollisionVisualizer3D(scene);
    this.burnoutFx = new BurnoutEffects(scene);
    this.flirManager = new FlirMaterialManager();
    this.rfWaveViz = new RfWaveVisualizer3D();
    scene.add(this.rfWaveViz.group);

    // Sync initial theme environment intensity (0.54 dark / 0.58 light) immediately before first GLB load!
    const initEnvIntensity = this.workbench.getEnvIntensity();
    this.breadboards.setEnvIntensity(initEnvIntensity);
    this.components.setEnvIntensity(initEnvIntensity);
    this.sceneObjects.setEnvIntensity(initEnvIntensity);
    this.rigol.setEnvIntensity(initEnvIntensity);
    this.benchInstruments.setEnvIntensity(initEnvIntensity);

    // Wire RIGOL DS1054Z directly to live MNA simulated waveforms (while preserving 0V open floor & 1kHz CAL!)
    this.rigol.setSignalSourceProvider(
      createSimulationSignalProvider({
        getSimResult: () => useStudioStore.getState().simResult,
        getNetlist: () => useStudioStore.getState().netlist,
        getFidelity: () => useStudioStore.getState().globalFidelity,
      })
    );

    // Apply iGPU-aware quality & DPR profile now that workbench is ready
    this.applyQualityProfile();
    this.canvasRect = renderer.domElement.getBoundingClientRect();
    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(() => {
        if (this.mounted) this.handleResize();
      });
    }

    // 5. Load asset-manifest.json and sync initial store state (silent on initial hydrate!)
    void AssetLoader.loadManifest().then(() => {
      if (!this.mounted) return;
      const st = useStudioStore.getState();
      this.breadboards?.syncFromStore(st.modules, false);
      this.components?.syncFromStore(st.components, st.modules, false);
      this.wires?.syncRigolProbes(st.rigol, st.modules, this.rigol?.getPrimaryProbeAnchors() ?? null);
      this.wires?.syncBenchLeads(
        st.psu,
        st.acSource,
        st.multimeter,
        st.modules,
        this.benchInstruments?.getLeadAnchors() ?? null,
        st.funcGen,
        st.spectrumAnalyzer
      );
      this.wires?.syncWiresFromStore(st.wires, st.modules, false);
      this.wires?.resolveGlobalCableCollisions();
      if (this.viewWireframe) {
        this.applyWireframeMode(true);
      }
      if (this.viewShowBoundingBox) {
        this.refreshBoundingBoxHelper();
      }
      this.invalidateShadows();
    });

    this.prevState = initialState;
    this.lastRotationDeg = initialState.placementRotationDeg;
    this.lastCameraSeq = initialState.cameraCommand?.seq ?? 0;

    // Phase 45: Hydrate CST Studio Suite 2026 3D View Controls from initial store state
    this.viewShowAxes = initialState.viewShowAxes;
    this.viewShowGrid = initialState.viewShowGrid;
    this.viewShowBoundingBox = initialState.viewShowBoundingBox;
    this.applyMouseControlMode(initialState.viewMouseControl);
    if (initialState.viewOrthographic) {
      this.setOrthographicMode(true);
    }

    this.breadboards.syncFromStore(initialState.modules, false);
    this.components.setShowViOverlay(initialState.showViOverlay);
    this.components.syncFromStore(initialState.components, initialState.modules, false);
    this.rigol.syncFromStore(initialState.instruments, false);
    this.benchInstruments.syncFromStore(initialState.instruments, false);
    this.sceneObjects.syncFromStore(
      initialState.sceneObjects,
      initialState.selection?.kind === 'scene-object' ? initialState.selection.id : null,
      false
    );
    this.wires.syncRigolProbes(
      initialState.rigol,
      initialState.modules,
      this.rigol.getPrimaryProbeAnchors()
    );
    this.wires.syncBenchLeads(
      initialState.psu,
      initialState.acSource,
      initialState.multimeter,
      initialState.modules,
      this.benchInstruments.getLeadAnchors(),
      initialState.funcGen,
      initialState.spectrumAnalyzer
    );
    this.wires.syncWiresFromStore(initialState.wires, initialState.modules, false);
    this.wires.resolveGlobalCableCollisions();
    if (initialState.flirView) {
      this.applyFlirView(true);
    }
    if (initialState.rfWaveView) {
      this.applyRfWaveView(true, initialState.rfWaveChannel);
    }
    if (initialState.viewWireframe) {
      this.applyWireframeMode(true);
    }
    if (initialState.viewShowBoundingBox) {
      this.refreshBoundingBoxHelper();
    }
    this.simDirty = true;
    this.simAccum = 1;
    this.rigolImmediateRefreshPending = true;
    this.processSimulationResult(initialState.simResult, initialState.flirView);
    if (
      initialState.cameraCommand?.preset === 'fit-bench' ||
      initialState.instruments.length > 0 ||
      initialState.modules.length > 0 ||
      initialState.components.length > 0 ||
      initialState.sceneObjects.length > 0
    ) {
      this.flyTo('fit-bench');
    }
    this.invalidateShadows();

    // 6. Subscribe to Zustand store (event-driven sync — ZERO React re-renders inside RAF!)
    this.unsubscribeStore = useStudioStore.subscribe((state) => {
      this.handleStoreChange(state);
    });

    // 7. Bind DOM events & ResizeObserver
    const dom = renderer.domElement;
    dom.addEventListener('pointermove', this.onPointerMove, { passive: true });
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('pointerleave', this.onPointerLeave);
    dom.addEventListener('dblclick', this.onDoubleClick);
    dom.addEventListener('contextmenu', this.onContextMenu);
    dom.addEventListener('wheel', this.onWheel, { passive: false, capture: true });
    window.addEventListener('vc-canvas-pinch-zoom', this.onPinchZoomEvent as EventListener);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('pointerup', this.onWindowPointerUp);
    window.addEventListener('pointercancel', this.onWindowPointerUp);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    // 8. Start Smart CAD Render-On-Demand loop + FPS meter window
    this.needsRender = true;
    this.perfRafCount = 0;
    this.perfRenderCount = 0;
    this.perfRenderTimedCount = 0;
    this.perfRenderCpuSumMs = 0;
    this.perfRenderMaxMs = 0;
    this.perfSmoothedRenderMs = 2.0;
    this.postSwapWarmupRenders = 2;
    this.perfWindowStart = performance.now();
    this.clock.start();
    this.rafId = requestAnimationFrame(this.renderLoop);
  }

  /** Programmatically fly camera to a preset or entity ('home' | 'top' | 'macro' | 'rigol-focus' | 'rigol-screen' | 'fit-bench') */
  flyTo(preset: CameraPreset, targetId?: string, targetPos?: Vec3Tuple): void {
    if (!this.camera || !this.controls) return;

    const state = useStudioStore.getState();

    if (preset === 'rigol-screen') {
      const pose = this.rigol?.getScreenFocusCameraPose(targetId) ?? null;
      if (pose) {
        this.cameraLocked = true;
        this.rigolViewMode = 'screen';
        this.controls.enabled = false;
        this.startCameraAnim(pose.pos, pose.target, 0.52, true);
        return;
      }
    }

    if (preset === 'rigol-focus' || preset === 'instrument-focus') {
      const pose =
        (targetId && this.benchInstruments?.hasInstrument(targetId)
          ? this.benchInstruments.getFocusCameraPose(targetId)
          : null) ??
        this.rigol?.getFocusCameraPose(targetId) ??
        (targetId ? this.benchInstruments?.getFocusCameraPose(targetId) ?? null : null);
      if (pose) {
        this.cameraLocked = true;
        this.rigolViewMode = 'panel';
        this.controls.enabled = false;
        this.startCameraAnim(pose.pos, pose.target, 0.58, true);
        return;
      }
    }

    this.cameraLocked = false;
    this.rigolViewMode = 'panel';
    this.controls.enabled = true;

    if (preset === 'home') {
      const hasRigol = state.instruments.length > 0;
      const hasModules = state.modules.length > 0;
      const hasBenchComps = state.components.some((c) => Boolean(c.benchPos));
      if (hasModules || hasRigol || hasBenchComps) {
        const box = this.computeBenchBoundingBox();
        if (!box.isEmpty()) {
          const center = box.getCenter(new THREE.Vector3());
          const size = box.getSize(new THREE.Vector3());
          const span = Math.max(size.x, size.z, 0.24);
          const pos = new THREE.Vector3(
            center.x,
            Math.max(0.26, span * 0.92),
            center.z + Math.max(0.32, span * 1.18)
          );
          const target = new THREE.Vector3(center.x, Math.max(0.015, center.y * 0.35), center.z);
          this.startCameraAnim(pos, target, 0.62, false);
          return;
        }
      }
      this.startCameraAnim(DEFAULT_HOME_POS, DEFAULT_HOME_TARGET, 0.6, false);
      return;
    }

    if (preset === 'top') {
      // Frame the entire ESD workspace (plus all placed instruments, breadboards, components & objects) from directly overhead
      const box = this.computeBenchBoundingBox();
      const matHalfW = BENCH_MAT_WIDTH * 0.5;
      const matHalfD = BENCH_MAT_DEPTH * 0.5;
      box.expandByPoint(new THREE.Vector3(-matHalfW, 0, BENCH_MAT_CENTER_Z - matHalfD));
      box.expandByPoint(new THREE.Vector3(matHalfW, 0.02, BENCH_MAT_CENTER_Z + matHalfD));
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const vFovRad = THREE.MathUtils.degToRad(this.perspectiveCamera?.fov ?? 34);
      const tanHalfV = Math.tan(vFovRad * 0.5);
      const aspect = Math.max(this.perspectiveCamera?.aspect ?? 1.6, 1.0);
      const tanHalfH = tanHalfV * aspect;
      const distForW = (size.x * 1.16) / (2 * tanHalfH);
      const distForD = (size.z * 1.18) / (2 * tanHalfV);
      const dist = THREE.MathUtils.clamp(Math.max(distForW, distForD, 1.15), 1.15, 2.95);
      const target = new THREE.Vector3(center.x, 0.01, center.z);
      // Tiny +Z offset keeps north aligned cleanly toward -Z without OrbitControls gimbal lock
      this.startCameraAnim(
        new THREE.Vector3(center.x, dist, center.z + 0.012),
        target,
        0.58,
        false
      );
      return;
    }

    if (preset === 'front') {
      const box = this.computeBenchBoundingBox();
      const center = box.isEmpty() ? new THREE.Vector3(0, 0.025, 0) : box.getCenter(new THREE.Vector3());
      const size = box.isEmpty() ? new THREE.Vector3(0.32, 0.08, 0.2) : box.getSize(new THREE.Vector3());
      const vFovRad = THREE.MathUtils.degToRad(this.perspectiveCamera?.fov ?? 34);
      const tanHalfV = Math.tan(vFovRad * 0.5);
      const tanHalfH = tanHalfV * Math.max(this.perspectiveCamera?.aspect ?? 1.0, 1.0);
      const distForW = size.x / (1.55 * tanHalfH);
      const distForH = Math.max(size.y * 1.65, 0.14) / (1.3 * tanHalfV);
      const dist = THREE.MathUtils.clamp(Math.max(distForW, distForH, 0.36), 0.36, 2.35);
      const target = new THREE.Vector3(center.x, Math.max(0.022, center.y * 0.62), center.z);
      // Low front engineering elevation looking across the breadboard toward bench instruments
      const elevY = 0.21;
      const elevZ = 0.978;
      const pos = new THREE.Vector3(center.x, target.y + dist * elevY, target.z + dist * elevZ);
      this.startCameraAnim(pos, target, 0.58, false);
      return;
    }

    if (preset === 'iso') {
      const box = this.computeBenchBoundingBox();
      const center = box.isEmpty() ? new THREE.Vector3(0, 0.02, 0) : box.getCenter(new THREE.Vector3());
      const size = box.isEmpty() ? new THREE.Vector3(0.32, 0.08, 0.22) : box.getSize(new THREE.Vector3());
      const vFovRad = THREE.MathUtils.degToRad(this.perspectiveCamera?.fov ?? 34);
      const tanHalfV = Math.tan(vFovRad * 0.5);
      const tanHalfH = tanHalfV * Math.max(this.perspectiveCamera?.aspect ?? 1.0, 1.0);
      const diagXZ = Math.hypot(size.x, size.z);
      const distForW = diagXZ / (1.55 * tanHalfH);
      const distForH = (size.y * 0.9 + diagXZ * 0.45) / (1.35 * tanHalfV);
      const dist = THREE.MathUtils.clamp(Math.max(distForW, distForH, 0.42), 0.42, 2.45);
      const target = new THREE.Vector3(center.x, Math.max(0.018, center.y * 0.42), center.z);
      // Classic CAD isometric 3/4 direction (45° azimuth, ~35.3° elevation)
      const isoDir = new THREE.Vector3(0.72, 0.68, 0.72).normalize();
      const pos = target.clone().addScaledVector(isoDir, dist);
      this.startCameraAnim(pos, target, 0.58, false);
      return;
    }

    if (preset === 'fit-bench') {
      const box = this.computeBenchBoundingBox();
      if (box.isEmpty()) {
        this.startCameraAnim(DEFAULT_HOME_POS, DEFAULT_HOME_TARGET, 0.58, false);
        return;
      }
      const center = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      const modBox = this.computeModulesBoundingBox();
      const modSizeZ = modBox.isEmpty() ? 0 : modBox.max.z - modBox.min.z;
      const modCenterZ = modBox.isEmpty() ? center.z : (modBox.min.z + modBox.max.z) * 0.5;
      // Blend smoothly toward an elevated overhead engineering angle for tall 3-5 board vertical stacks (e.g. Lab #30)
      const stackT = THREE.MathUtils.clamp((modSizeZ - 0.12) / 0.14, 0, 1);

      const vFovRad = THREE.MathUtils.degToRad(this.perspectiveCamera?.fov ?? 34);
      const tanHalfV = Math.tan(vFovRad * 0.5);
      const tanHalfH = tanHalfV * Math.max(this.perspectiveCamera?.aspect ?? 1.0, 1.0);

      const elevY = THREE.MathUtils.lerp(0.58, 0.76, stackT);
      const elevZ = THREE.MathUtils.lerp(0.82, 0.65, stackT);

      // Symmetrical FOV-aware distance fitting ALL placed instruments + stacked breadboards clearly between TopBar & bottom overlay
      const distForW = size.x / (THREE.MathUtils.lerp(1.62, 1.62, stackT) * tanHalfH);
      const projectedSpanV =
        stackT > 0.05
          ? size.z * elevY + size.y * elevZ
          : Math.max(size.z * 0.9, size.y * 1.85);
      const distForH = projectedSpanV / (THREE.MathUtils.lerp(1.44, 1.24, stackT) * tanHalfV);
      const dist = THREE.MathUtils.clamp(Math.max(distForW, distForH, 0.46), 0.46, 2.45);

      const target = new THREE.Vector3(
        center.x,
        THREE.MathUtils.lerp(Math.max(0.03, center.y * 0.4), 0.018, stackT),
        THREE.MathUtils.lerp(center.z + 0.015, modCenterZ - 0.014, stackT)
      );
      const pos = new THREE.Vector3(
        center.x,
        target.y + dist * elevY,
        target.z + dist * elevZ
      );
      this.startCameraAnim(pos, target, 0.62, false);
      return;
    }

    if (preset === 'macro') {
      let focusPt: THREE.Vector3 | null = null;
      let isModuleTarget = false;
      if (targetPos) {
        focusPt = new THREE.Vector3(...targetPos);
      } else {
        const id = targetId ?? state.selection?.id;
        if (id) {
          focusPt =
            this.components?.getComponentWorldCenter(id) ??
            this.sceneObjects?.getObjectWorldCenter(id) ??
            this.wires?.getWireWorldCenter(id) ??
            null;
          if (!focusPt) {
            // Support Macro Zoom cleanly on any placed bench instrument (RIGOL, PSU, AC Source, DMM)
            const inst = state.instruments.find((item) => item.id === id);
            if (inst) {
              const instPose =
                (this.benchInstruments?.hasInstrument(id)
                  ? this.benchInstruments.getFocusCameraPose(id)
                  : null) ??
                this.rigol?.getFocusCameraPose(id) ??
                this.benchInstruments?.getFocusCameraPose(id) ??
                null;
              if (instPose) {
                this.startCameraAnim(instPose.pos, instPose.target, 0.58, false);
                return;
              }
              const b = INSTRUMENT_LOCAL_BOUNDS[inst.catalogId];
              const centerY = inst.y + (b ? b.maxY * 0.5 : 0.08);
              focusPt = new THREE.Vector3(inst.x, centerY, inst.z);
              this.startCameraAnim(
                new THREE.Vector3(focusPt.x - 0.04, focusPt.y + 0.08, focusPt.z + 0.28),
                focusPt,
                0.58,
                false
              );
              return;
            }
          }
          if (!focusPt) {
            const mod = state.modules.find((m) => m.id === id);
            if (mod) {
              focusPt = new THREE.Vector3(mod.x, 0.01, mod.z);
              isModuleTarget = true;
            }
          }
        }
      }
      if (!focusPt) {
        const box = this.computeModulesBoundingBox();
        focusPt = box.isEmpty() ? new THREE.Vector3(0, 0.012, 0) : box.getCenter(new THREE.Vector3());
      }
      const offset = isModuleTarget
        ? new THREE.Vector3(-0.04, 0.125, 0.145)
        : new THREE.Vector3(-0.035, 0.068, 0.082);
      this.startCameraAnim(focusPt.clone().add(offset), focusPt, 0.58, false);
    }
  }

  private startCameraAnim(
    endPos: THREE.Vector3,
    endTarget: THREE.Vector3,
    duration: number,
    lockAfter: boolean
  ): void {
    if (!this.camera || !this.controls) return;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad((this.perspectiveCamera?.fov ?? 34) * 0.5));
    const startOrthoHalfH =
      this.camera instanceof THREE.OrthographicCamera
        ? Math.abs(this.camera.top) / Math.max(this.camera.zoom, 1e-4)
        : Math.max(0.02, this.camera.position.distanceTo(this.controls.target) * tanHalf);
    const endOrthoHalfH = Math.max(0.02, endPos.distanceTo(endTarget) * tanHalf);
    this.cameraAnim = {
      startPos: this.camera.position.clone(),
      endPos: endPos.clone(),
      startTarget: this.controls.target.clone(),
      endTarget: endTarget.clone(),
      startOrthoHalfH,
      endOrthoHalfH,
      elapsed: 0,
      duration,
      lockAfter,
    };
    this.requestRender();
  }

  private computeModulesBoundingBox(): THREE.Box3 {
    const box = new THREE.Box3();
    if (this.breadboards) {
      for (const obj of this.breadboards.getRaycastTargets()) {
        box.expandByObject(obj);
      }
    }
    // Always include deterministic store module footprints so synchronous fit-bench works before async GLBs resolve!
    const modules = useStudioStore.getState().modules;
    for (const mod of modules) {
      const dims = getModuleDimensions(mod.kind);
      const hw = dims.widthM * 0.5;
      const hd = dims.depthM * 0.5;
      const cos = Math.cos(mod.rotationY);
      const sin = Math.sin(mod.rotationY);
      for (const [lx, lz] of [
        [-hw, -hd],
        [-hw, hd],
        [hw, -hd],
        [hw, hd],
      ] as const) {
        const wx = mod.x + lx * cos + lz * sin;
        const wz = mod.z - lx * sin + lz * cos;
        box.expandByPoint(new THREE.Vector3(wx, mod.y, wz));
        box.expandByPoint(new THREE.Vector3(wx, mod.y + 0.012, wz));
      }
    }
    return box;
  }

  private computeBenchBoundingBox(): THREE.Box3 {
    const st = useStudioStore.getState();
    const box = this.computeModulesBoundingBox();
    this.components?.expandBoxWithBenchComponents(box, st.components);
    this.sceneObjects?.expandBox(box, st.sceneObjects);
    if (this.rigol) {
      for (const obj of this.rigol.getBodyRaycastTargets()) {
        box.expandByObject(obj);
      }
    }
    if (this.benchInstruments) {
      for (const obj of this.benchInstruments.getBodyRaycastTargets()) {
        box.expandByObject(obj);
      }
    }
    // Always include deterministic store instrument extents so fit-bench frames PSU/RIGOL/AC/DMM on frame 0!
    const instruments = useStudioStore.getState().instruments;
    for (const inst of instruments) {
      const b = INSTRUMENT_LOCAL_BOUNDS[inst.catalogId] ?? {
        minX: -0.14,
        maxX: 0.14,
        maxY: 0.18,
        minZ: -0.2,
        maxZ: 0.02,
      };
      const cos = Math.cos(inst.rotationY);
      const sin = Math.sin(inst.rotationY);
      for (const [lx, lz] of [
        [b.minX, b.minZ],
        [b.minX, b.maxZ],
        [b.maxX, b.minZ],
        [b.maxX, b.maxZ],
      ] as const) {
        const wx = inst.x + lx * cos + lz * sin;
        const wz = inst.z - lx * sin + lz * cos;
        box.expandByPoint(new THREE.Vector3(wx, inst.y, wz));
        box.expandByPoint(new THREE.Vector3(wx, inst.y + b.maxY, wz));
      }
    }
    return box;
  }

  // ==================== PHASE 45: CST STUDIO SUITE 2026 3D VIEW CONTROLS ====================

  /** Force a synchronous main-scene + Axes-gizmo render and capture the WebGL canvas as a PNG Blob */
  captureViewportPngBlob(): Promise<Blob | null> {
    if (!this.mounted || !this.renderer || !this.scene || !this.camera) {
      return Promise.resolve(null);
    }
    if (this.shadowsActive && this.shadowDirty) {
      this.renderer.shadowMap.needsUpdate = true;
      this.shadowDirty = false;
    }
    this.renderFrameWithOverlays();
    const canvas = this.renderer.domElement;
    return new Promise<Blob | null>((resolve) => {
      try {
        canvas.toBlob((blob) => resolve(blob), 'image/png');
      } catch {
        resolve(null);
      }
    });
  }

  /** Effective viewing distance to OrbitControls target (consistent across Perspective & Orthographic modes) */
  private getEffectiveCameraDistance(): number {
    if (!this.camera || !this.controls) return 0.5;
    if (this.camera instanceof THREE.OrthographicCamera) {
      const fov = this.perspectiveCamera?.fov ?? 34;
      const tanHalf = Math.tan(THREE.MathUtils.degToRad(fov * 0.5));
      const visibleHalfH = Math.abs(this.camera.top) / Math.max(this.camera.zoom, 1e-4);
      return THREE.MathUtils.clamp(visibleHalfH / Math.max(tanHalf, 1e-4), 0.04, 3.4);
    }
    return this.camera.position.distanceTo(this.controls.target);
  }

  /** True PerspectiveCamera <-> OrthographicCamera switch matching exact apparent scale at controls.target */
  private setOrthographicMode(enabled: boolean): void {
    const next = Boolean(enabled);
    this.viewOrthographic = next;
    if (!this.perspectiveCamera || !this.orthoCamera || !this.controls) return;
    if (next && this.camera === this.orthoCamera) return;
    if (!next && this.camera === this.perspectiveCamera) return;

    const target = this.controls.target;
    const fov = this.perspectiveCamera.fov;
    const tanHalf = Math.tan(THREE.MathUtils.degToRad(fov * 0.5));
    const aspect = this.perspectiveCamera.aspect || 1;

    if (next) {
      this.orthoCamera.position.copy(this.perspectiveCamera.position);
      this.orthoCamera.quaternion.copy(this.perspectiveCamera.quaternion);
      const dist = Math.max(0.04, this.perspectiveCamera.position.distanceTo(target));
      this.orthoHalfHeight = dist * tanHalf;
      this.orthoCamera.left = -this.orthoHalfHeight * aspect;
      this.orthoCamera.right = this.orthoHalfHeight * aspect;
      this.orthoCamera.top = this.orthoHalfHeight;
      this.orthoCamera.bottom = -this.orthoHalfHeight;
      this.orthoCamera.zoom = 1;
      this.orthoCamera.updateProjectionMatrix();
      this.orthoCamera.lookAt(target);
      this.camera = this.orthoCamera;
    } else {
      const visibleHalfH = Math.abs(this.orthoCamera.top) / Math.max(this.orthoCamera.zoom, 1e-4);
      const matchedDist = THREE.MathUtils.clamp(
        visibleHalfH / Math.max(tanHalf, 1e-4),
        this.controls.minDistance,
        this.controls.maxDistance
      );
      const dir = this.scratchVec.copy(this.orthoCamera.position).sub(target);
      if (dir.lengthSq() < 1e-8) {
        dir.copy(DEFAULT_HOME_POS).sub(DEFAULT_HOME_TARGET);
      }
      dir.normalize().multiplyScalar(matchedDist);
      this.perspectiveCamera.position.copy(target).add(dir);
      this.perspectiveCamera.lookAt(target);
      this.perspectiveCamera.updateProjectionMatrix();
      this.camera = this.perspectiveCamera;
    }

    this.controls.object = this.camera;
    this.controls.minZoom = 0.25;
    this.controls.maxZoom = 16;
    this.controls.update();
    this.requestRender();
  }

  private getLeftMouseActionForMode(mode: ViewMouseControlMode): THREE.MOUSE {
    if (mode === 'pan') return THREE.MOUSE.PAN;
    if (mode === 'zoom') return THREE.MOUSE.DOLLY;
    return THREE.MOUSE.ROTATE;
  }

  private applyMouseControlMode(mode: ViewMouseControlMode): void {
    this.viewMouseControl = mode;
    if (this.controls && !this.spacePanActive) {
      this.controls.mouseButtons.LEFT = this.getLeftMouseActionForMode(mode);
    }
    this.setCursor('default');
  }

  /** Build lightweight scissor-rendered 3D XYZ Axes triad overlay (zero extra WebGL context!) */
  private initAxesGizmo(): void {
    this.disposeAxesGizmo();
    const axesScene = new THREE.Scene();
    // Orthographic ±1.62 frustum guarantees all 3 X/Y/Z tip badges (outer edge <= 1.50) stay 100% unclipped at any 3D angle!
    const axesCamera = new THREE.OrthographicCamera(-1.62, 1.62, 1.62, -1.62, 0.1, 10);
    axesCamera.position.set(0, 0, 4.0);
    axesCamera.lookAt(0, 0, 0);

    const root = new THREE.Group();
    root.name = 'CST_AxesGizmoRoot';

    const originGeo = new THREE.SphereGeometry(0.115, 12, 10);
    const originMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
    const originMesh = new THREE.Mesh(originGeo, originMat);
    root.add(originMesh);

    const makeLabelSprite = (letter: string, colorHex: string): THREE.Sprite => {
      const size = 64;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, size, size);
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, 26, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(11, 18, 32, 0.88)';
        ctx.fill();
        ctx.lineWidth = 3;
        ctx.strokeStyle = colorHex;
        ctx.stroke();

        ctx.fillStyle = colorHex;
        ctx.font = '800 36px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(letter, size / 2, size / 2 + 1.5);
      }
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      const mat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.scale.set(0.56, 0.56, 1);
      sprite.renderOrder = 2;
      return sprite;
    };

    const axesSpec: Array<{
      letter: 'X' | 'Y' | 'Z';
      hexNum: number;
      hexStr: string;
      dir: THREE.Vector3;
    }> = [
      { letter: 'X', hexNum: 0xef4444, hexStr: '#ef4444', dir: new THREE.Vector3(1, 0, 0) },
      { letter: 'Y', hexNum: 0x22c55e, hexStr: '#22c55e', dir: new THREE.Vector3(0, 1, 0) },
      { letter: 'Z', hexNum: 0x3b82f6, hexStr: '#3b82f6', dir: new THREE.Vector3(0, 0, 1) },
    ];

    const up = new THREE.Vector3(0, 1, 0);
    for (const spec of axesSpec) {
      const mat = new THREE.MeshBasicMaterial({ color: spec.hexNum });
      const shaftLen = 0.76;
      const shaftGeo = new THREE.CylinderGeometry(0.04, 0.04, shaftLen, 10);
      const shaft = new THREE.Mesh(shaftGeo, mat);
      shaft.quaternion.setFromUnitVectors(up, spec.dir);
      shaft.position.copy(spec.dir).multiplyScalar(shaftLen * 0.5);
      root.add(shaft);

      const headLen = 0.26;
      const headGeo = new THREE.ConeGeometry(0.11, headLen, 12);
      const head = new THREE.Mesh(headGeo, mat);
      head.quaternion.setFromUnitVectors(up, spec.dir);
      head.position.copy(spec.dir).multiplyScalar(shaftLen + headLen * 0.45);
      root.add(head);

      // Subtle negative-axis tick stub for unmistakable 3D depth perception
      const negMat = new THREE.MeshBasicMaterial({
        color: spec.hexNum,
        transparent: true,
        opacity: 0.32,
      });
      const negGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.28, 8);
      const negStub = new THREE.Mesh(negGeo, negMat);
      negStub.quaternion.setFromUnitVectors(up, spec.dir);
      negStub.position.copy(spec.dir).multiplyScalar(-0.14);
      root.add(negStub);

      const label = makeLabelSprite(spec.letter, spec.hexStr);
      label.position.copy(spec.dir).multiplyScalar(1.22);
      root.add(label);
    }

    axesScene.add(root);
    this.axesScene = axesScene;
    this.axesCamera = axesCamera;
    this.axesRoot = root;
  }

  private disposeAxesGizmo(): void {
    if (!this.axesScene) return;
    const disposedMats = new Set<THREE.Material>();
    this.axesScene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (!disposedMats.has(m)) {
            disposedMats.add(m);
            m.dispose();
          }
        }
      } else if (obj instanceof THREE.Sprite) {
        const mat = obj.material;
        if (mat.map) mat.map.dispose();
        if (!disposedMats.has(mat)) {
          disposedMats.add(mat);
          mat.dispose();
        }
      }
    });
    this.axesScene.clear();
    this.axesScene = null;
    this.axesCamera = null;
    this.axesRoot = null;
  }

  /** Compute cyan Bounding Box bounds for active selection, or union of all placed components (or bench) when unselected */
  private computeSelectionOrSceneBox(out: THREE.Box3): void {
    out.makeEmpty();
    const state = useStudioStore.getState();
    const sel = state.selection;

    const expandFromAabbs = (
      aabbs: Array<{ id?: string; minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number }>,
      matchId?: string
    ): void => {
      for (const ob of aabbs) {
        if (matchId && ob.id !== matchId && !ob.id?.startsWith(`${matchId}:`)) continue;
        out.expandByPoint(new THREE.Vector3(ob.minX, ob.minY, ob.minZ));
        out.expandByPoint(new THREE.Vector3(ob.maxX, ob.maxY, ob.maxZ));
      }
    };

    if (sel?.kind === 'component') {
      expandFromAabbs(this.components?.getObstacleAabbs() ?? [], sel.id);
      if (out.isEmpty() && this.components) {
        this.components.group.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.visible && obj.userData.entityId === sel.id) {
            out.expandByObject(obj);
          }
        });
      }
      if (out.isEmpty()) {
        const c = this.components?.getComponentWorldCenter(sel.id);
        if (c) out.setFromCenterAndSize(c, new THREE.Vector3(0.016, 0.018, 0.016));
      }
    } else if (sel?.kind === 'module') {
      expandFromAabbs(this.breadboards?.getObstacleAabbs() ?? [], sel.id);
      if (out.isEmpty()) {
        const mod = state.modules.find((m) => m.id === sel.id);
        if (mod) {
          const dims = getModuleDimensions(mod.kind);
          const hw = dims.widthM * 0.5;
          const hd = dims.depthM * 0.5;
          const cos = Math.cos(mod.rotationY);
          const sin = Math.sin(mod.rotationY);
          for (const [lx, lz] of [
            [-hw, -hd],
            [-hw, hd],
            [hw, -hd],
            [hw, hd],
          ] as const) {
            const wx = mod.x + lx * cos + lz * sin;
            const wz = mod.z - lx * sin + lz * cos;
            out.expandByPoint(new THREE.Vector3(wx, mod.y, wz));
            out.expandByPoint(new THREE.Vector3(wx, mod.y + 0.011, wz));
          }
        }
      }
    } else if (sel?.kind === 'instrument') {
      expandFromAabbs(this.rigol?.getObstacleAabbs() ?? [], sel.id);
      expandFromAabbs(this.benchInstruments?.getObstacleAabbs() ?? [], sel.id);
      if (out.isEmpty()) {
        const inst = state.instruments.find((item) => item.id === sel.id);
        if (inst) {
          const b = INSTRUMENT_LOCAL_BOUNDS[inst.catalogId] ?? {
            minX: -0.14,
            maxX: 0.14,
            maxY: 0.18,
            minZ: -0.2,
            maxZ: 0.02,
          };
          const cos = Math.cos(inst.rotationY);
          const sin = Math.sin(inst.rotationY);
          for (const [lx, lz] of [
            [b.minX, b.minZ],
            [b.minX, b.maxZ],
            [b.maxX, b.minZ],
            [b.maxX, b.maxZ],
          ] as const) {
            const wx = inst.x + lx * cos + lz * sin;
            const wz = inst.z - lx * sin + lz * cos;
            out.expandByPoint(new THREE.Vector3(wx, inst.y, wz));
            out.expandByPoint(new THREE.Vector3(wx, inst.y + b.maxY, wz));
          }
        }
      }
    } else if (sel?.kind === 'scene-object') {
      expandFromAabbs(this.sceneObjects?.getObstacleAabbs() ?? [], sel.id);
      if (out.isEmpty()) {
        const c = this.sceneObjects?.getObjectWorldCenter(sel.id);
        if (c) out.setFromCenterAndSize(c, new THREE.Vector3(0.05, 0.05, 0.05));
      }
    } else if (sel?.kind === 'wire') {
      if (this.wires) {
        this.wires.group.traverse((obj) => {
          if (
            obj instanceof THREE.Mesh &&
            obj.visible &&
            (obj.userData.wireId === sel.id || obj.userData.entityId === sel.id)
          ) {
            out.expandByObject(obj);
          }
        });
      }
      if (out.isEmpty()) {
        const c = this.wires?.getWireWorldCenter(sel.id);
        if (c) out.setFromCenterAndSize(c, new THREE.Vector3(0.02, 0.015, 0.02));
      }
    }

    // No active selection (or empty selection bounds): union of all placed components, falling back to full bench
    if (out.isEmpty()) {
      expandFromAabbs(this.components?.getObstacleAabbs() ?? []);
      if (out.isEmpty()) {
        const benchBox = this.computeBenchBoundingBox();
        if (!benchBox.isEmpty()) {
          out.copy(benchBox);
        }
      }
    }

    if (!out.isEmpty()) {
      out.expandByScalar(0.0015);
    }
  }

  /** Sync cyan (#38bdf8) CST Bounding Box Helper visibility & extents */
  private refreshBoundingBoxHelper(): void {
    if (!this.scene) return;
    if (!this.viewShowBoundingBox) {
      if (this.bboxHelper) {
        this.bboxHelper.visible = false;
      }
      return;
    }

    this.computeSelectionOrSceneBox(this.bboxTarget);
    if (this.bboxTarget.isEmpty()) {
      if (this.bboxHelper) {
        this.bboxHelper.visible = false;
      }
      return;
    }

    if (!this.bboxHelper) {
      this.bboxHelper = new THREE.Box3Helper(this.bboxTarget, new THREE.Color(0x38bdf8));
      this.bboxHelper.name = 'CST_BoundingBoxHelper';
      this.bboxHelper.userData.skipFlirOverride = true;
      this.bboxHelper.userData.skipWireframe = true;
      this.bboxHelper.renderOrder = 15;
      this.scene.add(this.bboxHelper);
    } else {
      this.bboxHelper.box.copy(this.bboxTarget);
    }
    this.bboxHelper.visible = true;
    this.bboxHelper.updateMatrixWorld(true);
  }

  private applyWireframeToSubtree(root: THREE.Object3D | undefined, enabled: boolean): void {
    if (!root) return;
    root.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || !obj.material) return;
      if (obj.userData.skipWireframe || obj.userData.skipFlirOverride) return;
      const lowerName = obj.name.toLowerCase();
      if (
        lowerName.includes('shadow') ||
        lowerName.includes('ghost') ||
        lowerName.includes('reticle') ||
        lowerName.includes('selectring') ||
        lowerName.includes('outline') ||
        lowerName.includes('screen') ||
        lowerName.includes('lcd') ||
        lowerName.includes('oled') ||
        lowerName.includes('display') ||
        lowerName.includes('badge') ||
        lowerName.includes('label')
      ) {
        return;
      }
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m || m.userData?.skipWireframe || m.userData?.skipFlirOverride) continue;
        if (!('wireframe' in m)) continue;
        const wm = m as THREE.Material & { wireframe: boolean };
        if (enabled) {
          if (m.userData.__origWireframe === undefined) {
            m.userData.__origWireframe = wm.wireframe;
          }
          if (!wm.wireframe) {
            wm.wireframe = true;
          }
        } else if (m.userData.__origWireframe !== undefined) {
          const orig = Boolean(m.userData.__origWireframe);
          if (wm.wireframe !== orig) {
            wm.wireframe = orig;
          }
          delete m.userData.__origWireframe;
        }
      }
    });
  }

  /** Toggle mesh wireframe inspection cleanly across components, wires, breadboards, scene objects & instrument housings */
  private applyWireframeMode(enabled: boolean): void {
    this.viewWireframe = Boolean(enabled);
    this.applyWireframeToSubtree(this.components?.group, this.viewWireframe);
    this.applyWireframeToSubtree(this.wires?.group, this.viewWireframe);
    this.applyWireframeToSubtree(this.breadboards?.group, this.viewWireframe);
    this.applyWireframeToSubtree(this.sceneObjects?.group, this.viewWireframe);
    this.applyWireframeToSubtree(this.rigol?.group, this.viewWireframe);
    this.applyWireframeToSubtree(this.benchInstruments?.group, this.viewWireframe);
    this.requestRender();
  }

  /** Render main 3D workbench scene + optional scissor-clipped CST 3D Axes triad overlay */
  private renderFrameWithOverlays(): void {
    if (!this.renderer || !this.scene || !this.camera) return;
    const renderer = this.renderer;
    const w = this.container
      ? Math.max(this.container.clientWidth, 1)
      : Math.max(renderer.domElement.clientWidth, 1);
    const h = this.container
      ? Math.max(this.container.clientHeight, 1)
      : Math.max(renderer.domElement.clientHeight, 1);

    this.components?.updateViBadgeDeoverlap(this.camera, w, h);

    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, w, h);
    renderer.render(this.scene, this.camera);

    let totalCalls = renderer.info.render.calls;
    let totalTris = renderer.info.render.triangles;

    if (
      this.viewShowAxes &&
      this.axesScene &&
      this.axesCamera &&
      this.axesRoot &&
      w >= 120 &&
      h >= 120
    ) {
      this.axesRoot.quaternion.copy(this.camera.quaternion).invert();
      this.axesRoot.updateMatrixWorld(true);

      const gizmoSize = w < 760 ? 76 : 96;
      const marginX = 12;
      const marginBottom = 38; // Clear of 32px BottomBar
      // Keep opposite PickedDevicesDock (right in FA RTL -> put gizmo bottom-left; left in EN LTR -> bottom-right)
      const isRtl = useStudioStore.getState().lang === 'fa';
      const gx = isRtl ? marginX : Math.max(marginX, w - gizmoSize - marginX);
      const gy = marginBottom;

      const prevAutoClear = renderer.autoClear;
      renderer.autoClear = false;
      renderer.clearDepth();
      renderer.setScissorTest(true);
      renderer.setViewport(gx, gy, gizmoSize, gizmoSize);
      renderer.setScissor(gx, gy, gizmoSize, gizmoSize);
      renderer.render(this.axesScene, this.axesCamera);
      totalCalls += renderer.info.render.calls;
      totalTris += renderer.info.render.triangles;
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, w, h);
      renderer.autoClear = prevAutoClear;
    }

    this.lastRenderDrawCalls = totalCalls;
    this.lastRenderTriangles = totalTris;
  }

  /** Apply or losslessly restore FLIR Ironbow thermal camera view across the entire workbench */
  private applyFlirView(enabled: boolean): void {
    const state = useStudioStore.getState();
    this.workbench?.setFlirBackdrop(enabled);
    this.components?.applySimulationTelemetry(state.simResult, enabled);

    if (!this.flirManager) return;
    if (enabled) {
      if (this.workbench) this.flirManager.applyToSubtree(this.workbench.group, 24.5, 0.14);
      if (this.breadboards) this.flirManager.applyToSubtree(this.breadboards.group, 27.0, 0.22);
      if (this.sceneObjects) this.flirManager.applyToSubtree(this.sceneObjects.group, 24.8, 0.18);
      if (this.wires) this.flirManager.applyToSubtree(this.wires.group, 28.5, 0.26);
      if (this.rigol) {
        this.flirManager.applyToSubtree(this.rigol.group, state.rigol.power ? 37.5 : 25.5, 0.26);
      }
      if (this.benchInstruments) {
        const warm = state.psu.power || state.acSource.power ? 36.5 : 26.0;
        this.flirManager.applyToSubtree(this.benchInstruments.group, warm, 0.26);
      }
    } else {
      this.flirManager.restoreAll();
    }
    this.requestRender();
  }

  /** Sync GPU 3D RF Wave Camera with active target filtering (selected component only by default, or all emitters) */
  private syncRfWaveVisualizerData(state: StudioStoreState): void {
    const selectedCompId = state.selection?.kind === 'component' ? state.selection.id : null;
    this.rfWaveViz?.syncFieldData(
      state.simResult.emFieldEmitters ?? [],
      state.simResult.emCouplingLinks ?? [],
      {
        scope: state.rfWaveScope,
        selectedComponentId: selectedCompId,
      }
    );
  }

  /** Toggle GPU 3D RF Wave Camera (EM / E / H fields) and dark anechoic navy backdrop */
  private applyRfWaveView(enabled: boolean, channel: RfWaveChannel): void {
    const state = useStudioStore.getState();
    this.workbench?.setRfWaveBackdrop(enabled);
    this.rfWaveViz?.setActive(enabled, channel);
    if (enabled) {
      this.syncRfWaveVisualizerData(state);
      this.simDirty = true;
      this.simAccum = 1;
    }
    this.requestRender();
  }

  /** Dispatch live MNA simulation step outputs to 3D components, burnout VFX, audio & bench instruments */
  private processSimulationResult(res: LiveSimulationResult, flirView: boolean): void {
    this.components?.applySimulationTelemetry(res, flirView);

    // 1. Trigger sparks + rising smoke plume + pop/sizzle foley for newly burned components!
    if (res.newlyBurnedIds.length > 0) {
      for (const cid of res.newlyBurnedIds) {
        const center = this.components?.getComponentWorldCenter(cid);
        if (center) {
          this.burnoutFx?.triggerBurnoutBurst(cid, center);
        }
      }
      this.audio?.playBurnoutPopSizzle();
      this.requestRender();
    }

    // 2. Highlight shorted wire nets in pulsing crimson & fire rate-limited short alarm beep!
    const state = useStudioStore.getState();
    const hasPowerShort = res.activePowerShorts.length > 0;
    const shortToggled = hasPowerShort !== this.prevPowerShortActive;
    if (hasPowerShort) {
      const shortedNetIds = new Set<string>();
      for (const alert of res.activePowerShorts) {
        for (const nid of alert.netIds) shortedNetIds.add(nid);
      }
      const shortedWireIds: string[] = [];
      for (const node of state.netlist.canonical.nodes) {
        if (shortedNetIds.has(node.netId)) {
          for (const wid of node.wireIds) shortedWireIds.push(wid);
        }
      }
      this.wires?.setPowerShortedWires(shortedWireIds);
      if (!this.prevPowerShortActive) {
        this.audio?.playShortCircuitAlarm();
      }
    } else if (this.prevPowerShortActive) {
      this.wires?.setPowerShortedWires([]);
    }
    this.prevPowerShortActive = hasPowerShort;
    if (shortToggled) {
      this.requestRender();
    }

    // 3. Multimeter continuity buzzer
    if (res.dmmTelemetry.continuityBeep) {
      this.audio?.playContinuityBeep();
    }

    // 4. Refresh live 3D PSU / AC Source / DMM hardware displays, static HC-SR04 beams & immediate RIGOL sync
    // Pause non-focused bench instrument CanvasTexture uploads during active orbit; flush cleanly on orbit end!
    if (this.isOrbitDragging) {
      const focusedCat = state.focusedInstrumentId
        ? state.instruments.find((i) => i.id === state.focusedInstrumentId)?.catalogId
        : null;
      if (focusedCat === 'inst-matrix-psu') {
        this.benchInstruments?.syncPsuHardware(state.psu);
      } else if (focusedCat === 'inst-aps-500x') {
        this.benchInstruments?.syncAcHardware(state.acSource);
      } else if (focusedCat === 'inst-rolls-mu118') {
        this.benchInstruments?.syncDmmHardware(state.multimeter);
      } else if (focusedCat === 'inst-rigol-dg1022z') {
        this.benchInstruments?.syncFuncGenHardware(state.funcGen);
      } else if (focusedCat === 'inst-rigol-dsa815') {
        this.benchInstruments?.syncSpectrumHardware(state.spectrumAnalyzer, res.spectrumTelemetry);
      } else if (focusedCat === 'inst-rf-field-meter') {
        this.benchInstruments?.syncRfFieldMeterHardware(state.rfFieldMeter, res.rfFieldMeterTelemetry);
      }
      this.pendingBenchInstrumentSync = true;
    } else {
      this.pendingBenchInstrumentSync = false;
      this.benchInstruments?.syncPsuHardware(state.psu);
      this.benchInstruments?.syncAcHardware(state.acSource);
      this.benchInstruments?.syncDmmHardware(state.multimeter);
      this.benchInstruments?.syncFuncGenHardware(state.funcGen);
      this.benchInstruments?.syncSpectrumHardware(state.spectrumAnalyzer, res.spectrumTelemetry);
      this.benchInstruments?.syncRfFieldMeterHardware(state.rfFieldMeter, res.rfFieldMeterTelemetry);
    }
    this.sceneObjects?.syncUltrasonicBeams(
      state.components,
      state.modules,
      state.sceneObjects,
      res,
      state.movingComponentId
    );
    if (state.rfWaveView) {
      this.rfWaveViz?.syncFieldData(res.emFieldEmitters ?? [], res.emCouplingLinks ?? [], {
        scope: state.rfWaveScope,
        selectedComponentId: state.selection?.kind === 'component' ? state.selection.id : null,
      });
      this.requestRender();
    }
    if (this.rigolImmediateRefreshPending) {
      this.rigolImmediateRefreshPending = false;
      this.rigol?.renderScopeScreen();
    }
  }

  /** Flush bench instrument screen uploads & watchdog shader recompiles deferred during active orbit */
  private flushDeferredPostOrbitWork(): void {
    if (this.pendingBenchInstrumentSync) {
      this.pendingBenchInstrumentSync = false;
      const st = useStudioStore.getState();
      this.benchInstruments?.syncPsuHardware(st.psu);
      this.benchInstruments?.syncAcHardware(st.acSource);
      this.benchInstruments?.syncDmmHardware(st.multimeter);
      this.benchInstruments?.syncFuncGenHardware(st.funcGen);
      this.benchInstruments?.syncSpectrumHardware(st.spectrumAnalyzer, st.simResult.spectrumTelemetry);
      this.benchInstruments?.syncRfFieldMeterHardware(st.rfFieldMeter, st.simResult.rfFieldMeterTelemetry);
      this.requestRender();
    }
    if (this.pendingQualityProfileApply) {
      this.pendingQualityProfileApply = false;
      this.applyQualityProfile();
      this.lastPerfStats = {
        ...this.lastPerfStats,
        effectiveTier: this.effectiveTier,
        pixelRatio: this.activePixelRatio,
      };
      this.callbacks.onPerfStats?.(this.getPerfStats());
    }
  }

  /** Detect whether any component is dynamically changing (thermal ramp, active short, or time-varying MCU firmware) */
  private isCircuitDynamicallyActive(state: StudioStoreState): boolean {
    return (
      this.lastSimHadThermalDelta ||
      (this.burnoutFx?.hasActiveEffects() ?? false) ||
      isWorkbenchCircuitDynamic(state)
    );
  }

  /** React cleanly to Zustand store transitions */
  private handleStoreChange(state: StudioStoreState): void {
    const prev = this.prevState;
    this.prevState = state;
    if (!prev) return;

    // Phase 10 FPS Fix: Telemetry write-backs inside stepSimulation() (thermal temps, PSU/AC/DMM actuals,
    // simResult) NEVER represent structural bench edits! processSimulationResult() handles them directly
    // right after stepSimulation() returns — preventing 60 Hz syncFromStore/shadow/RIGOL thrashing!
    if (this.isSteppingSim) {
      return;
    }

    if (state.theme !== prev.theme) {
      this.workbench?.setTheme(state.theme);
      if (state.flirView) {
        this.flirReapplyPending = true;
      }
      this.invalidateShadows();
    }

    if (state.flirView !== prev.flirView) {
      this.applyFlirView(state.flirView);
    }

    if (state.rfWaveView !== prev.rfWaveView || state.rfWaveChannel !== prev.rfWaveChannel) {
      this.applyRfWaveView(state.rfWaveView, state.rfWaveChannel);
    } else if (
      state.rfWaveView &&
      (state.rfWaveScope !== prev.rfWaveScope || state.selection !== prev.selection)
    ) {
      this.syncRfWaveVisualizerData(state);
      this.requestRender();
    }

    // Phase 45: Sync CST Studio Suite 2026 3D View Controls
    if (state.viewShowAxes !== prev.viewShowAxes) {
      this.viewShowAxes = state.viewShowAxes;
      this.requestRender();
    }
    if (state.lang !== prev.lang) {
      this.handleResize();
      this.requestRender();
      requestAnimationFrame(() => {
        if (!this.mounted) return;
        this.handleResize();
        this.requestRender();
      });
    }
    if (state.viewShowGrid !== prev.viewShowGrid) {
      this.viewShowGrid = state.viewShowGrid;
      this.workbench?.setGridVisible(state.viewShowGrid);
      this.requestRender();
    }
    if (state.viewShowBoundingBox !== prev.viewShowBoundingBox) {
      this.viewShowBoundingBox = state.viewShowBoundingBox;
      this.refreshBoundingBoxHelper();
      this.requestRender();
    }
    if (state.viewWireframe !== prev.viewWireframe) {
      this.applyWireframeMode(state.viewWireframe);
    }
    if (state.viewOrthographic !== prev.viewOrthographic) {
      this.setOrthographicMode(state.viewOrthographic);
    }
    if (state.viewMouseControl !== prev.viewMouseControl) {
      this.applyMouseControlMode(state.viewMouseControl);
    }

    const modulesChanged = state.modules !== prev.modules;
    const movingChanged = state.movingComponentId !== prev.movingComponentId;
    const componentsChanged =
      state.components !== prev.components ||
      movingChanged ||
      state.netlist !== prev.netlist;
    const wiresChanged = state.wires !== prev.wires;
    const instrumentsChanged = state.instruments !== prev.instruments;
    const sceneObjectsChanged = state.sceneObjects !== prev.sceneObjects;
    const isActiveSceneDrag = Boolean(this.sceneObjects?.isDragging());

    // Classify solid scene object changes cleanly (Phase 54 cursor flashlight is floating/non-solid):
    // - solidSceneObjectsStructureChanged: added, removed, or changed shape (creates/destroys meshes)
    // - changedSolidBoxes: union of old & new world AABBs of modified solid objects for exact O(N_wires) spatial overlap test
    let solidSceneObjectsChanged = false;
    let solidSceneObjectsStructureChanged = false;
    const changedSolidBoxes: Aabb3[] = [];
    if (sceneObjectsChanged) {
      const prevById = new Map(prev.sceneObjects.map((o) => [o.id, o]));
      const nextById = new Map(state.sceneObjects.map((o) => [o.id, o]));
      for (const o of state.sceneObjects) {
        const po = prevById.get(o.id);
        if (!po) {
          if (o.shape !== 'light-cursor') {
            solidSceneObjectsChanged = true;
            solidSceneObjectsStructureChanged = true;
            changedSolidBoxes.push(
              computeSceneObjectWorldBox(o.x, o.y, o.z, o.dimensionsM, o.rotationY, o.shape)
            );
          }
          continue;
        }
        if (o === po) continue;
        if (o.shape !== po.shape) {
          solidSceneObjectsChanged = true;
          solidSceneObjectsStructureChanged = true;
          if (po.shape !== 'light-cursor') {
            changedSolidBoxes.push(
              computeSceneObjectWorldBox(po.x, po.y, po.z, po.dimensionsM, po.rotationY, po.shape)
            );
          }
          if (o.shape !== 'light-cursor') {
            changedSolidBoxes.push(
              computeSceneObjectWorldBox(o.x, o.y, o.z, o.dimensionsM, o.rotationY, o.shape)
            );
          }
        } else if (o.shape !== 'light-cursor') {
          solidSceneObjectsChanged = true;
          const geomChanged =
            o.x !== po.x ||
            o.y !== po.y ||
            o.z !== po.z ||
            o.rotationY !== po.rotationY ||
            o.dimensionsM[0] !== po.dimensionsM[0] ||
            o.dimensionsM[1] !== po.dimensionsM[1] ||
            o.dimensionsM[2] !== po.dimensionsM[2];
          if (geomChanged) {
            changedSolidBoxes.push(
              computeSceneObjectWorldBox(po.x, po.y, po.z, po.dimensionsM, po.rotationY, po.shape),
              computeSceneObjectWorldBox(o.x, o.y, o.z, o.dimensionsM, o.rotationY, o.shape)
            );
          }
        }
      }
      for (const po of prev.sceneObjects) {
        if (!nextById.has(po.id) && po.shape !== 'light-cursor') {
          solidSceneObjectsChanged = true;
          solidSceneObjectsStructureChanged = true;
          changedSolidBoxes.push(
            computeSceneObjectWorldBox(po.x, po.y, po.z, po.dimensionsM, po.rotationY, po.shape)
          );
        }
      }
    }
    const rigolChanged = state.rigol !== prev.rigol;
    const benchStateChanged =
      state.psu !== prev.psu ||
      state.acSource !== prev.acSource ||
      state.multimeter !== prev.multimeter ||
      state.funcGen !== prev.funcGen ||
      state.spectrumAnalyzer !== prev.spectrumAnalyzer ||
      state.rfFieldMeter !== prev.rfFieldMeter;
    const structuralTopologyChanged =
      modulesChanged ||
      componentsChanged ||
      wiresChanged ||
      instrumentsChanged ||
      solidSceneObjectsStructureChanged ||
      movingChanged;

    // Detect atomic full-bench replacement (e.g. autoBuildLab / Load Project / New Project)
    const isAtomicBenchSwap =
      modulesChanged &&
      (instrumentsChanged || state.components !== prev.components || wiresChanged || sceneObjectsChanged);

    if (isAtomicBenchSwap) {
      // Clear every stale transient preview, hover highlight, power-short pulse & burnout VFX before syncing new lab!
      this.pendingHoverClient = null;
      this.pendingSceneObjectDragClient = null;
      this.pendingDragWireRebuild = false;
      this.prevPowerShortActive = false;
      this.breadboards?.hidePlacementGhost();
      this.breadboards?.setXRayState(null, null, []);
      this.components?.hideGhost();
      this.components?.setHoveredComponentId(null);
      this.components?.setHoveredComponentPin(null);
      this.components?.setAnchorComponentPin(null);
      this.components?.setHoveredUsbComponentId(null);
      this.sceneObjects?.hideGhost();
      this.sceneObjects?.setHoveredId(null);
      this.wires?.clearDraftPreview();
      this.wires?.updateProbePreview(null, null, 'hole', null);
      this.wires?.updateBenchLeadPreview(null, null, null);
      this.wires?.setHighlightedWires([], false);
      this.wires?.setPowerShortedWires([]);
      this.rigol?.hidePlacementGhost();
      this.rigol?.setHoveredControl(null, 0, 0);
      this.benchInstruments?.hidePlacementGhost();
      this.benchInstruments?.setHoveredControl(null, 0, 0);
      this.syncCollisionFeedback(null);
      this.emitRigolHover(null);
      this.burnoutFx?.clearAllEffects();
      this.prevComponentTemps.clear();
      this.lastSimHadThermalDelta = true;
      // Ignore initial shader-compile spikes right after an atomic lab/project swap
      this.perfSmoothedRenderMs = 0;
      this.postSwapWarmupRenders = 2;
      this.slowPerfWindowStreak = 0;
    }

    // 1. Breadboard modules first (provides hole coordinates for components, wires & probes)
    if (modulesChanged) {
      this.breadboards?.syncFromStore(state.modules, !isAtomicBenchSwap);
      this.simDirty = true;
      if (state.flirView) this.flirReapplyPending = true;
      this.invalidateShadows();
    }

    // 2. Instruments before probes/leads so newly placed RIGOL/PSU/AC/DMM anchors exist immediately
    if (instrumentsChanged) {
      this.rigol?.syncFromStore(state.instruments, !isAtomicBenchSwap);
      this.benchInstruments?.syncFromStore(state.instruments, !isAtomicBenchSwap);
      this.simDirty = true;
      if (state.flirView) this.flirReapplyPending = true;
      this.invalidateShadows();
    }

    // 2b. First-class 3D physical Scene Objects (Cube, Cuboid, Sphere, Cylinder, Wall, Candle & Cursor Light)
    if (sceneObjectsChanged) {
      const sceneShadowChanged = this.sceneObjects?.syncFromStore(
        state.sceneObjects,
        state.selection?.kind === 'scene-object' ? state.selection.id : null,
        !isAtomicBenchSwap
      );
      if (!isActiveSceneDrag) {
        this.simDirty = true;
      }
      if (sceneShadowChanged) {
        if (state.flirView && solidSceneObjectsStructureChanged) {
          this.flirReapplyPending = true;
        }
        if (!isActiveSceneDrag) {
          this.invalidateShadows();
        }
      }
    }

    // 3. Components (single pass even when both modules & components changed atomically!)
    if (componentsChanged || modulesChanged) {
      if (state.components !== prev.components && !isAtomicBenchSwap) {
        if (state.components.length === 0) {
          this.burnoutFx?.clearAllEffects();
        } else {
          const nextById = new Map(state.components.map((c) => [c.id, c]));
          let keptAnyPrev = false;
          for (const prevComp of prev.components) {
            const cur = nextById.get(prevComp.id);
            if (!cur || (prevComp.burnedOut && !cur.burnedOut)) {
              this.burnoutFx?.clearComponentEffect(prevComp.id);
            } else {
              keptAnyPrev = true;
            }
          }
          if (!keptAnyPrev && prev.components.length > 0) {
            this.burnoutFx?.clearAllEffects();
          }
        }
        this.simDirty = true;
      }

      this.components?.syncFromStore(
        state.components,
        state.modules,
        state.components !== prev.components && !isAtomicBenchSwap
      );
      this.breadboards?.rebuildXRayInstances();
      this.invalidateShadows();
    }

    // 4. Instrument hardware displays/knobs/LEDs & probe/lead cables BEFORE wires so routed flat wires
    //    always see up-to-date vertical probe needle obstacles on frame 0!
    const rigolProbeTargetsChanged =
      rigolChanged &&
      ([1, 2, 3, 4] as const).some(
        (ch) => state.rigol.channels[ch].probeTarget !== prev.rigol.channels[ch].probeTarget
      );
    if (rigolChanged) {
      this.rigol?.syncHardwareFromRigolState(state.rigol);
      this.requestRender();
      if (rigolProbeTargetsChanged) {
        this.invalidateShadows();
      }
    }

    const benchLeadTargetsChanged =
      benchStateChanged &&
      (state.psu.posTarget !== prev.psu.posTarget ||
        state.psu.negTarget !== prev.psu.negTarget ||
        state.psu.ch2PosTarget !== prev.psu.ch2PosTarget ||
        state.psu.ch2NegTarget !== prev.psu.ch2NegTarget ||
        state.acSource.hotTarget !== prev.acSource.hotTarget ||
        state.acSource.neutralTarget !== prev.acSource.neutralTarget ||
        state.multimeter.redTarget !== prev.multimeter.redTarget ||
        state.multimeter.blackTarget !== prev.multimeter.blackTarget ||
        state.funcGen.ch1.target !== prev.funcGen.ch1.target ||
        state.funcGen.ch1.gndTarget !== prev.funcGen.ch1.gndTarget ||
        state.funcGen.ch2.target !== prev.funcGen.ch2.target ||
        state.funcGen.ch2.gndTarget !== prev.funcGen.ch2.gndTarget ||
        state.spectrumAnalyzer.rfInTarget !== prev.spectrumAnalyzer.rfInTarget ||
        state.spectrumAnalyzer.tgOutTarget !== prev.spectrumAnalyzer.tgOutTarget);

    if (benchStateChanged) {
      if (state.psu !== prev.psu) this.benchInstruments?.syncPsuHardware(state.psu);
      if (state.acSource !== prev.acSource) this.benchInstruments?.syncAcHardware(state.acSource);
      if (state.multimeter !== prev.multimeter) this.benchInstruments?.syncDmmHardware(state.multimeter);
      if (state.funcGen !== prev.funcGen) this.benchInstruments?.syncFuncGenHardware(state.funcGen);
      if (state.spectrumAnalyzer !== prev.spectrumAnalyzer) {
        this.benchInstruments?.syncSpectrumHardware(state.spectrumAnalyzer, state.simResult.spectrumTelemetry);
      }
      if (state.rfFieldMeter !== prev.rfFieldMeter) {
        this.benchInstruments?.syncRfFieldMeterHardware(state.rfFieldMeter, state.simResult.rfFieldMeterTelemetry);
      }
      // Mark simDirty when setpoints/output/targets/DMM controls changed (not just actual telemetry write-back!)
      const userChangedBench =
        benchLeadTargetsChanged ||
        state.funcGen !== prev.funcGen ||
        state.spectrumAnalyzer !== prev.spectrumAnalyzer ||
        state.rfFieldMeter.power !== prev.rfFieldMeter.power ||
        state.rfFieldMeter.mode !== prev.rfFieldMeter.mode ||
        state.rfFieldMeter.peakHold !== prev.rfFieldMeter.peakHold ||
        state.rfFieldMeter.unitPreset !== prev.rfFieldMeter.unitPreset ||
        state.psu.power !== prev.psu.power ||
        state.psu.outputEnabled !== prev.psu.outputEnabled ||
        state.psu.ch1V !== prev.psu.ch1V ||
        state.psu.ch1ILim !== prev.psu.ch1ILim ||
        state.psu.ch2V !== prev.psu.ch2V ||
        state.psu.ch2ILim !== prev.psu.ch2ILim ||
        state.acSource.power !== prev.acSource.power ||
        state.acSource.outputEnabled !== prev.acSource.outputEnabled ||
        state.acSource.vrms !== prev.acSource.vrms ||
        state.acSource.freqHz !== prev.acSource.freqHz ||
        state.acSource.waveform !== prev.acSource.waveform ||
        state.acSource.currentLimitA !== prev.acSource.currentLimitA ||
        state.multimeter.power !== prev.multimeter.power ||
        state.multimeter.mode !== prev.multimeter.mode ||
        state.multimeter.hold !== prev.multimeter.hold ||
        state.multimeter.backlightOn !== prev.multimeter.backlightOn ||
        state.multimeter.relActive !== prev.multimeter.relActive ||
        state.multimeter.minMaxMode !== prev.multimeter.minMaxMode ||
        state.multimeter.autoRange !== prev.multimeter.autoRange;
      if (userChangedBench) {
        this.simDirty = true;
        const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const isRapidKnobScrub =
          Boolean(this.benchInstruments?.isDraggingKnob()) ||
          (!benchLeadTargetsChanged &&
            state.psu.power === prev.psu.power &&
            state.psu.outputEnabled === prev.psu.outputEnabled &&
            state.acSource.power === prev.acSource.power &&
            state.acSource.outputEnabled === prev.acSource.outputEnabled &&
            nowMs - this.lastBenchScrubMs < 110);
        this.lastBenchScrubMs = nowMs;
        if (!isRapidKnobScrub) {
          this.simAccum = 1;
          this.rigolImmediateRefreshPending = true;
        }
        this.requestRender();
      }
      if (benchLeadTargetsChanged) {
        this.invalidateShadows();
      }
    }

    if (modulesChanged || instrumentsChanged || rigolProbeTargetsChanged || componentsChanged) {
      this.wires?.syncRigolProbes(
        state.rigol,
        state.modules,
        this.rigol?.getPrimaryProbeAnchors() ?? null
      );
    }

    if (modulesChanged || instrumentsChanged || benchLeadTargetsChanged || componentsChanged) {
      this.wires?.syncBenchLeads(
        state.psu,
        state.acSource,
        state.multimeter,
        state.modules,
        this.benchInstruments?.getLeadAnchors() ?? null,
        state.funcGen,
        state.spectrumAnalyzer
      );
    }

    // 5. Jumper wires (re-sync whenever ANY obstacle class or probe target moves/rotates/adds —
    //    skipping wire re-solves completely when a moved scene object stays clear of every wire/cable!)
    const solidSceneObjectsAffectWires =
      solidSceneObjectsChanged &&
      changedSolidBoxes.length > 0 &&
      (this.wires?.doesAnyBoxOverlapWiresOrCables(changedSolidBoxes, 0.012) ?? false);
    const nowWireMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    let shouldRebuildWiresForSolidScene = solidSceneObjectsAffectWires;
    if (solidSceneObjectsAffectWires && isActiveSceneDrag) {
      if (nowWireMs - this.lastSceneDragWireMs >= 80) {
        this.lastSceneDragWireMs = nowWireMs;
        this.pendingDragWireRebuild = false;
      } else {
        shouldRebuildWiresForSolidScene = false;
        this.pendingDragWireRebuild = true;
      }
    }

    const obstaclesChanged =
      modulesChanged ||
      componentsChanged ||
      instrumentsChanged ||
      shouldRebuildWiresForSolidScene ||
      rigolProbeTargetsChanged ||
      benchLeadTargetsChanged;
    if (wiresChanged || obstaclesChanged) {
      if (obstaclesChanged && !wiresChanged && !isAtomicBenchSwap) {
        this.wires?.invalidateFlatRoutesAndCables(state.wires, state.modules);
      } else {
        this.wires?.syncWiresFromStore(
          state.wires,
          state.modules,
          wiresChanged && !isAtomicBenchSwap
        );
      }
      if (wiresChanged) {
        this.simDirty = true;
        if (state.flirView) this.flirReapplyPending = true;
      }
      this.invalidateShadows();
    }

    if (
      structuralTopologyChanged ||
      shouldRebuildWiresForSolidScene ||
      rigolProbeTargetsChanged ||
      benchLeadTargetsChanged
    ) {
      this.wires?.resolveGlobalCableCollisions();
    }

    if (isAtomicBenchSwap) {
      this.wires?.rebuildSelectedHandles();
      this.audio?.playDovetailSnap();
    }

    // Phase 8: Instant same-frame 3D visual, LED, LCD/OLED, bench instrument & RIGOL refresh on ANY
    // component lift/delete/move/rewire/topology change (even when simulationRunning === false or bench is empty!)
    if (structuralTopologyChanged) {
      this.simDirty = true;
      this.simAccum = 1; // Step simulation immediately on the very next frame!
      this.rigolImmediateRefreshPending = true;
      this.processSimulationResult(state.simResult, state.flirView);
      this.rigol?.renderScopeScreen();
      // If store mutation did not yet synchronously recompute simResult, keep immediate RIGOL refresh armed for next sim tick
      if (state.simResult === prev.simResult) {
        this.rigolImmediateRefreshPending = true;
      }
      if (this.viewWireframe) {
        this.applyWireframeMode(true);
      }
      if (this.viewShowBoundingBox) {
        this.refreshBoundingBoxHelper();
      }
      this.requestRender();
    } else if (solidSceneObjectsChanged) {
      // Pose/dimension/appearance update on existing solid scene object(s) without changing circuit topology:
      // - During active 60 FPS ESD-mat slide-drag, scheduleSceneObjectDragUpdates() handles live 60 FPS
      //   ultrasonic beam tracking, 30 Hz MNA/Arduino physics, and adaptive 60/30 Hz shadows with ZERO stutter!
      // - Outside active drag (context-menu move/resize/rotate, Undo/Redo, light toggle), refresh immediately.
      if (shouldRebuildWiresForSolidScene && this.viewWireframe) {
        this.applyWireframeToSubtree(this.wires?.group, true);
      }
      if (!isActiveSceneDrag) {
        this.simDirty = true;
        this.simAccum = 1;
        this.rigolImmediateRefreshPending = true;
        if (state.simResult !== prev.simResult && !this.isSteppingSim) {
          this.processSimulationResult(state.simResult, state.flirView);
        } else {
          this.sceneObjects?.syncUltrasonicBeams(
            state.components,
            state.modules,
            state.sceneObjects,
            state.simResult,
            state.movingComponentId
          );
        }
      }
      if (this.viewShowBoundingBox) {
        this.refreshBoundingBoxHelper();
      }
      this.requestRender();
    } else if (state.simResult !== prev.simResult && !this.isSteppingSim) {
      this.rigolImmediateRefreshPending = true;
      this.processSimulationResult(state.simResult, state.flirView);
      this.requestRender();
    }

    if (state.globalFidelity !== prev.globalFidelity || state.simulationRunning !== prev.simulationRunning) {
      this.simDirty = true;
      this.simAccum = 1;
    }

    if (state.selection !== prev.selection) {
      this.breadboards?.refreshSelectionOutline();
      this.components?.setSelectedComponentId(
        state.selection?.kind === 'component' ? state.selection.id : null
      );
      this.sceneObjects?.setSelectedId(
        state.selection?.kind === 'scene-object' ? state.selection.id : null
      );
      this.wires?.rebuildSelectedHandles();
      if (this.viewShowBoundingBox) {
        this.refreshBoundingBoxHelper();
      }
      this.requestRender();
    }

    if (state.showPins !== prev.showPins) {
      this.components?.refreshLabelVisibility();
      this.requestRender();
    }

    if (state.showViOverlay !== prev.showViOverlay) {
      this.components?.setShowViOverlay(state.showViOverlay);
      this.components?.applySimulationTelemetry(state.simResult, state.flirView);
      this.requestRender();
    }

    if (state.placementRotationDeg !== this.lastRotationDeg) {
      this.lastRotationDeg = state.placementRotationDeg;
      this.audio?.playDetentTick();
      this.refreshActivePreviewFromLastPointer();
      this.requestRender();
    }

    if (
      state.activeTool !== prev.activeTool ||
      state.placingCatalogId !== prev.placingCatalogId ||
      state.movingBenchEntity !== prev.movingBenchEntity ||
      state.twoPinDraft !== prev.twoPinDraft ||
      state.wireDraft !== prev.wireDraft ||
      state.wireStyle !== prev.wireStyle ||
      state.wireColor !== prev.wireColor ||
      state.probeChannelToConnect !== prev.probeChannelToConnect ||
      state.activeLeadConnect !== prev.activeLeadConnect
    ) {
      if (state.activeTool !== 'place' && !state.movingBenchEntity) {
        this.breadboards?.hidePlacementGhost();
        this.rigol?.hidePlacementGhost();
        this.benchInstruments?.hidePlacementGhost();
        this.sceneObjects?.hideGhost();
        if (!state.movingComponentId) {
          this.components?.hideGhost();
          this.syncCollisionFeedback(null);
        }
      }
      if (state.activeTool !== 'wire' || !state.wireDraft) {
        this.wires?.clearDraftPreview();
        this.components?.setAnchorComponentPin(null);
      }
      if (state.activeTool !== 'wire' && state.activeTool !== 'probe') {
        this.components?.setHoveredComponentPin(null);
      }
      if (state.activeTool !== 'select') {
        this.sceneObjects?.setHoveredId(null);
        this.components?.setHoveredUsbComponentId(null);
      }
      if (state.activeTool !== 'probe') {
        this.wires?.updateProbePreview(null, null, 'hole', null);
        this.wires?.updateBenchLeadPreview(null, null, null);
      }
      this.refreshActivePreviewFromLastPointer();
      this.requestRender();
    }

    if (state.focusedInstrumentId !== prev.focusedInstrumentId) {
      if (!state.focusedInstrumentId) {
        this.rigolViewMode = 'panel';
      }
      if (!state.focusedInstrumentId && this.cameraLocked) {
        this.cameraLocked = false;
        if (this.controls) this.controls.enabled = true;
      }
    }

    if (state.cameraCommand && state.cameraCommand.seq !== this.lastCameraSeq) {
      this.lastCameraSeq = state.cameraCommand.seq;
      this.flyTo(
        state.cameraCommand.preset,
        state.cameraCommand.targetId,
        state.cameraCommand.targetPos
      );
    }
  }

  private updateRaycasterFromClient(clientX: number, clientY: number): boolean {
    if (!this.renderer || !this.camera) return false;
    const rect = this.canvasRect ?? this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    return true;
  }

  private setCursor(cursor: string): void {
    let effective = cursor;
    if (this.spacePanActive) {
      effective = (this.heldMouseButtonsMask & 1) !== 0 ? 'grabbing' : 'grab';
    } else if (cursor === 'default') {
      if (this.viewMouseControl === 'pan') {
        effective = (this.heldMouseButtonsMask & 1) !== 0 ? 'grabbing' : 'grab';
      } else if (this.viewMouseControl === 'zoom') {
        effective = 'zoom-in';
      }
    }
    if (this.renderer && this.renderer.domElement.style.cursor !== effective) {
      this.renderer.domElement.style.cursor = effective;
    }
  }

  private emitRigolHover(overlay: RigolHoverOverlay | null): void {
    const nextId = overlay ? `${overlay.instrumentId}:${overlay.controlId}` : null;
    if (nextId !== this.lastRigolHoverId || overlay !== null) {
      this.lastRigolHoverId = nextId;
      this.callbacks.onRigolHover?.(overlay);
    }
  }

  private updateStoreHoverIfChanged(info: HoverInfo | null): void {
    const sig = info
      ? `${info.holeKey}|${info.netId ?? ''}|${info.wireId ?? ''}|${info.componentId ?? ''}`
      : '';
    if (sig === this.lastHoverSig) return;
    this.lastHoverSig = sig;
    useStudioStore.getState().setHoverInfo(info);
  }

  /** Sync 3D Red Collision Bounding Boxes + dirty-guarded HUD collision warning banner */
  private syncCollisionFeedback(col: WorkbenchCollisionResult | null | undefined): void {
    if (col && col.blocked) {
      if (this.collisionViz?.showCollision(col.candidateBox, col.hits.map((h) => h.box))) {
        this.requestRender();
      }
      const sig = `${col.reasonFa}|${col.reasonEn}`;
      if (sig !== this.lastCollisionWarningSig) {
        this.lastCollisionWarningSig = sig;
        useStudioStore.getState().setCollisionWarning({
          textFa: col.reasonFa,
          textEn: col.reasonEn,
        });
      }
      return;
    }

    if (this.collisionViz?.clear()) {
      this.requestRender();
    }
    if (this.lastCollisionWarningSig !== '') {
      this.lastCollisionWarningSig = '';
      useStudioStore.getState().setCollisionWarning(null);
    }
  }

  private refreshActivePreviewFromLastPointer(): void {
    if (!this.renderer) return;
    if (this.lastPointerClient.x === 0 && this.lastPointerClient.y === 0) return;
    this.pendingHoverClient = { x: this.lastPointerClient.x, y: this.lastPointerClient.y };
  }

  // ==================== POINTER & WHEEL INTERACTION ====================

  private readonly onPointerMove = (e: PointerEvent): void => {
    this.isPointerOverCanvas = true;
    this.lastPointerClient = { x: e.clientX, y: e.clientY };

    if (this.spacePanActive) {
      this.setCursor((this.heldMouseButtonsMask & 1) !== 0 ? 'grabbing' : 'grab');
      return;
    }

    // 1. Active DAW vertical drag on a RIGOL or Bench Instrument knob/dial!
    if (this.rigol?.isDraggingKnob()) {
      this.rigol.moveKnobDrag(e.clientX, e.clientY);
      this.setCursor('ns-resize');
      this.requestRender();
      return;
    }
    if (this.benchInstruments?.isDraggingKnob()) {
      this.benchInstruments.moveKnobDrag(e.clientX, e.clientY);
      this.setCursor('ns-resize');
      this.requestRender();
      return;
    }
    if (this.components?.isDraggingPot()) {
      this.components.movePotDrag(e.clientX, e.clientY);
      this.setCursor('ns-resize');
      this.requestRender();
      return;
    }

    // 1b. Active direct 3D slide-drag on a physical Scene Object on the ESD mat
    // Coalesce high-rate (125–1000 Hz) raw pointermove events to ONCE per animation frame (0 quality loss!)
    if (this.sceneObjects?.isDragging()) {
      this.pendingSceneObjectDragClient = { x: e.clientX, y: e.clientY };
      this.requestRender();
      return;
    }

    // 2. Active drag on a CRUMB routed wire 3D corner handle!
    if (this.wires?.isDraggingHandle()) {
      if (this.updateRaycasterFromClient(e.clientX, e.clientY)) {
        const cfg = getBreadboardConfig();
        this.boardPlane.constant = -cfg.topSurfaceY;
        const pt = this.raycaster.ray.intersectPlane(this.boardPlane, this.scratchVec);
        if (pt) {
          this.wires.updateHandleDrag(pt.x, pt.z);
          this.invalidateShadows();
        }
      }
      this.setCursor('grabbing');
      this.requestRender();
      return;
    }

    // 3. Skip hover raycasting completely while OrbitControls is orbiting/panning!
    if (this.isOrbitDragging || e.buttons !== 0) {
      return;
    }

    // 3b. Phase 54: Live zero-allocation mouse tracking for active cursor-following optical flashlight
    const moveState = useStudioStore.getState();
    if (
      moveState.activeTool !== 'place' &&
      !moveState.focusedInstrumentId &&
      moveState.sceneObjects.length > 0
    ) {
      const cursorLight = moveState.sceneObjects.find(
        (o) => o.shape === 'light-cursor' && o.lightFollowCursor
      );
      if (cursorLight && this.updateRaycasterFromClient(e.clientX, e.clientY)) {
        const hit = this.raycaster.ray.intersectPlane(
          this.cursorLightPlane,
          this.cursorLightHitPt
        );
        if (hit) {
          this.sceneObjects?.setCursorLightPoseLive(cursorLight.id, hit.x, hit.z);
          this.requestRender();
          this.pendingCursorLightPose = { id: cursorLight.id, x: hit.x, z: hit.z };
          const nowMs = performance.now();
          if (nowMs - this.lastCursorLightSyncMs >= 28) {
            this.lastCursorLightSyncMs = nowMs;
            this.pendingCursorLightPose = null;
            moveState.setSceneObjectPoseLive(cursorLight.id, hit.x, hit.z);
            this.simDirty = true;
            this.simAccum = 1;
            this.rigolImmediateRefreshPending = true;
          } else {
            if (this.cursorLightFlushTimer !== null) window.clearTimeout(this.cursorLightFlushTimer);
            this.cursorLightFlushTimer = window.setTimeout(() => {
              this.cursorLightFlushTimer = null;
              const pending = this.pendingCursorLightPose;
              if (!pending || !this.mounted) return;
              this.pendingCursorLightPose = null;
              this.lastCursorLightSyncMs = performance.now();
              useStudioStore.getState().setSceneObjectPoseLive(pending.id, pending.x, pending.z);
              this.simDirty = true;
              this.simAccum = 1;
              this.rigolImmediateRefreshPending = true;
            }, 35);
          }
        }
      }
    }

    // 4. Coalesce hover work to at most ONCE per animation frame!
    this.pendingHoverClient = { x: e.clientX, y: e.clientY };
  };

  /** Process coalesced 3D physical Scene Object ESD-mat slide-drag at most ONCE per animation frame */
  private processSceneObjectDragAt(clientX: number, clientY: number): void {
    if (!this.sceneObjects?.isDragging()) return;
    let dragBlocked = false;
    if (this.updateRaycasterFromClient(clientX, clientY)) {
      const pt = this.raycaster.ray.intersectPlane(this.groundPlane, this.scratchVec);
      if (pt) {
        const res = this.sceneObjects.moveDrag(pt);
        this.syncCollisionFeedback(res?.collision);
        dragBlocked = Boolean(res && !res.valid);
        if (res?.moved) {
          this.scheduleSceneObjectDragUpdates();
        }
      }
    }
    this.setCursor(dragBlocked ? 'not-allowed' : 'grabbing');
    this.requestRender();
  }

  /**
   * Zero-quality-loss live feedback while dragging a solid 3D Scene Object:
   * - 60 FPS ultrasonic beam sightline & distance badge (0.02 ms analytical raycast; GPU canvas upload ONLY when 0.1 cm text changes)
   * - 30 Hz live MNA/Arduino/LDR physics (20 Hz on 25+ component benches) — nearly 2× faster than normal 16 Hz dynamic cadence!
   * - Adaptive shadow map cadence: full 60 Hz on fast GPUs, smooth 30 Hz on iGPUs / >9 ms frames (contact shadow ALWAYS 60 FPS!)
   */
  private scheduleSceneObjectDragUpdates(): void {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const st = useStudioStore.getState();

    this.sceneObjects?.syncUltrasonicBeams(
      st.components,
      st.modules,
      st.sceneObjects,
      st.simResult,
      st.movingComponentId
    );

    const simCooldownMs = st.components.length >= 25 ? 50 : 33;
    if (nowMs - this.lastSceneDragSimMs >= simCooldownMs) {
      this.lastSceneDragSimMs = nowMs;
      this.simDirty = true;
      this.simAccum = 1;
      this.rigolImmediateRefreshPending = true;
    }

    const shadowCooldownMs =
      this.isLowPowerGpu || this.perfSmoothedRenderMs > 9 ? 33 : 0;
    if (shadowCooldownMs === 0 || nowMs - this.lastSceneDragShadowMs >= shadowCooldownMs) {
      this.lastSceneDragShadowMs = nowMs;
      this.invalidateShadows();
    } else {
      this.needsRender = true;
    }
  }

  private processHoverAt(clientX: number, clientY: number): void {
    if (!this.updateRaycasterFromClient(clientX, clientY)) return;
    // Hovering updates ghosts, X-Ray rings, knob highlight rings, or probe previews -> ensure next frame draws!
    this.requestRender();
    const state = useStudioStore.getState();

    // Check RIGOL interactive knobs, buttons, BNC jacks & 1 kHz CAL lug first (Box3-culled!)
    const rigolHit = this.rigol?.raycastInteractive(this.raycaster) ?? null;
    if (rigolHit) {
      this.benchInstruments?.setHoveredControl(null, clientX, clientY);
      const overlay = this.rigol!.setHoveredControl(
        rigolHit,
        clientX,
        clientY,
        this.pointerNdc.x,
        this.camera
      );
      this.emitRigolHover(overlay);

      if (state.activeTool === 'probe' && rigolHit.controlType === 'cal-lug') {
        const anchors = this.rigol?.getPrimaryProbeAnchors() ?? null;
        const calPos = anchors?.getCalLugWorldPosition() ?? null;
        this.wires?.updateBenchLeadPreview(null, null, null);
        this.wires?.updateProbePreview(state.probeChannelToConnect, calPos, 'cal-lug', anchors);
        this.setCursor('crosshair');
        return;
      }

      if (state.activeTool !== 'place') {
        this.setCursor('pointer');
        return;
      }
    }

    // Check Phase 2 Bench Instruments (PSU, AC Source, Multimeter) interactive knobs, dial, buttons & binding posts!
    const benchHit =
      !rigolHit && state.activeTool !== 'place'
        ? (this.benchInstruments?.raycastInteractive(this.raycaster) ?? null)
        : null;
    if (benchHit) {
      this.rigol?.setHoveredControl(null, clientX, clientY);
      const overlay = this.benchInstruments!.setHoveredControl(
        benchHit,
        clientX,
        clientY,
        this.pointerNdc.x,
        this.camera
      );
      this.emitRigolHover(overlay);
      this.setCursor('pointer');
      return;
    }

    // After first focus zoom onto RIGOL, hovering the 3D LCD screen cues 1-click Screen Zoom / Return
    const rigolScreenHoverId =
      !rigolHit &&
      !benchHit &&
      state.activeTool !== 'place' &&
      state.focusedInstrumentId !== null &&
      this.rigol?.hasInstrument(state.focusedInstrumentId)
        ? (this.rigol?.raycastScreenId(this.raycaster) ?? null)
        : null;
    if (rigolScreenHoverId && rigolScreenHoverId === state.focusedInstrumentId) {
      this.rigol?.setHoveredControl(null, clientX, clientY);
      this.benchInstruments?.setHoveredControl(null, clientX, clientY);
      const isScreenZoomed = this.rigolViewMode === 'screen';
      this.emitRigolHover({
        instrumentId: rigolScreenHoverId,
        controlId: 'Screen_Display',
        controlType: 'button',
        titleEn: isScreenZoomed ? 'RIGOL LCD (Screen View)' : 'RIGOL LCD Screen',
        titleFa: isScreenZoomed ? 'صفحه‌نمایش RIGOL (زوم‌شده)' : 'صفحه‌نمایش RIGOL',
        hintEn: isScreenZoomed
          ? 'Click screen to return to Front Panel'
          : 'Click once on screen to zoom in',
        hintFa: isScreenZoomed
          ? 'کلیک روی صفحه: بازگشت به نمای پنل جلو'
          : 'یک کلیک روی صفحه: زوم مستقیم روی صفحه‌نمایش',
        clientX,
        clientY,
      });
      this.setCursor(isScreenZoomed ? 'zoom-out' : 'zoom-in');
      return;
    }

    const isCompHover =
      this.lastRigolHoverId !== null &&
      (this.lastRigolHoverId.endsWith(':Pot_Shaft') ||
        this.lastRigolHoverId.endsWith(':Switch_Cap') ||
        this.lastRigolHoverId.endsWith(':Slide_Switch') ||
        this.lastRigolHoverId.includes(':DIP_Lever_') ||
        this.lastRigolHoverId.endsWith(':SceneObject') ||
        this.lastRigolHoverId.endsWith(':USB_Plug_Connected') ||
        this.lastRigolHoverId.endsWith(':USB_Port_Unplugged') ||
        this.lastRigolHoverId.includes(':Btn_'));
    if (
      !rigolHit &&
      !benchHit &&
      this.lastRigolHoverId !== null &&
      (!isCompHover || state.activeTool !== 'select' || state.movingComponentId !== null || state.movingBenchEntity !== null)
    ) {
      this.rigol?.setHoveredControl(null, clientX, clientY);
      this.benchInstruments?.setHoveredControl(null, clientX, clientY);
      this.emitRigolHover(null);
    }

    // Sub-millimeter mathematical breadboard hole pick + bench-placed IoT component socket/pin pick
    const holePick = this.breadboards?.pickHoleFromRay(this.raycaster.ray) ?? null;
    const holeEp: WireEndpoint | null = holePick
      ? { boardId: holePick.module.id, holeId: holePick.hole.holeId }
      : null;

    // --- PLACEMENT MODE ---
    if (state.activeTool === 'place' && state.placingCatalogId) {
      this.components?.setHoveredComponentPin(null);
      this.components?.setAnchorComponentPin(null);
      const device = getCatalogDevice(state.placingCatalogId);
      if (device?.placementMode === 'scene-object' && isSceneObjectCatalogId(device.id)) {
        this.breadboards?.hidePlacementGhost();
        this.components?.hideGhost();
        this.rigol?.hidePlacementGhost();
        this.benchInstruments?.hidePlacementGhost();
        const pt = this.breadboards?.pickWorkbenchPoint(this.raycaster.ray) ?? null;
        const pose = pt
          ? (this.sceneObjects?.updatePlacementGhost(device.id, pt.x, pt.z, state.placementRotationDeg) ?? null)
          : null;
        if (!pt) {
          this.sceneObjects?.hideGhost();
        }
        this.syncCollisionFeedback(pose?.collision);
        this.breadboards?.setXRayState(null, null, []);
        this.updateEndpointHoverInfo(null, null, null, null);
        this.setCursor(!pose ? 'default' : pose.valid ? 'crosshair' : 'not-allowed');
        return;
      }

      this.sceneObjects?.hideGhost();
      if (device?.placementMode === 'bench-module') {
        this.components?.hideGhost();
        this.rigol?.hidePlacementGhost();
        this.benchInstruments?.hidePlacementGhost();
        const snap = this.breadboards?.updatePlacementGhost(
          device.id as BenchModuleKind,
          this.raycaster.ray,
          state.placementRotationDeg
        );
        this.syncCollisionFeedback(snap?.collision);
        this.setCursor(!snap ? 'default' : snap.valid ? 'crosshair' : 'not-allowed');
        return;
      }

      if (device?.placementMode === 'instrument') {
        this.breadboards?.hidePlacementGhost();
        this.components?.hideGhost();
        const pt = this.breadboards?.pickWorkbenchPoint(this.raycaster.ray, 'desk') ?? null;
        const pose = isPhase2BenchInstrument(device.id)
          ? (this.rigol?.hidePlacementGhost(),
            this.benchInstruments?.updatePlacementGhost(device.id, pt, state.placementRotationDeg))
          : (this.benchInstruments?.hidePlacementGhost(),
            this.rigol?.updatePlacementGhost(true, pt, state.placementRotationDeg));
        this.syncCollisionFeedback(pose?.collision);
        this.setCursor(!pose ? 'default' : pose.valid ? 'crosshair' : 'not-allowed');
        return;
      }

      if (device?.placementMode === 'bench-component') {
        this.breadboards?.hidePlacementGhost();
        this.rigol?.hidePlacementGhost();
        this.benchInstruments?.hidePlacementGhost();
        const pt = this.breadboards?.pickWorkbenchPoint(this.raycaster.ray) ?? null;
        const pose = this.components?.updateBenchPlacementGhost(
          device.id,
          pt,
          state.placementRotationDeg
        );
        this.syncCollisionFeedback(pose?.collision);
        this.breadboards?.setXRayState(null, null, []);
        this.updateEndpointHoverInfo(null, null, null, null);
        this.setCursor(pose?.valid ? 'crosshair' : 'not-allowed');
        return;
      }

      if (device?.placementMode === 'two-pin-stretch') {
        this.breadboards?.hidePlacementGhost();
        this.rigol?.hidePlacementGhost();
        this.benchInstruments?.hidePlacementGhost();
        const prevHover = state.twoPinDraft?.hoverHole;
        const changed =
          prevHover?.boardId !== holeEp?.boardId || prevHover?.holeId !== holeEp?.holeId;
        if (changed) {
          useStudioStore.getState().updateTwoPinHover(holeEp);
        }

        const res = this.components?.updatePlacementGhost(device.id, holeEp, {
          pin1: state.twoPinDraft?.pin1 ?? null,
          rotationDeg: state.placementRotationDeg,
          overrideOhms:
            device.category === 'resistors' ? (state.pendingPlacementValue ?? undefined) : undefined,
        });
        this.syncCollisionFeedback(res?.collision);

        const extras: ExtraHoleHighlight[] = (res?.previewHoles ?? []).map((ph) => ({
          boardId: ph.boardId,
          holeId: ph.holeId,
          color: ph.status === 'short' ? 'crimson' : ph.status === 'anchor' ? 'amber' : 'emerald',
          scale: ph.status === 'anchor' ? 1.38 : 1.25,
        }));
        this.breadboards?.setXRayState(holeEp, null, extras);
        this.updateEndpointHoverInfo(holePick, null, null, null);
        this.setCursor(!holeEp ? 'default' : res && !res.valid ? 'not-allowed' : 'crosshair');
        return;
      }

      if (device?.placementMode === 'multi-pin-rigid') {
        this.breadboards?.hidePlacementGhost();
        this.rigol?.hidePlacementGhost();
        this.benchInstruments?.hidePlacementGhost();
        // Forgiving breadboard snap fallback (6mm) so zoomed-out views after returning from PCB Studio
        // still snap multi-pin parts like HC-SR04 effortlessly onto the nearest breadboard row!
        const effectiveHolePick =
          holePick ?? (this.breadboards?.pickHoleFromRay(this.raycaster.ray, 0.006) ?? null);
        const effectiveHoleEp: WireEndpoint | null = effectiveHolePick
          ? { boardId: effectiveHolePick.module.id, holeId: effectiveHolePick.hole.holeId }
          : null;
        const res = this.components?.updatePlacementGhost(device.id, effectiveHoleEp, {
          rotationDeg: state.placementRotationDeg,
        });
        this.syncCollisionFeedback(res?.collision);
        const extras: ExtraHoleHighlight[] = (res?.previewHoles ?? []).map((ph) => ({
          boardId: ph.boardId,
          holeId: ph.holeId,
          color: ph.status === 'short' ? 'crimson' : 'emerald',
          scale: 1.28,
        }));
        this.breadboards?.setXRayState(effectiveHoleEp, null, extras);
        this.updateEndpointHoverInfo(effectiveHolePick, null, null, null);
        this.setCursor(!effectiveHoleEp ? 'default' : res && !res.valid ? 'not-allowed' : 'crosshair');
        return;
      }
    }

    // --- WIRE TOOL (Universal Breadboard Holes + Bench-Placed IoT Sockets/Pins!) ---
    if (state.activeTool === 'wire') {
      this.components?.hideGhost();
      this.breadboards?.hidePlacementGhost();
      this.rigol?.hidePlacementGhost();
      this.benchInstruments?.hidePlacementGhost();

      const holeCol = holeEp
        ? checkWireEndpointCollision(holeEp, state.components, state.modules, state.wireStyle)
        : null;
      const holeBlocked = Boolean(holeCol?.blocked);
      this.syncCollisionFeedback(holeBlocked ? holeCol : null);

      const pinPick = !holePick
        ? (this.components?.pickComponentPinFromRay(this.raycaster.ray) ?? null)
        : null;
      const targetEp: WireEndpoint | null =
        holeEp ?? (pinPick ? makeComponentPinEndpoint(pinPick.componentId, pinPick.pinId) : null);

      this.components?.setHoveredComponentPin(pinPick, 0x10b981);

      const cfg = getBreadboardConfig();
      this.boardPlane.constant = -cfg.topSurfaceY;
      const cursorPt = this.raycaster.ray.intersectPlane(this.boardPlane, this.scratchVec);

      if (state.wireDraft) {
        const prevH = state.wireDraft.hoverHole;
        if (prevH?.boardId !== targetEp?.boardId || prevH?.holeId !== targetEp?.holeId) {
          useStudioStore.getState().updateWireDraftHover(targetEp);
        }
        this.wires?.updateWireDraftPreview(
          { ...state.wireDraft, hoverHole: targetEp },
          state.wireStyle,
          state.wireColor,
          cursorPt,
          holeBlocked
        );
      } else {
        this.wires?.clearDraftPreview();
      }

      const extras: ExtraHoleHighlight[] = [];
      if (holeBlocked && holeEp) {
        extras.push({
          boardId: holeEp.boardId,
          holeId: holeEp.holeId,
          color: 'crimson',
          scale: 1.42,
        });
      }
      const startCompPin = parseComponentPinEndpoint(state.wireDraft?.start);
      if (startCompPin) {
        const anchorPos =
          this.components?.getComponentPinWorldPosition(startCompPin.componentId, startCompPin.pinId) ??
          null;
        this.components?.setAnchorComponentPin(anchorPos);
      } else {
        this.components?.setAnchorComponentPin(null);
        if (state.wireDraft?.start) {
          extras.push({
            boardId: state.wireDraft.start.boardId,
            holeId: state.wireDraft.start.holeId,
            color: 'amber',
            scale: 1.38,
          });
        }
      }

      this.breadboards?.setXRayState(holeEp, null, extras);
      this.updateEndpointHoverInfo(holePick, pinPick, null, pinPick?.componentId ?? null);
      this.setCursor(holeBlocked ? 'not-allowed' : 'crosshair');
      return;
    }

    // --- PROBE / INSTRUMENT LEAD TOOL (RIGOL BNC, PSU +/-, AC L/N, DMM Red/Black -> Holes OR IoT Pins!) ---
    if (state.activeTool === 'probe') {
      this.components?.hideGhost();
      this.components?.setAnchorComponentPin(null);

      const holeCol = holeEp
        ? checkWireEndpointCollision(holeEp, state.components, state.modules, 'arched')
        : null;
      const holeBlocked = Boolean(holeCol?.blocked);
      this.syncCollisionFeedback(holeBlocked ? holeCol : null);

      const pinPick = !holePick
        ? (this.components?.pickComponentPinFromRay(this.raycaster.ray) ?? null)
        : null;
      const targetWorldPos = holeBlocked
        ? null
        : holePick
          ? holePick.worldPos
          : pinPick
            ? pinPick.worldPos
            : null;

      const activeLead = state.activeLeadConnect ?? {
        instrument: 'rigol' as const,
        channel: state.probeChannelToConnect,
      };
      this.components?.setHoveredComponentPin(
        pinPick,
        activeLead.instrument === 'rigol' ? 0x22d3ee : 0x10b981
      );

      if (activeLead.instrument === 'rigol') {
        this.wires?.updateBenchLeadPreview(null, null, null);
        const anchors = this.rigol?.getPrimaryProbeAnchors() ?? null;
        if (targetWorldPos && anchors) {
          this.wires?.updateProbePreview(
            activeLead.channel,
            new THREE.Vector3(...targetWorldPos),
            'hole',
            anchors
          );
        } else {
          this.wires?.updateProbePreview(null, null, 'hole', null);
        }
      } else {
        this.wires?.updateProbePreview(null, null, 'hole', null);
        const benchAnchors = this.benchInstruments?.getLeadAnchors() ?? null;
        if (targetWorldPos && benchAnchors) {
          this.wires?.updateBenchLeadPreview(
            activeLead,
            new THREE.Vector3(...targetWorldPos),
            benchAnchors
          );
        } else {
          this.wires?.updateBenchLeadPreview(null, null, null);
        }
      }
      const probeExtras: ExtraHoleHighlight[] =
        holeBlocked && holeEp
          ? [
              {
                boardId: holeEp.boardId,
                holeId: holeEp.holeId,
                color: 'crimson',
                scale: 1.42,
              },
            ]
          : [];
      this.breadboards?.setXRayState(holeEp, null, probeExtras);
      this.updateEndpointHoverInfo(holePick, pinPick, null, pinPick?.componentId ?? null);
      this.setCursor(holeBlocked ? 'not-allowed' : 'crosshair');
      return;
    }

    // --- MOVING / UNPLUGGING AN EXISTING COMPONENT ---
    if (state.movingComponentId) {
      this.components?.setHoveredComponentPin(null);
      this.components?.setAnchorComponentPin(null);
      const movingComp = state.components.find((c) => c.id === state.movingComponentId);
      if (movingComp) {
        const device = getCatalogDevice(movingComp.catalogId);
        if (device?.placementMode === 'bench-component') {
          const pt = this.breadboards?.pickWorkbenchPoint(this.raycaster.ray) ?? null;
          const pose = this.components?.updateBenchPlacementGhost(
            movingComp.catalogId,
            pt,
            state.placementRotationDeg,
            movingComp.id
          );
          this.syncCollisionFeedback(pose?.collision);
          this.breadboards?.setXRayState(null, null, []);
          this.setCursor(pose?.valid ? 'grabbing' : 'not-allowed');
          return;
        }
        if (device) {
          const pin2Target = this.computeMovedSecondPin(movingComp, holeEp);
          const res = this.components?.updatePlacementGhost(movingComp.catalogId, pin2Target ?? holeEp, {
            pin1: device.placementMode === 'two-pin-stretch' ? holeEp : null,
            rotationDeg: state.placementRotationDeg,
            overrideOhms: movingComp.numericValue,
            overrideBandCount: movingComp.bandCount,
            overrideTolerance: movingComp.tolerancePercent,
            excludeComponentId: movingComp.id,
          });
          this.syncCollisionFeedback(res?.collision);
          const extras: ExtraHoleHighlight[] = (res?.previewHoles ?? []).map((ph) => ({
            boardId: ph.boardId,
            holeId: ph.holeId,
            color: ph.status === 'short' ? 'crimson' : 'emerald',
            scale: 1.28,
          }));
          this.breadboards?.setXRayState(holeEp, null, extras);
          this.setCursor(holeEp && res?.valid !== false ? 'grabbing' : 'not-allowed');
          return;
        }
      }
    }

    // --- MOVING AN EXISTING BENCH MODULE / INSTRUMENT / SCENE OBJECT ---
    if (state.movingBenchEntity) {
      this.components?.hideGhost();
      this.components?.setHoveredComponentPin(null);
      this.components?.setAnchorComponentPin(null);
      this.breadboards?.setXRayState(null, null, []);
      this.updateEndpointHoverInfo(null, null, null, null);
      const { kind, id } = state.movingBenchEntity;
      if (kind === 'module') {
        this.rigol?.hidePlacementGhost();
        this.benchInstruments?.hidePlacementGhost();
        this.sceneObjects?.hideGhost();
        const mod = state.modules.find((m) => m.id === id);
        if (mod) {
          const snap = this.breadboards?.updatePlacementGhost(
            mod.kind,
            this.raycaster.ray,
            state.placementRotationDeg,
            mod.id
          );
          this.syncCollisionFeedback(snap?.collision);
          this.setCursor(!snap ? 'default' : snap.valid ? 'grabbing' : 'not-allowed');
          return;
        }
      } else if (kind === 'instrument') {
        this.breadboards?.hidePlacementGhost();
        this.sceneObjects?.hideGhost();
        const inst = state.instruments.find((i) => i.id === id);
        if (inst) {
          const pt = this.breadboards?.pickWorkbenchPoint(this.raycaster.ray, 'desk') ?? null;
          const pose = isPhase2BenchInstrument(inst.catalogId)
            ? (this.rigol?.hidePlacementGhost(),
              this.benchInstruments?.updatePlacementGhost(
                inst.catalogId,
                pt,
                state.placementRotationDeg,
                inst.id
              ))
            : (this.benchInstruments?.hidePlacementGhost(),
              this.rigol?.updatePlacementGhost(true, pt, state.placementRotationDeg, inst.id));
          this.syncCollisionFeedback(pose?.collision);
          this.setCursor(!pose ? 'default' : pose.valid ? 'grabbing' : 'not-allowed');
          return;
        }
      } else if (kind === 'scene-object') {
        this.breadboards?.hidePlacementGhost();
        this.rigol?.hidePlacementGhost();
        this.benchInstruments?.hidePlacementGhost();
        const obj = state.sceneObjects.find((o) => o.id === id);
        if (obj) {
          const pt = this.breadboards?.pickWorkbenchPoint(this.raycaster.ray) ?? null;
          const pose = pt
            ? (this.sceneObjects?.updatePlacementGhost(
                obj.catalogId,
                pt.x,
                pt.z,
                state.placementRotationDeg,
                obj.id,
                obj.dimensionsM,
                obj.y
              ) ?? null)
            : null;
          if (!pt) {
            this.sceneObjects?.hideGhost();
          }
          this.syncCollisionFeedback(pose?.collision);
          this.setCursor(!pose ? 'default' : pose.valid ? 'grabbing' : 'not-allowed');
          return;
        }
      }
    }

    // --- SELECT TOOL (IDLE HOVER: Handles, Physical Scene Objects, Wires, Components & IoT Sockets/Buttons, Holes -> Strip X-Ray!) ---
    this.syncCollisionFeedback(null);
    this.components?.hideGhost();
    this.breadboards?.hidePlacementGhost();
    this.rigol?.hidePlacementGhost();
    this.benchInstruments?.hidePlacementGhost();
    this.sceneObjects?.hideGhost();
    this.components?.setAnchorComponentPin(null);

    const handleTargets = this.wires?.getHandleRaycastTargets() ?? [];
    if (handleTargets.length > 0) {
      const hHits = this.raycaster.intersectObjects(handleTargets, false);
      if (hHits.length > 0) {
        const u = hHits[0].object.userData;
        this.wires?.setHoveredHandle({
          wireId: u.wireId as string,
          index: u.waypointIndex as number,
        });
        this.components?.setHoveredComponentPin(null);
        this.sceneObjects?.setHoveredId(null);
        this.components?.setHoveredUsbComponentId(null);
        this.setCursor('grab');
        return;
      }
    }
    this.wires?.setHoveredHandle(null);

    // Phase 14/54: Direct 3D hover on user-placed Physical Scene Objects (exclude active cursor-following flashlight so LDRs underneath remain hoverable!)
    const sceneObjHit = this.sceneObjects?.raycastSceneObject(this.raycaster, true) ?? null;
    this.sceneObjects?.setHoveredId(sceneObjHit?.id ?? null);
    if (sceneObjHit) {
      this.components?.setHoveredComponentId(null);
      this.components?.setHoveredComponentPin(null);
      this.components?.setHoveredUsbComponentId(null);
      this.emitRigolHover({
        instrumentId: sceneObjHit.id,
        controlId: 'SceneObject',
        controlType: 'knob',
        titleEn: `${sceneObjHit.label}`,
        titleFa: `${sceneObjHit.label}`,
        hintEn: 'Drag on ESD mat to move · Click to resize or recolor',
        hintFa: 'با موس روی میز بکشید یا برای تغییر ابعاد و رنگ کلیک کنید',
        clientX,
        clientY,
      });
      this.setCursor('grab');
      return;
    }

    const hoveredWireId = this.wires?.raycastWireId(this.raycaster) ?? null;

    const hoveredCompId = this.components?.raycastComponentId(this.raycaster) ?? null;
    this.components?.setHoveredComponentId(hoveredCompId);

    // Interactive 3D potentiometer shaft, tactile switch, IoT onboard button & MCU USB power plug hover hint
    const compCtrlHit = this.components?.raycastInteractiveControl(this.raycaster) ?? null;
    this.components?.setHoveredUsbComponentId(
      compCtrlHit?.kind === 'usb-plug' ? compCtrlHit.componentId : null
    );
    if (compCtrlHit) {
      const compRec = state.components.find((c) => c.id === compCtrlHit.componentId);
      if (compCtrlHit.kind === 'pot-shaft') {
        const pct = Math.round((compRec?.params15?.wiperPosition ?? 0.5) * 100);
        const potObj = this.components?.getPotShaftObject(compCtrlHit.componentId);
        const side = potObj && this.camera ? classifyKnobSide(potObj, this.pointerNdc.x, this.camera) : 1;
        const { hintEn, hintFa } = formatKnobSideHint(side, '−1%', '+1%', '۱٪−', '۱٪+');
        this.emitRigolHover({
          instrumentId: compCtrlHit.componentId,
          controlId: 'Pot_Shaft',
          controlType: 'knob',
          titleEn: `${compCtrlHit.designator} Potentiometer (${pct}%)`,
          titleFa: `پتانسیومتر ${compCtrlHit.designator} (${pct}٪)`,
          hintEn,
          hintFa,
          clientX,
          clientY,
        });
      } else if (compCtrlHit.kind === 'switch-cap') {
        const isClosed = Boolean(compRec?.params15?.switchClosed);
        this.emitRigolHover({
          instrumentId: compCtrlHit.componentId,
          controlId: 'Switch_Cap',
          controlType: 'button',
          titleEn: `${compCtrlHit.designator} Tactile Switch (${isClosed ? 'CLOSED' : 'OPEN'})`,
          titleFa: `کلید فشاری ${compCtrlHit.designator} (${isClosed ? 'بسته' : 'باز'})`,
          hintEn: 'Click to toggle switch contact',
          hintFa: 'کلیک برای وصل / قطع کلید',
          clientX,
          clientY,
        });
      } else if (compCtrlHit.kind === 'slide-switch') {
        const isPos2 = Boolean(compRec?.params15?.switchClosed);
        this.emitRigolHover({
          instrumentId: compCtrlHit.componentId,
          controlId: 'Slide_Switch',
          controlType: 'button',
          titleEn: `${compCtrlHit.designator} SPDT Slide Switch (${isPos2 ? 'POS 2 (COM→B)' : 'POS 1 (COM→A)'})`,
          titleFa: `کلید کشویی ${compCtrlHit.designator} (${isPos2 ? 'حالت ۲ (COM←B)' : 'حالت ۱ (COM←A)'})`,
          hintEn: 'Click knob to slide SPDT switch',
          hintFa: 'کلیک برای جابه‌جایی کلید کشویی',
          clientX,
          clientY,
        });
      } else if (compCtrlHit.kind === 'dip-lever') {
        const idx = compCtrlHit.dipIndex ?? 0;
        const isOn = Boolean(compCtrlHit.dipOn);
        this.emitRigolHover({
          instrumentId: compCtrlHit.componentId,
          controlId: `DIP_Lever_${idx + 1}`,
          controlType: 'button',
          titleEn: `${compCtrlHit.designator} DIP SW${idx + 1} (${isOn ? 'ON' : 'OFF'})`,
          titleFa: `دیپ‌سوئیچ ${compCtrlHit.designator} کانال ${idx + 1} (${isOn ? 'وصل' : 'قطع'})`,
          hintEn: `Click lever #${idx + 1} to toggle ON/OFF`,
          hintFa: `کلیک برای وصل / قطع اهرم ${idx + 1}`,
          clientX,
          clientY,
        });
      } else if (compCtrlHit.kind === 'iot-button') {
        this.emitRigolHover({
          instrumentId: compCtrlHit.componentId,
          controlId: compCtrlHit.buttonNodeName ?? 'Btn_Reset',
          controlType: 'button',
          titleEn: `${compCtrlHit.designator} ${compCtrlHit.labelEn ?? 'Reset Button'}`,
          titleFa: `${compCtrlHit.designator} ${compCtrlHit.labelFa ?? 'دکمه ریست'}`,
          hintEn: 'Click to trigger hardware pulse',
          hintFa: 'کلیک برای ارسال پالس سخت‌افزاری',
          clientX,
          clientY,
        });
      } else if (compCtrlHit.kind === 'usb-plug') {
        const plugged = compCtrlHit.usbPlugged !== false;
        this.emitRigolHover({
          instrumentId: compCtrlHit.componentId,
          controlId: plugged ? 'USB_Plug_Connected' : 'USB_Port_Unplugged',
          controlType: 'button',
          titleEn: plugged
            ? `${compCtrlHit.designator} USB Power Cable (5V)`
            : `${compCtrlHit.designator} USB Port (Unplugged)`,
          titleFa: plugged
            ? `کابل USB برد ${compCtrlHit.designator} (متصل — 5V)`
            : `پورت USB برد ${compCtrlHit.designator} (قطع)`,
          hintEn: 'Click to Plug/Unplug USB Cable',
          hintFa: 'کلیک برای قطع/اتصال کابل USB',
          clientX,
          clientY,
        });
      }
    } else if (this.lastRigolHoverId !== null) {
      this.emitRigolHover(null);
    }

    // In Select mode, allow hovering bench IoT sockets too for live pin inspection & Strip X-Ray net tracing!
    const pinPick =
      !holePick && !compCtrlHit
        ? (this.components?.pickComponentPinFromRay(this.raycaster.ray, 0.0018) ?? null)
        : null;
    this.components?.setHoveredComponentPin(pinPick, 0x38bdf8);

    const activeEp: WireEndpoint | null =
      holeEp ?? (pinPick ? makeComponentPinEndpoint(pinPick.componentId, pinPick.pinId) : null);

    const netMem = hoveredWireId
      ? traceConnectedNet(state.netlist, { wireId: hoveredWireId })
      : activeEp
        ? traceConnectedNet(state.netlist, {
            holeKey: makeHoleKey(activeEp.boardId, activeEp.holeId),
          })
        : null;

    const isShortedNet = netMem
      ? state.netlist.shortCircuits.some((sc) => sc.netId === netMem.netId)
      : false;

    const wireHighlightIds =
      netMem?.wireIds && netMem.wireIds.length > 0
        ? netMem.wireIds
        : hoveredWireId
          ? [hoveredWireId]
          : [];

    this.breadboards?.setXRayState(hoveredWireId ? null : holeEp, hoveredWireId, []);
    this.wires?.setHighlightedWires(wireHighlightIds, isShortedNet);
    this.updateEndpointHoverInfo(holePick, pinPick, hoveredWireId, hoveredCompId ?? pinPick?.componentId ?? null);

    if (compCtrlHit) {
      this.setCursor('pointer');
    } else if (hoveredWireId || hoveredCompId) {
      this.setCursor('pointer');
    } else if (!state.focusedInstrumentId) {
      const rigolBodyId = this.rigol?.raycastBodyId(this.raycaster) ?? null;
      const benchBodyId = !rigolBodyId ? (this.benchInstruments?.raycastBodyId(this.raycaster) ?? null) : null;
      this.setCursor(rigolBodyId || benchBodyId ? 'pointer' : 'default');
    } else {
      this.setCursor('default');
    }
  }

  private updateEndpointHoverInfo(
    holePick: ReturnType<BreadboardManager['pickHoleFromRay']>,
    pinPick: ComponentPinPick | null,
    wireId: string | null,
    componentId: string | null
  ): void {
    const state = useStudioStore.getState();
    if (holePick) {
      const holeKey = makeHoleKey(holePick.module.id, holePick.hole.holeId);
      const netId = state.netlist.holeToNet[holeKey] ?? null;
      this.updateStoreHoverIfChanged({
        boardId: holePick.module.id,
        holeId: holePick.hole.holeId,
        holeKey,
        stripId: holePick.hole.stripId,
        netId,
        wireId: wireId ?? undefined,
        componentId: componentId ?? undefined,
      });
      return;
    }

    if (pinPick) {
      const ep = makeComponentPinEndpoint(pinPick.componentId, pinPick.pinId);
      const holeKey = makeHoleKey(ep.boardId, ep.holeId);
      const netId = state.netlist.holeToNet[holeKey] ?? null;
      this.updateStoreHoverIfChanged({
        boardId: ep.boardId,
        holeId: ep.holeId,
        holeKey,
        stripId: `${pinPick.designator}:${pinPick.pinId}`,
        netId,
        wireId: wireId ?? undefined,
        componentId: pinPick.componentId,
        componentPin: {
          componentId: pinPick.componentId,
          designator: pinPick.designator,
          pinId: pinPick.pinId,
        },
      });
      return;
    }

    this.updateStoreHoverIfChanged(null);
  }

  private readonly onPointerDown = (e: PointerEvent): void => {
    this.isPointerOverCanvas = true;
    const btnBit = e.button === 0 ? 1 : e.button === 2 ? 2 : e.button === 1 ? 4 : 0;
    this.heldMouseButtonsMask = e.buttons !== 0 ? e.buttons : this.heldMouseButtonsMask | btnBit;
    this.wheelPannedDuringPointer = false;
    this.spacePannedDuringPointer = false;
    this.pointerDownPos = { x: e.clientX, y: e.clientY, button: e.button };

    if (e.button === 0 && (this.spacePanActive || this.viewMouseControl !== 'orbit')) {
      const stDown = useStudioStore.getState();
      if (stDown.contextMenu) {
        stDown.closeContextMenu();
      }
      if (this.spacePanActive) {
        this.spacePannedDuringPointer = true;
      }
      this.setCursor(this.viewMouseControl === 'zoom' && !this.spacePanActive ? 'zoom-in' : 'grabbing');
      return;
    }

    if (!this.updateRaycasterFromClient(e.clientX, e.clientY)) return;

    if (e.button !== 0) return;

    const state = useStudioStore.getState();
    if (state.contextMenu) {
      state.closeContextMenu();
    }

    // 1. Check routed wire corner handle drag
    if (state.activeTool === 'select' && !state.movingComponentId && !state.movingBenchEntity) {
      const handleTargets = this.wires?.getHandleRaycastTargets() ?? [];
      if (handleTargets.length > 0) {
        const hHits = this.raycaster.intersectObjects(handleTargets, false);
        if (hHits.length > 0) {
          const u = hHits[0].object.userData;
          if (this.wires?.beginHandleDrag(u.wireId as string, u.waypointIndex as number)) {
            if (this.controls) this.controls.enabled = false;
            this.renderer?.domElement.setPointerCapture(e.pointerId);
            this.setCursor('grabbing');
            return;
          }
        }
      }
    }

    // 2. Check RIGOL & Bench Instruments (PSU, AC Source, DMM) interactive knobs, dial, buttons, BNCs & terminals
    if (state.activeTool !== 'place' && !state.movingBenchEntity) {
      const rigolHit = this.rigol?.raycastInteractive(this.raycaster) ?? null;
      if (rigolHit) {
        if (rigolHit.controlType === 'knob') {
          const side = this.camera ? classifyKnobSide(rigolHit.pivot, this.pointerNdc.x, this.camera) : 1;
          if (this.controls) this.controls.enabled = false;
          this.rigol?.beginKnobDrag(rigolHit, e.clientX, e.clientY, side);
          this.renderer?.domElement.setPointerCapture(e.pointerId);
          this.setCursor('ns-resize');
          return;
        }
        this.rigol?.handleControlClick(rigolHit);
        return;
      }

      const benchHit = this.benchInstruments?.raycastInteractive(this.raycaster) ?? null;
      if (benchHit) {
        if (benchHit.controlType === 'knob') {
          const side = this.camera ? classifyKnobSide(benchHit.pivot, this.pointerNdc.x, this.camera) : 1;
          if (this.controls) this.controls.enabled = false;
          this.benchInstruments?.beginKnobDrag(benchHit, e.clientX, e.clientY, side);
          this.renderer?.domElement.setPointerCapture(e.pointerId);
          this.setCursor('ns-resize');
          return;
        }
        this.benchInstruments?.handleControlClick(benchHit);
        return;
      }

      // 3. Direct 3D drag on physical Scene Objects or DAW drag / left-right click on rotary potentiometer shaft in Select mode
      if (state.activeTool === 'select' && !state.movingComponentId) {
        const activeFollowingLight = state.sceneObjects.find(
          (o) => o.shape === 'light-cursor' && o.lightFollowCursor
        );
        const sceneObjHit = this.sceneObjects?.raycastSceneObject(this.raycaster) ?? null;
        if (sceneObjHit && (!activeFollowingLight || activeFollowingLight.id !== sceneObjHit.id)) {
          const groundPt = this.raycaster.ray.intersectPlane(this.groundPlane, this.scratchVec);
          if (groundPt && this.sceneObjects?.beginDrag(sceneObjHit.id, groundPt)) {
            this.pendingSceneObjectDragClient = null;
            this.pendingDragWireRebuild = false;
            this.lastSceneDragShadowMs = 0;
            this.lastSceneDragSimMs = 0;
            this.lastSceneDragWireMs = 0;
            if (this.controls) this.controls.enabled = false;
            state.setSelection({ kind: 'scene-object', id: sceneObjHit.id });
            this.renderer?.domElement.setPointerCapture(e.pointerId);
            this.setCursor('grabbing');
            return;
          }
        }

        const compCtrl = this.components?.raycastInteractiveControl(this.raycaster) ?? null;
        if (compCtrl && compCtrl.kind === 'pot-shaft') {
          const potObj = this.components?.getPotShaftObject(compCtrl.componentId);
          const side = potObj && this.camera ? classifyKnobSide(potObj, this.pointerNdc.x, this.camera) : 1;
          if (this.controls) this.controls.enabled = false;
          this.components?.beginPotDrag(compCtrl.componentId, e.clientX, e.clientY, side);
          state.setSelection({ kind: 'component', id: compCtrl.componentId });
          this.renderer?.domElement.setPointerCapture(e.pointerId);
          this.setCursor('ns-resize');
          return;
        }
      }
    }
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    const wasOrbitDragging = this.isOrbitDragging;
    this.isOrbitDragging = false;
    if (wasOrbitDragging) {
      this.flushDeferredPostOrbitWork();
    }
    this.heldMouseButtonsMask = e.buttons ?? 0;
    const wheelPanned = this.wheelPannedDuringPointer;
    const spacePanned = this.spacePannedDuringPointer;
    this.wheelPannedDuringPointer = false;
    this.spacePannedDuringPointer = false;
    if (this.spacePanActive) {
      this.setCursor('grab');
    }

    // Finish active RIGOL knob drag / left-right click-step
    if (this.rigol?.isDraggingKnob()) {
      this.rigol.endKnobDrag();
      if (this.controls && !this.cameraLocked) this.controls.enabled = true;
      try {
        this.renderer?.domElement.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      this.setCursor('pointer');
      this.pointerDownPos = null;
      this.requestRender();
      return;
    }

    // Finish active Bench Instrument (PSU/AC/DMM) knob/dial drag / left-right click-step
    if (this.benchInstruments?.isDraggingKnob()) {
      this.benchInstruments.endKnobDrag();
      if (this.controls && !this.cameraLocked) this.controls.enabled = true;
      try {
        this.renderer?.domElement.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      this.setCursor('pointer');
      this.pointerDownPos = null;
      this.simDirty = true;
      this.simAccum = 1;
      this.rigolImmediateRefreshPending = true;
      this.requestRender();
      return;
    }

    // Finish active 3D potentiometer shaft drag / left-right click-step
    if (this.components?.isDraggingPot()) {
      this.components.endPotDrag();
      if (this.controls && !this.cameraLocked) this.controls.enabled = true;
      try {
        this.renderer?.domElement.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      this.setCursor('pointer');
      this.pointerDownPos = null;
      this.requestRender();
      return;
    }

    // Finish active 3D physical Scene Object ESD-mat slide-drag (snaps cleanly back if released on blocked obstacle!)
    if (this.sceneObjects?.isDragging()) {
      if (this.pendingSceneObjectDragClient) {
        const pt = this.pendingSceneObjectDragClient;
        this.pendingSceneObjectDragClient = null;
        this.processSceneObjectDragAt(pt.x, pt.y);
      }
      const dragEnd = this.sceneObjects.endDrag();
      this.syncCollisionFeedback(null);
      const stNow = useStudioStore.getState();
      if (this.pendingDragWireRebuild) {
        this.pendingDragWireRebuild = false;
        this.wires?.invalidateFlatRoutesAndCables(stNow.wires, stNow.modules);
        if (this.viewWireframe) {
          this.applyWireframeToSubtree(this.wires?.group, true);
        }
      }
      if (dragEnd.moved || dragEnd.snappedBack) {
        this.simDirty = true;
        this.simAccum = 1;
        this.rigolImmediateRefreshPending = true;
        this.invalidateShadows();
        if (dragEnd.snappedBack) {
          this.sceneObjects.syncUltrasonicBeams(
            stNow.components,
            stNow.modules,
            stNow.sceneObjects,
            stNow.simResult,
            stNow.movingComponentId
          );
        }
        this.requestRender();
      }
      if (this.controls && !this.cameraLocked) this.controls.enabled = true;
      try {
        this.renderer?.domElement.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      this.setCursor('grab');
      this.pointerDownPos = null;
      return;
    }

    // Finish active routed wire corner drag
    if (this.wires?.isDraggingHandle()) {
      this.wires.commitHandleDrag();
      if (this.controls && !this.cameraLocked) this.controls.enabled = true;
      try {
        this.renderer?.domElement.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      this.setCursor('grab');
      this.pointerDownPos = null;
      return;
    }

    const down = this.pointerDownPos;
    this.pointerDownPos = null;
    if (!down) return;

    // Suppress quick click/select/place/wire-cancel after Hold-Button+Wheel or Space+Drag panning!
    if (wheelPanned || spacePanned) return;

    const moveDist = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    if (e.button === 2) {
      const st = useStudioStore.getState();
      const hasCancelableMode =
        Boolean(st.wireDraft) ||
        Boolean(st.placingCatalogId || st.twoPinDraft) ||
        st.activeTool !== 'select' ||
        Boolean(st.movingComponentId || st.movingBenchEntity) ||
        Boolean(st.activeLeadConnect) ||
        st.viewMouseControl !== 'orbit' ||
        st.focusedInstrumentId !== null ||
        st.sceneObjects.some((o) => o.shape === 'light-cursor' && o.lightFollowCursor);
      // Allow slightly looser drag threshold when exiting an active mode (Zoom/Pan/Move/Place/Wire),
      // while keeping crisp 5 px threshold for right-drag panning in idle mode
      const maxDragPx = hasCancelableMode ? 12 : RIGHT_CLICK_MAX_DRAG_PX;
      if (moveDist >= maxDragPx) return;
      if (!this.updateRaycasterFromClient(e.clientX, e.clientY)) return;
      this.handleRightClick(e.clientX, e.clientY);
      return;
    }

    if (moveDist > 6) return;

    if (!this.updateRaycasterFromClient(e.clientX, e.clientY)) return;

    if (e.button !== 0) return;

    const state = useStudioStore.getState();
    if (state.contextMenu) {
      state.closeContextMenu();
    }
    if (state.activeTool !== 'place' && !state.movingBenchEntity) {
      const rigolHit = this.rigol?.raycastInteractive(this.raycaster);
      if (rigolHit) return;
      const benchHit = this.benchInstruments?.raycastInteractive(this.raycaster);
      if (benchHit) return;
    }

    this.handleLeftClick();
  };

  private handleLeftClick(): void {
    const state = useStudioStore.getState();
    const holePick = this.breadboards?.pickHoleFromRay(this.raycaster.ray) ?? null;
    const holeEp: WireEndpoint | null = holePick
      ? { boardId: holePick.module.id, holeId: holePick.hole.holeId }
      : null;

    // --- 1. PLACEMENT TOOL ---
    if (state.activeTool === 'place' && state.placingCatalogId) {
      const device = getCatalogDevice(state.placingCatalogId);
      if (!device) return;

      if (device.placementMode === 'scene-object' && isSceneObjectCatalogId(device.id)) {
        const pt = this.breadboards?.pickWorkbenchPoint(this.raycaster.ray) ?? null;
        const pose = pt
          ? (this.sceneObjects?.updatePlacementGhost(device.id, pt.x, pt.z, state.placementRotationDeg) ?? null)
          : (this.sceneObjects?.getLastGhostPose() ?? null);
        if (pose && pose.valid) {
          const added = state.addSceneObject(device.id as SceneObjectCatalogId, {
            x: pose.x,
            z: pose.z,
            rotationY: pose.rotationY,
          });
          if (added) {
            this.sceneObjects?.hideGhost();
            this.syncCollisionFeedback(null);
            state.setActiveTool('select');
          } else {
            this.audio?.playErrorBump();
          }
        } else {
          this.syncCollisionFeedback(pose?.collision);
          this.audio?.playErrorBump();
        }
        return;
      }

      if (device.placementMode === 'bench-module') {
        const snap =
          this.breadboards?.updatePlacementGhost(
            device.id as BenchModuleKind,
            this.raycaster.ray,
            state.placementRotationDeg
          ) ?? this.breadboards?.getLastGhostPlacement();
        if (snap && snap.valid) {
          const added = state.addBenchModule(device.id as BenchModuleKind, {
            x: snap.x,
            z: snap.z,
            rotationY: snap.rotationY,
            attachedToId: snap.snappedToModuleId,
            attachedEdge: snap.snapEdge,
          });
          if (added) {
            this.syncCollisionFeedback(null);
          } else {
            this.audio?.playErrorBump();
          }
        } else {
          this.syncCollisionFeedback(snap?.collision);
          this.audio?.playErrorBump();
        }
        return;
      }

      if (device.placementMode === 'instrument') {
        const pt = this.breadboards?.pickWorkbenchPoint(this.raycaster.ray, 'desk') ?? null;
        const placement = isPhase2BenchInstrument(device.id)
          ? (this.benchInstruments?.updatePlacementGhost(device.id, pt, state.placementRotationDeg) ??
            this.benchInstruments?.getLastGhostPlacement())
          : (this.rigol?.updatePlacementGhost(true, pt, state.placementRotationDeg) ??
            this.rigol?.getLastGhostPlacement());
        if (placement && placement.valid) {
          const added = state.addInstrument(device.id, placement);
          if (added) {
            this.syncCollisionFeedback(null);
            state.setActiveTool('select');
          } else {
            this.audio?.playErrorBump();
          }
        } else {
          this.syncCollisionFeedback(placement?.collision);
          this.audio?.playErrorBump();
        }
        return;
      }

      if (device.placementMode === 'bench-component') {
        const pt = this.breadboards?.pickWorkbenchPoint(this.raycaster.ray) ?? null;
        const pose =
          this.components?.updateBenchPlacementGhost(device.id, pt, state.placementRotationDeg) ??
          this.components?.getLastBenchGhostPose();
        if (pose && pose.valid) {
          const added = state.placeBenchComponent(device.id, pose.x, pose.z, pose.rotationDeg);
          if (added) {
            this.syncCollisionFeedback(null);
            // After placing a saved Real 3D PCB board brought from PCB Studio, cleanly return to Select
            // so the user isn't stuck carrying a duplicate PCB ghost when picking breadboard parts like HC-SR04!
            if (isBlackBoxCatalogId(device.id) && isReal3dPcbBoardBlackBox(getBlackBoxDefinition(device.id))) {
              this.components?.hideGhost();
              state.setActiveTool('select');
            }
          } else {
            this.audio?.playErrorBump();
          }
        } else {
          this.syncCollisionFeedback(pose?.collision);
          this.audio?.playErrorBump();
        }
        return;
      }

      if (device.placementMode === 'two-pin-stretch') {
        if (!holeEp) return;
        const collisionScene = {
          modules: state.modules,
          components: state.components,
          instruments: state.instruments,
          sceneObjects: state.sceneObjects,
        };
        if (!state.twoPinDraft?.pin1) {
          const pin1Col = checkBoardComponentWorldCollision({
            catalogId: device.id,
            pins: [{ boardId: holeEp.boardId, holeId: holeEp.holeId }],
            rotationDeg: state.placementRotationDeg,
            scene: collisionScene,
          });
          if (pin1Col.blocked) {
            this.syncCollisionFeedback(pin1Col);
            this.audio?.playErrorBump();
            return;
          }
          this.syncCollisionFeedback(null);
          state.setTwoPinPin1(holeEp);
          this.audio?.playDetentTick();
        } else {
          const placed = state.commitTwoPinPlacement(holeEp);
          if (placed) {
            this.syncCollisionFeedback(null);
          } else {
            const col = checkBoardComponentWorldCollision({
              catalogId: device.id,
              pins: [state.twoPinDraft.pin1, holeEp],
              rotationDeg: state.placementRotationDeg,
              scene: collisionScene,
            });
            if (col.blocked) {
              this.syncCollisionFeedback(col);
            }
            this.audio?.playErrorBump();
          }
        }
        return;
      }

      if (device.placementMode === 'multi-pin-rigid') {
        const effectiveHolePick =
          holePick ?? (this.breadboards?.pickHoleFromRay(this.raycaster.ray, 0.006) ?? null);
        const effectiveHoleEp: WireEndpoint | null = effectiveHolePick
          ? { boardId: effectiveHolePick.module.id, holeId: effectiveHolePick.hole.holeId }
          : null;
        if (!effectiveHoleEp) {
          if (state.modules.length === 0) {
            state.setCollisionWarning({
              textFa: 'ابتدا یک بردبورد (MB-102) روی میز کار قرار دهید تا بتوانید این قطعه را روی آن نصب کنید.',
              textEn: 'Place a breadboard (MB-102) on the workbench first before mounting this part.',
            });
            this.audio?.playErrorBump();
          }
          return;
        }
        const placed = state.placeRigidComponent(
          device.id,
          effectiveHoleEp.boardId,
          effectiveHoleEp.holeId,
          state.placementRotationDeg
        );
        if (placed) {
          this.syncCollisionFeedback(null);
        } else {
          const mod = state.modules.find((m) => m.id === effectiveHoleEp.boardId);
          if (mod) {
            const resolved = resolveRigidPinHoles(
              mod,
              effectiveHoleEp.holeId,
              device.pins,
              state.placementRotationDeg
            );
            if (resolved.valid) {
              const col = checkBoardComponentWorldCollision({
                catalogId: device.id,
                pins: resolved.mappedPins,
                rotationDeg: state.placementRotationDeg,
                scene: {
                  modules: state.modules,
                  components: state.components,
                  instruments: state.instruments,
                  sceneObjects: state.sceneObjects,
                },
              });
              this.syncCollisionFeedback(col);
            } else {
              state.setCollisionWarning({
                textFa: `پایه‌های ${device.partNumber} در این نقطه روی بردبورد جا نمی‌شوند — روی ردیف‌های اصلی A–E یا F–J کلیک کنید.`,
                textEn: `${device.partNumber} pins do not fit at this hole — click on main rows A–E or F–J.`,
              });
            }
          }
          this.audio?.playErrorBump();
        }
        return;
      }
    }

    // --- 2. WIRE TOOL (Breadboard Holes <-> Bench-Placed IoT Sockets/Pins) ---
    if (state.activeTool === 'wire') {
      const pinPick = !holeEp
        ? (this.components?.pickComponentPinFromRay(this.raycaster.ray) ?? null)
        : null;
      const targetEp: WireEndpoint | null =
        holeEp ?? (pinPick ? makeComponentPinEndpoint(pinPick.componentId, pinPick.pinId) : null);
      if (!targetEp) return;
      if (holeEp) {
        const holeCol = checkWireEndpointCollision(
          holeEp,
          state.components,
          state.modules,
          state.wireStyle
        );
        if (holeCol.blocked) {
          this.syncCollisionFeedback(holeCol);
          this.audio?.playErrorBump();
          return;
        }
      }
      if (!state.wireDraft?.start) {
        state.startWireDraft(targetEp);
        this.syncCollisionFeedback(null);
        this.audio?.playDetentTick();
      } else {
        const wire = state.commitWireDraft(targetEp);
        if (!wire) {
          this.audio?.playErrorBump();
        } else {
          this.syncCollisionFeedback(null);
        }
      }
      return;
    }

    // --- 3. PROBE / UNIFIED INSTRUMENT LEAD TOOL (Breadboard Holes OR IoT Sockets/Pins) ---
    if (state.activeTool === 'probe') {
      const pinPick = !holeEp
        ? (this.components?.pickComponentPinFromRay(this.raycaster.ray) ?? null)
        : null;
      const targetEp: WireEndpoint | null =
        holeEp ?? (pinPick ? makeComponentPinEndpoint(pinPick.componentId, pinPick.pinId) : null);
      if (targetEp) {
        if (holeEp) {
          const holeCol = checkWireEndpointCollision(
            holeEp,
            state.components,
            state.modules,
            'arched'
          );
          if (holeCol.blocked) {
            this.syncCollisionFeedback(holeCol);
            this.audio?.playErrorBump();
            return;
          }
        }
        state.connectActiveLeadToHole(targetEp.boardId, targetEp.holeId);
        this.syncCollisionFeedback(null);
        this.audio?.playWirePlug();
      }
      return;
    }

    // --- 4. MOVING AN UNPLUGGED COMPONENT ---
    if (state.movingComponentId) {
      const movingComp = state.components.find((c) => c.id === state.movingComponentId);
      const device = movingComp ? getCatalogDevice(movingComp.catalogId) : null;
      if (!movingComp || !device) return;

      if (device.placementMode === 'bench-component') {
        const pt = this.breadboards?.pickWorkbenchPoint(this.raycaster.ray) ?? null;
        const pose =
          this.components?.updateBenchPlacementGhost(
            movingComp.catalogId,
            pt,
            state.placementRotationDeg,
            movingComp.id
          ) ?? this.components?.getLastBenchGhostPose();
        if (pose && pose.valid) {
          state.moveBenchComponent(movingComp.id, pose.x, pose.z, pose.rotationDeg);
          this.syncCollisionFeedback(null);
        } else {
          this.syncCollisionFeedback(pose?.collision);
          this.audio?.playErrorBump();
        }
        return;
      }

      if (!holeEp) return;

      const moveScene = {
        modules: state.modules,
        components: state.components,
        instruments: state.instruments,
        sceneObjects: state.sceneObjects,
      };

      if (device.placementMode === 'multi-pin-rigid') {
        const mod = state.modules.find((m) => m.id === holeEp.boardId);
        if (!mod) return;
        const resolved = resolveRigidPinHoles(
          mod,
          holeEp.holeId,
          device.pins,
          state.placementRotationDeg
        );
        const mappedPins: PinConnection[] = resolved.mappedPins.map((p) => ({
          pinId: p.pinId,
          boardId: p.boardId,
          holeId: p.holeId,
        }));
        const moveCol = resolved.valid
          ? checkBoardComponentWorldCollision({
              catalogId: movingComp.catalogId,
              pins: mappedPins,
              rotationDeg: state.placementRotationDeg,
              excludeId: movingComp.id,
              scene: moveScene,
            })
          : null;
        if (resolved.valid && moveCol && !moveCol.blocked) {
          state.repositionComponent(movingComp.id, mappedPins, state.placementRotationDeg);
          this.syncCollisionFeedback(null);
        } else {
          this.syncCollisionFeedback(moveCol);
          this.audio?.playErrorBump();
        }
        return;
      }

      if (device.placementMode === 'two-pin-stretch') {
        const pin2 = this.computeMovedSecondPin(movingComp, holeEp);
        if (pin2) {
          const nextPins: PinConnection[] = [
            { pinId: movingComp.pins[0].pinId, boardId: holeEp.boardId, holeId: holeEp.holeId },
            { pinId: movingComp.pins[1].pinId, boardId: pin2.boardId, holeId: pin2.holeId },
          ];
          const moveCol = checkBoardComponentWorldCollision({
            catalogId: movingComp.catalogId,
            pins: nextPins,
            rotationDeg: movingComp.rotationDeg,
            excludeId: movingComp.id,
            scene: moveScene,
          });
          if (!moveCol.blocked) {
            state.repositionComponent(movingComp.id, nextPins, movingComp.rotationDeg);
            this.syncCollisionFeedback(null);
          } else {
            this.syncCollisionFeedback(moveCol);
            this.audio?.playErrorBump();
          }
        } else {
          this.audio?.playErrorBump();
        }
        return;
      }
    }

    // --- 4b. MOVING AN EXISTING BENCH MODULE / INSTRUMENT / SCENE OBJECT ---
    if (state.movingBenchEntity) {
      const { kind, id } = state.movingBenchEntity;
      if (kind === 'module') {
        const mod = state.modules.find((m) => m.id === id);
        if (!mod) return;
        const snap =
          this.breadboards?.updatePlacementGhost(
            mod.kind,
            this.raycaster.ray,
            state.placementRotationDeg,
            mod.id
          ) ?? this.breadboards?.getLastGhostPlacement();
        if (snap && snap.valid) {
          state.moveBenchModule(
            mod.id,
            snap.x,
            snap.z,
            snap.rotationY,
            snap.snappedToModuleId,
            snap.snapEdge
          );
          this.breadboards?.hidePlacementGhost();
          this.syncCollisionFeedback(null);
          this.audio?.playDovetailSnap();
        } else {
          this.syncCollisionFeedback(snap?.collision);
          this.audio?.playErrorBump();
        }
        return;
      }

      if (kind === 'instrument') {
        const inst = state.instruments.find((i) => i.id === id);
        if (!inst) return;
        const pt = this.breadboards?.pickWorkbenchPoint(this.raycaster.ray, 'desk') ?? null;
        const placement = isPhase2BenchInstrument(inst.catalogId)
          ? (this.benchInstruments?.updatePlacementGhost(
              inst.catalogId,
              pt,
              state.placementRotationDeg,
              inst.id
            ) ?? this.benchInstruments?.getLastGhostPlacement())
          : (this.rigol?.updatePlacementGhost(true, pt, state.placementRotationDeg, inst.id) ??
            this.rigol?.getLastGhostPlacement());
        if (placement && placement.valid) {
          state.moveInstrument(inst.id, placement.x, placement.z, placement.rotationY);
          this.rigol?.hidePlacementGhost();
          this.benchInstruments?.hidePlacementGhost();
          this.syncCollisionFeedback(null);
          this.audio?.playDovetailSnap();
        } else {
          this.syncCollisionFeedback(placement?.collision);
          this.audio?.playErrorBump();
        }
        return;
      }

      if (kind === 'scene-object') {
        const obj = state.sceneObjects.find((o) => o.id === id);
        if (!obj) return;
        const pt = this.breadboards?.pickWorkbenchPoint(this.raycaster.ray) ?? null;
        const pose = pt
          ? (this.sceneObjects?.updatePlacementGhost(
              obj.catalogId,
              pt.x,
              pt.z,
              state.placementRotationDeg,
              obj.id,
              obj.dimensionsM,
              obj.y
            ) ?? null)
          : (this.sceneObjects?.getLastGhostPose() ?? null);
        if (pose && pose.valid) {
          state.moveSceneObject(obj.id, pose.x, pose.z, obj.y, pose.rotationY);
          if (obj.shape === 'light-cursor' && obj.lightFollowCursor) {
            state.updateSceneObject(obj.id, { lightFollowCursor: false }, { skipHistory: true });
          }
          this.sceneObjects?.hideGhost();
          this.syncCollisionFeedback(null);
          this.audio?.playDetentTick();
        } else {
          this.syncCollisionFeedback(pose?.collision);
          this.audio?.playErrorBump();
        }
        return;
      }
    }

    // --- 5. SELECT TOOL (Cursor Flashlight Pin Toggle, Switches, Components, Instruments!) ---
    if (state.activeTool === 'select' && !state.movingComponentId && !state.movingBenchEntity && !state.focusedInstrumentId) {
      const activeCursorLight = state.sceneObjects.find(
        (o) => o.shape === 'light-cursor' && o.lightFollowCursor
      );
      if (activeCursorLight) {
        // Flush any throttled final cursor coordinates before pinning so pinned spot matches cursor 100%!
        if (this.cursorLightFlushTimer !== null) {
          window.clearTimeout(this.cursorLightFlushTimer);
          this.cursorLightFlushTimer = null;
        }
        const pending = this.pendingCursorLightPose;
        this.pendingCursorLightPose = null;
        const pinPatch: Partial<PlacedSceneObject> =
          pending && pending.id === activeCursorLight.id
            ? { x: pending.x, z: pending.z, lightFollowCursor: false }
            : { lightFollowCursor: false };
        state.updateSceneObject(activeCursorLight.id, pinPatch);
        state.setSelection({ kind: 'scene-object', id: activeCursorLight.id });
        this.audio?.playDetentTick();
        this.requestRender();
        return;
      }
    }

    const compCtrl = this.components?.raycastInteractiveControl(this.raycaster) ?? null;
    if (compCtrl && compCtrl.kind === 'switch-cap') {
      this.components?.clickTactileSwitch(compCtrl.componentId);
      state.setSelection({ kind: 'component', id: compCtrl.componentId });
      return;
    }
    if (compCtrl && compCtrl.kind === 'slide-switch') {
      this.components?.clickSlideSwitch(compCtrl.componentId);
      state.setSelection({ kind: 'component', id: compCtrl.componentId });
      return;
    }
    if (compCtrl && compCtrl.kind === 'dip-lever') {
      this.components?.clickDipLever(compCtrl.componentId, compCtrl.dipIndex ?? 0);
      state.setSelection({ kind: 'component', id: compCtrl.componentId });
      return;
    }
    if (compCtrl && compCtrl.kind === 'iot-button') {
      this.components?.clickIotButton(compCtrl.componentId, compCtrl.buttonNodeName);
      state.setSelection({ kind: 'component', id: compCtrl.componentId });
      return;
    }
    if (compCtrl && compCtrl.kind === 'usb-plug') {
      this.components?.toggleMcuUsbPower(compCtrl.componentId);
      state.setSelection({ kind: 'component', id: compCtrl.componentId });
      return;
    }
    if (compCtrl && compCtrl.kind === 'encoder-shaft') {
      this.components?.clickEncoderShaft(compCtrl.componentId);
      state.setSelection({ kind: 'component', id: compCtrl.componentId });
      return;
    }
    if (compCtrl && compCtrl.kind === 'antenna-tune') {
      const alreadySelected =
        state.selection?.kind === 'component' && state.selection.id === compCtrl.componentId;
      if (!state.rfWaveView || alreadySelected) {
        this.components?.clickAntennaTune(compCtrl.componentId);
      }
      state.setSelection({ kind: 'component', id: compCtrl.componentId });
      return;
    }

    const compId = this.components?.raycastComponentId(this.raycaster) ?? null;
    if (compId) {
      state.setSelection({ kind: 'component', id: compId });
      return;
    }

    const wireId = this.wires?.raycastWireId(this.raycaster) ?? null;
    if (wireId) {
      state.setSelection({ kind: 'wire', id: wireId });
      return;
    }

    const rigolScreenId = this.rigol?.raycastScreenId(this.raycaster) ?? null;
    if (rigolScreenId) {
      state.setSelection({ kind: 'instrument', id: rigolScreenId });
      if (state.focusedInstrumentId !== rigolScreenId) {
        // 1st click from bench -> Focus RIGOL front panel
        state.setFocusedInstrument(rigolScreenId);
      } else if (this.rigolViewMode !== 'screen') {
        // Already focused on RIGOL panel -> single click on LCD zooms directly onto screen!
        state.issueCameraCommand('rigol-screen', rigolScreenId);
        this.audio?.playDetentTick();
      } else {
        // Already zoomed onto LCD screen -> single click returns smoothly to front panel
        state.issueCameraCommand('rigol-focus', rigolScreenId);
        this.audio?.playDetentTick();
      }
      return;
    }

    const rigolBodyId = this.rigol?.raycastBodyId(this.raycaster) ?? null;
    if (rigolBodyId) {
      state.setSelection({ kind: 'instrument', id: rigolBodyId });
      if (state.focusedInstrumentId !== rigolBodyId) {
        state.setFocusedInstrument(rigolBodyId);
      } else if (this.rigolViewMode === 'screen') {
        state.issueCameraCommand('rigol-focus', rigolBodyId);
        this.audio?.playDetentTick();
      }
      return;
    }

    const benchBodyId = this.benchInstruments?.raycastBodyId(this.raycaster) ?? null;
    if (benchBodyId) {
      state.setSelection({ kind: 'instrument', id: benchBodyId });
      if (state.focusedInstrumentId !== benchBodyId) {
        state.setFocusedInstrument(benchBodyId);
      }
      return;
    }

    const pickedMod = this.breadboards?.pickModuleFromRay(this.raycaster.ray) ?? null;
    if (pickedMod) {
      if (state.focusedInstrumentId) state.setFocusedInstrument(null);
      state.setSelection({ kind: 'module', id: pickedMod.id });
      return;
    }

    if (state.focusedInstrumentId) {
      state.setFocusedInstrument(null);
    } else if (state.selection) {
      state.setSelection(null);
    }
  }

  private handleRightClick(clientX: number, clientY: number): void {
    const state = useStudioStore.getState();
    const activeCursorLight =
      state.sceneObjects.find((o) => o.shape === 'light-cursor' && o.lightFollowCursor) ?? null;

    // Unified Altium / KiCad / OrCAD right-click policy across 3D, 2D & PCB:
    //  1) Active wireDraft -> cancel/finish draft cleanly (no context menu)
    //  2) Any active tool / placement / moving / lead-connect / Zoom / Pan / Focus / Cursor-Follow -> exit immediately to idle Select+Orbit (no context menu)
    //  3) Normal idle Select + Orbit mode -> open compact context menu on entity or canvas
    const rcAction = resolveUnifiedRightClickAction({
      hasActiveDraft: Boolean(state.wireDraft),
      isPlacing: Boolean(state.placingCatalogId || state.twoPinDraft),
      activeTool: state.activeTool,
      isMovingOrDragging: Boolean(state.movingComponentId || state.movingBenchEntity),
      hasActiveLeadConnect: Boolean(state.activeLeadConnect),
      hasActiveViewOrSpecialMode: Boolean(
        state.viewMouseControl !== 'orbit' ||
          state.focusedInstrumentId !== null ||
          activeCursorLight !== null
      ),
    });

    if (rcAction === 'finish-or-cancel-draft') {
      if (state.contextMenu) state.closeContextMenu();
      state.cancelActiveDraft();
      this.audio?.playUnplug();
      return;
    }

    if (rcAction === 'exit-active-mode') {
      if (state.contextMenu) {
        state.closeContextMenu();
      }
      if (activeCursorLight) {
        state.updateSceneObject(activeCursorLight.id, { lightFollowCursor: false });
      }
      if (state.viewMouseControl !== 'orbit') {
        state.setViewMouseControl('orbit');
      }
      if (state.focusedInstrumentId !== null) {
        if (this.rigolViewMode === 'screen' && this.rigol?.hasInstrument(state.focusedInstrumentId)) {
          state.issueCameraCommand('rigol-focus', state.focusedInstrumentId);
        } else {
          state.setFocusedInstrument(null);
        }
      }
      if (state.movingComponentId || state.movingBenchEntity) {
        state.cancelActiveDraft();
      }
      if (
        state.activeTool !== 'select' ||
        state.placingCatalogId ||
        state.twoPinDraft ||
        state.activeLeadConnect
      ) {
        state.setActiveTool('select');
      }
      this.audio?.playUnplug();
      return;
    }

    // CST-style 3D right-click context menu in Select mode (priority: scene-object -> component -> wire -> instrument -> module)
    if (!state.focusedInstrumentId) {
      const sceneObjHit = this.sceneObjects?.raycastSceneObject(this.raycaster) ?? null;
      if (sceneObjHit) {
        state.openContextMenu({
          x: clientX,
          y: clientY,
          target: { kind: 'scene-object', id: sceneObjHit.id },
        });
        return;
      }

      const compId = this.components?.raycastComponentId(this.raycaster) ?? null;
      if (compId) {
        state.openContextMenu({
          x: clientX,
          y: clientY,
          target: { kind: 'component', id: compId },
        });
        return;
      }

      const wireId = this.wires?.raycastWireId(this.raycaster) ?? null;
      if (wireId) {
        state.openContextMenu({
          x: clientX,
          y: clientY,
          target: { kind: 'wire', id: wireId },
        });
        return;
      }

      const rigolBodyId = this.rigol?.raycastBodyId(this.raycaster) ?? null;
      if (rigolBodyId) {
        state.openContextMenu({
          x: clientX,
          y: clientY,
          target: { kind: 'instrument', id: rigolBodyId },
        });
        return;
      }

      const benchBodyId = this.benchInstruments?.raycastBodyId(this.raycaster) ?? null;
      if (benchBodyId) {
        state.openContextMenu({
          x: clientX,
          y: clientY,
          target: { kind: 'instrument', id: benchBodyId },
        });
        return;
      }

      const pickedMod = this.breadboards?.pickModuleFromRay(this.raycaster.ray) ?? null;
      if (pickedMod) {
        state.openContextMenu({
          x: clientX,
          y: clientY,
          target: { kind: 'module', id: pickedMod.id },
        });
        return;
      }

      // Empty workbench / background right-click -> open sleek 3D View & Mouse Control context menu
      state.openContextMenu({
        x: clientX,
        y: clientY,
        target: { kind: 'canvas', id: 'viewport' },
      });
      return;
    }

    if (state.contextMenu) {
      state.closeContextMenu();
    }
  }

  private readonly onDoubleClick = (e: MouseEvent): void => {
    if (!this.updateRaycasterFromClient(e.clientX, e.clientY)) return;
    const state = useStudioStore.getState();

    const rigolHit: InteractiveHitInfo | null = this.rigol?.raycastInteractive(this.raycaster) ?? null;
    if (rigolHit && rigolHit.controlType === 'knob') {
      this.rigol?.handleKnobDoubleClick(rigolHit);
      return;
    }

    if (state.activeTool === 'select' && !state.focusedInstrumentId) {
      const sceneObjHit = this.sceneObjects?.raycastSceneObject(this.raycaster) ?? null;
      if (sceneObjHit) {
        state.setSelection({ kind: 'scene-object', id: sceneObjHit.id });
        this.flyTo('macro', sceneObjHit.id);
        return;
      }

      const compId = this.components?.raycastComponentId(this.raycaster) ?? null;
      if (compId) {
        state.setSelection({ kind: 'component', id: compId });
        state.openDatasheetModal(compId, 'datasheet');
        return;
      }

      const rigolBodyId = this.rigol?.raycastBodyId(this.raycaster) ?? null;
      if (rigolBodyId) {
        state.setFocusedInstrument(rigolBodyId);
        return;
      }

      const benchBodyId = this.benchInstruments?.raycastBodyId(this.raycaster) ?? null;
      if (benchBodyId) {
        state.setFocusedInstrument(benchBodyId);
      }
    }
  };

  /** Smoothly dolly or ortho-zoom the 3D camera in/out for laptop touchpad pinch-zoom & Ctrl+Wheel without browser page zoom */
  private applyPinchZoomDelta(deltaY: number): void {
    if (!this.camera || !this.controls || !this.controls.enabled) return;
    if (!Number.isFinite(deltaY) || deltaY === 0) return;

    this.cameraAnim = null;
    const norm =
      Math.abs(deltaY) < 35
        ? deltaY * 0.0072
        : Math.sign(deltaY) * Math.min(0.24, Math.abs(deltaY) * 0.0018);

    if (this.camera instanceof THREE.OrthographicCamera) {
      this.camera.zoom = THREE.MathUtils.clamp(
        this.camera.zoom * Math.exp(-norm),
        this.controls.minZoom || 0.25,
        this.controls.maxZoom || 16
      );
      this.camera.updateProjectionMatrix();
      this.requestRender();
      return;
    }

    const offset = this.scratchVec.copy(this.camera.position).sub(this.controls.target);
    const curDist = offset.length();
    if (curDist < 1e-6) return;

    const nextDist = THREE.MathUtils.clamp(
      curDist * Math.exp(norm),
      this.controls.minDistance,
      this.controls.maxDistance
    );
    offset.multiplyScalar(nextDist / curDist);
    this.camera.position.copy(this.controls.target).add(offset);
    this.camera.lookAt(this.controls.target);

    this.requestRender();
  }

  private readonly onPinchZoomEvent = (e: Event): void => {
    const st = useStudioStore.getState();
    if (st.contextMenu) {
      st.closeContextMenu();
    }
    const detail = (e as CustomEvent<{ deltaY?: number; clientX?: number; clientY?: number }>).detail;
    if (detail && typeof detail.deltaY === 'number') {
      this.lastExternalPinchMs = performance.now();
      this.enterDrsMode();
      this.applyPinchZoomDelta(detail.deltaY);
      this.scheduleDrsRestore(100);
    }
  };

  private readonly onWheel = (e: WheelEvent): void => {
    const wheelState = useStudioStore.getState();
    if (wheelState.contextMenu) {
      wheelState.closeContextMenu();
    }
    // Isolate laptop trackpad pinch-zoom / Ctrl+Wheel strictly to 3D camera (never browser page zoom!)
    if (e.ctrlKey) {
      e.preventDefault();
      e.stopPropagation();
      if (performance.now() - this.lastExternalPinchMs > 4) {
        this.enterDrsMode();
        this.applyPinchZoomDelta(e.deltaY);
        this.scheduleDrsRestore(100);
      }
      return;
    }

    // Phase 54: Alt + Scroll adjusts elevation (height Y) of cursor-following optical flashlight for live 1/r² testing!
    if (e.altKey && !e.ctrlKey && wheelState.sceneObjects.length > 0) {
      const targetLight =
        wheelState.sceneObjects.find((o) => o.shape === 'light-cursor' && o.lightFollowCursor) ??
        (wheelState.selection?.kind === 'scene-object'
          ? wheelState.sceneObjects.find(
              (o) => o.id === wheelState.selection?.id && o.shape === 'light-cursor'
            )
          : undefined);
      if (targetLight) {
        e.preventDefault();
        e.stopPropagation();
        const stepM = (e.deltaY < 0 ? 1 : -1) * 0.006;
        const nextY = THREE.MathUtils.clamp(targetLight.y + stepM, 0.022, 0.16);
        this.sceneObjects?.setCursorLightPoseLive(targetLight.id, targetLight.x, targetLight.z, nextY);
        wheelState.setSceneObjectPoseLive(targetLight.id, targetLight.x, targetLight.z, nextY);
        this.simDirty = true;
        this.simAccum = 1;
        this.rigolImmediateRefreshPending = true;
        this.requestRender();
        return;
      }
    }

    if (this.updateRaycasterFromClient(e.clientX, e.clientY)) {
      const rigolHit = this.rigol?.raycastInteractive(this.raycaster) ?? null;
      if (rigolHit && rigolHit.controlType === 'knob') {
        e.preventDefault();
        e.stopPropagation();
        this.rigol?.handleKnobWheel(rigolHit, e.deltaY);
        this.requestRender();
        return;
      }

      const benchHit = this.benchInstruments?.raycastInteractive(this.raycaster) ?? null;
      if (benchHit && benchHit.controlType === 'knob') {
        e.preventDefault();
        e.stopPropagation();
        this.benchInstruments?.handleKnobWheel(benchHit, e.deltaY);
        this.requestRender();
        return;
      }

      const compCtrl = this.components?.raycastInteractiveControl(this.raycaster) ?? null;
      if (compCtrl && compCtrl.kind === 'pot-shaft') {
        e.preventDefault();
        e.stopPropagation();
        this.components?.handlePotWheel(compCtrl.componentId, e.deltaY);
        this.requestRender();
        return;
      }
    }

    // Phase 23: Mouse-Button + Scroll Wheel, Shift/Alt + Wheel & 2-Finger Horizontal Trackpad Panning
    if (this.controls?.enabled && this.camera && !this.cameraLocked) {
      const buttons = e.buttons !== 0 ? e.buttons : this.heldMouseButtonsMask;
      const camDist = this.getEffectiveCameraDistance();
      const gesture = classifyWheelPanGesture(
        {
          deltaX: e.deltaX,
          deltaY: e.deltaY,
          deltaMode: e.deltaMode,
          buttons,
          shiftKey: e.shiftKey,
          altKey: e.altKey,
          ctrlKey: e.ctrlKey,
        },
        camDist
      );
      if (gesture.kind === 'pan') {
        if (gesture.interceptWheel) {
          e.preventDefault();
          e.stopPropagation();
        }
        if (gesture.suppressPointerClick) {
          this.wheelPannedDuringPointer = true;
        }
        this.enterDrsMode();
        this.panCameraOnBenchPlane(gesture.rightDeltaM, gesture.forwardDeltaM);
        this.scheduleDrsRestore(100);
        this.requestRender();
        return;
      }

      // Standard wheel zoom passes to OrbitControls (zoomToCursor=true) with smooth iGPU DRS & 100ms crisp restore
      this.enterDrsMode();
      this.scheduleDrsRestore(100);
      this.requestRender();
    }
  };

  private readonly onWindowPointerUp = (e: PointerEvent): void => {
    this.heldMouseButtonsMask = e.buttons ?? 0;
    if (this.spacePanActive || this.viewMouseControl === 'pan') {
      this.setCursor((this.heldMouseButtonsMask & 1) !== 0 ? 'grabbing' : 'grab');
    } else if (this.viewMouseControl === 'zoom') {
      this.setCursor('zoom-in');
    }
  };

  private isCameraKeyboardNavigationBlocked(e: KeyboardEvent): boolean {
    if (isEditableKeyboardTarget(e.target)) return true;
    if (typeof document !== 'undefined' && isEditableKeyboardTarget(document.activeElement)) {
      return true;
    }
    if (this.cameraLocked || !this.controls?.enabled) return true;
    const st = useStudioStore.getState();
    if (
      st.pickModalOpen ||
      st.labModalOpen ||
      st.labSheetOpen ||
      st.codeEditorOpen ||
      st.blackBoxModalOpen ||
      Boolean(st.datasheetModal) ||
      Boolean(st.catalogDatasheet)
    ) {
      return true;
    }
    return false;
  }

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (this.isCameraKeyboardNavigationBlocked(e)) return;

    // Hold Space + Left-Drag Hand-Pan (never hijacks focused buttons when pointer is off canvas!)
    if (e.code === 'Space') {
      const targetTag =
        e.target && typeof e.target === 'object' && 'tagName' in e.target
          ? String((e.target as { tagName?: string }).tagName ?? '').toUpperCase()
          : '';
      if (!this.isPointerOverCanvas && targetTag === 'BUTTON') {
        return;
      }
      e.preventDefault();
      if (!this.spacePanActive && this.controls) {
        this.spacePanActive = true;
        this.controls.mouseButtons.LEFT = THREE.MOUSE.PAN;
        this.setCursor((this.heldMouseButtonsMask & 1) !== 0 ? 'grabbing' : 'grab');
      }
      return;
    }

    // Smooth Arrow Keys (↑ ↓ ← →) planar glide-panning (Shift = 2× faster; W/A/S/D stay free for tools!)
    if (
      e.key === 'ArrowLeft' ||
      e.key === 'ArrowRight' ||
      e.key === 'ArrowUp' ||
      e.key === 'ArrowDown'
    ) {
      e.preventDefault();
      this.heldArrowKeys.add(e.key);
      this.arrowShiftHeld = e.shiftKey;
      this.requestRender();
      return;
    }

    if (e.key === 'Shift' && this.heldArrowKeys.size > 0) {
      this.arrowShiftHeld = true;
    }
  };

  private readonly onKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'Space' && this.spacePanActive) {
      this.spacePanActive = false;
      if (this.controls) {
        this.controls.mouseButtons.LEFT = this.getLeftMouseActionForMode(this.viewMouseControl);
      }
      this.setCursor('default');
    }

    if (this.heldArrowKeys.delete(e.key)) {
      this.arrowShiftHeld = e.shiftKey;
      if (this.heldArrowKeys.size === 0) {
        this.scheduleDrsRestore(100);
      }
    }

    if (e.key === 'Shift') {
      this.arrowShiftHeld = false;
    }
  };

  private readonly onWindowBlur = (): void => {
    const hadArrows = this.heldArrowKeys.size > 0;
    this.pendingSceneObjectDragClient = null;
    this.heldArrowKeys.clear();
    this.arrowShiftHeld = false;
    this.heldMouseButtonsMask = 0;
    this.wheelPannedDuringPointer = false;
    this.spacePannedDuringPointer = false;
    if (this.spacePanActive) {
      this.spacePanActive = false;
      if (this.controls) {
        this.controls.mouseButtons.LEFT = this.getLeftMouseActionForMode(this.viewMouseControl);
      }
      this.setCursor('default');
    }
    if (hadArrows) {
      this.scheduleDrsRestore(100);
    }
  };

  private readonly onPointerLeave = (): void => {
    this.isPointerOverCanvas = false;
    this.pendingHoverClient = null;
    this.components?.setHoveredUsbComponentId(null);
    if (this.lastRigolHoverId !== null) {
      this.rigol?.setHoveredControl(null, 0, 0);
      this.benchInstruments?.setHoveredControl(null, 0, 0);
      this.emitRigolHover(null);
    }
    this.updateStoreHoverIfChanged(null);
    this.breadboards?.setXRayState(null, null, []);
    this.wires?.setHighlightedWires([], false);
    this.components?.setHoveredComponentId(null);
    this.components?.setHoveredComponentPin(null);
    this.sceneObjects?.setHoveredId(null);
    this.syncCollisionFeedback(null);
    this.requestRender();
  };

  private readonly onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  /** Preserve exact 2-pin vector span when relocating an existing 2-pin component onto a new hole */
  private computeMovedSecondPin(
    comp: PlacedComponent,
    newPin1: WireEndpoint | null
  ): WireEndpoint | null {
    if (!newPin1 || comp.pins.length < 2) return null;
    const state = useStudioStore.getState();
    const oldM1 = state.modules.find((m) => m.id === comp.pins[0].boardId);
    const oldM2 = state.modules.find((m) => m.id === comp.pins[1].boardId);
    const targetMod = state.modules.find((m) => m.id === newPin1.boardId);
    if (!oldM1 || !oldM2 || !targetMod) return null;

    const p1 = getHoleWorldPosition(oldM1, comp.pins[0].holeId);
    const p2 = getHoleWorldPosition(oldM2, comp.pins[1].holeId);
    const newH1 = getHoleById(targetMod.kind, newPin1.holeId);
    if (!p1 || !p2 || !newH1) return null;

    const dx = p2[0] - p1[0];
    const dz = p2[2] - p1[2];
    const rad = (state.placementRotationDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const rdx = dx * cos + dz * sin;
    const rdz = -dx * sin + dz * cos;

    const hit = findNearestHoleLocal(
      targetMod.kind,
      newH1.localX + rdx,
      newH1.localZ + rdz,
      getBreadboardConfig().pitchM * 0.6
    );
    if (!hit || hit.hole.holeId === newPin1.holeId) return null;
    return { boardId: targetMod.id, holeId: hit.hole.holeId };
  }

  private handleResize(): void {
    if (!this.container || !this.renderer || !this.camera) return;
    const w = Math.max(this.container.clientWidth, 1);
    const h = Math.max(this.container.clientHeight, 1);
    const aspect = w / h;
    if (this.perspectiveCamera) {
      this.perspectiveCamera.aspect = aspect;
      this.perspectiveCamera.updateProjectionMatrix();
    }
    if (this.orthoCamera) {
      this.orthoCamera.left = -this.orthoHalfHeight * aspect;
      this.orthoCamera.right = this.orthoHalfHeight * aspect;
      this.orthoCamera.top = this.orthoHalfHeight;
      this.orthoCamera.bottom = -this.orthoHalfHeight;
      this.orthoCamera.updateProjectionMatrix();
    }
    this.renderer.setSize(w, h);
    this.canvasRect = this.renderer.domElement.getBoundingClientRect();
    this.requestRender();
  }

  // ==================== SMART CAD RENDER-ON-DEMAND LOOP (ZERO REACT RE-RENDERS!) ====================

  private readonly renderLoop = (): void => {
    if (!this.mounted) return;
    this.rafId = requestAnimationFrame(this.renderLoop);

    const nowMs = performance.now();
    const dt = Math.min(0.05, this.clock.getDelta());
    this.perfRafCount++;

    // 0a. Run coalesced active physical Scene Object slide-drag at most ONCE per animation frame!
    if (this.pendingSceneObjectDragClient) {
      const pt = this.pendingSceneObjectDragClient;
      this.pendingSceneObjectDragClient = null;
      if (this.sceneObjects?.isDragging()) {
        this.processSceneObjectDragAt(pt.x, pt.y);
      }
    }
    if (
      this.pendingDragWireRebuild &&
      this.sceneObjects?.isDragging() &&
      nowMs - this.lastSceneDragWireMs >= 80
    ) {
      this.pendingDragWireRebuild = false;
      this.lastSceneDragWireMs = nowMs;
      const stDrag = useStudioStore.getState();
      this.wires?.invalidateFlatRoutesAndCables(stDrag.wires, stDrag.modules);
      if (this.viewWireframe) {
        this.applyWireframeToSubtree(this.wires?.group, true);
      }
      this.invalidateShadows();
    }

    // 0b. Run coalesced pointermove hover raycast at most once per frame (0 while orbiting!)
    if (this.pendingHoverClient && !this.isOrbitDragging) {
      const pt = this.pendingHoverClient;
      this.pendingHoverClient = null;
      this.processHoverAt(pt.x, pt.y);
    }

    // 1. Smooth theme lighting transition
    const themeChanged = this.workbench?.update(dt) ?? false;
    if (themeChanged && this.workbench) {
      const envInt = this.workbench.getEnvIntensity();
      this.breadboards?.setEnvIntensity(envInt);
      this.components?.setEnvIntensity(envInt);
      this.sceneObjects?.setEnvIntensity(envInt);
      this.rigol?.setEnvIntensity(envInt);
      this.benchInstruments?.setEnvIntensity(envInt);
      this.needsRender = true;
    }

    // 1b. Adaptive Live MNA DC/Transient + Thermal ODE Physics Step:
    // - Immediate when simDirty (user mutation/drag/knob change)
    // - 16 Hz when dynamic (MCU blink/pwm/custom-code, active thermal ramp, burnout/short)
    // - Capped at 4 Hz while orbiting/panning so Intel UHD 620 stays silky 60 FPS
    // - Throttled to 2 Hz when circuit is steady-state (0 wasted transient solves or idle GPU draws!)
    const curState = useStudioStore.getState();
    if (curState.simulationRunning) {
      this.simAccum += dt;
      const isDynamic = this.isCircuitDynamicallyActive(curState);
      const isHeavyCircuit = curState.components.length >= 30;
      const isHeavyOrbitCircuit = curState.components.length >= 25;
      const simInterval = this.simDirty
        ? 0
        : this.isOrbitDragging
          ? isDynamic
            ? isHeavyOrbitCircuit
              ? 0.6
              : 0.25
            : 0.5
          : isDynamic
            ? isHeavyCircuit
              ? 1 / 10
              : 1 / 16
            : 0.5;
      if (this.simAccum >= simInterval) {
        const stepDt = Math.min(0.12, Math.max(dt, this.simAccum));
        this.simAccum = 0;
        const hasActivity =
          curState.components.length > 0 ||
          curState.psu.outputEnabled ||
          curState.acSource.outputEnabled ||
          curState.multimeter.redTarget !== null ||
          curState.multimeter.blackTarget !== null ||
          curState.simResult.activePowerShorts.length > 0;
        if (hasActivity || this.simDirty) {
          this.simDirty = false;
          let res: LiveSimulationResult;
          this.isSteppingSim = true;
          try {
            res = curState.stepSimulation(stepDt);
          } finally {
            this.isSteppingSim = false;
          }

          // Track whether any component temperature moved > 0.15°C to auto-settle into 2 Hz steady-state
          let thermalDelta = false;
          const nextTemps = new Map<string, number>();
          for (const [cid, tel] of Object.entries(res.components)) {
            const prevT = this.prevComponentTemps.get(cid);
            nextTemps.set(cid, tel.tempC);
            if (prevT === undefined || Math.abs(tel.tempC - prevT) > 0.15) {
              thermalDelta = true;
            }
          }
          this.prevComponentTemps = nextTemps;
          this.lastSimHadThermalDelta = thermalDelta;

          this.processSimulationResult(res, curState.flirView);
        }
      }
    }

    if (this.flirReapplyPending) {
      this.flirReapplyPending = false;
      if (useStudioStore.getState().flirView) {
        this.applyFlirView(true);
      }
      this.needsRender = true;
    }

    // 2. Smooth cubic-ease camera fly-to animation (works seamlessly in BOTH Perspective & Orthographic modes!)
    const cameraAnimating = this.cameraAnim !== null;
    if (this.cameraAnim && this.camera && this.controls) {
      this.cameraAnim.elapsed += dt;
      const t = Math.min(1, this.cameraAnim.elapsed / this.cameraAnim.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      this.camera.position.lerpVectors(this.cameraAnim.startPos, this.cameraAnim.endPos, ease);
      this.controls.target.lerpVectors(
        this.cameraAnim.startTarget,
        this.cameraAnim.endTarget,
        ease
      );
      if (this.camera instanceof THREE.OrthographicCamera) {
        const aspect = this.perspectiveCamera?.aspect ?? 1;
        this.orthoHalfHeight = THREE.MathUtils.lerp(
          this.cameraAnim.startOrthoHalfH,
          this.cameraAnim.endOrthoHalfH,
          ease
        );
        this.camera.left = -this.orthoHalfHeight * aspect;
        this.camera.right = this.orthoHalfHeight * aspect;
        this.camera.top = this.orthoHalfHeight;
        this.camera.bottom = -this.orthoHalfHeight;
        this.camera.zoom = 1;
        this.camera.updateProjectionMatrix();
      }
      if (t >= 1) {
        const shouldLock = this.cameraAnim.lockAfter;
        this.cameraAnim = null;
        this.cameraLocked = shouldLock;
        this.controls.enabled = !shouldLock;
      }
      this.needsRender = true;
    }

    // 2b. Smooth Arrow-Key planar glide panning across the workbench (wakes Render-On-Demand only while held!)
    if (
      this.heldArrowKeys.size > 0 &&
      this.camera &&
      this.controls?.enabled &&
      !this.cameraLocked
    ) {
      let rightAxis =
        (this.heldArrowKeys.has('ArrowRight') ? 1 : 0) -
        (this.heldArrowKeys.has('ArrowLeft') ? 1 : 0);
      let forwardAxis =
        (this.heldArrowKeys.has('ArrowUp') ? 1 : 0) -
        (this.heldArrowKeys.has('ArrowDown') ? 1 : 0);
      if (rightAxis !== 0 && forwardAxis !== 0) {
        rightAxis *= Math.SQRT1_2;
        forwardAxis *= Math.SQRT1_2;
      }
      if (rightAxis !== 0 || forwardAxis !== 0) {
        const camDist = this.getEffectiveCameraDistance();
        const panSpeedMps = Math.max(0.18, camDist * 0.95) * (this.arrowShiftHeld ? 2.0 : 1.0);
        if (this.panCameraOnBenchPlane(rightAxis * panSpeedMps * dt, forwardAxis * panSpeedMps * dt)) {
          this.enterDrsMode();
          this.needsRender = true;
        }
      }
    }

    // 3. Advance subsystem spring physics, burnout VFX & adaptive live instrument screens
    const focusedId = useStudioStore.getState().focusedInstrumentId;
    const isRigolFocused = focusedId !== null && (this.rigol?.hasInstrument(focusedId) ?? false);
    const bbMoved = this.breadboards?.update(dt) ?? false;
    const compMoved = this.components?.update(dt) ?? false;
    const wireMoved = this.wires?.update(dt) ?? false;
    const rigolMoved = this.rigol?.update(dt, isRigolFocused, this.isOrbitDragging) ?? false;
    const benchMoved = this.benchInstruments?.update(dt, focusedId, this.isOrbitDragging) ?? false;
    const candleFlickered = this.sceneObjects?.update(dt) ?? false;
    const collisionPulsing = this.collisionViz?.update(dt) ?? false;
    const rfWaveAnim = this.rfWaveViz?.update(dt) ?? false;
    this.burnoutFx?.update(dt);

    const anyPlungeMoved = bbMoved || compMoved || wireMoved || rigolMoved || benchMoved;
    if (anyPlungeMoved) {
      if (bbMoved || rigolMoved || benchMoved) {
        // Keep BNC plugs & banana shrouds seated 100% flush as newly placed instruments finish drop-settle to y = 0!
        const stNow = useStudioStore.getState();
        if (bbMoved || rigolMoved) {
          this.wires?.syncRigolProbes(
            stNow.rigol,
            stNow.modules,
            this.rigol?.getPrimaryProbeAnchors() ?? null
          );
        }
        if (bbMoved || benchMoved) {
          this.wires?.syncBenchLeads(
            stNow.psu,
            stNow.acSource,
            stNow.multimeter,
            stNow.modules,
            this.benchInstruments?.getLeadAnchors() ?? null,
            stNow.funcGen,
            stNow.spectrumAnalyzer
          );
        }
      }
      // Throttle shadow re-bakes during active plunge/drop animations to ~12 Hz (instead of 60 Hz thrashing!)
      if (nowMs - this.lastPlungeShadowMs >= 80) {
        this.lastPlungeShadowMs = nowMs;
        this.invalidateShadows();
      } else {
        this.needsRender = true;
      }
      this.wasPlungeAnimActive = true;
    } else if (this.wasPlungeAnimActive) {
      // Plunge/drop animations finished settling -> run global cable collision solver ONCE + crisp final shadow bake!
      this.wasPlungeAnimActive = false;
      this.lastPlungeShadowMs = nowMs;
      this.wires?.resolveGlobalCableCollisions();
      if (this.viewShowBoundingBox) {
        this.refreshBoundingBoxHelper();
      }
      this.invalidateShadows();
    }

    // Check if any visual overlay, pulse, burnout smoke, or instrument LCD updated this tick
    if (
      cameraAnimating ||
      collisionPulsing ||
      candleFlickered ||
      rfWaveAnim ||
      (this.breadboards?.hasActiveXRayPulse() ?? false) ||
      (this.components?.consumeVisualDirty() ?? false) ||
      (this.sceneObjects?.consumeVisualDirty() ?? false) ||
      (this.wires?.hasActivePulse() ?? false) ||
      (this.rigol?.consumeVisualDirty() ?? false) ||
      (this.benchInstruments?.consumeVisualDirty() ?? false) ||
      (this.burnoutFx?.hasActiveEffects() ?? false) ||
      this.shadowDirty
    ) {
      this.needsRender = true;
    }

    // 4. Update OrbitControls damping (fires 'change' -> requestRender() while gliding, quiet once settled!)
    if (this.controls) {
      if (this.controls.enabled) {
        this.controls.update();
        if (!this.cameraAnim && this.camera && clampOrbitTargetWithCamera(this.camera, this.controls.target)) {
          this.needsRender = true;
        }
      } else if (this.camera && this.needsRender) {
        this.camera.lookAt(this.controls.target);
      }
    }

    // 5. Smart CAD Render-On-Demand: ONLY invoke WebGL render when scene/camera/LCD actually changed!
    if (this.needsRender && this.renderer && this.scene && this.camera) {
      if (this.shadowsActive && this.shadowDirty) {
        this.renderer.shadowMap.needsUpdate = true;
        this.shadowDirty = false;
      }

      const tRenderStart = performance.now();
      this.renderFrameWithOverlays();
      const renderWorkMs = performance.now() - tRenderStart;

      this.needsRender = false;
      this.perfRenderCount++;
      if (this.postSwapWarmupRenders > 0) {
        this.postSwapWarmupRenders--;
        if (renderWorkMs <= 120) {
          this.perfRenderCpuSumMs += renderWorkMs;
          this.perfRenderTimedCount++;
          if (renderWorkMs > this.perfRenderMaxMs) this.perfRenderMaxMs = renderWorkMs;
        }
      } else {
        this.perfRenderCpuSumMs += renderWorkMs;
        this.perfRenderTimedCount++;
        if (renderWorkMs > this.perfRenderMaxMs) this.perfRenderMaxMs = renderWorkMs;
      }
    }

    // 6. Honest ~2 Hz FPS & Smart CAD GPU telemetry sampling:
    // - fps = true browser RAF cadence (~60 FPS when smooth; genuinely drops ONLY when main-thread/GPU stalls!)
    // - frameTimeMs = smoothed real rendered frame duration (NEVER includes skipped idle intervals or browser readback pauses!)
    // - isIdle = true when Render-On-Demand skipped all WebGL renders during this window (0% idle GPU!)
    const elapsed = nowMs - this.perfWindowStart;
    if (elapsed >= 500 && this.renderer) {
      const rendersPerSec = Math.round((this.perfRenderCount * 1000) / elapsed);
      const rawRafFps = Math.min(240, Math.max(1, Math.round((this.perfRafCount * 1000) / elapsed)));
      const isIdle = this.perfRenderCount === 0;

      let nextDrawCalls = this.lastPerfStats.drawCalls;
      let nextTriangles = this.lastPerfStats.triangles;
      let avgRenderWorkMs = this.perfSmoothedRenderMs;
      let rafFps = rawRafFps;

      const rawSingleAvgMs =
        this.perfRenderTimedCount > 0 ? this.perfRenderCpuSumMs / this.perfRenderTimedCount : 0;
      // Ignore extreme OS/tab-switch/screenshot GPU readback pause stalls so one browser stall doesn't poison HUD!
      const isBrowserPauseOutlier =
        (this.perfRenderCount === 1 && elapsed > 900 && rawSingleAvgMs > 250) ||
        (elapsed > 1400 && this.perfRafCount <= 3);

      if (isBrowserPauseOutlier) {
        if (!isIdle) {
          nextDrawCalls = this.lastRenderDrawCalls;
          nextTriangles = this.lastRenderTriangles;
        }
        rafFps = this.lastPerfStats.fps;
      } else if (!isIdle) {
        nextDrawCalls = this.lastRenderDrawCalls;
        nextTriangles = this.lastRenderTriangles;
        if (this.perfRenderTimedCount > 0) {
          // Drop a single isolated >250ms readback/GC spike inside a multi-frame window while keeping real slow frames honest
          avgRenderWorkMs =
            this.perfRenderTimedCount >= 3 && this.perfRenderMaxMs > 250
              ? (this.perfRenderCpuSumMs - this.perfRenderMaxMs) / (this.perfRenderTimedCount - 1)
              : rawSingleAvgMs;
          this.perfSmoothedRenderMs =
            this.perfSmoothedRenderMs > 0
              ? this.perfSmoothedRenderMs * 0.35 + avgRenderWorkMs * 0.65
              : avgRenderWorkMs;
        }
      }

      // Auto-Adaptive Runtime FPS Watchdog ('auto' mode ONLY): after 3 consecutive slow windows (1.5 s),
      // step down one runtime level cleanly without degrading any 3D mesh geometry!
      // Defer shader-recompiling clearcoat/shadow toggles until orbit ends to avoid mid-drag ANGLE compile spikes!
      if (!isBrowserPauseOutlier && this.qualityMode === 'auto' && this.autoStepLevel < 3) {
        const isSlowWindow =
          !isIdle &&
          this.perfRenderTimedCount > 0 &&
          rendersPerSec >= 10 &&
          (avgRenderWorkMs > 20 || rafFps < 38);
        if (isSlowWindow) {
          this.slowPerfWindowStreak++;
          if (this.slowPerfWindowStreak >= 3) {
            this.slowPerfWindowStreak = 0;
            this.autoStepLevel = (this.autoStepLevel + 1) as 1 | 2 | 3;
            if (this.isOrbitDragging) {
              this.pendingQualityProfileApply = true;
              const instantDpr =
                this.autoStepLevel >= 3
                  ? 1.0
                  : this.autoStepLevel >= 2
                    ? Math.min(this.activePixelRatio, 1.15)
                    : this.activePixelRatio;
              if (instantDpr < this.activePixelRatio - 0.005) {
                this.applyRendererPixelRatio(instantDpr);
              }
            } else {
              this.applyQualityProfile();
            }
          }
        } else if (!isIdle && this.perfRenderTimedCount > 0) {
          this.slowPerfWindowStreak = 0;
        }
      }

      // Low-FPS Auto-Eco safeguard: if live rendering stays below 12 FPS for >3 seconds on
      // non-Ultra / non-Eco mode, flag lowFpsSuggestEco so the HUD can offer a 1-click Eco switch.
      if (
        !isBrowserPauseOutlier &&
        !isIdle &&
        this.qualityMode !== 'ultra' &&
        this.qualityMode !== 'performance' &&
        rafFps < 12
      ) {
        this.lowFpsEcoDurationMs = Math.min(10_000, this.lowFpsEcoDurationMs + elapsed);
      } else if (!isBrowserPauseOutlier && (!isIdle || this.qualityMode === 'performance' || this.qualityMode === 'ultra')) {
        this.lowFpsEcoDurationMs = 0;
      }

      const nextFrameMs = Number(Math.max(0.1, this.perfSmoothedRenderMs).toFixed(1));

      this.lastPerfStats = {
        fps: rafFps,
        frameTimeMs: nextFrameMs,
        drawCalls: nextDrawCalls,
        triangles: nextTriangles,
        gpuRenderer: this.gpuRenderer,
        pixelRatio: this.activePixelRatio,
        qualityMode: this.qualityMode,
        effectiveTier: this.effectiveTier,
        rendersPerSec,
        isIdle,
        lowFpsSuggestEco:
          this.lowFpsEcoDurationMs >= 3000 &&
          this.qualityMode !== 'performance' &&
          this.qualityMode !== 'ultra',
      };

      this.perfRafCount = 0;
      this.perfRenderCount = 0;
      this.perfRenderTimedCount = 0;
      this.perfRenderCpuSumMs = 0;
      this.perfRenderMaxMs = 0;
      this.perfWindowStart = nowMs;
      this.callbacks.onPerfStats?.(this.getPerfStats());
    }
  };

  /** Cleanly stop RAF, remove listeners & free all GPU resources */
  dispose(): void {
    this.mounted = false;
    if (this.geoReadyWireTimer !== null) {
      window.clearTimeout(this.geoReadyWireTimer);
      this.geoReadyWireTimer = null;
    }
    if (this.drsRestoreTimer !== null) {
      window.clearTimeout(this.drsRestoreTimer);
      this.drsRestoreTimer = null;
    }
    if (this.cursorLightFlushTimer !== null) {
      window.clearTimeout(this.cursorLightFlushTimer);
      this.cursorLightFlushTimer = null;
    }
    this.pendingCursorLightPose = null;
    this.drsActive = false;
    this.autoStepLevel = 0;
    this.slowPerfWindowStreak = 0;
    this.pendingQualityProfileApply = false;
    this.pendingBenchInstrumentSync = false;
    this.wasPlungeAnimActive = false;
    this.lastPlungeShadowMs = 0;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.unsubscribeStore?.();
    this.unsubscribeStore = null;

    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    const dom = this.renderer?.domElement;
    if (dom) {
      dom.removeEventListener('pointermove', this.onPointerMove);
      dom.removeEventListener('pointerdown', this.onPointerDown);
      dom.removeEventListener('pointerup', this.onPointerUp);
      dom.removeEventListener('pointerleave', this.onPointerLeave);
      dom.removeEventListener('dblclick', this.onDoubleClick);
      dom.removeEventListener('contextmenu', this.onContextMenu);
      dom.removeEventListener('wheel', this.onWheel, { capture: true });
      dom.parentElement?.removeChild(dom);
    }
    window.removeEventListener('vc-canvas-pinch-zoom', this.onPinchZoomEvent as EventListener);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('pointerup', this.onWindowPointerUp);
    window.removeEventListener('pointercancel', this.onWindowPointerUp);
    this.heldArrowKeys.clear();
    this.arrowShiftHeld = false;
    this.heldMouseButtonsMask = 0;
    this.wheelPannedDuringPointer = false;
    this.spacePanActive = false;
    this.spacePannedDuringPointer = false;
    this.isPointerOverCanvas = false;

    if (this.viewWireframe) {
      this.applyWireframeMode(false);
    }
    if (this.bboxHelper) {
      this.scene?.remove(this.bboxHelper);
      this.bboxHelper.geometry.dispose();
      const mat = this.bboxHelper.material;
      if (Array.isArray(mat)) {
        for (const m of mat) m.dispose();
      } else {
        mat.dispose();
      }
      this.bboxHelper = null;
    }
    this.disposeAxesGizmo();
    this.viewShowAxes = true;
    this.viewShowBoundingBox = false;
    this.viewWireframe = false;
    this.viewShowGrid = true;
    this.viewOrthographic = false;
    this.viewMouseControl = 'orbit';
    this.lastRenderDrawCalls = 0;
    this.lastRenderTriangles = 0;

    this.flirManager?.restoreAll();
    if (this.rfWaveViz) {
      this.scene?.remove(this.rfWaveViz.group);
      this.rfWaveViz.dispose();
    }
    this.collisionViz?.dispose();
    this.burnoutFx?.dispose();
    this.breadboards?.dispose();
    this.components?.dispose();
    this.sceneObjects?.dispose();
    this.wires?.dispose();
    this.rigol?.dispose();
    this.benchInstruments?.dispose();
    this.workbench?.dispose();
    this.audio?.dispose();
    this.controls?.dispose();
    this.renderer?.dispose();

    this.flirManager = null;
    this.rfWaveViz = null;
    this.collisionViz = null;
    this.burnoutFx = null;
    this.breadboards = null;
    this.components = null;
    this.sceneObjects = null;
    this.wires = null;
    this.rigol = null;
    this.benchInstruments = null;
    this.workbench = null;
    this.audio = null;
    this.controls = null;
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.perspectiveCamera = null;
    this.orthoCamera = null;
    this.container = null;
    this.canvasRect = null;
    this.pendingHoverClient = null;
    this.pendingSceneObjectDragClient = null;
    this.pendingDragWireRebuild = false;
  }
}
