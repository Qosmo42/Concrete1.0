/**
 * CircuitLoft — Phase 4 Interactive 3D Learning Studio Type Contracts
 *
 * Shared across @core (lesson data + real-time physics), @engine3d (3D gallery,
 * X-ray cutaway anatomy, leader arrows, instrument spotlight), and @ui (controls,
 * projected callout labels, live SVG physics curves, guided instrument walkthrough).
 */

import type { AppMode, BurnReason, RigolMeasurementId } from '../contracts';
import type { ElectronicsSubTrackId } from '../subtracks';
import type { AcWaveformType, MultimeterMode, PsuRegulationMode } from '../types';

export type { AppMode };

export type LearningTab = 'components' | 'instruments';

/** Phase 53: Dedicated Top Navigation Tabs in the Redesigned 3D Learning Studio */
export type LearningTrackTabId =
  | 'analog'
  | 'digital'
  | 'power'
  | 'telecom'
  | 'embedded'
  | 'instruments';

/** Phase 53: 3-Page Stage Architecture inside every Component Lesson */
export type LearningLessonPage = 1 | 2 | 3;

/** Phase 53: Page 2 execution mode — Live 3D Mini-Breadboard vs Cinematic Guided Zoom Tour */
export type LearningPage2Mode = 'breadboard' | 'guided-tour';

export type LearningComponentId =
  | 'resistor'
  | 'capacitor'
  | 'inductor'
  | 'diode'
  | 'led'
  | 'bjt'
  | 'mosfet'
  | 'transformer'
  | 'ic-dip8'
  | 'potentiometer'
  | 'fuse'
  | 'switch'
  | 'logic-gates'
  | 'flipflop-74hc74'
  | 'counter-74hc90'
  | 'decoder-cd4511'
  | 'counter-cd4026'
  | 'seven-seg-5161as'
  | 'rgb-led'
  | 'ldr-gl5528'
  | 'ntc-mf52'
  | 'reg-lm7805'
  | 'battery-9v'
  | 'switches-spdt-dip'
  | 'motor-dc'
  | 'arduino-uno'
  | 'esp32-devkit'
  | 'hcsr04'
  | 'dht22-soil-pir'
  | 'rfid-rc522'
  | 'lcd-oled-displays'
  | 'actuators-servo-relay-buzzer';

export type InstrumentTutorialId = 'rigol' | 'psu' | 'ac-source' | 'multimeter';

/**
 * 3D Callout tag pointing to an internal anatomical material layer.
 * `anchorLocal` & `labelOffsetLocal` are normalized coordinates relative to the
 * scaled hero component's body half-extents `[hx, hy, hz]` centered on `bodyCenter`
 * (e.g. `[0, 0, 0]` = body center, `[1.5, 1.0, 0.2]` = cleanly outside in free space).
 */
export interface AnatomyCallout {
  id: string;
  anchorLocal: [number, number, number];
  labelOffsetLocal: [number, number, number];
  materialFa: string;
  materialEn: string;
  descFa: string;
  descEn: string;
  colorHex: string;
}

export interface LessonControlOption {
  value: number;
  labelFa: string;
  labelEn: string;
}

export interface LessonControlSpec {
  key: string;
  kind: 'slider' | 'toggle' | 'choice';
  labelFa: string;
  labelEn: string;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  options?: LessonControlOption[];
  defaultValue: number | boolean;
}

export type LearningControlValues = Record<string, number | boolean>;

export type LessonStatusTone = 'ok' | 'warn' | 'danger' | 'idle';

export type LessonChartKind = 'iv' | 'rc' | 'wave' | 'bar';

export interface LessonChartPoint {
  x: number;
  y: number;
}

