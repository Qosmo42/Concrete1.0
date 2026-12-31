/**
 * CircuitLoft — Phase 34 Real Physical Through-Hole PCB Footprints Library
 *
 * Maps every CircuitLoft catalog component (classic, Phase 14 CMOS/displays/regulators,
 * Phase 20 real-datasheet & parametric families, IoT/MCU modules, BlackBox DIP ICs,
 * and virtual power headers) to authentic millimeter-accurate through-hole footprints
 * aligned strictly to the 1.27 mm half-pitch grid for zero-offset 2-layer routing.
 */

import { getCatalogDevice, isAntennaCatalogId, isPhase53OrAntennaCatalogId, type CatalogDevice } from '../catalog';
import type { PortSpec } from '../contracts';
import type { PlacedComponent } from '../types';
import {
  PCB_GRID_MM,
  roundMm,
  snapMmToGrid,
  type PcbConnectorKind,
  type PcbFootprint,
  type PcbPad,
} from './types';

const PITCH_MM = 2.54;

/** Return true if a catalog component belongs on a physical PCB (excludes breadboards, bench instruments, scene objects) */
export function isPcbEligibleComponent(catalogId: string): boolean {
  const dev = getCatalogDevice(catalogId);
  if (!dev) return false;
  if (
    dev.category === 'structure' ||
    dev.category === 'instruments' ||
    dev.category === 'scene-objects'
  ) {
    return false;
  }
  if (
    dev.placementMode === 'bench-module' ||
    dev.placementMode === 'instrument' ||
    dev.placementMode === 'scene-object' ||
    dev.pins.length === 0
  ) {
    return false;
  }
  return true;
}

interface FootprintGeometrySpec {
  widthMm: number;
  heightMm: number;
  courtyardPadMm: number;
  heightTier: 1 | 2 | 3 | 4 | 5;
  isPolarized: boolean;
  isTwoPinAxial: boolean;
  packageName: string;
  /** Optional Phase 37 bare PCB overrides (replaces oversized breadboard/breakout GLBs on manufactured PCBs) */
  glbPathOverride?: string;
  pcbConnectorKind?: PcbConnectorKind;
  partNumberOverride?: string;
  valueOverride?: string;
  polarityNoteFa: string;
  polarityNoteEn: string;
  pads: Array<{
    pinId: string;
    pinName: string;
    localXMm: number;
    localYMm: number;
    drillMm: number;
    diameterMm: number;
    shape: 'circle' | 'rect' | 'oval';
    /** Optional explicit resolved netId (used by multi-pin remappings like Arduino Uno -> ATmega328P-PU) */
    resolvedNetId?: string | null;
  }>;
}

function isZenerCatalogId(id: string): boolean {
  return id.includes('zener') || id.includes('1n4733') || id.includes('1n4728') || id.includes('1n4742');
}

function isElectrolyticCap(dev: CatalogDevice): boolean {
  return (
    dev.id.includes('cap-elec') ||
    dev.id.includes('cap-family-electrolytic') ||
    dev.schematicSymbolId === 'capacitor-polarized' ||
    dev.physicalPreviewId === 'cap-electrolytic'
  );
}

function isAxialInductor(dev: CatalogDevice): boolean {
  return (
    dev.category === 'inductors' &&
    (dev.id.includes('axial') || dev.physicalPreviewId === 'inductor-axial')
  );
}

function isDipIc(dev: CatalogDevice): boolean {
  if (
    isSevenSegDisplay(dev) ||
    isSwitchDevice(dev) ||
    isTo92Package(dev) ||
    dev.id === 'res-array-sip8-10k' ||
    dev.id === 'xtal-16mhz'
  ) {
    return false;
  }
  const pkg = dev.packageName.toUpperCase();
  return (
    pkg.startsWith('DIP-') ||
    pkg.startsWith('DIP8') ||
    pkg.startsWith('DIP14') ||
    pkg.startsWith('DIP16') ||
    pkg.startsWith('DIP20') ||
    dev.category === 'ics' ||
    dev.category === 'logic' ||
    dev.category === 'blackbox'
  );
}

function isTo220Package(dev: CatalogDevice): boolean {
  const pkg = dev.packageName.toUpperCase();
  return (
    pkg.includes('TO-220') ||
    pkg.includes('TO220') ||
    pkg.includes('TO-126') ||
    pkg.includes('TO126') ||
    dev.id.startsWith('reg-lm78') ||
    dev.id.startsWith('reg-lm317') ||
    dev.id.includes('irf') ||
    dev.id.includes('irlz') ||
    dev.id.includes('tip31') ||
    dev.id.includes('tip120') ||
    dev.id.includes('bd139') ||
    dev.id.includes('bd140')
  );
}

function isTo92Package(dev: CatalogDevice): boolean {
  const pkg = dev.packageName.toUpperCase();
  return pkg.includes('TO-92') || pkg.includes('TO92');
}

function isLedDevice(dev: CatalogDevice): boolean {
  return dev.id.startsWith('led-') || dev.schematicSymbolId === 'led' || dev.schematicSymbolId === 'led-rgb';
}

function isSevenSegDisplay(dev: CatalogDevice): boolean {
  return dev.id.startsWith('display-7seg') || dev.schematicSymbolId === 'display-7seg';
}

function isFuseDevice(dev: CatalogDevice): boolean {
  return dev.id.startsWith('fuse-') || dev.schematicSymbolId === 'fuse';
}

function isPotentiometer(dev: CatalogDevice): boolean {
  return dev.id.startsWith('pot-') || dev.schematicSymbolId === 'potentiometer';
}

function isSwitchDevice(dev: CatalogDevice): boolean {
  return (
    dev.id.startsWith('sw-') ||
    dev.schematicSymbolId === 'switch-tactile' ||
    dev.schematicSymbolId === 'switch-spdt' ||
    dev.schematicSymbolId === 'switch-dip4'
  );
}

function isOpticalOrThermalSensor(dev: CatalogDevice): boolean {
  return (
    dev.id.includes('ldr') ||
    dev.id.includes('ntc') ||
    dev.schematicSymbolId === 'sensor-ldr' ||
    dev.schematicSymbolId === 'sensor-ntc'
  );
}

function isBatteryOrMotor(dev: CatalogDevice): boolean {
  return (
    dev.id.startsWith('battery-') ||
    dev.id.startsWith('motor-') ||
    dev.id.startsWith('fan-mini-') ||
    dev.schematicSymbolId === 'battery-9v' ||
    dev.schematicSymbolId === 'motor-dc' ||
    dev.schematicSymbolId === 'motor-bldc-fan'
  );
}

function buildCenteredRigidPads(
  pins: PortSpec[],
  drillMm: number,
  diameterMm: number,
  firstPadRect: boolean
): FootprintGeometrySpec['pads'] {
  const hasOffsets = pins.some(
    (p) => typeof p.pinOffsetCols === 'number' || typeof p.pinOffsetRows === 'number'
  );
  if (!hasOffsets) {
    // Arrange pins in 1 or 2 tidy 2.54 mm rows centered cleanly on 1.27 mm grid
    const count = pins.length;
    if (count <= 8) {
      const halfSpan = ((count - 1) * PITCH_MM) / 2;
      return pins.map((pin, idx) => ({
        pinId: pin.id,
        pinName: pin.shortLabel || pin.name,
        localXMm: snapMmToGrid(idx * PITCH_MM - halfSpan, PCB_GRID_MM),
        localYMm: 0,
        drillMm,
        diameterMm,
        shape: firstPadRect && idx === 0 ? 'rect' : 'circle',
      }));
    }
    const perRow = Math.ceil(count / 2);
    const halfX = ((perRow - 1) * PITCH_MM) / 2;
    const rowY = count >= 24 ? 11.43 : 5.08;
    return pins.map((pin, idx) => {
      const isTop = idx >= perRow;
      const col = isTop ? idx - perRow : idx;
      return {
        pinId: pin.id,
        pinName: pin.shortLabel || pin.name,
        localXMm: snapMmToGrid(col * PITCH_MM - halfX, PCB_GRID_MM),
        localYMm: snapMmToGrid(isTop ? -rowY : rowY, PCB_GRID_MM),
        drillMm,
        diameterMm,
        shape: firstPadRect && idx === 0 ? 'rect' : 'circle',
      };
    });
  }

  let minCol = Infinity;
  let maxCol = -Infinity;
  let minRow = Infinity;
  let maxRow = -Infinity;
  for (const p of pins) {
    const c = p.pinOffsetCols ?? 0;
    const r = p.pinOffsetRows ?? 0;
    if (c < minCol) minCol = c;
    if (c > maxCol) maxCol = c;
    if (r < minRow) minRow = r;
    if (r > maxRow) maxRow = r;
  }
  const midCol = (minCol + maxCol) / 2;
  const midRow = (minRow + maxRow) / 2;

  return pins.map((pin, idx) => {
    const col = pin.pinOffsetCols ?? 0;
    const row = pin.pinOffsetRows ?? 0;
    return {
      pinId: pin.id,
      pinName: pin.shortLabel || pin.name,
      localXMm: snapMmToGrid((col - midCol) * PITCH_MM, PCB_GRID_MM),
      localYMm: snapMmToGrid((row - midRow) * PITCH_MM, PCB_GRID_MM),
      drillMm,
      diameterMm,
      shape: firstPadRect && idx === 0 ? 'rect' : 'circle',
    };
  });
}

function buildSingleRowConnectorPads(
  pins: ReadonlyArray<{ id: string; name: string }>,
  drillMm: number,
  diameterMm: number,
  pinToNet: ReadonlyMap<string, string | null>
): FootprintGeometrySpec['pads'] {
  const halfSpan = ((pins.length - 1) * PITCH_MM) / 2;
  return pins.map((p, idx) => ({
    pinId: String(idx + 1),
    pinName: p.name,
    localXMm: snapMmToGrid(idx * PITCH_MM - halfSpan, PCB_GRID_MM),
    localYMm: 0,
    drillMm,
    diameterMm,
    shape: idx === 0 ? 'rect' : 'circle',
    resolvedNetId: pinToNet.get(p.id) ?? null,
  }));
}

