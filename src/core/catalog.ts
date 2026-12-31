/**
 * CircuitLoft — Expanded Proteus/PSpice-style Device Catalog (Phase 2)
 *
 * 59 real engineering part numbers across all 23 optimized Blender GLBs,
 * every single component carrying calibrated 15-Factor Engineering Parameters,
 * exact physical pinouts, bilingual FA/EN metadata, and SPICE/MNA contracts.
 */

import type {
  ComponentAssetContract,
  ComponentParameters15,
  DatasheetKind,
  ElectronicsFamilyId,
  LedColorId,
  PortSpec,
} from './contracts';
import type { ElectronicsSubTrackId } from './subtracks';
import {
  ANTENNA_RF_SPECS,
  buildPhase53AndAntennaDevices,
  isAntennaCatalogId,
  isPhase53OrAntennaCatalogId,
  PHASE53_AND_ANTENNA_IDS,
  PHASE53_DATASHEET_FIELDS,
  PHASE53_ELECTROMECH_AUDIO_IDS,
  PHASE53_OPTO_SEMI_IDS,
  PHASE53_REG_PROT_IDS,
  PHASE53_SENSOR_ENERGY_IDS,
  PHASE54_ANTENNA_IDS,
  type AntennaRfSpec,
} from './phase53Catalog';
import {
  applyPhase52MetadataToCatalog,
  buildPhase52SpecialtyDevices,
  isPhase52SpecialtyCatalogId,
  PHASE52_SPECIALTY_CATALOG_IDS,
  PHASE52_SUBTRACK_METADATA,
  type SubTrackDeviceMetadata,
} from './expandedElectronicsLibrary';
import {
  applyPhase48ReorgToExistingDevices,
  buildPhase48ElectronicsDevices,
  CUSTOM_BLANK_CATALOG_IDS,
  deepFreeze,
  FACTORY_REAL_ELECTRONICS_IDS,
  getElectronicsFamilyId,
  getFamilyDatasheetFields,
  getVisibleElectronicsFamilyDevices,
  ELECTRONICS_FAMILY_DATASHEET_FIELDS,
  ELECTRONICS_FAMILY_IDS,
  isComponentDatasheetEdited,
  isCustomBlankCatalogId,
  isFactoryRealElectronicsId,
  PHASE48_FAMILY_CATALOG_IDS,
  PHASE48_HIDDEN_LIBRARY_IDS,
} from './electronicsLibrary';
import {
  getAllRegisteredBlackBoxCatalogDevices,
  getDefaultBlackBoxIotConfig,
  getRegisteredBlackBoxCatalogDevice,
  isBlackBoxCatalogId,
} from './blackbox/blackboxRegistry';
import { buildIotCatalogDevices, getDefaultIotConfig as getBaseIotConfig } from './iotCatalog';
import {
  buildPhase14CatalogDevices,
  DIGITAL_LOGIC_CATALOG_IDS,
  isDigitalLogicCatalogId,
  isSceneObjectCatalogId,
  SCENE_OBJECT_SPECS,
  type SceneObjectCatalogSpec,
} from './phase14Catalog';
import {
  buildRealDatasheetCatalogDevices,
  DUAL_OPAMP_CATALOG_IDS,
  EXISTING_DEVICE_APPLICATION_TAGS,
  isOpAmpCatalogId,
  QUAD_OPAMP_CATALOG_IDS,
  SINGLE_OPAMP_CATALOG_IDS,
} from './realDatasheetCatalog';

export type DeviceCategory =
  | 'structure'
  | 'resistors'
  | 'capacitors'
  | 'inductors'
  | 'diodes'
  | 'transistors'
  | 'transformers'
  | 'ics'
  | 'logic'
  | 'electromechanical'
  | 'instruments'
  | 'mcu'
  | 'sensors'
  | 'displays'
  | 'actuators'
  | 'blackbox'
  | 'scene-objects';

export type CatalogGroup = 'electronics' | 'iot';

export const IOT_CATEGORIES: readonly DeviceCategory[] = [
  'mcu',
  'sensors',
  'displays',
  'actuators',
];

export function isIotCategory(category: DeviceCategory): boolean {
  return (
    category === 'mcu' ||
    category === 'sensors' ||
    category === 'displays' ||
    category === 'actuators'
  );
}

export function getCatalogGroup(category: DeviceCategory): CatalogGroup {
  return isIotCategory(category) ? 'iot' : 'electronics';
}

export type PlacementMode =
  | 'bench-module'
  | 'two-pin-stretch'
  | 'multi-pin-rigid'
  | 'bench-component'
  | 'instrument'
  | 'scene-object';

export type SchematicSymbolId =
  | 'breadboard-830'
  | 'breadboard-core-630'
  | 'breadboard-power-rail'
  | 'resistor'
  | 'resistor-shunt-kelvin'
  | 'resistor-fusible'
  | 'resistor-array-sip9'
  | 'resistor-rf-50ohm'
  | 'capacitor'
  | 'capacitor-polarized'
  | 'cap-trimmer'
  | 'inductor'
  | 'inductor-cmc'
  | 'led'
  | 'led-rgb'
  | 'diode'
  | 'diode-zener'
  | 'diode-schottky'
  | 'diode-tvs'
  | 'diode-bridge'
  | 'diode-varactor'
  | 'diode-tl431'
  | 'bjt-npn'
  | 'bjt-pnp'
  | 'mosfet-nch'
  | 'mosfet-pch'
  | 'scr-thyristor'
  | 'triac-power'
  | 'igbt-power'
  | 'transformer-ct'
  | 'transformer-iso'
  | 'transformer-4pin'
  | 'opamp'
  | 'timer-555'
  | 'reg-lm7805'
  | 'ic-l293d'
  | 'ic-sa612'
  | 'crystal-hc49s'
  | 'battery-9v'
  | 'potentiometer'
  | 'pot-trimpot'
  | 'fuse'
  | 'switch-tactile'
  | 'switch-spdt'
  | 'switch-dip4'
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
  | 'sensor-ldr'
  | 'sensor-ntc'
  | 'motor-dc'
  | 'motor-gearbox'
  | 'motor-stepper'
  | 'motor-bldc-fan'
  | 'cooling-pad-to220'
  | 'cooling-pad-board'
  | 'scene-object'
  | 'oscilloscope-4ch'
  | 'psu-dc-3ch'
  | 'ac-source'
  | 'multimeter'
  | 'arduino-uno'
  | 'esp32-devkit'
  | 'rfid-rc522'
  | 'dht22'
  | 'soil-moisture'
  | 'lcd-16x4'
  | 'oled-096'
  | 'hcsr04'
  | 'pir-hcsr501'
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
  | 'antenna-patch';

export type PhysicalPreviewId =
  | 'breadboard-830'
  | 'breadboard-core-630'
  | 'breadboard-power-rail'
  | 'resistor-axial'
  | 'resistor-shunt-kelvin'
  | 'resistor-sip9'
  | 'resistor-rf-50ohm'
  | 'cap-electrolytic'
  | 'cap-ceramic-disc'
  | 'cap-film-box'
  | 'cap-trimmer-rf'
  | 'inductor-axial'
  | 'inductor-drum'
  | 'inductor-toroid'
  | 'inductor-cmc'
  | 'led-5mm'
  | 'led-rgb'
  | 'diode-do41'
  | 'diode-bridge'
  | 'diode-varactor'
  | 'bjt-to92'
  | 'bjt-to126'
  | 'mosfet-to220'
  | 'to220-power-semi'
  | 'tl431-to92'
  | 'transformer-ei'
  | 'custom-blank-box'
  | 'ic-dip8'
  | 'ic-dip14'
  | 'ic-dip16'
  | 'ic-dip20'
  | 'crystal-hc49s'
  | 'reg-lm7805'
  | 'battery-9v'
  | 'battery-box-dc'
  | 'display-7seg'
  | 'sensor-ldr'
  | 'sensor-ntc'
  | 'potentiometer-rotary'
  | 'pot-trimpot-3296'
  | 'fuse-glass'
  | 'switch-tactile'
  | 'switch-slide'
  | 'switch-dip4'
  | 'motor-dc'
  | 'motor-gearbox'
  | 'motor-stepper'
  | 'motor-bldc-fan'
  | 'cooling-pad-to220'
  | 'cooling-pad-board'
  | 'scene-cube'
  | 'scene-cuboid'
  | 'scene-sphere'
  | 'scene-cylinder'
  | 'scene-wall'
  | 'scene-light-candle'
  | 'scene-light-cursor'
  | 'rigol-ds1054z'
  | 'matrix-psu'
  | 'aps-500x'
  | 'rolls-mu118'
  | 'rigol-dg1022z'
  | 'rigol-dsa815'
  | 'rf-field-meter'
  | 'arduino-uno'
  | 'esp32-devkit'
  | 'rfid-rc522'
  | 'dht22'
  | 'soil-moisture'
  | 'lcd-16x4'
  | 'oled-096'
  | 'hcsr04'
  | 'pir-hcsr501'
  | 'servo-sg90'
  | 'relay-1ch'
  | 'buzzer-5v'
  | 'blackbox-dip'
  | 'opto-dip4'
  | 'opto-dip6'
  | 'diode-diac'
  | 'photodiode-bpw34'
  | 'phototransistor-5mm'
  | 'jfet-to92'
  | 'reg-lm7912'
  | 'reg-ldo-ams1117'
  | 'ic-buck-lm2596'
  | 'varistor-mov'
  | 'fuse-ptc'
  | 'ic-dip18'
  | 'speaker-8ohm'
  | 'piezo-disc'
  | 'mic-electret'
  | 'switch-toggle-spdt'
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
  | 'terminal-kf301'
  | 'antenna-helical'
  | 'antenna-whip'
  | 'antenna-rubber-duck'
  | 'antenna-loopstick'
  | 'antenna-dipole'
  | 'antenna-patch';

export interface ParametricPassiveSpec {
  kind: 'resistor' | 'capacitor' | 'inductor';
  minValue: number;
  maxValue: number;
  presets: number[];
  baseCatalogId: string;
}

export interface CatalogDevice {
  id: string;
  partNumber: string;
  nameEn: string;
  nameFa: string;
  descriptionEn: string;
  descriptionFa: string;
  /** Phase 20: Controls visibility in the user-facing PickDevices & 2D Library (false hides ideal & repetitive fixed passive SKUs while preserving 100% CATALOG_BY_ID resolution for labs & .vclab) */
  libraryVisible?: boolean;
  /** Phase 48: True for the 8 blank-datasheet custom engineering parts (`*-custom-blank`) */
  isCustomBlank?: boolean;
  /** User-saved custom part: canonical factory catalogId this saved part was derived from */
  userSavedBaseCatalogId?: string;
  /** Phase 48: Core electronics family identifier (8x(7+1) catalog structure) */
  electronicsFamily?: ElectronicsFamilyId;
  /** Phase 20: Present on the 9 adjustable passive families (Carbon/Metal/Oxide R, Ceramic/Film/Elec C, Axial/Drum/Toroid L) */
  parametricPassive?: ParametricPassiveSpec;
  /** Phase 20: Short scannable real-world application tag for PickDevicesModal cards */
  applicationTagFa?: string;
  applicationTagEn?: string;
  /** Phase 52: Primary sub-track(s) where this part shines ('analog' | 'digital' | 'power' | 'telecom' | 'embedded') */
  primarySubTracks?: readonly ElectronicsSubTrackId[];
  /** Phase 52: 1-line engineering "point" explaining why this part exists vs siblings */
  engineeringPointFa?: string;
  engineeringPointEn?: string;
  /** Phase 52: Shared family ID for grouping sub-variants in the Learning Studio selector */
  learningFamilyId?: string;
  category: DeviceCategory;
  packageName: string;
  placementMode: PlacementMode;
  designatorPrefix: string;
  defaultValue: string;
  defaultNumericValue?: number;
  unit?: string;
  valueEditable: boolean;
  defaultBandCount?: 4 | 5;
  defaultTolerancePercent?: number;
  minPinSpanCols?: number;
  defaultPinSpanCols?: number;
  maxPinSpanCols?: number;
  /** True for rigid parts (DIP-8, Transformer, Tactile Switch) that straddle rows E & F across the DIP trench */
  straddlesTrench?: boolean;
  /** Defines whether this catalog entry is a pure Theoretical Ideal model or a Real 15-Factor Commercial Datasheet part */
  datasheetKind: DatasheetKind;
  datasheetSummaryEn: string;
  datasheetSummaryFa: string;
  /** Calibrated 15 Standard Engineering Parameters for this device */
  defaultParams15: ComponentParameters15;
  pins: PortSpec[];
  schematicSymbolId: SchematicSymbolId;
  physicalPreviewId: PhysicalPreviewId;
  glbPath: string;
  assetContract: ComponentAssetContract;
  keywords: string[];
  /** Identifies whether this device belongs to classic electronics or the Embedded & IoT section */
  catalogGroup?: CatalogGroup;
  /** Optional IoT logic model identifier for Phase 5 simulation */
  logicModelId?: string;
  /** Optional manifest asset ID override */
  manifestAssetId?: string;
  specs?: Record<string, string>;
}

const BASE_PARAMS15: ComponentParameters15 = {
  nominalValue: 1000,
  tolerancePercent: 5,
  seriesResistanceRs: 0.05,
  parallelLeakageR: 1e9,
  maxVoltageV: 50,
  maxCurrentA: 0.5,
  parasiticCapF: 1e-12,
  leadInductanceH: 8e-9,
  hfCouplingFactor: 0.05,
  ratedPowerW: 0.25,
  thermalResistanceCPerW: 220,
  thermalCapacitanceJPerC: 0.06,
  maxTempC: 150,
  tempCoeffPpm: 100,
  thermalNoiseFactor: 1.0,
  shotNoiseFactor: 0.0,
  flickerNoiseFactor: 0.1,
};

function params15(overrides: Partial<ComponentParameters15>): ComponentParameters15 {
  return { ...BASE_PARAMS15, ...overrides };
}

const TWO_PIN_PASSIVE: PortSpec[] = [
  { id: '1', name: 'Pin 1', shortLabel: '1', domain: 'analog', direction: 'passive', polarity: 'neutral' },
  { id: '2', name: 'Pin 2', shortLabel: '2', domain: 'analog', direction: 'passive', polarity: 'neutral' },
];

const TWO_PIN_POLARIZED: PortSpec[] = [
  { id: '1', name: 'Anode (+)', shortLabel: '+', domain: 'analog', direction: 'passive', polarity: 'positive' },
  { id: '2', name: 'Cathode (-)', shortLabel: '-', domain: 'analog', direction: 'passive', polarity: 'negative' },
];

const DIODE_AK_PINS: PortSpec[] = [
  { id: 'A', name: 'Anode (A)', shortLabel: 'A', domain: 'analog', direction: 'passive', polarity: 'positive' },
  { id: 'K', name: 'Cathode (K)', shortLabel: 'K', domain: 'analog', direction: 'passive', polarity: 'negative' },
];

/** Exact TO-92 physical left-to-right E-B-C pinout */
const BJT_TO92_EBC_PINS: PortSpec[] = [
  { id: 'E', name: 'Emitter', shortLabel: 'E', domain: 'analog', direction: 'bidirectional', pinOffsetCols: -1, pinOffsetRows: 0 },
  { id: 'B', name: 'Base', shortLabel: 'B', domain: 'analog', direction: 'input', pinOffsetCols: 0, pinOffsetRows: 0 },
  { id: 'C', name: 'Collector', shortLabel: 'C', domain: 'analog', direction: 'bidirectional', pinOffsetCols: 1, pinOffsetRows: 0 },
];

/** Standard TO-220 BJT pinout (TIP31C): B-C-E */
const BJT_TO220_BCE_PINS: PortSpec[] = [
  { id: 'B', name: 'Base', shortLabel: 'B', domain: 'analog', direction: 'input', pinOffsetCols: -1, pinOffsetRows: 0 },
  { id: 'C', name: 'Collector', shortLabel: 'C', domain: 'analog', direction: 'bidirectional', pinOffsetCols: 0, pinOffsetRows: 0 },
  { id: 'E', name: 'Emitter', shortLabel: 'E', domain: 'analog', direction: 'bidirectional', pinOffsetCols: 1, pinOffsetRows: 0 },
];

/** Exact TO-220 physical left-to-right G-D-S pinout */
const MOSFET_TO220_GDS_PINS: PortSpec[] = [
  { id: 'G', name: 'Gate', shortLabel: 'G', domain: 'analog', direction: 'input', pinOffsetCols: -1, pinOffsetRows: 0 },
  { id: 'D', name: 'Drain', shortLabel: 'D', domain: 'analog', direction: 'bidirectional', pinOffsetCols: 0, pinOffsetRows: 0 },
  { id: 'S', name: 'Source', shortLabel: 'S', domain: 'analog', direction: 'bidirectional', pinOffsetCols: 1, pinOffsetRows: 0 },
];

/** Standard BS170 TO-92 pinout: D-G-S */
const MOSFET_TO92_DGS_PINS: PortSpec[] = [
  { id: 'D', name: 'Drain', shortLabel: 'D', domain: 'analog', direction: 'bidirectional', pinOffsetCols: -1, pinOffsetRows: 0 },
  { id: 'G', name: 'Gate', shortLabel: 'G', domain: 'analog', direction: 'input', pinOffsetCols: 0, pinOffsetRows: 0 },
  { id: 'S', name: 'Source', shortLabel: 'S', domain: 'analog', direction: 'bidirectional', pinOffsetCols: 1, pinOffsetRows: 0 },
];

/** 5-pin E-I Transformer straddling breadboard trench matching final transformer_ei.glb (F = PRI1/PRI2, E = SEC1/CT/SEC2) */
const TRANSFORMER_5PIN: PortSpec[] = [
  { id: 'PRI1', name: 'Primary 1', shortLabel: 'P1', domain: 'analog', direction: 'input', pinOffsetCols: -1, pinOffsetRows: -3 },
  { id: 'PRI2', name: 'Primary 2', shortLabel: 'P2', domain: 'analog', direction: 'input', pinOffsetCols: 1, pinOffsetRows: -3 },
  { id: 'SEC1', name: 'Secondary 1', shortLabel: 'S1', domain: 'analog', direction: 'output', pinOffsetCols: -1, pinOffsetRows: 0 },
  { id: 'CT', name: 'Center Tap', shortLabel: 'CT', domain: 'analog', direction: 'output', pinOffsetCols: 0, pinOffsetRows: 0 },
  { id: 'SEC2', name: 'Secondary 2', shortLabel: 'S2', domain: 'analog', direction: 'output', pinOffsetCols: 1, pinOffsetRows: 0 },
];

/** DIP-8 Op-Amp (LM741 / TL081) straddling rows E (pins 1-4) & F (pins 8-5) */
const DIP8_OPAMP_PINS: PortSpec[] = [
  { id: '1', name: 'Offset Null 1', shortLabel: 'N1', domain: 'analog', direction: 'passive', pinOffsetCols: 0, pinOffsetRows: 0 },
  { id: '2', name: 'Inverting Input (-)', shortLabel: 'IN-', domain: 'analog', direction: 'input', pinOffsetCols: 1, pinOffsetRows: 0 },
  { id: '3', name: 'Non-Inv Input (+)', shortLabel: 'IN+', domain: 'analog', direction: 'input', pinOffsetCols: 2, pinOffsetRows: 0 },
  { id: '4', name: 'Negative Supply (V-)', shortLabel: 'V-', domain: 'analog', direction: 'power', pinOffsetCols: 3, pinOffsetRows: 0 },
  { id: '5', name: 'Offset Null 2', shortLabel: 'N2', domain: 'analog', direction: 'passive', pinOffsetCols: 3, pinOffsetRows: -3 },
  { id: '6', name: 'Output', shortLabel: 'OUT', domain: 'analog', direction: 'output', pinOffsetCols: 2, pinOffsetRows: -3 },
  { id: '7', name: 'Positive Supply (V+)', shortLabel: 'V+', domain: 'analog', direction: 'power', pinOffsetCols: 1, pinOffsetRows: -3 },
  { id: '8', name: 'No Connect', shortLabel: 'NC', domain: 'analog', direction: 'passive', pinOffsetCols: 0, pinOffsetRows: -3 },
];

/** DIP-8 NE555 Precision Timer straddling rows E (pins 1-4) & F (pins 8-5) */
const DIP8_NE555_PINS: PortSpec[] = [
  { id: '1', name: 'Ground', shortLabel: 'GND', domain: 'analog', direction: 'power', pinOffsetCols: 0, pinOffsetRows: 0 },
  { id: '2', name: 'Trigger', shortLabel: 'TRG', domain: 'analog', direction: 'input', pinOffsetCols: 1, pinOffsetRows: 0 },
  { id: '3', name: 'Output', shortLabel: 'OUT', domain: 'digital', direction: 'output', pinOffsetCols: 2, pinOffsetRows: 0 },
  { id: '4', name: 'Reset', shortLabel: 'RST', domain: 'digital', direction: 'input', pinOffsetCols: 3, pinOffsetRows: 0 },
  { id: '5', name: 'Control Voltage', shortLabel: 'CTL', domain: 'analog', direction: 'input', pinOffsetCols: 3, pinOffsetRows: -3 },
  { id: '6', name: 'Threshold', shortLabel: 'THR', domain: 'analog', direction: 'input', pinOffsetCols: 2, pinOffsetRows: -3 },
  { id: '7', name: 'Discharge', shortLabel: 'DIS', domain: 'analog', direction: 'output', pinOffsetCols: 1, pinOffsetRows: -3 },
  { id: '8', name: 'Supply (VCC)', shortLabel: 'VCC', domain: 'analog', direction: 'power', pinOffsetCols: 0, pinOffsetRows: -3 },
];

/** 3-Pin Rotary Potentiometer */
const POT_3PIN: PortSpec[] = [
  { id: '1', name: 'Terminal 1 (CCW)', shortLabel: '1', domain: 'analog', direction: 'passive', pinOffsetCols: -1, pinOffsetRows: 0 },
  { id: 'W', name: 'Wiper (2)', shortLabel: 'W', domain: 'analog', direction: 'bidirectional', pinOffsetCols: 0, pinOffsetRows: 0 },
  { id: '3', name: 'Terminal 3 (CW)', shortLabel: '3', domain: 'analog', direction: 'passive', pinOffsetCols: 1, pinOffsetRows: 0 },
];

/** 4-Pin Tactile Push Button straddling breadboard trench matching final switch_tactile.glb (±2.54mm X, ±3.81mm Z -> E/F) */
const SWITCH_4PIN: PortSpec[] = [
  { id: '1A', name: 'Contact 1A', shortLabel: '1A', domain: 'analog', direction: 'passive', pinOffsetCols: -1, pinOffsetRows: 0 },
  { id: '1B', name: 'Contact 1B', shortLabel: '1B', domain: 'analog', direction: 'passive', pinOffsetCols: -1, pinOffsetRows: -3 },
  { id: '2A', name: 'Contact 2A', shortLabel: '2A', domain: 'analog', direction: 'passive', pinOffsetCols: 1, pinOffsetRows: 0 },
  { id: '2B', name: 'Contact 2B', shortLabel: '2B', domain: 'analog', direction: 'passive', pinOffsetCols: 1, pinOffsetRows: -3 },
];

