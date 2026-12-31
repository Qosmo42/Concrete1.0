/**
 * CircuitLoft — Store Types, Constants & Instrument State Factories
 */

import type { StateCreator } from 'zustand';
import {
  DEFAULT_RIGOL_MEASUREMENTS,
  type ArduinoCompileError,
  type AssetManifest,
  type BurnReason,
  type ComponentParameters15,
  type FidelityMode,
  type LedColorId,
  type LiveSimulationResult,
  type ProbeTarget,
  type RfWaveChannel,
  type RfWaveScope,
  type RigolChannelId,
  type RigolMeasurementId,
  type SevenSegColorId,
} from '../../core/contracts';
import type { CompiledNetlistResult } from '../../core/netlist';
import type { VclabProjectFile } from '../../core/projectFile';
import type { LabEvaluationResult } from '../../core/labs';
import type { BlackBoxDefinition } from '../../core/blackbox';
import type {
  PcbBoardDocument,
  PcbFabSpec,
  PcbLayer,
  PcbMeanderSpec,
  PcbSampleId,
  PcbSoldermaskColor,
  PcbVisualMode,
  PcbTraceDatasheetPatch,
  PcbTraceShapeMode,
} from '../../core/pcb';
import type { WireConductorSpec } from '../../core/wirePhysics';
import type { ElectronicsSubTrackId, TargetStudioId } from '../../core/subtracks';
import type {
  AppMode,
  InstrumentTutorialId,
  LearningComponentId,
  LearningControlValues,
  LearningLessonPage,
  LearningTab,
  LearningTrackTabId,
  LessonPhysicsOutput,
} from '../../core/learning';
import type {
  PSpiceAnalysisKind,
  PSpiceAnalysisResult,
  PSpiceProfileConfig,
  SchematicDocument,
  SchematicInstrumentView,
  SchematicProbeMarker,
  SchematicSimOverlay,
  SchematicSourceKind,
  SchematicSymbolNode,
  SchematicTextAnnotation,
  SchematicWireEdge,
} from '../../core/schematic';
import type {
  AcSourceState,
  ActiveTool,
  AcWaveformType,
  BenchModule,
  BenchModuleKind,
  CameraCommand,
  CameraPreset,
  FuncGenModType,
  FuncGenState,
  FuncGenSynthMode,
  FuncGenWaveformType,
  HoverInfo,
  IotConfigMap,
  JumperWire,
  LeadConnectTarget,
  MultimeterMode,
  MultimeterState,
  PinConnection,
  PlacedComponent,
  PlacedInstrument,
  PlacedSceneObject,
  PsuState,
  RfFieldMeterAxisMode,
  RfFieldMeterBandFilter,
  RfFieldMeterDetector,
  RfFieldMeterMode,
  RfFieldMeterState,
  RfFieldMeterUnitPreset,
  RigolCoupling,
  RigolState,
  RigolTriggerMode,
  SceneObjectCatalogId,
  SelectionTarget,
  SnapEdge,
  SpectrumAnalyzerState,
  SpectrumTraceMode,
  StudioBenchSnapshot,
  StudioLang,
  StudioTheme,
  TwoPinDraftState,
  Vec3Tuple,
  ViewMouseControlMode,
  WireColorId,
  WireDraftState,
  WireEndpoint,
  WireStyle,
  WireWaypoint,
} from '../../core/types';

export const MAX_UNDO_HISTORY = 50;
export const COMPLETED_LABS_STORAGE_KEY = 'voltcraft-studio:completed-labs:v1';
export const LAB_PROGRESS_STORAGE_KEY = 'voltcraft_lab_progress_v2';

export interface LabSavedProgress {
  labId: string;
  percent: number;
  passedCount: number;
  totalCount: number;
  updatedAt: string;
  snapshot?: StudioBenchSnapshot;
}

export const RIGOL_V_SCALES: readonly number[] = [
  0.001, 0.002, 0.005,
  0.01, 0.02, 0.05,
  0.1, 0.2, 0.5,
  1, 2, 5, 10,
  20, 50, 100,
];

export const RIGOL_TIME_SCALES_US: readonly number[] = [
  0.005, 0.01, 0.02, 0.05,
  0.1, 0.2, 0.5,
  1, 2, 5,
  10, 20, 50,
  100, 200, 500,
  1_000, 2_000, 5_000,
  10_000, 20_000, 50_000,
  100_000, 200_000, 500_000,
];

export function stepSequenceValue(
  current: number,
  sequence: readonly number[],
  deltaSteps: number
): number {
  let nearestIdx = 0;
  let bestDiff = Infinity;
  for (let i = 0; i < sequence.length; i++) {
    const diff = Math.abs(Math.log10(sequence[i]) - Math.log10(Math.max(current, 1e-12)));
    if (diff < bestDiff) {
      bestDiff = diff;
      nearestIdx = i;
    }
  }
  const nextIdx = Math.max(0, Math.min(sequence.length - 1, nearestIdx + deltaSteps));
  return sequence[nextIdx];
}

export interface MovingBenchEntity {
  kind: 'module' | 'instrument' | 'scene-object';
  id: string;
}

export function createDefaultRigolState(): RigolState {
  return {
    power: true,
    running: true,
    singleArmed: false,
    activeCh: 1,
    channels: {
      1: {
        channel: 1,
        enabled: true,
        vScale: 1.0,
        offsetDivs: 0,
        coupling: 'DC',
        probeAttenuation: 1,
        probeTarget: null,
        colorHex: '#facc15',
      },
      2: {
        channel: 2,
        enabled: false,
        vScale: 1.0,
        offsetDivs: 0,
        coupling: 'DC',
        probeAttenuation: 1,
        probeTarget: null,
        colorHex: '#22d3ee',
      },
      3: {
        channel: 3,
        enabled: false,
        vScale: 1.0,
        offsetDivs: 0,
        coupling: 'DC',
        probeAttenuation: 1,
        probeTarget: null,
        colorHex: '#e879f9',
      },
      4: {
        channel: 4,
        enabled: false,
        vScale: 1.0,
        offsetDivs: 0,
        coupling: 'DC',
        probeAttenuation: 1,
        probeTarget: null,
        colorHex: '#3b82f6',
      },
    },
    timeScaleUs: 500,
    hPosDivs: 0,
    trigCh: 1,
    trigLevel: 1.5,
    trigMode: 'AUTO',
    trigSlope: 'rising',
    showMeasure: true,
    showCursor: false,
    selectedMeasurements: [...DEFAULT_RIGOL_MEASUREMENTS],
    showAllMeasure: false,
    calLugActive: false,
    displayMenuOpen: false,
    measureMenuOpen: false,
    gridBrightness: 0.65,
    displayVectors: true,
    persistence: false,
    bwLimit: false,
  };
}

