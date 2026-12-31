/**
 * CircuitLoft — Phase 9 Standardized 20px-Grid IEEE/IEC Schematic Pin Definitions
 *
 * Exact `pinId` parity with `src/core/catalog.ts` and `src/core/iotCatalog.ts`,
 * plus virtual schematic sources/instruments (`sym-dc-psu`, `sym-ac-source`,
 * `sym-gnd`, `sym-rigol-probe`) and curated categorized palette items.
 */

import {
  DUAL_OPAMP_CATALOG_IDS,
  getCatalogDevice,
  isOpAmpCatalogId,
  QUAD_OPAMP_CATALOG_IDS,
  SINGLE_OPAMP_CATALOG_IDS,
} from '../catalog';
import {
  getBlackBoxDefinition,
  isBlackBoxCatalogId,
} from '../blackbox/blackboxRegistry';
import {
  snapToSchematicGrid,
  type SchematicPaletteItem,
  type SchematicPinSide,
  type SchematicPinSpec,
  type SchematicSymbolDefinition,
  type SchematicSymbolKind,
  type SchematicSymbolNode,
  type SchematicVisualMode,
} from './types';

export const VIRTUAL_SCHEMATIC_IDS = {
  DC_PSU: 'sym-dc-psu',
  AC_SOURCE: 'sym-ac-source',
  GND: 'sym-gnd',
  RIGOL_PROBE: 'sym-rigol-probe',
  DMM: 'sym-dmm',
} as const;

export function isVirtualSchematicCatalogId(catalogId: string): boolean {
  return (
    catalogId === VIRTUAL_SCHEMATIC_IDS.DC_PSU ||
    catalogId === VIRTUAL_SCHEMATIC_IDS.AC_SOURCE ||
    catalogId === VIRTUAL_SCHEMATIC_IDS.GND ||
    catalogId === VIRTUAL_SCHEMATIC_IDS.RIGOL_PROBE ||
    catalogId === VIRTUAL_SCHEMATIC_IDS.DMM
  );
}

export const SIMPLE_LOGIC_GATE_CATALOG_IDS = new Set<string>([
  'ic-74hc04',
  'ic-74hc08',
  'ic-74hc32',
  'ic-74hc00',
  'ic-74hc02',
  'ic-74hc86',
  'ic-74hc266',
]);

export function isSimpleLogicGateCatalogId(catalogId: string): boolean {
  return SIMPLE_LOGIC_GATE_CATALOG_IDS.has(catalogId);
}

/** Resolve canonical schematic symbol rendering kind for any catalogId */
export function resolveSchematicSymbolKind(catalogId: string): SchematicSymbolKind {
  if (catalogId === VIRTUAL_SCHEMATIC_IDS.DC_PSU) return 'dc-psu';
  if (catalogId === VIRTUAL_SCHEMATIC_IDS.AC_SOURCE) return 'ac-source';
  if (catalogId === VIRTUAL_SCHEMATIC_IDS.GND) return 'gnd';
  if (catalogId === VIRTUAL_SCHEMATIC_IDS.RIGOL_PROBE) return 'rigol-probe';
  if (catalogId === VIRTUAL_SCHEMATIC_IDS.DMM) return 'dmm';

  if (isBlackBoxCatalogId(catalogId)) return 'blackbox-ic';
  // Phase 14 Commercial Digital Logic, MSI, Optical, Power & Actuator Symbols
  if (catalogId === 'ic-74hc04') return 'gate-not';
  if (catalogId === 'ic-74hc08') return 'gate-and';
  if (catalogId === 'ic-74hc32') return 'gate-or';
  if (catalogId === 'ic-74hc00') return 'gate-nand';
  if (catalogId === 'ic-74hc02') return 'gate-nor';
  if (catalogId === 'ic-74hc86') return 'gate-xor';
  if (catalogId === 'ic-74hc266') return 'gate-xnor';
  if (catalogId === 'ic-74hc74') return 'ic-74hc74';
  if (catalogId === 'ic-74hc90') return 'ic-74hc90';
  if (catalogId === 'ic-cd4511') return 'ic-cd4511';
  if (catalogId === 'ic-cd4026') return 'ic-cd4026';
  // Phase 52 Expanded Specialty Sub-Track Symbols (15 Parts)
  if (catalogId === 'res-array-sip8-10k') return 'resistor-array-sip9';
  if (catalogId === 'ic-74hc595') return 'ic-74hc595';
  if (catalogId === 'ic-74hc151') return 'ic-74hc151';
  if (catalogId === 'ic-74hc244') return 'ic-74hc244';
  if (catalogId === 'xtal-16mhz') return 'crystal-hc49s';
  if (catalogId === 'ic-l293d') return 'ic-l293d';
  if (catalogId === 'scr-bt151') return 'scr-thyristor';
  if (catalogId === 'triac-bta16') return 'triac-power';
  if (catalogId === 'igbt-irg4bc20u') return 'igbt-power';
  if (catalogId === 'res-rf-50ohm-term') return 'resistor';
  if (catalogId === 'diode-varactor-bb139') return 'diode-varactor';
  if (catalogId === 'cap-trimmer-rf') return 'cap-trimmer';
  if (catalogId === 'ic-sa612') return 'ic-sa612';
  if (catalogId === 'pot-trimpot-3296') return 'potentiometer';
  if (catalogId === 'diode-tl431') return 'diode-tl431';
  if (catalogId === 'display-7seg-5161as') return 'display-7seg';
  if (catalogId === 'display-7seg-bcd4') return 'display-7seg-bcd4';
  if (catalogId === 'led-rgb-5mm') return 'led-rgb';
  if (catalogId === 'sensor-ldr-gl5528') return 'sensor-ldr';
  if (catalogId === 'sensor-ntc-mf52') return 'sensor-ntc';
  if (catalogId === 'reg-lm7805' || catalogId === 'reg-lm7812' || catalogId === 'reg-lm317t' || catalogId === 'reg-ams1117-3v3') return 'reg-lm7805';
  if (catalogId === 'reg-lm7912') return 'reg-lm7912';
  if (catalogId === 'reg-lm2596-adj') return 'reg-lm2596';
  if (catalogId === 'opto-pc817') return 'opto-pc817';
  if (catalogId === 'opto-moc3021') return 'opto-moc3021';
  if (catalogId === 'diode-diac-db3') return 'diode-diac';
  if (catalogId === 'sensor-photodiode-bpw34') return 'photodiode';
  if (catalogId === 'sensor-phototransistor-5mm') return 'phototransistor';
  if (catalogId === 'jfet-2n5457') return 'jfet-nch';
  if (catalogId === 'prot-mov-14d471k') return 'varistor-mov';
  if (catalogId === 'fuse-ptc-rxef050') return 'fuse-ptc';
  if (catalogId === 'ic-lm3914') return 'ic-lm3914';
  if (catalogId === 'audio-speaker-8ohm') return 'speaker-8ohm';
  if (catalogId === 'audio-piezo-disc') return 'piezo-disc';
  if (catalogId === 'sensor-mic-electret') return 'mic-electret';
  if (catalogId === 'sw-toggle-spdt') return 'switch-spdt';
  if (catalogId === 'sw-reed-glass') return 'switch-reed';
  if (catalogId === 'sw-rotary-ec11') return 'rotary-encoder';
  if (catalogId === 'display-led-bargraph-10') return 'led-bargraph-10';
  if (catalogId === 'relay-ssr-dip4') return 'relay-ssr';
  if (catalogId === 'conn-sma-rf') return 'conn-sma-rf';
  if (catalogId === 'sensor-lm35-dz') return 'sensor-lm35';
  if (catalogId === 'sensor-hall-a3144') return 'sensor-hall';
  if (catalogId === 'thermal-peltier-tec1') return 'peltier-tec';
  if (catalogId === 'energy-solar-cell-5v') return 'solar-cell';
  if (catalogId === 'relay-spdt-5v') return 'relay-spdt-5p';
  if (catalogId === 'conn-terminal-kf301') return 'terminal-2p';
  if (catalogId === 'ant-helical-433' || catalogId === 'ant-whip-telescopic' || catalogId === 'ant-rubber-duck-sma') return 'antenna-monopole';
  if (catalogId === 'ant-ferrite-loopstick') return 'antenna-loop';
  if (catalogId === 'ant-dipole-mini') return 'antenna-dipole';
  if (catalogId === 'ant-patch-24g') return 'antenna-patch';
  if (
    DUAL_OPAMP_CATALOG_IDS.has(catalogId) ||
    QUAD_OPAMP_CATALOG_IDS.has(catalogId) ||
    catalogId === 'ic-lm393' ||
    catalogId === 'ic-ina128'
  ) {
    return 'generic-ic';
  }
  if (SINGLE_OPAMP_CATALOG_IDS.has(catalogId)) return 'opamp';
  if (catalogId === 'battery-9v-6f22' || catalogId === 'battery-box-dc') return 'battery-9v';
  if (catalogId === 'sw-slide-spdt') return 'switch-spdt';
  if (catalogId === 'sw-dip-4') return 'switch-dip4';
  if (catalogId === 'motor-dc-fa130') return 'motor-dc';
  if (catalogId === 'motor-dc-tt-gearbox') return 'motor-gearbox';
  if (catalogId === 'motor-stepper-28byj48') return 'motor-stepper';
  if (
    catalogId === 'motor-bldc-fan-12v' ||
    catalogId === 'fan-mini-2010-5v' ||
    catalogId === 'fan-mini-3010-5v'
  ) {
    return 'motor-bldc-fan';
  }

  if (catalogId === 'arduino-uno-r3') return 'arduino-uno';
  if (catalogId === 'esp32-devkit-v1') return 'esp32-devkit';
  if (catalogId === 'sensor-hcsr04') return 'hcsr04';
  if (catalogId === 'sensor-dht22') return 'dht22';
  if (catalogId === 'sensor-pir-hcsr501') return 'pir';
  if (catalogId === 'sensor-soil-moisture') return 'soil-moisture';
  if (catalogId === 'rfid-rc522') return 'rfid-rc522';
  if (catalogId === 'lcd-16x4-green') return 'lcd-16x4';
  if (catalogId === 'oled-096-i2c') return 'oled-096';
  if (catalogId === 'actuator-servo-sg90') return 'servo-sg90';
  if (catalogId === 'module-relay-1ch') return 'relay-1ch';
  if (catalogId === 'actuator-buzzer-5v') return 'buzzer-5v';

  const dev = getCatalogDevice(catalogId);
  if (dev) {
    switch (dev.schematicSymbolId) {
      case 'resistor':
      case 'resistor-fusible':
        return 'resistor';
      case 'resistor-shunt-kelvin':
        return 'resistor-shunt';
      case 'capacitor':
        return 'capacitor';
      case 'capacitor-polarized':
        return 'capacitor-polarized';
      case 'inductor':
        return 'inductor';
      case 'inductor-cmc':
        return 'inductor-cmc';
      case 'diode':
        return 'diode';
      case 'diode-zener':
        return 'zener';
      case 'diode-schottky':
        return 'schottky';
      case 'diode-tvs':
        return 'diode-tvs';
      case 'diode-bridge':
        return 'diode-bridge';
      case 'led':
        return 'led';
      case 'potentiometer':
        return 'potentiometer';
      case 'switch-tactile':
        return 'switch';
      case 'fuse':
        return 'fuse';
      case 'bjt-npn':
        return 'bjt-npn';
      case 'bjt-pnp':
        return 'bjt-pnp';
      case 'mosfet-nch':
        return 'mosfet-n';
      case 'mosfet-pch':
        return 'mosfet-p';
      case 'opamp':
        return 'opamp';
      case 'timer-555':
        return 'ne555';
      case 'transformer-ct':
      case 'transformer-iso':
        return 'transformer';
      case 'transformer-4pin':
        return 'transformer-4pin';
      default:
        break;
    }
  }

  if (catalogId.startsWith('res-')) return 'resistor';
  if (catalogId.startsWith('cap-elec') || catalogId.includes('electrolytic')) return 'capacitor-polarized';
  if (catalogId.startsWith('cap-')) return 'capacitor';
  if (catalogId.startsWith('ind-')) return 'inductor';
  if (catalogId.startsWith('led-')) return 'led';
  if (catalogId.includes('zener') || catalogId.includes('1n4733')) return 'zener';
  if (catalogId.includes('schottky') || catalogId.includes('1n5819') || catalogId.includes('1n5822')) return 'schottky';
  if (catalogId.startsWith('diode-')) return 'diode';
  if (catalogId.startsWith('pot-')) return 'potentiometer';
  if (catalogId.startsWith('sw-')) return 'switch';
  if (catalogId.startsWith('fuse-')) return 'fuse';
  if (catalogId.startsWith('bjt-')) {
    return catalogId.includes('3906') || catalogId.includes('bc557') || catalogId.includes('bd140')
      ? 'bjt-pnp'
      : 'bjt-npn';
  }
  if (catalogId.startsWith('mosfet-')) {
    return catalogId.includes('9540') || catalogId.includes('bs250') || catalogId.includes('pch')
      ? 'mosfet-p'
      : 'mosfet-n';
  }
  if (catalogId.startsWith('xfmr-')) return 'transformer';
  if (catalogId.includes('555')) return 'ne555';
  if (isOpAmpCatalogId(catalogId)) return 'opamp';
  return 'generic-ic';
}