const RIGOL_CHANNELS_PINS: PortSpec[] = [
  { id: 'CH1', name: 'Channel 1 BNC', shortLabel: 'CH1', domain: 'signal', direction: 'input', impedanceOhms: 1_000_000 },
  { id: 'CH2', name: 'Channel 2 BNC', shortLabel: 'CH2', domain: 'signal', direction: 'input', impedanceOhms: 1_000_000 },
  { id: 'CH3', name: 'Channel 3 BNC', shortLabel: 'CH3', domain: 'signal', direction: 'input', impedanceOhms: 1_000_000 },
  { id: 'CH4', name: 'Channel 4 BNC', shortLabel: 'CH4', domain: 'signal', direction: 'input', impedanceOhms: 1_000_000 },
  { id: 'CAL', name: '1 kHz Probe Comp Lug', shortLabel: 'CAL', domain: 'signal', direction: 'output', impedanceOhms: 1_000 },
];

const PSU_PINS: PortSpec[] = [
  { id: 'CH1+', name: 'CH1 Positive (+)', shortLabel: 'CH1+', domain: 'analog', direction: 'power', polarity: 'positive' },
  { id: 'CH1-', name: 'CH1 Negative (-)', shortLabel: 'CH1-', domain: 'analog', direction: 'power', polarity: 'negative' },
  { id: 'CH2+', name: 'CH2 Positive (+)', shortLabel: 'CH2+', domain: 'analog', direction: 'power', polarity: 'positive' },
  { id: 'CH2-', name: 'CH2 Negative (-)', shortLabel: 'CH2-', domain: 'analog', direction: 'power', polarity: 'negative' },
];

const AC_SOURCE_PINS: PortSpec[] = [
  { id: 'L', name: 'AC Line (Hot)', shortLabel: 'L', domain: 'analog', direction: 'power', polarity: 'positive' },
  { id: 'N', name: 'AC Neutral', shortLabel: 'N', domain: 'analog', direction: 'power', polarity: 'negative' },
  { id: 'PE', name: 'Protective Earth', shortLabel: 'PE', domain: 'analog', direction: 'power', polarity: 'neutral' },
];

const DMM_PINS: PortSpec[] = [
  { id: 'V', name: 'Red Probe (VΩmA)', shortLabel: 'VΩ', domain: 'signal', direction: 'input', impedanceOhms: 10_000_000, polarity: 'positive' },
  { id: 'COM', name: 'Black Probe (COM)', shortLabel: 'COM', domain: 'signal', direction: 'input', polarity: 'negative' },
];

const FUNC_GEN_PINS: PortSpec[] = [
  { id: 'CH1', name: 'CH1 50Ω Out', shortLabel: 'CH1', domain: 'rf', direction: 'output', impedanceOhms: 50, polarity: 'positive' },
  { id: 'CH2', name: 'CH2 50Ω Out', shortLabel: 'CH2', domain: 'rf', direction: 'output', impedanceOhms: 50, polarity: 'positive' },
  { id: 'GND', name: 'BNC Shield GND', shortLabel: 'GND', domain: 'rf', direction: 'power', polarity: 'negative' },
];

const SPECTRUM_PINS: PortSpec[] = [
  { id: 'RF_IN', name: 'RF Input 50Ω', shortLabel: 'RF IN', domain: 'rf', direction: 'input', impedanceOhms: 50, polarity: 'positive' },
  { id: 'TG_OUT', name: 'Tracking Gen 50Ω', shortLabel: 'TG', domain: 'rf', direction: 'output', impedanceOhms: 50, polarity: 'positive' },
];

const RF_FIELD_METER_PINS: PortSpec[] = [
  { id: 'ISO', name: '3-Axis Isotropic Dome', shortLabel: '3D', domain: 'rf', direction: 'input', polarity: 'neutral' },
];

type RawCatalogDevice = Omit<
  CatalogDevice,
  'datasheetKind' | 'datasheetSummaryEn' | 'datasheetSummaryFa'
> & {
  datasheetKind?: DatasheetKind;
  datasheetSummaryEn?: string;
  datasheetSummaryFa?: string;
};

function makeResistor(
  id: string,
  partNumber: string,
  ohms: number,
  formatted: string,
  bandCount: 4 | 5,
  tolerancePercent: number,
  filmEn: string,
  filmFa: string,
  extraKeywords: string[]
): RawCatalogDevice {
  const isMetal = bandCount === 5;
  return {
    id,
    partNumber,
    nameEn: `Resistor ${formatted} (${filmEn})`,
    nameFa: `مقاومت ${formatted} (${filmFa})`,
    descriptionEn: `1/4W ${filmEn} axial through-hole resistor, ±${tolerancePercent}% tolerance, dynamic ${bandCount}-band color code.`,
    descriptionFa: `مقاومت محوری ۱/۴ وات ${filmFa} با تلرانس ±${tolerancePercent}% و کد رنگی زنده ${bandCount} نواره.`,
    category: 'resistors',
    packageName: 'AXIAL-0.4',
    placementMode: 'two-pin-stretch',
    designatorPrefix: 'R',
    defaultValue: formatted,
    defaultNumericValue: ohms,
    unit: 'Ω',
    valueEditable: true,
    defaultBandCount: bandCount,
    defaultTolerancePercent: tolerancePercent,
    minPinSpanCols: 2,
    defaultPinSpanCols: 4,
    maxPinSpanCols: 12,
    defaultParams15: params15({
      nominalValue: ohms,
      tolerancePercent,
      seriesResistanceRs: 0.02,
      parallelLeakageR: 1e10,
      maxVoltageV: 250,
      maxCurrentA: Math.max(0.5, Math.min(2.5, Math.sqrt(0.25 / Math.max(ohms, 1)) * 4.0)),
      parasiticCapF: 0.5e-12,
      leadInductanceH: 8e-9,
      hfCouplingFactor: 0.04,
      ratedPowerW: 0.25,
      thermalResistanceCPerW: 260,
      thermalCapacitanceJPerC: 0.022,
      maxTempC: 155,
      tempCoeffPpm: isMetal ? 50 : 350,
      thermalNoiseFactor: 1.0,
      shotNoiseFactor: 0,
      flickerNoiseFactor: isMetal ? 0.05 : 0.25,
    }),
    pins: TWO_PIN_PASSIVE,
    schematicSymbolId: 'resistor',
    physicalPreviewId: 'resistor-axial',
    glbPath: '/models/resistor_1k.glb',
    assetContract: {
      glbPath: '/models/resistor_1k.glb',
      scale: 1.0,
      bodyNodes: ['Resistor_Body'],
      leadNodes: ['Resistor_Lead_Left', 'Resistor_Lead_Right'],
      colorBandMeshName: 'Resistor_Body',
      colorBandMaterialName: 'Mat_Resistor_Body',
      spicePrefix: 'R',
      spicePinOrder: ['1', '2'],
      packageName: 'AXIAL-0.4',
      shaderHooks: {
        thermalFlirUniform: 'uTemperatureC',
        burnoutMixUniform: 'uBurnoutFactor',
      },
    },
    keywords: [
      'resistor',
      'res',
      'ohm',
      'axial',
      '1/4w',
      'مقاومت',
      'اهم',
      'کد رنگی',
      partNumber.toLowerCase(),
      formatted.toLowerCase(),
      ...extraKeywords,
    ],
    specs: {
      Power: '0.25 W',
      Tolerance: `±${tolerancePercent}%`,
      Bands: `${bandCount}-Band`,
    },
  };
}

function makeLed(
  id: string,
  partNumber: string,
  color: LedColorId,
  nameEn: string,
  nameFa: string,
  vf: number,
  wavelength: string,
  extraKeywords: string[]
): RawCatalogDevice {
  return {
    id,
    partNumber,
    nameEn,
    nameFa,
    descriptionEn: `5mm round through-hole ${color} LED, Vf ≈ ${vf} V @ 20 mA, polarized Anode (+)/Cathode (-).`,
    descriptionFa: `ال‌ای‌دی ۵ میلی‌متری ${nameFa} با ولتاژ مستقیم حدود ${vf} ولت در ۲۰ میلی‌آمپر (قطبی آند/کاتد).`,
    category: 'diodes',
    packageName: 'LED-5MM',
    placementMode: 'two-pin-stretch',
    designatorPrefix: 'D',
    defaultValue: `${vf} V`,
    defaultNumericValue: vf,
    unit: 'V',
    valueEditable: false,
    minPinSpanCols: 1,
    defaultPinSpanCols: 2,
    maxPinSpanCols: 6,
    defaultParams15: params15({
      nominalValue: vf,
      tolerancePercent: 8,
      seriesResistanceRs: 12,
      parallelLeakageR: 1e8,
      maxVoltageV: 5.0,
      maxCurrentA: 0.03,
      parasiticCapF: 25e-12,
      leadInductanceH: 6e-9,
      hfCouplingFactor: 0.03,
      ratedPowerW: 0.08,
      thermalResistanceCPerW: 340,
      thermalCapacitanceJPerC: 0.025,
      maxTempC: 105,
      tempCoeffPpm: -2000,
      thermalNoiseFactor: 1.0,
      shotNoiseFactor: 1.0,
      flickerNoiseFactor: 0.3,
      ledColor: color,
      forwardVoltageV: vf,
    }),
    pins: TWO_PIN_POLARIZED,
    schematicSymbolId: 'led',
    physicalPreviewId: 'led-5mm',
    glbPath: '/models/led_5mm.glb',
    assetContract: {
      glbPath: '/models/led_5mm.glb',
      scale: 1.0,
      bodyNodes: ['LED_Dome'],
      leadNodes: ['LED_Lead_Anode', 'LED_Lead_Cathode'],
      spicePrefix: 'D',
      spiceModel: `LED_${color.toUpperCase()}`,
      spicePinOrder: ['1', '2'],
      packageName: 'LED-5MM',
      shaderHooks: {
        ledDomeNode: 'LED_Dome',
        thermalFlirUniform: 'uTemperatureC',
        burnoutMixUniform: 'uBurnoutFactor',
      },
    },
    keywords: ['led', 'diode', 'light', '5mm', color, 'ال ای دی', 'چراغ', 'دیود نوری', ...extraKeywords],
    specs: {
      'V_f': `${vf} V`,
      'I_nom': '20 mA',
      'I_max': '30 mA',
      Spectrum: wavelength,
    },
  };
}

function idealParams15(nominalValue: number, extras?: Partial<ComponentParameters15>): ComponentParameters15 {
  return {
    nominalValue,
    tolerancePercent: 0,
    seriesResistanceRs: 0,
    parallelLeakageR: 1e15,
    maxVoltageV: 1e6,
    maxCurrentA: 1e6,
    parasiticCapF: 0,
    leadInductanceH: 0,
    hfCouplingFactor: 0,
    ratedPowerW: 1e6,
    thermalResistanceCPerW: 1,
    thermalCapacitanceJPerC: 1e6,
    maxTempC: 1e6,
    tempCoeffPpm: 0,
    thermalNoiseFactor: 0,
    shotNoiseFactor: 0,
    flickerNoiseFactor: 0,
    ...extras,
  };
}

function makeIdealResistor(id: string, partNumber: string, ohms: number, formatted: string): RawCatalogDevice {
  return {
    id,
    partNumber,
    nameEn: `Resistor ${formatted} (Zero-Tolerance)`,
    nameFa: `مقاومت ${formatted} (دقت صفر تلرانس)`,
    descriptionEn: `Textbook ideal resistor (${formatted}): exact nominal resistance, 0% tolerance, infinite power/voltage ratings, never heats or burns out.`,
    descriptionFa: `مقاومت آرمانی تئوری (${formatted}): مقدار دقیق نامی، تلرانس ۰٪، بدون محدودیت توان و ولتاژ، بدون گرمایش و سوختن.`,
    datasheetKind: 'ideal',
    datasheetSummaryEn: `Ideal R = ${formatted} • ±0% • ∞ W / ∞ V • Zero thermal drift or burnout.`,
    datasheetSummaryFa: `مدل آرمانی R = ${formatted} • تلرانس ۰٪ • توان و ولتاژ بی‌نهایت • بدون سوختن.`,
    category: 'resistors',
    packageName: 'IDEAL-2P',
    placementMode: 'two-pin-stretch',
    designatorPrefix: 'R',
    defaultValue: formatted,
    defaultNumericValue: ohms,
    unit: 'Ω',
    valueEditable: true,
    defaultBandCount: 4,
    defaultTolerancePercent: 0,
    minPinSpanCols: 2,
    defaultPinSpanCols: 4,
    maxPinSpanCols: 12,
    defaultParams15: idealParams15(ohms),
    pins: TWO_PIN_PASSIVE,
    schematicSymbolId: 'resistor',
    physicalPreviewId: 'resistor-axial',
    glbPath: '/models/resistor_1k.glb',
    assetContract: {
      glbPath: '/models/resistor_1k.glb',
      scale: 1.0,
      bodyNodes: ['Resistor_Body'],
      leadNodes: ['Resistor_Lead_Left', 'Resistor_Lead_Right'],
      colorBandMeshName: 'Resistor_Body',
      colorBandMaterialName: 'Mat_Resistor_Body',
      spicePrefix: 'R',
      spicePinOrder: ['1', '2'],
      packageName: 'IDEAL-2P',
    },
    keywords: ['ideal', 'theoretical', 'resistor', 'ohm', partNumber.toLowerCase(), formatted.toLowerCase(), 'آرمانی', 'ایده‌آل', 'تئوری', 'مقاومت'],
    specs: { Model: 'Ideal', Power: '∞ W', Tolerance: '0%' },
  };
}

const IDEAL_CATALOG_DEVICES: RawCatalogDevice[] = [
  makeIdealResistor('res-100-ideal', 'RES-100-IDEAL', 100, '100 Ω'),
  makeIdealResistor('res-1k-ideal', 'RES-1K-IDEAL', 1_000, '1 kΩ'),
  makeIdealResistor('res-10k-ideal', 'RES-10K-IDEAL', 10_000, '10 kΩ'),
  {
    id: 'cap-100u-ideal',
    partNumber: 'CAP-100U-IDEAL',
    nameEn: 'Capacitor 100 µF (Zero-ESR)',
    nameFa: 'خازن ۱۰۰ میکروفاراد (بدون ESR)',
    descriptionEn: 'Textbook ideal non-polarized capacitor (100 µF): zero ESR, zero leakage, infinite voltage rating, never burns out.',
    descriptionFa: 'خازن آرمانی تئوری ۱۰۰ میکروفاراد: ESR صفر، جریان نشتی صفر، تحمل ولتاژ بی‌نهایت، بدون قطب و بدون سوختن.',
    datasheetKind: 'ideal',
    datasheetSummaryEn: 'Ideal C = 100 µF • ESR = 0 Ω • R_leak = ∞ • ∞ V rating.',
    datasheetSummaryFa: 'خازن آرمانی C = 100 µF • ESR صفر • نشتی صفر • ولتاژ مجاز بی‌نهایت.',
    category: 'capacitors',
    packageName: 'IDEAL-2P',
    placementMode: 'two-pin-stretch',
    designatorPrefix: 'C',
    defaultValue: '100 µF',
    defaultNumericValue: 100e-6,
    unit: 'F',
    valueEditable: true,
    minPinSpanCols: 2,
    defaultPinSpanCols: 3,
    maxPinSpanCols: 8,
    defaultParams15: idealParams15(100e-6),
    pins: TWO_PIN_PASSIVE,
    schematicSymbolId: 'capacitor',
    physicalPreviewId: 'cap-film-box',
    glbPath: '/models/cap_film_box.glb',
    assetContract: {
      glbPath: '/models/cap_film_box.glb',
      scale: 1.0,
      bodyNodes: ['Cap_Film_BoxBody'],
      leadNodes: ['Cap_Film_Lead_L', 'Cap_Film_Lead_R'],
      spicePrefix: 'C',
      spicePinOrder: ['1', '2'],
      packageName: 'IDEAL-2P',
    },
    keywords: ['ideal', 'theoretical', 'capacitor', 'cap', '100u', '100uf', 'آرمانی', 'ایده‌آل', 'خازن'],
    specs: { Model: 'Ideal', ESR: '0 Ω', Voltage: '∞ V' },
  },
  {
    id: 'ind-100u-ideal',
    partNumber: 'IND-100U-IDEAL',
    nameEn: 'Inductor 100 µH (Lossless)',
    nameFa: 'سلف ۱۰۰ میکروهانری (بدون تلفات)',
    descriptionEn: 'Textbook ideal inductor (100 µH): zero winding resistance, no core saturation, infinite current rating.',
    descriptionFa: 'سلف آرمانی تئوری ۱۰۰ میکروهانری: مقاومت سیم‌پیچ صفر، بدون اشباع هسته و بدون محدودیت جریان.',
    datasheetKind: 'ideal',
    datasheetSummaryEn: 'Ideal L = 100 µH • R_winding = 0 Ω • ∞ A rating.',
    datasheetSummaryFa: 'سلف آرمانی L = 100 µH • مقاومت سیم‌پیچ صفر • جریان بی‌نهایت.',
    category: 'inductors',
    packageName: 'IDEAL-2P',
    placementMode: 'two-pin-stretch',
    designatorPrefix: 'L',
    defaultValue: '100 µH',
    defaultNumericValue: 100e-6,
    unit: 'H',
    valueEditable: true,
    minPinSpanCols: 2,
    defaultPinSpanCols: 4,
    maxPinSpanCols: 10,
    defaultParams15: idealParams15(100e-6),
    pins: TWO_PIN_PASSIVE,
    schematicSymbolId: 'inductor',
    physicalPreviewId: 'inductor-axial',
    glbPath: '/models/inductor_axial.glb',
    assetContract: {
      glbPath: '/models/inductor_axial.glb',
      scale: 1.0,
      bodyNodes: ['Inductor_Axial_Body'],
      leadNodes: ['Inductor_Axial_Lead_L', 'Inductor_Axial_Lead_R'],
      spicePrefix: 'L',
      spicePinOrder: ['1', '2'],
      packageName: 'IDEAL-2P',
    },
    keywords: ['ideal', 'theoretical', 'inductor', 'coil', '100u', '100uh', 'آرمانی', 'ایده‌آل', 'سلف'],
    specs: { Model: 'Ideal', 'R_s': '0 Ω', Current: '∞ A' },
  },
  {
    id: 'diode-ideal',
    partNumber: 'DIODE-IDEAL',
    nameEn: 'Rectifier Diode (Vf ≈ 0 V)',
    nameFa: 'دیود یکسوساز (Vf ≈ 0 V)',
    descriptionEn: 'Textbook ideal rectifier diode: near-zero forward drop, zero reverse leakage, infinite PIV and forward current rating.',
    descriptionFa: 'دیود آرمانی تئوری: افت ولتاژ مستقیم ناچیز، نشتی معکوس صفر، تحمل ولتاژ و جریان بی‌نهایت.',
    datasheetKind: 'ideal',
    datasheetSummaryEn: 'Ideal Diode • Vf ≈ 0 V • R_s = 0 Ω • ∞ PIV / ∞ A.',
    datasheetSummaryFa: 'دیود آرمانی • افت ولتاژ ≈ ۰ ولت • مقاومت سری صفر • جریان و ولتاژ بی‌نهایت.',
    category: 'diodes',
    packageName: 'IDEAL-2P',
    placementMode: 'two-pin-stretch',
    designatorPrefix: 'D',
    defaultValue: 'IDEAL',
    defaultNumericValue: 0.01,
    unit: 'V',
    valueEditable: false,
    minPinSpanCols: 2,
    defaultPinSpanCols: 4,
    maxPinSpanCols: 10,
    defaultParams15: idealParams15(0.01, { forwardVoltageV: 0.01 }),
    pins: DIODE_AK_PINS,
    schematicSymbolId: 'diode',
    physicalPreviewId: 'diode-do41',
    glbPath: '/models/diode_do41.glb',
    assetContract: {
      glbPath: '/models/diode_do41.glb',
      scale: 1.0,
      bodyNodes: ['Diode_Body'],
      leadNodes: ['Diode_Lead_Anode', 'Diode_Lead_Cathode'],
      spicePrefix: 'D',
      spiceModel: 'D_IDEAL',
      spicePinOrder: ['A', 'K'],
      packageName: 'IDEAL-2P',
    },
    keywords: ['ideal', 'theoretical', 'diode', 'rectifier', 'آرمانی', 'ایده‌آل', 'دیود'],
    specs: { Model: 'Ideal', 'V_F': '≈ 0 V', Rating: '∞ V / ∞ A' },
  },
  {
    id: 'xfmr-ideal',
    partNumber: 'XFMR-IDEAL',
    nameEn: 'Transformer 1:1 Center-Tap (Lossless)',
    nameFa: 'ترانسفورماتور ۱:۱ سر وسط (بدون تلفات)',
    descriptionEn: 'Lossless textbook center-tapped transformer: zero winding resistance, k = 1.000 ideal coupling, infinite VA rating.',
    descriptionFa: 'ترانسفورماتور آرمانی بدون تلفات با کوپلاژ کامل k = 1 و توان نامحدود.',
    datasheetKind: 'ideal',
    datasheetSummaryEn: 'Ideal Transformer • Ratio 1:1 (editable) • k = 1.0 • Lossless ∞ VA.',
    datasheetSummaryFa: 'ترانسفورماتور آرمانی • نسبت ۱:۱ • بدون تلفات • کوپلاژ کامل.',
    category: 'transformers',
    packageName: 'IDEAL-5P',
    placementMode: 'multi-pin-rigid',
    straddlesTrench: true,
    designatorPrefix: 'T',
    defaultValue: '1:1 IDEAL',
    defaultNumericValue: 1.0,
    unit: ':1',
    valueEditable: false,
    defaultParams15: idealParams15(1.0, { turnsRatio: 1.0, hfCouplingFactor: 1.0 }),
    pins: TRANSFORMER_5PIN,
    schematicSymbolId: 'transformer-iso',
    physicalPreviewId: 'transformer-ei',
    glbPath: '/models/transformer_ei.glb',
    assetContract: {
      glbPath: '/models/transformer_ei.glb',
      scale: 1.0,
      bodyNodes: ['Transformer_Core', 'Transformer_Bobbin', 'Transformer_Windings', 'Transformer_Tape'],
      leadNodes: ['Transformer_Leads'],
      spicePrefix: 'X',
      spiceModel: 'XFMR_IDEAL',
      spicePinOrder: ['PRI1', 'PRI2', 'SEC1', 'CT', 'SEC2'],
      packageName: 'IDEAL-5P',
    },
    keywords: ['ideal', 'theoretical', 'transformer', 'xfmr', 'آرمانی', 'ایده‌آل', 'ترانس', 'ترانسفورماتور'],
    specs: { Model: 'Ideal', Ratio: '1:1', Loss: '0 W' },
  },
  {
    id: 'opamp-ideal',
    partNumber: 'OPAMP-IDEAL',
    nameEn: 'Operational Amplifier (A_OL = 10⁶)',
    nameFa: 'تقویت‌کننده عملیاتی آپ‌امپ (A_OL = 10⁶)',
    descriptionEn: 'Textbook ideal operational amplifier in DIP-8 footprint: infinite input impedance, ~0 Ω output impedance, A_OL = 1,000,000, zero noise.',
    descriptionFa: 'آپ‌امپ آرمانی تئوری در پکیج DIP-8: امپدانس ورودی بی‌نهایت، مقاومت خروجی صفر، بهره حلقه باز یک میلیون و بدون نویز.',
    datasheetKind: 'ideal',
    datasheetSummaryEn: 'Ideal Op-Amp • A_OL = 10⁶ • Z_in = ∞ • Z_out ≈ 0 Ω • Zero noise.',
    datasheetSummaryFa: 'آپ‌امپ آرمانی • بهره ۱ میلیون • امپدانس ورودی بی‌نهایت • بدون نویز.',
    category: 'ics',
    packageName: 'IDEAL-DIP8',
    placementMode: 'multi-pin-rigid',
    straddlesTrench: true,
    designatorPrefix: 'U',
    defaultValue: 'OPAMP-IDEAL',
    defaultNumericValue: 1_000_000,
    unit: 'V/V',
    valueEditable: false,
    defaultParams15: idealParams15(1_000_000, { opampGain: 1_000_000, vSatMarginV: 0.01 }),
    pins: DIP8_OPAMP_PINS,
    schematicSymbolId: 'opamp',
    physicalPreviewId: 'ic-dip8',
    glbPath: '/models/ic_dip8.glb',
    assetContract: {
      glbPath: '/models/ic_dip8.glb',
      scale: 1.0,
      bodyNodes: ['IC_DIP8_Body'],
      leadNodes: ['IC_DIP8_Leads'],
      spicePrefix: 'X',
      spiceModel: 'OPAMP_IDEAL',
      spicePinOrder: ['3', '2', '7', '4', '6'],
      packageName: 'IDEAL-DIP8',
    },
    keywords: ['ideal', 'theoretical', 'opamp', 'op-amp', 'amplifier', 'آرمانی', 'ایده‌آل', 'آپ امپ'],
    specs: { Model: 'Ideal', 'A_OL': '10⁶', 'Z_in': '∞ Ω' },
  },
];