function buildFootprintGeometry(
  dev: CatalogDevice,
  pinToNet: ReadonlyMap<string, string | null>
): FootprintGeometrySpec {
  // ===== Phase 53 (27 Electronics) & Phase 54 (6 RF Antennas): Real Commercial Through-Hole Footprints =====
  if (isPhase53OrAntennaCatalogId(dev.id)) {
    // 2-pin axial stretched packages (DB3 DIAC & Glass Magnetic Reed Switch)
    if (dev.id === 'diode-diac-db3' || dev.id === 'sw-reed-glass') {
      const isReed = dev.id === 'sw-reed-glass';
      const p0 = dev.pins[0];
      const p1 = dev.pins[1];
      const halfSpan = isReed ? 7.62 : 5.08;
      return {
        widthMm: isReed ? 17.8 : 12.2,
        heightMm: isReed ? 4.2 : 3.6,
        courtyardPadMm: 1.0,
        heightTier: 1,
        isPolarized: false,
        isTwoPinAxial: true,
        packageName: dev.packageName,
        polarityNoteFa: isReed
          ? 'ریدسوئیچ شیشه‌ای غیرقطبی است؛ هنگام لحیم‌کاری از خم کردن شدید نزدیک شیشه خودداری کنید.'
          : 'دایاک DB3 دوطرفه و غیرقطبی است و در هر دو جهت روی برد نصب می‌شود.',
        polarityNoteEn: isReed
          ? 'Non-polarized hermetic glass reed switch; avoid mechanical stress near the glass seal.'
          : 'Bidirectional non-polarized DIAC (MT1/MT2) that mounts in either orientation.',
        pads: [
          { pinId: p0.id, pinName: p0.shortLabel || '1', localXMm: -halfSpan, localYMm: 0, drillMm: 0.85, diameterMm: 1.65, shape: 'rect' },
          { pinId: p1.id, pinName: p1.shortLabel || '2', localXMm: halfSpan, localYMm: 0, drillMm: 0.85, diameterMm: 1.65, shape: 'circle' },
        ],
      };
    }

    // All rigid Phase 53 & Phase 54 Antenna parts use exact 2.54 mm grid pads matching their real GLBs!
    const isDenseDip = dev.pins.length >= 16;
    const isPower =
      dev.id === 'conn-terminal-kf301' ||
      dev.id === 'relay-spdt-5v' ||
      dev.id === 'relay-ssr-dip4' ||
      dev.id === 'thermal-peltier-tec1' ||
      dev.id === 'reg-lm2596-adj';
    const drillMm = isDenseDip ? 0.8 : isPower ? 1.0 : 0.85;
    const diameterMm = isDenseDip ? 1.5 : isPower ? 1.85 : 1.6;
    const pads = buildCenteredRigidPads(dev.pins, drillMm, diameterMm, true);
    let maxAbsX = 2.54;
    let maxAbsY = 2.54;
    for (const p of pads) {
      if (Math.abs(p.localXMm) > maxAbsX) maxAbsX = Math.abs(p.localXMm);
      if (Math.abs(p.localYMm) > maxAbsY) maxAbsY = Math.abs(p.localYMm);
    }
    const isAnt = isAntennaCatalogId(dev.id);
    // Exact Blender GLB body footprints (mm) from public/models/asset-manifest.json so 0 parts overhang courtyard!
    const PHASE53_BODY_MIN_MM: Record<string, readonly [number, number]> = {
      'opto-pc817': [6.2, 7.6],
      'opto-moc3021': [8.6, 7.6],
      'sensor-photodiode-bpw34': [6.4, 4.4],
      'sensor-phototransistor-5mm': [6.4, 6.4],
      'jfet-2n5457': [6.2, 4.8],
      'reg-lm7912': [11.0, 5.4],
      'reg-ams1117-3v3': [11.2, 4.8],
      'reg-lm2596-adj': [13.6, 5.8],
      'prot-mov-14d471k': [14.0, 5.2],
      'fuse-ptc-rxef050': [9.4, 4.4],
      'ic-lm3914': [24.2, 8.2],
      'audio-speaker-8ohm': [22.4, 10.8],
      'audio-piezo-disc': [28.0, 5.2],
      'sensor-mic-electret': [10.4, 10.4],
      'sw-toggle-spdt': [14.2, 10.2],
      'sw-rotary-ec11': [14.0, 13.0],
      'display-led-bargraph-10': [26.2, 10.8],
      'relay-ssr-dip4': [16.0, 10.6],
      'conn-sma-rf': [7.6, 7.6],
      'sensor-lm35-dz': [6.2, 4.8],
      'sensor-hall-a3144': [6.2, 4.2],
      'thermal-peltier-tec1': [21.2, 23.4],
      'energy-solar-cell-5v': [29.0, 21.0],
      'relay-spdt-5v': [20.0, 16.0],
      'conn-terminal-kf301': [11.2, 8.2],
      'ant-helical-433': [7.4, 6.8],
      'ant-whip-telescopic': [7.4, 7.4],
      'ant-rubber-duck-sma': [9.0, 9.8],
      'ant-ferrite-loopstick': [33.2, 8.6],
      'ant-dipole-mini': [54.2, 6.4],
      'ant-patch-24g': [20.2, 20.2],
    };
    const [minW, minH] = PHASE53_BODY_MIN_MM[dev.id] ?? [8.0, 6.4];
    return {
      widthMm: roundMm(Math.max(minW, maxAbsX * 2 + 4.4)),
      heightMm: roundMm(Math.max(minH, maxAbsY * 2 + 4.4)),
      courtyardPadMm: 1.2,
      heightTier: isAnt ? 5 : isPower ? 4 : isDenseDip ? 3 : 3,
      isPolarized: true,
      isTwoPinAxial: false,
      packageName: dev.packageName || 'TH-MODULE',
      ...(dev.id === 'conn-terminal-kf301' ? { pcbConnectorKind: 'screw-tb' as const } : {}),
      polarityNoteFa: isAnt
        ? 'پایه RF (پد مربعی) را با کوتاه‌ترین مسیر مس به طبقه RF متصل کنید و اطراف آنتن را از مس اضافی خالی نگه دارید.'
        : `پایه ۱ (${dev.pins[0]?.shortLabel ?? '1'}) دقیقاً روی پد مربعی مطابق سیلک‌اسکرین ${dev.partNumber} قرار گیرد.`,
      polarityNoteEn: isAnt
        ? 'Route the square RF feed pad with minimal trace length and keep clear ground keepout around the antenna.'
        : `Align Pin 1 (${dev.pins[0]?.shortLabel ?? '1'}) to the square pad matching the ${dev.partNumber} silkscreen outline.`,
      pads,
    };
  }

  // ===== Phase 37: Bare Real-World PCB Equivalents for ALL 12 Prototyping/Breakout Modules =====

  // P37-1. Arduino Uno R3 -> Bare ATmega328P-PU DIP-28 Microcontroller IC
  if (dev.id === 'arduino-uno-r3') {
    const getNet = (id: string): string | null => pinToNet.get(id) ?? null;
    const net5V = getNet('5V');
    const netVin = getNet('VIN');
    const net3V3 = getNet('3V3');
    const netIoref = getNet('IOREF');
    const netGnd1 = getNet('GND1');
    const netGnd2 = getNet('GND2');
    const netGndDig = getNet('GND_DIG');

    const p7Net = net5V ?? netVin ?? net3V3 ?? netIoref ?? null;
    const p8Net = netGnd1 ?? netGndDig ?? netGnd2 ?? null;
    const p22Net =
      netGnd2 ??
      (netGndDig && netGndDig !== p8Net ? netGndDig : null) ??
      netGndDig ??
      netGnd1 ??
      null;
    const p9Net = netVin && netVin !== p7Net ? netVin : null;
    const p10Net =
      net3V3 && net3V3 !== p7Net
        ? net3V3
        : netGndDig && netGndDig !== p8Net && netGndDig !== p22Net
          ? netGndDig
          : null;
    const p20Net = net5V ?? null; // Mirror 5V onto AVCC when 5V rail is wired
    const p21Net = getNet('AREF') ?? (netIoref && netIoref !== p7Net ? netIoref : null);

    // Authentic 28-pin ATmega328P-PU DIP-28 pinout (1..14 bottom +3.81, 15..28 top -3.81)
    const pinDefs: Array<{ pinName: string; net: string | null }> = [
      { pinName: 'RST', net: getNet('RESET') }, // 1
      { pinName: 'D0', net: getNet('D0') }, // 2
      { pinName: 'D1', net: getNet('D1') }, // 3
      { pinName: 'D2', net: getNet('D2') }, // 4
      { pinName: 'D3', net: getNet('D3') }, // 5
      { pinName: 'D4', net: getNet('D4') }, // 6
      { pinName: 'VCC', net: p7Net }, // 7
      { pinName: 'GND', net: p8Net }, // 8
      { pinName: p9Net ? 'VIN' : 'XT1', net: p9Net }, // 9
      { pinName: p10Net ? '3V3' : 'XT2', net: p10Net }, // 10
      { pinName: 'D5', net: getNet('D5') }, // 11
      { pinName: 'D6', net: getNet('D6') }, // 12
      { pinName: 'D7', net: getNet('D7') }, // 13
      { pinName: 'D8', net: getNet('D8') }, // 14
      { pinName: 'D9', net: getNet('D9') }, // 15
      { pinName: 'D10', net: getNet('D10') }, // 16
      { pinName: 'D11', net: getNet('D11') }, // 17
      { pinName: 'D12', net: getNet('D12') }, // 18
      { pinName: 'D13', net: getNet('D13') }, // 19
      { pinName: 'AVCC', net: p20Net }, // 20
      { pinName: 'AREF', net: p21Net }, // 21
      { pinName: 'GND', net: p22Net }, // 22
      { pinName: 'A0', net: getNet('A0') }, // 23
      { pinName: 'A1', net: getNet('A1') }, // 24
      { pinName: 'A2', net: getNet('A2') }, // 25
      { pinName: 'A3', net: getNet('A3') }, // 26
      { pinName: getNet('SDA') && !getNet('A4') ? 'SDA' : 'A4', net: getNet('A4') ?? getNet('SDA') }, // 27
      { pinName: getNet('SCL') && !getNet('A5') ? 'SCL' : 'A5', net: getNet('A5') ?? getNet('SCL') }, // 28
    ];

    const pads: FootprintGeometrySpec['pads'] = pinDefs.map((entry, idx) => {
      const isBottom = idx < 14;
      const localXMm = isBottom
        ? roundMm((-6.5 + idx) * PITCH_MM)
        : roundMm((6.5 - (idx - 14)) * PITCH_MM);
      const localYMm = isBottom ? 3.81 : -3.81;
      return {
        pinId: String(idx + 1),
        pinName: entry.pinName,
        localXMm,
        localYMm,
        drillMm: 0.8,
        diameterMm: 1.45,
        shape: idx === 0 ? 'rect' : 'circle',
        resolvedNetId: entry.net,
      };
    });

    return {
      widthMm: 36.83,
      heightMm: 10.16,
      courtyardPadMm: 1.2,
      heightTier: 2,
      isPolarized: true,
      isTwoPinAxial: false,
      packageName: 'DIP-28 (ATmega328P-PU)',
      glbPathOverride: '/models/pcb_atmega328p_dip28.glb',
      partNumberOverride: 'ATMEGA328P-PU',
      valueOverride: 'ATmega328P (Uno)',
      polarityNoteFa:
        'فرورفتگی U شکل سمت چپ و نقطه پایه ۱ (RESET) روی آی‌سی ATmega328P-PU باید دقیقاً منطبق بر ناچ سیلک‌اسکرین و پد مربعی پایه ۱ باشد. نصب برعکس میکروکنترلر را می‌سوزاند.',
      polarityNoteEn:
        'Align the left U-notch and Pin 1 (RESET) dot on the bare ATmega328P-PU DIP-28 chip strictly with the silkscreen notch and square Pin 1 pad.',
      pads,
    };
  }

  // P39-2. ESP32 DevKit V1 -> Real 18.0 x 25.5 mm 38-Pin Espressif ESP-WROOM-32 SMD Castellated RF Module
  if (dev.id === 'esp32-devkit-v1') {
    const getNet = (id: string): string | null => pinToNet.get(id) ?? null;
    const netGnd = getNet('GND_T') ?? getNet('GND_B') ?? null;
    const net3V3 = getNet('3V3') ?? getNet('VIN') ?? null;

    // Official Espressif ESP-WROOM-32 38-pin datasheet pinout (Left 1..14, Bottom 15..24, Right 25..38)
    const wroomPinDefs: Array<{ pinName: string; net: string | null }> = [
      // Left edge (1..14, x = -8.89 mm, y = -5.08 .. +11.43 mm)
      { pinName: 'GND', net: netGnd }, // 1
      { pinName: '3V3', net: net3V3 }, // 2
      { pinName: 'EN', net: getNet('EN') }, // 3
      { pinName: 'VP', net: getNet('VP') }, // 4
      { pinName: 'VN', net: getNet('VN') }, // 5
      { pinName: 'IO34', net: getNet('D34') }, // 6
      { pinName: 'IO35', net: getNet('D35') }, // 7
      { pinName: 'IO32', net: getNet('D32') }, // 8
      { pinName: 'IO33', net: getNet('D33') }, // 9
      { pinName: 'IO25', net: getNet('D25') }, // 10
      { pinName: 'IO26', net: getNet('D26') }, // 11
      { pinName: 'IO27', net: getNet('D27') }, // 12
      { pinName: 'IO14', net: getNet('D14') }, // 13
      { pinName: 'IO12', net: getNet('D12') }, // 14
      // Bottom edge (15..24, y = +12.70 mm, x = -5.715 .. +5.715 mm)
      { pinName: 'GND', net: netGnd }, // 15
      { pinName: 'IO13', net: getNet('D13') }, // 16
      { pinName: 'SD2', net: null }, // 17
      { pinName: 'SD3', net: null }, // 18
      { pinName: 'CMD', net: null }, // 19
      { pinName: 'CLK', net: null }, // 20
      { pinName: 'SD0', net: null }, // 21
      { pinName: 'SD1', net: null }, // 22
      { pinName: 'IO15', net: getNet('D15') }, // 23
      { pinName: 'IO2', net: getNet('D2') }, // 24
      // Right edge (25..38, x = +8.89 mm, y = +11.43 .. -5.08 mm)
      { pinName: 'IO0', net: null }, // 25
      { pinName: 'IO4', net: getNet('D4') }, // 26
      { pinName: 'RX2', net: getNet('RX2') }, // 27
      { pinName: 'TX2', net: getNet('TX2') }, // 28
      { pinName: 'IO5', net: getNet('D5') }, // 29
      { pinName: 'IO18', net: getNet('D18') }, // 30
      { pinName: 'IO19', net: getNet('D19') }, // 31
      { pinName: 'NC', net: null }, // 32
      { pinName: 'IO21', net: getNet('D21') }, // 33
      { pinName: 'RX0', net: getNet('RX0') }, // 34
      { pinName: 'TX0', net: getNet('TX0') }, // 35
      { pinName: 'IO22', net: getNet('D22') }, // 36
      { pinName: 'IO23', net: getNet('D23') }, // 37
      { pinName: 'GND', net: netGnd }, // 38
    ];

    const pads: FootprintGeometrySpec['pads'] = wroomPinDefs.map((entry, idx) => {
      let localXMm = 0;
      let localYMm = 0;
      if (idx < 14) {
        localXMm = -8.89;
        localYMm = roundMm(-5.08 + idx * PCB_GRID_MM);
      } else if (idx < 24) {
        localXMm = roundMm(-5.715 + (idx - 14) * PCB_GRID_MM);
        localYMm = 12.7;
      } else {
        localXMm = 8.89;
        localYMm = roundMm(11.43 - (idx - 24) * PCB_GRID_MM);
      }
      return {
        pinId: String(idx + 1),
        pinName: entry.pinName,
        localXMm,
        localYMm,
        drillMm: 0, // Pure SMD castellated half-hole edge pad on F.Cu
        diameterMm: 0.82, // 1.27 - 0.82 = 0.45 mm pad-to-pad clearance (> 0.18 mm DRC)
        shape: idx === 0 ? 'rect' : 'oval',
        resolvedNetId: entry.net,
      };
    });

    return {
      widthMm: 18.0,
      heightMm: 25.5,
      courtyardPadMm: 1.2,
      heightTier: 3,
      isPolarized: true,
      isTwoPinAxial: false,
      packageName: 'ESP-WROOM-32 (SMD-38)',
      glbPathOverride: '/models/pcb_esp32_wroom32.glb',
      partNumberOverride: 'ESP-WROOM-32',
      valueOverride: 'ESP-WROOM-32',
      polarityNoteFa:
        'آنتن طلایی ۲.۴ گیگاهرتز در لبه بالایی ماژول SMD کاستل‌دار ESP-WROOM-32 باید روی ناحیه هاشور آنتن سیلک‌اسکرین (بدون مس زمین در زیر آنتن) و پایه ۱ (GND) دقیقاً روی پد مربعی قرار گیرد.',
      polarityNoteEn:
        'Orient the 2.4 GHz gold PCB antenna at the top of the SMD castellated ESP-WROOM-32 over the hatched antenna keepout zone and align Pin 1 (GND) to the square pad.',
      pads,
    };
  }

  // P39-3. 1-Ch Relay Module -> Real 5-Pin Songle SRD-05VDC-SL-C Sugar-Cube PCB Relay
  if (dev.id === 'module-relay-1ch') {
    const relayPads: Array<{ id: string; name: string; x: number; y: number; shape: 'rect' | 'circle'; net: string | null }> = [
      { id: 'COIL1', name: 'C1', x: -6.35, y: -5.08, shape: 'rect', net: pinToNet.get('COIL1') ?? pinToNet.get('VCC') ?? null },
      { id: 'COM', name: 'COM', x: -6.35, y: 0, shape: 'circle', net: pinToNet.get('COM') ?? null },
      { id: 'COIL2', name: 'C2', x: -6.35, y: 5.08, shape: 'circle', net: pinToNet.get('COIL2') ?? pinToNet.get('GND') ?? null },
      { id: 'NO', name: 'NO', x: 6.35, y: -5.08, shape: 'circle', net: pinToNet.get('NO') ?? null },
      { id: 'NC', name: 'NC', x: 6.35, y: 5.08, shape: 'circle', net: pinToNet.get('NC') ?? null },
    ];
    return {
      widthMm: 19.05,
      heightMm: 15.24,
      courtyardPadMm: 1.2,
      heightTier: 4,
      isPolarized: true,
      isTwoPinAxial: false,
      packageName: 'SRD-05VDC-SL-C',
      glbPathOverride: '/models/pcb_relay_srd05.glb',
      partNumberOverride: 'SRD-05VDC-SL-C',
      valueOverride: '5V SPDT Relay',
      polarityNoteFa:
        'رله مکعبی ۵ پایه استاندارد SRD-05VDC-SL-C: سمت سه‌پایه (COIL1 روی پد مربعی، COM وسط و COIL2) و سمت دوپایه کنتاکت (NO و NC) باید دقیقاً مطابق نقشه سیلک‌اسکرین جاگذاری شوند.',
      polarityNoteEn:
        'Standard 5-pin Songle SRD-05VDC-SL-C sugar-cube relay: align the 3-pin side (COIL1 square pad, center COM, COIL2) and 2-pin contact side (NO/NC) with the silkscreen isolation divider.',
      pads: relayPads.map((p) => ({
        pinId: p.id,
        pinName: p.name,
        localXMm: p.x,
        localYMm: p.y,
        drillMm: 1.0,
        diameterMm: 1.85,
        shape: p.shape,
        resolvedNetId: p.net,
      })),
    };
  }

  // P39-4. 5V Buzzer Module -> Real 2-Pin TMB12A05 Ø12mm Active PCB Piezo Buzzer (7.62 mm pitch)
  if (dev.id === 'actuator-buzzer-5v') {
    const buzzerPads: Array<{ id: string; name: string; x: number; y: number; shape: 'rect' | 'circle'; net: string | null }> = [
      { id: '+', name: '+', x: -3.81, y: 0, shape: 'rect', net: pinToNet.get('+') ?? pinToNet.get('VCC') ?? pinToNet.get('IO') ?? null },
      { id: '-', name: '-', x: 3.81, y: 0, shape: 'circle', net: pinToNet.get('-') ?? pinToNet.get('GND') ?? null },
    ];
    return {
      widthMm: 12.7,
      heightMm: 12.7,
      courtyardPadMm: 1.0,
      heightTier: 4,
      isPolarized: true,
      isTwoPinAxial: false,
      packageName: 'TMB12A05 (Ø12mm)',
      glbPathOverride: '/models/pcb_buzzer_12mm.glb',
      partNumberOverride: 'TMB12A05',
      valueOverride: '5V Active Buzzer',
      polarityNoteFa:
        'علامت مثبت (+) روی بدنه بازر پیزو دوپایه TMB12A05 (گام ۷.۶۲ میلی‌متر) را دقیقاً روی پد مربعی (+) قرار دهید.',
      polarityNoteEn:
        'Align the white plus (+) polarity mark on top of the 2-pin TMB12A05 Ø12 mm buzzer (7.62 mm pitch) directly over the square (+) pad.',
      pads: buzzerPads.map((p) => ({
        pinId: p.id,
        pinName: p.name,
        localXMm: p.x,
        localYMm: p.y,
        drillMm: 0.9,
        diameterMm: 1.75,
        shape: p.shape,
        resolvedNetId: p.net,
      })),
    };
  }

  // P39-5..12. Off-Board External Sensors, Displays & Servo -> 100% Real Commercial Blender Connector GLBs
  if (dev.id === 'sensor-pir-hcsr501') {
    return {
      widthMm: 10.16,
      heightMm: 6.35,
      courtyardPadMm: 1.0,
      heightTier: 5,
      isPolarized: true,
      isTwoPinAxial: false,
      packageName: 'JST-XH-3P',
      glbPathOverride: '/models/pcb_jst_xh_3p.glb',
      pcbConnectorKind: 'jst-xh',
      partNumberOverride: 'B3B-XH-A',
      valueOverride: 'J_PIR (HC-SR501)',
      polarityNoteFa:
        'کانکتور استاندارد JST B3B-XH-A سه پین برای اتصال کابلی سنسور حرکت PIR خارجی؛ شیار قفل کلیددار را رو به لبه برد و پایه ۱ (VCC) را روی پد مربعی قرار دهید.',
      polarityNoteEn:
        'Commercial JST B3B-XH-A 3-pin keyed connector for off-board PIR sensor harness; face the keying slot outward and align Pin 1 (VCC) with the square pad.',
      pads: buildSingleRowConnectorPads(
        [
          { id: 'VCC', name: 'VCC' },
          { id: 'OUT', name: 'OUT' },
          { id: 'GND', name: 'GND' },
        ],
        0.9,
        1.55,
        pinToNet
      ),
    };
  }

  if (dev.id === 'sensor-soil-moisture') {
    return {
      widthMm: 12.7,
      heightMm: 6.35,
      courtyardPadMm: 1.0,
      heightTier: 5,
      isPolarized: true,
      isTwoPinAxial: false,
      packageName: 'JST-XH-4P',
      glbPathOverride: '/models/pcb_jst_xh_4p.glb',
      pcbConnectorKind: 'jst-xh',
      partNumberOverride: 'B4B-XH-A',
      valueOverride: 'J_SOIL (Hygro)',
      polarityNoteFa:
        'کانکتور استاندارد JST B4B-XH-A چهار پین برای اتصال سنسور رطوبت خاک خارجی؛ پایه ۱ (VCC) با پد مربعی مشخص شده و شیار قفل مانع اتصال برعکس کابل می‌شود.',
      polarityNoteEn:
        'Commercial JST B4B-XH-A 4-pin keyed connector for external soil hygrometer probe; square pad marks Pin 1 (VCC) and keying prevents cable reversal.',
      pads: buildSingleRowConnectorPads(
        [
          { id: 'VCC', name: 'VCC' },
          { id: 'GND', name: 'GND' },
          { id: 'DO', name: 'DO' },
          { id: 'AO', name: 'AO' },
        ],
        0.9,
        1.55,
        pinToNet
      ),
    };
  }

  if (dev.id === 'sensor-dht22') {
    return {
      widthMm: 10.16,
      heightMm: 6.35,
      courtyardPadMm: 1.0,
      heightTier: 5,
      isPolarized: true,
      isTwoPinAxial: false,
      packageName: 'JST-XH-3P',
      glbPathOverride: '/models/pcb_jst_xh_3p.glb',
      pcbConnectorKind: 'jst-xh',
      partNumberOverride: 'B3B-XH-A',
      valueOverride: 'J_DHT22',
      polarityNoteFa:
        'کانکتور استاندارد JST B3B-XH-A سه پین برای نصب سنسور دما و رطوبت DHT22 در فضای آزاد خارج از محفظه برد؛ پایه ۱ (VCC) روی پد مربعی قرار می‌گیرد.',
      polarityNoteEn:
        'Commercial JST B3B-XH-A 3-pin keyed connector for off-board ambient DHT22 sensor wiring; align Pin 1 (VCC) with the square pad.',
      pads: buildSingleRowConnectorPads(
        [
          { id: 'VCC', name: 'VCC' },
          { id: 'DATA', name: 'DAT' },
          { id: 'GND', name: 'GND' },
        ],
        0.9,
        1.55,
        pinToNet
      ),
    };
  }

  if (dev.id === 'actuator-servo-sg90') {
    return {
      widthMm: 10.16,
      heightMm: 5.08,
      courtyardPadMm: 1.0,
      heightTier: 5,
      isPolarized: true,
      isTwoPinAxial: false,
      packageName: 'HDR-1x3M-2.54',
      glbPathOverride: '/models/pcb_hdr_1x3m.glb',
      pcbConnectorKind: 'male-servo',
      partNumberOverride: 'HDR-1x3M-2.54',
      valueOverride: 'J_SERVO (SG90)',
      polarityNoteFa:
        'هدر نری ۳ پین طلایی ۲.۵۴ میلی‌متری سروو موتور SG90؛ ترتیب استاندارد پایه‌ها GND (قهوه‌ای روی پد مربعی) — VCC (قرمز وسط) — PWM (نارنجی) است.',
      polarityNoteEn:
        'Standard 3-pin 2.54 mm gold male servo pin header (HDR-1x3M-2.54); pin order is GND (brown, square pad) — VCC (red, center) — PWM (orange).',
      pads: buildSingleRowConnectorPads(
        [
          { id: 'GND', name: 'GND' },
          { id: 'VCC', name: 'VCC' },
          { id: 'PWM', name: 'PWM' },
        ],
        0.9,
        1.55,
        pinToNet
      ),
    };
  }

  if (dev.id === 'sensor-hcsr04') {
    return {
      widthMm: 12.7,
      heightMm: 5.08,
      courtyardPadMm: 1.0,
      heightTier: 5,
      isPolarized: true,
      isTwoPinAxial: false,
      packageName: 'HDR-1x4F',
      glbPathOverride: '/models/pcb_hdr_1x4f.glb',
      pcbConnectorKind: 'female-header',
      partNumberOverride: 'FH-1x4-2.54',
      valueOverride: 'J_US (HC-SR04)',
      polarityNoteFa:
        'سوکت مادگی ۴ پین ۲.۵۴ میلی‌متری (FH-1x4-2.54) برای نصب یا اتصال کابلی سنسور اولتراسونیک HC-SR04؛ پایه ۱ (VCC) با پد مربعی مشخص شده است.',
      polarityNoteEn:
        'Commercial 4-pin 2.54 mm female socket header (FH-1x4-2.54) for plug-in or cabled HC-SR04 ultrasonic module; square pad marks Pin 1 (VCC).',
      pads: buildSingleRowConnectorPads(
        [
          { id: 'VCC', name: 'VCC' },
          { id: 'TRIG', name: 'TRG' },
          { id: 'ECHO', name: 'ECH' },
          { id: 'GND', name: 'GND' },
        ],
        0.9,
        1.55,
        pinToNet
      ),
    };
  }

  if (dev.id === 'oled-096-i2c') {
    return {
      widthMm: 12.7,
      heightMm: 5.08,
      courtyardPadMm: 1.0,
      heightTier: 5,
      isPolarized: true,
      isTwoPinAxial: false,
      packageName: 'HDR-1x4F',
      glbPathOverride: '/models/pcb_hdr_1x4f.glb',
      pcbConnectorKind: 'female-header',
      partNumberOverride: 'FH-1x4-2.54',
      valueOverride: 'J_OLED (I2C)',
      polarityNoteFa:
        'سوکت مادگی ۴ پین I2C (FH-1x4-2.54) برای نمایشگر OLED 0.96 اینچ؛ ترتیب پایه‌های GND (پد مربعی)، VCC، SCL و SDA را پیش از جا زدن ماژول چک کنید.',
      polarityNoteEn:
        'Commercial 4-pin 2.54 mm female I2C socket header (FH-1x4-2.54) for 0.96" OLED module; confirm GND (square pad), VCC, SCL, SDA order before plugging in.',
      pads: buildSingleRowConnectorPads(
        [
          { id: 'GND', name: 'GND' },
          { id: 'VCC', name: 'VCC' },
          { id: 'SCL', name: 'SCL' },
          { id: 'SDA', name: 'SDA' },
        ],
        0.9,
        1.55,
        pinToNet
      ),
    };
  }

  if (dev.id === 'rfid-rc522') {
    return {
      widthMm: 22.86,
      heightMm: 5.08,
      courtyardPadMm: 1.2,
      heightTier: 5,
      isPolarized: true,
      isTwoPinAxial: false,
      packageName: 'HDR-1x8F',
      glbPathOverride: '/models/pcb_hdr_1x8f.glb',
      pcbConnectorKind: 'female-header',
      partNumberOverride: 'FH-1x8-2.54',
      valueOverride: 'J_RFID (RC522)',
      polarityNoteFa:
        'سوکت مادگی ۸ پین SPI (FH-1x8-2.54) برای اتصال ماژول کارت‌خوان RFID-RC522؛ پایه ۱ (SDA) روی پد مربعی و پایه ۸ (3.3V) در انتهای مقابل قرار دارد.',
      polarityNoteEn:
        'Commercial 8-pin 2.54 mm female SPI header (FH-1x8-2.54) for RFID-RC522 reader module; Pin 1 (SDA) sits at the square pad and Pin 8 is 3.3 V.',
      pads: buildSingleRowConnectorPads(
        dev.pins.map((p) => ({ id: p.id, name: p.shortLabel || p.id })),
        0.9,
        1.5,
        pinToNet
      ),
    };
  }

  if (dev.id === 'lcd-16x4-green') {
    return {
      widthMm: 43.18,
      heightMm: 5.08,
      courtyardPadMm: 1.2,
      heightTier: 5,
      isPolarized: true,
      isTwoPinAxial: false,
      packageName: 'HDR-1x16F',
      glbPathOverride: '/models/pcb_hdr_1x16f.glb',
      pcbConnectorKind: 'female-header',
      partNumberOverride: 'FH-1x16-2.54',
      valueOverride: 'J_LCD (16×4)',
      polarityNoteFa:
        'سوکت مادگی ۱۶ پین استاندارد HD44780 (FH-1x16-2.54) برای نمایشگر کاراکتری ۱۶×۴؛ پایه ۱ (VSS/GND) روی پد مربعی و پایه‌های ۱۵–۱۶ مربوط به نور پس‌زمینه هستند.',
      polarityNoteEn:
        'Commercial 16-pin 2.54 mm female HD44780 socket header (FH-1x16-2.54) for 16×4 LCD panel; Pin 1 (VSS) is the square pad.',
      pads: buildSingleRowConnectorPads(
        dev.pins.map((p) => ({ id: p.id, name: p.shortLabel || p.id })),
        0.9,
        1.48,
        pinToNet
      ),
    };
  }

  // Phase 52: SIP-9 8x10k Pull-Up Resistor Network & HC-49S Quartz Crystal (placed before DIP ICs)
  if (dev.id === 'res-array-sip8-10k') {
    const pads = buildCenteredRigidPads(dev.pins, 0.85, 1.5, true);
    return {
      widthMm: 23.4,
      heightMm: 4.8,
      courtyardPadMm: 1.0,
      heightTier: 2,
      isPolarized: true,
      isTwoPinAxial: false,
      packageName: 'SIP-9 (2.54mm)',
      polarityNoteFa: 'نقطه مشکی پایه ۱ (COM مشترک) روی بدنه آرایه مقاومت SIP-9 باید دقیقاً روی پد مربعی پایه ۱ قرار گیرد.',
      polarityNoteEn: 'Align the black Pin 1 dot (COM bus) on the SIP-9 resistor network strictly with the square Pin 1 pad.',
      pads,
    };
  }

  if (dev.id === 'xtal-16mhz') {
    const pads = buildCenteredRigidPads(dev.pins, 0.85, 1.6, false);
    return {
      widthMm: 12.2,
      heightMm: 5.4,
      courtyardPadMm: 1.0,
      heightTier: 2,
      isPolarized: false,
      isTwoPinAxial: false,
      packageName: 'HC-49S (5.08mm)',
      polarityNoteFa: 'کریستال کوارتز HC-49S قطبیت ندارد؛ مسیر پایه‌ها تا خازن‌های بار و آی‌سی کلاک را تا حد امکان کوتاه نگه دارید.',
      polarityNoteEn: 'HC-49S quartz crystal is non-polarized; keep traces to load capacitors and clock pins as short as possible.',
      pads,
    };
  }

  // 1. Axial & Rigid Resistors (handles 4-pin Kelvin Shunt, 2-pin SMD/RF Breakout, 5W Cement, 2W MOX, Fusible & Custom Box)
  if (dev.category === 'resistors') {
    if (dev.id === 'res-rf-50ohm-term') {
      const pads = buildCenteredRigidPads(dev.pins, 0.85, 1.5, false);
      return {
        widthMm: 6.6,
        heightMm: 4.2,
        courtyardPadMm: 1.0,
        heightTier: 2,
        isPolarized: false,
        isTwoPinAxial: false,
        packageName: 'RF-50Ω Carrier 2P',
        polarityNoteFa: 'ترمیناتور ۵۰ اهم RF قطبیت ندارد و به‌دلیل اندوکتانس ناچیز روی ۲ پایه کوتاه ۲.۵۴ میلی‌متری نصب می‌شود.',
        polarityNoteEn: '50Ω RF precision termination is non-polarized and mounts on a low-inductance 2.54 mm carrier.',
        pads,
      };
    }
    if (dev.id === 'res-family-shunt-kelvin') {
      const pads = buildCenteredRigidPads(dev.pins, 0.9, 1.55, true);
      return {
        widthMm: 12.0,
        heightMm: 4.8,
        courtyardPadMm: 1.0,
        heightTier: 3,
        isPolarized: true,
        isTwoPinAxial: false,
        packageName: '4-Pin Kelvin Shunt',
        polarityNoteFa: 'پایه‌های بیرونی (F+ و F−) مسیر جریان اصلی و پایه‌های داخلی (S+ و S−) پایه‌های حسگر کلوین هستند.',
        polarityNoteEn: 'Outer pins (F+/F−) carry force current while inner pins (S+/S−) provide zero-error Kelvin voltage sensing.',
        pads,
      };
    }
    if (dev.id === 'res-family-smd-thinfilm') {
      const pads = buildCenteredRigidPads(dev.pins, 0.85, 1.5, false);
      return {
        widthMm: 6.8,
        heightMm: 4.2,
        courtyardPadMm: 1.0,
        heightTier: 2,
        isPolarized: false,
        isTwoPinAxial: false,
        packageName: '0603 Breakout 2P',
        polarityNoteFa: 'مقاومت فیلم نازک SMD 0603 قطبیت ندارد و روی ۲ پایه استاندارد ۲.۵۴ میلی‌متر نصب می‌شود.',
        polarityNoteEn: 'SMD 0603 thin-film breakout is non-polarized and mounts cleanly on standard 2.54 mm header pitch.',
        pads,
      };
    }
    const p0 = dev.pins[0] ?? { id: '1', name: 'Pin 1', shortLabel: '1' };
    const p1 = dev.pins[1] ?? { id: '2', name: 'Pin 2', shortLabel: '2' };
    if (dev.id === 'res-family-cement-5w') {
      return {
        widthMm: 22.86,
        heightMm: 9.6,
        courtyardPadMm: 1.2,
        heightTier: 4,
        isPolarized: false,
        isTwoPinAxial: true,
        packageName: 'SQP-5W Cement',
        polarityNoteFa: 'مقاومت آجری ۵ وات قطبیت ندارد؛ به‌دلیل گرمای بالا فاصله مناسب با خازن‌های الکترولیتی حفظ شود.',
        polarityNoteEn: '5W cement wirewound resistor is non-polarized; keep clearance from heat-sensitive electrolytic capacitors.',
        pads: [
          { pinId: p0.id, pinName: p0.shortLabel || '1', localXMm: -10.16, localYMm: 0, drillMm: 1.0, diameterMm: 1.9, shape: 'circle' },
          { pinId: p1.id, pinName: p1.shortLabel || '2', localXMm: 10.16, localYMm: 0, drillMm: 1.0, diameterMm: 1.9, shape: 'circle' },
        ],
      };
    }
    const isMox = dev.id === 'res-family-oxide-2w';
    const isCustomRes = dev.id === 'res-custom-blank';
    const halfX = isMox ? 6.35 : 5.08;
    return {
      widthMm: isMox ? 14.2 : 12.7,
      heightMm: isMox ? 5.2 : isCustomRes ? 5.0 : 4.2,
      courtyardPadMm: 1.0,
      heightTier: isMox ? 2 : 1,
      isPolarized: false,
      isTwoPinAxial: true,
      packageName: dev.packageName || 'AXIAL-10.16mm',
      polarityNoteFa: 'مقاومت قطبیت ندارد؛ در هر دو جهت می‌توان آن را نصب کرد (خوانایی کد رنگی از چپ به راست توصیه می‌شود).',
      polarityNoteEn: 'Resistors are non-polarized and can be mounted in either direction (aligning tolerance band right helps visual inspection).',
      pads: [
        { pinId: p0.id, pinName: p0.shortLabel || '1', localXMm: -halfX, localYMm: 0, drillMm: isMox ? 0.9 : 0.8, diameterMm: 1.7, shape: 'circle' },
        { pinId: p1.id, pinName: p1.shortLabel || '2', localXMm: halfX, localYMm: 0, drillMm: isMox ? 0.9 : 0.8, diameterMm: 1.7, shape: 'circle' },
      ],
    };
  }

  if (dev.category === 'diodes' && !isLedDevice(dev)) {
    if (dev.id === 'diode-bridge-db107') {
      const pads = buildCenteredRigidPads(dev.pins, 0.9, 1.6, true);
      return {
        widthMm: 10.2,
        heightMm: 10.2,
        courtyardPadMm: 1.2,
        heightTier: 2,
        isPolarized: true,
        isTwoPinAxial: false,
        packageName: 'DIP-4 Bridge',
        polarityNoteFa: 'پایه‌های ورودی AC (~1 و ~2) و خروجی DC (+ و −) روی بدنه پل دیودی DB107 باید دقیقاً با چاپ سیلک‌اسکرین منطبق شوند.',
        polarityNoteEn: 'Match the AC (~1, ~2) and DC (+, −) markings on the DB107 DIP-4 bridge rectifier strictly with the PCB silkscreen.',
        pads,
      };
    }
    const pA = dev.pins[0] ?? { id: 'A', name: 'Anode', shortLabel: 'A' };
    const pK = dev.pins[1] ?? { id: 'K', name: 'Cathode', shortLabel: 'K' };
    const isZener = isZenerCatalogId(dev.id);
    return {
      widthMm: 12.7,
      heightMm: 4.4,
      courtyardPadMm: 1.0,
      heightTier: 1,
      isPolarized: true,
      isTwoPinAxial: true,
      packageName: dev.packageName || (isZener ? 'DO-41 Glass Zener' : 'DO-41'),
      polarityNoteFa: isZener
        ? 'نوار سیاه کاتد (K) روی بدنه شیشه‌ای دیود زنر باید دقیقاً منطبق بر خط کاتد چاپ‌شده روی سیلک‌اسکرین باشد. در تثبیت ولتاژ، زنر در بایاس معکوس کار می‌کند.'
        : 'نوار نقره‌ای یا سیاه کاتد (K) روی بدنه دیود باید دقیقاً روی علامت نوار سیلک‌اسکرین (پد مربع کاتد) قرار گیرد.',
      polarityNoteEn: isZener
        ? 'Match the black cathode band (K) on the glass Zener body to the silkscreen cathode bar. Zener regulators operate in reverse breakdown.'
        : 'Align the silver/black cathode band (K) on the diode body strictly with the silkscreen cathode bar mark.',
      pads: [
        { pinId: pA.id, pinName: pA.shortLabel || 'A', localXMm: -5.08, localYMm: 0, drillMm: 0.9, diameterMm: 1.75, shape: 'circle' },
        { pinId: pK.id, pinName: pK.shortLabel || 'K', localXMm: 5.08, localYMm: 0, drillMm: 0.9, diameterMm: 1.75, shape: 'rect' },
      ],
    };
  }

  if (isFuseDevice(dev)) {
    const p0 = dev.pins[0] ?? { id: '1', name: 'Pin 1', shortLabel: '1' };
    const p1 = dev.pins[1] ?? { id: '2', name: 'Pin 2', shortLabel: '2' };
    return {
      widthMm: 13.4,
      heightMm: 5.6,
      courtyardPadMm: 1.0,
      heightTier: 1,
      isPolarized: false,
      isTwoPinAxial: true,
      packageName: dev.packageName || 'AXIAL-FUSE',
      polarityNoteFa: 'فیوز قطبیت ندارد و در هر دو جهت قابل نصب است.',
      polarityNoteEn: 'Fuses are non-polarized and can be mounted in either orientation.',
      pads: [
        { pinId: p0.id, pinName: p0.shortLabel || '1', localXMm: -5.08, localYMm: 0, drillMm: 1.0, diameterMm: 1.9, shape: 'circle' },
        { pinId: p1.id, pinName: p1.shortLabel || '2', localXMm: 5.08, localYMm: 0, drillMm: 1.0, diameterMm: 1.9, shape: 'circle' },
      ],
    };
  }

  if (isAxialInductor(dev)) {
    const p0 = dev.pins[0] ?? { id: '1', name: 'Pin 1', shortLabel: '1' };
    const p1 = dev.pins[1] ?? { id: '2', name: 'Pin 2', shortLabel: '2' };
    return {
      widthMm: 12.7,
      heightMm: 4.8,
      courtyardPadMm: 1.0,
      heightTier: 1,
      isPolarized: false,
      isTwoPinAxial: true,
      packageName: dev.packageName || 'AXIAL-10.16mm',
      polarityNoteFa: 'سلف محوری قطبیت ندارد و در هر دو جهت کار می‌کند.',
      polarityNoteEn: 'Axial inductors are non-polarized and work in either orientation.',
      pads: [
        { pinId: p0.id, pinName: p0.shortLabel || '1', localXMm: -5.08, localYMm: 0, drillMm: 0.85, diameterMm: 1.7, shape: 'circle' },
        { pinId: p1.id, pinName: p1.shortLabel || '2', localXMm: 5.08, localYMm: 0, drillMm: 0.85, diameterMm: 1.7, shape: 'circle' },
      ],
    };
  }

  // 2. DIP ICs & Logic ICs (Tier 2): 7.62 mm row spacing, 2.54 mm pitch, Pin 1 square pad
  if (isDipIc(dev) && !isTo220Package(dev)) {
    const pads = buildCenteredRigidPads(dev.pins, 0.8, 1.45, true);
    let maxAbsX = 3.81;
    let maxAbsY = 3.81;
    for (const p of pads) {
      if (Math.abs(p.localXMm) > maxAbsX) maxAbsX = Math.abs(p.localXMm);
      if (Math.abs(p.localYMm) > maxAbsY) maxAbsY = Math.abs(p.localYMm);
    }
    return {
      widthMm: roundMm(maxAbsX * 2 + 2.8),
      heightMm: roundMm(maxAbsY * 2 + 2.2),
      courtyardPadMm: 1.2,
      heightTier: 2,
      isPolarized: true,
      isTwoPinAxial: false,
      packageName: dev.packageName || `DIP-${dev.pins.length}`,
      polarityNoteFa: 'فرورفتگی U شکل و نقطه پایه ۱ روی بدنه آی‌سی باید دقیقاً منطبق بر علامت نیم‌دایره سیلک‌اسکرین و پد مربعی پایه ۱ باشد. نصب برعکس باعث سوختن آی‌سی می‌شود.',
      polarityNoteEn: 'Align the U-notch and Pin 1 dot on the IC package strictly with the silkscreen notch and square Pin 1 pad. Reverse insertion will destroy the IC.',
      pads,
    };
  }

  // 3. Tier 4: Linear Regulators & TO-220 Power Semiconductors (checked before generic transistors)
  if (isTo220Package(dev)) {
    const pads = buildCenteredRigidPads(dev.pins, 1.0, 1.65, true);
    return {
      widthMm: 10.6,
      heightMm: 5.6,
      courtyardPadMm: 1.2,
      heightTier: 4,
      isPolarized: true,
      isTwoPinAxial: false,
      packageName: dev.packageName || 'TO-220-3',
      polarityNoteFa: 'زبانک فلزی هیت‌سینک (پشت پکیج TO-220) باید دقیقاً هم‌جهت با خط ضخیم پشت سیلک‌اسکرین قرار گیرد تا ترتیب پایه‌ها (مثلاً IN-GND-OUT یا G-D-S) جابه‌جا نشود.',
      polarityNoteEn: 'Align the metal heatsink tab on the back of the TO-220 package with the bold rear silkscreen bar so the pinout (IN-GND-OUT / G-D-S) is exact.',
      pads,
    };
  }

  // 4. Tier 3: Ceramic (5.08 mm span), RF Trimmer, Custom Box & Box Film (10.16 mm span) Capacitors
  if (dev.category === 'capacitors' && !isElectrolyticCap(dev)) {
    if (dev.id === 'cap-trimmer-rf') {
      const pads = buildCenteredRigidPads(dev.pins, 0.85, 1.6, false);
      return {
        widthMm: 7.4,
        heightMm: 6.6,
        courtyardPadMm: 1.0,
        heightTier: 3,
        isPolarized: false,
        isTwoPinAxial: false,
        packageName: 'Trimmer 6mm (5.08mm)',
        polarityNoteFa: 'خازن تریمر سرامیکی RF قطبیت ندارد؛ دسترسی مستقیم پیچ تنظیم برنجی از بالای برد را آزاد نگه دارید.',
        polarityNoteEn: 'RF ceramic trimmer capacitor is non-polarized; keep vertical access clear for rotor tuning.',
        pads,
      };
    }
    const p0 = dev.pins[0] ?? { id: '1', name: 'Pin 1', shortLabel: '1' };
    const p1 = dev.pins[1] ?? { id: '2', name: 'Pin 2', shortLabel: '2' };
    const isFilmBox = dev.glbPath.includes('cap_film_box');
    const isCustomCap = dev.id === 'cap-custom-blank';
    const halfSpan = isFilmBox ? 5.08 : 2.54;
    return {
      widthMm: isFilmBox ? 13.4 : isCustomCap ? 9.6 : 9.0,
      heightMm: isFilmBox ? 5.8 : isCustomCap ? 5.2 : 4.4,
      courtyardPadMm: 1.0,
      heightTier: 3,
      isPolarized: false,
      isTwoPinAxial: false,
      packageName: dev.packageName || (isFilmBox ? 'BOX-FILM-10.16mm' : 'RAD-5.08mm'),
      polarityNoteFa: 'خازن سرامیکی و فیلم قطبیت ندارد و در هر دو جهت قابل نصب است.',
      polarityNoteEn: 'Ceramic and film capacitors are non-polarized and can be inserted in either orientation.',
      pads: [
        { pinId: p0.id, pinName: p0.shortLabel || '1', localXMm: -halfSpan, localYMm: 0, drillMm: 0.8, diameterMm: 1.65, shape: 'circle' },
        { pinId: p1.id, pinName: p1.shortLabel || '2', localXMm: halfSpan, localYMm: 0, drillMm: 0.8, diameterMm: 1.65, shape: 'circle' },
      ],
    };
  }

  // 5. Tier 4: Polarized Capacitors (Electrolytic, Low-ESR, Tantalum, Coin Supercap)
  if (dev.category === 'capacitors' && isElectrolyticCap(dev)) {
    const p0 = dev.pins[0] ?? { id: '1', name: '+', shortLabel: '+' };
    const p1 = dev.pins[1] ?? { id: '2', name: '-', shortLabel: '-' };
    const isSupercap = dev.id === 'cap-family-supercap-5v5';
    return {
      widthMm: isSupercap ? 13.4 : 10.4,
      heightMm: isSupercap ? 6.6 : 10.4,
      courtyardPadMm: 1.0,
      heightTier: 4,
      isPolarized: true,
      isTwoPinAxial: false,
      packageName: dev.packageName || 'RAD-ELEC-5.08mm',
      polarityNoteFa: 'نوار علامت منفی یا خط مثبت روی بدنه خازن قطبی باید دقیقاً با پد مربعی (+) منطبق شود؛ نصب معکوس باعث آسیب خازن می‌شود.',
      polarityNoteEn: 'Align the polarity stripe strictly with the square (+) pad; reverse polarity will damage polarized capacitors.',
      pads: [
        { pinId: p0.id, pinName: '+', localXMm: -2.54, localYMm: 0, drillMm: 0.9, diameterMm: 1.75, shape: 'rect' },
        { pinId: p1.id, pinName: '-', localXMm: 2.54, localYMm: 0, drillMm: 0.9, diameterMm: 1.75, shape: 'circle' },
      ],
    };
  }

  // 6. Tier 4: 5mm LEDs & 4-pin RGB LED
  if (isLedDevice(dev)) {
    if (dev.pins.length === 4) {
      const pads = buildCenteredRigidPads(dev.pins, 0.8, 1.45, true);
      return {
        widthMm: 10.4,
        heightMm: 6.4,
        courtyardPadMm: 1.0,
        heightTier: 4,
        isPolarized: true,
        isTwoPinAxial: false,
        packageName: dev.packageName || 'LED-5MM-RGB',
        polarityNoteFa: 'در LED سه‌رنگ RGB کاتد مشترک، بلندترین پایه مربوط به GND مشترک است و لبه تخت حباب کنار پایه قرمز (R) قرار می‌گیرد.',
        polarityNoteEn: 'On the 4-pin common-cathode RGB LED, the longest lead is Common GND and the flat rim sits beside the Red (R) anode.',
        pads,
      };
    }
    const pA = dev.pins[0] ?? { id: 'A', name: 'Anode', shortLabel: 'A' };
    const pK = dev.pins[1] ?? { id: 'K', name: 'Cathode', shortLabel: 'K' };
    return {
      widthMm: 6.4,
      heightMm: 6.4,
      courtyardPadMm: 1.0,
      heightTier: 4,
      isPolarized: true,
      isTwoPinAxial: false,
      packageName: dev.packageName || 'LED-5MM',
      polarityNoteFa: 'پایه بلندتر LED آند (+) و پایه کوتاه‌تر با لبه تخت بدنه کاتد (−) است. لبه تخت LED را دقیقاً با خط صاف سیلک‌اسکرین منطبق کنید.',
      polarityNoteEn: 'The longer lead is Anode (+, square pad) and the shorter lead with the flat body rim is Cathode (−). Match the flat edge to the silkscreen flat mark.',
      pads: [
        { pinId: pA.id, pinName: 'A', localXMm: -1.27, localYMm: 0, drillMm: 0.8, diameterMm: 1.5, shape: 'rect' },
        { pinId: pK.id, pinName: 'K', localXMm: 1.27, localYMm: 0, drillMm: 0.8, diameterMm: 1.5, shape: 'circle' },
      ],
    };
  }

  // 7. Tier 3: TO-92, SOT-23 Breakout & Custom Box Transistors (BJT / small MOSFET)
  if (dev.category === 'transistors' || isTo92Package(dev)) {
    const pads = buildCenteredRigidPads(dev.pins, 0.8, 1.48, true);
    const isWider =
      dev.id === 'mosfet-ao3400' || dev.id === 'bjt-custom-blank' || dev.id === 'mosfet-custom-blank';
    return {
      widthMm: isWider ? 8.8 : 7.6,
      heightMm: 5.2,
      courtyardPadMm: 1.0,
      heightTier: 3,
      isPolarized: true,
      isTwoPinAxial: false,
      packageName: dev.packageName || 'TO-92',
      polarityNoteFa: 'سطح تخت جلوی بدنه پکیج ترانزیستور باید دقیقاً هم‌راستا با خط صاف سیلک‌اسکرین باشد تا ترتیب پایه‌های E-B-C یا G-D-S حفظ شود.',
      polarityNoteEn: 'Align the flat face of the transistor package with the silkscreen outline to preserve E-B-C / G-D-S pin order.',
      pads,
    };
  }

  // 8. Tier 3: Switches (Tactile 4-pin, Slide SPDT 3-pin, DIP-4 8-pin)
  if (isSwitchDevice(dev)) {
    const pads = buildCenteredRigidPads(dev.pins, 0.9, 1.55, false);
    let maxAbsX = 2.54;
    let maxAbsY = 2.54;
    for (const p of pads) {
      if (Math.abs(p.localXMm) > maxAbsX) maxAbsX = Math.abs(p.localXMm);
      if (Math.abs(p.localYMm) > maxAbsY) maxAbsY = Math.abs(p.localYMm);
    }
    const isDipSw = dev.id === 'sw-dip-4';
    const isSlideSw = dev.id === 'sw-slide-spdt' || dev.schematicSymbolId === 'switch-spdt';
    return {
      widthMm: roundMm(Math.max(isDipSw ? 12.0 : isSlideSw ? 9.4 : 7.4, maxAbsX * 2 + 2.4)),
      heightMm: roundMm(Math.max(isDipSw ? 10.2 : 5.2, maxAbsY * 2 + 2.0)),
      courtyardPadMm: 1.0,
      heightTier: 3,
      isPolarized: isDipSw,
      isTwoPinAxial: false,
      packageName: dev.packageName || 'SW-TH',
      polarityNoteFa: isDipSw
        ? 'جهت عبارت ON روی دیپ‌سوئیچ را مطابق علامت سیلک‌اسکرین قرار دهید تا شماره کلیدها ۱ تا ۴ منظم باشد.'
        : 'کلید فشاری و کشویی قطبیت الکتریکی ندارند؛ فقط فاصله پایه‌ها را با سوراخ‌های برد تطبیق دهید تا بدون فشار جا بروند.',
      polarityNoteEn: isDipSw
        ? 'Orient the ON label on the DIP switch with the silkscreen marking so switches 1 through 4 match their labels.'
        : 'Tactile and slide switches are electrically non-polarized; align the rectangular pin spacing cleanly with the drilled holes.',
      pads,
    };
  }

  // 9. Tier 3: Optical & Thermal radial sensors (LDR / NTC)
  if (isOpticalOrThermalSensor(dev)) {
    const p0 = dev.pins[0] ?? { id: '1', name: '1', shortLabel: '1' };
    const p1 = dev.pins[1] ?? { id: '2', name: '2', shortLabel: '2' };
    return {
      widthMm: 7.4,
      heightMm: 5.0,
      courtyardPadMm: 1.0,
      heightTier: 3,
      isPolarized: false,
      isTwoPinAxial: false,
      packageName: dev.packageName || 'RAD-5.08mm',
      polarityNoteFa: 'سنسورهای مقاومتی LDR و NTC قطبیت ندارند و در هر دو جهت کار می‌کنند.',
      polarityNoteEn: 'Resistive LDR and NTC sensors are non-polarized and operate identically in either direction.',
      pads: [
        { pinId: p0.id, pinName: p0.shortLabel || '1', localXMm: -2.54, localYMm: 0, drillMm: 0.8, diameterMm: 1.65, shape: 'circle' },
        { pinId: p1.id, pinName: p1.shortLabel || '2', localXMm: 2.54, localYMm: 0, drillMm: 0.8, diameterMm: 1.65, shape: 'circle' },
      ],
    };
  }

  // 10. Tier 4: Radial Drum, Shielded Cube, Toroid, Custom Box & 4-Pin Coupled Common-Mode Choke Inductors
  if (dev.category === 'inductors') {
    if (dev.id === 'ind-family-common-mode') {
      const pads = buildCenteredRigidPads(dev.pins, 0.95, 1.75, true);
      return {
        widthMm: 12.0,
        heightMm: 11.2,
        courtyardPadMm: 1.2,
        heightTier: 4,
        isPolarized: true,
        isTwoPinAxial: false,
        packageName: '4-Pin Toroid CMC',
        polarityNoteFa: 'دو سیم‌پیچ چوک مد مشترک هم‌فاز هستند؛ ورودی خط ۱ و ۲ را سمت ورودی (L1_IN/L2_IN) و خروجی را سمت بار (L1_OUT/L2_OUT) قرار دهید.',
        polarityNoteEn: 'Match the coupled winding phasing (L1_IN/L2_IN to input, L1_OUT/L2_OUT to load) for proper common-mode noise rejection.',
        pads,
      };
    }
    const p0 = dev.pins[0] ?? { id: '1', name: '1', shortLabel: '1' };
    const p1 = dev.pins[1] ?? { id: '2', name: '2', shortLabel: '2' };
    const isToroid = dev.glbPath.includes('inductor_toroid');
    const isShielded = dev.id === 'ind-family-shielded-power';
    const isCustomInd = dev.id === 'ind-custom-blank';
    const halfSpan = isToroid ? 3.81 : 2.54;
    return {
      widthMm: isToroid ? 16.6 : isShielded ? 10.0 : isCustomInd ? 9.6 : 9.4,
      heightMm: isToroid ? 7.6 : isShielded ? 10.0 : isCustomInd ? 5.2 : 9.4,
      courtyardPadMm: 1.0,
      heightTier: 4,
      isPolarized: false,
      isTwoPinAxial: false,
      packageName: dev.packageName || (isToroid ? 'TOROID-7.62mm' : 'RAD-IND-5.08mm'),
      polarityNoteFa: 'سلف استوانه‌ای، شیلددار یا توروئید قطبیت ندارد و در هر دو جهت قابل نصب است.',
      polarityNoteEn: 'Radial drum, shielded and toroid inductors are non-polarized and work in either orientation.',
      pads: [
        { pinId: p0.id, pinName: p0.shortLabel || '1', localXMm: -halfSpan, localYMm: 0, drillMm: 0.9, diameterMm: 1.75, shape: 'circle' },
        { pinId: p1.id, pinName: p1.shortLabel || '2', localXMm: halfSpan, localYMm: 0, drillMm: 0.9, diameterMm: 1.75, shape: 'circle' },
      ],
    };
  }

  // 11. Tier 5: 7-Segment Displays (5161AS 10-pin & BCD4 4-pin)
  if (isSevenSegDisplay(dev)) {
    const pads = buildCenteredRigidPads(dev.pins, 0.85, 1.5, true);
    const isBcd4 = dev.id.includes('bcd4');
    return {
      widthMm: 13.0,
      heightMm: isBcd4 ? 17.4 : 19.4,
      courtyardPadMm: 1.2,
      heightTier: 5,
      isPolarized: true,
      isTwoPinAxial: false,
      packageName: dev.packageName || (isBcd4 ? 'BCD4-7SEG' : 'DIP-10 7SEG'),
      polarityNoteFa: 'نقطه اعشار (DP) نمایشگر سون‌سگمنت باید در گوشه پایین-راست مطابق سیلک‌اسکرین قرار گیرد تا ارقام وارونه نمایش داده نشوند.',
      polarityNoteEn: 'Orient the decimal point (DP) toward the bottom-right silkscreen indicator so digits display right-side up.',
      pads,
    };
  }

  // 13. Tier 5: Rotary Potentiometers & 3296W Multi-Turn Trimpots
  if (isPotentiometer(dev)) {
    const pads = buildCenteredRigidPads(dev.pins, 1.0, 1.7, true);
    const isTrimpot3296 = dev.id === 'pot-trimpot-3296';
    return {
      widthMm: isTrimpot3296 ? 10.4 : 11.4,
      heightMm: isTrimpot3296 ? 5.6 : 11.4,
      courtyardPadMm: 1.2,
      heightTier: isTrimpot3296 ? 4 : 5,
      isPolarized: true,
      isTwoPinAxial: false,
      packageName: dev.packageName || 'POT-3PIN',
      polarityNoteFa: isTrimpot3296
        ? 'پیچ تنظیم برنجی ۲۵دور روی بدنه آبی 3296W را مطابق سیلک‌اسکرین قرار دهید تا پایه ۱، W (لغزنده) و ۳ درست منطبق شوند.'
        : 'جهت محور پتانسیومتر را مطابق سیلک‌اسکرین نصب کنید تا چرخش ساعت‌گرد مقدار خروجی را در جهت مورد انتظار تغییر دهد.',
      polarityNoteEn: isTrimpot3296
        ? 'Align the brass top adjustment screw of the 3296W 25-turn trimpot with the silkscreen marker for Pin 1, Wiper, Pin 3.'
        : 'Match the potentiometer body outline to the silkscreen so clockwise rotation tracks terminal 1 to terminal 3 as designed.',
      pads,
    };
  }

  // 14. Tier 5: E-I Transformers
  if (dev.category === 'transformers') {
    const pads = buildCenteredRigidPads(dev.pins, 1.1, 1.9, true);
    return {
      widthMm: 15.2,
      heightMm: 11.8,
      courtyardPadMm: 1.5,
      heightTier: 5,
      isPolarized: true,
      isTwoPinAxial: false,
      packageName: dev.packageName || 'XFMR-EI-5PIN',
      polarityNoteFa: 'سمت اولیه (PRI1-PRI2 دو پایه) و ثانویه (SEC1-CT-SEC2 سه پایه) ترانسفورماتور باید دقیقاً با نقشه سیلک‌اسکرین منطبق شوند.',
      polarityNoteEn: 'Verify the 2-pin primary (PRI1-PRI2) and 3-pin center-tapped secondary (SEC1-CT-SEC2) match the PCB silkscreen labels.',
      pads,
    };
  }

  // 14a. Tier 5: 28BYJ-48 5-Pin Unipolar Stepper Motor -> Commercial 5-Pin 2.54mm Header Connector (12.7 mm exact 5-pin!)
  if (dev.id === 'motor-stepper-28byj48') {
    return {
      widthMm: 12.7,
      heightMm: 5.08,
      courtyardPadMm: 1.2,
      heightTier: 5,
      isPolarized: true,
      isTwoPinAxial: false,
      packageName: 'HDR-1x5-STEPPER',
      glbPathOverride: '/models/pcb_hdr_1x5f.glb',
      pcbConnectorKind: 'female-header',
      partNumberOverride: 'XH-5P / FH-5P',
      valueOverride: 'J_STEP (28BYJ-48)',
      polarityNoteFa:
        'کانکتور ۵ پین استاندارد برای کابل استپر موتور 28BYJ-48؛ پایه ۱ (پد مربعی) سیم قرمز COM (+5V) و پایه‌های ۲ تا ۵ به ترتیب فازهای IN1 تا IN4 هستند.',
      polarityNoteEn:
        '5-pin 2.54 mm connector for off-board 28BYJ-48 stepper motor harness; square Pin 1 is COM (+5 V Red) followed by phases IN1–IN4.',
      pads: buildSingleRowConnectorPads(
        [
          { id: 'COM', name: 'COM' },
          { id: 'IN1', name: 'IN1' },
          { id: 'IN2', name: 'IN2' },
          { id: 'IN3', name: 'IN3' },
          { id: 'IN4', name: 'IN4' },
        ],
        0.9,
        1.55,
        pinToNet
      ),
    };
  }

  // 14b. Tier 5: 9V Battery / 2-Pin DC / Gearbox / BLDC Fan Motors -> Real KF301-2P 5.08 mm Green PCB Screw Terminal Block
  if (isBatteryOrMotor(dev)) {
    const p0 = dev.pins[0] ?? { id: '+', name: '+', shortLabel: '+' };
    const p1 = dev.pins[1] ?? { id: '-', name: '-', shortLabel: '-' };
    return {
      widthMm: 10.2,
      heightMm: 7.6,
      courtyardPadMm: 1.2,
      heightTier: 5,
      isPolarized: true,
      isTwoPinAxial: false,
      packageName: 'KF301-2P-5.08mm',
      glbPathOverride: '/models/pcb_kf301_2p.glb',
      pcbConnectorKind: 'screw-tb',
      partNumberOverride: 'KF301-2P',
      polarityNoteFa: 'ترمینال پیچی استاندارد KF301-2P؛ قطب مثبت (+) با پد مربعی مشخص شده است—سیم قرمز به (+) و سیم مشکی به (−) متصل می‌شود.',
      polarityNoteEn: 'Commercial KF301-2P 5.08 mm screw terminal block; square pad marks positive (+) terminal—connect red lead to (+) and black lead to (−).',
      pads: [
        { pinId: '1', pinName: p0.shortLabel || '+', localXMm: -2.54, localYMm: 0, drillMm: 1.1, diameterMm: 2.0, shape: 'rect', resolvedNetId: pinToNet.get(p0.id) ?? null },
        { pinId: '2', pinName: p1.shortLabel || '-', localXMm: 2.54, localYMm: 0, drillMm: 1.1, diameterMm: 2.0, shape: 'circle', resolvedNetId: pinToNet.get(p1.id) ?? null },
      ],
    };
  }

  // 15. Tier 5: Generic fallback multi-pin commercial female header for any future external module
  const activePins = dev.pins.slice(0, Math.min(dev.pins.length, 16));
  const fallbackGlb =
    activePins.length <= 4
      ? '/models/pcb_hdr_1x4f.glb'
      : activePins.length <= 8
        ? '/models/pcb_hdr_1x8f.glb'
        : '/models/pcb_hdr_1x16f.glb';
  const pads = buildSingleRowConnectorPads(
    activePins.map((p) => ({ id: p.id, name: p.shortLabel || p.id })),
    0.9,
    1.5,
    pinToNet
  );
  let maxAbsX = 3.81;
  for (const p of pads) {
    if (Math.abs(p.localXMm) > maxAbsX) maxAbsX = Math.abs(p.localXMm);
  }
  return {
    widthMm: roundMm(Math.max(10.5, maxAbsX * 2 + 3.2)),
    heightMm: 5.08,
    courtyardPadMm: 1.2,
    heightTier: 5,
    isPolarized: true,
    isTwoPinAxial: false,
    packageName: dev.packageName || `HDR-1x${activePins.length}F`,
    glbPathOverride: fallbackGlb,
    pcbConnectorKind: 'female-header',
    polarityNoteFa: 'ترتیب پایه‌های هدر ماژول (به‌ویژه VCC و GND روی پد مربعی پایه ۱) را پیش از لحیم‌کاری با برچسب سیلک‌اسکرین تطبیق دهید.',
    polarityNoteEn: 'Verify the module pin-header orientation—especially VCC and GND relative to square Pin 1—against the silkscreen labels before soldering.',
    pads,
  };
}