function makeBlockPins(
  leftIds: Array<{ id: string; label?: string; polarity?: 'positive' | 'negative' | 'neutral' }>,
  rightIds: Array<{ id: string; label?: string; polarity?: 'positive' | 'negative' | 'neutral' }>,
  halfW: number
): { halfW: number; halfH: number; pins: SchematicPinSpec[] } {
  const maxRows = Math.max(leftIds.length, rightIds.length, 2);
  const halfH = Math.ceil(((maxRows + 1) * 20) / 40) * 20;
  const startY = -Math.floor((maxRows - 1) / 2) * 20;
  const pins: SchematicPinSpec[] = [];

  leftIds.forEach((p, idx) => {
    pins.push({
      pinId: p.id,
      label: p.label ?? p.id,
      x: -halfW,
      y: snapToSchematicGrid(startY + idx * 20),
      side: 'left',
      polarity: p.polarity,
    });
  });

  rightIds.forEach((p, idx) => {
    pins.push({
      pinId: p.id,
      label: p.label ?? p.id,
      x: halfW,
      y: snapToSchematicGrid(startY + idx * 20),
      side: 'right',
      polarity: p.polarity,
    });
  });

  return { halfW, halfH, pins };
}

const ARDUINO_UNO_BLOCK = makeBlockPins(
  [
    { id: 'VIN', polarity: 'positive' },
    { id: '5V', polarity: 'positive' },
    { id: '3V3', label: '3.3V', polarity: 'positive' },
    { id: 'IOREF' },
    { id: 'RESET', label: 'RST' },
    { id: 'GND1', label: 'GND1', polarity: 'negative' },
    { id: 'GND2', label: 'GND2', polarity: 'negative' },
    { id: 'A0' },
    { id: 'A1' },
    { id: 'A2' },
    { id: 'A3' },
    { id: 'A4' },
    { id: 'A5' },
  ],
  [
    { id: 'D13' },
    { id: 'D12' },
    { id: 'D11' },
    { id: 'D10' },
    { id: 'D9' },
    { id: 'D8' },
    { id: 'D7' },
    { id: 'D6' },
    { id: 'D5' },
    { id: 'D4' },
    { id: 'D3' },
    { id: 'D2' },
    { id: 'SDA' },
    { id: 'SCL' },
    { id: 'GND_DIG', label: 'GND', polarity: 'negative' },
  ],
  100
);

const ESP32_DEVKIT_BLOCK = makeBlockPins(
  [
    { id: 'VIN', label: 'VIN 5V', polarity: 'positive' },
    { id: '3V3', label: '3.3V', polarity: 'positive' },
    { id: 'GND_B', label: 'GND', polarity: 'negative' },
    { id: 'GND_T', label: 'GND2', polarity: 'negative' },
    { id: 'EN' },
    { id: 'VP' },
    { id: 'VN' },
    { id: 'D34' },
    { id: 'D35' },
    { id: 'D32' },
    { id: 'D33' },
    { id: 'D25' },
    { id: 'D26' },
    { id: 'D27' },
    { id: 'D14' },
  ],
  [
    { id: 'D23' },
    { id: 'D22', label: 'D22/SCL' },
    { id: 'D21', label: 'D21/SDA' },
    { id: 'D19' },
    { id: 'D18' },
    { id: 'D5' },
    { id: 'D4' },
    { id: 'D2' },
    { id: 'D15' },
    { id: 'D13' },
    { id: 'D12' },
    { id: 'TX2' },
    { id: 'RX2' },
    { id: 'TX0' },
    { id: 'RX0' },
  ],
  100
);

const LCD_16X4_BLOCK = makeBlockPins(
  [
    { id: 'VDD', label: 'VDD 5V', polarity: 'positive' },
    { id: 'VSS', label: 'VSS', polarity: 'negative' },
    { id: 'A', label: 'BL+', polarity: 'positive' },
    { id: 'K', label: 'BL-', polarity: 'negative' },
    { id: 'RS' },
    { id: 'RW' },
    { id: 'E' },
    { id: 'V0' },
  ],
  [
    { id: 'D4' },
    { id: 'D5' },
    { id: 'D6' },
    { id: 'D7' },
    { id: 'D0' },
    { id: 'D1' },
    { id: 'D2' },
    { id: 'D3' },
  ],
  100
);

const RFID_BLOCK = makeBlockPins(
  [
    { id: '3V3', label: '3.3V', polarity: 'positive' },
    { id: 'GND', polarity: 'negative' },
    { id: 'RST' },
    { id: 'IRQ' },
  ],
  [
    { id: 'SDA' },
    { id: 'SCK' },
    { id: 'MOSI' },
    { id: 'MISO' },
  ],
  80
);