const RAW_REAL_CATALOG: RawCatalogDevice[] = [
  // ==================== 1. STRUCTURE / MODULAR BREADBOARDS (3) ====================
  {
    id: 'bb-830',
    partNumber: 'MB-102-830',
    nameEn: 'Breadboard 830 (MB-102 Full)',
    nameFa: 'بردبورد کامل ۸۳۰ نقطه (MB-102)',
    descriptionEn: 'Full 830-point solderless breadboard (630 main tie-points A–J + dual +/- power rails) with magnetic dovetail interlocking.',
    descriptionFa: 'بردبورد کامل ۸۳۰ نقطه (۶۳۰ خانه اصلی A-J + دو ریل تغذیه +/-) با قفل مغناطیسی کنار هم.',
    category: 'structure',
    packageName: 'MB-102-830',
    placementMode: 'bench-module',
    designatorPrefix: 'BB',
    defaultValue: '830 pts',
    valueEditable: false,
    defaultParams15: params15({ nominalValue: 830, seriesResistanceRs: 0.03, parasiticCapF: 2.5e-12, maxVoltageV: 300, maxCurrentA: 3, ratedPowerW: 5 }),
    pins: [],
    schematicSymbolId: 'breadboard-830',
    physicalPreviewId: 'breadboard-830',
    glbPath: '/models/breadboard_830.glb',
    assetContract: {
      glbPath: '/models/breadboard_830.glb',
      scale: 1.0,
      bodyNodes: [
        'Breadboard_830_Body',
        'Breadboard_830_FoamBase',
        'Breadboard_830_Tab_Back_L',
        'Breadboard_830_Tab_Back_R',
        'Breadboard_830_Tab_Right',
        'Breadboard_830_Slot_Front_L',
        'Breadboard_830_Slot_Front_R',
        'Breadboard_830_Slot_Left',
      ],
      leadNodes: [],
      spicePrefix: 'X',
      spicePinOrder: [],
      packageName: 'MB-102-830',
    },
    keywords: ['breadboard', 'mb-102', 'mb102', '830', 'board', 'protoboard', 'بردبورد', 'برد', 'تست بورد'],
    specs: { 'Tie Points': '830', Pitch: '2.54 mm', Size: '165 × 55 mm' },
  },
  {
    id: 'bb-core-630',
    partNumber: 'MB-102-CORE630',
    nameEn: 'Breadboard Core 630 (A–J Body)',
    nameFa: 'هسته بردبورد ۶۳۰ نقطه (بخش A-J)',
    descriptionEn: 'Modular center 630-point breadboard core (rows A–E and F–J, 63 columns) accepting detachable +/- power rails on top & bottom.',
    descriptionFa: 'بخش میانی ماژولار ۶۳۰ نقطه (ردیف‌های A-E و F-J در ۶۳ ستون) با قابلیت اتصال ریل‌های تغذیه +/- بالا و پایین.',
    category: 'structure',
    packageName: 'MB-102-630',
    placementMode: 'bench-module',
    designatorPrefix: 'BBC',
    defaultValue: '630 pts',
    valueEditable: false,
    defaultParams15: params15({ nominalValue: 630, seriesResistanceRs: 0.03, parasiticCapF: 2.5e-12, maxVoltageV: 300, maxCurrentA: 3, ratedPowerW: 5 }),
    pins: [],
    schematicSymbolId: 'breadboard-core-630',
    physicalPreviewId: 'breadboard-core-630',
    glbPath: '/models/breadboard_core_630.glb',
    assetContract: {
      glbPath: '/models/breadboard_core_630.glb',
      scale: 1.0,
      bodyNodes: [
        'Breadboard_Core_630_Body',
        'Breadboard_Core_630_FoamBase',
        'Breadboard_Core_630_Tab_Back_L',
        'Breadboard_Core_630_Tab_Back_R',
        'Breadboard_Core_630_Tab_Right',
        'Breadboard_Core_630_Slot_Front_L',
        'Breadboard_Core_630_Slot_Front_R',
        'Breadboard_Core_630_Slot_Left',
      ],
      leadNodes: [],
      spicePrefix: 'X',
      spicePinOrder: [],
      packageName: 'MB-102-630',
    },
    keywords: ['breadboard', 'core', '630', 'modular', 'mb-102', 'بردبورد', 'هسته', 'ماژولار'],
    specs: { 'Tie Points': '630', Pitch: '2.54 mm', Columns: '1–63' },
  },
  {
    id: 'bb-power-rail',
    partNumber: 'MB-102-RAIL100',
    nameEn: 'Power Rail Strip (+/- 100 pts)',
    nameFa: 'ریل تغذیه جداشونده (+/- ۱۰۰ نقطه)',
    descriptionEn: 'Detachable MB-102 power bus strip (50 red + and 50 blue - tie-points) with dovetail clips snapping directly to breadboard edges.',
    descriptionFa: 'نوار ریل تغذیه جداشونده MB-102 (۵۰ نقطه مثبت قرمز و ۵۰ نقطه منفی آبی) با گیره قفل‌شونده روی لبه بردبورد.',
    category: 'structure',
    packageName: 'MB-102-RAIL',
    placementMode: 'bench-module',
    designatorPrefix: 'PR',
    defaultValue: '100 pts',
    valueEditable: false,
    defaultParams15: params15({ nominalValue: 100, seriesResistanceRs: 0.03, parasiticCapF: 4e-12, maxVoltageV: 300, maxCurrentA: 3, ratedPowerW: 5 }),
    pins: [],
    schematicSymbolId: 'breadboard-power-rail',
    physicalPreviewId: 'breadboard-power-rail',
    glbPath: '/models/breadboard_power_rail.glb',
    assetContract: {
      glbPath: '/models/breadboard_power_rail.glb',
      scale: 1.0,
      bodyNodes: [
        'Breadboard_Power_Rail_Body',
        'Breadboard_Power_Rail_FoamBase',
        'Breadboard_Power_Rail_Tab_Back_L',
        'Breadboard_Power_Rail_Tab_Back_R',
        'Breadboard_Power_Rail_Tab_Right',
        'Breadboard_Power_Rail_Slot_Front_L',
        'Breadboard_Power_Rail_Slot_Front_R',
        'Breadboard_Power_Rail_Slot_Left',
      ],
      leadNodes: [],
      spicePrefix: 'X',
      spicePinOrder: [],
      packageName: 'MB-102-RAIL',
    },
    keywords: ['power', 'rail', 'bus', 'strip', 'vcc', 'gnd', 'mb-102', 'ریل', 'تغذیه', 'بردبورد'],
    specs: { 'Tie Points': '100 (50+ / 50-)', Pitch: '2.54 mm', Mount: 'Dovetail Clip' },
  },

  // ==================== 2. RESISTORS (10 real + 3 ideal) ====================
  makeResistor('res-10', 'RES-10', 10, '10 Ω', 4, 5, 'Carbon Film', 'فیلم کربنی', ['10', '10r', 'shunt']),
  makeResistor('res-47', 'RES-47', 47, '47 Ω', 4, 5, 'Carbon Film', 'فیلم کربنی', ['47', '47r']),
  makeResistor('res-100', 'RES-100', 100, '100 Ω', 4, 5, 'Carbon Film', 'فیلم کربنی', ['100', '100r', 'rlc']),
  makeResistor('res-220', 'RES-220R', 220, '220 Ω', 4, 5, 'Carbon Film', 'فیلم کربنی', ['220', '220r', 'led']),
  makeResistor('res-330', 'RES-330', 330, '330 Ω', 4, 5, 'Carbon Film', 'فیلم کربنی', ['330', '330r', 'led']),
  makeResistor('res-1k', 'RES-1K', 1_000, '1 kΩ', 4, 5, 'Carbon Film', 'فیلم کربنی', ['1k', '1000']),
  makeResistor('res-4k7', 'RES-4K7', 4_700, '4.7 kΩ', 5, 1, 'Metal Film', 'فیلم فلزی', ['4k7', '4.7k', '4700', 'pullup']),
  makeResistor('res-10k', 'RES-10K', 10_000, '10 kΩ', 5, 1, 'Metal Film', 'فیلم فلزی', ['10k', '10000']),
  makeResistor('res-100k', 'RES-100K', 100_000, '100 kΩ', 4, 5, 'Carbon Film', 'فیلم کربنی', ['100k', '100000']),
  makeResistor('res-1m', 'RES-1M', 1_000_000, '1 MΩ', 5, 1, 'Metal Film', 'فیلم فلزی', ['1m', '1meg', '1000000']),

  // ==================== 3. CAPACITORS (9) ====================
  {
    id: 'cap-elec-10u',
    partNumber: 'CAP-EL-10U',
    nameEn: 'Electrolytic Capacitor 10 µF / 50V',
    nameFa: 'خازن الکترولیتی ۱۰ میکروفاراد (۵۰ ولت)',
    descriptionEn: 'Radial aluminum electrolytic capacitor, 10 µF 50V, polarized (+/-).',
    descriptionFa: 'خازن الکترولیتی آلومینیومی شعاعی ۱۰ میکروفاراد ۵۰ ولت (قطبی +/-).',
    category: 'capacitors',
    packageName: 'RAD-5MM',
    placementMode: 'two-pin-stretch',
    designatorPrefix: 'C',
    defaultValue: '10 µF',
    defaultNumericValue: 10e-6,
    unit: 'F',
    valueEditable: true,
    minPinSpanCols: 1,
    defaultPinSpanCols: 2,
    maxPinSpanCols: 6,
    defaultParams15: params15({
      nominalValue: 10e-6,
      tolerancePercent: 20,
      seriesResistanceRs: 1.2,
      parallelLeakageR: 1e7,
      maxVoltageV: 50,
      maxCurrentA: 0.25,
      parasiticCapF: 1e-12,
      leadInductanceH: 12e-9,
      hfCouplingFactor: 0.08,
      ratedPowerW: 0.35,
      thermalResistanceCPerW: 160,
      thermalCapacitanceJPerC: 0.18,
      maxTempC: 105,
      tempCoeffPpm: 500,
    }),
    pins: TWO_PIN_POLARIZED,
    schematicSymbolId: 'capacitor-polarized',
    physicalPreviewId: 'cap-electrolytic',
    glbPath: '/models/cap_electrolytic.glb',
    assetContract: {
      glbPath: '/models/cap_electrolytic.glb',
      scale: 1.0,
      bodyNodes: ['Cap_Elec_Sleeve', 'Cap_Elec_AluminumTop', 'Cap_Elec_VentScore_0', 'Cap_Elec_VentScore_1', 'Cap_Elec_RubberBung'],
      leadNodes: ['Cap_Elec_Lead_Neg', 'Cap_Elec_Lead_Pos'],
      spicePrefix: 'C',
      spicePinOrder: ['1', '2'],
      packageName: 'RAD-5MM',
      shaderHooks: { thermalFlirUniform: 'uTemperatureC', burnoutMixUniform: 'uBurnoutFactor' },
    },
    keywords: ['capacitor', 'cap', 'electrolytic', '10u', '10uf', 'polarized', 'خازن', 'الکترولیتی', 'میکروفاراد'],
    specs: { Capacitance: '10 µF', Voltage: '50 V', Polarity: 'Polarized (+/-)' },
  },
  {
    id: 'cap-elec-100u',
    partNumber: 'CAP-EL-100U',
    nameEn: 'Electrolytic Capacitor 100 µF / 25V',
    nameFa: 'خازن الکترولیتی ۱۰۰ میکروفاراد (۲۵ ولت)',
    descriptionEn: 'Radial aluminum electrolytic bulk/filter capacitor, 100 µF 25V, polarized (+/-).',
    descriptionFa: 'خازن الکترولیتی صافی ۱۰۰ میکروفاراد ۲۵ ولت (قطبی +/-).',
    category: 'capacitors',
    packageName: 'RAD-5MM',
    placementMode: 'two-pin-stretch',
    designatorPrefix: 'C',
    defaultValue: '100 µF',
    defaultNumericValue: 100e-6,
    unit: 'F',
    valueEditable: true,
    minPinSpanCols: 1,
    defaultPinSpanCols: 2,
    maxPinSpanCols: 6,
    defaultParams15: params15({
      nominalValue: 100e-6,
      tolerancePercent: 20,
      seriesResistanceRs: 0.45,
      parallelLeakageR: 5e6,
      maxVoltageV: 25,
      maxCurrentA: 0.5,
      parasiticCapF: 1.5e-12,
      leadInductanceH: 14e-9,
      hfCouplingFactor: 0.08,
      ratedPowerW: 0.5,
      thermalResistanceCPerW: 120,
      thermalCapacitanceJPerC: 0.3,
      maxTempC: 105,
      tempCoeffPpm: 500,
    }),
    pins: TWO_PIN_POLARIZED,
    schematicSymbolId: 'capacitor-polarized',
    physicalPreviewId: 'cap-electrolytic',
    glbPath: '/models/cap_electrolytic.glb',
    assetContract: {
      glbPath: '/models/cap_electrolytic.glb',
      scale: 1.0,
      bodyNodes: ['Cap_Elec_Sleeve', 'Cap_Elec_AluminumTop', 'Cap_Elec_VentScore_0', 'Cap_Elec_VentScore_1', 'Cap_Elec_RubberBung'],
      leadNodes: ['Cap_Elec_Lead_Neg', 'Cap_Elec_Lead_Pos'],
      spicePrefix: 'C',
      spicePinOrder: ['1', '2'],
      packageName: 'RAD-5MM',
      shaderHooks: { thermalFlirUniform: 'uTemperatureC', burnoutMixUniform: 'uBurnoutFactor' },
    },
    keywords: ['capacitor', 'cap', 'electrolytic', '100u', '100uf', 'filter', 'خازن', 'الکترولیتی'],
    specs: { Capacitance: '100 µF', Voltage: '25 V', Polarity: 'Polarized (+/-)' },
  },
  {
    id: 'cap-elec-470u',
    partNumber: 'CAP-EL-470U',
    nameEn: 'Electrolytic Capacitor 470 µF / 25V',
    nameFa: 'خازن الکترولیتی ۴۷۰ میکروفاراد (۲۵ ولت)',
    descriptionEn: 'High-capacitance radial aluminum electrolytic capacitor, 470 µF 25V, polarized (+/-).',
    descriptionFa: 'خازن الکترولیتی ظرفیت بالا ۴۷۰ میکروفاراد ۲۵ ولت (قطبی +/-).',
    category: 'capacitors',
    packageName: 'RAD-5MM',
    placementMode: 'two-pin-stretch',
    designatorPrefix: 'C',
    defaultValue: '470 µF',
    defaultNumericValue: 470e-6,
    unit: 'F',
    valueEditable: true,
    minPinSpanCols: 1,
    defaultPinSpanCols: 2,
    maxPinSpanCols: 6,
    defaultParams15: params15({
      nominalValue: 470e-6,
      tolerancePercent: 20,
      seriesResistanceRs: 0.22,
      parallelLeakageR: 2e6,
      maxVoltageV: 25,
      maxCurrentA: 0.85,
      parasiticCapF: 2e-12,
      leadInductanceH: 15e-9,
      hfCouplingFactor: 0.1,
      ratedPowerW: 0.75,
      thermalResistanceCPerW: 95,
      thermalCapacitanceJPerC: 0.45,
      maxTempC: 105,
      tempCoeffPpm: 500,
    }),
    pins: TWO_PIN_POLARIZED,
    schematicSymbolId: 'capacitor-polarized',
    physicalPreviewId: 'cap-electrolytic',
    glbPath: '/models/cap_electrolytic.glb',
    assetContract: {
      glbPath: '/models/cap_electrolytic.glb',
      scale: 1.0,
      bodyNodes: ['Cap_Elec_Sleeve', 'Cap_Elec_AluminumTop', 'Cap_Elec_VentScore_0', 'Cap_Elec_VentScore_1', 'Cap_Elec_RubberBung'],
      leadNodes: ['Cap_Elec_Lead_Neg', 'Cap_Elec_Lead_Pos'],
      spicePrefix: 'C',
      spicePinOrder: ['1', '2'],
      packageName: 'RAD-5MM',
      shaderHooks: { thermalFlirUniform: 'uTemperatureC', burnoutMixUniform: 'uBurnoutFactor' },
    },
    keywords: ['capacitor', 'cap', 'electrolytic', '470u', '470uf', 'bulk', 'خازن', 'الکترولیتی'],
    specs: { Capacitance: '470 µF', Voltage: '25 V', Polarity: 'Polarized (+/-)' },
  },
  {
    id: 'cap-elec-1000u',
    partNumber: 'CAP-1000U',
    nameEn: 'Electrolytic Capacitor 1000 µF / 25V',
    nameFa: 'خازن الکترولیتی ۱۰۰۰ میکروفاراد (۲۵ ولت)',
    descriptionEn: 'Bulk PSU smoothing aluminum electrolytic capacitor, 1000 µF 25V, polarized (+/-).',
    descriptionFa: 'خازن الکترولیتی صافی منبع تغذیه ۱۰۰۰ میکروفاراد ۲۵ ولت (قطبی +/-).',
    category: 'capacitors',
    packageName: 'RAD-5MM',
    placementMode: 'two-pin-stretch',
    designatorPrefix: 'C',
    defaultValue: '1000 µF',
    defaultNumericValue: 1000e-6,
    unit: 'F',
    valueEditable: true,
    minPinSpanCols: 1,
    defaultPinSpanCols: 2,
    maxPinSpanCols: 6,
    defaultParams15: params15({
      nominalValue: 1000e-6,
      tolerancePercent: 20,
      seriesResistanceRs: 0.14,
      parallelLeakageR: 1e6,
      maxVoltageV: 25,
      maxCurrentA: 1.2,
      parasiticCapF: 2.5e-12,
      leadInductanceH: 16e-9,
      hfCouplingFactor: 0.1,
      ratedPowerW: 1.0,
      thermalResistanceCPerW: 80,
      thermalCapacitanceJPerC: 0.6,
      maxTempC: 105,
      tempCoeffPpm: 500,
    }),
    pins: TWO_PIN_POLARIZED,
    schematicSymbolId: 'capacitor-polarized',
    physicalPreviewId: 'cap-electrolytic',
    glbPath: '/models/cap_electrolytic.glb',
    assetContract: {
      glbPath: '/models/cap_electrolytic.glb',
      scale: 1.0,
      bodyNodes: ['Cap_Elec_Sleeve', 'Cap_Elec_AluminumTop', 'Cap_Elec_VentScore_0', 'Cap_Elec_VentScore_1', 'Cap_Elec_RubberBung'],
      leadNodes: ['Cap_Elec_Lead_Neg', 'Cap_Elec_Lead_Pos'],
      spicePrefix: 'C',
      spicePinOrder: ['1', '2'],
      packageName: 'RAD-5MM',
      shaderHooks: { thermalFlirUniform: 'uTemperatureC', burnoutMixUniform: 'uBurnoutFactor' },
    },
    keywords: ['capacitor', 'cap', 'electrolytic', '1000u', '1000uf', '1mf', 'psu', 'خازن', 'الکترولیتی'],
    specs: { Capacitance: '1000 µF', Voltage: '25 V', Polarity: 'Polarized (+/-)' },
  },
  {
    id: 'cap-cer-22p',
    partNumber: 'CAP-CER-22P',
    nameEn: 'Ceramic Disc Capacitor 22 pF',
    nameFa: 'خازن عدسی سرامیکی ۲۲ پیکوفاراد',
    descriptionEn: 'C0G/NP0 ceramic disc capacitor, 22 pF 50V, ideal for crystal load & RF decoupling.',
    descriptionFa: 'خازن سرامیکی عدسی ۲۲ پیکوفاراد ۵۰ ولت مناسب نوسان‌ساز کریستالی و فرکانس بالا.',
    category: 'capacitors',
    packageName: 'DISC-5MM',
    placementMode: 'two-pin-stretch',
    designatorPrefix: 'C',
    defaultValue: '22 pF',
    defaultNumericValue: 22e-12,
    unit: 'F',
    valueEditable: true,
    minPinSpanCols: 1,
    defaultPinSpanCols: 2,
    maxPinSpanCols: 6,
    defaultParams15: params15({
      nominalValue: 22e-12,
      tolerancePercent: 5,
      seriesResistanceRs: 0.08,
      parallelLeakageR: 1e11,
      maxVoltageV: 50,
      maxCurrentA: 0.2,
      parasiticCapF: 0.2e-12,
      leadInductanceH: 6e-9,
      hfCouplingFactor: 0.03,
      ratedPowerW: 0.15,
      maxTempC: 125,
      tempCoeffPpm: 30,
    }),
    pins: TWO_PIN_PASSIVE,
    schematicSymbolId: 'capacitor',
    physicalPreviewId: 'cap-ceramic-disc',
    glbPath: '/models/cap_ceramic_disc.glb',
    assetContract: {
      glbPath: '/models/cap_ceramic_disc.glb',
      scale: 1.0,
      bodyNodes: ['Cap_Ceramic_DiscBody', 'Cap_Ceramic_Boot_L', 'Cap_Ceramic_Boot_R'],
      leadNodes: ['Cap_Ceramic_Lead_L', 'Cap_Ceramic_Lead_R'],
      spicePrefix: 'C',
      spicePinOrder: ['1', '2'],
      packageName: 'DISC-5MM',
    },
    keywords: ['capacitor', 'ceramic', 'disc', '22p', '22pf', 'خازن', 'عدسی', 'سرامیکی', 'پیکوفاراد'],
    specs: { Capacitance: '22 pF', Dielectric: 'C0G/NP0', Voltage: '50 V' },
  },
  {
    id: 'cap-cer-10n',
    partNumber: 'CAP-10N',
    nameEn: 'Ceramic Disc Capacitor 10 nF (103)',
    nameFa: 'خازن عدسی سرامیکی ۱۰ نانوفاراد (۱۰۳)',
    descriptionEn: 'General-purpose X7R ceramic disc capacitor, 10 nF (code 103), 50V, great for NE555 CTRL & filters.',
    descriptionFa: 'خازن سرامیکی عدسی ۱۰ نانوفاراد (کد ۱۰۳) ۵۰ ولت مناسب پایه کنترل ۵۵۵ و فیلتر.',
    category: 'capacitors',
    packageName: 'DISC-5MM',
    placementMode: 'two-pin-stretch',
    designatorPrefix: 'C',
    defaultValue: '10 nF',
    defaultNumericValue: 10e-9,
    unit: 'F',
    valueEditable: true,
    minPinSpanCols: 1,
    defaultPinSpanCols: 2,
    maxPinSpanCols: 6,
    defaultParams15: params15({
      nominalValue: 10e-9,
      tolerancePercent: 10,
      seriesResistanceRs: 0.1,
      parallelLeakageR: 5e10,
      maxVoltageV: 50,
      maxCurrentA: 0.25,
      parasiticCapF: 0.4e-12,
      leadInductanceH: 6e-9,
      hfCouplingFactor: 0.04,
      ratedPowerW: 0.2,
      maxTempC: 125,
      tempCoeffPpm: 200,
    }),
    pins: TWO_PIN_PASSIVE,
    schematicSymbolId: 'capacitor',
    physicalPreviewId: 'cap-ceramic-disc',
    glbPath: '/models/cap_ceramic_disc.glb',
    assetContract: {
      glbPath: '/models/cap_ceramic_disc.glb',
      scale: 1.0,
      bodyNodes: ['Cap_Ceramic_DiscBody', 'Cap_Ceramic_Boot_L', 'Cap_Ceramic_Boot_R'],
      leadNodes: ['Cap_Ceramic_Lead_L', 'Cap_Ceramic_Lead_R'],
      spicePrefix: 'C',
      spicePinOrder: ['1', '2'],
      packageName: 'DISC-5MM',
    },
    keywords: ['capacitor', 'ceramic', 'disc', '103', '10n', '10nf', 'خازن', 'عدسی', 'سرامیکی'],
    specs: { Capacitance: '10 nF (103)', Dielectric: 'X7R', Voltage: '50 V' },
  },
  {
    id: 'cap-cer-100n',
    partNumber: 'CAP-CER-104',
    nameEn: 'Ceramic Disc Capacitor 100 nF (104)',
    nameFa: 'خازن عدسی سرامیکی ۱۰۰ نانوفاراد (۱۰۴)',
    descriptionEn: 'Standard bypass/decoupling ceramic disc capacitor, 100 nF (code 104), 50V.',
    descriptionFa: 'خازن عدسی دکوپلاژ ۱۰۰ نانوفاراد (کد ۱۰۴) ۵۰ ولت.',
    category: 'capacitors',
    packageName: 'DISC-5MM',
    placementMode: 'two-pin-stretch',
    designatorPrefix: 'C',
    defaultValue: '100 nF',
    defaultNumericValue: 100e-9,
    unit: 'F',
    valueEditable: true,
    minPinSpanCols: 1,
    defaultPinSpanCols: 2,
    maxPinSpanCols: 6,
    defaultParams15: params15({
      nominalValue: 100e-9,
      tolerancePercent: 10,
      seriesResistanceRs: 0.08,
      parallelLeakageR: 2e10,
      maxVoltageV: 50,
      maxCurrentA: 0.3,
      parasiticCapF: 0.5e-12,
      leadInductanceH: 6e-9,
      hfCouplingFactor: 0.04,
      ratedPowerW: 0.2,
      maxTempC: 125,
      tempCoeffPpm: 250,
    }),
    pins: TWO_PIN_PASSIVE,
    schematicSymbolId: 'capacitor',
    physicalPreviewId: 'cap-ceramic-disc',
    glbPath: '/models/cap_ceramic_disc.glb',
    assetContract: {
      glbPath: '/models/cap_ceramic_disc.glb',
      scale: 1.0,
      bodyNodes: ['Cap_Ceramic_DiscBody', 'Cap_Ceramic_Boot_L', 'Cap_Ceramic_Boot_R'],
      leadNodes: ['Cap_Ceramic_Lead_L', 'Cap_Ceramic_Lead_R'],
      spicePrefix: 'C',
      spicePinOrder: ['1', '2'],
      packageName: 'DISC-5MM',
    },
    keywords: ['capacitor', 'ceramic', 'disc', '104', '100n', '100nf', '0.1uf', 'bypass', 'خازن', 'عدسی', 'سرامیکی'],
    specs: { Capacitance: '100 nF (104)', Dielectric: 'X7R', Voltage: '50 V' },
  },
  {
    id: 'cap-film-100n',
    partNumber: 'CAP-FILM-100N',
    nameEn: 'Film Box Capacitor 100 nF (MKP)',
    nameFa: 'خازن فیلم جعبه‌ای ۱۰۰ نانوفاراد (MKP)',
    descriptionEn: 'Metallized polypropylene (MKP) box film capacitor, 100 nF 100V, low-ESR precision audio/filter.',
    descriptionFa: 'خازن فیلم پلی‌پروپیلن جعبه‌ای ۱۰۰ نانوفاراد ۱۰۰ ولت با تلفات پایین برای فیلتر و صوت.',
    category: 'capacitors',
    packageName: 'BOX-7.5MM',
    placementMode: 'two-pin-stretch',
    designatorPrefix: 'C',
    defaultValue: '100 nF',
    defaultNumericValue: 100e-9,
    unit: 'F',
    valueEditable: true,
    minPinSpanCols: 2,
    defaultPinSpanCols: 3,
    maxPinSpanCols: 8,
    defaultParams15: params15({
      nominalValue: 100e-9,
      tolerancePercent: 5,
      seriesResistanceRs: 0.03,
      parallelLeakageR: 1e11,
      maxVoltageV: 100,
      maxCurrentA: 0.5,
      parasiticCapF: 0.6e-12,
      leadInductanceH: 8e-9,
      hfCouplingFactor: 0.04,
      ratedPowerW: 0.3,
      maxTempC: 110,
      tempCoeffPpm: -100,
    }),
    pins: TWO_PIN_PASSIVE,
    schematicSymbolId: 'capacitor',
    physicalPreviewId: 'cap-film-box',
    glbPath: '/models/cap_film_box.glb',
    assetContract: {
      glbPath: '/models/cap_film_box.glb',
      scale: 1.0,
      bodyNodes: ['Cap_Film_BoxBody'],
      leadNodes: ['Cap_Film_Lead_L', 'Cap_Film_Lead_R'],
      spicePrefix: 'C',
      spicePinOrder: ['1', '2'],
      packageName: 'BOX-7.5MM',
    },
    keywords: ['capacitor', 'film', 'box', 'mkp', 'mylar', '100n', '100nf', 'خازن', 'فیلم', 'پلی‌استر'],
    specs: { Capacitance: '100 nF', Type: 'MKP Film', Voltage: '100 V' },
  },
  {
    id: 'cap-film-1u',
    partNumber: 'CAP-FILM-1U',
    nameEn: 'Film Box Capacitor 1 µF (MKP)',
    nameFa: 'خازن فیلم جعبه‌ای ۱ میکروفاراد (MKP)',
    descriptionEn: 'Metallized polypropylene box film capacitor, 1 µF 63V, non-polarized coupling/snubber.',
    descriptionFa: 'خازن فیلم جعبه‌ای بدون قطب ۱ میکروفاراد ۶۳ ولت مناسب کوپلاژ و اسنابر.',
    category: 'capacitors',
    packageName: 'BOX-7.5MM',
    placementMode: 'two-pin-stretch',
    designatorPrefix: 'C',
    defaultValue: '1 µF',
    defaultNumericValue: 1e-6,
    unit: 'F',
    valueEditable: true,
    minPinSpanCols: 2,
    defaultPinSpanCols: 3,
    maxPinSpanCols: 8,
    defaultParams15: params15({
      nominalValue: 1e-6,
      tolerancePercent: 5,
      seriesResistanceRs: 0.04,
      parallelLeakageR: 5e10,
      maxVoltageV: 63,
      maxCurrentA: 0.6,
      parasiticCapF: 0.8e-12,
      leadInductanceH: 9e-9,
      hfCouplingFactor: 0.05,
      ratedPowerW: 0.4,
      maxTempC: 110,
      tempCoeffPpm: -100,
    }),
    pins: TWO_PIN_PASSIVE,
    schematicSymbolId: 'capacitor',
    physicalPreviewId: 'cap-film-box',
    glbPath: '/models/cap_film_box.glb',
    assetContract: {
      glbPath: '/models/cap_film_box.glb',
      scale: 1.0,
      bodyNodes: ['Cap_Film_BoxBody'],
      leadNodes: ['Cap_Film_Lead_L', 'Cap_Film_Lead_R'],
      spicePrefix: 'C',
      spicePinOrder: ['1', '2'],
      packageName: 'BOX-7.5MM',
    },
    keywords: ['capacitor', 'film', 'box', 'mkp', '1u', '1uf', 'خازن', 'فیلم'],
    specs: { Capacitance: '1 µF', Type: 'MKP Film', Voltage: '63 V' },
  },

  // ==================== 4. INDUCTORS (4) ====================
  {
    id: 'ind-axial-100u',
    partNumber: 'IND-AX-100U',
    nameEn: 'Axial RF Inductor 100 µH',
    nameFa: 'سلف محوری ۱۰۰ میکروهانری',
    descriptionEn: 'Color-coded axial RF choke inductor, 100 µH ±10%, 0410 package.',
    descriptionFa: 'سلف محوری با کد رنگی ۱۰۰ میکروهانری تلرانس ±۱۰% برای مدارهای RF و فیلتر.',
    category: 'inductors',
    packageName: 'AXIAL-0410',
    placementMode: 'two-pin-stretch',
    designatorPrefix: 'L',
    defaultValue: '100 µH',
    defaultNumericValue: 100e-6,
    unit: 'H',
    valueEditable: true,
    minPinSpanCols: 2,
    defaultPinSpanCols: 4,
    maxPinSpanCols: 10,
    defaultParams15: params15({
      nominalValue: 100e-6,
      tolerancePercent: 10,
      seriesResistanceRs: 1.8,
      parallelLeakageR: 1e8,
      maxVoltageV: 100,
      maxCurrentA: 0.35,
      parasiticCapF: 3e-12,
      leadInductanceH: 8e-9,
      hfCouplingFactor: 0.15,
      ratedPowerW: 0.4,
      thermalResistanceCPerW: 180,
      thermalCapacitanceJPerC: 0.1,
      maxTempC: 125,
      tempCoeffPpm: 400,
    }),
    pins: TWO_PIN_PASSIVE,
    schematicSymbolId: 'inductor',
    physicalPreviewId: 'inductor-axial',
    glbPath: '/models/inductor_axial.glb',
    assetContract: {
      glbPath: '/models/inductor_axial.glb',
      scale: 1.0,
      bodyNodes: ['Inductor_Axial_Body'],
      leadNodes: ['Inductor_Axial_Lead_L', 'Inductor_Axial_Lead_R'],
      spicePrefix: 'L',
      spicePinOrder: ['1', '2'],
      packageName: 'AXIAL-0410',
    },
    keywords: ['inductor', 'coil', 'choke', 'axial', '100u', '100uh', 'سلف', 'سیم‌پیچ', 'چوک', 'محوری'],
    specs: { Inductance: '100 µH', Package: 'AXIAL-0410', Tolerance: '±10%' },
  },
  {
    id: 'ind-drum-47u',
    partNumber: 'IND-DRUM-47U',
    nameEn: 'Drum Power Inductor 47 µH',
    nameFa: 'سلف بوبینی ۴۷ میکروهانری',
    descriptionEn: 'Vertical ferrite drum-core radial inductor, 47 µH, 1.5 A rated for DC-DC converters.',
    descriptionFa: 'سلف بوبینی فریت عمودی ۴۷ میکروهانری ۱.۵ آمپر مناسب مبدل‌های سوئیچینگ DC-DC.',
    category: 'inductors',
    packageName: 'DRUM-8X10',
    placementMode: 'two-pin-stretch',
    designatorPrefix: 'L',
    defaultValue: '47 µH',
    defaultNumericValue: 47e-6,
    unit: 'H',
    valueEditable: true,
    minPinSpanCols: 1,
    defaultPinSpanCols: 2,
    maxPinSpanCols: 6,
    defaultParams15: params15({
      nominalValue: 47e-6,
      tolerancePercent: 10,
      seriesResistanceRs: 0.25,
      parallelLeakageR: 1e8,
      maxVoltageV: 100,
      maxCurrentA: 1.5,
      parasiticCapF: 5e-12,
      leadInductanceH: 10e-9,
      hfCouplingFactor: 0.2,
      ratedPowerW: 1.2,
      thermalResistanceCPerW: 85,
      thermalCapacitanceJPerC: 0.35,
      maxTempC: 130,
      tempCoeffPpm: 500,
    }),
    pins: TWO_PIN_PASSIVE,
    schematicSymbolId: 'inductor',
    physicalPreviewId: 'inductor-drum',
    glbPath: '/models/inductor_drum.glb',
    assetContract: {
      glbPath: '/models/inductor_drum.glb',
      scale: 1.0,
      bodyNodes: ['Inductor_Drum_Ferrite', 'Inductor_Drum_CopperWinding', 'Inductor_Drum_InnerWinding'],
      leadNodes: ['Inductor_Drum_Lead_L', 'Inductor_Drum_Lead_R'],
      spicePrefix: 'L',
      spicePinOrder: ['1', '2'],
      packageName: 'DRUM-8X10',
    },
    keywords: ['inductor', 'drum', 'radial', 'coil', '47u', '47uh', 'buck', 'سلف', 'بوبینی', 'قرقره‌ای'],
    specs: { Inductance: '47 µH', 'I_sat': '1.5 A', Core: 'Ferrite Drum' },
  },
  {
    id: 'ind-drum-1m',
    partNumber: 'IND-1M',
    nameEn: 'Drum Filter Inductor 1 mH',
    nameFa: 'سلف بوبینی فیلتر ۱ میلی‌هانری',
    descriptionEn: 'High-inductance ferrite drum radial choke, 1 mH, 0.5 A rated for audio/LC filtering.',
    descriptionFa: 'سلف بوبینی ۱ میلی‌هانری ۰.۵ آمپر مناسب فیلترهای LC و مدارهای صوتی.',
    category: 'inductors',
    packageName: 'DRUM-8X10',
    placementMode: 'two-pin-stretch',
    designatorPrefix: 'L',
    defaultValue: '1 mH',
    defaultNumericValue: 1e-3,
    unit: 'H',
    valueEditable: true,
    minPinSpanCols: 1,
    defaultPinSpanCols: 2,
    maxPinSpanCols: 6,
    defaultParams15: params15({
      nominalValue: 1e-3,
      tolerancePercent: 10,
      seriesResistanceRs: 2.2,
      parallelLeakageR: 1e8,
      maxVoltageV: 100,
      maxCurrentA: 0.5,
      parasiticCapF: 8e-12,
      leadInductanceH: 10e-9,
      hfCouplingFactor: 0.22,
      ratedPowerW: 1.0,
      thermalResistanceCPerW: 90,
      thermalCapacitanceJPerC: 0.35,
      maxTempC: 130,
      tempCoeffPpm: 500,
    }),
    pins: TWO_PIN_PASSIVE,
    schematicSymbolId: 'inductor',
    physicalPreviewId: 'inductor-drum',
    glbPath: '/models/inductor_drum.glb',
    assetContract: {
      glbPath: '/models/inductor_drum.glb',
      scale: 1.0,
      bodyNodes: ['Inductor_Drum_Ferrite', 'Inductor_Drum_CopperWinding', 'Inductor_Drum_InnerWinding'],
      leadNodes: ['Inductor_Drum_Lead_L', 'Inductor_Drum_Lead_R'],
      spicePrefix: 'L',
      spicePinOrder: ['1', '2'],
      packageName: 'DRUM-8X10',
    },
    keywords: ['inductor', 'drum', '1m', '1mh', 'choke', 'filter', 'سلف', 'بوبینی', 'میلی هانری'],
    specs: { Inductance: '1 mH', 'I_sat': '0.5 A', Core: 'Ferrite Drum' },
  },
  {
    id: 'ind-toroid-220u',
    partNumber: 'IND-TOR-220U',
    nameEn: 'Toroidal Inductor 220 µH',
    nameFa: 'سلف حلقوی (تروئیدی) ۲۲۰ میکروهانری',
    descriptionEn: 'Copper-wound ferrite toroidal inductor, 220 µH, low EMI leakage for power filtering.',
    descriptionFa: 'سلف حلقوی با هسته فریت و سیم‌پیچ مسی ۲۲۰ میکروهانری با نشتی مغناطیسی بسیار کم.',
    category: 'inductors',
    packageName: 'TOROID-12MM',
    placementMode: 'two-pin-stretch',
    designatorPrefix: 'L',
    defaultValue: '220 µH',
    defaultNumericValue: 220e-6,
    unit: 'H',
    valueEditable: true,
    minPinSpanCols: 2,
    defaultPinSpanCols: 3,
    maxPinSpanCols: 8,
    defaultParams15: params15({
      nominalValue: 220e-6,
      tolerancePercent: 10,
      seriesResistanceRs: 0.12,
      parallelLeakageR: 1e8,
      maxVoltageV: 150,
      maxCurrentA: 3.0,
      parasiticCapF: 6e-12,
      leadInductanceH: 10e-9,
      hfCouplingFactor: 0.08,
      ratedPowerW: 2.5,
      thermalResistanceCPerW: 55,
      thermalCapacitanceJPerC: 0.6,
      maxTempC: 135,
      tempCoeffPpm: 450,
    }),
    pins: TWO_PIN_PASSIVE,
    schematicSymbolId: 'inductor',
    physicalPreviewId: 'inductor-toroid',
    glbPath: '/models/inductor_toroid.glb',
    assetContract: {
      glbPath: '/models/inductor_toroid.glb',
      scale: 1.0,
      bodyNodes: ['Inductor_Toroid_Core', 'Inductor_Toroid_CopperCoil'],
      leadNodes: ['Inductor_Toroid_Lead_L', 'Inductor_Toroid_Lead_R'],
      spicePrefix: 'L',
      spicePinOrder: ['1', '2'],
      packageName: 'TOROID-12MM',
    },
    keywords: ['inductor', 'toroid', 'toroidal', 'ring', '220u', '220uh', 'سلف', 'حلقوی', 'تروئید'],
    specs: { Inductance: '220 µH', 'I_sat': '3.0 A', Core: 'Ferrite Toroid' },
  },

  // ==================== 5. DIODES & LEDs (9) ====================
  makeLed('led-red', 'LED-RED', 'red', '5mm Red LED (625 nm)', 'قرمز ۵ میلی‌متری', 1.9, '625 nm', ['red', 'قرمز']),
  makeLed('led-green', 'LED-GREEN', 'green', '5mm Green LED (525 nm)', 'سبز ۵ میلی‌متری', 2.1, '525 nm', ['green', 'سبز']),
  makeLed('led-blue', 'LED-BLUE', 'blue', '5mm Blue LED (465 nm)', 'آبی ۵ میلی‌متری', 3.1, '465 nm', ['blue', 'آبی']),
  makeLed('led-yellow', 'LED-YELLOW', 'yellow', '5mm Yellow LED (590 nm)', 'زرد ۵ میلی‌متری', 2.0, '590 nm', ['yellow', 'زرد']),
  makeLed('led-white', 'LED-WHITE', 'white', '5mm White LED (6000K)', 'سفید ۵ میلی‌متری', 3.2, '6000 K', ['white', 'سفید']),
  {
    id: 'diode-1n4007',
    partNumber: '1N4007',
    nameEn: '1N4007 Silicon Rectifier Diode (1000V 1A)',
    nameFa: 'دیود یکسوساز 1N4007 (۱۰۰۰ ولت ۱ آمپر)',
    descriptionEn: 'General-purpose silicon rectifier diode, DO-41 axial package, Vf ≈ 0.72V, 1000V PIV, 1A.',
    descriptionFa: 'دیود یکسوساز سیلیکونی استاندارد DO-41 با ولتاژ معکوس ۱۰۰۰ ولت و جریان ۱ آمپر.',
    category: 'diodes',
    packageName: 'DO-41',
    placementMode: 'two-pin-stretch',
    designatorPrefix: 'D',
    defaultValue: '1N4007',
    defaultNumericValue: 0.72,
    unit: 'V',
    valueEditable: false,
    minPinSpanCols: 2,
    defaultPinSpanCols: 4,
    maxPinSpanCols: 10,
    defaultParams15: params15({
      nominalValue: 0.72,
      tolerancePercent: 5,
      seriesResistanceRs: 0.42,
      parallelLeakageR: 2e8,
      maxVoltageV: 1000,
      maxCurrentA: 1.0,
      parasiticCapF: 15e-12,
      leadInductanceH: 8e-9,
      hfCouplingFactor: 0.05,
      ratedPowerW: 1.0,
      thermalResistanceCPerW: 110,
      thermalCapacitanceJPerC: 0.09,
      maxTempC: 150,
      tempCoeffPpm: -2200,
      shotNoiseFactor: 1.0,
      flickerNoiseFactor: 0.2,
      forwardVoltageV: 0.72,
    }),
    pins: DIODE_AK_PINS,
    schematicSymbolId: 'diode',
    physicalPreviewId: 'diode-do41',
    glbPath: '/models/diode_do41.glb',
    assetContract: {
      glbPath: '/models/diode_do41.glb',
      scale: 1.0,
      bodyNodes: ['Diode_Body'],
      leadNodes: ['Diode_Lead_Anode', 'Diode_Lead_Cathode'],
      spicePrefix: 'D',
      spiceModel: 'D1N4007',
      spicePinOrder: ['A', 'K'],
      packageName: 'DO-41',
      shaderHooks: { thermalFlirUniform: 'uTemperatureC', burnoutMixUniform: 'uBurnoutFactor' },
    },
    keywords: ['diode', 'rectifier', '1n4007', 'do-41', 'silicon', 'bridge', 'دیود', 'یکسوساز'],
    specs: { 'V_RRM': '1000 V', 'I_F': '1.0 A', 'V_F': '0.72 V' },
  },
  {
    id: 'diode-1n4148',
    partNumber: '1N4148',
    nameEn: '1N4148 Fast Switching Signal Diode',
    nameFa: 'دیود سیگنال سریع 1N4148',
    descriptionEn: 'High-speed switching silicon signal diode, 100V 200mA, trr 4 ns.',
    descriptionFa: 'دیود سوئیچینگ سریع سیگنال ۱۰۰ ولت ۲۰۰ میلی‌آمپر با زمان بازیابی ۴ نانوثانیه.',
    category: 'diodes',
    packageName: 'DO-35',
    placementMode: 'two-pin-stretch',
    designatorPrefix: 'D',
    defaultValue: '1N4148',
    defaultNumericValue: 0.68,
    unit: 'V',
    valueEditable: false,
    minPinSpanCols: 2,
    defaultPinSpanCols: 4,
    maxPinSpanCols: 10,
    defaultParams15: params15({
      nominalValue: 0.68,
      tolerancePercent: 5,
      seriesResistanceRs: 1.1,
      parallelLeakageR: 5e8,
      maxVoltageV: 100,
      maxCurrentA: 0.2,
      parasiticCapF: 4e-12,
      leadInductanceH: 6e-9,
      hfCouplingFactor: 0.03,
      ratedPowerW: 0.5,
      thermalResistanceCPerW: 250,
      thermalCapacitanceJPerC: 0.04,
      maxTempC: 150,
      tempCoeffPpm: -2100,
      shotNoiseFactor: 1.0,
      flickerNoiseFactor: 0.15,
      forwardVoltageV: 0.68,
    }),
    pins: DIODE_AK_PINS,
    schematicSymbolId: 'diode',
    physicalPreviewId: 'diode-do41',
    glbPath: '/models/diode_do41.glb',
    assetContract: {
      glbPath: '/models/diode_do41.glb',
      scale: 1.0,
      bodyNodes: ['Diode_Body'],
      leadNodes: ['Diode_Lead_Anode', 'Diode_Lead_Cathode'],
      spicePrefix: 'D',
      spiceModel: 'D1N4148',
      spicePinOrder: ['A', 'K'],
      packageName: 'DO-35',
      shaderHooks: { thermalFlirUniform: 'uTemperatureC', burnoutMixUniform: 'uBurnoutFactor' },
    },
    keywords: ['diode', 'signal', 'switching', '1n4148', 'fast', 'دیود', 'سیگنال', 'سریع'],
    specs: { 'V_R': '100 V', 'I_F': '200 mA', 't_rr': '4 ns' },
  },
  {
    id: 'diode-1n4733a',
    partNumber: '1N4733A',
    nameEn: '1N4733A Zener Diode 5.1V 1W',
    nameFa: 'دیود زنر 1N4733A (۵.۱ ولت ۱ وات)',
    descriptionEn: 'Precision 5.1V 1W Zener voltage regulator diode in DO-41 axial package.',
    descriptionFa: 'دیود زنر تثبیت‌کننده ولتاژ ۵.۱ ولت ۱ وات در پکیج DO-41.',
    category: 'diodes',
    packageName: 'DO-41',
    placementMode: 'two-pin-stretch',
    designatorPrefix: 'DZ',
    defaultValue: '5.1 V',
    defaultNumericValue: 5.1,
    unit: 'V',
    valueEditable: false,
    minPinSpanCols: 2,
    defaultPinSpanCols: 4,
    maxPinSpanCols: 10,
    defaultParams15: params15({
      nominalValue: 5.1,
      tolerancePercent: 5,
      seriesResistanceRs: 4.5,
      parallelLeakageR: 5e7,
      maxVoltageV: 18,
      maxCurrentA: 0.2,
      parasiticCapF: 40e-12,
      leadInductanceH: 8e-9,
      hfCouplingFactor: 0.05,
      ratedPowerW: 1.0,
      thermalResistanceCPerW: 115,
      thermalCapacitanceJPerC: 0.09,
      maxTempC: 150,
      tempCoeffPpm: 200,
      shotNoiseFactor: 1.2,
      flickerNoiseFactor: 0.5,
      forwardVoltageV: 0.72,
      zenerVoltageV: 5.1,
    }),
    pins: DIODE_AK_PINS,
    schematicSymbolId: 'diode-zener',
    physicalPreviewId: 'diode-do41',
    glbPath: '/models/diode_zener_glass.glb',
    assetContract: {
      glbPath: '/models/diode_zener_glass.glb',
      scale: 1.0,
      bodyNodes: ['Diode_Body', 'Diode_Internal_Core'],
      leadNodes: ['Diode_Lead_Anode', 'Diode_Lead_Cathode'],
      spicePrefix: 'D',
      spiceModel: 'D1N4733A',
      spicePinOrder: ['A', 'K'],
      packageName: 'DO-41',
      shaderHooks: { thermalFlirUniform: 'uTemperatureC', burnoutMixUniform: 'uBurnoutFactor' },
    },
    keywords: ['diode', 'zener', '1n4733', '1n4733a', '5.1v', 'regulator', 'دیود', 'زنر', 'تثبیت'],
    specs: { 'V_Z': '5.1 V', Power: '1.0 W', Tolerance: '±5%' },
  },
  {
    id: 'diode-1n5819',
    partNumber: '1N5819',
    nameEn: '1N5819 Schottky Barrier Diode (40V 1A)',
    nameFa: 'دیود شاتکی 1N5819 (۴۰ ولت ۱ آمپر)',
    descriptionEn: 'Low forward-voltage drop Schottky barrier diode, Vf ≈ 0.32V, 40V 1A.',
    descriptionFa: 'دیود شاتکی با افت ولتاژ بسیار کم (۰.۳۲ ولت)، ۴۰ ولت ۱ آمپر.',
    category: 'diodes',
    packageName: 'DO-41',
    placementMode: 'two-pin-stretch',
    designatorPrefix: 'D',
    defaultValue: '1N5819',
    defaultNumericValue: 0.32,
    unit: 'V',
    valueEditable: false,
    minPinSpanCols: 2,
    defaultPinSpanCols: 4,
    maxPinSpanCols: 10,
    defaultParams15: params15({
      nominalValue: 0.32,
      tolerancePercent: 5,
      seriesResistanceRs: 0.22,
      parallelLeakageR: 5e6,
      maxVoltageV: 40,
      maxCurrentA: 1.0,
      parasiticCapF: 60e-12,
      leadInductanceH: 8e-9,
      hfCouplingFactor: 0.06,
      ratedPowerW: 1.0,
      thermalResistanceCPerW: 100,
      thermalCapacitanceJPerC: 0.09,
      maxTempC: 125,
      tempCoeffPpm: -1600,
      shotNoiseFactor: 1.0,
      flickerNoiseFactor: 0.15,
      forwardVoltageV: 0.32,
    }),
    pins: DIODE_AK_PINS,
    schematicSymbolId: 'diode-schottky',
    physicalPreviewId: 'diode-do41',
    glbPath: '/models/diode_do41.glb',
    assetContract: {
      glbPath: '/models/diode_do41.glb',
      scale: 1.0,
      bodyNodes: ['Diode_Body'],
      leadNodes: ['Diode_Lead_Anode', 'Diode_Lead_Cathode'],
      spicePrefix: 'D',
      spiceModel: 'D1N5819',
      spicePinOrder: ['A', 'K'],
      packageName: 'DO-41',
      shaderHooks: { thermalFlirUniform: 'uTemperatureC', burnoutMixUniform: 'uBurnoutFactor' },
    },
    keywords: ['diode', 'schottky', '1n5819', '0.3v', 'low drop', 'دیود', 'شاتکی'],
    specs: { 'V_R': '40 V', 'I_F': '1.0 A', 'V_F': '0.32 V' },
  },

  // ==================== 6. TRANSISTORS & MOSFETs (9) ====================
  {
    id: 'bjt-2n2222a',
    partNumber: '2N2222A',
    nameEn: '2N2222A NPN BJT (TO-92)',
    nameFa: 'ترانزیستور دوقطبی 2N2222A نوع NPN',
    descriptionEn: 'General-purpose NPN switching & amplifier BJT, 40V 800mA, TO-92 package (E-B-C).',
    descriptionFa: 'ترانزیستور دوقطبی NPN پرکاربرد سوئیچینگ و تقویت‌کننده ۴۰ ولت ۸۰۰ میلی‌آمپر، پکیج TO-92 با ترتیب پایه E-B-C.',
    category: 'transistors',
    packageName: 'TO-92',
    placementMode: 'multi-pin-rigid',
    designatorPrefix: 'Q',
    defaultValue: '2N2222A',
    valueEditable: false,
    defaultParams15: params15({
      nominalValue: 200,
      tolerancePercent: 15,
      seriesResistanceRs: 0.8,
      parallelLeakageR: 5e7,
      maxVoltageV: 40,
      maxCurrentA: 0.8,
      parasiticCapF: 8e-12,
      leadInductanceH: 6e-9,
      hfCouplingFactor: 0.06,
      ratedPowerW: 0.625,
      thermalResistanceCPerW: 200,
      thermalCapacitanceJPerC: 0.05,
      maxTempC: 150,
      tempCoeffPpm: 1500,
      shotNoiseFactor: 1.0,
      flickerNoiseFactor: 0.4,
      beta: 200,
      forwardVoltageV: 0.7,
    }),
    pins: BJT_TO92_EBC_PINS,
    schematicSymbolId: 'bjt-npn',
    physicalPreviewId: 'bjt-to92',
    glbPath: '/models/bjt_to92.glb',
    assetContract: {
      glbPath: '/models/bjt_to92.glb',
      scale: 1.0,
      bodyNodes: ['BJT_TO92_Body'],
      leadNodes: ['BJT_TO92_Lead_E', 'BJT_TO92_Lead_B', 'BJT_TO92_Lead_C'],
      spicePrefix: 'Q',
      spiceModel: 'Q2N2222A',
      spicePinOrder: ['C', 'B', 'E'],
      packageName: 'TO-92',
      shaderHooks: { thermalFlirUniform: 'uTemperatureC', burnoutMixUniform: 'uBurnoutFactor' },
    },
    keywords: ['transistor', 'bjt', 'npn', '2n2222', '2n2222a', 'to-92', 'to92', 'ebc', 'ترانزیستور', 'دوقطبی'],
    specs: { Polarity: 'NPN', 'V_CEO': '40 V', 'I_C': '800 mA', Pinout: 'E-B-C' },
  },
  {
    id: 'bjt-bc547b',
    partNumber: 'BC547B',
    nameEn: 'BC547B NPN BJT (TO-92)',
    nameFa: 'ترانزیستور دوقطبی BC547B نوع NPN',
    descriptionEn: 'Low-noise small-signal NPN BJT, 45V 100mA, hFE 200–450, TO-92 package (E-B-C).',
    descriptionFa: 'ترانزیستور سیگنال کوچک کم‌نویز NPN با بهره بالا ۴۵ ولت ۱۰۰ میلی‌آمپر، پکیج TO-92 (E-B-C).',
    category: 'transistors',
    packageName: 'TO-92',
    placementMode: 'multi-pin-rigid',
    designatorPrefix: 'Q',
    defaultValue: 'BC547B',
    valueEditable: false,
    defaultParams15: params15({
      nominalValue: 300,
      tolerancePercent: 15,
      seriesResistanceRs: 1.2,
      parallelLeakageR: 8e7,
      maxVoltageV: 45,
      maxCurrentA: 0.1,
      parasiticCapF: 6e-12,
      leadInductanceH: 6e-9,
      hfCouplingFactor: 0.05,
      ratedPowerW: 0.5,
      thermalResistanceCPerW: 250,
      thermalCapacitanceJPerC: 0.045,
      maxTempC: 150,
      tempCoeffPpm: 1500,
      shotNoiseFactor: 0.85,
      flickerNoiseFactor: 0.25,
      beta: 300,
      forwardVoltageV: 0.68,
    }),
    pins: BJT_TO92_EBC_PINS,
    schematicSymbolId: 'bjt-npn',
    physicalPreviewId: 'bjt-to92',
    glbPath: '/models/bjt_to92.glb',
    assetContract: {
      glbPath: '/models/bjt_to92.glb',
      scale: 1.0,
      bodyNodes: ['BJT_TO92_Body'],
      leadNodes: ['BJT_TO92_Lead_E', 'BJT_TO92_Lead_B', 'BJT_TO92_Lead_C'],
      spicePrefix: 'Q',
      spiceModel: 'BC547B',
      spicePinOrder: ['C', 'B', 'E'],
      packageName: 'TO-92',
      shaderHooks: { thermalFlirUniform: 'uTemperatureC', burnoutMixUniform: 'uBurnoutFactor' },
    },
    keywords: ['transistor', 'bjt', 'npn', 'bc547', 'bc547b', 'to-92', 'to92', 'ebc', 'ترانزیستور', 'دوقطبی'],
    specs: { Polarity: 'NPN', 'V_CEO': '45 V', 'I_C': '100 mA', Pinout: 'E-B-C' },
  },
  {
    id: 'bjt-2n3904',
    partNumber: '2N3904',
    nameEn: '2N3904 NPN BJT (TO-92)',
    nameFa: 'ترانزیستور دوقطبی 2N3904 نوع NPN',
    descriptionEn: 'Classic general-purpose NPN small-signal BJT, 40V 200mA, TO-92 package (E-B-C).',
    descriptionFa: 'ترانزیستور استاندارد NPN سیگنال کوچک ۴۰ ولت ۲۰۰ میلی‌آمپر، پکیج TO-92 (E-B-C).',
    category: 'transistors',
    packageName: 'TO-92',
    placementMode: 'multi-pin-rigid',
    designatorPrefix: 'Q',
    defaultValue: '2N3904',
    valueEditable: false,
    defaultParams15: params15({
      nominalValue: 180,
      tolerancePercent: 15,
      seriesResistanceRs: 1.0,
      parallelLeakageR: 6e7,
      maxVoltageV: 40,
      maxCurrentA: 0.2,
      parasiticCapF: 6e-12,
      leadInductanceH: 6e-9,
      hfCouplingFactor: 0.05,
      ratedPowerW: 0.625,
      thermalResistanceCPerW: 200,
      thermalCapacitanceJPerC: 0.05,
      maxTempC: 150,
      tempCoeffPpm: 1500,
      shotNoiseFactor: 1.0,
      flickerNoiseFactor: 0.35,
      beta: 180,
      forwardVoltageV: 0.7,
    }),
    pins: BJT_TO92_EBC_PINS,
    schematicSymbolId: 'bjt-npn',
    physicalPreviewId: 'bjt-to92',
    glbPath: '/models/bjt_to92.glb',
    assetContract: {
      glbPath: '/models/bjt_to92.glb',
      scale: 1.0,
      bodyNodes: ['BJT_TO92_Body'],
      leadNodes: ['BJT_TO92_Lead_E', 'BJT_TO92_Lead_B', 'BJT_TO92_Lead_C'],
      spicePrefix: 'Q',
      spiceModel: 'Q2N3904',
      spicePinOrder: ['C', 'B', 'E'],
      packageName: 'TO-92',
      shaderHooks: { thermalFlirUniform: 'uTemperatureC', burnoutMixUniform: 'uBurnoutFactor' },
    },
    keywords: ['transistor', 'bjt', 'npn', '2n3904', 'to-92', 'to92', 'ebc', 'ترانزیستور', 'دوقطبی'],
    specs: { Polarity: 'NPN', 'V_CEO': '40 V', 'I_C': '200 mA', Pinout: 'E-B-C' },
  },
  {
    id: 'bjt-2n3906',
    partNumber: '2N3906',
    nameEn: '2N3906 PNP BJT (TO-92)',
    nameFa: 'ترانزیستور دوقطبی 2N3906 نوع PNP',
    descriptionEn: 'Complementary PNP small-signal BJT paired with 2N3904, -40V -200mA, TO-92 (E-B-C).',
    descriptionFa: 'ترانزیستور مکمل PNP (جفت 2N3904) با ولتاژ ۴۰- ولت و جریان ۲۰۰- میلی‌آمپر، پکیج TO-92 (E-B-C).',
    category: 'transistors',
    packageName: 'TO-92',
    placementMode: 'multi-pin-rigid',
    designatorPrefix: 'Q',
    defaultValue: '2N3906',
    valueEditable: false,
    defaultParams15: params15({
      nominalValue: 160,
      tolerancePercent: 15,
      seriesResistanceRs: 1.0,
      parallelLeakageR: 6e7,
      maxVoltageV: 40,
      maxCurrentA: 0.2,
      parasiticCapF: 7e-12,
      leadInductanceH: 6e-9,
      hfCouplingFactor: 0.05,
      ratedPowerW: 0.625,
      thermalResistanceCPerW: 200,
      thermalCapacitanceJPerC: 0.05,
      maxTempC: 150,
      tempCoeffPpm: 1500,
      shotNoiseFactor: 1.0,
      flickerNoiseFactor: 0.35,
      beta: 160,
      forwardVoltageV: 0.7,
    }),
    pins: BJT_TO92_EBC_PINS,
    schematicSymbolId: 'bjt-pnp',
    physicalPreviewId: 'bjt-to92',
    glbPath: '/models/bjt_to92.glb',
    assetContract: {
      glbPath: '/models/bjt_to92.glb',
      scale: 1.0,
      bodyNodes: ['BJT_TO92_Body'],
      leadNodes: ['BJT_TO92_Lead_E', 'BJT_TO92_Lead_B', 'BJT_TO92_Lead_C'],
      spicePrefix: 'Q',
      spiceModel: 'Q2N3906',
      spicePinOrder: ['C', 'B', 'E'],
      packageName: 'TO-92',
      shaderHooks: { thermalFlirUniform: 'uTemperatureC', burnoutMixUniform: 'uBurnoutFactor' },
    },
    keywords: ['transistor', 'bjt', 'pnp', '2n3906', 'to-92', 'to92', 'ebc', 'ترانزیستور', 'دوقطبی'],
    specs: { Polarity: 'PNP', 'V_CEO': '-40 V', 'I_C': '-200 mA', Pinout: 'E-B-C' },
  },
  {
    id: 'bjt-tip31c',
    partNumber: 'TIP31C',
    nameEn: 'TIP31C Power NPN BJT (TO-220)',
    nameFa: 'ترانزیستور قدرت NPN مدل TIP31C (TO-220)',
    descriptionEn: 'Medium-power NPN epitaxial silicon transistor, 100V 3A, TO-220 package (B-C-E).',
    descriptionFa: 'ترانزیستور قدرت NPN با ولتاژ ۱۰۰ ولت و جریان ۳ آمپر، پکیج TO-220 (ترتیب B-C-E).',
    category: 'transistors',
    packageName: 'TO-220',
    placementMode: 'multi-pin-rigid',
    designatorPrefix: 'Q',
    defaultValue: 'TIP31C',
    valueEditable: false,
    defaultParams15: params15({
      nominalValue: 50,
      tolerancePercent: 20,
      seriesResistanceRs: 0.35,
      parallelLeakageR: 2e7,
      maxVoltageV: 100,
      maxCurrentA: 3.0,
      parasiticCapF: 45e-12,
      leadInductanceH: 10e-9,
      hfCouplingFactor: 0.08,
      ratedPowerW: 2.0,
      thermalResistanceCPerW: 62.5,
      thermalCapacitanceJPerC: 0.4,
      maxTempC: 150,
      tempCoeffPpm: 1800,
      shotNoiseFactor: 1.0,
      flickerNoiseFactor: 0.5,
      beta: 50,
      forwardVoltageV: 0.75,
    }),
    pins: BJT_TO220_BCE_PINS,
    schematicSymbolId: 'bjt-npn',
    physicalPreviewId: 'mosfet-to220',
    glbPath: '/models/mosfet_to220.glb',
    assetContract: {
      glbPath: '/models/mosfet_to220.glb',
      scale: 1.0,
      bodyNodes: ['MOSFET_TO220_Body', 'MOSFET_Dimple_L', 'MOSFET_Dimple_R', 'MOSFET_TO220_HeatsinkTab', 'MOSFET_TO220_BackPlate'],
      leadNodes: ['MOSFET_LeadShoulder_G', 'MOSFET_LeadPin_G', 'MOSFET_LeadShoulder_D', 'MOSFET_LeadPin_D', 'MOSFET_LeadShoulder_S', 'MOSFET_LeadPin_S'],
      spicePrefix: 'Q',
      spiceModel: 'TIP31C',
      spicePinOrder: ['C', 'B', 'E'],
      packageName: 'TO-220',
      shaderHooks: { thermalFlirUniform: 'uTemperatureC', burnoutMixUniform: 'uBurnoutFactor' },
    },
    keywords: ['transistor', 'bjt', 'npn', 'tip31', 'tip31c', 'power', 'to-220', 'ترانزیستور', 'قدرت'],
    specs: { Polarity: 'NPN', 'V_CEO': '100 V', 'I_C': '3 A', Pinout: 'B-C-E' },
  },
  {
    id: 'mosfet-irfz44n',
    partNumber: 'IRFZ44N',
    nameEn: 'IRFZ44N N-Ch Power MOSFET (TO-220)',
    nameFa: 'ماسفت قدرت IRFZ44N کانال N (TO-220)',
    descriptionEn: 'High-current N-Channel HEXFET Power MOSFET, 55V 49A, Rds(on) 17.5 mΩ, TO-220AB (G-D-S).',
    descriptionFa: 'ماسفت قدرت کانال N با جریان بالا ۵۵ ولت ۴۹ آمپر، Rds(on) برابر ۱۷.۵ میلی‌اهم، پکیج TO-220 با ترتیب G-D-S.',
    category: 'transistors',
    packageName: 'TO-220AB',
    placementMode: 'multi-pin-rigid',
    designatorPrefix: 'M',
    defaultValue: 'IRFZ44N',
    valueEditable: false,
    defaultParams15: params15({
      nominalValue: 0.0175,
      tolerancePercent: 15,
      seriesResistanceRs: 0.018,
      parallelLeakageR: 1e9,
      maxVoltageV: 55,
      maxCurrentA: 15,
      parasiticCapF: 1470e-12,
      leadInductanceH: 10e-9,
      hfCouplingFactor: 0.1,
      ratedPowerW: 2.5,
      thermalResistanceCPerW: 62,
      thermalCapacitanceJPerC: 0.45,
      maxTempC: 175,
      tempCoeffPpm: 4000,
      shotNoiseFactor: 0.6,
      flickerNoiseFactor: 0.4,
      vthV: 3.0,
      kn: 12.0,
    }),
    pins: MOSFET_TO220_GDS_PINS,
    schematicSymbolId: 'mosfet-nch',
    physicalPreviewId: 'mosfet-to220',
    glbPath: '/models/mosfet_to220.glb',
    assetContract: {
      glbPath: '/models/mosfet_to220.glb',
      scale: 1.0,
      bodyNodes: ['MOSFET_TO220_Body', 'MOSFET_Dimple_L', 'MOSFET_Dimple_R', 'MOSFET_TO220_HeatsinkTab', 'MOSFET_TO220_BackPlate'],
      leadNodes: ['MOSFET_LeadShoulder_G', 'MOSFET_LeadPin_G', 'MOSFET_LeadShoulder_D', 'MOSFET_LeadPin_D', 'MOSFET_LeadShoulder_S', 'MOSFET_LeadPin_S'],
      spicePrefix: 'M',
      spiceModel: 'IRFZ44N',
      spicePinOrder: ['D', 'G', 'S'],
      packageName: 'TO-220AB',
      shaderHooks: { thermalFlirUniform: 'uTemperatureC', burnoutMixUniform: 'uBurnoutFactor' },
    },
    keywords: ['mosfet', 'fet', 'transistor', 'irfz44', 'irfz44n', 'to-220', 'to220', 'gds', 'power', 'ماسفت', 'ترانزیستور', 'قدرت'],
    specs: { Type: 'N-Channel', 'V_DSS': '55 V', 'I_D': '49 A', Pinout: 'G-D-S' },
  },
  {
    id: 'mosfet-irf540n',
    partNumber: 'IRF540N',
    nameEn: 'IRF540N N-Ch Power MOSFET (TO-220)',
    nameFa: 'ماسفت قدرت IRF540N کانال N (TO-220)',
    descriptionEn: '100V 33A N-Channel HEXFET Power MOSFET, Rds(on) 44 mΩ, TO-220AB (G-D-S).',
    descriptionFa: 'ماسفت قدرت کانال N با تحمل ۱۰۰ ولت ۳۳ آمپر، Rds(on) برابر ۴۴ میلی‌اهم، پکیج TO-220 با ترتیب G-D-S.',
    category: 'transistors',
    packageName: 'TO-220AB',
    placementMode: 'multi-pin-rigid',
    designatorPrefix: 'M',
    defaultValue: 'IRF540N',
    valueEditable: false,
    defaultParams15: params15({
      nominalValue: 0.044,
      tolerancePercent: 15,
      seriesResistanceRs: 0.044,
      parallelLeakageR: 1e9,
      maxVoltageV: 100,
      maxCurrentA: 12,
      parasiticCapF: 1960e-12,
      leadInductanceH: 10e-9,
      hfCouplingFactor: 0.1,
      ratedPowerW: 2.5,
      thermalResistanceCPerW: 62,
      thermalCapacitanceJPerC: 0.45,
      maxTempC: 175,
      tempCoeffPpm: 4200,
      shotNoiseFactor: 0.6,
      flickerNoiseFactor: 0.4,
      vthV: 3.2,
      kn: 9.0,
    }),
    pins: MOSFET_TO220_GDS_PINS,
    schematicSymbolId: 'mosfet-nch',
    physicalPreviewId: 'mosfet-to220',
    glbPath: '/models/mosfet_to220.glb',
    assetContract: {
      glbPath: '/models/mosfet_to220.glb',
      scale: 1.0,
      bodyNodes: ['MOSFET_TO220_Body', 'MOSFET_Dimple_L', 'MOSFET_Dimple_R', 'MOSFET_TO220_HeatsinkTab', 'MOSFET_TO220_BackPlate'],
      leadNodes: ['MOSFET_LeadShoulder_G', 'MOSFET_LeadPin_G', 'MOSFET_LeadShoulder_D', 'MOSFET_LeadPin_D', 'MOSFET_LeadShoulder_S', 'MOSFET_LeadPin_S'],
      spicePrefix: 'M',
      spiceModel: 'IRF540N',
      spicePinOrder: ['D', 'G', 'S'],
      packageName: 'TO-220AB',
      shaderHooks: { thermalFlirUniform: 'uTemperatureC', burnoutMixUniform: 'uBurnoutFactor' },
    },
    keywords: ['mosfet', 'fet', 'transistor', 'irf540', 'irf540n', 'to-220', 'to220', 'gds', 'power', 'ماسفت', 'ترانزیستور', 'قدرت'],
    specs: { Type: 'N-Channel', 'V_DSS': '100 V', 'I_D': '33 A', Pinout: 'G-D-S' },
  },
  {
    id: 'mosfet-irf9540',
    partNumber: 'IRF9540',
    nameEn: 'IRF9540 P-Ch Power MOSFET (TO-220)',
    nameFa: 'ماسفت قدرت IRF9540 کانال P (TO-220)',
    descriptionEn: 'Complementary P-Channel Power MOSFET, -100V -23A, Rds(on) 117 mΩ, TO-220AB (G-D-S).',
    descriptionFa: 'ماسفت قدرت مکمل کانال P با تحمل ۱۰۰- ولت ۲۳- آمپر، پکیج TO-220 (ترتیب G-D-S).',
    category: 'transistors',
    packageName: 'TO-220AB',
    placementMode: 'multi-pin-rigid',
    designatorPrefix: 'M',
    defaultValue: 'IRF9540',
    valueEditable: false,
    defaultParams15: params15({
      nominalValue: 0.117,
      tolerancePercent: 15,
      seriesResistanceRs: 0.12,
      parallelLeakageR: 1e9,
      maxVoltageV: 100,
      maxCurrentA: 10,
      parasiticCapF: 1300e-12,
      leadInductanceH: 10e-9,
      hfCouplingFactor: 0.1,
      ratedPowerW: 2.5,
      thermalResistanceCPerW: 62,
      thermalCapacitanceJPerC: 0.45,
      maxTempC: 175,
      tempCoeffPpm: 4500,
      shotNoiseFactor: 0.6,
      flickerNoiseFactor: 0.45,
      vthV: -3.2,
      kn: 6.5,
    }),
    pins: MOSFET_TO220_GDS_PINS,
    schematicSymbolId: 'mosfet-pch',
    physicalPreviewId: 'mosfet-to220',
    glbPath: '/models/mosfet_to220.glb',
    assetContract: {
      glbPath: '/models/mosfet_to220.glb',
      scale: 1.0,
      bodyNodes: ['MOSFET_TO220_Body', 'MOSFET_Dimple_L', 'MOSFET_Dimple_R', 'MOSFET_TO220_HeatsinkTab', 'MOSFET_TO220_BackPlate'],
      leadNodes: ['MOSFET_LeadShoulder_G', 'MOSFET_LeadPin_G', 'MOSFET_LeadShoulder_D', 'MOSFET_LeadPin_D', 'MOSFET_LeadShoulder_S', 'MOSFET_LeadPin_S'],
      spicePrefix: 'M',
      spiceModel: 'IRF9540',
      spicePinOrder: ['D', 'G', 'S'],
      packageName: 'TO-220AB',
      shaderHooks: { thermalFlirUniform: 'uTemperatureC', burnoutMixUniform: 'uBurnoutFactor' },
    },
    keywords: ['mosfet', 'pmos', 'p-channel', 'transistor', 'irf9540', 'to-220', 'gds', 'ماسفت', 'ترانزیستور'],
    specs: { Type: 'P-Channel', 'V_DSS': '-100 V', 'I_D': '-23 A', Pinout: 'G-D-S' },
  },
  {
    id: 'mosfet-bs170',
    partNumber: 'BS170',
    nameEn: 'BS170 Small-Signal N-Ch MOSFET (TO-92)',
    nameFa: 'ماسفت سیگنال کوچک BS170 کانال N (TO-92)',
    descriptionEn: 'Logic-level N-Channel enhancement MOSFET, 60V 500mA, Vth ≈ 2.1V, TO-92 (D-G-S).',
    descriptionFa: 'ماسفت سیگنال کوچک کانال N سطح لاجیک، ۶۰ ولت ۵۰۰ میلی‌آمپر، پکیج TO-92 (D-G-S).',
    category: 'transistors',
    packageName: 'TO-92',
    placementMode: 'multi-pin-rigid',
    designatorPrefix: 'M',
    defaultValue: 'BS170',
    valueEditable: false,
    defaultParams15: params15({
      nominalValue: 1.8,
      tolerancePercent: 15,
      seriesResistanceRs: 1.8,
      parallelLeakageR: 2e9,
      maxVoltageV: 60,
      maxCurrentA: 0.5,
      parasiticCapF: 24e-12,
      leadInductanceH: 6e-9,
      hfCouplingFactor: 0.05,
      ratedPowerW: 0.83,
      thermalResistanceCPerW: 150,
      thermalCapacitanceJPerC: 0.05,
      maxTempC: 150,
      tempCoeffPpm: 3500,
      shotNoiseFactor: 0.5,
      flickerNoiseFactor: 0.3,
      vthV: 2.1,
      kn: 0.45,
    }),
    pins: MOSFET_TO92_DGS_PINS,
    schematicSymbolId: 'mosfet-nch',
    physicalPreviewId: 'bjt-to92',
    glbPath: '/models/bjt_to92.glb',
    assetContract: {
      glbPath: '/models/bjt_to92.glb',
      scale: 1.0,
      bodyNodes: ['BJT_TO92_Body'],
      leadNodes: ['BJT_TO92_Lead_E', 'BJT_TO92_Lead_B', 'BJT_TO92_Lead_C'],
      spicePrefix: 'M',
      spiceModel: 'BS170',
      spicePinOrder: ['D', 'G', 'S'],
      packageName: 'TO-92',
      shaderHooks: { thermalFlirUniform: 'uTemperatureC', burnoutMixUniform: 'uBurnoutFactor' },
    },
    keywords: ['mosfet', 'nmos', 'bs170', '2n7000', 'to-92', 'transistor', 'ماسفت', 'ترانزیستور'],
    specs: { Type: 'N-Channel', 'V_DSS': '60 V', 'I_D': '500 mA', Pinout: 'D-G-S' },
  },

  // ==================== 7. TRANSFORMERS (3) ====================
  {
    id: 'xfmr-220-12ct',
    partNumber: 'XFMR-220-12CT',
    nameEn: 'Step-Down Transformer 220V → 12V CT (18.3:1)',
    nameFa: 'ترانسفورماتور کاهنده ۲۲۰ به ۱۲ ولت سر وسط (18.3:1)',
    descriptionEn: 'Laminated E-I core step-down transformer (18.33:1 turns ratio) with center-tapped secondary across breadboard trench.',
    descriptionFa: 'ترانسفورماتور هسته E-I کاهنده با نسبت تبدیل ۱۸.۳:۱ و ثانویه سر وسط (نصب روی شیار مرکزی بردبورد).',
    category: 'transformers',
    packageName: 'EI-28-5PIN',
    placementMode: 'multi-pin-rigid',
    straddlesTrench: true,
    designatorPrefix: 'T',
    defaultValue: '18.3:1 CT',
    defaultNumericValue: 18.333,
    unit: ':1',
    valueEditable: false,
    defaultParams15: params15({
      nominalValue: 18.333,
      tolerancePercent: 3,
      seriesResistanceRs: 1.8,
      parallelLeakageR: 5e8,
      maxVoltageV: 260,
      maxCurrentA: 2.0,
      parasiticCapF: 65e-12,
      leadInductanceH: 40e-9,
      hfCouplingFactor: 0.985,
      ratedPowerW: 24,
      thermalResistanceCPerW: 22,
      thermalCapacitanceJPerC: 6.0,
      maxTempC: 130,
      tempCoeffPpm: 200,
      turnsRatio: 18.333,
    }),
    pins: TRANSFORMER_5PIN,
    schematicSymbolId: 'transformer-ct',
    physicalPreviewId: 'transformer-ei',
    glbPath: '/models/transformer_ei.glb',
    assetContract: {
      glbPath: '/models/transformer_ei.glb',
      scale: 1.0,
      bodyNodes: ['Transformer_Core', 'Transformer_Bobbin', 'Transformer_Windings', 'Transformer_Tape'],
      leadNodes: ['Transformer_Leads'],
      spicePrefix: 'X',
      spiceModel: 'XFMR_220_12CT',
      spicePinOrder: ['PRI1', 'PRI2', 'SEC1', 'CT', 'SEC2'],
      packageName: 'EI-28-5PIN',
      shaderHooks: { thermalFlirUniform: 'uTemperatureC', burnoutMixUniform: 'uBurnoutFactor' },
    },
    keywords: ['transformer', 'xfmr', '220', '12v', 'step-down', 'ct', 'center tap', 'ترانس', 'ترانسفورماتور', 'کاهنده'],
    specs: { Ratio: '18.3:1', Secondary: '12V CT', Power: '24 VA' },
  },
  {
    id: 'xfmr-12-12',
    partNumber: 'XFMR-12-12',
    nameEn: 'Isolation Transformer 1:1 (12V)',
    nameFa: 'ترانسفورماتور ایزوله ۱:۱ (۱۲ ولت)',
    descriptionEn: 'Galvanic 1:1 isolation E-I transformer with center-tapped secondary for safe signal/power isolation.',
    descriptionFa: 'ترانسفورماتور ایزولاسیون ۱:۱ با هسته E-I و ثانویه سر وسط برای جداسازی گالوانیک.',
    category: 'transformers',
    packageName: 'EI-28-5PIN',
    placementMode: 'multi-pin-rigid',
    straddlesTrench: true,
    designatorPrefix: 'T',
    defaultValue: '1:1 ISO',
    defaultNumericValue: 1.0,
    unit: ':1',
    valueEditable: false,
    defaultParams15: params15({
      nominalValue: 1.0,
      tolerancePercent: 3,
      seriesResistanceRs: 1.1,
      parallelLeakageR: 1e9,
      maxVoltageV: 60,
      maxCurrentA: 1.5,
      parasiticCapF: 45e-12,
      leadInductanceH: 30e-9,
      hfCouplingFactor: 0.99,
      ratedPowerW: 15,
      thermalResistanceCPerW: 25,
      thermalCapacitanceJPerC: 5.0,
      maxTempC: 130,
      tempCoeffPpm: 200,
      turnsRatio: 1.0,
    }),
    pins: TRANSFORMER_5PIN,
    schematicSymbolId: 'transformer-iso',
    physicalPreviewId: 'transformer-ei',
    glbPath: '/models/transformer_ei.glb',
    assetContract: {
      glbPath: '/models/transformer_ei.glb',
      scale: 1.0,
      bodyNodes: ['Transformer_Core', 'Transformer_Bobbin', 'Transformer_Windings', 'Transformer_Tape'],
      leadNodes: ['Transformer_Leads'],
      spicePrefix: 'X',
      spiceModel: 'XFMR_12_12',
      spicePinOrder: ['PRI1', 'PRI2', 'SEC1', 'CT', 'SEC2'],
      packageName: 'EI-28-5PIN',
      shaderHooks: { thermalFlirUniform: 'uTemperatureC', burnoutMixUniform: 'uBurnoutFactor' },
    },
    keywords: ['transformer', 'xfmr', 'isolation', '1:1', '12v', 'ترانس', 'ترانسفورماتور', 'ایزوله'],
    specs: { Ratio: '1:1', Isolation: 'Galvanic', Power: '15 VA' },
  },
  {
    id: 'xfmr-audio-10k',
    partNumber: 'XFMR-AUDIO-10K',
    nameEn: 'Audio Coupling Transformer 10k : 600Ω',
    nameFa: 'ترانسفورماتور کوپلاژ صوتی ۱۰ کیلواهم به ۶۰۰ اهم',
    descriptionEn: 'Audio impedance-matching transformer (4.08:1 voltage ratio, 10 kΩ primary to 600 Ω CT secondary).',
    descriptionFa: 'ترانسفورماتور تطبیق امپدانس صوتی (۱۰ کیلواهم به ۶۰۰ اهم سر وسط، نسبت ولتاژ ۴.۰۸:۱).',
    category: 'transformers',
    packageName: 'EI-28-5PIN',
    placementMode: 'multi-pin-rigid',
    straddlesTrench: true,
    designatorPrefix: 'T',
    defaultValue: '4.08:1',
    defaultNumericValue: 4.08,
    unit: ':1',
    valueEditable: false,
    defaultParams15: params15({
      nominalValue: 4.08,
      tolerancePercent: 5,
      seriesResistanceRs: 32,
      parallelLeakageR: 5e8,
      maxVoltageV: 50,
      maxCurrentA: 0.12,
      parasiticCapF: 90e-12,
      leadInductanceH: 25e-9,
      hfCouplingFactor: 0.992,
      ratedPowerW: 1.0,
      thermalResistanceCPerW: 65,
      thermalCapacitanceJPerC: 1.5,
      maxTempC: 115,
      tempCoeffPpm: 250,
      turnsRatio: 4.08,
    }),
    pins: TRANSFORMER_5PIN,
    schematicSymbolId: 'transformer-ct',
    physicalPreviewId: 'transformer-ei',
    glbPath: '/models/transformer_ei.glb',
    assetContract: {
      glbPath: '/models/transformer_ei.glb',
      scale: 1.0,
      bodyNodes: ['Transformer_Core', 'Transformer_Bobbin', 'Transformer_Windings', 'Transformer_Tape'],
      leadNodes: ['Transformer_Leads'],
      spicePrefix: 'X',
      spiceModel: 'XFMR_AUDIO_10K',
      spicePinOrder: ['PRI1', 'PRI2', 'SEC1', 'CT', 'SEC2'],
      packageName: 'EI-28-5PIN',
      shaderHooks: { thermalFlirUniform: 'uTemperatureC', burnoutMixUniform: 'uBurnoutFactor' },
    },
    keywords: ['transformer', 'audio', '10k', '600', 'coupling', 'impedance', 'ترانس', 'صوتی', 'کوپلاژ'],
    specs: { Ratio: '4.08:1', Impedance: '10k : 600Ω', Band: '20Hz–20kHz' },
  },

  // ==================== 8. DIP-8 INTEGRATED CIRCUITS (3) ====================
  {
    id: 'ic-lm741',
    partNumber: 'LM741',
    nameEn: 'LM741 General-Purpose Op-Amp (DIP-8)',
    nameFa: 'آپ‌امپ عمومی LM741 (پکیج DIP-8)',
    descriptionEn: 'Classic internally compensated operational amplifier in 8-pin DIP straddling breadboard center trench.',
    descriptionFa: 'تقویت‌کننده عملیاتی کلاسیک LM741 در پکیج ۸ پایه DIP (نصب روی شیار مرکزی بردبورد).',
    category: 'ics',
    packageName: 'DIP-8',
    placementMode: 'multi-pin-rigid',
    straddlesTrench: true,
    designatorPrefix: 'U',
    defaultValue: 'LM741',
    defaultNumericValue: 200_000,
    unit: 'V/V',
    valueEditable: false,
    defaultParams15: params15({
      nominalValue: 200_000,
      tolerancePercent: 10,
      seriesResistanceRs: 75,
      parallelLeakageR: 2e6,
      maxVoltageV: 36,
      maxCurrentA: 0.04,
      parasiticCapF: 2e-12,
      leadInductanceH: 8e-9,
      hfCouplingFactor: 0.05,
      ratedPowerW: 0.5,
      thermalResistanceCPerW: 110,
      thermalCapacitanceJPerC: 0.15,
      maxTempC: 125,
      tempCoeffPpm: 150,
      thermalNoiseFactor: 1.5,
      shotNoiseFactor: 0.8,
      flickerNoiseFactor: 0.7,
      opampGain: 200_000,
      vSatMarginV: 1.5,
    }),
    pins: DIP8_OPAMP_PINS,
    schematicSymbolId: 'opamp',
    physicalPreviewId: 'ic-dip8',
    glbPath: '/models/ic_dip8.glb',
    assetContract: {
      glbPath: '/models/ic_dip8.glb',
      scale: 1.0,
      bodyNodes: ['IC_DIP8_Body'],
      leadNodes: ['IC_DIP8_Leads'],
      spicePrefix: 'X',
      spiceModel: 'LM741',
      spicePinOrder: ['3', '2', '7', '4', '6'],
      packageName: 'DIP-8',
      shaderHooks: { thermalFlirUniform: 'uTemperatureC', burnoutMixUniform: 'uBurnoutFactor' },
    },
    keywords: ['ic', 'opamp', 'op-amp', 'lm741', '741', 'dip8', 'dip-8', 'amplifier', 'آی سی', 'آپ امپ', 'تقویت‌کننده'],
    specs: { Package: 'DIP-8', 'A_OL': '200k', 'V_supply': '±18 V' },
  },
  {
    id: 'ic-tl081',
    partNumber: 'TL081',
    nameEn: 'TL081 JFET-Input Op-Amp (DIP-8)',
    nameFa: 'آپ‌امپ ورودی JFET مدل TL081 (DIP-8)',
    descriptionEn: 'Low-noise high-slew-rate JFET-input operational amplifier, 10^12 Ω input impedance, DIP-8.',
    descriptionFa: 'آپ‌امپ پرسرعت و کم‌نویز با ورودی JFET و امپدانس ورودی بسیار بالا، پکیج DIP-8.',
    category: 'ics',
    packageName: 'DIP-8',
    placementMode: 'multi-pin-rigid',
    straddlesTrench: true,
    designatorPrefix: 'U',
    defaultValue: 'TL081',
    defaultNumericValue: 200_000,
    unit: 'V/V',
    valueEditable: false,
    defaultParams15: params15({
      nominalValue: 200_000,
      tolerancePercent: 10,
      seriesResistanceRs: 50,
      parallelLeakageR: 1e12,
      maxVoltageV: 36,
      maxCurrentA: 0.04,
      parasiticCapF: 1.5e-12,
      leadInductanceH: 8e-9,
      hfCouplingFactor: 0.04,
      ratedPowerW: 0.68,
      thermalResistanceCPerW: 100,
      thermalCapacitanceJPerC: 0.15,
      maxTempC: 125,
      tempCoeffPpm: 80,
      thermalNoiseFactor: 1.0,
      shotNoiseFactor: 0.2,
      flickerNoiseFactor: 0.4,
      opampGain: 200_000,
      vSatMarginV: 1.2,
    }),
    pins: DIP8_OPAMP_PINS,
    schematicSymbolId: 'opamp',
    physicalPreviewId: 'ic-dip8',
    glbPath: '/models/ic_dip8.glb',
    assetContract: {
      glbPath: '/models/ic_dip8.glb',
      scale: 1.0,
      bodyNodes: ['IC_DIP8_Body'],
      leadNodes: ['IC_DIP8_Leads'],
      spicePrefix: 'X',
      spiceModel: 'TL081',
      spicePinOrder: ['3', '2', '7', '4', '6'],
      packageName: 'DIP-8',
      shaderHooks: { thermalFlirUniform: 'uTemperatureC', burnoutMixUniform: 'uBurnoutFactor' },
    },
    keywords: ['ic', 'opamp', 'op-amp', 'tl081', 'jfet', 'dip8', 'audio', 'آی سی', 'آپ امپ'],
    specs: { Package: 'DIP-8', Input: 'JFET 1TΩ', Slew: '13 V/µs' },
  },
  {
    id: 'ic-ne555',
    partNumber: 'NE555',
    nameEn: 'NE555 Precision Timer IC (DIP-8)',
    nameFa: 'آی‌سی تایمر دقیق NE555 (پکیج DIP-8)',
    descriptionEn: 'Industry-standard precision astable/monostable timer IC (4.5–16V, 200 mA output drive), DIP-8.',
    descriptionFa: 'آی‌سی تایمر معروف ۵۵۵ برای مدارهای نوسان‌ساز (Astable) و تک‌پالس (Monostable)، پکیج DIP-8.',
    category: 'ics',
    packageName: 'DIP-8',
    placementMode: 'multi-pin-rigid',
    straddlesTrench: true,
    designatorPrefix: 'U',
    defaultValue: 'NE555',
    defaultNumericValue: 555,
    valueEditable: false,
    defaultParams15: params15({
      nominalValue: 555,
      tolerancePercent: 2,
      seriesResistanceRs: 18,
      parallelLeakageR: 5e7,
      maxVoltageV: 16,
      maxCurrentA: 0.2,
      parasiticCapF: 4e-12,
      leadInductanceH: 8e-9,
      hfCouplingFactor: 0.06,
      ratedPowerW: 0.6,
      thermalResistanceCPerW: 110,
      thermalCapacitanceJPerC: 0.16,
      maxTempC: 125,
      tempCoeffPpm: 50,
      thermalNoiseFactor: 1.0,
      shotNoiseFactor: 0.5,
      flickerNoiseFactor: 0.3,
    }),
    pins: DIP8_NE555_PINS,
    schematicSymbolId: 'timer-555',
    physicalPreviewId: 'ic-dip8',
    glbPath: '/models/ic_dip8.glb',
    assetContract: {
      glbPath: '/models/ic_dip8.glb',
      scale: 1.0,
      bodyNodes: ['IC_DIP8_Body'],
      leadNodes: ['IC_DIP8_Leads'],
      spicePrefix: 'X',
      spiceModel: 'NE555',
      spicePinOrder: ['1', '2', '3', '4', '5', '6', '7', '8'],
      packageName: 'DIP-8',
      shaderHooks: { thermalFlirUniform: 'uTemperatureC', burnoutMixUniform: 'uBurnoutFactor' },
    },
    keywords: ['ic', 'timer', 'ne555', '555', 'oscillator', 'pwm', 'dip8', 'آی سی', 'تایمر', 'نوسان‌ساز'],
    specs: { Package: 'DIP-8', 'V_CC': '4.5–16 V', 'I_out': '200 mA' },
  },

  // ==================== 9. ELECTROMECHANICAL & PROTECTION (6) ====================
  {
    id: 'pot-10k',
    partNumber: 'POT-10K',
    nameEn: 'Rotary Potentiometer 10 kΩ (Linear B10K)',
    nameFa: 'پتانسیومتر چرخشی ۱۰ کیلواهم (خطی B10K)',
    descriptionEn: 'Breadboard-mountable 3-pin linear rotary potentiometer (0–100% live interactive wiper), 10 kΩ.',
    descriptionFa: 'پتانسیومتر چرخشی ۳ پایه ۱۰ کیلواهم قابل چرخش زنده روی بردبورد و از کارت Inspector.',
    category: 'electromechanical',
    packageName: 'POT-9MM',
    placementMode: 'multi-pin-rigid',
    designatorPrefix: 'RV',
    defaultValue: '10 kΩ',
    defaultNumericValue: 10_000,
    unit: 'Ω',
    valueEditable: true,
    defaultParams15: params15({
      nominalValue: 10_000,
      tolerancePercent: 10,
      seriesResistanceRs: 1.0,
      parallelLeakageR: 1e9,
      maxVoltageV: 150,
      maxCurrentA: 0.08,
      parasiticCapF: 2e-12,
      leadInductanceH: 10e-9,
      hfCouplingFactor: 0.06,
      ratedPowerW: 0.2,
      thermalResistanceCPerW: 200,
      thermalCapacitanceJPerC: 0.25,
      maxTempC: 110,
      tempCoeffPpm: 400,
      wiperPosition: 0.5,
    }),
    pins: POT_3PIN,
    schematicSymbolId: 'potentiometer',
    physicalPreviewId: 'potentiometer-rotary',
    glbPath: '/models/potentiometer_rotary.glb',
    assetContract: {
      glbPath: '/models/potentiometer_rotary.glb',
      scale: 1.0,
      bodyNodes: ['Pot_Body', 'Pot_Shaft'],
      leadNodes: ['Pot_Leads'],
      spicePrefix: 'X',
      spiceModel: 'POT_10K',
      spicePinOrder: ['1', 'W', '3'],
      packageName: 'POT-9MM',
      shaderHooks: { potShaftNode: 'Pot_Shaft', thermalFlirUniform: 'uTemperatureC', burnoutMixUniform: 'uBurnoutFactor' },
    },
    keywords: ['potentiometer', 'pot', 'trimmer', 'variable', '10k', 'b10k', 'wiper', 'پتانسیومتر', 'ولوم', 'مقاومت متغیر'],
    specs: { Resistance: '10 kΩ', Taper: 'Linear (B)', Power: '0.2 W' },
  },
  {
    id: 'pot-100k',
    partNumber: 'POT-100K',
    nameEn: 'Rotary Potentiometer 100 kΩ (Linear B100K)',
    nameFa: 'پتانسیومتر چرخشی ۱۰۰ کیلواهم (خطی B100K)',
    descriptionEn: 'Breadboard-mountable 3-pin linear rotary potentiometer (0–100% live interactive wiper), 100 kΩ.',
    descriptionFa: 'پتانسیومتر چرخشی ۳ پایه ۱۰۰ کیلواهم قابل تنظیم زنده روی بردبورد.',
    category: 'electromechanical',
    packageName: 'POT-9MM',
    placementMode: 'multi-pin-rigid',
    designatorPrefix: 'RV',
    defaultValue: '100 kΩ',
    defaultNumericValue: 100_000,
    unit: 'Ω',
    valueEditable: true,
    defaultParams15: params15({
      nominalValue: 100_000,
      tolerancePercent: 10,
      seriesResistanceRs: 2.0,
      parallelLeakageR: 1e9,
      maxVoltageV: 150,
      maxCurrentA: 0.03,
      parasiticCapF: 2e-12,
      leadInductanceH: 10e-9,
      hfCouplingFactor: 0.06,
      ratedPowerW: 0.2,
      thermalResistanceCPerW: 200,
      thermalCapacitanceJPerC: 0.25,
      maxTempC: 110,
      tempCoeffPpm: 400,
      wiperPosition: 0.5,
    }),
    pins: POT_3PIN,
    schematicSymbolId: 'potentiometer',
    physicalPreviewId: 'potentiometer-rotary',
    glbPath: '/models/potentiometer_rotary.glb',
    assetContract: {
      glbPath: '/models/potentiometer_rotary.glb',
      scale: 1.0,
      bodyNodes: ['Pot_Body', 'Pot_Shaft'],
      leadNodes: ['Pot_Leads'],
      spicePrefix: 'X',
      spiceModel: 'POT_100K',
      spicePinOrder: ['1', 'W', '3'],
      packageName: 'POT-9MM',
      shaderHooks: { potShaftNode: 'Pot_Shaft', thermalFlirUniform: 'uTemperatureC', burnoutMixUniform: 'uBurnoutFactor' },
    },
    keywords: ['potentiometer', 'pot', 'trimmer', 'variable', '100k', 'b100k', 'پتانسیومتر', 'ولوم', 'مقاومت متغیر'],
    specs: { Resistance: '100 kΩ', Taper: 'Linear (B)', Power: '0.2 W' },
  },
  {
    id: 'fuse-500ma',
    partNumber: 'FUSE-500MA',
    nameEn: 'Glass Cartridge Fuse 500 mA (Fast-Blow)',
    nameFa: 'فیوز شیشه‌ای ۵۰۰ میلی‌آمپر (تندکار)',
    descriptionEn: 'Axial glass cartridge protection fuse, blows open-circuit above 500 mA with visible broken filament.',
    descriptionFa: 'فیوز حفاظتی شیشه‌ای تندکار ۵۰۰ میلی‌آمپر؛ در جریان بیش از حد مجاز می‌سوزد و مدار را کاملاً قطع می‌کند.',
    category: 'electromechanical',
    packageName: 'FUSE-GLASS',
    placementMode: 'two-pin-stretch',
    designatorPrefix: 'F',
    defaultValue: '500 mA',
    defaultNumericValue: 0.5,
    unit: 'A',
    valueEditable: false,
    minPinSpanCols: 3,
    defaultPinSpanCols: 5,
    maxPinSpanCols: 12,
    defaultParams15: params15({
      nominalValue: 0.5,
      tolerancePercent: 10,
      seriesResistanceRs: 0.18,
      parallelLeakageR: 1e11,
      maxVoltageV: 250,
      maxCurrentA: 0.5,
      parasiticCapF: 0.5e-12,
      leadInductanceH: 10e-9,
      hfCouplingFactor: 0.02,
      ratedPowerW: 0.35,
      thermalResistanceCPerW: 160,
      thermalCapacitanceJPerC: 0.015,
      maxTempC: 180,
      tempCoeffPpm: 2000,
      fuseCurrentA: 0.5,
    }),
    pins: TWO_PIN_PASSIVE,
    schematicSymbolId: 'fuse',
    physicalPreviewId: 'fuse-glass',
    glbPath: '/models/fuse_glass.glb',
    assetContract: {
      glbPath: '/models/fuse_glass.glb',
      scale: 1.0,
      bodyNodes: ['Fuse_Glass', 'Fuse_Caps', 'Fuse_Filament'],
      leadNodes: ['Fuse_Lead_1', 'Fuse_Lead_2'],
      spicePrefix: 'R',
      spiceModel: 'FUSE_500MA',
      spicePinOrder: ['1', '2'],
      packageName: 'FUSE-GLASS',
      shaderHooks: { fuseFilamentNode: 'Fuse_Filament', thermalFlirUniform: 'uTemperatureC', burnoutMixUniform: 'uBurnoutFactor' },
    },
    keywords: ['fuse', 'protection', '500ma', '0.5a', 'glass', 'فیوز', 'حفاظت', 'شیشه‌ای'],
    specs: { Rating: '500 mA', Type: 'Fast-Blow', Voltage: '250 V' },
  },
  {
    id: 'fuse-1a',
    partNumber: 'FUSE-1A',
    nameEn: 'Glass Cartridge Fuse 1 A (Fast-Blow)',
    nameFa: 'فیوز شیشه‌ای ۱ آمپر (تندکار)',
    descriptionEn: 'Axial glass cartridge protection fuse, blows open-circuit above 1.0 A with visible broken filament.',
    descriptionFa: 'فیوز حفاظتی شیشه‌ای تندکار ۱ آمپر با نمایش فیزیکی قطع رشته داخلی هنگام سوختن.',
    category: 'electromechanical',
    packageName: 'FUSE-GLASS',
    placementMode: 'two-pin-stretch',
    designatorPrefix: 'F',
    defaultValue: '1 A',
    defaultNumericValue: 1.0,
    unit: 'A',
    valueEditable: false,
    minPinSpanCols: 3,
    defaultPinSpanCols: 5,
    maxPinSpanCols: 12,
    defaultParams15: params15({
      nominalValue: 1.0,
      tolerancePercent: 10,
      seriesResistanceRs: 0.1,
      parallelLeakageR: 1e11,
      maxVoltageV: 250,
      maxCurrentA: 1.0,
      parasiticCapF: 0.5e-12,
      leadInductanceH: 10e-9,
      hfCouplingFactor: 0.02,
      ratedPowerW: 0.6,
      thermalResistanceCPerW: 130,
      thermalCapacitanceJPerC: 0.02,
      maxTempC: 180,
      tempCoeffPpm: 2000,
      fuseCurrentA: 1.0,
    }),
    pins: TWO_PIN_PASSIVE,
    schematicSymbolId: 'fuse',
    physicalPreviewId: 'fuse-glass',
    glbPath: '/models/fuse_glass.glb',
    assetContract: {
      glbPath: '/models/fuse_glass.glb',
      scale: 1.0,
      bodyNodes: ['Fuse_Glass', 'Fuse_Caps', 'Fuse_Filament'],
      leadNodes: ['Fuse_Lead_1', 'Fuse_Lead_2'],
      spicePrefix: 'R',
      spiceModel: 'FUSE_1A',
      spicePinOrder: ['1', '2'],
      packageName: 'FUSE-GLASS',
      shaderHooks: { fuseFilamentNode: 'Fuse_Filament', thermalFlirUniform: 'uTemperatureC', burnoutMixUniform: 'uBurnoutFactor' },
    },
    keywords: ['fuse', 'protection', '1a', 'glass', 'فیوز', 'حفاظت', 'شیشه‌ای'],
    specs: { Rating: '1.0 A', Type: 'Fast-Blow', Voltage: '250 V' },
  },
  {
    id: 'fuse-2a',
    partNumber: 'FUSE-2A',
    nameEn: 'Glass Cartridge Fuse 2 A (Fast-Blow)',
    nameFa: 'فیوز شیشه‌ای ۲ آمپر (تندکار)',
    descriptionEn: 'Axial glass cartridge protection fuse, blows open-circuit above 2.0 A.',
    descriptionFa: 'فیوز حفاظتی شیشه‌ای تندکار ۲ آمپر برای مدارهای قدرت و منبع تغذیه.',
    category: 'electromechanical',
    packageName: 'FUSE-GLASS',
    placementMode: 'two-pin-stretch',
    designatorPrefix: 'F',
    defaultValue: '2 A',
    defaultNumericValue: 2.0,
    unit: 'A',
    valueEditable: false,
    minPinSpanCols: 3,
    defaultPinSpanCols: 5,
    maxPinSpanCols: 12,
    defaultParams15: params15({
      nominalValue: 2.0,
      tolerancePercent: 10,
      seriesResistanceRs: 0.06,
      parallelLeakageR: 1e11,
      maxVoltageV: 250,
      maxCurrentA: 2.0,
      parasiticCapF: 0.5e-12,
      leadInductanceH: 10e-9,
      hfCouplingFactor: 0.02,
      ratedPowerW: 1.0,
      thermalResistanceCPerW: 100,
      thermalCapacitanceJPerC: 0.025,
      maxTempC: 180,
      tempCoeffPpm: 2000,
      fuseCurrentA: 2.0,
    }),
    pins: TWO_PIN_PASSIVE,
    schematicSymbolId: 'fuse',
    physicalPreviewId: 'fuse-glass',
    glbPath: '/models/fuse_glass.glb',
    assetContract: {
      glbPath: '/models/fuse_glass.glb',
      scale: 1.0,
      bodyNodes: ['Fuse_Glass', 'Fuse_Caps', 'Fuse_Filament'],
      leadNodes: ['Fuse_Lead_1', 'Fuse_Lead_2'],
      spicePrefix: 'R',
      spiceModel: 'FUSE_2A',
      spicePinOrder: ['1', '2'],
      packageName: 'FUSE-GLASS',
      shaderHooks: { fuseFilamentNode: 'Fuse_Filament', thermalFlirUniform: 'uTemperatureC', burnoutMixUniform: 'uBurnoutFactor' },
    },
    keywords: ['fuse', 'protection', '2a', 'glass', 'فیوز', 'حفاظت', 'شیشه‌ای'],
    specs: { Rating: '2.0 A', Type: 'Fast-Blow', Voltage: '250 V' },
  },
  {
    id: 'sw-tactile',
    partNumber: 'SW-TACTILE',
    nameEn: 'Tactile Push Button Switch (6×6mm 4-Pin)',
    nameFa: 'کلید فشاری لمسی (Tactile Switch 4-Pin)',
    descriptionEn: '4-pin SPST tactile push button straddling breadboard trench; click in 3D or Inspector to toggle Open/Closed.',
    descriptionFa: 'کلید فشاری ۴ پایه نصب‌شونده روی شیار بردبورد؛ با کلیک در نمای سه‌بعدی یا Inspector وصل/قطع می‌شود.',
    category: 'electromechanical',
    packageName: 'TACT-6X6',
    placementMode: 'multi-pin-rigid',
    straddlesTrench: true,
    designatorPrefix: 'SW',
    defaultValue: 'OPEN',
    defaultNumericValue: 0,
    valueEditable: false,
    defaultParams15: params15({
      nominalValue: 0,
      tolerancePercent: 0,
      seriesResistanceRs: 0.05,
      parallelLeakageR: 1e10,
      maxVoltageV: 30,
      maxCurrentA: 0.5,
      parasiticCapF: 1.5e-12,
      leadInductanceH: 5e-9,
      hfCouplingFactor: 0.02,
      ratedPowerW: 0.5,
      thermalResistanceCPerW: 150,
      thermalCapacitanceJPerC: 0.1,
      maxTempC: 110,
      tempCoeffPpm: 0,
      switchClosed: false,
    }),
    pins: SWITCH_4PIN,
    schematicSymbolId: 'switch-tactile',
    physicalPreviewId: 'switch-tactile',
    glbPath: '/models/switch_tactile.glb',
    assetContract: {
      glbPath: '/models/switch_tactile.glb',
      scale: 1.0,
      bodyNodes: ['Switch_Body', 'Switch_Cap'],
      leadNodes: ['Switch_Leads'],
      spicePrefix: 'S',
      spiceModel: 'SW_TACTILE',
      spicePinOrder: ['1A', '1B', '2A', '2B'],
      packageName: 'TACT-6X6',
      shaderHooks: { switchCapNode: 'Switch_Cap', thermalFlirUniform: 'uTemperatureC', burnoutMixUniform: 'uBurnoutFactor' },
    },
    keywords: ['switch', 'button', 'tactile', 'push', 'spst', 'کلید', 'دکمه', 'فشاری'],
    specs: { Poles: 'SPST (4-Pin)', Rating: '30 V / 0.5 A', Action: 'Toggle/Push' },
  },

  // ==================== 10. BENCH SOURCES & INSTRUMENTS (4) ====================
  {
    id: 'inst-rigol-ds1054z',
    partNumber: 'RIGOL DS1054Z',
    nameEn: 'RIGOL DS1054Z 4CH Digital Oscilloscope',
    nameFa: 'اسیلوسکوپ دیجیتال ۴ کاناله RIGOL DS1054Z',
    descriptionEn: '4-Channel 50 MHz 1 GSa/s Digital Storage Oscilloscope with live MNA waveform rendering, DAW controls & 1 kHz CAL lug.',
    descriptionFa: 'اسیلوسکوپ دیجیتال ۴ کاناله ۵۰ مگاهرتز با نمایش زنده شکل‌موج‌های شبیه‌سازی MNA، کنترل DAW و خروجی کالیبراسیون ۱ کیلوهرتز.',
    category: 'instruments',
    packageName: 'BENCH-DSO-4CH',
    placementMode: 'instrument',
    designatorPrefix: 'OSC',
    defaultValue: '50 MHz 4CH',
    valueEditable: false,
    defaultParams15: params15({ nominalValue: 50e6, maxVoltageV: 300, maxCurrentA: 0.01, parallelLeakageR: 1e6 }),
    pins: RIGOL_CHANNELS_PINS,
    schematicSymbolId: 'oscilloscope-4ch',
    physicalPreviewId: 'rigol-ds1054z',
    glbPath: '/models/rigol_ds1054z.glb',
    assetContract: {
      glbPath: '/models/rigol_ds1054z.glb',
      scale: 1.0,
      bodyNodes: ['Scope_Front_Shell', 'Scope_Rear_Shell', 'Screen_Bezel', 'Screen_Display'],
      leadNodes: [],
      spicePrefix: 'X',
      spicePinOrder: ['CH1', 'CH2', 'CH3', 'CH4'],
      packageName: 'BENCH-DSO-4CH',
    },
    keywords: ['rigol', 'ds1054z', 'oscilloscope', 'scope', 'dso', 'instrument', 'probe', 'bnc', 'اسیلوسکوپ', 'ریگول', 'دستگاه'],
    specs: { Channels: '4 Analog', Bandwidth: '50 MHz', 'Sample Rate': '1 GSa/s', CAL: '1 kHz / 3 Vpp' },
  },
  {
    id: 'inst-matrix-psu',
    partNumber: 'MATRIX MPS-3005H-3',
    nameEn: 'MATRIX MPS-3005H-3 Triple DC Power Supply',
    nameFa: 'منبع تغذیه DC سه کاناله MATRIX MPS-3005H-3',
    descriptionEn: 'Triple-channel programmable DC bench power supply (2× 0–30V / 0–5A + 5V/3A) with real CV/CC/SHORT current limiting.',
    descriptionFa: 'منبع تغذیه رومیزی سه کاناله (۲× ۳۰ ولت ۵ آمپر + ۵ ولت) با حفاظت واقعی جریان CC و نمایش اتصال کوتاه.',
    category: 'instruments',
    packageName: 'BENCH-PSU-3CH',
    placementMode: 'instrument',
    designatorPrefix: 'PSU',
    defaultValue: '30V / 5A',
    valueEditable: false,
    defaultParams15: params15({ nominalValue: 5.0, seriesResistanceRs: 0.02, maxVoltageV: 30, maxCurrentA: 5.0, ratedPowerW: 150 }),
    pins: PSU_PINS,
    schematicSymbolId: 'psu-dc-3ch',
    physicalPreviewId: 'matrix-psu',
    glbPath: '/models/matrix_mps3005h3.glb',
    assetContract: {
      glbPath: '/models/matrix_mps3005h3.glb',
      scale: 1.0,
      bodyNodes: ['PSU_Front_Bezel', 'PSU_Rear_Case', 'LED_Display'],
      leadNodes: [],
      spicePrefix: 'V',
      spicePinOrder: ['CH1+', 'CH1-'],
      packageName: 'BENCH-PSU-3CH',
    },
    keywords: ['psu', 'power', 'supply', 'dc', 'matrix', 'mps-3005h-3', 'mps3005', 'voltage', 'منبع تغذیه', 'پاور', 'ولتاژ'],
    specs: { Output: '2× 0–30 V', Current: '0–5 A', Mode: 'CV / CC / SHORT' },
  },
  {
    id: 'inst-aps-500x',
    partNumber: 'APS-500X',
    nameEn: 'APS-500X Programmable AC Power Source',
    nameFa: 'منبع تغذیه AC قابل برنامه‌ریزی APS-500X',
    descriptionEn: 'Programmable AC bench power source (0–300 Vrms, 15–1000 Hz, Sine/Square/Triangle) with real OCP/SHORT protection.',
    descriptionFa: 'منبع توان متناوب رومیزی (۰ تا ۳۰۰ ولت RMS، سینوسی/مربعی/مثلثی) با حفاظت اتصال کوتاه OCP.',
    category: 'instruments',
    packageName: 'BENCH-AC-500VA',
    placementMode: 'instrument',
    designatorPrefix: 'AC',
    defaultValue: '12 Vrms 50Hz',
    valueEditable: false,
    defaultParams15: params15({ nominalValue: 12, seriesResistanceRs: 0.05, maxVoltageV: 300, maxCurrentA: 5.0, ratedPowerW: 500 }),
    pins: AC_SOURCE_PINS,
    schematicSymbolId: 'ac-source',
    physicalPreviewId: 'aps-500x',
    glbPath: '/models/aps_500x.glb',
    assetContract: {
      glbPath: '/models/aps_500x.glb',
      scale: 1.0,
      bodyNodes: ['APS_Front_Bezel', 'APS_Rear_Case', 'Screen_Display'],
      leadNodes: [],
      spicePrefix: 'V',
      spicePinOrder: ['L', 'N'],
      packageName: 'BENCH-AC-500VA',
    },
    keywords: ['ac', 'source', 'aps-500x', 'aps500x', 'sine', 'generator', 'mains', '220v', 'منبع متناوب', 'سیگنال', 'برق شهر'],
    specs: { Voltage: '0–300 Vrms', Freq: '15–1000 Hz', Wave: 'Sine/Sq/Tri' },
  },
  {
    id: 'inst-rolls-mu118',
    partNumber: 'ROLLS MU118',
    nameEn: 'ROLLS MU118 True-RMS Digital Multimeter',
    nameFa: 'مولتی‌متر دیجیتال ROLLS MU118',
    descriptionEn: 'True-RMS bench/handheld digital multimeter measuring live DCV, ACV, Resistance (Ω) and Continuity across any two breadboard holes.',
    descriptionFa: 'مولتی‌متر دیجیتال True-RMS برای اندازه‌گیری زنده ولتاژ DC/AC، مقاومت و تست بوق اتصال روی بردبورد.',
    category: 'instruments',
    packageName: 'BENCH-DMM',
    placementMode: 'instrument',
    designatorPrefix: 'DMM',
    defaultValue: 'True-RMS',
    valueEditable: false,
    defaultParams15: params15({ nominalValue: 10e6, parallelLeakageR: 1e7, maxVoltageV: 600, maxCurrentA: 10 }),
    pins: DMM_PINS,
    schematicSymbolId: 'multimeter',
    physicalPreviewId: 'rolls-mu118',
    glbPath: '/models/rolls_mu118.glb',
    assetContract: {
      glbPath: '/models/rolls_mu118.glb',
      scale: 1.0,
      bodyNodes: ['Meter_Black_Faceplate', 'Meter_Red_Holster', 'LCD_Display'],
      leadNodes: [],
      spicePrefix: 'X',
      spicePinOrder: ['V', 'COM'],
      packageName: 'BENCH-DMM',
    },
    keywords: ['multimeter', 'dmm', 'rolls', 'mu118', 'voltmeter', 'ohmmeter', 'continuity', 'مولتی‌متر', 'ولتمتر', 'اهممتر'],
    specs: { Modes: 'DCV / ACV / Ω / CONT', Input: '10 MΩ', Safety: 'CAT III 600V' },
  },
  {
    id: 'inst-rigol-dg1022z',
    partNumber: 'RIGOL DG1022Z',
    nameEn: 'RIGOL DG1022Z Dual-Channel 25 MHz DDS Function Generator',
    nameFa: 'فانکشن ژنراتور دوکاناله DDS مدل RIGOL DG1022Z (۲۵MHz)',
    descriptionEn: 'Dual-channel 25 MHz 200 MSa/s DDS arbitrary function & RF signal generator (Sine, Square, Triangle, Ramp, AM/FM) with 50Ω BNC outputs driving live MNA circuits and antennas.',
    descriptionFa: 'فانکشن و سیگنال ژنراتور دوکاناله DDS با باند ۲۵ مگاهرتز (سینوسی، مربعی، مثلثی، شیب و مدولاسیون AM/FM) و خروجی ۵۰ اهم BNC برای تغذیه مدارهای آنالوگ و آنتن‌های RF.',
    category: 'instruments',
    primarySubTracks: ['telecom', 'analog'],
    packageName: 'BENCH-DDS-2CH',
    placementMode: 'instrument',
    designatorPrefix: 'FG',
    defaultValue: '25 MHz 2CH DDS',
    valueEditable: false,
    defaultParams15: params15({ nominalValue: 1e6, seriesResistanceRs: 50, maxVoltageV: 20, maxCurrentA: 0.4, ratedPowerW: 4 }),
    pins: FUNC_GEN_PINS,
    schematicSymbolId: 'ac-source',
    physicalPreviewId: 'rigol-dg1022z',
    glbPath: '/models/rigol_dg1022z.glb',
    assetContract: {
      glbPath: '/models/rigol_dg1022z.glb',
      scale: 1.0,
      bodyNodes: ['DG_Front_Bezel', 'DG_Rear_Case', 'Screen_Display'],
      leadNodes: [],
      spicePrefix: 'V',
      spicePinOrder: ['CH1', 'GND'],
      packageName: 'BENCH-DDS-2CH',
    },
    keywords: ['rigol', 'dg1022z', 'function', 'generator', 'dds', 'rf', 'signal', 'sine', 'am', 'fm', 'telecom', 'فانکشن ژنراتور', 'سیگنال ژنراتور', 'مخابرات', 'ریگول'],
    specs: { Channels: '2× 50 Ω BNC', Bandwidth: '25 MHz DDS', Waves: 'Sine/Sq/Tri/Ramp', Mod: 'AM / FM' },
  },
  {
    id: 'inst-rigol-dsa815',
    partNumber: 'RIGOL DSA815-TG',
    nameEn: 'RIGOL DSA815-TG 1.5 GHz RF Spectrum Analyzer + Waterfall',
    nameFa: 'اسپکتروم آنالایزر رومیزی RIGOL DSA815-TG (طیف زنده + Waterfall)',
    descriptionEn: 'Benchtop 9 kHz – 1.5 GHz RF Spectrum Analyzer with live FFT spectrum trace, real-time RGB Waterfall spectrogram, 50Ω RF IN / Tracking Generator ports, and wireless Air-Sense antenna.',
    descriptionFa: 'تحلیلگر طیف فرکانس رادیویی رومیزی (۹kHz تا ۱.۵GHz) با نمایش زنده طیف FFT، نمودار آبشاری رنگی Waterfall، ورودی ۵۰ اهم RF IN، ترکینگ ژنراتور و آنتن Air-Sense بی‌سیم.',
    category: 'instruments',
    primarySubTracks: ['telecom', 'analog'],
    packageName: 'BENCH-SA-1G5',
    placementMode: 'instrument',
    designatorPrefix: 'SA',
    defaultValue: '1.5 GHz + TG',
    valueEditable: false,
    defaultParams15: params15({ nominalValue: 1.5e9, parallelLeakageR: 50, maxVoltageV: 50, maxCurrentA: 0.2 }),
    pins: SPECTRUM_PINS,
    schematicSymbolId: 'oscilloscope-4ch',
    physicalPreviewId: 'rigol-dsa815',
    glbPath: '/models/rigol_dsa815_lite.glb',
    assetContract: {
      glbPath: '/models/rigol_dsa815_lite.glb',
      scale: 1.0,
      bodyNodes: ['DSA_Front_Shell', 'DSA_Rear_Case', 'Screen_Display', 'Air_Sense_Stub'],
      leadNodes: [],
      spicePrefix: 'X',
      spicePinOrder: ['RF_IN', 'TG_OUT'],
      packageName: 'BENCH-SA-1G5',
    },
    keywords: ['rigol', 'dsa815', 'spectrum', 'analyzer', 'fft', 'waterfall', 'rf', 'telecom', 'tg', 'اسپکتروم آنالایزر', 'تحلیلگر طیف', 'مخابرات', 'ریگول'],
    specs: { Band: '9 kHz – 1.5 GHz', Display: 'FFT + Waterfall', Ports: 'RF IN / TG 50Ω', AirSense: 'Built-in Whip' },
  },
  {
    id: 'inst-rf-field-meter',
    partNumber: 'VC-RFM-3AXIS',
    nameEn: '3-Axis Handheld RF Electromagnetic Field Meter (E / H / S)',
    nameFa: 'میدان‌سنج RF سه‌محوره دستی (اندازه‌گیری زنده E / H / S)',
    descriptionEn: 'Isotropic 3-axis handheld RF/EMF field strength meter sampling exact live Maxwell E-field (V/m), Biot-Savart H-field (mA/m), and Poynting flux S (mW/m²) right at its 3D spherical probe dome on the bench.',
    descriptionFa: 'میدان‌سنج سه‌محوره همسانگرد دستی برای اندازه‌گیری زنده میدان الکتریکی E (V/m)، میدان مغناطیسی H (mA/m) و چگالی توان پوئینتینگ S (mW/m²) در موقعیت واقعی آنتن‌ها و سیم‌پیچ‌ها روی میز کار.',
    category: 'instruments',
    primarySubTracks: ['telecom', 'power'],
    packageName: 'HANDHELD-RFM-3D',
    placementMode: 'instrument',
    designatorPrefix: 'RFM',
    defaultValue: '3-Axis E/H/S',
    valueEditable: false,
    defaultParams15: params15({ nominalValue: 1e6, maxVoltageV: 50, maxCurrentA: 0.01 }),
    pins: RF_FIELD_METER_PINS,
    schematicSymbolId: 'multimeter',
    physicalPreviewId: 'rf-field-meter',
    glbPath: '/models/rf_field_meter.glb',
    assetContract: {
      glbPath: '/models/rf_field_meter.glb',
      scale: 1.0,
      bodyNodes: ['RFMeter_Chassis', 'Sensor_Dome_3Axis', 'Sense_Whip_Mini', 'Screen_Display'],
      leadNodes: [],
      spicePrefix: 'X',
      spicePinOrder: ['ISO'],
      packageName: 'HANDHELD-RFM-3D',
    },
    keywords: ['rf', 'field', 'meter', 'emf', 'probe', 'poynting', 'electric', 'magnetic', 'telecom', 'antenna', 'میدان‌سنج', 'میدان سنج', 'موج', 'مخابرات', 'آنتن'],
    specs: { Sensor: '3-Axis Isotropic', Metrics: 'E / H / S Live', Band: '100 kHz – 6 GHz', Mode: 'EM / E / H + Peak' },
  },
];