export interface LessonPhysicsOutput {
  lessonId: LearningComponentId;
  voltageV: number;
  currentA: number;
  powerW: number;
  tempC: number;
  maxTempC: number;
  burnedOut: boolean;
  burnReason: BurnReason | null;
  statusBadgeFa: string;
  statusBadgeEn: string;
  statusTone: LessonStatusTone;
  /** Normalized visual electron/current particle flow speed (0..1.5) */
  flowSpeed: number;
  /** +1 forward, -1 reverse, 0 stopped */
  flowDirection: -1 | 0 | 1;
  /** Magnetic field / flux intensity (0..1) for inductor & transformer */
  fluxIntensity: number;
  /** Diode P-N depletion region relative width (0.08 forward -> 1.0 reverse) */
  depletionWidth: number;
  /** MOSFET conductive N-channel strength (0..1, forms visibly above V_GS > 3.5V) */
  channelConductance: number;
  /** LED glow & photon ray emission intensity (0..1) */
  ledBrightness: number;
  /** Capacitor internal charge state (0..1) */
  chargeLevel: number;
  /** Transformer secondary RMS voltage (V) */
  secondaryV: number;
  /** Secondary/output voltage (Op-Amp V_out, Potentiometer V_wiper, etc.) */
  outputV: number;
  /** Optional operating region for BJT / MOSFET / Op-Amp */
  operatingRegion?: 'cutoff' | 'active' | 'saturation' | null;
  baseCurrentA?: number;
  rTopOhms?: number;
  rBotOhms?: number;
  reactanceOhms?: number;
  /** Optional Phase 16 extended telemetry for sensors, digital ICs, power & actuators */
  resistanceOhms?: number;
  rpm?: number;
  backEmfV?: number;
  distanceCm?: number;
  echoUs?: number;
  servoAngleDeg?: number;
  pulseWidthMs?: number;
  logicOutputHigh?: boolean;
  digitValue?: number;
  rgbHex?: string;
  efficiencyPct?: number;
  /** Live SVG physics curve data */
  chartTitleLtr: string;
  chartXLabelLtr: string;
  chartYLabelLtr: string;
  chartKind: LessonChartKind;
  chartPoints: LessonChartPoint[];
  chartPoints2?: LessonChartPoint[];
  highlightX?: number;
  highlightY?: number;
}

export interface LessonQuizQuestion {
  questionFa: string;
  questionEn: string;
  optionsFa: string[];
  optionsEn: string[];
  correctIndex: number;
  explanationFa: string;
  explanationEn: string;
}

export interface LessonDemoStep {
  labelFa: string;
  labelEn: string;
  inputs: Record<string, number | boolean>;
  outputLedOn: boolean;
  outputLevel: number;
  noteFa: string;
  noteEn: string;
}

export interface ComponentLesson {
  id: LearningComponentId;
  order: number;
  /** Strictly isolated Electronics Sub-Tracks where this 3D component lesson appears */
  subTracks: ElectronicsSubTrackId[];
  catalogId: string;
  glbPath: string;
  accentHex: string;
  shortNameFa: string;
  shortNameEn: string;
  titleFa: string;
  titleEn: string;
  subtitleFa: string;
  subtitleEn: string;
  summaryFa: string;
  summaryEn: string;
  analogyFa: string;
  analogyEn: string;
  formulaLtr: string;
  anatomyCallouts: AnatomyCallout[];
  controls: LessonControlSpec[];
  demoSequence?: LessonDemoStep[];
  quiz?: LessonQuizQuestion[];
}

export interface InstrumentDemoPreset {
  // RIGOL DS1054Z live display demo state
  rigol?: {
    power: boolean;
    running: boolean;
    vScale: number;
    offsetDivs: number;
    timeScaleUs: number;
    trigLevel: number;
    trigMode: 'AUTO' | 'NORMAL' | 'SINGLE';
    showMeasure: boolean;
    showCursor: boolean;
    calLugActive: boolean;
    signalKind: 'cal-1khz' | 'sine-1khz' | 'flat';
    selectedMeasurements: RigolMeasurementId[];
  };
  // MATRIX MPS-3005H-3 live display demo state
  psu?: {
    power: boolean;
    outputEnabled: boolean;
    ch1V: number;
    ch1ILim: number;
    ch1ActualV: number;
    ch1ActualA: number;
    ch1Mode: PsuRegulationMode;
    ch2V: number;
    ch2ActualV: number;
    ch2ActualA: number;
    ch2Mode: PsuRegulationMode;
    shortActive: boolean;
  };
  // APS-500X live display demo state
  ac?: {
    power: boolean;
    outputEnabled: boolean;
    vrms: number;
    freqHz: number;
    waveform: AcWaveformType;
    actualVrms: number;
    actualIrms: number;
    ocpShort: boolean;
  };
  // ROLLS MU118 live LCD demo state
  dmm?: {
    power: boolean;
    mode: MultimeterMode;
    hold: boolean;
    backlight?: boolean;
    liveFormatted: string;
    overload: boolean;
    continuityBeep: boolean;
  };
}

export interface InstrumentTutorialStep {
  id: string;
  titleFa: string;
  titleEn: string;
  bodyFa: string;
  bodyEn: string;
  tipFa: string;
  tipEn: string;
  /** Exact verified node names from public/models/asset-manifest.json to spotlight in 3D */
  spotlightNodes: string[];
  /** Local camera position (m) relative to instrument root */
  cameraLocalPos: [number, number, number];
  /** Local OrbitControls look-at target (m) relative to instrument root */
  cameraLocalTarget: [number, number, number];
  /** Live screen/LED telemetry rendered on the 3D instrument during this step */
  demoPreset: InstrumentDemoPreset;
}