const SYMBOL_DEFS: Record<SchematicSymbolKind, SchematicSymbolDefinition> = {
  resistor: {
    symbolKind: 'resistor',
    halfW: 20,
    halfH: 12,
    pins: [
      { pinId: '1', label: '1', x: -20, y: 0, side: 'left' },
      { pinId: '2', label: '2', x: 20, y: 0, side: 'right' },
    ],
  },
  capacitor: {
    symbolKind: 'capacitor',
    halfW: 20,
    halfH: 12,
    pins: [
      { pinId: '1', label: '1', x: -20, y: 0, side: 'left' },
      { pinId: '2', label: '2', x: 20, y: 0, side: 'right' },
    ],
  },
  'capacitor-polarized': {
    symbolKind: 'capacitor-polarized',
    halfW: 20,
    halfH: 12,
    pins: [
      { pinId: '1', label: '+', x: -20, y: 0, side: 'left', polarity: 'positive' },
      { pinId: '2', label: '-', x: 20, y: 0, side: 'right', polarity: 'negative' },
    ],
  },
  inductor: {
    symbolKind: 'inductor',
    halfW: 20,
    halfH: 12,
    pins: [
      { pinId: '1', label: '1', x: -20, y: 0, side: 'left' },
      { pinId: '2', label: '2', x: 20, y: 0, side: 'right' },
    ],
  },
  diode: {
    symbolKind: 'diode',
    halfW: 20,
    halfH: 12,
    pins: [
      { pinId: 'A', label: 'A', x: -20, y: 0, side: 'left', polarity: 'positive' },
      { pinId: 'K', label: 'K', x: 20, y: 0, side: 'right', polarity: 'negative' },
    ],
  },
  zener: {
    symbolKind: 'zener',
    halfW: 20,
    halfH: 12,
    pins: [
      { pinId: 'A', label: 'A', x: -20, y: 0, side: 'left', polarity: 'positive' },
      { pinId: 'K', label: 'K', x: 20, y: 0, side: 'right', polarity: 'negative' },
    ],
  },
  schottky: {
    symbolKind: 'schottky',
    halfW: 20,
    halfH: 12,
    pins: [
      { pinId: 'A', label: 'A', x: -20, y: 0, side: 'left', polarity: 'positive' },
      { pinId: 'K', label: 'K', x: 20, y: 0, side: 'right', polarity: 'negative' },
    ],
  },
  'diode-tvs': {
    symbolKind: 'diode-tvs',
    halfW: 20,
    halfH: 12,
    pins: [
      { pinId: 'A', label: 'A', x: -20, y: 0, side: 'left', polarity: 'positive' },
      { pinId: 'K', label: 'K', x: 20, y: 0, side: 'right', polarity: 'negative' },
    ],
  },
  'diode-bridge': {
    symbolKind: 'diode-bridge',
    halfW: 60,
    halfH: 40,
    pins: [
      { pinId: 'AC1', label: '~1', x: -60, y: -20, side: 'left' },
      { pinId: 'AC2', label: '~2', x: -60, y: 20, side: 'left' },
      { pinId: 'PLUS', label: '+', x: 60, y: -20, side: 'right', polarity: 'positive' },
      { pinId: 'MINUS', label: '−', x: 60, y: 20, side: 'right', polarity: 'negative' },
    ],
  },
  'resistor-shunt': {
    symbolKind: 'resistor-shunt',
    halfW: 60,
    halfH: 40,
    pins: [
      { pinId: 'F+', label: 'F+', x: -60, y: -20, side: 'left', polarity: 'positive' },
      { pinId: 'F-', label: 'F−', x: 60, y: -20, side: 'right', polarity: 'negative' },
      { pinId: 'S+', label: 'S+', x: -20, y: 40, side: 'bottom', polarity: 'positive' },
      { pinId: 'S-', label: 'S−', x: 20, y: 40, side: 'bottom', polarity: 'negative' },
    ],
  },
  'inductor-cmc': {
    symbolKind: 'inductor-cmc',
    halfW: 60,
    halfH: 40,
    pins: [
      { pinId: 'L1_IN', label: '1A', x: -60, y: -20, side: 'left' },
      { pinId: 'L1_OUT', label: '1B', x: 60, y: -20, side: 'right' },
      { pinId: 'L2_IN', label: '2A', x: -60, y: 20, side: 'left' },
      { pinId: 'L2_OUT', label: '2B', x: 60, y: 20, side: 'right' },
    ],
  },
  led: {
    symbolKind: 'led',
    halfW: 20,
    halfH: 14,
    pins: [
      { pinId: '1', label: '+', x: -20, y: 0, side: 'left', polarity: 'positive' },
      { pinId: '2', label: '-', x: 20, y: 0, side: 'right', polarity: 'negative' },
    ],
  },
  fuse: {
    symbolKind: 'fuse',
    halfW: 20,
    halfH: 12,
    pins: [
      { pinId: '1', label: '1', x: -20, y: 0, side: 'left' },
      { pinId: '2', label: '2', x: 20, y: 0, side: 'right' },
    ],
  },
  switch: {
    symbolKind: 'switch',
    halfW: 20,
    halfH: 12,
    pins: [
      { pinId: '1A', label: '1', x: -20, y: 0, side: 'left' },
      { pinId: '2A', label: '2', x: 20, y: 0, side: 'right' },
    ],
  },
  potentiometer: {
    symbolKind: 'potentiometer',
    halfW: 20,
    halfH: 20,
    pins: [
      { pinId: '1', label: '1', x: -20, y: 0, side: 'left' },
      { pinId: '3', label: '3', x: 20, y: 0, side: 'right' },
      { pinId: 'W', label: 'W', x: 0, y: -20, side: 'top' },
    ],
  },
  'bjt-npn': {
    symbolKind: 'bjt-npn',
    halfW: 40,
    halfH: 40,
    pins: [
      { pinId: 'B', label: 'B', x: -40, y: 0, side: 'left' },
      { pinId: 'C', label: 'C', x: 20, y: -40, side: 'top' },
      { pinId: 'E', label: 'E', x: 20, y: 40, side: 'bottom' },
    ],
  },
  'bjt-pnp': {
    symbolKind: 'bjt-pnp',
    halfW: 40,
    halfH: 40,
    pins: [
      { pinId: 'B', label: 'B', x: -40, y: 0, side: 'left' },
      { pinId: 'E', label: 'E', x: 20, y: -40, side: 'top' },
      { pinId: 'C', label: 'C', x: 20, y: 40, side: 'bottom' },
    ],
  },
  'mosfet-n': {
    symbolKind: 'mosfet-n',
    halfW: 40,
    halfH: 40,
    pins: [
      { pinId: 'G', label: 'G', x: -40, y: 0, side: 'left' },
      { pinId: 'D', label: 'D', x: 20, y: -40, side: 'top' },
      { pinId: 'S', label: 'S', x: 20, y: 40, side: 'bottom' },
    ],
  },
  'mosfet-p': {
    symbolKind: 'mosfet-p',
    halfW: 40,
    halfH: 40,
    pins: [
      { pinId: 'G', label: 'G', x: -40, y: 0, side: 'left' },
      { pinId: 'D', label: 'D', x: 20, y: -40, side: 'top' },
      { pinId: 'S', label: 'S', x: 20, y: 40, side: 'bottom' },
    ],
  },
  opamp: {
    symbolKind: 'opamp',
    halfW: 40,
    halfH: 40,
    pins: [
      { pinId: '3', label: '+', x: -40, y: -20, side: 'left', polarity: 'positive' },
      { pinId: '2', label: '-', x: -40, y: 20, side: 'left', polarity: 'negative' },
      { pinId: '6', label: 'OUT', x: 40, y: 0, side: 'right' },
      { pinId: '7', label: 'V+', x: 0, y: -40, side: 'top', polarity: 'positive' },
      { pinId: '4', label: 'V-', x: 0, y: 40, side: 'bottom', polarity: 'negative' },
    ],
  },
  ne555: {
    symbolKind: 'ne555',
    halfW: 80,
    halfH: 60,
    pins: [
      { pinId: '8', label: 'VCC', x: -80, y: -40, side: 'left', polarity: 'positive' },
      { pinId: '4', label: 'RST', x: -80, y: -20, side: 'left' },
      { pinId: '7', label: 'DIS', x: -80, y: 0, side: 'left' },
      { pinId: '6', label: 'THR', x: -80, y: 20, side: 'left' },
      { pinId: '2', label: 'TRG', x: -80, y: 40, side: 'left' },
      { pinId: '3', label: 'OUT', x: 80, y: -20, side: 'right' },
      { pinId: '5', label: 'CTL', x: 80, y: 0, side: 'right' },
      { pinId: '1', label: 'GND', x: 80, y: 40, side: 'right', polarity: 'negative' },
    ],
  },
  transformer: {
    symbolKind: 'transformer',
    halfW: 40,
    halfH: 36,
    pins: [
      { pinId: 'PRI1', label: 'P1', x: -40, y: -20, side: 'left' },
      { pinId: 'PRI2', label: 'P2', x: -40, y: 20, side: 'left' },
      { pinId: 'SEC1', label: 'S1', x: 40, y: -20, side: 'right' },
      { pinId: 'CT', label: 'CT', x: 40, y: 0, side: 'right' },
      { pinId: 'SEC2', label: 'S2', x: 40, y: 20, side: 'right' },
    ],
  },
  'transformer-4pin': {
    symbolKind: 'transformer-4pin',
    halfW: 40,
    halfH: 36,
    pins: [
      { pinId: 'PRI1', label: 'P1', x: -40, y: -20, side: 'left' },
      { pinId: 'PRI2', label: 'P2', x: -40, y: 20, side: 'left' },
      { pinId: 'SEC1', label: 'S1', x: 40, y: -20, side: 'right' },
      { pinId: 'SEC2', label: 'S2', x: 40, y: 20, side: 'right' },
    ],
  },
  'dc-psu': {
    symbolKind: 'dc-psu',
    halfW: 40,
    halfH: 36,
    pins: [
      { pinId: '+', label: '+', x: 0, y: -40, side: 'top', polarity: 'positive' },
      { pinId: '-', label: '-', x: 0, y: 40, side: 'bottom', polarity: 'negative' },
    ],
  },
  'ac-source': {
    symbolKind: 'ac-source',
    halfW: 40,
    halfH: 36,
    pins: [
      { pinId: 'L', label: 'L', x: 0, y: -40, side: 'top', polarity: 'positive' },
      { pinId: 'N', label: 'N', x: 0, y: 40, side: 'bottom', polarity: 'negative' },
    ],
  },
  gnd: {
    symbolKind: 'gnd',
    halfW: 16,
    halfH: 18,
    pins: [{ pinId: 'GND', label: 'GND', x: 0, y: -20, side: 'top', polarity: 'negative' }],
  },
  'rigol-probe': {
    symbolKind: 'rigol-probe',
    halfW: 40,
    halfH: 24,
    pins: [
      { pinId: 'PROBE', label: 'CH1', x: -40, y: 0, side: 'left' },
      { pinId: 'CH2', label: 'CH2', x: -40, y: 20, side: 'left' },
    ],
  },
  dmm: {
    symbolKind: 'dmm',
    halfW: 36,
    halfH: 36,
    pins: [
      { pinId: '+', label: '+', x: 0, y: -40, side: 'top', polarity: 'positive' },
      { pinId: '-', label: '-', x: 0, y: 40, side: 'bottom', polarity: 'negative' },
    ],
  },
  'arduino-uno': {
    symbolKind: 'arduino-uno',
    ...ARDUINO_UNO_BLOCK,
  },
  'esp32-devkit': {
    symbolKind: 'esp32-devkit',
    ...ESP32_DEVKIT_BLOCK,
  },
  hcsr04: {
    symbolKind: 'hcsr04',
    halfW: 80,
    halfH: 60,
    pins: [
      { pinId: 'VCC', label: 'VCC', x: -80, y: -40, side: 'left', polarity: 'positive' },
      { pinId: 'TRIG', label: 'TRIG', x: -80, y: -20, side: 'left' },
      { pinId: 'ECHO', label: 'ECHO', x: -80, y: 20, side: 'left' },
      { pinId: 'GND', label: 'GND', x: -80, y: 40, side: 'left', polarity: 'negative' },
    ],
  },
  dht22: {
    symbolKind: 'dht22',
    halfW: 60,
    halfH: 40,
    pins: [
      { pinId: 'VCC', label: 'VCC', x: -60, y: -20, side: 'left', polarity: 'positive' },
      { pinId: 'DATA', label: 'DATA', x: 60, y: 0, side: 'right' },
      { pinId: 'GND', label: 'GND', x: -60, y: 20, side: 'left', polarity: 'negative' },
    ],
  },
  pir: {
    symbolKind: 'pir',
    halfW: 60,
    halfH: 40,
    pins: [
      { pinId: 'VCC', label: 'VCC', x: -60, y: -20, side: 'left', polarity: 'positive' },
      { pinId: 'OUT', label: 'OUT', x: 60, y: 0, side: 'right' },
      { pinId: 'GND', label: 'GND', x: -60, y: 20, side: 'left', polarity: 'negative' },
    ],
  },
  'soil-moisture': {
    symbolKind: 'soil-moisture',
    halfW: 80,
    halfH: 40,
    pins: [
      { pinId: 'VCC', label: 'VCC', x: -80, y: -20, side: 'left', polarity: 'positive' },
      { pinId: 'GND', label: 'GND', x: -80, y: 20, side: 'left', polarity: 'negative' },
      { pinId: 'DO', label: 'DO', x: 80, y: -20, side: 'right' },
      { pinId: 'AO', label: 'AO', x: 80, y: 20, side: 'right' },
    ],
  },
  'rfid-rc522': {
    symbolKind: 'rfid-rc522',
    ...RFID_BLOCK,
  },
  'lcd-16x4': {
    symbolKind: 'lcd-16x4',
    ...LCD_16X4_BLOCK,
  },
  'oled-096': {
    symbolKind: 'oled-096',
    halfW: 80,
    halfH: 60,
    pins: [
      { pinId: 'VCC', label: 'VCC', x: -80, y: -40, side: 'left', polarity: 'positive' },
      { pinId: 'GND', label: 'GND', x: -80, y: -20, side: 'left', polarity: 'negative' },
      { pinId: 'SCL', label: 'SCL', x: -80, y: 20, side: 'left' },
      { pinId: 'SDA', label: 'SDA', x: -80, y: 40, side: 'left' },
    ],
  },
  'servo-sg90': {
    symbolKind: 'servo-sg90',
    halfW: 60,
    halfH: 40,
    pins: [
      { pinId: 'VCC', label: 'VCC', x: -60, y: -20, side: 'left', polarity: 'positive' },
      { pinId: 'PWM', label: 'PWM', x: -60, y: 0, side: 'left' },
      { pinId: 'GND', label: 'GND', x: -60, y: 20, side: 'left', polarity: 'negative' },
    ],
  },
  'relay-1ch': {
    symbolKind: 'relay-1ch',
    halfW: 80,
    halfH: 60,
    pins: [
      { pinId: 'VCC', label: 'VCC', x: -80, y: -40, side: 'left', polarity: 'positive' },
      { pinId: 'IN', label: 'IN', x: -80, y: 0, side: 'left' },
      { pinId: 'GND', label: 'GND', x: -80, y: 40, side: 'left', polarity: 'negative' },
      { pinId: 'NO', label: 'NO', x: 80, y: -40, side: 'right' },
      { pinId: 'COM', label: 'COM', x: 80, y: 0, side: 'right' },
      { pinId: 'NC', label: 'NC', x: 80, y: 40, side: 'right' },
    ],
  },
  'buzzer-5v': {
    symbolKind: 'buzzer-5v',
    halfW: 60,
    halfH: 40,
    pins: [
      { pinId: 'VCC', label: 'VCC', x: -60, y: -20, side: 'left', polarity: 'positive' },
      { pinId: 'IO', label: 'IO', x: -60, y: 0, side: 'left' },
      { pinId: 'GND', label: 'GND', x: -60, y: 20, side: 'left', polarity: 'negative' },
    ],
  },
  'generic-ic': {
    symbolKind: 'generic-ic',
    halfW: 40,
    halfH: 18,
    pins: [
      { pinId: '1', label: '1', x: -40, y: 0, side: 'left' },
      { pinId: '2', label: '2', x: 40, y: 0, side: 'right' },
    ],
  },

  // ==================== PHASE 14: PROTEUS/PSPICE IEEE LOGIC GATES & COMMERCIAL PARTS ====================
  'gate-not': {
    symbolKind: 'gate-not',
    halfW: 40,
    halfH: 20,
    pins: [
      { pinId: 'A', label: 'A', x: -40, y: 0, side: 'left' },
      { pinId: 'Y', label: 'Y', x: 40, y: 0, side: 'right' },
    ],
  },
  'gate-and': {
    symbolKind: 'gate-and',
    halfW: 40,
    halfH: 30,
    pins: [
      { pinId: 'A', label: 'A', x: -40, y: -20, side: 'left' },
      { pinId: 'B', label: 'B', x: -40, y: 20, side: 'left' },
      { pinId: 'Y', label: 'Y', x: 40, y: 0, side: 'right' },
    ],
  },
  'gate-or': {
    symbolKind: 'gate-or',
    halfW: 40,
    halfH: 30,
    pins: [
      { pinId: 'A', label: 'A', x: -40, y: -20, side: 'left' },
      { pinId: 'B', label: 'B', x: -40, y: 20, side: 'left' },
      { pinId: 'Y', label: 'Y', x: 40, y: 0, side: 'right' },
    ],
  },
  'gate-nand': {
    symbolKind: 'gate-nand',
    halfW: 40,
    halfH: 30,
    pins: [
      { pinId: 'A', label: 'A', x: -40, y: -20, side: 'left' },
      { pinId: 'B', label: 'B', x: -40, y: 20, side: 'left' },
      { pinId: 'Y', label: 'Y', x: 40, y: 0, side: 'right' },
    ],
  },
  'gate-nor': {
    symbolKind: 'gate-nor',
    halfW: 40,
    halfH: 30,
    pins: [
      { pinId: 'A', label: 'A', x: -40, y: -20, side: 'left' },
      { pinId: 'B', label: 'B', x: -40, y: 20, side: 'left' },
      { pinId: 'Y', label: 'Y', x: 40, y: 0, side: 'right' },
    ],
  },
  'gate-xor': {
    symbolKind: 'gate-xor',
    halfW: 40,
    halfH: 30,
    pins: [
      { pinId: 'A', label: 'A', x: -40, y: -20, side: 'left' },
      { pinId: 'B', label: 'B', x: -40, y: 20, side: 'left' },
      { pinId: 'Y', label: 'Y', x: 40, y: 0, side: 'right' },
    ],
  },
  'gate-xnor': {
    symbolKind: 'gate-xnor',
    halfW: 40,
    halfH: 30,
    pins: [
      { pinId: 'A', label: 'A', x: -40, y: -20, side: 'left' },
      { pinId: 'B', label: 'B', x: -40, y: 20, side: 'left' },
      { pinId: 'Y', label: 'Y', x: 40, y: 0, side: 'right' },
    ],
  },
  'ic-74hc74': {
    symbolKind: 'ic-74hc74',
    ...makeBlockPins(
      [
        { id: 'VCC', polarity: 'positive' },
        { id: '1D' },
        { id: '1CLK' },
        { id: '1PR' },
        { id: '1CLR' },
        { id: '2D' },
        { id: '2CLK' },
        { id: 'GND', polarity: 'negative' },
      ],
      [
        { id: '1Q' },
        { id: '1QN' },
        { id: '2PR' },
        { id: '2CLR' },
        { id: '2Q' },
        { id: '2QN' },
      ],
      80
    ),
  },
  'ic-74hc90': {
    symbolKind: 'ic-74hc90',
    ...makeBlockPins(
      [
        { id: 'VCC', polarity: 'positive' },
        { id: 'CKA' },
        { id: 'CKB' },
        { id: 'R01' },
        { id: 'R02' },
        { id: 'R91' },
        { id: 'R92' },
        { id: 'GND', polarity: 'negative' },
      ],
      [
        { id: 'QA' },
        { id: 'QB' },
        { id: 'QC' },
        { id: 'QD' },
      ],
      80
    ),
  },
  'ic-cd4511': {
    symbolKind: 'ic-cd4511',
    ...makeBlockPins(
      [
        { id: 'VCC', polarity: 'positive' },
        { id: 'A' },
        { id: 'B' },
        { id: 'C' },
        { id: 'D' },
        { id: 'LT' },
        { id: 'BL' },
        { id: 'LE' },
        { id: 'GND', polarity: 'negative' },
      ],
      [
        { id: 'a' },
        { id: 'b' },
        { id: 'c' },
        { id: 'd' },
        { id: 'e' },
        { id: 'f' },
        { id: 'g' },
      ],
      80
    ),
  },
  'ic-cd4026': {
    symbolKind: 'ic-cd4026',
    ...makeBlockPins(
      [
        { id: 'VCC', polarity: 'positive' },
        { id: 'CLK' },
        { id: 'CKI' },
        { id: 'DE' },
        { id: 'RST' },
        { id: 'GND', polarity: 'negative' },
      ],
      [
        { id: 'a' },
        { id: 'b' },
        { id: 'c' },
        { id: 'd' },
        { id: 'e' },
        { id: 'f' },
        { id: 'g' },
        { id: 'CO' },
        { id: 'DEO' },
        { id: 'UNG' },
      ],
      80
    ),
  },
  'display-7seg': {
    symbolKind: 'display-7seg',
    ...makeBlockPins(
      [
        { id: 'a' },
        { id: 'b' },
        { id: 'c' },
        { id: 'd' },
        { id: 'e' },
        { id: 'f' },
        { id: 'g' },
        { id: 'dp' },
      ],
      [
        { id: 'COM1', label: 'COM', polarity: 'negative' },
        { id: 'COM2', label: 'COM', polarity: 'negative' },
      ],
      80
    ),
  },
  'display-7seg-bcd4': {
    symbolKind: 'display-7seg-bcd4',
    ...makeBlockPins(
      [
        { id: 'A', label: 'A (1)' },
        { id: 'B', label: 'B (2)' },
        { id: 'C', label: 'C (4)' },
        { id: 'D', label: 'D (8)' },
      ],
      [],
      60
    ),
  },
  'led-rgb': {
    symbolKind: 'led-rgb',
    halfW: 60,
    halfH: 40,
    pins: [
      { pinId: 'R', label: 'R', x: -60, y: -20, side: 'left', polarity: 'positive' },
      { pinId: 'G', label: 'G', x: -60, y: 0, side: 'left', polarity: 'positive' },
      { pinId: 'B', label: 'B', x: -60, y: 20, side: 'left', polarity: 'positive' },
      { pinId: 'GND', label: 'K', x: 60, y: 0, side: 'right', polarity: 'negative' },
    ],
  },
  'sensor-ldr': {
    symbolKind: 'sensor-ldr',
    halfW: 20,
    halfH: 14,
    pins: [
      { pinId: '1', label: '1', x: -20, y: 0, side: 'left' },
      { pinId: '2', label: '2', x: 20, y: 0, side: 'right' },
    ],
  },
  'sensor-ntc': {
    symbolKind: 'sensor-ntc',
    halfW: 20,
    halfH: 14,
    pins: [
      { pinId: '1', label: '1', x: -20, y: 0, side: 'left' },
      { pinId: '2', label: '2', x: 20, y: 0, side: 'right' },
    ],
  },
  'reg-lm7805': {
    symbolKind: 'reg-lm7805',
    halfW: 60,
    halfH: 40,
    pins: [
      { pinId: 'IN', label: 'IN', x: -60, y: 0, side: 'left', polarity: 'positive' },
      { pinId: 'OUT', label: 'OUT', x: 60, y: 0, side: 'right', polarity: 'positive' },
      { pinId: 'GND', label: 'GND', x: 0, y: 40, side: 'bottom', polarity: 'negative' },
    ],
  },
  'battery-9v': {
    symbolKind: 'battery-9v',
    halfW: 40,
    halfH: 40,
    pins: [
      { pinId: '+', label: '+', x: 0, y: -40, side: 'top', polarity: 'positive' },
      { pinId: '-', label: '-', x: 0, y: 40, side: 'bottom', polarity: 'negative' },
    ],
  },
  'switch-spdt': {
    symbolKind: 'switch-spdt',
    halfW: 40,
    halfH: 30,
    pins: [
      { pinId: 'COM', label: 'COM', x: -40, y: 0, side: 'left' },
      { pinId: '1', label: '1', x: 40, y: -20, side: 'right' },
      { pinId: '2', label: '2', x: 40, y: 20, side: 'right' },
    ],
  },
  'switch-dip4': {
    symbolKind: 'switch-dip4',
    ...makeBlockPins(
      [{ id: '1A' }, { id: '2A' }, { id: '3A' }, { id: '4A' }],
      [{ id: '1B' }, { id: '2B' }, { id: '3B' }, { id: '4B' }],
      60
    ),
  },
  'motor-dc': {
    symbolKind: 'motor-dc',
    halfW: 40,
    halfH: 30,
    pins: [
      { pinId: '+', label: '+', x: -40, y: 0, side: 'left', polarity: 'positive' },
      { pinId: '-', label: '-', x: 40, y: 0, side: 'right', polarity: 'negative' },
    ],
  },
  'motor-gearbox': {
    symbolKind: 'motor-gearbox',
    halfW: 40,
    halfH: 30,
    pins: [
      { pinId: '+', label: '+', x: -40, y: 0, side: 'left', polarity: 'positive' },
      { pinId: '-', label: '-', x: 40, y: 0, side: 'right', polarity: 'negative' },
    ],
  },
  'motor-bldc-fan': {
    symbolKind: 'motor-bldc-fan',
    halfW: 40,
    halfH: 30,
    pins: [
      { pinId: '+', label: '+', x: -40, y: 0, side: 'left', polarity: 'positive' },
      { pinId: '-', label: '-', x: 40, y: 0, side: 'right', polarity: 'negative' },
    ],
  },
  'motor-stepper': {
    symbolKind: 'motor-stepper',
    halfW: 60,
    halfH: 60,
    pins: [
      { pinId: 'COM', label: 'COM', x: 0, y: -60, side: 'top', polarity: 'positive' },
      { pinId: 'IN1', label: 'IN1', x: -60, y: -40, side: 'left', polarity: 'neutral' },
      { pinId: 'IN2', label: 'IN2', x: -60, y: -20, side: 'left', polarity: 'neutral' },
      { pinId: 'IN3', label: 'IN3', x: -60, y: 0, side: 'left', polarity: 'neutral' },
      { pinId: 'IN4', label: 'IN4', x: -60, y: 20, side: 'left', polarity: 'neutral' },
    ],
  },
  // Phase 52 Specialty IEEE Schematic Symbols
  'resistor-array-sip9': {
    symbolKind: 'resistor-array-sip9',
    ...makeBlockPins(
      [{ id: 'COM', label: 'COM', polarity: 'positive' }],
      [
        { id: 'R1' }, { id: 'R2' }, { id: 'R3' }, { id: 'R4' },
        { id: 'R5' }, { id: 'R6' }, { id: 'R7' }, { id: 'R8' },
      ],
      60
    ),
  },
  'ic-74hc595': {
    symbolKind: 'ic-74hc595',
    ...makeBlockPins(
      [
        { id: 'VCC', polarity: 'positive' },
        { id: 'DS', label: 'DS' },
        { id: 'SHCP', label: 'SHCP' },
        { id: 'STCP', label: 'STCP' },
        { id: 'OE', label: 'OE' },
        { id: 'MR', label: 'MR' },
        { id: 'GND', polarity: 'negative' },
      ],
      [
        { id: 'Q0' }, { id: 'Q1' }, { id: 'Q2' }, { id: 'Q3' },
        { id: 'Q4' }, { id: 'Q5' }, { id: 'Q6' }, { id: 'Q7' },
        { id: 'Q7S', label: "Q7'" },
      ],
      80
    ),
  },
  'ic-74hc151': {
    symbolKind: 'ic-74hc151',
    ...makeBlockPins(
      [
        { id: 'VCC', polarity: 'positive' },
        { id: 'D0' }, { id: 'D1' }, { id: 'D2' }, { id: 'D3' },
        { id: 'D4' }, { id: 'D5' }, { id: 'D6' }, { id: 'D7' },
        { id: 'S0' }, { id: 'S1' }, { id: 'S2' },
        { id: 'E', label: 'E' },
        { id: 'GND', polarity: 'negative' },
      ],
      [
        { id: 'Y', label: 'Y' },
        { id: 'YN', label: "Y'" },
      ],
      80
    ),
  },
  'ic-74hc244': {
    symbolKind: 'ic-74hc244',
    ...makeBlockPins(
      [
        { id: 'VCC', polarity: 'positive' },
        { id: '1OE' }, { id: '1A1' }, { id: '1A2' }, { id: '1A3' }, { id: '1A4' },
        { id: '2OE' }, { id: '2A1' }, { id: '2A2' }, { id: '2A3' }, { id: '2A4' },
        { id: 'GND', polarity: 'negative' },
      ],
      [
        { id: '1Y1' }, { id: '1Y2' }, { id: '1Y3' }, { id: '1Y4' },
        { id: '2Y1' }, { id: '2Y2' }, { id: '2Y3' }, { id: '2Y4' },
      ],
      80
    ),
  },
  'crystal-hc49s': {
    symbolKind: 'crystal-hc49s',
    halfW: 20,
    halfH: 12,
    pins: [
      { pinId: '1', label: '1', x: -20, y: 0, side: 'left' },
      { pinId: '2', label: '2', x: 20, y: 0, side: 'right' },
    ],
  },
  'ic-l293d': {
    symbolKind: 'ic-l293d',
    ...makeBlockPins(
      [
        { id: 'VCC1', label: 'VCC1', polarity: 'positive' },
        { id: 'VCC2', label: 'VCC2', polarity: 'positive' },
        { id: 'EN12' }, { id: 'IN1' }, { id: 'IN2' },
        { id: 'EN34' }, { id: 'IN3' }, { id: 'IN4' },
        { id: 'GND1', polarity: 'negative' },
        { id: 'GND2', polarity: 'negative' },
        { id: 'GND3', polarity: 'negative' },
        { id: 'GND4', polarity: 'negative' },
      ],
      [
        { id: 'OUT1' }, { id: 'OUT2' }, { id: 'OUT3' }, { id: 'OUT4' },
      ],
      80
    ),
  },
  'scr-thyristor': {
    symbolKind: 'scr-thyristor',
    halfW: 40,
    halfH: 40,
    pins: [
      { pinId: 'A', label: 'A', x: 0, y: -40, side: 'top', polarity: 'positive' },
      { pinId: 'K', label: 'K', x: 0, y: 40, side: 'bottom', polarity: 'negative' },
      { pinId: 'G', label: 'G', x: -40, y: 20, side: 'left' },
    ],
  },
  'triac-power': {
    symbolKind: 'triac-power',
    halfW: 40,
    halfH: 40,
    pins: [
      { pinId: 'MT2', label: 'MT2', x: 0, y: -40, side: 'top' },
      { pinId: 'MT1', label: 'MT1', x: 0, y: 40, side: 'bottom' },
      { pinId: 'G', label: 'G', x: -40, y: 20, side: 'left' },
    ],
  },
  'igbt-power': {
    symbolKind: 'igbt-power',
    halfW: 40,
    halfH: 40,
    pins: [
      { pinId: 'G', label: 'G', x: -40, y: 0, side: 'left' },
      { pinId: 'C', label: 'C', x: 20, y: -40, side: 'top', polarity: 'positive' },
      { pinId: 'E', label: 'E', x: 20, y: 40, side: 'bottom', polarity: 'negative' },
    ],
  },
  'diode-varactor': {
    symbolKind: 'diode-varactor',
    halfW: 20,
    halfH: 12,
    pins: [
      { pinId: 'A', label: 'A', x: -20, y: 0, side: 'left', polarity: 'positive' },
      { pinId: 'K', label: 'K', x: 20, y: 0, side: 'right', polarity: 'negative' },
    ],
  },
  'cap-trimmer': {
    symbolKind: 'cap-trimmer',
    halfW: 20,
    halfH: 12,
    pins: [
      { pinId: '1', label: '1', x: -20, y: 0, side: 'left' },
      { pinId: '2', label: '2', x: 20, y: 0, side: 'right' },
    ],
  },
  'ic-sa612': {
    symbolKind: 'ic-sa612',
    ...makeBlockPins(
      [
        { id: 'VCC', polarity: 'positive' },
        { id: 'IN_A' }, { id: 'IN_B' },
        { id: 'OSC_B' }, { id: 'OSC_E' },
        { id: 'GND', polarity: 'negative' },
      ],
      [
        { id: 'OUT_A' }, { id: 'OUT_B' },
      ],
      80
    ),
  },
  'diode-tl431': {
    symbolKind: 'diode-tl431',
    halfW: 40,
    halfH: 40,
    pins: [
      { pinId: 'K', label: 'K', x: 0, y: -40, side: 'top', polarity: 'positive' },
      { pinId: 'A', label: 'A', x: 0, y: 40, side: 'bottom', polarity: 'negative' },
      { pinId: 'REF', label: 'REF', x: -40, y: 0, side: 'left' },
    ],
  },
  'blackbox-ic': {
    symbolKind: 'blackbox-ic',
    ...makeBlockPins(
      [
        { id: 'VCC', polarity: 'positive' },
        { id: 'A' },
        { id: 'B' },
        { id: 'GND', polarity: 'negative' },
      ],
      [{ id: 'Y' }],
      80
    ),
  },
  // ---- Phase 53 & Phase 54 Antenna Schematic Pin Definitions ----
  'opto-pc817': {
    symbolKind: 'opto-pc817',
    halfW: 60,
    halfH: 40,
    pins: [
      { pinId: '1', label: 'A', x: -60, y: -20, side: 'left', polarity: 'positive' },
      { pinId: '2', label: 'K', x: -60, y: 20, side: 'left', polarity: 'negative' },
      { pinId: '4', label: 'C', x: 60, y: -20, side: 'right', polarity: 'positive' },
      { pinId: '3', label: 'E', x: 60, y: 20, side: 'right', polarity: 'negative' },
    ],
  },
  'opto-moc3021': {
    symbolKind: 'opto-moc3021',
    halfW: 60,
    halfH: 40,
    pins: [
      { pinId: '1', label: 'A', x: -60, y: -20, side: 'left', polarity: 'positive' },
      { pinId: '2', label: 'K', x: -60, y: 20, side: 'left', polarity: 'negative' },
      { pinId: '3', label: 'NC', x: -60, y: 40, side: 'left' },
      { pinId: '6', label: 'MT2', x: 60, y: -20, side: 'right' },
      { pinId: '4', label: 'MT1', x: 60, y: 20, side: 'right' },
      { pinId: '5', label: 'SUB', x: 60, y: 40, side: 'right' },
    ],
  },
  'diode-diac': {
    symbolKind: 'diode-diac',
    halfW: 40,
    halfH: 20,
    pins: [
      { pinId: 'MT1', label: 'MT1', x: -40, y: 0, side: 'left' },
      { pinId: 'MT2', label: 'MT2', x: 40, y: 0, side: 'right' },
    ],
  },
  photodiode: {
    symbolKind: 'photodiode',
    halfW: 40,
    halfH: 20,
    pins: [
      { pinId: 'A', label: 'A', x: -40, y: 0, side: 'left', polarity: 'positive' },
      { pinId: 'K', label: 'K', x: 40, y: 0, side: 'right', polarity: 'negative' },
    ],
  },
  phototransistor: {
    symbolKind: 'phototransistor',
    halfW: 40,
    halfH: 40,
    pins: [
      { pinId: 'C', label: 'C', x: 0, y: -40, side: 'top', polarity: 'positive' },
      { pinId: 'E', label: 'E', x: 0, y: 40, side: 'bottom', polarity: 'negative' },
    ],
  },
  'jfet-nch': {
    symbolKind: 'jfet-nch',
    halfW: 40,
    halfH: 40,
    pins: [
      { pinId: 'G', label: 'G', x: -40, y: 0, side: 'left' },
      { pinId: 'D', label: 'D', x: 20, y: -40, side: 'top', polarity: 'positive' },
      { pinId: 'S', label: 'S', x: 20, y: 40, side: 'bottom', polarity: 'negative' },
    ],
  },
  'reg-lm7912': {
    symbolKind: 'reg-lm7912',
    halfW: 60,
    halfH: 40,
    pins: [
      { pinId: 'IN', label: 'IN', x: -60, y: 0, side: 'left', polarity: 'negative' },
      { pinId: 'OUT', label: 'OUT', x: 60, y: 0, side: 'right', polarity: 'negative' },
      { pinId: 'GND', label: 'GND', x: 0, y: 40, side: 'bottom' },
    ],
  },
  'reg-lm2596': {
    symbolKind: 'reg-lm2596',
    ...makeBlockPins(
      [
        { id: 'VIN', label: 'VIN', polarity: 'positive' },
        { id: 'ON_OFF', label: 'ON/OFF' },
        { id: 'GND', label: 'GND', polarity: 'negative' },
      ],
      [
        { id: 'OUT', label: 'OUT', polarity: 'positive' },
        { id: 'FB', label: 'FB' },
      ],
      60
    ),
  },
  'varistor-mov': {
    symbolKind: 'varistor-mov',
    halfW: 40,
    halfH: 20,
    pins: [
      { pinId: '1', label: '1', x: -40, y: 0, side: 'left' },
      { pinId: '2', label: '2', x: 40, y: 0, side: 'right' },
    ],
  },
  'fuse-ptc': {
    symbolKind: 'fuse-ptc',
    halfW: 40,
    halfH: 20,
    pins: [
      { pinId: '1', label: '1', x: -40, y: 0, side: 'left' },
      { pinId: '2', label: '2', x: 40, y: 0, side: 'right' },
    ],
  },
  'ic-lm3914': {
    symbolKind: 'ic-lm3914',
    ...makeBlockPins(
      [
        { id: '3', label: 'V+', polarity: 'positive' },
        { id: '5', label: 'SIG' },
        { id: '6', label: 'RHI' },
        { id: '4', label: 'RLO' },
        { id: '7', label: 'RFO' },
        { id: '8', label: 'ADJ' },
        { id: '9', label: 'MODE' },
        { id: '2', label: 'V-', polarity: 'negative' },
      ],
      [
        { id: '1', label: 'L1' },
        { id: '18', label: 'L2' },
        { id: '17', label: 'L3' },
        { id: '16', label: 'L4' },
        { id: '15', label: 'L5' },
        { id: '14', label: 'L6' },
        { id: '13', label: 'L7' },
        { id: '12', label: 'L8' },
        { id: '11', label: 'L9' },
        { id: '10', label: 'L10' },
      ],
      80
    ),
  },
  'speaker-8ohm': {
    symbolKind: 'speaker-8ohm',
    halfW: 40,
    halfH: 40,
    pins: [
      { pinId: '+', label: '+', x: -40, y: -20, side: 'left', polarity: 'positive' },
      { pinId: '-', label: '-', x: -40, y: 20, side: 'left', polarity: 'negative' },
    ],
  },
  'piezo-disc': {
    symbolKind: 'piezo-disc',
    halfW: 40,
    halfH: 20,
    pins: [
      { pinId: '1', label: '+', x: -40, y: 0, side: 'left', polarity: 'positive' },
      { pinId: '2', label: '-', x: 40, y: 0, side: 'right', polarity: 'negative' },
    ],
  },
  'mic-electret': {
    symbolKind: 'mic-electret',
    halfW: 40,
    halfH: 40,
    pins: [
      { pinId: '+', label: '+', x: 40, y: -20, side: 'right', polarity: 'positive' },
      { pinId: '-', label: '-', x: 40, y: 20, side: 'right', polarity: 'negative' },
    ],
  },
  'switch-reed': {
    symbolKind: 'switch-reed',
    halfW: 40,
    halfH: 20,
    pins: [
      { pinId: '1', label: '1', x: -40, y: 0, side: 'left' },
      { pinId: '2', label: '2', x: 40, y: 0, side: 'right' },
    ],
  },
  'rotary-encoder': {
    symbolKind: 'rotary-encoder',
    ...makeBlockPins(
      [
        { id: 'A', label: 'A' },
        { id: 'C', label: 'C', polarity: 'negative' },
        { id: 'B', label: 'B' },
      ],
      [
        { id: 'SW1', label: 'SW1' },
        { id: 'SW2', label: 'SW2' },
      ],
      60
    ),
  },
  'led-bargraph-10': {
    symbolKind: 'led-bargraph-10',
    ...makeBlockPins(
      Array.from({ length: 10 }, (_, i) => ({ id: `A${i}`, label: `A${i}`, polarity: 'positive' as const })),
      Array.from({ length: 10 }, (_, i) => ({ id: `K${i}`, label: `K${i}`, polarity: 'negative' as const })),
      60
    ),
  },
  'relay-ssr': {
    symbolKind: 'relay-ssr',
    halfW: 60,
    halfH: 40,
    pins: [
      { pinId: 'IN+', label: 'IN+', x: -60, y: -20, side: 'left', polarity: 'positive' },
      { pinId: 'IN-', label: 'IN-', x: -60, y: 20, side: 'left', polarity: 'negative' },
      { pinId: 'LOAD1', label: 'L1', x: 60, y: -20, side: 'right' },
      { pinId: 'LOAD2', label: 'L2', x: 60, y: 20, side: 'right' },
    ],
  },
  'conn-sma-rf': {
    symbolKind: 'conn-sma-rf',
    halfW: 40,
    halfH: 40,
    pins: [
      { pinId: 'RF', label: 'RF', x: 40, y: 0, side: 'right', polarity: 'positive' },
      { pinId: 'GND1', label: 'GND', x: 0, y: 40, side: 'bottom', polarity: 'negative' },
      { pinId: 'GND2', label: 'SHLD', x: -40, y: 20, side: 'left', polarity: 'negative' },
    ],
  },
  'sensor-lm35': {
    symbolKind: 'sensor-lm35',
    ...makeBlockPins(
      [
        { id: 'VCC', label: 'VCC', polarity: 'positive' },
        { id: 'GND', label: 'GND', polarity: 'negative' },
      ],
      [{ id: 'VOUT', label: 'VOUT', polarity: 'positive' }],
      60
    ),
  },
  'sensor-hall': {
    symbolKind: 'sensor-hall',
    ...makeBlockPins(
      [
        { id: 'VCC', label: 'VCC', polarity: 'positive' },
        { id: 'GND', label: 'GND', polarity: 'negative' },
      ],
      [{ id: 'OUT', label: 'OUT' }],
      60
    ),
  },
  'peltier-tec': {
    symbolKind: 'peltier-tec',
    halfW: 40,
    halfH: 40,
    pins: [
      { pinId: '+', label: '+', x: -40, y: -20, side: 'left', polarity: 'positive' },
      { pinId: '-', label: '-', x: -40, y: 20, side: 'left', polarity: 'negative' },
    ],
  },
  'solar-cell': {
    symbolKind: 'solar-cell',
    halfW: 40,
    halfH: 40,
    pins: [
      { pinId: '+', label: '+', x: 40, y: -20, side: 'right', polarity: 'positive' },
      { pinId: '-', label: '-', x: 40, y: 20, side: 'right', polarity: 'negative' },
    ],
  },
  'relay-spdt-5p': {
    symbolKind: 'relay-spdt-5p',
    halfW: 60,
    halfH: 40,
    pins: [
      { pinId: 'COIL1', label: 'C1', x: -60, y: -20, side: 'left', polarity: 'positive' },
      { pinId: 'COIL2', label: 'C2', x: -60, y: 20, side: 'left', polarity: 'negative' },
      { pinId: 'COM', label: 'COM', x: 60, y: 0, side: 'right' },
      { pinId: 'NO', label: 'NO', x: 60, y: -40, side: 'right' },
      { pinId: 'NC', label: 'NC', x: 60, y: 40, side: 'right' },
    ],
  },
  'terminal-2p': {
    symbolKind: 'terminal-2p',
    halfW: 40,
    halfH: 40,
    pins: [
      { pinId: '1', label: '1', x: 40, y: -20, side: 'right' },
      { pinId: '2', label: '2', x: 40, y: 20, side: 'right' },
    ],
  },
  'antenna-monopole': {
    symbolKind: 'antenna-monopole',
    halfW: 40,
    halfH: 40,
    pins: [
      { pinId: 'SIG', label: 'RF', x: -40, y: 0, side: 'left', polarity: 'positive' },
      { pinId: 'GND', label: 'GND', x: 0, y: 40, side: 'bottom', polarity: 'negative' },
    ],
  },
  'antenna-loop': {
    symbolKind: 'antenna-loop',
    halfW: 40,
    halfH: 40,
    pins: [
      { pinId: 'A', label: 'A', x: -40, y: -20, side: 'left' },
      { pinId: 'TAP', label: 'TAP', x: 40, y: 0, side: 'right' },
      { pinId: 'B', label: 'B', x: -40, y: 20, side: 'left' },
    ],
  },
  'antenna-dipole': {
    symbolKind: 'antenna-dipole',
    halfW: 40,
    halfH: 40,
    pins: [
      { pinId: 'FEED_A', label: 'FA', x: -40, y: -20, side: 'left', polarity: 'positive' },
      { pinId: 'FEED_B', label: 'FB', x: -40, y: 20, side: 'left', polarity: 'negative' },
    ],
  },
  'antenna-patch': {
    symbolKind: 'antenna-patch',
    halfW: 40,
    halfH: 40,
    pins: [
      { pinId: 'SIG', label: 'RF', x: -40, y: 0, side: 'left', polarity: 'positive' },
      { pinId: 'GND', label: 'GND', x: 0, y: 40, side: 'bottom', polarity: 'negative' },
    ],
  },
};

