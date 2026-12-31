/**
 * CircuitLoft — Phase 3 Progressive Labs & Auto-Build Type Contracts
 */

import type {
  ComponentParameters15,
  LiveSimulationResult,
  RigolMeasurementId,
} from '../contracts';
import type { CompiledNetlistResult } from '../netlist';
import type { ElectronicsSubTrackId, TargetStudioId } from '../subtracks';
import type {
  AcSourceState,
  AcWaveformType,
  BenchModule,
  BenchModuleKind,
  IotConfigMap,
  JumperWire,
  MultimeterState,
  PlacedComponent,
  PlacedInstrument,
  PlacedSceneObject,
  PsuState,
  RigolState,
  SceneObjectCatalogId,
  WireColorId,
  WireStyle,
  WireWaypoint,
} from '../types';

export type LabTrack = 'analog' | 'modules' | 'logic' | 'hybrid' | 'ultra';

/** Phase 20: 6 University Engineering Disciplines for the Labs Hub */
export type EngineeringDiscipline =
  | 'electronics'
  | 'digital'
  | 'embedded'
  | 'telecom'
  | 'power'
  | 'bioelectronics';

export interface EngineeringDisciplineSpec {
  id: EngineeringDiscipline;
  titleFa: string;
  titleEn: string;
  subtitleFa: string;
  subtitleEn: string;
  accentHex: string;
  iconKind: 'electronics' | 'digital' | 'embedded' | 'telecom' | 'power' | 'bioelectronics';
  comingSoon?: boolean;
  comingSoonNoteFa?: string;
  comingSoonNoteEn?: string;
}

export type LabDifficulty = 'easy' | 'medium' | 'hard' | 'expert';

export interface LabBomItem {
  catalogId: string;
  labelFa: string;
  labelEn: string;
  qty: number;
  requiredValueHint?: string;
}

export interface LabCriterionResult {
  id: string;
  labelFa: string;
  labelEn: string;
  passed: boolean;
  measuredText: string;
  targetText: string;
}

export interface LabEvaluationResult {
  labId: string;
  passed: boolean;
  criteria: LabCriterionResult[];
  summaryFa: string;
  summaryEn: string;
  evaluatedAt: string;
}

export interface LabEvaluationContext {
  modules: BenchModule[];
  instruments: PlacedInstrument[];
  components: PlacedComponent[];
  wires: JumperWire[];
  sceneObjects?: PlacedSceneObject[];
  psu: PsuState;
  acSource: AcSourceState;
  rigol: RigolState;
  multimeter: MultimeterState;
  netlist: CompiledNetlistResult;
  simResult: LiveSimulationResult;
}

export interface LabPresetComponent {
  catalogId: string;
  designator?: string;
  /** Target breadboard index in `modules` (default 0 = BB1; 1 = BB2 for dual-breadboard labs) */
  boardIdx?: number;
  /** 2-pin stretch placement */
  pin1Hole?: string;
  pin2Hole?: string;
  /** Rigid multi-pin breadboard placement */
  anchorHole?: string;
  /** Phase 5: Free-standing [x, z] ESD mat pose for bench-mounted IoT/power/motor modules */
  benchPos?: [number, number];
  rotationDeg?: 0 | 90 | 180 | 270;
  /** Optional parameter / interactive state overrides */
  wiperPosition?: number;
  switchClosed?: boolean;
  params15Override?: Partial<ComponentParameters15>;
  /** Phase 5/14: IoT/MCU firmware, DIP switches & sensor preset configuration */
  iotConfig?: IotConfigMap;
}

export interface LabPresetWire {
  fromHole?: string;
  fromBoardIdx?: number;
  toHole?: string;
  toBoardIdx?: number;
  /** Phase 5: Optional [designator, pinId] addressing a bench-placed component socket directly */
  fromCompPin?: [string, string];
  toCompPin?: [string, string];
  color: WireColorId;
  style?: WireStyle;
  /** Phase 15: Optional pre-computed orthogonal flat-wire waypoints (world meters) */
  waypoints?: WireWaypoint[];
  /** Phase 15: Optional preferred horizontal channel corridor hint for flatWireRouter */
  routeChannel?: 'auto' | 'bb3-bcd' | 'bb3-ctrl' | 'left-edge' | 'right-edge';
}

