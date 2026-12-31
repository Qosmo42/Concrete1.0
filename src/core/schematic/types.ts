/**
 * CircuitLoft — Phase 9 Bidirectional 2D Schematic Studio Core Types
 *
 * Clean, 20px-grid-snapped IEEE/IEC schematic graph model supporting:
 *  - 3D Breadboard -> 2D Schematic automatic extraction & signal-flow layout
 *  - Interactive 2D CAD schematic capture & live MNA voltage/current/LED simulation
 *  - 2D Schematic -> 3D Breadboard collision-free auto-materialization
 */

import type {
  ComponentParameters15,
  LedColorId,
  NumericParam15Key,
} from '../contracts';
import type { AcWaveformType, IotConfigMap } from '../types';
import type { WireConductorSpec } from '../wirePhysics';

export const SCHEMATIC_GRID = 20;

export type SchematicPinSide = 'left' | 'right' | 'top' | 'bottom';

export interface SchematicPinSpec {
  pinId: string;
  label: string;
  /** Local X offset from node center in px (multiple of 20) */
  x: number;
  /** Local Y offset from node center in px (multiple of 20) */
  y: number;
  side: SchematicPinSide;
  /** Optional polarity hint for rendering '+' / '-' badges */
  polarity?: 'positive' | 'negative' | 'neutral';
}

export type SchematicSourceKind = 'dc-psu' | 'ac-source' | 'gnd' | 'rigol-probe' | 'dmm';

export type SchematicInstrumentView = 'none' | 'scope' | 'analyzer' | 'dmm';

export type SchematicSymbolKind =
  | 'resistor'
  | 'resistor-shunt'
  | 'resistor-array-sip9'
  | 'capacitor'
  | 'capacitor-polarized'
  | 'cap-trimmer'
  | 'inductor'
  | 'inductor-cmc'
  | 'diode'
  | 'zener'
  | 'schottky'
  | 'diode-tvs'
  | 'diode-bridge'
  | 'diode-varactor'
  | 'diode-tl431'
  | 'led'
  | 'led-rgb'
  | 'potentiometer'
  | 'switch'
  | 'switch-spdt'
  | 'switch-dip4'
  | 'fuse'
  | 'bjt-npn'
  | 'bjt-pnp'
  | 'mosfet-n'
  | 'mosfet-p'
  | 'scr-thyristor'
  | 'triac-power'
  | 'igbt-power'
  | 'opamp'
  | 'ne555'
  | 'reg-lm7805'
  | 'ic-l293d'
  | 'ic-sa612'
  | 'crystal-hc49s'
  | 'battery-9v'
  | 'transformer'
  | 'transformer-4pin'
  | 'gate-not'
  | 'gate-and'
  | 'gate-or'
  | 'gate-nand'
  | 'gate-nor'
  | 'gate-xor'
  | 'gate-xnor'
  | 'ic-74hc74'
  | 'ic-74hc90'
  | 'ic-cd4511'
  | 'ic-cd4026'
  | 'ic-74hc595'
  | 'ic-74hc151'
  | 'ic-74hc244'
  | 'display-7seg'
  | 'display-7seg-bcd4'
  | 'sensor-ldr'
  | 'sensor-ntc'
  | 'motor-dc'
  | 'motor-gearbox'
  | 'motor-stepper'
  | 'motor-bldc-fan'
  | 'dc-psu'
  | 'ac-source'
  | 'gnd'
  | 'rigol-probe'
  | 'dmm'
  | 'arduino-uno'
  | 'esp32-devkit'
  | 'hcsr04'
  | 'dht22'
  | 'pir'
  | 'soil-moisture'
  | 'rfid-rc522'
  | 'lcd-16x4'
  | 'oled-096'
  | 'servo-sg90'
  | 'relay-1ch'
  | 'buzzer-5v'
  | 'blackbox-ic'
  | 'opto-pc817'
  | 'opto-moc3021'
  | 'diode-diac'
  | 'photodiode'
  | 'phototransistor'
  | 'jfet-nch'
  | 'reg-lm7912'
  | 'reg-lm2596'
  | 'varistor-mov'
  | 'fuse-ptc'
  | 'ic-lm3914'
  | 'speaker-8ohm'
  | 'piezo-disc'
  | 'mic-electret'
  | 'switch-reed'
  | 'rotary-encoder'
  | 'led-bargraph-10'
  | 'relay-ssr'
  | 'conn-sma-rf'
  | 'sensor-lm35'
  | 'sensor-hall'
  | 'peltier-tec'
  | 'solar-cell'
  | 'relay-spdt-5p'
  | 'terminal-2p'
  | 'antenna-monopole'
  | 'antenna-loop'
  | 'antenna-dipole'
  | 'antenna-patch'
  | 'generic-ic';