const HIDDEN_LEGACY_ALIAS_IDS = new Set<string>(['mosfet-irf9540', 'diode-1n4733a']);

function isLegacyFixedPassiveSku(id: string): boolean {
  if (id.endsWith('-custom-blank') || isPhase52SpecialtyCatalogId(id)) return false;
  if (id.startsWith('res-') && !id.startsWith('res-family-')) return true;
  if (id.startsWith('cap-') && !id.startsWith('cap-family-')) return true;
  if (id.startsWith('ind-') && !id.startsWith('ind-family-')) return true;
  return false;
}

const RAW_ASSEMBLED_CATALOG: CatalogDevice[] = applyPhase52MetadataToCatalog(
  applyPhase48ReorgToExistingDevices([
    ...RAW_REAL_CATALOG,
    ...IDEAL_CATALOG_DEVICES,
    ...buildIotCatalogDevices(),
    ...buildPhase14CatalogDevices(),
    ...buildRealDatasheetCatalogDevices(),
    ...buildPhase48ElectronicsDevices(),
    ...buildPhase52SpecialtyDevices(),
    ...buildPhase53AndAntennaDevices(),
  ].map((raw): CatalogDevice => {
  const kind: DatasheetKind = raw.datasheetKind ?? 'real';
  const p = raw.defaultParams15;
  const tagOverride = EXISTING_DEVICE_APPLICATION_TAGS[raw.id];
  const defaultSummaryEn =
    kind === 'ideal'
      ? `Ideal theoretical model — exact nominal ${raw.defaultValue}, ∞ limits, never burns out.`
      : `Real datasheet (${raw.packageName}) • ±${p.tolerancePercent}% • Max ${p.maxVoltageV}V / ${p.maxCurrentA}A / ${p.ratedPowerW}W • T_max ${p.maxTempC}°C`;
  const defaultSummaryFa =
    kind === 'ideal'
      ? `مدل آرمانی تئوری — مقدار دقیق ${raw.defaultValue}، بدون محدودیت حرارتی و سوختن.`
      : `دیتاشیت واقعی (${raw.packageName}) • تلرانس ±${p.tolerancePercent}% • حداکثر ${p.maxVoltageV}V / ${p.maxCurrentA}A / ${p.ratedPowerW}W • T_max ${p.maxTempC}°C`;

  const libraryVisible =
    raw.libraryVisible !== undefined
      ? raw.libraryVisible
      : kind !== 'ideal' && !isLegacyFixedPassiveSku(raw.id) && !HIDDEN_LEGACY_ALIAS_IDS.has(raw.id);

  return {
    ...raw,
    partNumber: tagOverride?.partNumber ?? raw.partNumber,
    specs: tagOverride?.specs ?? raw.specs,
    applicationTagFa: raw.applicationTagFa ?? tagOverride?.fa,
    applicationTagEn: raw.applicationTagEn ?? tagOverride?.en,
    libraryVisible,
    catalogGroup: raw.catalogGroup ?? getCatalogGroup(raw.category),
    datasheetKind: kind,
    datasheetSummaryEn: raw.datasheetSummaryEn ?? defaultSummaryEn,
    datasheetSummaryFa: raw.datasheetSummaryFa ?? defaultSummaryFa,
  };
}))
);