export function createDefaultPsuState(): PsuState {
  return {
    power: true,
    outputEnabled: false,
    activeCh: 1,
    ch1V: 5.0,
    ch1ILim: 1.0,
    ch1ActualV: 0,
    ch1ActualA: 0,
    ch1Mode: 'OFF',
    ch2V: 12.0,
    ch2ILim: 1.0,
    ch2ActualV: 0,
    ch2ActualA: 0,
    ch2Mode: 'OFF',
    ch3V: 5.0,
    shortActive: false,
    posTarget: null,
    negTarget: null,
    ch2PosTarget: null,
    ch2NegTarget: null,
  };
}

export function createDefaultAcSourceState(): AcSourceState {
  return {
    power: true,
    outputEnabled: false,
    vrms: 12.0,
    freqHz: 50,
    waveform: 'sine',
    fineMode: false,
    currentLimitA: 2.0,
    actualVrms: 0,
    actualIrms: 0,
    ocpShort: false,
    hotTarget: null,
    neutralTarget: null,
  };
}

export function createDefaultMultimeterState(): MultimeterState {
  return {
    power: true,
    mode: 'DCV',
    hold: false,
    heldDisplay: null,
    relActive: false,
    relReference: null,
    minMaxMode: 'live',
    minValue: null,
    maxValue: null,
    autoRange: true,
    manualRangeIdx: 0,
    backlightOn: true,
    liveReading: null,
    liveUnit: 'V',
    liveFormatted: '0.000 V',
    overload: false,
    continuityBeep: false,
    redTarget: null,
    blackTarget: null,
  };
}

export function createDefaultFuncGenState(): FuncGenState {
  return {
    power: true,
    activeCh: 1,
    ch1: {
      enabled: false,
      waveform: 'sine',
      freqHz: 1_000_000,
      vpp: 5.0,
      offsetV: 0,
      load50Ohm: true,
      dutyPct: 50,
      phaseDeg: 0,
      inverted: false,
      target: null,
      gndTarget: null,
    },
    ch2: {
      enabled: false,
      waveform: 'square',
      freqHz: 10_000,
      vpp: 3.3,
      offsetV: 0,
      load50Ohm: true,
      dutyPct: 50,
      phaseDeg: 0,
      inverted: false,
      target: null,
      gndTarget: null,
    },
    synthMode: 'cw',
    modType: 'none',
    modFreqHz: 1_000,
    modDepthPct: 50,
    sweepStartHz: 100_000,
    sweepStopHz: 2_000_000,
    sweepTimeS: 2.0,
    sweepSpacing: 'lin',
    burstCycles: 5,
  };
}

export function createDefaultSpectrumAnalyzerState(): SpectrumAnalyzerState {
  return {
    power: true,
    centerFreqHz: 1_000_000,
    spanHz: 2_000_000,
    refLevelDbm: 20,
    rbwHz: 10_000,
    scaleDbPerDiv: 10,
    preampEnabled: false,
    attenDb: 10,
    traceMode: 'clear-write',
    deltaMarkerEnabled: false,
    deltaRefFreqHz: null,
    deltaRefDbm: null,
    peakRankIndex: 0,
    zeroSpan: false,
    airSenseEnabled: true,
    waterfallEnabled: true,
    tgEnabled: false,
    tgLevelDbm: -10,
    peakHold: false,
    rfInTarget: null,
    tgOutTarget: null,
  };
}

export function createDefaultRfFieldMeterState(): RfFieldMeterState {
  return {
    power: true,
    mode: 'em',
    axisMode: 'xyz',
    bandFilter: 'wideband',
    detectorMode: 'rms',
    peakHold: false,
    peakEVPerM: 0,
    peakHMaPerM: 0,
    peakSMwPerM2: 0,
    unitPreset: 'si',
    alarmEnabled: true,
    alarmThresholdPct: 50,
    frozen: false,
  };
}

export interface RigolExactEditRequest {
  field: 'vScale' | 'timeScaleUs' | 'trigLevel' | 'offsetDivs';
  channel?: RigolChannelId;
  seq: number;
}

export interface BurnoutToastEvent {
  componentId: string;
  designator: string;
  reason: BurnReason;
  seq: number;
}

export interface ContextMenuState {
  x: number;
  y: number;
  target: NonNullable<SelectionTarget> | { kind: 'canvas'; id: 'viewport' };
}

export type WorkbenchClipboardItem =
  | {
      kind: 'component';
      catalogId: string;
      sourceDesignator: string;
      value: string;
      numericValue?: number;
      bandCount?: 4 | 5;
      tolerancePercent?: number;
      rotationDeg: 0 | 90 | 180 | 270;
      pins: PinConnection[];
      benchPos?: [number, number];
      iotConfig?: IotConfigMap;
      params15?: import('../../core/contracts').ComponentParameters15;
      datasheetEdited?: boolean;
      blankEnteredKeys?: import('../../core/contracts').NumericParam15Key[];
    }
  | {
      kind: 'scene-object';
      catalogId: SceneObjectCatalogId;
      sourceLabel: string;
      x: number;
      y: number;
      z: number;
      dimensionsM: [number, number, number];
      colorHex: string;
      rotationY: number;
      lightEnabled?: boolean;
      lightIntensityLux?: number;
      lightFollowCursor?: boolean;
      lightColorHex?: string;
    }
  | {
      kind: 'module';
      catalogId: BenchModuleKind;
      sourceLabel: string;
      x: number;
      z: number;
      rotationY: number;
    }
  | {
      kind: 'instrument';
      catalogId: string;
      sourceLabel: string;
      x: number;
      z: number;
      rotationY: number;
    };

export interface WorkbenchPasteResult {
  pasted: boolean;
  mode: 'placed' | 'placing';
  label: string;
  id?: string;
}

export type DatasheetModalTab = 'datasheet' | 'pinout';

export interface DatasheetModalState {
  componentId: string;
  /** Phase 57: Optional 2D SchematicSymbolNode.id when opened in 2D Schematic Studio (even without a 3D componentId!) */
  schematicNodeId?: string;
  tab: DatasheetModalTab;
}

/** Full-page catalog datasheet opened from the Pick Devices library (before placement) */
export interface CatalogDatasheetState {
  catalogId: string;
  /** Optional selected commercial manufacturer part variant ID */
  variantId?: string;
  /** Optional existing user-saved custom part ID when inspecting a previously saved custom part */
  savedPartId?: string;
}

