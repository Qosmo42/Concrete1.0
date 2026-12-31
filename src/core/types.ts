/**
 * CircuitLoft — Shared Core Domain Types (Phase 1 + Phase 2)
 */

import type {
  AppMode,
  BurnReason,
  ComponentParameters15,
  FidelityMode,
  NumericParam15Key,
  ProbeTarget,
  RigolChannelId,
  RigolMeasurementId,
} from './contracts';
import type { WireConductorSpec } from './wirePhysics';

export type { AppMode };

export type Vec3Tuple = [number, number, number];

export type BenchModuleKind = 'bb-830' | 'bb-core-630' | 'bb-power-rail';

export type SnapEdge = 'north' | 'south' | 'east' | 'west';

export interface BenchModule {
  id: string;
  kind: BenchModuleKind;
  catalogId: string;
  label: string;
  /** World coordinates on workbench in SI meters (Y = 0 sits on ESD mat) */
  x: number;
  y: number;
  z: number;
  /** Rotation around Y axis in radians (typically 0, PI/2, PI, 3*PI/2) */
  rotationY: number;
  attachedToId?: string;
  attachedEdge?: SnapEdge;
}

export interface PlacedInstrument {
  id: string;
  catalogId: string;
  label: string;
  x: number;
  y: number;
  z: number;
  rotationY: number;
}

/** Phase 14/54: First-class editable physical 3D scene objects for ultrasonic/optical/spatial interaction */
export type SceneObjectShape =
  | 'cube'
  | 'cuboid'
  | 'sphere'
  | 'cylinder'
  | 'wall'
  | 'light-candle'
  | 'light-cursor';

export type SceneObjectCatalogId =
  | 'obj-cube'
  | 'obj-cuboid'
  | 'obj-sphere'
  | 'obj-cylinder'
  | 'obj-wall'
  | 'obj-light-candle'
  | 'obj-light-cursor';

export interface PlacedSceneObject {
  id: string;
  catalogId: SceneObjectCatalogId;
  shape: SceneObjectShape;
  label: string;
  /** World position on workbench in SI meters (y = 0 rests bottom face flush on ESD mat) */
  x: number;
  y: number;
  z: number;
  /** Rotation around Y axis in radians */
  rotationY: number;
  /** Physical bounding dimensions [widthX, heightY, depthZ] in meters */
  dimensionsM: [number, number, number];
  /** Surface color hex */
  colorHex: string;
  /** Acoustic reflectivity (0..1) for HC-SR04 raycasting */
  reflectivity?: number;
  /** Phase 54: Optical light source ON/OFF switch (default true for light sources) */
  lightEnabled?: boolean;
  /** Phase 54: Reference illuminance in lux at ~4–5 cm (adjustable 50..1000 lux) */
  lightIntensityLux?: number;
  /** Phase 54: When true, hovers over bench and smoothly follows the mouse cursor (`obj-light-cursor`) */
  lightFollowCursor?: boolean;
  /** Phase 54: Emitted optical light tint hex (e.g. '#ffb347' warm candle, '#e0f2fe' daylight LED) */
  lightColorHex?: string;
}

export interface WireEndpoint {
  boardId: string;
  holeId: string;
}

/** Special boardId sentinel for wires/probes terminating directly on a bench-placed component's socket/pin */
export const COMP_ENDPOINT_BOARD_ID = '__comp__';

export function makeComponentPinEndpoint(componentId: string, pinId: string): WireEndpoint {
  return { boardId: COMP_ENDPOINT_BOARD_ID, holeId: `${componentId}:${pinId}` };
}

export function parseComponentPinEndpoint(
  ep: WireEndpoint | null | undefined
): { componentId: string; pinId: string } | null {
  if (!ep || ep.boardId !== COMP_ENDPOINT_BOARD_ID) return null;
  const idx = ep.holeId.lastIndexOf(':');
  if (idx <= 0 || idx >= ep.holeId.length - 1) return null;
  return {
    componentId: ep.holeId.slice(0, idx),
    pinId: ep.holeId.slice(idx + 1),
  };
}

export interface PinConnection {
  pinId: string;
  boardId: string;
  holeId: string;
}

export type IotConfigValue = string | number | boolean | boolean[] | number[];
export type IotConfigMap = Record<string, IotConfigValue>;