/**
 * Create a physical PCB footprint from a placed workbench component + its pin->net map.
 */
export function createPcbFootprintFromComponent(
  comp: PlacedComponent,
  pinToNet: ReadonlyMap<string, string | null>
): PcbFootprint | null {
  const dev = getCatalogDevice(comp.catalogId);
  if (!dev || !isPcbEligibleComponent(comp.catalogId)) return null;

  const spec = buildFootprintGeometry(dev, pinToNet);
  const fpId = `fp_${comp.id}`;

  const pads: PcbPad[] = spec.pads.map((p, idx) => ({
    id: `${fpId}_pad_${idx + 1}`,
    pinId: p.pinId,
    pinName: p.pinName,
    localXMm: p.localXMm,
    localYMm: p.localYMm,
    drillMm: p.drillMm,
    diameterMm: p.diameterMm,
    shape: p.shape,
    netId: p.resolvedNetId !== undefined ? p.resolvedNetId : (pinToNet.get(p.pinId) ?? null),
  }));

  return {
    id: fpId,
    sourceComponentId: comp.id,
    catalogId: comp.catalogId,
    designator: comp.designator,
    value: spec.valueOverride ?? (comp.value || dev.defaultValue),
    partNumber: spec.partNumberOverride ?? dev.partNumber,
    glbPath: spec.glbPathOverride !== undefined ? spec.glbPathOverride : dev.glbPath,
    ...(spec.pcbConnectorKind ? { pcbConnectorKind: spec.pcbConnectorKind } : {}),
    packageName: spec.packageName,
    xMm: 0,
    yMm: 0,
    rotationDeg: 0,
    widthMm: spec.widthMm,
    heightMm: spec.heightMm,
    courtyardPadMm: spec.courtyardPadMm,
    heightTier: spec.heightTier,
    isPolarized: spec.isPolarized,
    isTwoPinAxial: spec.isTwoPinAxial,
    pads,
    polarityNoteFa: spec.polarityNoteFa,
    polarityNoteEn: spec.polarityNoteEn,
  };
}