export type BenchSnapshot = StudioBenchSnapshot;

export interface StudioStoreState extends StudioBenchSnapshot {
  projectName: string;
  projectCreatedAt: string;
  /** Phase 14: First-class editable physical 3D scene objects (always defined array on store) */
  sceneObjects: PlacedSceneObject[];
  /** Phase 55: Always-defined Telecom RF instrument states */
  funcGen: FuncGenState;
  spectrumAnalyzer: SpectrumAnalyzerState;
  rfFieldMeter: RfFieldMeterState;

  // Derived real-time continuity & netlist
  netlist: CompiledNetlistResult;

  // Phase 2 Live Physics Simulation State
  simulationRunning: boolean;
  flirView: boolean;
  /** Electromagnetic / RF Wave Camera overlay mode (mutually exclusive with flirView) */
  rfWaveView: boolean;
  /** Active RF Wave Camera field channel: combined EM, E-field only, or H-field only */
  rfWaveChannel: RfWaveChannel;
  /** Wave Camera target mode: 'selected' (default — click a component to radiate) or 'all' */
  rfWaveScope: RfWaveScope;
  simResult: LiveSimulationResult;
  lastBurnoutEvent: BurnoutToastEvent | null;

  // Tool & interaction state
  activeTool: ActiveTool;
  placingCatalogId: string | null;
  /** Phase 20: Optional user-configured numeric value for parametric passive placement (Ω / F / H) */
  pendingPlacementValue: number | null;
  /** Full-page datasheet: per-instance datasheet overrides applied to the next placed part (never mutates factory catalog) */
  pendingPlacementParams15: Partial<import('../../core/contracts').ComponentParameters15> | null;
  placementRotationDeg: 0 | 90 | 180 | 270;
  twoPinDraft: TwoPinDraftState | null;
  wireStyle: WireStyle;
  wireColor: WireColorId;
  wireDraft: WireDraftState | null;
  probeChannelToConnect: RigolChannelId;
  activeLeadConnect: LeadConnectTarget | null;
  movingComponentId: string | null;
  movingBenchEntity: MovingBenchEntity | null;

  // Selection, hover, UI modals & preferences
  selection: SelectionTarget;
  workbenchClipboard: WorkbenchClipboardItem | null;
  workbenchClipboardPasteCount: number;
  hoverInfo: HoverInfo | null;
  contextMenu: ContextMenuState | null;
  datasheetModal: DatasheetModalState | null;
  catalogDatasheet: CatalogDatasheetState | null;
  /** User-saved custom parts created from the Full Datasheet Save flow (persisted to localStorage) */
  userSavedParts: import('../../core/userSavedParts').UserSavedPart[];
  /** Most recently saved user custom part ID so PickDevicesModal can auto-highlight it */
  lastSavedUserPartId: string | null;
  /** Open 3D wire conductor datasheet modal target wireId */
  wireDatasheetWireId: string | null;
  /** Phase 19: Live global 3D collision warning banner text (null when clear) */
  collisionWarning: { textFa: string; textEn: string } | null;
  pickModalOpen: boolean;
  theme: StudioTheme;
  lang: StudioLang;
  /** Isolated Electronics Sub-Workspace (analog | telecom | power | digital | embedded | bioelectronics) */
  activeSubTrack: ElectronicsSubTrackId;
  /** Optional sibling studio user navigated here from (`?returnStudio=telecom|power|digital`) */
  returnStudio: TargetStudioId | null;
  showPins: boolean;
  showViOverlay: boolean;
  muted: boolean;
  // Phase 45: CST Studio Suite 2026 3D View Controls
  viewShowAxes: boolean;
  viewShowBoundingBox: boolean;
  viewWireframe: boolean;
  viewShowGrid: boolean;
  viewOrthographic: boolean;
  viewMouseControl: ViewMouseControlMode;
  focusedInstrumentId: string | null;
  rigolExactEdit: RigolExactEditRequest | null;
  cameraCommand: CameraCommand | null;
  assetManifest: AssetManifest | null;

  // Phase 3 / Phase 17: Progressive Circuit Labs, Per-Lab Progress Save/Resume & Collapsible Drawer
  activeLabId: string | null;
  completedLabIds: string[];
  labProgressById: Record<string, LabSavedProgress>;
  labModalOpen: boolean;
  labSheetOpen: boolean;
  labDrawerOpen: boolean;
  lastLabEval: LabEvaluationResult | null;

  // Phase 4 / Phase 17 / Phase 53: Interactive 3D Learning Studio (strictly isolated from workbench circuit state)
  appMode: AppMode;
  learningTab: LearningTab;
  learningTrackTab: LearningTrackTabId;
  activeLessonComponentId: LearningComponentId | null;
  activeLessonPage: LearningLessonPage;
  activeSubModelCatalogId: string | null;
  activeModuleTourStepIdx: number;
  learningBoardXray: number;
  learningReturnToLabId: string | null;
  activeInstrumentTutorialId: InstrumentTutorialId;
  activeInstrumentStepIdx: number;
  learningCutaway: number;
  learningShowCallouts: boolean;
  learningControls: LearningControlValues;
  learningPhysics: LessonPhysicsOutput | null;

  // Phase 7 / Phase 41: Live Arduino C++ Code IDE & Serial Monitor
  codeEditorOpen: boolean;
  codeEditorTargetId: string | null;
  mcuSerialLogs: Record<string, string[]>;
  mcuCompileErrors: Record<string, ArduinoCompileError | null>;
  mcuDraftCode: Record<string, string>;

  // Phase 18: Universal Black-Box IC Packager & Dynamic Library
  blackBoxModalOpen: boolean;
  blackBoxDefs: BlackBoxDefinition[];
  blackBoxVersion: number;

  // Phase 9/10/17: Bidirectional 2D Schematic CAD & PSpice Pro Analysis Studio (Explicit Run Mode)
  schematicDoc: SchematicDocument;
  schematicSim: SchematicSimOverlay | null;
  schematicSimRun: boolean;
  schematicSimStale: boolean;
  schematicShowOverlay: boolean;
  schematicDirtyFrom3D: boolean;
  schematicShowV: boolean;
  schematicShowI: boolean;
  schematicShowW: boolean;
  pspiceProfile: PSpiceProfileConfig;
  pspiceResult: PSpiceAnalysisResult | null;
  pspicePlotterOpen: boolean;
  schematicInstrumentView: SchematicInstrumentView;
  schematicHistoryPast: SchematicDocument[];
  schematicHistoryFuture: SchematicDocument[];
  canSchematicUndo: boolean;
  canSchematicRedo: boolean;