/**
 * Real-world physical package pinout overrides for 2D Physical Mode (`visualMode === 'physical'`).
 * Radial capacitors, LEDs, RGB LEDs, BJTs (TO-92), MOSFETs/regulators/SCR/TRIAC/IGBT (TO-220),
 * potentiometers, drum/toroid inductors, LDR/NTC sensors, buzzers, crystals, and V DC packs
 * have their leads exiting cleanly at the real physical side (mostly BOTTOM, or TOP for 9V 6F22),
 * while axial resistors/diodes/fuses/RF-chokes keep authentic left/right leads and single op-amps
 * use a genuine DIP-8 dual-in-line left/right pinout. All coordinates stay strictly on the 20px grid.
 */
function resolvePhysicalSymbolDef(
  catalogId: string,
  ieeeDef: SchematicSymbolDefinition
): SchematicSymbolDefinition {
  const kind = ieeeDef.symbolKind;

  if (catalogId === 'battery-box-dc') {
    return {
      symbolKind: kind,
      halfW: 24,
      halfH: 40,
      pins: [
        { pinId: '+', label: '+', x: -20, y: 40, side: 'bottom', polarity: 'positive' },
        { pinId: '-', label: '−', x: 20, y: 40, side: 'bottom', polarity: 'negative' },
      ],
    };
  }
  if (catalogId === 'battery-9v-6f22') {
    return {
      symbolKind: kind,
      halfW: 24,
      halfH: 40,
      pins: [
        { pinId: '+', label: '+', x: -20, y: -40, side: 'top', polarity: 'positive' },
        { pinId: '-', label: '−', x: 20, y: -40, side: 'top', polarity: 'negative' },
      ],
    };
  }
  if (catalogId === 'reg-lm317t') {
    return {
      symbolKind: kind,
      halfW: 26,
      halfH: 40,
      pins: [
        { pinId: 'ADJ', label: 'ADJ', x: -20, y: 40, side: 'bottom' },
        { pinId: 'OUT', label: 'OUT', x: 0, y: 40, side: 'bottom', polarity: 'positive' },
        { pinId: 'IN', label: 'IN', x: 20, y: 40, side: 'bottom', polarity: 'positive' },
      ],
    };
  }

  switch (kind) {
    case 'capacitor':
    case 'cap-trimmer':
      return {
        symbolKind: kind,
        halfW: 20,
        halfH: 22,
        pins: [
          { pinId: '1', label: '1', x: -20, y: 20, side: 'bottom' },
          { pinId: '2', label: '2', x: 20, y: 20, side: 'bottom' },
        ],
      };

    case 'capacitor-polarized':
      return {
        symbolKind: kind,
        halfW: 20,
        halfH: 24,
        pins: [
          { pinId: '1', label: '+', x: -20, y: 20, side: 'bottom', polarity: 'positive' },
          { pinId: '2', label: '−', x: 20, y: 20, side: 'bottom', polarity: 'negative' },
        ],
      };

    case 'inductor': {
      // Axial green RF chokes keep authentic left/right leads; radial drum & toroid inductors stand upright with 2 bottom leads!
      const isAxial = catalogId.includes('axial') || catalogId.includes('rf-choke');
      if (isAxial) return ieeeDef;
      return {
        symbolKind: kind,
        halfW: 20,
        halfH: 24,
        pins: [
          { pinId: '1', label: '1', x: -20, y: 20, side: 'bottom' },
          { pinId: '2', label: '2', x: 20, y: 20, side: 'bottom' },
        ],
      };
    }

    case 'led':
      return {
        symbolKind: kind,
        halfW: 20,
        halfH: 22,
        pins: [
          { pinId: '1', label: '+', x: -20, y: 20, side: 'bottom', polarity: 'positive' },
          { pinId: '2', label: '−', x: 20, y: 20, side: 'bottom', polarity: 'negative' },
        ],
      };

    case 'led-rgb':
      return {
        symbolKind: kind,
        halfW: 40,
        halfH: 26,
        pins: [
          { pinId: 'R', label: 'R', x: -40, y: 20, side: 'bottom', polarity: 'positive' },
          { pinId: 'GND', label: 'K', x: -20, y: 20, side: 'bottom', polarity: 'negative' },
          { pinId: 'G', label: 'G', x: 20, y: 20, side: 'bottom', polarity: 'positive' },
          { pinId: 'B', label: 'B', x: 40, y: 20, side: 'bottom', polarity: 'positive' },
        ],
      };

    case 'bjt-npn':
    case 'bjt-pnp':
      return {
        symbolKind: kind,
        halfW: 24,
        halfH: 24,
        pins: [
          { pinId: 'E', label: 'E', x: -20, y: 20, side: 'bottom' },
          { pinId: 'B', label: 'B', x: 0, y: 20, side: 'bottom' },
          { pinId: 'C', label: 'C', x: 20, y: 20, side: 'bottom' },
        ],
      };

    case 'mosfet-n':
    case 'mosfet-p':
      return {
        symbolKind: kind,
        halfW: 26,
        halfH: 40,
        pins: [
          { pinId: 'G', label: 'G', x: -20, y: 40, side: 'bottom' },
          { pinId: 'D', label: 'D', x: 0, y: 40, side: 'bottom' },
          { pinId: 'S', label: 'S', x: 20, y: 40, side: 'bottom' },
        ],
      };

    case 'reg-lm7805':
      return {
        symbolKind: kind,
        halfW: 26,
        halfH: 40,
        pins: [
          { pinId: 'IN', label: 'IN', x: -20, y: 40, side: 'bottom', polarity: 'positive' },
          { pinId: 'GND', label: 'GND', x: 0, y: 40, side: 'bottom', polarity: 'negative' },
          { pinId: 'OUT', label: 'OUT', x: 20, y: 40, side: 'bottom', polarity: 'positive' },
        ],
      };

    case 'scr-thyristor':
      return {
        symbolKind: kind,
        halfW: 26,
        halfH: 40,
        pins: [
          { pinId: 'K', label: 'K', x: -20, y: 40, side: 'bottom', polarity: 'negative' },
          { pinId: 'A', label: 'A', x: 0, y: 40, side: 'bottom', polarity: 'positive' },
          { pinId: 'G', label: 'G', x: 20, y: 40, side: 'bottom' },
        ],
      };

    case 'triac-power':
      return {
        symbolKind: kind,
        halfW: 26,
        halfH: 40,
        pins: [
          { pinId: 'MT1', label: 'MT1', x: -20, y: 40, side: 'bottom' },
          { pinId: 'MT2', label: 'MT2', x: 0, y: 40, side: 'bottom' },
          { pinId: 'G', label: 'G', x: 20, y: 40, side: 'bottom' },
        ],
      };

    case 'igbt-power':
      return {
        symbolKind: kind,
        halfW: 26,
        halfH: 40,
        pins: [
          { pinId: 'G', label: 'G', x: -20, y: 40, side: 'bottom' },
          { pinId: 'C', label: 'C', x: 0, y: 40, side: 'bottom', polarity: 'positive' },
          { pinId: 'E', label: 'E', x: 20, y: 40, side: 'bottom', polarity: 'negative' },
        ],
      };

    case 'diode-tl431':
      return {
        symbolKind: kind,
        halfW: 24,
        halfH: 24,
        pins: [
          { pinId: 'REF', label: 'REF', x: -20, y: 20, side: 'bottom' },
          { pinId: 'A', label: 'A', x: 0, y: 20, side: 'bottom', polarity: 'negative' },
          { pinId: 'K', label: 'K', x: 20, y: 20, side: 'bottom', polarity: 'positive' },
        ],
      };

    case 'potentiometer':
      return {
        symbolKind: kind,
        halfW: 24,
        halfH: 24,
        pins: [
          { pinId: '1', label: '1', x: -20, y: 20, side: 'bottom' },
          { pinId: 'W', label: 'W', x: 0, y: 20, side: 'bottom' },
          { pinId: '3', label: '3', x: 20, y: 20, side: 'bottom' },
        ],
      };

    case 'switch-spdt':
      return {
        symbolKind: kind,
        halfW: 24,
        halfH: 22,
        pins: [
          { pinId: '1', label: '1', x: -20, y: 20, side: 'bottom' },
          { pinId: 'COM', label: 'COM', x: 0, y: 20, side: 'bottom' },
          { pinId: '2', label: '2', x: 20, y: 20, side: 'bottom' },
        ],
      };

    case 'sensor-ldr':
    case 'sensor-ntc':
    case 'crystal-hc49s':
      return {
        symbolKind: kind,
        halfW: 20,
        halfH: 22,
        pins: [
          { pinId: '1', label: '1', x: -20, y: 20, side: 'bottom' },
          { pinId: '2', label: '2', x: 20, y: 20, side: 'bottom' },
        ],
      };

    case 'buzzer-5v':
      return {
        symbolKind: kind,
        halfW: 24,
        halfH: 24,
        pins: [
          { pinId: 'VCC', label: '+', x: -20, y: 20, side: 'bottom', polarity: 'positive' },
          { pinId: 'IO', label: 'IO', x: 0, y: 20, side: 'bottom' },
          { pinId: 'GND', label: '−', x: 20, y: 20, side: 'bottom', polarity: 'negative' },
        ],
      };

    case 'opamp':
      // Genuine DIP-8 physical chip layout: left side (2:IN-, 3:IN+, 4:V-), right side (7:V+, 6:OUT)
      return {
        symbolKind: kind,
        halfW: 40,
        halfH: 36,
        pins: [
          { pinId: '2', label: 'IN−', x: -40, y: -20, side: 'left', polarity: 'negative' },
          { pinId: '3', label: 'IN+', x: -40, y: 0, side: 'left', polarity: 'positive' },
          { pinId: '4', label: 'V−', x: -40, y: 20, side: 'left', polarity: 'negative' },
          { pinId: '7', label: 'V+', x: 40, y: -20, side: 'right', polarity: 'positive' },
          { pinId: '6', label: 'OUT', x: 40, y: 0, side: 'right' },
        ],
      };

    case 'dc-psu':
      return {
        symbolKind: kind,
        halfW: 28,
        halfH: 40,
        pins: [
          { pinId: '+', label: '+', x: -20, y: 40, side: 'bottom', polarity: 'positive' },
          { pinId: '-', label: '−', x: 20, y: 40, side: 'bottom', polarity: 'negative' },
        ],
      };

    case 'ac-source':
      return {
        symbolKind: kind,
        halfW: 28,
        halfH: 40,
        pins: [
          { pinId: 'L', label: 'L', x: -20, y: 40, side: 'bottom', polarity: 'positive' },
          { pinId: 'N', label: 'N', x: 20, y: 40, side: 'bottom', polarity: 'negative' },
        ],
      };

    default:
      return ieeeDef;
  }
}