export interface PlacedComponent {
  id: string;
  catalogId: string;
  designator: string;
  value: string;
  numericValue?: number;
  bandCount?: 4 | 5;
  tolerancePercent?: number;
  rotationDeg: 0 | 90 | 180 | 270;
  pins: PinConnection[];

  /** Phase 5: Free-standing [x, z] world coordinates (m) on the ESD mat for bench-placed IoT boards/modules */
  benchPos?: [number, number];
  /** Phase 5+: Persisted per-instance IoT/MCU firmware, DIP switches & sensor simulation parameters */
  iotConfig?: IotConfigMap;

  // ---- Phase 2: 15 Standard Parameters, Fidelity Override & Thermal/Burnout ----
  params15?: ComponentParameters15;
  /** Phase 48: True when the user edited a factory real component's datasheet during the current session */
  datasheetEdited?: boolean;
  /** Phase 48: Explicitly filled numeric parameter keys on a custom-blank (`*-custom-blank`) component */
  blankEnteredKeys?: NumericParam15Key[];
  fidelityOverride?: FidelityMode | null;
  temperatureC?: number;
  burnoutFactor?: number;
  burnedOut?: boolean;
  burnReason?: BurnReason | null;
}

export type WireStyle = 'arched' | 'routed';

export type WireColorId =
  | 'red'
  | 'black'
  | 'yellow'
  | 'green'
  | 'blue'
  | 'orange'
  | 'purple'
  | 'white'
  | 'grey'
  | 'brown';

export interface WireColorSpec {
  id: WireColorId;
  hex: string;
  labelEn: string;
  labelFa: string;
}

export const WIRE_COLORS: WireColorSpec[] = [
  { id: 'red', hex: '#dc2626', labelEn: 'Red (+V)', labelFa: 'قرمز (+V)' },
  { id: 'black', hex: '#18181b', labelEn: 'Black (GND)', labelFa: 'مشکی (GND)' },
  { id: 'yellow', hex: '#eab308', labelEn: 'Yellow', labelFa: 'زرد' },
  { id: 'green', hex: '#16a34a', labelEn: 'Green', labelFa: 'سبز' },
  { id: 'blue', hex: '#2563eb', labelEn: 'Blue', labelFa: 'آبی' },
  { id: 'orange', hex: '#ea580c', labelEn: 'Orange', labelFa: 'نارنجی' },
  { id: 'purple', hex: '#9333ea', labelEn: 'Purple', labelFa: 'بنفش' },
  { id: 'white', hex: '#f4f4f5', labelEn: 'White', labelFa: 'سفید' },
  { id: 'grey', hex: '#71717a', labelEn: 'Grey', labelFa: 'خاکستری' },
  { id: 'brown', hex: '#78350f', labelEn: 'Brown', labelFa: 'قهوه‌ای' },
];

export const WIRE_COLOR_HEX: Record<WireColorId, string> = Object.fromEntries(
  WIRE_COLORS.map((c) => [c.id, c.hex])
) as Record<WireColorId, string>;

export interface WireWaypoint {
  x: number;
  z: number;
  yOffset?: number;
}

export interface JumperWire {
  id: string;
  start: WireEndpoint;
  end: WireEndpoint;
  style: WireStyle;
  color: WireColorId;
  waypoints: WireWaypoint[];
  archHeightM?: number;
  /** Physical wire datasheet (material, AWG/diameter, custom length) applied live in MNA */
  conductor?: WireConductorSpec;
}

// ==================== RIGOL DS1054Z OSCILLOSCOPE ====================

export type RigolTriggerMode = 'AUTO' | 'NORMAL' | 'SINGLE';
export type RigolTriggerSlope = 'rising' | 'falling';
export type RigolCoupling = 'DC' | 'AC' | 'GND';

export interface RigolChannelState {
  channel: RigolChannelId;
  enabled: boolean;
  /** Volts per vertical division (1-2-5 sequence: 0.001..10 V/div) */
  vScale: number;
  /** Vertical offset in grid divisions (-4..+4) */
  offsetDivs: number;
  coupling: RigolCoupling;
  probeAttenuation: 1 | 10;
  probeTarget: ProbeTarget | null;
  colorHex: string;
}