  // Undo / Redo 50-step snapshot stacks
  historyPast: StudioBenchSnapshot[];
  historyFuture: StudioBenchSnapshot[];
  canUndo: boolean;
  canRedo: boolean;

  // ===== Bench Module Actions =====
  addBenchModule: (
    catalogId: BenchModuleKind,
    pos?: { x: number; z: number; rotationY?: number; attachedToId?: string; attachedEdge?: SnapEdge }
  ) => BenchModule | null;
  moveBenchModule: (
    id: string,
    x: number,
    z: number,
    rotationY?: number,
    attachedToId?: string,
    attachedEdge?: SnapEdge
  ) => void;
  rotateBenchModule: (id: string, deltaDeg?: 90 | -90) => void;
  attachPowerRailToModule: (moduleId: string, side?: 'north' | 'south') => BenchModule | null;
  detachPowerRailsFromModule: (moduleId: string) => void;
  removeBenchModule: (id: string) => void;

  // ===== Phase 14/54: Physical 3D Scene Objects & Optical Light Sources Actions =====
  addSceneObject: (
    catalogId: SceneObjectCatalogId,
    pos?: {
      x?: number;
      y?: number;
      z?: number;
      rotationY?: number;
      dimensionsM?: [number, number, number];
      colorHex?: string;
      label?: string;
      lightEnabled?: boolean;
      lightIntensityLux?: number;
      lightFollowCursor?: boolean;
      lightColorHex?: string;
    }
  ) => PlacedSceneObject | null;
  moveSceneObject: (
    id: string,
    x: number,
    z: number,
    y?: number,
    rotationY?: number,
    historyFromPose?: { x: number; z: number; y?: number; rotationY?: number }
  ) => void;
  /** High-frequency zero-undo-history pose update for live cursor-following light probe */
  setSceneObjectPoseLive: (id: string, x: number, z: number, y?: number) => void;
  updateSceneObject: (
    id: string,
    patch: Partial<
      Pick<
        PlacedSceneObject,
        | 'label'
        | 'x'
        | 'y'
        | 'z'
        | 'rotationY'
        | 'dimensionsM'
        | 'colorHex'
        | 'reflectivity'
        | 'lightEnabled'
        | 'lightIntensityLux'
        | 'lightFollowCursor'
        | 'lightColorHex'
      >
    >,
    options?: { skipHistory?: boolean }
  ) => void;
  removeSceneObject: (id: string) => void;

  // ===== Instrument Actions =====
  addInstrument: (
    catalogId: string,
    pos?: { x: number; z: number; rotationY?: number }
  ) => PlacedInstrument | null;
  moveInstrument: (id: string, x: number, z: number, rotationY?: number) => void;
  rotateInstrument: (id: string, deltaDeg?: 90 | -90) => void;
  removeInstrument: (id: string) => void;
  setFocusedInstrument: (id: string | null) => void;
  requestRigolExactEdit: (req: Omit<RigolExactEditRequest, 'seq'> | null) => void;

  // ===== Picked Devices & Placement =====
  addPickedDevice: (catalogId: string) => void;
  removePickedDevice: (catalogId: string) => void;
  startPlacingDevice: (
    catalogId: string,
    customNumericValue?: number | null,
    params15Overrides?: Partial<import('../../core/contracts').ComponentParameters15> | null
  ) => void;
  setPendingPlacementValue: (value: number | null) => void;
  rotatePlacement: (deltaDeg?: 90 | -90) => void;
  cancelActiveDraft: () => void;

  // ===== 2-Click Pin-to-Pin & Component Actions =====
  setTwoPinPin1: (endpoint: WireEndpoint) => void;
  updateTwoPinHover: (endpoint: WireEndpoint | null) => void;
  commitTwoPinPlacement: (pin2: WireEndpoint) => PlacedComponent | null;
  placeRigidComponent: (
    catalogId: string,
    boardId: string,
    anchorHoleId: string,
    rotationDeg?: 0 | 90 | 180 | 270
  ) => PlacedComponent | null;
  placeBenchComponent: (
    catalogId: string,
    x: number,
    z: number,
    rotationDeg?: 0 | 90 | 180 | 270
  ) => PlacedComponent | null;
  moveBenchComponent: (
    componentId: string,
    x: number,
    z: number,
    rotationDeg?: 0 | 90 | 180 | 270
  ) => void;
  updateIotConfig: (
    componentId: string,
    patch: IotConfigMap
  ) => void;
  triggerIotPulse: (
    componentId: string,
    action: 'reset' | 'boot' | 'motion' | 'card-auth' | 'card-unknown' | 'card-remove' | 'test-toggle'
  ) => void;
  startMovingComponent: (componentId: string) => void;
  startMovingEntity: (kind: MovingBenchEntity['kind'], id: string) => void;
  repositionComponent: (
    componentId: string,
    pins: PinConnection[],
    rotationDeg?: 0 | 90 | 180 | 270
  ) => void;
  updateComponentValue: (
    componentId: string,
    rawInput: string
  ) => { valid: boolean; formatted?: string };
  updateComponentBands: (componentId: string, bandCount: 4 | 5) => void;
  rotateComponent: (componentId: string, deltaDeg?: 90 | -90) => boolean;
  removeComponent: (componentId: string) => void;

  // ===== Phase 2: 15-Factor Parameters, Fidelity, Interactive Parts & Burnout/Repair =====
  updateComponentParam15: <K extends keyof ComponentParameters15>(
    componentId: string,
    key: K,
    value: ComponentParameters15[K],
    options?: { skipHistory?: boolean }
  ) => void;
  /** Phase 48: Restore a placed component's datasheet parameters back to its immutable factory default (or clear blank fields) */
  resetComponentDatasheet: (componentId: string) => void;
  /** Phase 48: Clear a single user-entered field on a custom-blank (`*-custom-blank`) component */
  clearComponentParam15Key: (componentId: string, key: import('../../core/contracts').NumericParam15Key) => void;
  /** Phase 48: Switch polarity/channel (NPN/PNP or N-Ch/P-Ch) on custom-blank BJT/MOSFET parts */
  setCustomComponentPolarity: (componentId: string, polarity: 'npn' | 'pnp' | 'nch' | 'pch') => void;
  setComponentFidelityOverride: (componentId: string, mode: FidelityMode | null) => void;
  setPotentiometerWiper: (componentId: string, wiper01: number) => void;
  toggleSwitchState: (componentId: string) => void;
  setLedColor: (componentId: string, color: LedColorId) => void;
  setSevenSegColor: (componentId: string, color: SevenSegColorId) => void;
  repairComponent: (componentId: string) => void;
  repairAllComponents: () => void;
  dismissBurnoutToast: () => void;