/** Phase 48 + 52: All factory catalog entries and defaultParams15 objects are strictly deep-frozen (immutable). */
export const DEVICE_CATALOG: CatalogDevice[] = deepFreeze(RAW_ASSEMBLED_CATALOG);

export { isIotDeviceId } from './iotCatalog';
export {
  ANTENNA_RF_SPECS,
  isAntennaCatalogId,
  isPhase53OrAntennaCatalogId,
  PHASE53_AND_ANTENNA_IDS,
  PHASE53_DATASHEET_FIELDS,
  PHASE53_ELECTROMECH_AUDIO_IDS,
  PHASE53_OPTO_SEMI_IDS,
  PHASE53_REG_PROT_IDS,
  PHASE53_SENSOR_ENERGY_IDS,
  PHASE54_ANTENNA_IDS,
  type AntennaRfSpec,
};
export {
  isPhase52SpecialtyCatalogId,
  PHASE52_SPECIALTY_CATALOG_IDS,
  PHASE52_SUBTRACK_METADATA,
  type SubTrackDeviceMetadata,
};
export {
  CUSTOM_BLANK_CATALOG_IDS,
  deepFreeze,
  FACTORY_REAL_ELECTRONICS_IDS,
  getElectronicsFamilyId,
  getFamilyDatasheetFields,
  getVisibleElectronicsFamilyDevices,
  ELECTRONICS_FAMILY_DATASHEET_FIELDS,
  ELECTRONICS_FAMILY_IDS,
  isComponentDatasheetEdited,
  isCustomBlankCatalogId,
  isFactoryRealElectronicsId,
  PHASE48_FAMILY_CATALOG_IDS,
  PHASE48_HIDDEN_LIBRARY_IDS,
};