export interface InstrumentTutorial {
  id: InstrumentTutorialId;
  /** Strictly isolated Electronics Sub-Tracks where this 3D instrument walkthrough appears */
  subTracks: ElectronicsSubTrackId[];
  catalogId: string;
  glbPath: string;
  accentHex: string;
  titleFa: string;
  titleEn: string;
  subtitleFa: string;
  subtitleEn: string;
  steps: InstrumentTutorialStep[];
}

/** Phase 53: Top Sub-Model selector entry inside families with structurally distinct variants */
export interface LearningSubModelItem {
  catalogId: string;
  partNumber: string;
  glbPath: string;
  shortLabelFa: string;
  shortLabelEn: string;
  pointFa: string;
  pointEn: string;
  packageName: string;
  primarySubTracks: readonly ElectronicsSubTrackId[];
  datasheetSummaryFa: string;
  datasheetSummaryEn: string;
  /** Compact key comparison cells for Page 3 commercial datasheet table */
  specCols: Readonly<Record<string, string>>;
}

/** Phase 53: Cinematic Guided Zoom Tour stop for complex MCU & display/RF modules (Page 2) */
export interface ModuleGuidedTourStep {
  id: string;
  badgeLtr: string;
  titleFa: string;
  titleEn: string;
  bodyFa: string;
  bodyEn: string;
  tipFa: string;
  tipEn: string;
  /** Normalized anchor relative to normalized hero model bounding half-extents [-1..1] */
  focusLocal: [number, number, number];
  /** Camera position offset in meters from the world focus anchor */
  cameraOffset: [number, number, number];
  /** Luminous cyan spotlight ring radius in meters on the normalized 110mm hero model */
  ringRadius: number;
  /** Accent hex for the focus ring */
  accentHex?: string;
}

/** Phase 53: One-click Page 2 live experiment preset scenario */
export interface LessonPresetScenario {
  id: string;
  labelFa: string;
  labelEn: string;
  tone: 'ok' | 'warn' | 'danger' | 'info';
  controls: LearningControlValues;
  /** Optional board X-Ray level (0..1) applied with this preset */
  boardXray?: number;
}

/** Phase 53: Pinout guide item for Page 1 clean split editorial pane */
export interface LessonPinoutItem {
  pin: string;
  roleFa: string;
  roleEn: string;
  colorHex: string;
}

/** Phase 53: Deep Datasheet Parameter Card for Page 3 (strict KaTeX) */
export interface DatasheetParamGuide {
  id: string;
  symbolLtr: string;
  nameFa: string;
  nameEn: string;
  typicalRangeLtr: string;
  explanationFa: string;
  explanationEn: string;
  pitfallFa: string;
  pitfallEn: string;
  formulaLtr: string;
}

/** Phase 53: Single Compact Numerical Calculator beside Page 3's primary equation */
export interface Page3CalculatorInput {
  key: string;
  labelFa: string;
  labelEn: string;
  unitLtr: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
}

export interface Page3CalculatorOutput {
  labelFa: string;
  labelEn: string;
  valueLtr: string;
  noteFa: string;
  noteEn: string;
}

export interface Page3CalculatorSpec {
  titleFa: string;
  titleEn: string;
  formulaLtr: string;
  inputs: Page3CalculatorInput[];
  compute: (values: Record<string, number>) => Page3CalculatorOutput;
}

/** Phase 53: Full 3-Page Redesign Metadata & Page 3 Datasheet Guide per Component Lesson */
export interface LessonAdvancedGuide {
  lessonId: LearningComponentId;
  page2Mode: LearningPage2Mode;
  page2MeterKind: 'scope' | 'dmm';
  page2CircuitTitleFa: string;
  page2CircuitTitleEn: string;
  page2CircuitDescFa: string;
  page2CircuitDescEn: string;
  pinout: LessonPinoutItem[];
  applicationsFa: string[];
  applicationsEn: string[];
  scenarios: LessonPresetScenario[];
  datasheetParams: DatasheetParamGuide[];
  comparisonColumns: Array<{ key: string; labelFa: string; labelEn: string }>;
  calculator: Page3CalculatorSpec;
  extraQuiz?: LessonQuizQuestion[];
  guidedTourSteps?: ModuleGuidedTourStep[];
}