  // ===== Phase 2: Live Simulation Engine Controls =====
  setSimulationRunning: (running: boolean) => void;
  toggleSimulationRunning: () => void;
  setGlobalFidelity: (mode: FidelityMode) => void;
  setFlirView: (enabled: boolean) => void;
  toggleFlirView: () => void;
  setRfWaveView: (enabled: boolean) => void;
  toggleRfWaveView: () => void;
  setRfWaveChannel: (ch: RfWaveChannel) => void;
  setRfWaveScope: (scope: RfWaveScope) => void;
  stepSimulation: (dtSec: number) => LiveSimulationResult;

  // ===== Dual-Mode Jumper Wire Actions =====
  setWireStyle: (style: WireStyle) => void;
  setWireColor: (color: WireColorId) => void;
  startWireDraft: (start: WireEndpoint) => void;
  addWireDraftWaypoint: (waypoint: WireWaypoint) => void;
  popWireDraftWaypoint: () => void;
  updateWireDraftHover: (hole: WireEndpoint | null) => void;
  commitWireDraft: (end: WireEndpoint) => JumperWire | null;
  addWire: (wire: Omit<JumperWire, 'id'>) => JumperWire | null;
  updateWireColor: (wireId: string, color: WireColorId) => void;
  updateWireStyle: (wireId: string, style: WireStyle) => void;
  updateWireConductor: (
    wireId: string,
    conductor: WireConductorSpec | undefined,
    options?: { skipHistory?: boolean }
  ) => void;
  convertAllWiresStyle: (targetStyle: WireStyle, clearCustomWaypoints?: boolean) => void;
  updateWireWaypoint: (wireId: string, index: number, waypoint: WireWaypoint) => void;
  clearWireWaypoints: (wireId: string) => void;
  removeWire: (wireId: string) => void;

  // ===== RIGOL DS1054Z Actions =====
  toggleRigolPower: () => void;
  toggleRigolRunStop: () => void;
  triggerRigolSingle: () => void;
  triggerRigolAuto: () => void;
  setRigolActiveChannel: (ch: RigolChannelId) => void;
  toggleRigolChannel: (ch: RigolChannelId) => void;
  setRigolChannelVScale: (ch: RigolChannelId, vScale: number) => void;
  stepRigolChannelVScale: (ch: RigolChannelId, deltaSteps: number) => void;
  setRigolChannelOffset: (ch: RigolChannelId, offsetDivs: number) => void;
  stepRigolChannelOffset: (ch: RigolChannelId, delta: number) => void;
  setRigolChannelCoupling: (ch: RigolChannelId, coupling: RigolCoupling) => void;
  setRigolChannelProbeAttenuation: (ch: RigolChannelId, atten: 1 | 10) => void;
  setRigolTimeScale: (timeScaleUs: number) => void;
  stepRigolTimeScale: (deltaSteps: number) => void;
  setRigolHPos: (hPosDivs: number) => void;
  stepRigolHPos: (delta: number) => void;
  setRigolTrigChannel: (ch: RigolChannelId) => void;
  setRigolTrigLevel: (volts: number) => void;
  stepRigolTrigLevel: (delta: number) => void;
  setRigolTrigMode: (mode: RigolTriggerMode) => void;
  toggleRigolTrigSlope: () => void;
  toggleRigolMeasure: () => void;
  toggleRigolAllMeasure: () => void;
  toggleRigolCursor: () => void;
  toggleRigolMeasurement: (id: RigolMeasurementId) => void;
  setRigolMeasurements: (ids: RigolMeasurementId[]) => void;
  resetRigolDefaults: () => void;
  toggleRigolDisplayMenu: () => void;
  toggleRigolMeasureMenu: () => void;
  setRigolGridBrightness: (brightness: number) => void;
  toggleRigolDisplayVectors: () => void;
  toggleRigolPersistence: () => void;
  toggleRigolBwLimit: () => void;
  setProbeChannelToConnect: (ch: RigolChannelId) => void;
  connectRigolProbe: (ch: RigolChannelId, target: ProbeTarget | null) => void;
  toggleRigolCalProbe: (ch?: RigolChannelId) => void;

  // ===== MATRIX MPS-3005H-3 DC PSU Actions =====
  togglePsuPower: () => void;
  togglePsuOutput: () => void;
  setPsuActiveCh: (ch: 1 | 2) => void;
  setPsuVoltage: (ch: 1 | 2, volts: number) => void;
  stepPsuVoltageCoarse: (ch: 1 | 2, delta: number) => void;
  stepPsuVoltageFine: (ch: 1 | 2, delta: number) => void;
  setPsuCurrentLimit: (ch: 1 | 2, amps: number) => void;
  stepPsuCurrentAtomic: (ch: 1 | 2, delta: number) => void;
  connectPsuLead: (ch: 1 | 2, polarity: 'pos' | 'neg', target: WireEndpoint | null) => void;
  disconnectPsuChannelLeads: (ch: 1 | 2) => void;

  // ===== APS-500X AC Power Source Actions =====
  toggleAcPower: () => void;
  toggleAcOutput: () => void;
  setAcVrms: (vrms: number) => void;
  stepAcVrmsAtomic: (delta: number) => void;
  setAcFreqHz: (freqHz: number) => void;
  toggleAcFineMode: () => void;
  stepAcFreqDecade: (delta: -1 | 1) => void;
  stepAcFreqAtomic: (delta: number) => void;
  setAcWaveform: (waveform: AcWaveformType) => void;
  setAcCurrentLimit: (amps: number) => void;
  connectAcLead: (terminal: 'hot' | 'neutral', target: WireEndpoint | null) => void;
  disconnectAcLeads: () => void;

  // ===== ROLLS MU118 Digital Multimeter Actions =====
  toggleDmmPower: () => void;
  setDmmMode: (mode: MultimeterMode) => void;
  stepDmmMode: (delta: number) => void;
  toggleDmmHold: () => void;
  toggleDmmRel: () => void;
  cycleDmmMinMax: () => void;
  cycleDmmRange: () => void;
  toggleDmmBacklight: () => void;
  connectDmmProbe: (terminal: 'red' | 'black', target: WireEndpoint | null) => void;
  disconnectDmmProbes: () => void;