export function getSchematicSymbolDef(
  catalogId: string,
  visualMode: SchematicVisualMode = 'ieee'
): SchematicSymbolDefinition {
  const resolveFinal = (ieeeDef: SchematicSymbolDefinition) =>
    visualMode === 'physical' ? resolvePhysicalSymbolDef(catalogId, ieeeDef) : ieeeDef;

  if (isBlackBoxCatalogId(catalogId)) {
    const def = getBlackBoxDefinition(catalogId);
    if (def) {
      const leftPins: Array<{ id: string; label?: string; polarity?: 'positive' | 'negative' | 'neutral' }> = [];
      const rightPins: Array<{ id: string; label?: string; polarity?: 'positive' | 'negative' | 'neutral' }> = [];
      const sorted = [...def.pins].sort((a, b) => a.pinNumber - b.pinNumber);
      for (const p of sorted) {
        if (p.label === 'NC' && p.id.startsWith('NC')) continue;
        if (p.dir === 'vcc') {
          leftPins.unshift({ id: p.id, label: p.label, polarity: 'positive' });
        } else if (p.dir === 'gnd') {
          leftPins.push({ id: p.id, label: p.label, polarity: 'negative' });
        } else if (p.dir === 'in') {
          leftPins.push({ id: p.id, label: p.label });
        } else if (p.dir === 'out') {
          rightPins.push({ id: p.id, label: p.label });
        } else {
          // bidir (e.g. D0..D7 bus pins) go cleanly on the right side for signal-flow clarity
          rightPins.push({ id: p.id, label: p.label });
        }
      }
      if (leftPins.length === 0) leftPins.push({ id: 'VCC', polarity: 'positive' });
      if (rightPins.length === 0) rightPins.push({ id: 'OUT' });
      const halfW = def.pins.length >= 20 ? 100 : 80;
      return {
        symbolKind: 'blackbox-ic',
        ...makeBlockPins(leftPins, rightPins, halfW),
      };
    }
  }
  if (catalogId === 'reg-lm317t') {
    return resolveFinal({
      symbolKind: 'reg-lm7805',
      halfW: 60,
      halfH: 40,
      pins: [
        { pinId: 'IN', label: 'IN', x: -60, y: 0, side: 'left', polarity: 'positive' },
        { pinId: 'OUT', label: 'OUT', x: 60, y: 0, side: 'right', polarity: 'positive' },
        { pinId: 'ADJ', label: 'ADJ', x: 0, y: 40, side: 'bottom' },
      ],
    });
  }
  if (DUAL_OPAMP_CATALOG_IDS.has(catalogId) || catalogId === 'ic-lm393') {
    return {
      symbolKind: 'generic-ic',
      ...makeBlockPins(
        [
          { id: '8', label: 'V+', polarity: 'positive' },
          { id: '3', label: '1IN+' },
          { id: '2', label: '1IN-' },
          { id: '5', label: '2IN+' },
          { id: '6', label: '2IN-' },
          { id: '4', label: 'V-', polarity: 'negative' },
        ],
        [
          { id: '1', label: '1OUT' },
          { id: '7', label: '2OUT' },
        ],
        80
      ),
    };
  }
  if (QUAD_OPAMP_CATALOG_IDS.has(catalogId)) {
    return {
      symbolKind: 'generic-ic',
      ...makeBlockPins(
        [
          { id: '4', label: 'V+', polarity: 'positive' },
          { id: '3', label: '1IN+' },
          { id: '2', label: '1IN-' },
          { id: '5', label: '2IN+' },
          { id: '6', label: '2IN-' },
          { id: '10', label: '3IN+' },
          { id: '9', label: '3IN-' },
          { id: '12', label: '4IN+' },
          { id: '13', label: '4IN-' },
          { id: '11', label: 'V-', polarity: 'negative' },
        ],
        [
          { id: '1', label: '1OUT' },
          { id: '7', label: '2OUT' },
          { id: '8', label: '3OUT' },
          { id: '14', label: '4OUT' },
        ],
        80
      ),
    };
  }
  if (catalogId === 'ic-ina128') {
    return {
      symbolKind: 'generic-ic',
      ...makeBlockPins(
        [
          { id: '7', label: 'V+', polarity: 'positive' },
          { id: '3', label: 'IN+' },
          { id: '2', label: 'IN-' },
          { id: '1', label: 'RG1' },
          { id: '8', label: 'RG2' },
          { id: '5', label: 'REF' },
          { id: '4', label: 'V-', polarity: 'negative' },
        ],
        [{ id: '6', label: 'OUT' }],
        80
      ),
    };
  }
  const kind = resolveSchematicSymbolKind(catalogId);
  return resolveFinal(SYMBOL_DEFS[kind]);
}