export interface SchematicSymbolDefinition {
  symbolKind: SchematicSymbolKind;
  /** Bounding half-width & half-height in px (unrotated) for hit-testing & non-overlap layout */
  halfW: number;
  halfH: number;
  pins: SchematicPinSpec[];
}

export interface SchematicSymbolNode {
  id: string;
  /** Linked 3D PlacedComponent.id when extracted from or synced with the 3D workbench */
  componentId?: string;
  /** Real catalog ID (e.g. 'res-330', 'led-red', 'arduino-uno-r3') or virtual symbol ID ('sym-dc-psu', 'sym-ac-source', 'sym-gnd', 'sym-rigol-probe') */
  catalogId: string;
  designator: string;
  value: string;
  numericValue?: number;
  /** World X in schematic SVG space (snapped to 20px grid) */
  x: number;
  /** World Y in schematic SVG space (snapped to 20px grid) */
  y: number;
  rotationDeg: 0 | 90 | 180 | 270;
  /** Phase 55: Horizontal mirror flip (X key / right-click context menu) */
  mirrored?: boolean;
  ledColor?: LedColorId;
  sourceKind?: SchematicSourceKind;
  /** Virtual DC PSU voltage (V) or AC source Vrms (V) */
  voltageV?: number;
  /** Virtual AC source frequency (Hz) */
  freqHz?: number;
  /** Virtual AC source waveform */
  waveform?: AcWaveformType;
  /** Interactive switch/pot/DIP/IoT configuration preserved bidirectionally */
  iotConfig?: IotConfigMap;
  wiperPosition?: number;
  switchClosed?: boolean;
  /** Phase 48/49: Full 15-parameter datasheet overrides & blank-datasheet state preserved 3D <-> 2D */
  params15?: ComponentParameters15;
  blankEnteredKeys?: NumericParam15Key[];
  datasheetEdited?: boolean;
  /** Optional user drag offset (px) added on top of smart pin/wire-aware label placement; cleared on rotate/reset */
  labelOffset?: { dx: number; dy: number };
  /** True when user deleted/hid this component's designator+value label on the 2D schematic */
  labelHidden?: boolean;
}

export interface SchematicWireEdge {
  id: string;
  /** Optional pin attachment at wire start (omitted for free-form / mid-wire T-junction starts) */
  fromNodeId?: string;
  fromPinId?: string;
  /** Optional pin attachment at wire end (omitted for free-form / mid-wire T-junction ends) */
  toNodeId?: string;
  toPinId?: string;
  /** Intermediate orthogonal corner points `[x, y]` in schematic space */
  waypoints: Array<[number, number]>;
  /** Full ordered geometric polyline vertices `[(x0,y0), ..., (xN,yN)]` for true free-form EDA routing */
  points?: Array<[number, number]>;
  color?: string;
  /** Phase 17: Human-readable pin traceability labels for hover inspection (e.g. "U1.D9", "SRV1.PWM") */
  fromLabel?: string;
  toLabel?: string;
  netName?: string;
  /** Physical wire datasheet (material, AWG/diameter, custom length) applied live in MNA */
  conductor?: WireConductorSpec;
}

export interface SchematicJunctionPoint {
  x: number;
  y: number;
  netName: string;
}

export interface SchematicScope2DConfig {
  /** Timebase in microseconds per division (12 horizontal divisions total) */
  timeScaleUs?: number;
  /** Number of waveform samples across the screen (default 240) */
  samplePoints?: number;
  /** Trigger channel 1..4 (default 1) */
  trigCh?: 1 | 2 | 3 | 4;
  /** Trigger level in Volts (default 0) */
  trigLevelV?: number;
  /** Trigger edge polarity */
  trigSlope?: 'rising' | 'falling';
  /** Trigger channel coupling applied before trigger comparison (DC/AC/GND) */
  trigCoupling?: 'DC' | 'AC' | 'GND';
  /** Optional explicit net assignment per channel 1..4 */
  channelNets?: Partial<Record<1 | 2 | 3 | 4, string | null>>;
}