export function getDefaultIotConfig(catalogId: string): import('./types').IotConfigMap | undefined {
  if (isBlackBoxCatalogId(catalogId)) {
    return getDefaultBlackBoxIotConfig(catalogId);
  }
  return getBaseIotConfig(catalogId);
}

export {
  DIGITAL_LOGIC_CATALOG_IDS,
  DUAL_OPAMP_CATALOG_IDS,
  isDigitalLogicCatalogId,
  isOpAmpCatalogId,
  isSceneObjectCatalogId,
  QUAD_OPAMP_CATALOG_IDS,
  SCENE_OBJECT_SPECS,
  SINGLE_OPAMP_CATALOG_IDS,
  type SceneObjectCatalogSpec,
};

export const CATALOG_BY_ID: Record<string, CatalogDevice> = Object.fromEntries(
  DEVICE_CATALOG.map((d) => [d.id, d])
);

export function getCatalogDevice(id: string): CatalogDevice | undefined {
  return CATALOG_BY_ID[id] ?? getRegisteredBlackBoxCatalogDevice(id);
}

export function getAllCatalogDevices(): CatalogDevice[] {
  const bbx = getAllRegisteredBlackBoxCatalogDevices();
  return bbx.length > 0 ? [...DEVICE_CATALOG, ...bbx] : DEVICE_CATALOG;
}