  // ===== Phase 55/56: RIGOL DG1022Z DDS Function Generator Actions =====
  toggleFuncGenPower: () => void;
  setFuncGenActiveCh: (ch: 1 | 2) => void;
  toggleFuncGenChannel: (ch: 1 | 2) => void;
  setFuncGenWaveform: (ch: 1 | 2, waveform: FuncGenWaveformType) => void;
  setFuncGenFreqHz: (ch: 1 | 2, freqHz: number) => void;
  stepFuncGenFreqDecade: (ch: 1 | 2, delta: -1 | 1) => void;
  setFuncGenVpp: (ch: 1 | 2, vpp: number) => void;
  setFuncGenOffsetV: (ch: 1 | 2, offsetV: number) => void;
  setFuncGenDutyPct: (ch: 1 | 2, dutyPct: number) => void;
  setFuncGenPhaseDeg: (ch: 1 | 2, phaseDeg: number) => void;
  toggleFuncGenLoadImpedance: (ch: 1 | 2) => void;
  toggleFuncGenInvert: (ch: 1 | 2) => void;
  setFuncGenSynthMode: (mode: FuncGenSynthMode) => void;
  setFuncGenModType: (modType: FuncGenModType) => void;
  setFuncGenModParams: (patch: { modFreqHz?: number; modDepthPct?: number }) => void;
  setFuncGenSweepParams: (patch: {
    sweepStartHz?: number;
    sweepStopHz?: number;
    sweepTimeS?: number;
    sweepSpacing?: 'lin' | 'log';
  }) => void;
  setFuncGenBurstCycles: (cycles: number) => void;
  copyFuncGenCh1ToCh2: () => void;
  connectFuncGenLead: (ch: 1 | 2, polarity: 'sig' | 'gnd', target: WireEndpoint | null) => void;
  disconnectFuncGenLeads: (ch?: 1 | 2) => void;

  // ===== Phase 55/56: RIGOL DSA815-TG Spectrum Analyzer Actions =====
  toggleSpectrumPower: () => void;
  setSpectrumCenterFreqHz: (freqHz: number) => void;
  setSpectrumSpanHz: (spanHz: number) => void;
  setSpectrumFullSpan: () => void;
  toggleSpectrumZeroSpan: () => void;
  setSpectrumRefLevelDbm: (dbm: number) => void;
  setSpectrumScaleDbPerDiv: (scale: 10 | 5 | 2) => void;
  setSpectrumRbwHz: (rbwHz: number) => void;
  toggleSpectrumPreamp: () => void;
  setSpectrumAttenDb: (attenDb: 0 | 10 | 20 | 30) => void;
  setSpectrumTraceMode: (mode: SpectrumTraceMode) => void;
  toggleSpectrumDeltaMarker: () => void;
  stepSpectrumNextPeak: () => void;
  setSpectrumPeakToCenter: () => void;
  toggleSpectrumAirSense: () => void;
  toggleSpectrumWaterfall: () => void;
  toggleSpectrumTg: () => void;
  setSpectrumTgLevelDbm: (dbm: number) => void;
  toggleSpectrumPeakHold: () => void;
  autoTuneSpectrumToPeak: () => void;
  presetSpectrumAnalyzer: () => void;
  connectSpectrumLead: (port: 'rfin' | 'tgout', target: WireEndpoint | null) => void;
  disconnectSpectrumLeads: () => void;

  // ===== Phase 55/56: Handheld 3-Axis Selective RF Field Analyzer (SRM-6G) Actions =====
  toggleRfFieldMeterPower: () => void;
  setRfFieldMeterMode: (mode: RfFieldMeterMode) => void;
  cycleRfFieldMeterMode: () => void;
  setRfFieldMeterAxis: (axis: RfFieldMeterAxisMode) => void;
  cycleRfFieldMeterAxis: () => void;
  setRfFieldMeterBand: (band: RfFieldMeterBandFilter) => void;
  cycleRfFieldMeterBand: () => void;
  setRfFieldMeterDetector: (det: RfFieldMeterDetector) => void;
  toggleRfFieldMeterPeakHold: () => void;
  resetRfFieldMeterPeak: () => void;
  setRfFieldMeterUnit: (unit: RfFieldMeterUnitPreset) => void;
  toggleRfFieldMeterUnit: () => void;
  toggleRfFieldMeterAlarm: () => void;
  cycleRfFieldMeterAlarmThreshold: () => void;
  toggleRfFieldMeterFreeze: () => void;

  // ===== Unified Lead/Probe Connector =====
  startConnectingLead: (target: LeadConnectTarget) => void;
  connectActiveLeadToHole: (boardId: string, holeId: string) => void;

  // ===== Selection, UI, Camera, History & Persistence =====
  setActiveTool: (tool: ActiveTool) => void;
  setSelection: (sel: SelectionTarget) => void;
  deleteSelection: () => void;
  copySelection: (explicitTarget?: NonNullable<SelectionTarget>) => WorkbenchClipboardItem | null;
  pasteClipboard: () => WorkbenchPasteResult | null;
  openContextMenu: (menu: ContextMenuState) => void;
  closeContextMenu: () => void;
  openDatasheetModal: (componentId: string, tab?: DatasheetModalTab) => void;
  openSchematicDatasheetModal: (nodeId: string, tab?: DatasheetModalTab) => void;
  setDatasheetModalTab: (tab: DatasheetModalTab) => void;
  closeDatasheetModal: () => void;
  openCatalogDatasheet: (catalogId: string, variantId?: string, savedPartId?: string) => void;
  closeCatalogDatasheet: () => void;
  saveUserCustomPart: (
    input: import('../../core/userSavedParts').SaveUserCustomPartInput
  ) => import('../../core/userSavedParts').UserSavedPart | null;
  deleteUserCustomPart: (id: string) => void;
  clearLastSavedUserPartId: () => void;
  openWireDatasheet: (wireId: string) => void;
  closeWireDatasheet: () => void;
  setHoverInfo: (info: HoverInfo | null) => void;
  setCollisionWarning: (warning: { textFa: string; textEn: string } | null) => void;
  setPickModalOpen: (open: boolean) => void;
  setTheme: (theme: StudioTheme) => void;
  toggleTheme: () => void;
  setLang: (lang: StudioLang) => void;
  toggleLang: () => void;
  setActiveSubTrack: (
    track: ElectronicsSubTrackId,
    options?: { skipAutoRestore?: boolean; preserveWorkbench?: boolean }
  ) => void;
  setReturnStudio: (studio: TargetStudioId | null) => void;
  setShowPins: (show: boolean) => void;
  toggleShowPins: () => void;
  setShowViOverlay: (show: boolean) => void;
  toggleShowViOverlay: () => void;
  setMuted: (muted: boolean) => void;
  toggleMuted: () => void;
  toggleViewShowAxes: (next?: boolean) => void;
  toggleViewShowBoundingBox: (next?: boolean) => void;
  toggleViewWireframe: (next?: boolean) => void;
  toggleViewShowGrid: (next?: boolean) => void;
  toggleViewOrthographic: (next?: boolean) => void;
  setViewMouseControl: (mode: ViewMouseControlMode) => void;
  issueCameraCommand: (preset: CameraPreset, targetId?: string, targetPos?: Vec3Tuple) => void;
  setAssetManifest: (manifest: AssetManifest) => void;