export interface SchematicScope2DChannelData {
  channel: 1 | 2 | 3 | 4;
  connected: boolean;
  netId: string | null;
  label: string;
  color: string;
  voltagesV: number[];
  vpp: number;
  vmax: number;
  vmin: number;
  vamp?: number;
  vtop?: number;
  vbase?: number;
  vrms: number;
  vavg: number;
  freqHz: number | null;
  periodS: number | null;
  dutyPct: number | null;
  negDutyPct?: number | null;
  posWidthS?: number | null;
  riseTimeS?: number | null;
  fallTimeS?: number | null;
  suggestedVScale: number;
}

export interface SchematicScope2DResult {
  timesS: number[];
  timeScaleUs: number;
  totalSpanS: number;
  suggestedTimeScaleUs: number;
  triggered: boolean;
  channels: Record<1 | 2 | 3 | 4, SchematicScope2DChannelData>;
  computedAt: number;
}

export type SchematicProbeKind = 'voltage' | 'voltage-diff' | 'current' | 'power';

export interface SchematicProbeMarker {
  id: string;
  kind: SchematicProbeKind;
  nodeId: string;
  pinId?: string;
  /** Optional negative reference terminal for differential voltage probes (`V±`) */
  refNodeId?: string;
  refPinId?: string;
  refNetId?: string;
  refX?: number;
  refY?: number;
  /** Optional wire ID when clicked directly on a schematic wire segment */
  wireId?: string;
  /** Optional canonical schematic net ID (e.g. 'N1', '+V') */
  netId?: string;
  /** Exact clicked SVG anchor coordinates when pinned freely along a wire or part */
  anchorX?: number;
  anchorY?: number;
  /** False when dropped on empty canvas / disconnected (renders gray until attached to a wire, pin, or component) */
  attached?: boolean;
  label: string;
  color: string;
  x: number;
  y: number;
}

export interface SchematicDmmReading {
  dcv: number;
  acv: number;
  currentA: number;
  resistanceOhms: number | null;
  continuity: boolean;
  /** Real measured waveform frequency in Hz (from MNA transient rising edges) */
  freqHz?: number;
  /** Real 3.3 V / 1 mA forward diode test drop in V (null = OL / reverse / open) */
  diodeForwardV?: number | null;
  /** True when live circuit voltage (> 0.25 V) prevents safe unpowered OHM/CONT/DIODE testing */
  liveCircuitWarning?: boolean;
}

export const PSPICE_PROBE_COLORS: readonly string[] = [
  '#facc15', // classic PSpice yellow
  '#22d3ee', // oscilloscope cyan
  '#34d399', // emerald current
  '#f472b6', // magenta
  '#fb923c', // amber watt
  '#a78bfa', // violet
];

export type SchematicFontFamily = 'sans' | 'mono' | 'serif' | 'cad';

export interface SchematicFontMeta {
  id: SchematicFontFamily;
  css: string;
  labelFa: string;
  labelEn: string;
  shortLabel: string;
}

export const SCHEMATIC_FONT_FAMILIES: Record<SchematicFontFamily, SchematicFontMeta> = {
  sans: {
    id: 'sans',
    css: 'Vazirmatn, Inter, system-ui, sans-serif',
    labelFa: 'ساده مدرن (فارسی/انگلیسی)',
    labelEn: 'Modern Sans',
    shortLabel: 'Sans',
  },
  mono: {
    id: 'mono',
    css: "'JetBrains Mono', 'Fira Code', Consolas, monospace",
    labelFa: 'مهندسی تک‌عرض (Mono)',
    labelEn: 'Engineering Mono',
    shortLabel: 'Mono',
  },
  serif: {
    id: 'serif',
    css: "Georgia, 'Times New Roman', serif",
    labelFa: 'رسمی / عنوان مدار',
    labelEn: 'Classic Serif',
    shortLabel: 'Serif',
  },
  cad: {
    id: 'cad',
    css: "'Bahnschrift', 'DIN Condensed', 'Roboto Condensed', sans-serif",
    labelFa: 'فنی نقشه‌کشی (IEEE CAD)',
    labelEn: 'Technical CAD',
    shortLabel: 'CAD',
  },
};