/** Phase 20: Returns ONLY real-datasheet user-facing library devices (hides ideal & repetitive fixed passive SKUs) + all registered user Black Boxes */
export function getLibraryCatalogDevices(): CatalogDevice[] {
  const visible = DEVICE_CATALOG.filter((d) => d.libraryVisible !== false);
  const bbx = getAllRegisteredBlackBoxCatalogDevices();
  return bbx.length > 0 ? [...visible, ...bbx] : visible;
}

export function getDefaultParams15(catalogId: string): ComponentParameters15 {
  const dev = getCatalogDevice(catalogId);
  return dev ? { ...dev.defaultParams15 } : { ...BASE_PARAMS15 };
}

/** Normalize Arabic/Persian letter variants for reliable bilingual search */
function normalizeSearchText(str: string): string {
  return str
    .toLowerCase()
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u200c\u0640]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function searchCatalog(
  query: string,
  category: DeviceCategory | 'all' = 'all',
  options?: { libraryOnly?: boolean }
): CatalogDevice[] {
  const q = normalizeSearchText(query);
  const terms = q ? q.split(' ').filter(Boolean) : [];

  const allDevices = options?.libraryOnly ? getLibraryCatalogDevices() : getAllCatalogDevices();
  const filtered = allDevices.filter((device) => {
    if (category !== 'all' && device.category !== category) return false;
    if (terms.length === 0) return true;

    const haystack = normalizeSearchText(
      [
        device.partNumber,
        device.nameEn,
        device.nameFa,
        device.descriptionEn,
        device.descriptionFa,
        device.applicationTagEn ?? '',
        device.applicationTagFa ?? '',
        device.packageName,
        device.category,
        device.defaultValue,
        ...device.keywords,
      ].join(' ')
    );

    return terms.every((term) => haystack.includes(term));
  });

  if (terms.length === 0) return filtered;

  const scoreDevice = (d: CatalogDevice): number => {
    const part = normalizeSearchText(d.partNumber);
    const title = normalizeSearchText(`${d.nameEn} ${d.nameFa}`);
    const kw = normalizeSearchText(d.keywords.join(' '));
    let score = 0;
    for (const term of terms) {
      if (part === term) score += 100;
      else if (part.includes(term)) score += 60;
      if (title.includes(term)) score += 40;
      if (kw.includes(term)) score += 20;
    }
    return score;
  };

  return [...filtered].sort((a, b) => scoreDevice(b) - scoreDevice(a));
}