function rotatePoint(x: number, y: number, deg: 0 | 90 | 180 | 270): [number, number] {
  switch (deg) {
    case 90:
      return [-y, x];
    case 180:
      return [-x, -y];
    case 270:
      return [y, -x];
    default:
      return [x, y];
  }
}

function rotateSide(side: SchematicPinSide, deg: 0 | 90 | 180 | 270): SchematicPinSide {
  const order: SchematicPinSide[] = ['right', 'bottom', 'left', 'top'];
  const idx = order.indexOf(side);
  const steps = Math.round(deg / 90) % 4;
  return order[(idx + steps + 4) % 4];
}

/**
 * Compute world SVG coordinates `(x, y)` (snapped to 20px grid) and outward side
 * of any pin on a rotated `SchematicSymbolNode`.
 */
export function getSchematicPinWorldPos(
  node: Pick<SchematicSymbolNode, 'catalogId' | 'x' | 'y' | 'rotationDeg' | 'mirrored'>,
  pinId: string,
  visualMode: SchematicVisualMode = 'ieee'
): { x: number; y: number; side: SchematicPinSide; spec: SchematicPinSpec } | null {
  const def = getSchematicSymbolDef(node.catalogId, visualMode);
  const spec = def.pins.find((p) => p.pinId === pinId);
  if (!spec) return null;
  const localX = node.mirrored ? -spec.x : spec.x;
  const localSide: SchematicPinSide = node.mirrored
    ? spec.side === 'left'
      ? 'right'
      : spec.side === 'right'
        ? 'left'
        : spec.side
    : spec.side;
  const [rx, ry] = rotatePoint(localX, spec.y, node.rotationDeg);
  return {
    x: snapToSchematicGrid(node.x + rx),
    y: snapToSchematicGrid(node.y + ry),
    side: rotateSide(localSide, node.rotationDeg),
    spec,
  };
}