export interface InstrumentPoseOverride {
  x: number;
  z: number;
  rotationY?: number;
}

export interface LabPresetSceneObject {
  catalogId: SceneObjectCatalogId;
  label?: string;
  x: number;
  y?: number;
  z: number;
  rotationY?: number;
  dimensionsM?: [number, number, number];
  colorHex?: string;
  reflectivity?: number;
}

export interface LabBenchPreset {
  /** Optional [x, z] override for primary breadboard BB1 (e.g. [-0.088, 0.05] for dual-board clock) */
  primaryBoardPos?: [number, number];
  /** Optional additional breadboard modules (e.g. BB2 side-by-side for 6-digit digital clock) */
  extraModules?: Array<{
    kind?: BenchModuleKind;
    label?: string;
    x: number;
    z: number;
    rotationY?: number;
  }>;
  /** Optional physical 3D scene objects placed on the workbench (e.g. ultrasonic targets) */
  sceneObjects?: LabPresetSceneObject[];
  /** Phase 15: Route all `'routed'` breadboard wires via Ben Eater orthogonal flatWireRouter */
  routeFlatWires?: boolean;
  usePsu?: {
    ch1V: number;
    ch1ILim?: number;
    ch1PosHole: string;
    ch1NegHole: string;
    ch1PosBoardIdx?: number;
    ch1NegBoardIdx?: number;
    ch2V?: number;
    ch2ILim?: number;
    ch2PosHole?: string;
    ch2NegHole?: string;
    outputEnabled?: boolean;
    pose?: InstrumentPoseOverride;
  };
  useAc?: {
    vrms: number;
    freqHz: number;
    waveform?: AcWaveformType;
    currentLimitA?: number;
    hotHole: string;
    hotBoardIdx?: number;
    neutralHole: string;
    neutralBoardIdx?: number;
    outputEnabled?: boolean;
    pose?: InstrumentPoseOverride;
  };
  useRigol?: {
    ch1Hole?: string;
    ch1BoardIdx?: number;
    ch1CompPin?: [string, string];
    ch1VScale?: number;
    ch1OffsetDivs?: number;
    ch1Coupling?: 'DC' | 'AC' | 'GND';
    ch2Hole?: string;
    ch2BoardIdx?: number;
    ch2CompPin?: [string, string];
    ch2VScale?: number;
    timeScaleUs?: number;
    trigLevel?: number;
    selectedMeasurements?: RigolMeasurementId[];
    pose?: InstrumentPoseOverride;
  };
  useDmm?: {
    mode: 'DCV' | 'ACV' | 'OHM' | 'CONT';
    redHole: string;
    redBoardIdx?: number;
    blackHole: string;
    blackBoardIdx?: number;
    pose?: InstrumentPoseOverride;
  };
  components: LabPresetComponent[];
  wires: LabPresetWire[];
}

export interface LabDefinition {
  id: string;
  number: number;
  track: LabTrack;
  /** Phase 20: University Engineering Discipline grouping */
  discipline: EngineeringDiscipline;
  /** Isolated 6-Sub-Track Electronics Workspace assignment */
  subTrack: ElectronicsSubTrackId;
  /** Optional destination studio for packaging this task's circuit as a Black-Box module */
  targetBlackBoxStudio?: TargetStudioId;
  /** Highlights PCB Studio workflow when completing this task (core for Digital Systems) */
  pcbFocused?: boolean;
  difficulty: LabDifficulty;
  titleFa: string;
  titleEn: string;
  subtitleFa: string;
  subtitleEn: string;
  theoryFa: string;
  theoryEn: string;
  stepsFa: string[];
  stepsEn: string[];
  expectedOutputFa: string;
  expectedOutputEn: string;
  bom: LabBomItem[];
  schematicId: string;
  buildPreset: () => LabBenchPreset;
  verify: (ctx: LabEvaluationContext) => LabEvaluationResult;
}