export const SCHEMATIC_FONT_ORDER: readonly SchematicFontFamily[] = [
  'sans',
  'mono',
  'serif',
  'cad',
] as const;

export const SCHEMATIC_ANNOTATION_SIZE_PRESETS: readonly number[] = [10, 12, 14, 18, 24, 32] as const;

export interface SchematicTextAnnotation {
  id: string;
  /** Supports Persian/English & multiline text (`\n`) */
  text: string;
  /** SVG canvas X coordinate (grid-snapped or smooth dragged) */
  x: number;
  /** SVG canvas Y coordinate */
  y: number;
  fontFamily: SchematicFontFamily;
  /** Font size in px (clamped 8..64, default 13) */
  fontSizePx: number;
  /** Custom hex color or undefined for automatic theme ink */
  color?: string;
  bold?: boolean;
  italic?: boolean;
  /** Optional engineering note box border around text */
  framed?: boolean;
}

export type SchematicVisualMode = 'ieee' | 'physical';

export interface SchematicDocument {
  nodes: SchematicSymbolNode[];
  wires: SchematicWireEdge[];
  probes: SchematicProbeMarker[];
  hiddenBiasIds: string[];
  /** Free-form user text annotations & circuit notes on the 2D canvas */
  annotations?: SchematicTextAnnotation[];
  /** Active 2D visual layout: `'ieee'` (classic IEEE/IEC symbols) or `'physical'` (real physical pinouts & bodies) */
  visualMode?: SchematicVisualMode;
  revision: number;
}

export interface SchematicSimOverlay {
  /** Keyed by `${nodeId}:${pinId}` -> live DC/steady voltage (V) */
  nodeVoltagesByPin: Record<string, number>;
  /** Keyed by `nodeId` -> signed or RMS current (A) */
  componentCurrentsA: Record<string, number>;
  /** Keyed by `nodeId` -> dissipated or delivered power (W) */
  componentPowerW: Record<string, number>;
  /** Keyed by `nodeId` -> LED glow 0..1 */
  ledBrightnessByNode: Record<string, number>;
  /** Keyed by `${nodeId}:${pinId}` -> canonical net label (e.g. 'GND', 'N001', '+5V') */
  netNamesByPin: Record<string, string>;
  /** Keyed by `${nodeId}:${pinId}` -> canonical net ID for PSpice node probing */
  pinNetIds: Record<string, string>;
  /** Keyed by `wireId` -> live DC/steady voltage (V) of the wire's electrical net */
  wireVoltagesV: Record<string, number>;
  /** Keyed by `wireId` -> live branch current (A) carried through this wire */
  wireCurrentsA: Record<string, number>;
  /** Sorted unique schematic nets with live DC voltages for 2D Multimeter node selection */
  nodeNetList: Array<{ netId: string; label: string; voltageV: number }>;
  /** Keyed by `sym-dmm` nodeId -> live multi-mode multimeter reading */
  dmmMeasurements: Record<string, SchematicDmmReading>;
  /** Phase 12: Pin keys (`${nodeId}:${pinId}`) that are electrically floating / unconnected */
  floatingPinKeys: Record<string, boolean>;
  /** Phase 12: True geometric T-junction coordinates where >=3 wire/pin branches meet */
  junctionPoints: SchematicJunctionPoint[];
  /** Keyed by `nodeId` -> true if component burned out in live MNA */
  burnedByNode?: Record<string, boolean>;
  converged: boolean;
}

export type PSpiceAnalysisKind =
  | 'bias'
  | 'dc-sweep'
  | 'transient'
  | 'ac-sweep'
  | 'harmonic'
  | 'step';