/** Get world-space rotated bounding box of a schematic symbol node */
export function getSchematicNodeBounds(
  node: Pick<SchematicSymbolNode, 'catalogId' | 'x' | 'y' | 'rotationDeg'>,
  visualMode: SchematicVisualMode = 'ieee'
): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  width: number;
  height: number;
} {
  const def = getSchematicSymbolDef(node.catalogId, visualMode);
  const swapped = node.rotationDeg === 90 || node.rotationDeg === 270;
  const hw = swapped ? def.halfH : def.halfW;
  const hh = swapped ? def.halfW : def.halfH;
  return {
    minX: node.x - hw,
    maxX: node.x + hw,
    minY: node.y - hh,
    maxY: node.y + hh,
    width: hw * 2,
    height: hh * 2,
  };
}

/** Curated categorized palette items for the 2D Schematic Studio CAD sidebar */
export const SCHEMATIC_PALETTE_ITEMS: readonly SchematicPaletteItem[] = [
  // Sources & Ground
  {
    catalogId: VIRTUAL_SCHEMATIC_IDS.DC_PSU,
    group: 'sources',
    nameFa: 'منبع تغذیه DC (MATRIX)',
    nameEn: 'DC Voltage Source (5V)',
    defaultValue: '5 V',
    defaultNumericValue: 5,
    designatorPrefix: 'V',
    sourceKind: 'dc-psu',
    voltageV: 5,
  },
  {
    catalogId: VIRTUAL_SCHEMATIC_IDS.AC_SOURCE,
    group: 'sources',
    nameFa: 'منبع متناوب AC (APS)',
    nameEn: 'AC Sine Source (5 Vrms)',
    defaultValue: '5 Vrms / 1 kHz',
    defaultNumericValue: 5,
    designatorPrefix: 'VAC',
    sourceKind: 'ac-source',
    voltageV: 5,
    freqHz: 1000,
    waveform: 'sine',
  },
  {
    catalogId: VIRTUAL_SCHEMATIC_IDS.GND,
    group: 'sources',
    nameFa: 'زمین مدار (GND)',
    nameEn: 'Ground Reference (GND)',
    defaultValue: '0 V',
    designatorPrefix: 'GND',
    sourceKind: 'gnd',
  },
  {
    catalogId: VIRTUAL_SCHEMATIC_IDS.RIGOL_PROBE,
    group: 'sources',
    nameFa: 'پراب اسیلوسکوپ RIGOL',
    nameEn: 'RIGOL CH1 Scope Probe',
    defaultValue: 'CH1',
    designatorPrefix: 'PRB',
    sourceKind: 'rigol-probe',
  },
  {
    catalogId: VIRTUAL_SCHEMATIC_IDS.DMM,
    group: 'sources',
    nameFa: 'مولتی‌متر دیجیتال (DMM)',
    nameEn: 'Digital Multimeter (DMM)',
    defaultValue: 'DCV',
    designatorPrefix: 'DMM',
    sourceKind: 'dmm',
  },

  // Passives
  {
    catalogId: 'res-family-carbon-025w',
    group: 'passives',
    nameFa: 'مقاومت کربنی ۳۳۰ اهم',
    nameEn: 'Carbon Resistor 330 Ω',
    defaultValue: '330 Ω',
    defaultNumericValue: 330,
    designatorPrefix: 'R',
  },
  {
    catalogId: 'res-family-carbon-025w',
    group: 'passives',
    nameFa: 'مقاومت کربنی ۱ کیلواهم',
    nameEn: 'Carbon Resistor 1 kΩ',
    defaultValue: '1 kΩ',
    defaultNumericValue: 1000,
    designatorPrefix: 'R',
  },
  {
    catalogId: 'res-family-metal-025w',
    group: 'passives',
    nameFa: 'مقاومت فیلم فلزی ۱۰ کیلواهم',
    nameEn: 'Metal Film Resistor 10 kΩ',
    defaultValue: '10 kΩ',
    defaultNumericValue: 10000,
    designatorPrefix: 'R',
  },
  {
    catalogId: 'cap-family-ceramic-50v',
    group: 'passives',
    nameFa: 'خازن سرامیکی ۱۰۰nF',
    nameEn: 'Ceramic Cap 100 nF',
    defaultValue: '100 nF',
    defaultNumericValue: 100e-9,
    designatorPrefix: 'C',
  },
  {
    catalogId: 'cap-family-electrolytic-50v',
    group: 'passives',
    nameFa: 'خازن الکترولیتی ۱۰۰µF',
    nameEn: 'Electrolytic Cap 100 µF',
    defaultValue: '100 µF',
    defaultNumericValue: 100e-6,
    designatorPrefix: 'C',
  },
  {
    catalogId: 'ind-family-drum-power',
    group: 'passives',
    nameFa: 'سلف قدرت ۱ میلی‌هانری',
    nameEn: 'Power Drum Inductor 1 mH',
    defaultValue: '1 mH',
    defaultNumericValue: 1e-3,
    designatorPrefix: 'L',
  },
  {
    catalogId: 'pot-10k',
    group: 'passives',
    nameFa: 'پتانسیومتر ۱۰k',
    nameEn: 'Potentiometer 10 kΩ',
    defaultValue: '10 kΩ',
    defaultNumericValue: 10000,
    designatorPrefix: 'RV',
  },
  {
    catalogId: 'sw-tactile',
    group: 'passives',
    nameFa: 'کلید فشاری لمسی',
    nameEn: 'Tactile Push Switch',
    defaultValue: 'OPEN',
    designatorPrefix: 'SW',
  },
  {
    catalogId: 'fuse-500ma',
    group: 'passives',
    nameFa: 'فیوز ۵۰۰mA',
    nameEn: 'Glass Fuse 500 mA',
    defaultValue: '500 mA',
    defaultNumericValue: 0.5,
    designatorPrefix: 'F',
  },
  {
    catalogId: 'xfmr-12-12',
    group: 'passives',
    nameFa: 'ترانس ایزوله ۱:۱',
    nameEn: 'Isolation Transformer',
    defaultValue: '1:1 CT',
    designatorPrefix: 'T',
  },

  // Semiconductors & ICs
  {
    catalogId: 'led-red',
    group: 'semiconductors',
    nameFa: 'ال‌ای‌دی قرمز (LED)',
    nameEn: 'Red LED (5mm)',
    defaultValue: 'Red 1.9V',
    designatorPrefix: 'D',
    ledColor: 'red',
  },
  {
    catalogId: 'led-green',
    group: 'semiconductors',
    nameFa: 'ال‌ای‌دی سبز (LED)',
    nameEn: 'Green LED (5mm)',
    defaultValue: 'Green 2.1V',
    designatorPrefix: 'D',
    ledColor: 'green',
  },
  {
    catalogId: 'led-blue',
    group: 'semiconductors',
    nameFa: 'ال‌ای‌دی آبی (LED)',
    nameEn: 'Blue LED (5mm)',
    defaultValue: 'Blue 3.1V',
    designatorPrefix: 'D',
    ledColor: 'blue',
  },
  {
    catalogId: 'led-yellow',
    group: 'semiconductors',
    nameFa: 'ال‌ای‌دی زرد (LED)',
    nameEn: 'Yellow LED (5mm)',
    defaultValue: 'Yellow 2.0V',
    designatorPrefix: 'D',
    ledColor: 'yellow',
  },
  {
    catalogId: 'diode-1n4007',
    group: 'semiconductors',
    nameFa: 'دیود 1N4007',
    nameEn: 'Silicon Diode 1N4007',
    defaultValue: '1N4007',
    designatorPrefix: 'D',
  },
  {
    catalogId: 'diode-zener-5v1',
    group: 'semiconductors',
    nameFa: 'دیود زنر ۵.۱V (1N4733A)',
    nameEn: 'Zener Diode 5.1V (1N4733A)',
    defaultValue: '5.1 V',
    defaultNumericValue: 5.1,
    designatorPrefix: 'DZ',
  },
  {
    catalogId: 'diode-1n5819',
    group: 'semiconductors',
    nameFa: 'دیود شوتکی 1N5819',
    nameEn: 'Schottky Diode 1N5819',
    defaultValue: '1N5819',
    designatorPrefix: 'D',
  },
  {
    catalogId: 'diode-bridge-db107',
    group: 'semiconductors',
    nameFa: 'پل دیودی یکپارچه ۴پایه DB107',
    nameEn: 'DB107 4-Pin Bridge Rectifier',
    defaultValue: 'DB107',
    designatorPrefix: 'BR',
  },
  {
    catalogId: 'diode-tvs-smbj',
    group: 'semiconductors',
    nameFa: 'دیود محافظ سرج TVS (15V)',
    nameEn: 'P6KE15A 15V TVS Suppressor',
    defaultValue: '15V TVS',
    designatorPrefix: 'D',
  },
  {
    catalogId: 'bjt-2n2222a',
    group: 'semiconductors',
    nameFa: 'ترانزیستور NPN 2N2222A',
    nameEn: 'NPN BJT 2N2222A',
    defaultValue: '2N2222A',
    designatorPrefix: 'Q',
  },
  {
    catalogId: 'bjt-bc557b',
    group: 'semiconductors',
    nameFa: 'ترانزیستور PNP BC557B',
    nameEn: 'PNP BJT BC557B',
    defaultValue: 'BC557B',
    designatorPrefix: 'Q',
  },
  {
    catalogId: 'mosfet-irf540n',
    group: 'semiconductors',
    nameFa: 'ماسفت قدرت IRF540N',
    nameEn: 'Power MOSFET IRF540N',
    defaultValue: 'IRF540N',
    designatorPrefix: 'M',
  },
  {
    catalogId: 'mosfet-irf9540n',
    group: 'semiconductors',
    nameFa: 'ماسفت قدرت کانال P مدل IRF9540N',
    nameEn: 'P-Ch Power MOSFET IRF9540N',
    defaultValue: 'IRF9540N',
    designatorPrefix: 'M',
  },
  {
    catalogId: 'ic-lm741',
    group: 'semiconductors',
    nameFa: 'آپ‌امپ LM741',
    nameEn: 'Op-Amp LM741',
    defaultValue: 'LM741',
    designatorPrefix: 'U',
  },
  {
    catalogId: 'ic-ne555',
    group: 'semiconductors',
    nameFa: 'آی‌سی تایمر NE555',
    nameEn: 'NE555 Timer IC',
    defaultValue: 'NE555',
    designatorPrefix: 'U',
  },
  {
    catalogId: 'reg-lm7805',
    group: 'semiconductors',
    nameFa: 'رگولاتور ۵V LM7805CT',
    nameEn: 'LM7805CT +5V Regulator',
    defaultValue: '5.0 V',
    designatorPrefix: 'VR',
  },
  {
    catalogId: 'led-rgb-5mm',
    group: 'semiconductors',
    nameFa: 'ال‌ای‌دی RGB ۵mm',
    nameEn: '5mm RGB LED (CC)',
    defaultValue: 'RGB CC',
    designatorPrefix: 'LED',
  },
  {
    catalogId: 'battery-9v-6f22',
    group: 'sources',
    nameFa: 'باتری کتابی ۹V 6F22',
    nameEn: '6F22 9V Alkaline Battery',
    defaultValue: '9.0 V',
    defaultNumericValue: 9,
    designatorPrefix: 'BAT',
  },
  {
    catalogId: 'battery-box-dc',
    group: 'sources',
    nameFa: 'باکس باتری قابل‌تنظیم DC',
    nameEn: 'Adjustable DC Battery Box',
    defaultValue: '10 V',
    defaultNumericValue: 10,
    designatorPrefix: 'BAT',
  },
  {
    catalogId: 'sw-slide-spdt',
    group: 'passives',
    nameFa: 'کلید کشویی SPDT SS12D00',
    nameEn: 'SS12D00 SPDT Slide Switch',
    defaultValue: 'POS 1',
    designatorPrefix: 'SW',
  },
  {
    catalogId: 'sw-dip-4',
    group: 'passives',
    nameFa: 'دیپ‌سوئیچ ۴ بیتی DS-04',
    nameEn: 'DS-04 4-Bit DIP Switch',
    defaultValue: '0000',
    designatorPrefix: 'DIP',
  },
  {
    catalogId: 'sensor-ldr-gl5528',
    group: 'passives',
    nameFa: 'فتورزیستور GL5528 (LDR)',
    nameEn: 'GL5528 LDR Photoresistor',
    defaultValue: '100 lux',
    designatorPrefix: 'LDR',
  },
  {
    catalogId: 'sensor-ntc-mf52',
    group: 'passives',
    nameFa: 'ترمیستور MF52-103 (NTC)',
    nameEn: 'MF52-103 10k NTC',
    defaultValue: '10 kΩ',
    designatorPrefix: 'TH',
  },

  // Digital Logic Gates & MSI ICs (Proteus/PSpice IEEE Gates)
  {
    catalogId: 'ic-74hc04',
    group: 'logic',
    nameFa: 'گیت NOT (SN74HC04N)',
    nameEn: 'NOT Gate (74HC04)',
    defaultValue: '74HC04',
    designatorPrefix: 'U',
  },
  {
    catalogId: 'ic-74hc08',
    group: 'logic',
    nameFa: 'گیت AND (SN74HC08N)',
    nameEn: 'AND Gate (74HC08)',
    defaultValue: '74HC08',
    designatorPrefix: 'U',
  },
  {
    catalogId: 'ic-74hc32',
    group: 'logic',
    nameFa: 'گیت OR (SN74HC32N)',
    nameEn: 'OR Gate (74HC32)',
    defaultValue: '74HC32',
    designatorPrefix: 'U',
  },
  {
    catalogId: 'ic-74hc00',
    group: 'logic',
    nameFa: 'گیت NAND (SN74HC00N)',
    nameEn: 'NAND Gate (74HC00)',
    defaultValue: '74HC00',
    designatorPrefix: 'U',
  },
  {
    catalogId: 'ic-74hc02',
    group: 'logic',
    nameFa: 'گیت NOR (SN74HC02N)',
    nameEn: 'NOR Gate (74HC02)',
    defaultValue: '74HC02',
    designatorPrefix: 'U',
  },
  {
    catalogId: 'ic-74hc86',
    group: 'logic',
    nameFa: 'گیت XOR (SN74HC86N)',
    nameEn: 'XOR Gate (74HC86)',
    defaultValue: '74HC86',
    designatorPrefix: 'U',
  },
  {
    catalogId: 'ic-74hc266',
    group: 'logic',
    nameFa: 'گیت XNOR (CD74HC266E)',
    nameEn: 'XNOR Gate (74HC266)',
    defaultValue: '74HC266',
    designatorPrefix: 'U',
  },
  {
    catalogId: 'ic-74hc74',
    group: 'logic',
    nameFa: 'فلیپ‌فلاپ D (SN74HC74N)',
    nameEn: 'Dual D Flip-Flop (74HC74)',
    defaultValue: '74HC74',
    designatorPrefix: 'U',
  },
  {
    catalogId: 'ic-74hc90',
    group: 'logic',
    nameFa: 'شمارنده BCD (SN74HC90N)',
    nameEn: 'BCD Decade Counter (74HC90)',
    defaultValue: '74HC90',
    designatorPrefix: 'U',
  },
  {
    catalogId: 'ic-cd4511',
    group: 'logic',
    nameFa: 'دیکدر سون‌سگمنت CD4511BE',
    nameEn: 'BCD→7-Seg Decoder (CD4511)',
    defaultValue: 'CD4511',
    designatorPrefix: 'U',
  },
  {
    catalogId: 'ic-cd4026',
    group: 'logic',
    nameFa: 'شمارنده+درایور CD4026BE',
    nameEn: 'Decade Counter + 7-Seg (CD4026)',
    defaultValue: 'CD4026',
    designatorPrefix: 'U',
  },
  {
    catalogId: 'display-7seg-5161as',
    group: 'logic',
    nameFa: 'نمایشگر سون‌سگمنت 5161AS',
    nameEn: '5161AS 7-Segment Display',
    defaultValue: '5161AS',
    designatorPrefix: 'DISP',
  },
  {
    catalogId: 'display-7seg-bcd4',
    group: 'logic',
    nameFa: 'نمایشگر ۴-پایه BCD سون‌سگمنت',
    nameEn: '4-Pin BCD 7-Segment Display',
    defaultValue: 'BCD4-7SEG',
    designatorPrefix: 'HEX',
  },
  {
    catalogId: 'motor-dc-fa130',
    group: 'iot',
    nameFa: 'موتور DC ۶V (FA-130)',
    nameEn: 'FA-130 6V DC Motor',
    defaultValue: '6V DC',
    designatorPrefix: 'MOT',
  },
  {
    catalogId: 'motor-dc-tt-gearbox',
    group: 'iot',
    nameFa: 'موتور گیربکس‌دار TT (۱:۴۸)',
    nameEn: 'TT 1:48 Geared Motor (6V)',
    defaultValue: '6V 200RPM',
    designatorPrefix: 'MOT',
  },
  {
    catalogId: 'motor-stepper-28byj48',
    group: 'iot',
    nameFa: 'استپر موتور 28BYJ-48 (۵V)',
    nameEn: '28BYJ-48 5V 4-Phase Stepper',
    defaultValue: '5V 4-Phase',
    designatorPrefix: 'STP',
  },
  {
    catalogId: 'motor-bldc-fan-12v',
    group: 'iot',
    nameFa: 'فن خنک‌کننده ۱۲V BLDC (۴۰×۴۰mm)',
    nameEn: '12V 40×40 BLDC Cooling Fan',
    defaultValue: '12V 0.18A',
    designatorPrefix: 'FAN',
  },
  {
    catalogId: 'fan-mini-2010-5v',
    group: 'iot',
    nameFa: 'فن مینی ۵V ترانزیستوری (۲۰×۲۰mm)',
    nameEn: '5V 20×20 Micro Cooling Fan',
    defaultValue: '5V 0.12A',
    designatorPrefix: 'FAN',
  },
  {
    catalogId: 'fan-mini-3010-5v',
    group: 'iot',
    nameFa: 'فن کوچک ۵V قدرت (۳۰×۳۰mm)',
    nameEn: '5V 30×30 Mini Cooling Fan',
    defaultValue: '5V 0.17A',
    designatorPrefix: 'FAN',
  },

  // Microcontrollers & IoT
  {
    catalogId: 'arduino-uno-r3',
    group: 'iot',
    nameFa: 'آردوینو Uno R3',
    nameEn: 'Arduino Uno R3',
    defaultValue: 'ATmega328P',
    designatorPrefix: 'MCU',
  },
  {
    catalogId: 'esp32-devkit-v1',
    group: 'iot',
    nameFa: 'برد ESP32 DevKit V1',
    nameEn: 'ESP32 DevKit V1',
    defaultValue: 'ESP32 3.3V',
    designatorPrefix: 'ESP',
  },
  {
    catalogId: 'sensor-hcsr04',
    group: 'iot',
    nameFa: 'سنسور اولتراسونیک HC-SR04',
    nameEn: 'HC-SR04 Ultrasonic',
    defaultValue: '35 cm',
    designatorPrefix: 'SONAR',
  },
  {
    catalogId: 'sensor-dht22',
    group: 'iot',
    nameFa: 'سنسور دما و رطوبت DHT22',
    nameEn: 'DHT22 Temp/Humidity',
    defaultValue: '24.5°C',
    designatorPrefix: 'SEN',
  },
  {
    catalogId: 'sensor-pir-hcsr501',
    group: 'iot',
    nameFa: 'سنسور حرکت PIR',
    nameEn: 'PIR HC-SR501',
    defaultValue: 'PIR',
    designatorPrefix: 'PIR',
  },
  {
    catalogId: 'sensor-soil-moisture',
    group: 'iot',
    nameFa: 'سنسور رطوبت خاک',
    nameEn: 'Soil Moisture Sensor',
    defaultValue: '42%',
    designatorPrefix: 'MOIST',
  },
  {
    catalogId: 'rfid-rc522',
    group: 'iot',
    nameFa: 'کارت‌خوان RFID RC522',
    nameEn: 'RFID RC522 Reader',
    defaultValue: '13.56MHz',
    designatorPrefix: 'RF',
  },
  {
    catalogId: 'lcd-16x4-green',
    group: 'iot',
    nameFa: 'نمایشگر LCD 16×4 سبز',
    nameEn: 'LCD 16×4 Green',
    defaultValue: '16×4 LCD',
    designatorPrefix: 'LCD',
  },
  {
    catalogId: 'oled-096-i2c',
    group: 'iot',
    nameFa: 'نمایشگر OLED 0.96" I2C',
    nameEn: 'OLED 0.96" I2C',
    defaultValue: 'SSD1306',
    designatorPrefix: 'OLED',
  },
  {
    catalogId: 'actuator-servo-sg90',
    group: 'iot',
    nameFa: 'سروو موتور SG90',
    nameEn: 'SG90 Micro Servo',
    defaultValue: 'SG90',
    designatorPrefix: 'SRV',
  },
  {
    catalogId: 'module-relay-1ch',
    group: 'iot',
    nameFa: 'رله ۱ کاناله ۵V',
    nameEn: '1-Ch 5V SPDT Relay',
    defaultValue: '5V SPDT',
    designatorPrefix: 'K',
  },
  {
    catalogId: 'actuator-buzzer-5v',
    group: 'iot',
    nameFa: 'بازر فعال ۵V',
    nameEn: '5V Active Buzzer',
    defaultValue: '2.4 kHz',
    designatorPrefix: 'BZ',
  },
];