/**
 * Create a virtual 2-pin 5.08 mm screw/header power connector (J_PWR) for PSU or AC Source feeds.
 */
export function createPowerHeaderFootprint(options: {
  id: string;
  designator: string;
  value: string;
  partNumber: string;
  posPinName: string;
  negPinName: string;
  posNetId: string | null;
  negNetId: string | null;
  isAc?: boolean;
}): PcbFootprint {
  const isAc = Boolean(options.isAc);
  return {
    id: options.id,
    sourceComponentId: options.id,
    catalogId: isAc ? 'pcb-header-ac-2pin' : 'pcb-header-pwr-2pin',
    designator: options.designator,
    value: options.value,
    partNumber: options.partNumber || 'KF301-2P',
    glbPath: '/models/pcb_kf301_2p.glb',
    pcbConnectorKind: 'screw-tb',
    packageName: 'KF301-2P-5.08mm',
    xMm: 0,
    yMm: 0,
    rotationDeg: 0,
    widthMm: 10.2,
    heightMm: 7.6,
    courtyardPadMm: 1.2,
    heightTier: 5,
    isPolarized: true,
    isTwoPinAxial: false,
    pads: [
      {
        id: `${options.id}_pad_1`,
        pinId: '1',
        pinName: options.posPinName,
        localXMm: -2.54,
        localYMm: 0,
        drillMm: 1.1,
        diameterMm: 2.0,
        shape: 'rect',
        netId: options.posNetId,
      },
      {
        id: `${options.id}_pad_2`,
        pinId: '2',
        pinName: options.negPinName,
        localXMm: 2.54,
        localYMm: 0,
        drillMm: 1.1,
        diameterMm: 2.0,
        shape: 'circle',
        netId: options.negNetId,
      },
    ],
    polarityNoteFa: isAc
      ? 'ترمینال ورودی AC دوپین؛ جهت ورودی سیم‌ها را به سمت لبه خارجی برد قرار دهید تا اتصال سیم تغذیه آسان و ایمن باشد.'
      : 'پد مربعی پایه ۱ مربوط به تغذیه مثبت (+V) و پایه ۲ مربوط به زمین (GND) است. دهانه ترمینال باید رو به لبه برد نصب شود.',
    polarityNoteEn: isAc
      ? '2-pin AC power terminal block; face the wire-entry opening outward toward the board edge for safe cable access.'
      : 'Square Pad 1 is positive supply (+V) and Pad 2 is ground (GND). Face the terminal entry outward toward the PCB edge.',
  };
}