/** All unique GLB filenames referenced by the catalog (46 GLBs in Phase 14; excludes procedural scene objects) */
export function getAllCatalogGlbPaths(): string[] {
  return Array.from(new Set(DEVICE_CATALOG.map((d) => d.glbPath).filter((p) => p.length > 0)));
}

const EXACT_CATALOG_TO_LEARNING_LESSON: Record<string, import('./learning/types').LearningComponentId> = {
  'sw-tactile': 'switch',
  'sw-slide-spdt': 'switches-spdt-dip',
  'sw-dip-4': 'switches-spdt-dip',
  'battery-9v-6f22': 'battery-9v',
  'battery-box-dc': 'battery-9v',
  'reg-lm7805': 'reg-lm7805',
  'reg-lm7812': 'reg-lm7805',
  'reg-lm317t': 'reg-lm7805',
  'motor-dc-fa130': 'motor-dc',
  'motor-dc-tt-gearbox': 'motor-dc',
  'motor-stepper-28byj48': 'motor-dc',
  'motor-bldc-fan-12v': 'motor-dc',
  'fan-mini-2010-5v': 'motor-dc',
  'fan-mini-3010-5v': 'motor-dc',
  'cool-pad-to220': 'reg-lm7805',
  'cool-pad-board': 'reg-lm7805',
  'led-rgb-5mm': 'rgb-led',
  'display-7seg-5161as': 'seven-seg-5161as',
  'display-7seg-bcd4': 'seven-seg-5161as',
  'lcd-16x4-green': 'lcd-oled-displays',
  'oled-096-i2c': 'lcd-oled-displays',
  'sensor-ldr-gl5528': 'ldr-gl5528',
  'sensor-ntc-mf52': 'ntc-mf52',
  'sensor-hcsr04': 'hcsr04',
  'sensor-dht22': 'dht22-soil-pir',
  'sensor-soil-moisture': 'dht22-soil-pir',
  'sensor-pir-hcsr501': 'dht22-soil-pir',
  'rfid-rc522': 'rfid-rc522',
  'actuator-servo-sg90': 'actuators-servo-relay-buzzer',
  'module-relay-1ch': 'actuators-servo-relay-buzzer',
  'actuator-buzzer-5v': 'actuators-servo-relay-buzzer',
  'arduino-uno-r3': 'arduino-uno',
  'esp32-devkit-v1': 'esp32-devkit',
  'ic-74hc04': 'logic-gates',
  'ic-74hc08': 'logic-gates',
  'ic-74hc32': 'logic-gates',
  'ic-74hc00': 'logic-gates',
  'ic-74hc02': 'logic-gates',
  'ic-74hc86': 'logic-gates',
  'ic-74hc266': 'logic-gates',
  'ic-74hc74': 'flipflop-74hc74',
  'ic-74hc90': 'counter-74hc90',
  'ic-cd4511': 'decoder-cd4511',
  'ic-cd4026': 'counter-cd4026',
  'ic-74hc595': 'counter-74hc90',
  'ic-74hc151': 'logic-gates',
  'ic-74hc244': 'logic-gates',
  'res-array-sip8-10k': 'resistor',
  'xtal-16mhz': 'inductor',
  'ic-l293d': 'motor-dc',
  'scr-bt151': 'mosfet',
  'triac-bta16': 'mosfet',
  'igbt-irg4bc20u': 'mosfet',
  'res-rf-50ohm-term': 'resistor',
  'diode-varactor-bb139': 'diode',
  'cap-trimmer-rf': 'capacitor',
  'ic-sa612': 'ic-dip8',
  'pot-trimpot-3296': 'potentiometer',
  'diode-tl431': 'reg-lm7805',
  'ic-lm741': 'ic-dip8',
  'ic-tl081': 'ic-dip8',
  'ic-ne555': 'ic-dip8',
  'opamp-ideal': 'ic-dip8',
};

/**
 * Phase 17: Resolve the interactive 3D Learning Studio lesson ID for any `DEVICE_CATALOG` part ID.
 * Kept right inside `catalog.ts` (zero static import of `src/core/learning/*`) so Rollup keeps
 * `learning-studio` 100% lazy with 0/5 modulepreloads!
 */
export function getLearningLessonIdForCatalogId(
  catalogId: string
): import('./learning/types').LearningComponentId | null {
  if (!catalogId) return null;
  if (
    catalogId.startsWith('bb-') ||
    catalogId.startsWith('inst-') ||
    catalogId.startsWith('obj-') ||
    catalogId.startsWith('sym-')
  ) {
    return null;
  }

  const exact = EXACT_CATALOG_TO_LEARNING_LESSON[catalogId];
  if (exact) return exact;

  if (catalogId.startsWith('bbx-')) return 'logic-gates';
  if (catalogId.startsWith('res-')) return 'resistor';
  if (catalogId.startsWith('cap-')) return 'capacitor';
  if (catalogId.startsWith('ind-')) return 'inductor';
  if (catalogId.startsWith('diode-')) return 'diode';
  if (catalogId.startsWith('led-')) return 'led';
  if (catalogId.startsWith('bjt-')) return 'bjt';
  if (catalogId.startsWith('mosfet-')) return 'mosfet';
  if (catalogId.startsWith('xfmr-')) return 'transformer';
  if (catalogId.startsWith('pot-')) return 'potentiometer';
  if (catalogId.startsWith('fuse-')) return 'fuse';
  if (catalogId.startsWith('ic-74hc')) return 'logic-gates';
  if (catalogId.startsWith('ic-') || catalogId.startsWith('opamp-')) return 'ic-dip8';
  if (catalogId.startsWith('sw-')) return 'switch';
  if (catalogId.startsWith('motor-')) return 'motor-dc';
  if (catalogId.startsWith('arduino-')) return 'arduino-uno';
  if (catalogId.startsWith('esp32-')) return 'esp32-devkit';
  if (catalogId.startsWith('sensor-')) return 'dht22-soil-pir';
  if (catalogId.startsWith('display-7seg')) return 'seven-seg-5161as';
  if (catalogId.startsWith('lcd-') || catalogId.startsWith('oled-')) return 'lcd-oled-displays';
  if (catalogId.startsWith('actuator-') || catalogId.startsWith('module-relay') || catalogId.startsWith('relay-') || catalogId.startsWith('audio-')) {
    return 'actuators-servo-relay-buzzer';
  }
  if (catalogId.startsWith('ant-') || catalogId.startsWith('conn-sma')) {
    return 'inductor';
  }
  if (catalogId.startsWith('conn-')) {
    return 'switch';
  }
  if (catalogId.startsWith('prot-')) {
    return 'fuse';
  }
  if (catalogId.startsWith('thermal-')) {
    return 'resistor';
  }
  if (catalogId.startsWith('energy-')) {
    return 'battery-9v';
  }
  if (catalogId.startsWith('opto-') || catalogId.startsWith('jfet-')) {
    return 'mosfet';
  }
  if (catalogId.startsWith('reg-')) {
    return 'reg-lm7805';
  }
  if (catalogId.startsWith('display-led-bargraph')) {
    return 'led';
  }
  return null;
}

export {
  COMMERCIAL_PART_VARIANTS,
  findCommercialVariant,
  getCommercialVariants,
  type CommercialPartVariant,
} from './commercialVariants';

export {
  CATALOG_SHORT_NAMES,
  getCatalogShortName,
  type CatalogShortNameEntry,
} from './catalogShortNames';

export {
  USER_SAVED_PARTS_STORAGE_KEY,
  buildCatalogDeviceFromUserSavedPart,
  countParamDifferences,
  createUserSavedPartId,
  isUserSavedPartId,
  loadUserSavedParts,
  persistUserSavedParts,
  type SaveUserCustomPartInput,
  type UserSavedPart,
} from './userSavedParts';