  undo: () => boolean;
  redo: () => boolean;
  newProject: () => void;
  setProjectName: (name: string) => void;
  exportVclabProject: () => VclabProjectFile;
  loadVclabProject: (project: VclabProjectFile) => void;
  autoSave: () => boolean;
  restoreAutoSave: () => boolean;

  // ===== Phase 3 / Phase 17: Progressive Circuit Labs Actions =====
  openLabModal: () => void;
  closeLabModal: () => void;
  openLabSheet: () => void;
  closeLabSheet: () => void;
  setLabDrawerOpen: (open: boolean) => void;
  startLab: (labId: string) => void;
  exitLab: () => void;
  autoBuildLab: (labId: string) => boolean;
  evaluateActiveLab: () => LabEvaluationResult | null;
  saveActiveLabProgress: () => void;
  resumeSavedLab: (labId: string) => boolean;
  clearLabProgress: (labId: string) => void;

  // ===== Phase 4 / Phase 17 / Phase 53: Interactive 3D Learning Studio Actions =====
  enterLearningMode: (tab?: LearningTab, initialTrack?: LearningTrackTabId) => void;
  exitLearningMode: () => void;
  setLearningTab: (tab: LearningTab) => void;
  setLearningTrackTab: (tab: LearningTrackTabId) => void;
  selectLearningComponent: (id: LearningComponentId | null, initialSubModelCatalogId?: string | null) => void;
  setActiveLessonPage: (page: LearningLessonPage) => void;
  selectLearningSubModel: (catalogId: string | null) => void;
  setModuleTourStep: (stepIdx: number) => void;
  setLearningBoardXray: (xray01: number) => void;
  setLearningReturnToLabId: (labId: string | null) => void;
  openLessonForCatalogId: (catalogId: string, returnToLabId?: string | null) => boolean;
  setLearningCutaway: (cutaway01: number) => void;
  toggleLearningCallouts: () => void;
  setLearningControl: (key: string, value: number | boolean) => void;
  applyLearningPresetControls: (controls: LearningControlValues, boardXray?: number) => void;
  stepLearningPhysics: (dtSec: number) => LessonPhysicsOutput | null;
  resetLearningBurnout: () => void;
  selectInstrumentTutorial: (id: InstrumentTutorialId) => void;
  setInstrumentTutorialStep: (stepIdx: number) => void;

  // ===== Phase 7 / Phase 41: Arduino C++ Code Editor & Serial Monitor Actions =====
  openCodeEditor: (compId?: string | null) => void;
  closeCodeEditor: () => void;
  setCodeEditorTarget: (compId: string | null) => void;
  setMcuDraftCode: (compId: string, code: string) => void;
  verifyArduinoSketch: (
    compId: string,
    code: string
  ) => { ok: boolean; error?: ArduinoCompileError };
  uploadArduinoSketch: (
    compId: string,
    code: string
  ) => { ok: boolean; error?: ArduinoCompileError };
  stopArduinoSketch: (compId: string) => void;
  resetMcuSketch: (compId: string) => void;
  sendMcuSerialInput: (compId: string, text: string) => boolean;
  clearMcuSerial: (compId: string) => void;

  // ===== Phase 9: Bidirectional 2D Schematic CAD Studio Actions =====
  enterSchematicMode: () => void;
  exitSchematicMode: () => void;
  syncSchematicFromWorkbench: () => void;
  applySchematicToWorkbench: () => boolean;
  addSchematicNode: (spec: {
    catalogId: string;
    x: number;
    y: number;
    rotationDeg?: 0 | 90 | 180 | 270;
    designator?: string;
    designatorPrefix?: string;
    value?: string;
    numericValue?: number;
    ledColor?: LedColorId;
    sourceKind?: SchematicSourceKind;
    voltageV?: number;
    freqHz?: number;
    waveform?: AcWaveformType;
    iotConfig?: Record<string, string | number | boolean>;
    switchClosed?: boolean;
  }) => SchematicSymbolNode;
  moveSchematicNode: (nodeId: string, x: number, y: number) => void;
  rotateSchematicNode: (nodeId: string, deltaDeg?: 90 | -90) => void;
  mirrorSchematicNode: (nodeId: string) => void;
  duplicateSchematicNode: (nodeId: string) => SchematicSymbolNode | null;
  updateSchematicNodeValue: (
    nodeId: string,
    rawInput: string
  ) => { valid: boolean; formatted?: string };
  updateSchematicNodeProps: (
    nodeId: string,
    patch: Partial<
      Pick<
        SchematicSymbolNode,
        | 'value'
        | 'numericValue'
        | 'ledColor'
        | 'voltageV'
        | 'freqHz'
        | 'waveform'
        | 'iotConfig'
        | 'wiperPosition'
        | 'switchClosed'
        | 'params15'
        | 'blankEnteredKeys'
        | 'datasheetEdited'
        | 'labelOffset'
        | 'labelHidden'
      >
    >
  ) => void;
  removeSchematicNode: (nodeId: string) => void;
  addSchematicWire: (wire: {
    points?: Array<[number, number]>;
    fromNodeId?: string;
    fromPinId?: string;
    toNodeId?: string;
    toPinId?: string;
    waypoints?: Array<[number, number]>;
    color?: string;
  }) => SchematicWireEdge | null;
  removeSchematicWire: (wireId: string) => void;
  updateSchematicWireConductor: (wireId: string, conductor: WireConductorSpec | undefined) => void;
  addSchematicAnnotation: (
    spec: Omit<SchematicTextAnnotation, 'id'> & { id?: string }
  ) => SchematicTextAnnotation;
  updateSchematicAnnotation: (
    id: string,
    patch: Partial<Omit<SchematicTextAnnotation, 'id'>>,
    options?: { skipHistory?: boolean }
  ) => void;
  moveSchematicAnnotation: (id: string, x: number, y: number) => void;
  duplicateSchematicAnnotation: (id: string) => SchematicTextAnnotation | null;
  removeSchematicAnnotation: (id: string) => void;
  autoLayoutSchematic: () => void;
  clearSchematic: () => void;
  schematicUndo: () => boolean;
  schematicRedo: () => boolean;
  toggleSchematicOverlay: () => void;
  runSchematicSimulation: () => SchematicSimOverlay | null;
  stopSchematicSimulation: () => void;
  stepSchematicSimulation: () => SchematicSimOverlay | null;
  toggleSchematicShowV: () => void;
  toggleSchematicShowI: () => void;
  toggleSchematicShowW: () => void;
  dismissSchematicBiasBadge: (badgeId: string) => void;
  restoreSchematicBiasBadges: () => void;
  addSchematicProbe: (
    probe: Omit<SchematicProbeMarker, 'id' | 'color'> & { id?: string; color?: string }
  ) => SchematicProbeMarker;
  updateSchematicProbe: (probeId: string, patch: Partial<SchematicProbeMarker>) => void;
  removeSchematicProbe: (probeId: string) => void;
  setPspiceProfile: (patch: Partial<PSpiceProfileConfig>) => void;
  runPspiceAnalysis: (
    kindOverride?: PSpiceAnalysisKind,
    targetView?: 'analyzer' | 'scope'
  ) => PSpiceAnalysisResult | null;
  setPspicePlotterOpen: (open: boolean) => void;
  setSchematicVisualMode: (mode: 'ieee' | 'physical') => void;
  openSchematicInstrument: (view: 'scope' | 'analyzer' | 'dmm') => void;
  closeSchematicInstrument: () => void;