export interface RigolState {
  power: boolean;
  running: boolean;
  singleArmed: boolean;
  activeCh: RigolChannelId;
  channels: Record<RigolChannelId, RigolChannelState>;
  /** Horizontal timebase in microseconds per division (1-2-5 sequence) */
  timeScaleUs: number;
  /** Horizontal trigger offset in divisions */
  hPosDivs: number;
  trigCh: RigolChannelId;
  /** Trigger threshold in Volts */
  trigLevel: number;
  trigMode: RigolTriggerMode;
  trigSlope: RigolTriggerSlope;
  showMeasure: boolean;
  showCursor: boolean;
  /** Up to 6 active RIGOL MEASURE sidebar readouts selected from the 15-metric catalog */
  selectedMeasurements: RigolMeasurementId[];
  /** Phase 35: Toggle full 15-metric All-Measure readout overlay */
  showAllMeasure?: boolean;
  /** Phase 35: Timestamp (ms) of last hardware :AUToscale execution */
  lastAutoSetAt?: number;
  /** True when at least one channel is probing the front 1 kHz CAL lug */
  calLugActive: boolean;
  /** Phase 16: Interactive RIGOL DS1054Z front-panel menu & display controls */
  displayMenuOpen?: boolean;
  measureMenuOpen?: boolean;
  /** Grid graticule brightness 0..1 (default 0.65) */
  gridBrightness?: number;
  /** True = vector line interpolation; false = dots mode */
  displayVectors?: boolean;
  /** Trace persistence / phosphor afterglow */
  persistence?: boolean;
  /** 20 MHz analog bandwidth limit filter */
  bwLimit?: boolean;
}

// ==================== MATRIX MPS-3005H-3 DC POWER SUPPLY ====================

export type PsuRegulationMode = 'OFF' | 'CV' | 'CC' | 'SHORT';

export interface PsuState {
  power: boolean;
  outputEnabled: boolean;
  activeCh: 1 | 2;
  /** Channel 1 setpoints & live readback (0–30 V, 0–5 A) */
  ch1V: number;
  ch1ILim: number;
  ch1ActualV: number;
  ch1ActualA: number;
  ch1Mode: PsuRegulationMode;
  /** Channel 2 setpoints & live readback (0–30 V, 0–5 A) */
  ch2V: number;
  ch2ILim: number;
  ch2ActualV: number;
  ch2ActualA: number;
  ch2Mode: PsuRegulationMode;
  /** Fixed 5V / 3A auxiliary CH3 */
  ch3V: number;
  /** True when any active channel is in electrical short-circuit / CC collapse */
  shortActive: boolean;
  /** CH1 banana lead connections to breadboard holes */
  posTarget: WireEndpoint | null;
  negTarget: WireEndpoint | null;
  /** Optional CH2 banana lead connections to breadboard holes */
  ch2PosTarget: WireEndpoint | null;
  ch2NegTarget: WireEndpoint | null;
}

// ==================== APS-500X PROGRAMMABLE AC POWER SOURCE ====================

export type AcWaveformType = 'sine' | 'square' | 'triangle';

export interface AcSourceState {
  power: boolean;
  outputEnabled: boolean;
  /** Output RMS voltage (0.1–300 Vrms) */
  vrms: number;
  /** Output frequency (10 Hz – 10 MHz) */
  freqHz: number;
  waveform: AcWaveformType;
  /** Phase 35: Fine adjustment mode (0.1 V Vrms / 0.1× decade Freq steps) */
  fineMode?: boolean;
  /** Over-current protection threshold in A RMS */
  currentLimitA: number;
  actualVrms: number;
  actualIrms: number;
  ocpShort: boolean;
  /** Output L (Hot) and N (Neutral) lead connections to breadboard holes */
  hotTarget: WireEndpoint | null;
  neutralTarget: WireEndpoint | null;
}

// ==================== ROLLS MU118 DIGITAL MULTIMETER ====================

export type MultimeterMode =
  | 'OFF'
  | 'DCV'
  | 'ACV'
  | 'mV'
  | 'OHM'
  | 'DIODE'
  | 'CONT'
  | 'DCA'
  | 'HZ';