export interface PSpiceProfileConfig {
  kind: PSpiceAnalysisKind;
  sweepSourceId: string | null;
  dcStartV: number;
  dcStopV: number;
  dcSteps: number;
  /** Optional explicit DC sweep step increment (V) */
  dcStepV?: number;
  /** Optional Transient start recording time (ms, default 0) */
  tranStartMs?: number;
  tranStopMs: number;
  tranPoints: number;
  /** Optional explicit Transient time step (ms) */
  tranStepMs?: number;
  acStartHz: number;
  acStopHz: number;
  acPoints: number;
  /** Optional AC sweep points per decade */
  acPtsPerDec?: number;
  /** Harmonic FFT fundamental frequency override (Hz; <=0 auto-uses AC source frequency) */
  harmonicFundHz?: number;
  /** Maximum harmonic order N (1..31, default 15) */
  harmonicMaxOrder?: number;
  /** Step Response step delay (ms, default 1) */
  stepDelayMs?: number;
  /** Step Response stop time (ms, default 10) */
  stepStopMs?: number;
  /** Step Response explicit time step (ms) */
  stepStepMs?: number;
}

export interface PSpiceTrace {
  id: string;
  probeId?: string;
  label: string;
  unit: 'V' | 'A' | 'W' | 'Ω' | 'dB' | 'deg' | 'Hz' | 'J' | 'V/s' | '';
  color: string;
  values: number[];
  phaseDeg?: number[];
  min: number;
  max: number;
  avg: number;
  rms: number;
  vpp: number;
  cutoffHz?: number | null;
  /** Total Harmonic Distortion (%) computed in Harmonic FFT mode */
  thdPercent?: number | null;
  /** Fundamental frequency (Hz) used in Harmonic FFT mode */
  fundamentalHz?: number | null;
  /** 10% -> 90% Rise Time (s) computed in Step Response mode */
  riseTimeS?: number | null;
  /** Peak Overshoot (%) relative to final value in Step Response mode */
  overshootPct?: number | null;
}

export interface PSpiceBiasRow {
  id: string;
  designator: string;
  catalogId: string;
  voltageV: number;
  currentA: number;
  powerW: number;
  status?: string;
}

export interface PSpiceAnalysisResult {
  kind: PSpiceAnalysisKind;
  xLabel: string;
  xUnit: 'V' | 's' | 'Hz';
  xLogScale: boolean;
  /** True for Harmonic FFT spectrum so plots render discrete harmonic bars/stems */
  isDiscreteSpectrum?: boolean;
  xValues: number[];
  traces: PSpiceTrace[];
  /** Full catalog of solved circuit signals (all node voltages V(...), currents I(...), powers W(...)) for Waveform Math Calculator */
  availableSignals?: PSpiceTrace[];
  biasNodes: Array<{ netId: string; voltageV: number }>;
  biasComponents: PSpiceBiasRow[];
  summaryNoteFa: string;
  summaryNoteEn: string;
  computedAt: number;
}

export function createDefaultPSpiceProfile(): PSpiceProfileConfig {
  return {
    kind: 'transient',
    sweepSourceId: null,
    dcStartV: 0,
    dcStopV: 12,
    dcSteps: 61,
    tranStartMs: 0,
    tranStopMs: 20,
    tranPoints: 160,
    acStartHz: 10,
    acStopHz: 1_000_000,
    acPoints: 80,
    harmonicFundHz: 0,
    harmonicMaxOrder: 15,
    stepDelayMs: 1,
    stepStopMs: 10,
  };
}

export interface SchematicPaletteItem {
  catalogId: string;
  group: 'sources' | 'passives' | 'semiconductors' | 'logic' | 'iot';
  nameFa: string;
  nameEn: string;
  defaultValue: string;
  defaultNumericValue?: number;
  designatorPrefix: string;
  sourceKind?: SchematicSourceKind;
  voltageV?: number;
  freqHz?: number;
  waveform?: AcWaveformType;
  ledColor?: LedColorId;
}

export function snapToSchematicGrid(v: number): number {
  return Math.round(v / SCHEMATIC_GRID) * SCHEMATIC_GRID;
}

export function makeSchematicPinKey(nodeId: string, pinId: string): string {
  return `${nodeId}:${pinId}`;
}

export function createEmptySchematicDocument(): SchematicDocument {
  return {
    nodes: [],
    wires: [],
    probes: [],
    hiddenBiasIds: [],
    annotations: [],
    revision: 0,
  };
}