  // ===== Phase 18 / Phase 45: Universal Black-Box IC Actions =====
  openBlackBoxModal: () => void;
  closeBlackBoxModal: () => void;
  saveBlackBoxDefinition: (def: BlackBoxDefinition) => BlackBoxDefinition;
  importBlackBoxDefinition: (
    rawJsonOrDef: string | BlackBoxDefinition
  ) => { ok: boolean; saved?: BlackBoxDefinition; error?: string };
  deleteBlackBoxDefinition: (id: string) => void;

  // ===== Phase 34 / Phase 50: CircuitLoft PCB Studio State & Manual Editor Actions =====
  pcbDoc: PcbBoardDocument | null;
  pcbEditorMode: 'auto' | 'manual';
  pcbVisualMode: PcbVisualMode;
  pcbVisualModeUserPinned: boolean;
  setPcbVisualMode: (mode: PcbVisualMode) => void;
  pcbUndoStack: PcbBoardDocument[];
  pcbRedoStack: PcbBoardDocument[];
  canPcbUndo: boolean;
  canPcbRedo: boolean;
  enterPcbMode: () => void;
  exitPcbMode: () => void;
  initPcbForSession: () => PcbBoardDocument;
  syncPcbFromWorkbench: () => PcbBoardDocument;
  newBlankPcb: (options?: {
    widthMm?: number;
    heightMm?: number;
    thicknessMm?: number;
    soldermask?: PcbSoldermaskColor;
    fabSpec?: Partial<PcbFabSpec>;
    boardName?: string;
  }) => PcbBoardDocument;
  loadSamplePcb: (sampleId: PcbSampleId) => PcbBoardDocument;
  setPcbDocWithHistory: (nextDoc: PcbBoardDocument, markManual?: boolean) => void;
  pcbUndo: () => boolean;
  pcbRedo: () => boolean;
  pcbAutoPlace: () => void;
  pcbAutoRoute: () => void;
  pcbClearTraces: () => void;
  pcbAddPart: (
    catalogId: string,
    xMm: number,
    yMm: number,
    rotationDeg?: 0 | 90 | 180 | 270,
    options?: { designator?: string; value?: string }
  ) => string | null;
  pcbMovePart: (footprintId: string, xMm: number, yMm: number, ripupConnected?: boolean) => void;
  pcbMoveFootprintLabel: (
    footprintId: string,
    offsetMm: { dx: number; dy: number } | undefined
  ) => void;
  pcbSetFootprintLabelHidden: (footprintId: string, hidden: boolean) => void;
  pcbRotatePart: (footprintId: string, dir?: 'cw' | 'ccw', ripupConnected?: boolean) => void;
  pcbDeletePart: (footprintId: string) => void;
  pcbCommitManualRoute: (options: {
    startPad?: { footprintId: string; padId: string } | null;
    endPad?: { footprintId: string; padId: string } | null;
    explicitNetId?: string | null;
    segments: Array<{
      layer: PcbLayer;
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      shapeMode?: PcbTraceShapeMode;
      meanderSpec?: PcbMeanderSpec;
      shapeGroupId?: string;
      baseEndpoints?: [[number, number], [number, number]];
    }>;
    vias?: Array<{ xMm: number; yMm: number }>;
    widthMm?: number;
    shapeMode?: PcbTraceShapeMode;
    meanderSpec?: PcbMeanderSpec;
  }) => {
    assignedNetId: string | null;
    blockedReasonFa?: string;
    blockedReasonEn?: string;
  };
  pcbAddVia: (xMm: number, yMm: number, netId?: string | null) => void;
  pcbDeleteTrace: (traceId: string) => void;
  pcbDeleteNetTraces: (netId: string) => void;
  pcbDeleteVia: (viaId: string) => void;
  pcbFlipTraceLayer: (traceId: string) => void;
  pcbSetTraceWidth: (traceId: string, widthMm: number, applyToWholeNet?: boolean) => void;
  pcbUpdateTraceDatasheet: (
    traceId: string,
    patch: PcbTraceDatasheetPatch,
    scope?: 'segment' | 'net'
  ) => void;
  pcbConvertTraceToMeander: (
    traceId: string,
    specPatch: Partial<PcbMeanderSpec>,
    targetLengthMm?: number
  ) => { traceId: string; groupId: string; totalLengthMm: number; addedLengthMm: number } | null;
  pcbStraightenTrace: (traceId: string) => string | null;
  pcbSetNetWidthOverride: (netId: string, widthMm: number) => void;
  pcbSetNetCurrentAmps: (netId: string, currentAmps: number) => void;
  pcbAssignPadNet: (footprintId: string, padId: string, netId: string | null) => void;
  pcbRenameNet: (oldNetId: string, newNetId: string) => void;
  pcbResizeBoard: (widthMm: number, heightMm: number) => void;
  pcbUpdateFabSpec: (patch: {
    fabSpec?: Partial<PcbFabSpec>;
    thicknessMm?: number;
    soldermask?: PcbSoldermaskColor;
    showGndPour?: boolean;
    boardName?: string;
    cornerRadiusMm?: number;
    mountingHolesEnabled?: boolean;
  }) => void;
}

export type StudioState = StudioStoreState;
export type StudioSliceCreator<T> = StateCreator<StudioStoreState, [], [], T>;