export const DMM_MODE_ORDER: readonly MultimeterMode[] = [
  'OFF',
  'DCV',
  'ACV',
  'mV',
  'HZ',
  'DCA',
  'DIODE',
  'CONT',
  'OHM',
];

export type DmmMinMaxMode = 'live' | 'min' | 'max';

export interface MultimeterState {
  power: boolean;
  mode: MultimeterMode;
  hold: boolean;
  heldDisplay?: string | null;
  relActive?: boolean;
  relReference?: number | null;
  minMaxMode?: DmmMinMaxMode;
  minValue?: number | null;
  maxValue?: number | null;
  autoRange?: boolean;
  manualRangeIdx?: number;
  backlightOn?: boolean;
  liveReading: number | null;
  liveUnit: string;
  liveFormatted: string;
  overload: boolean;
  continuityBeep: boolean;
  /** Red (VΩ) and Black (COM) probe connections to breadboard holes */
  redTarget: WireEndpoint | null;
  blackTarget: WireEndpoint | null;
}

// ==================== RIGOL DG1022Z DUAL-CHANNEL DDS FUNCTION GENERATOR ====================

export type FuncGenWaveformType = 'sine' | 'square' | 'triangle' | 'ramp' | 'pulse' | 'noise';
export type FuncGenSynthMode = 'cw' | 'mod' | 'sweep' | 'burst';
export type FuncGenModType = 'none' | 'AM' | 'FM' | 'FSK' | 'PWM';

export interface FuncGenChannelState {
  enabled: boolean;
  waveform: FuncGenWaveformType;
  freqHz: number;
  vpp: number;
  offsetV: number;
  load50Ohm: boolean;
  /** Duty cycle 1..99% (Square/Pulse) or Symmetry 0..100% (Ramp) */
  dutyPct?: number;
  /** Output phase offset -180..+180 deg */
  phaseDeg?: number;
  /** Output polarity invert (Normal / Invert) */
  inverted?: boolean;
  target: WireEndpoint | null;
  gndTarget: WireEndpoint | null;
}

export interface FuncGenState {
  power: boolean;
  activeCh: 1 | 2;
  ch1: FuncGenChannelState;
  ch2: FuncGenChannelState;
  /** Synthesis operating mode (CW / Modulation / Sweep / Burst) */
  synthMode?: FuncGenSynthMode;
  modType: FuncGenModType;
  modFreqHz: number;
  modDepthPct: number;
  sweepStartHz?: number;
  sweepStopHz?: number;
  sweepTimeS?: number;
  sweepSpacing?: 'lin' | 'log';
  burstCycles?: number;
}

// ==================== RIGOL DSA815-TG BENCHTOP RF SPECTRUM ANALYZER ====================

export type SpectrumTraceMode = 'clear-write' | 'max-hold' | 'average' | 'freeze';

export interface SpectrumAnalyzerState {
  power: boolean;
  centerFreqHz: number;
  spanHz: number;
  refLevelDbm: number;
  rbwHz: number;
  /** Vertical scale dB/div (10 / 5 / 2) */
  scaleDbPerDiv?: 10 | 5 | 2;
  /** Internal ~18 dB RF Preamplifier (lowers DANL noise floor) */
  preampEnabled?: boolean;
  /** Input RF Attenuator (0 / 10 / 20 / 30 dB) */
  attenDb?: 0 | 10 | 20 | 30;
  /** Trace detector/memory mode */
  traceMode?: SpectrumTraceMode;
  /** Delta Marker reference for Δf / ΔdB measurements */
  deltaMarkerEnabled?: boolean;
  deltaRefFreqHz?: number | null;
  deltaRefDbm?: number | null;
  /** Active rank index for PEAK / NEXT PEAK stepping */
  peakRankIndex?: number;
  /** Zero-Span time-domain power mode */
  zeroSpan?: boolean;
  airSenseEnabled: boolean;
  waterfallEnabled: boolean;
  tgEnabled: boolean;
  tgLevelDbm: number;
  peakHold: boolean;
  rfInTarget: WireEndpoint | null;
  tgOutTarget: WireEndpoint | null;
}

// ==================== 3-AXIS HANDHELD RF ELECTROMAGNETIC FIELD METER (SRM-6G) ====================

export type RfFieldMeterMode = 'em' | 'e' | 'h';
export type RfFieldMeterAxisMode = 'xyz' | 'x' | 'y' | 'z';
export type RfFieldMeterBandFilter = 'wideband' | 'lf' | 'ism433' | 'wifi24';
export type RfFieldMeterDetector = 'rms' | 'peak' | 'avg';
export type RfFieldMeterUnitPreset = 'si' | 'uwcm2' | 'dbuvm' | 'dbm';

export interface RfFieldMeterState {
  power: boolean;
  mode: RfFieldMeterMode;
  axisMode?: RfFieldMeterAxisMode;
  bandFilter?: RfFieldMeterBandFilter;
  detectorMode?: RfFieldMeterDetector;
  peakHold: boolean;
  peakEVPerM: number;
  peakHMaPerM: number;
  peakSMwPerM2: number;
  unitPreset: RfFieldMeterUnitPreset;
  alarmEnabled?: boolean;
  alarmThresholdPct?: number;
  frozen?: boolean;
}

/** Unified lead/probe placement selector across ALL bench instruments */
export type LeadConnectTarget =
  | { instrument: 'rigol'; channel: RigolChannelId }
  | { instrument: 'psu'; channel: 1 | 2; polarity: 'pos' | 'neg' }
  | { instrument: 'ac'; terminal: 'hot' | 'neutral' }
  | { instrument: 'dmm'; terminal: 'red' | 'black' }
  | { instrument: 'funcgen'; channel: 1 | 2; polarity: 'sig' | 'gnd' }
  | { instrument: 'spectrum'; port: 'rfin' | 'tgout' };

export type ActiveTool = 'select' | 'place' | 'wire' | 'probe';
export type StudioTheme = 'dark' | 'light';
export type StudioLang = 'fa' | 'en';

export type SelectionTarget =
  | { kind: 'module'; id: string }
  | { kind: 'component'; id: string }
  | { kind: 'wire'; id: string }
  | { kind: 'instrument'; id: string }
  | { kind: 'scene-object'; id: string }
  | null;

export type ViewMouseControlMode = 'orbit' | 'pan' | 'zoom';

export type CameraPreset =
  | 'home'
  | 'top'
  | 'front'
  | 'iso'
  | 'macro'
  | 'rigol-focus'
  | 'rigol-screen'
  | 'instrument-focus'
  | 'fit-bench';

export interface CameraCommand {
  seq: number;
  preset: CameraPreset;
  targetId?: string;
  targetPos?: Vec3Tuple;
}

export interface TwoPinDraftState {
  catalogId: string;
  pin1: WireEndpoint | null;
  hoverHole: WireEndpoint | null;
  spanCols: number | null;
  spanValid: boolean;
  sameStripShort: boolean;
  reason: 'idle' | 'ok' | 'same-hole' | 'too-short' | 'too-long' | 'different-board' | 'same-strip';
}

export interface WireDraftState {
  start: WireEndpoint | null;
  waypoints: WireWaypoint[];
  hoverHole: WireEndpoint | null;
}

export interface HoverInfo {
  boardId: string;
  holeId: string;
  holeKey: string;
  stripId: string;
  netId: string | null;
  wireId?: string;
  /** Phase 5: Set when hovering an addressable pin/socket directly on a bench-placed IoT module */
  componentPin?: {
    componentId: string;
    designator: string;
    pinId: string;
  };
  componentId?: string;
}

export interface StudioBenchSnapshot {
  modules: BenchModule[];
  instruments: PlacedInstrument[];
  components: PlacedComponent[];
  wires: JumperWire[];
  /** Phase 14: First-class editable physical 3D scene objects (optional for backwards-compat with v1.1 .vclab files) */
  sceneObjects?: PlacedSceneObject[];
  rigol: RigolState;
  psu: PsuState;
  acSource: AcSourceState;
  multimeter: MultimeterState;
  /** Phase 55: Optional Telecom RF instruments (backwards-compatible with existing .vclab files) */
  funcGen?: FuncGenState;
  spectrumAnalyzer?: SpectrumAnalyzerState;
  rfFieldMeter?: RfFieldMeterState;
  globalFidelity: FidelityMode;
  pickedDeviceIds: string[];
}
