/**
 * CircuitLoft — Live MNA, Digital Logic & IoT Lab Verification & Grading Engine (Phase 14)
 *
 * Evaluates both manually built and Auto-Built student circuits strictly against:
 *  - BOM presence across components, bench instruments, breadboard modules & 3D scene objects
 *  - Electrical safety (0 shorts / 0 power shorts / 0 burned components)
 *  - Active power sources (MATRIX DC PSU, APS-500X AC Source, 6F22 9V Battery)
 *  - Live MNA electrical telemetry, ROLLS MU118 DMM readouts, RIGOL DS1054Z waveforms
 *  - Phase 14 CMOS Digital Logic (`icLogicStates`), 5161AS 7-Segment (`sevenSegStates`),
 *    5mm RGB LED (`rgbLedStates`), and FA-130 DC Motor (`motorStates`) live telemetry.
 */

import { makeHoleKey } from '../breadboardGeometry';
import { getCatalogDevice } from '../catalog';
import { formatEngineeringValue } from '../colorCodes';
import {
  computeRigolWaveformMeasurements,
  createSimulationSignalProvider,
} from '../simulation/mnaEngine';
import type {
  LabBomItem,
  LabCriterionResult,
  LabEvaluationContext,
  LabEvaluationResult,
} from './types';

export interface LabCatalogMatchable {
  catalogId: string;
  numericValue?: number;
  params15?: { nominalValue?: number };
}

type PassiveFamilyKind = 'resistor' | 'cap-nonpol' | 'cap-pol' | 'inductor' | 'potentiometer';

const LAB_CATALOG_EQUIVALENTS: Readonly<Record<string, readonly string[]>> = {
  'diode-1n4733a': ['diode-zener-5v1'],
  'diode-zener-5v1': ['diode-1n4733a'],
  'mosfet-irf9540': ['mosfet-irf9540n'],
  'mosfet-irf9540n': ['mosfet-irf9540'],
};

function classifyPassiveFamily(catalogId: string): PassiveFamilyKind | null {
  if (catalogId.startsWith('res-')) return 'resistor';
  if (catalogId.startsWith('cap-elec-') || catalogId.startsWith('cap-family-electrolytic')) {
    return 'cap-pol';
  }
  if (
    catalogId.startsWith('cap-cer-') ||
    catalogId.startsWith('cap-film-') ||
    catalogId.startsWith('cap-family-ceramic') ||
    catalogId.startsWith('cap-family-film')
  ) {
    return 'cap-nonpol';
  }
  if (catalogId.startsWith('ind-')) return 'inductor';
  if (catalogId.startsWith('pot-')) return 'potentiometer';
  return null;
}

function isAdjustablePassiveFamilyId(catalogId: string): boolean {
  return (
    catalogId.startsWith('res-family-') ||
    catalogId.startsWith('cap-family-') ||
    catalogId.startsWith('ind-family-') ||
    catalogId.startsWith('pot-family-')
  );
}

/**
 * Canonical Phase 28 Lab BOM & Verifier component matcher.
 * Matches exact catalog IDs, bidirectional real-datasheet aliases (`diode-1n4733a` <-> `diode-zener-5v1`,
 * `mosfet-irf9540` <-> `mosfet-irf9540n`), and Phase 20 adjustable passive families (`res-family-*`,
 * `cap-family-*`, `ind-family-*`, `pot-family-*`) when polarity/category matches and the component's
 * effective numeric value is within ±15% of the required SKU's nominal value.
 */
export function matchesLabCatalogRequirement(
  comp: LabCatalogMatchable,
  requiredCatalogId: string
): boolean {
  if (!comp || !comp.catalogId || !requiredCatalogId) return false;
  if (comp.catalogId === requiredCatalogId) return true;

  const aliases = LAB_CATALOG_EQUIVALENTS[requiredCatalogId];
  if (aliases && aliases.includes(comp.catalogId)) return true;

  const placedFamily = classifyPassiveFamily(comp.catalogId);
  const requiredFamily = classifyPassiveFamily(requiredCatalogId);
  if (!placedFamily || placedFamily !== requiredFamily) return false;

  if (!isAdjustablePassiveFamilyId(comp.catalogId) && !isAdjustablePassiveFamilyId(requiredCatalogId)) {
    return false;
  }

  const placedDev = getCatalogDevice(comp.catalogId);
  const reqDev = getCatalogDevice(requiredCatalogId);
  const placedVal =
    typeof comp.numericValue === 'number' && Number.isFinite(comp.numericValue) && comp.numericValue > 0
      ? comp.numericValue
      : typeof comp.params15?.nominalValue === 'number' &&
          Number.isFinite(comp.params15.nominalValue) &&
          comp.params15.nominalValue > 0
        ? comp.params15.nominalValue
        : placedDev?.defaultNumericValue;
  const reqVal = reqDev?.defaultNumericValue;

  if (
    typeof placedVal !== 'number' ||
    !Number.isFinite(placedVal) ||
    placedVal <= 0 ||
    typeof reqVal !== 'number' ||
    !Number.isFinite(reqVal) ||
    reqVal <= 0
  ) {
    return false;
  }

  return Math.abs(placedVal - reqVal) <= reqVal * (0.15 + 1e-9);
}

function countCatalogMatches(ctx: LabEvaluationContext, catalogId: string): number {
  const inComps = ctx.components.filter((c) => matchesLabCatalogRequirement(c, catalogId)).length;
  const inInst = ctx.instruments.filter((i) => i.catalogId === catalogId).length;
  const inMods = ctx.modules.filter((m) => m.catalogId === catalogId).length;
  const inObjs = (ctx.sceneObjects ?? []).filter((o) => o.catalogId === catalogId).length;
  return inComps + inInst + inMods + inObjs;
}

export function checkBomCriterion(
  ctx: LabEvaluationContext,
  bom: LabBomItem[]
): LabCriterionResult {
  const missing: string[] = [];
  for (const item of bom) {
    // Breadboard 830 or Core 630 both satisfy single-breadboard requirement
    let have = countCatalogMatches(ctx, item.catalogId);
    if (item.catalogId === 'bb-830' && have === 0) {
      have = ctx.modules.length;
    }
    if (have < item.qty) {
      missing.push(`${item.labelEn} (${have}/${item.qty})`);
    }
  }
  const passed = missing.length === 0;
  return {
    id: 'bom',
    labelEn: 'Required Components & Instruments Placed',
    labelFa: 'قرارگیری قطعات و تجهیزات مورد نیاز',
    passed,
    measuredText: passed ? `${bom.length}/${bom.length} OK` : missing.slice(0, 2).join(', '),
    targetText: `${bom.length}/${bom.length} parts`,
  };
}

export function checkSafetyCriterion(ctx: LabEvaluationContext): LabCriterionResult {
  const stripShorts = ctx.netlist.shortCircuits.filter((s) => s.severity === 'error').length;
  const powerShorts = ctx.simResult.activePowerShorts.length;
  const burned = ctx.components.filter((c) => c.burnedOut).length;
  const totalFaults = stripShorts + powerShorts + burned;
  const passed = totalFaults === 0;

  let measuredText = '0 faults';
  if (!passed) {
    const parts: string[] = [];
    if (powerShorts > 0) parts.push(`${powerShorts} power short`);
    if (stripShorts > 0) parts.push(`${stripShorts} strip short`);
    if (burned > 0) parts.push(`${burned} burned`);
    measuredText = parts.join(', ');
  }

  return {
    id: 'safety',
    labelEn: 'No Short Circuits or Burned Components',
    labelFa: 'بدون اتصال کوتاه یا سوختگی قطعه',
    passed,
    measuredText,
    targetText: '0 shorts / 0 burned',
  };
}

function getBatterySourceStatus(ctx: LabEvaluationContext): {
  active: boolean;
  voltageV: number;
  currentA: number;
} {
  const bats = ctx.components.filter((c) => c.catalogId === 'battery-9v-6f22' && !c.burnedOut);
  for (const bat of bats) {
    const plusPin = bat.pins.find((p) => p.pinId === '+');
    const minusPin = bat.pins.find((p) => p.pinId === '-');
    const netP = plusPin ? ctx.netlist.holeToNet[makeHoleKey(plusPin.boardId, plusPin.holeId)] : undefined;
    const netM = minusPin ? ctx.netlist.holeToNet[makeHoleKey(minusPin.boardId, minusPin.holeId)] : undefined;
    const wiredP = Boolean(netP && (ctx.netlist.netMembers[netP]?.wireIds.length ?? 0) > 0);
    const wiredM = Boolean(netM && (ctx.netlist.netMembers[netM]?.wireIds.length ?? 0) > 0);
    const tel = ctx.simResult.components[bat.id];
    const vNode =
      netP && netM
        ? Math.abs((ctx.simResult.nodeVoltagesV[netP] ?? 0) - (ctx.simResult.nodeVoltagesV[netM] ?? 0))
        : 0;
    const vTel = tel ? Math.abs(tel.voltageV) : 0;
    const voltageV = Math.max(vNode, vTel);
    const currentA = tel ? Math.abs(tel.currentA) : 0;
    if (wiredP && wiredM && voltageV >= 5.0) {
      return { active: true, voltageV, currentA };
    }
  }
  return { active: false, voltageV: 0, currentA: 0 };
}

export function checkSourceCriterion(
  ctx: LabEvaluationContext,
  required: 'psu' | 'ac' | 'both' | 'battery' | 'psu-or-battery'
): LabCriterionResult {
  const psuOn = Boolean(
    ctx.psu.power && ctx.psu.outputEnabled && ctx.psu.posTarget && ctx.psu.negTarget
  );
  const acOn = Boolean(
    ctx.acSource.power &&
      ctx.acSource.outputEnabled &&
      ctx.acSource.hotTarget &&
      ctx.acSource.neutralTarget
  );
  const bat = getBatterySourceStatus(ctx);

  const passed =
    required === 'psu'
      ? psuOn
      : required === 'ac'
        ? acOn
        : required === 'both'
          ? psuOn && acOn
          : required === 'battery'
            ? bat.active
            : psuOn || bat.active;

  let measuredText: string;
  if (required === 'psu') {
    measuredText = psuOn
      ? `${ctx.psu.ch1ActualV.toFixed(2)} V / ${(ctx.psu.ch1ActualA * 1000).toFixed(1)} mA`
      : 'PSU OFF / Unconnected';
  } else if (required === 'ac') {
    measuredText = acOn
      ? `${ctx.acSource.actualVrms.toFixed(1)} Vrms @ ${ctx.acSource.freqHz} Hz`
      : 'AC OFF / Unconnected';
  } else if (required === 'both') {
    measuredText =
      psuOn && acOn
        ? `DC ${ctx.psu.ch1ActualV.toFixed(1)} V + AC ${ctx.acSource.vrms.toFixed(2)} Vrms`
        : `DC:${psuOn ? 'ON' : 'OFF'} / AC:${acOn ? 'ON' : 'OFF'}`;
  } else if (required === 'battery') {
    measuredText = bat.active
      ? `9V 6F22 (${bat.voltageV.toFixed(2)} V / ${(bat.currentA * 1000).toFixed(1)} mA)`
      : '9V Battery Unconnected';
  } else {
    measuredText = bat.active
      ? `9V Battery (${bat.voltageV.toFixed(2)} V)`
      : psuOn
        ? `PSU (${ctx.psu.ch1ActualV.toFixed(2)} V)`
        : 'No DC Source Connected';
  }

  const labelEn =
    required === 'psu'
      ? 'DC Power Supply Active'
      : required === 'ac'
        ? 'AC Power Source Active'
        : required === 'both'
          ? 'DC Supply & AC Signal Active'
          : required === 'battery'
            ? '9V 6F22 Battery Connected'
            : 'DC Power Source Active (9V Battery / PSU)';

  const labelFa =
    required === 'psu'
      ? 'روشن و متصل بودن منبع تغذیه DC'
      : required === 'ac'
        ? 'روشن و متصل بودن منبع متناوب AC'
        : required === 'both'
          ? 'اتصال هم‌زمان تغذیه DC و سیگنال AC'
          : required === 'battery'
            ? 'اتصال صحیح باتری ۹ ولت 6F22'
            : 'اتصال منبع تغذیه DC (باتری ۹ ولت یا PSU)';

  const targetText =
    required === 'both'
      ? 'DC ON + AC ON'
      : required === 'battery'
        ? '9V Battery Wired'
        : required === 'psu-or-battery'
          ? '9V Battery / PSU ON'
          : 'Output ON';

  return {
    id: 'source',
    labelEn,
    labelFa,
    passed,
    measuredText,
    targetText,
  };
}

export interface ComponentCheckOptions {
  id: string;
  catalogId: string;
  designator?: string;
  labelEn: string;
  labelFa: string;
  metric: 'voltageAbs' | 'currentAbs' | 'ledBrightness';
  min: number;
  max?: number;
  unit: string;
  targetText: string;
}

export function checkComponentMetricCriterion(
  ctx: LabEvaluationContext,
  opts: ComponentCheckOptions
): LabCriterionResult {
  const matching = ctx.components.filter(
    (c) =>
      matchesLabCatalogRequirement(c, opts.catalogId) &&
      !c.burnedOut &&
      (!opts.designator || c.designator === opts.designator)
  );
  let bestVal: number | null = null;
  let passed = false;

  for (const c of matching) {
    const tel = ctx.simResult.components[c.id];
    if (!tel) continue;
    const val =
      opts.metric === 'voltageAbs'
        ? Math.abs(tel.voltageV)
        : opts.metric === 'currentAbs'
          ? Math.abs(tel.currentA)
          : tel.ledBrightness;

    const ok = val >= opts.min && (opts.max === undefined || val <= opts.max);
    if (bestVal === null || ok || val > bestVal) {
      bestVal = val;
    }
    if (ok) {
      passed = true;
      bestVal = val;
      break;
    }
  }

  let measuredText = '—';
  if (bestVal !== null) {
    if (opts.metric === 'ledBrightness') {
      measuredText = `${Math.round(bestVal * 100)}%`;
    } else {
      measuredText = formatEngineeringValue(bestVal, opts.unit);
    }
  }

  return {
    id: opts.id,
    labelEn: opts.labelEn,
    labelFa: opts.labelFa,
    passed,
    measuredText,
    targetText: opts.targetText,
  };
}

export interface PinVoltageDiffCheckOptions {
  id: string;
  catalogId: string;
  designator?: string;
  posPinId: string;
  negPinId: string;
  labelEn: string;
  labelFa: string;
  minV: number;
  maxV?: number;
  targetText: string;
}

export function checkPinVoltageDiffCriterion(
  ctx: LabEvaluationContext,
  opts: PinVoltageDiffCheckOptions
): LabCriterionResult {
  const matching = ctx.components.filter(
    (c) =>
      matchesLabCatalogRequirement(c, opts.catalogId) &&
      !c.burnedOut &&
      (!opts.designator || c.designator === opts.designator)
  );

  let bestDiff: number | null = null;
  let passed = false;

  for (const comp of matching) {
    const pPos = comp.pins.find((p) => p.pinId === opts.posPinId);
    const pNeg = comp.pins.find((p) => p.pinId === opts.negPinId);
    if (!pPos || !pNeg) continue;
    const netPos = ctx.netlist.holeToNet[makeHoleKey(pPos.boardId, pPos.holeId)];
    const netNeg = ctx.netlist.holeToNet[makeHoleKey(pNeg.boardId, pNeg.holeId)];
    if (!netPos || !netNeg) continue;
    const diff =
      (ctx.simResult.nodeVoltagesV[netPos] ?? 0) - (ctx.simResult.nodeVoltagesV[netNeg] ?? 0);
    const ok = diff >= opts.minV && (opts.maxV === undefined || diff <= opts.maxV);
    if (bestDiff === null || ok || Math.abs(diff) > Math.abs(bestDiff)) {
      bestDiff = diff;
    }
    if (ok) {
      passed = true;
      bestDiff = diff;
      break;
    }
  }

  return {
    id: opts.id,
    labelEn: opts.labelEn,
    labelFa: opts.labelFa,
    passed,
    measuredText: bestDiff !== null ? `${bestDiff.toFixed(2)} V` : '—',
    targetText: opts.targetText,
  };
}

export interface DmmCheckOptions {
  id: string;
  labelEn: string;
  labelFa: string;
  minAbs: number;
  maxAbs: number;
  targetText: string;
}

export function checkDmmCriterion(
  ctx: LabEvaluationContext,
  opts: DmmCheckOptions
): LabCriterionResult {
  const dmm = ctx.simResult.dmmTelemetry;
  const val = dmm.value;
  const connected = Boolean(
    ctx.multimeter.power && ctx.multimeter.redTarget && ctx.multimeter.blackTarget && val !== null
  );
  const absVal = val !== null ? Math.abs(val) : 0;
  const passed = connected && !dmm.overload && absVal >= opts.minAbs && absVal <= opts.maxAbs;

  return {
    id: opts.id,
    labelEn: opts.labelEn,
    labelFa: opts.labelFa,
    passed,
    measuredText: connected ? dmm.formatted : 'DMM Unconnected',
    targetText: opts.targetText,
  };
}

export interface SevenSegCheckOptions {
  id: string;
  labelEn: string;
  labelFa: string;
  targetText: string;
  designator?: string;
  expectedChars?: string[];
  minLitSegments?: number;
  minPassingDisplays?: number;
}

export function checkSevenSegCriterion(
  ctx: LabEvaluationContext,
  opts: SevenSegCheckOptions
): LabCriterionResult {
  const displays = ctx.components.filter(
    (c) =>
      (c.catalogId === 'display-7seg-5161as' || c.catalogId === 'display-7seg-bcd4') &&
      !c.burnedOut &&
      (!opts.designator || c.designator === opts.designator)
  );
  const minRequired = opts.minPassingDisplays ?? 1;
  const minLit = opts.minLitSegments ?? 2;

  let passingCount = 0;
  const observedChars: string[] = [];

  for (const disp of displays) {
    const st = ctx.simResult.sevenSegStates?.[disp.id];
    if (!st) continue;
    const litCount = [st.a, st.b, st.c, st.d, st.e, st.f, st.g].filter((v) => v >= 0.25).length;
    observedChars.push(st.digitChar || ' ');
    const charOk = !opts.expectedChars || opts.expectedChars.includes(st.digitChar);
    if (litCount >= minLit && charOk) {
      passingCount++;
    }
  }

  const passed = passingCount >= minRequired;
  let measuredText = 'Display OFF';
  if (observedChars.length > 0) {
    measuredText =
      minRequired > 1
        ? `${passingCount}/${minRequired} digits (${observedChars.join('')})`
        : `Digit '${observedChars[0]}'`;
  }

  return {
    id: opts.id,
    labelEn: opts.labelEn,
    labelFa: opts.labelFa,
    passed,
    measuredText,
    targetText: opts.targetText,
  };
}

export interface RgbLedCheckOptions {
  id: string;
  labelEn: string;
  labelFa: string;
  targetText: string;
  minR?: number;
  minG?: number;
  minB?: number;
  minAnyChannel?: number;
  minLitChannels?: number;
}

export function checkRgbLedCriterion(
  ctx: LabEvaluationContext,
  opts: RgbLedCheckOptions
): LabCriterionResult {
  const leds = ctx.components.filter((c) => c.catalogId === 'led-rgb-5mm' && !c.burnedOut);
  let bestText = 'RGB OFF';
  let passed = false;

  for (const led of leds) {
    const st = ctx.simResult.rgbLedStates?.[led.id];
    if (!st) continue;
    const litChannels = [st.r, st.g, st.b].filter((v) => v >= 0.15).length;
    const maxCh = Math.max(st.r, st.g, st.b);
    const ok =
      (opts.minR === undefined || st.r >= opts.minR) &&
      (opts.minG === undefined || st.g >= opts.minG) &&
      (opts.minB === undefined || st.b >= opts.minB) &&
      (opts.minAnyChannel === undefined || maxCh >= opts.minAnyChannel) &&
      (opts.minLitChannels === undefined || litChannels >= opts.minLitChannels);

    bestText = `R:${Math.round(st.r * 100)}% G:${Math.round(st.g * 100)}% B:${Math.round(st.b * 100)}%`;
    if (ok) {
      passed = true;
      break;
    }
  }

  return {
    id: opts.id,
    labelEn: opts.labelEn,
    labelFa: opts.labelFa,
    passed,
    measuredText: bestText,
    targetText: opts.targetText,
  };
}

export interface MotorCheckOptions {
  id: string;
  labelEn: string;
  labelFa: string;
  targetText: string;
  minAbsRpm?: number;
  minVoltageAbs?: number;
}

export function checkMotorCriterion(
  ctx: LabEvaluationContext,
  opts: MotorCheckOptions
): LabCriterionResult {
  const motors = ctx.components.filter((c) => c.catalogId === 'motor-dc-fa130' && !c.burnedOut);
  let bestText = 'Motor Stopped (0 RPM)';
  let passed = false;

  for (const mot of motors) {
    const st = ctx.simResult.motorStates?.[mot.id];
    const tel = ctx.simResult.components[mot.id];
    const rpm = st ? Math.abs(st.rpm) : 0;
    const vAbs = st ? Math.abs(st.voltageV) : Math.abs(tel?.voltageV ?? 0);
    const ok =
      (opts.minAbsRpm === undefined || rpm >= opts.minAbsRpm) &&
      (opts.minVoltageAbs === undefined || vAbs >= opts.minVoltageAbs);
    bestText = `${Math.round(rpm)} RPM (${vAbs.toFixed(2)} V)`;
    if (ok) {
      passed = true;
      break;
    }
  }

  return {
    id: opts.id,
    labelEn: opts.labelEn,
    labelFa: opts.labelFa,
    passed,
    measuredText: bestText,
    targetText: opts.targetText,
  };
}

export interface IcLogicCheckOptions {
  id: string;
  catalogId: string;
  designator?: string;
  labelEn: string;
  labelFa: string;
  targetText: string;
  expectedPins?: Record<string, 'H' | 'L'>;
  expectedDecodedDigits?: string[];
  minPassingCount?: number;
}

export function checkIcLogicCriterion(
  ctx: LabEvaluationContext,
  opts: IcLogicCheckOptions
): LabCriterionResult {
  const ics = ctx.components.filter(
    (c) =>
      matchesLabCatalogRequirement(c, opts.catalogId) &&
      !c.burnedOut &&
      (!opts.designator || c.designator === opts.designator)
  );
  const minCount = opts.minPassingCount ?? 1;

  let passingCount = 0;
  let lastSummary = 'IC Unpowered';

  for (const ic of ics) {
    const st = ctx.simResult.icLogicStates?.[ic.id];
    if (!st) continue;
    let ok = st.powered;

    const pinReport: string[] = [];
    if (opts.expectedPins) {
      for (const [pinId, expected] of Object.entries(opts.expectedPins)) {
        const actual = st.pinStates[pinId] ?? 'Z';
        pinReport.push(`${pinId}=${actual}`);
        if (actual !== expected) ok = false;
      }
    }
    if (opts.expectedDecodedDigits) {
      const dec = st.decodedDigit ?? ' ';
      pinReport.push(`Digit='${dec}'`);
      if (!opts.expectedDecodedDigits.includes(dec)) ok = false;
    }

    lastSummary = st.powered
      ? `VCC=${st.vccV.toFixed(1)}V${pinReport.length > 0 ? ` · ${pinReport.join(' ')}` : ''}`
      : 'IC Unpowered';

    if (ok) {
      passingCount++;
    }
  }

  const passed = passingCount >= minCount;
  const measuredText =
    minCount > 1 ? `${passingCount}/${minCount} active` : lastSummary;

  return {
    id: opts.id,
    labelEn: opts.labelEn,
    labelFa: opts.labelFa,
    passed,
    measuredText,
    targetText: opts.targetText,
  };
}

export interface RigolWaveformCheckOptions {
  id: string;
  labelEn: string;
  labelFa: string;
  targetText: string;
  minVpp?: number;
  maxVpp?: number;
  minVmax?: number;
  maxVmax?: number;
  minVmin?: number;
  maxVmin?: number;
  minVavg?: number;
  maxVavg?: number;
  minFreqHz?: number;
  maxFreqHz?: number;
}

export function sampleRigolCh1Metrics(ctx: LabEvaluationContext) {
  const probe = ctx.rigol.channels[1]?.probeTarget;
  if (!probe || probe.kind !== 'hole') return null;

  const provider = createSimulationSignalProvider({
    getSimResult: () => ctx.simResult,
    getNetlist: () => ctx.netlist,
    getFidelity: () => ctx.simResult.fidelity,
  });

  const timeSpanS = Math.max(1e-5, (ctx.rigol.timeScaleUs * 12) / 1e6);
  const frame = provider.sampleChannel(1, probe, timeSpanS, 512, 0);
  const metrics = computeRigolWaveformMeasurements(frame);
  return { frame, metrics };
}

export function checkRigolCh1Criterion(
  ctx: LabEvaluationContext,
  opts: RigolWaveformCheckOptions
): LabCriterionResult {
  const sampled = sampleRigolCh1Metrics(ctx);
  if (!sampled) {
    return {
      id: opts.id,
      labelEn: opts.labelEn,
      labelFa: opts.labelFa,
      passed: false,
      measuredText: 'CH1 Unconnected',
      targetText: opts.targetText,
    };
  }

  const m = sampled.metrics;
  const vpp = m.vpp ?? 0;
  const vmax = m.vmax ?? 0;
  const vmin = m.vmin ?? 0;
  const vavg = m.vavg ?? 0;
  const freq = m.freq ?? 0;

  let passed = true;
  if (opts.minVpp !== undefined && vpp < opts.minVpp) passed = false;
  if (opts.maxVpp !== undefined && vpp > opts.maxVpp) passed = false;
  if (opts.minVmax !== undefined && vmax < opts.minVmax) passed = false;
  if (opts.maxVmax !== undefined && vmax > opts.maxVmax) passed = false;
  if (opts.minVmin !== undefined && vmin < opts.minVmin) passed = false;
  if (opts.maxVmin !== undefined && vmin > opts.maxVmin) passed = false;
  if (opts.minVavg !== undefined && vavg < opts.minVavg) passed = false;
  if (opts.maxVavg !== undefined && vavg > opts.maxVavg) passed = false;
  if (opts.minFreqHz !== undefined && freq < opts.minFreqHz) passed = false;
  if (opts.maxFreqHz !== undefined && freq > opts.maxFreqHz) passed = false;

  const summaryParts: string[] = [];
  if (opts.minVpp !== undefined || opts.maxVpp !== undefined) {
    summaryParts.push(`Vpp=${vpp.toFixed(2)}V`);
  }
  if (opts.minVavg !== undefined || opts.maxVavg !== undefined) {
    summaryParts.push(`Vavg=${vavg.toFixed(2)}V`);
  }
  if (opts.minVmax !== undefined || opts.maxVmax !== undefined) {
    summaryParts.push(`Vmax=${vmax.toFixed(2)}V`);
  }
  if (opts.minVmin !== undefined || opts.maxVmin !== undefined) {
    summaryParts.push(`Vmin=${vmin.toFixed(2)}V`);
  }
  if (opts.minFreqHz !== undefined || opts.maxFreqHz !== undefined) {
    summaryParts.push(
      `f=${freq >= 1000 ? `${(freq / 1000).toFixed(2)}kHz` : freq < 10 ? `${freq.toFixed(2)}Hz` : `${freq.toFixed(0)}Hz`}`
    );
  }

  return {
    id: opts.id,
    labelEn: opts.labelEn,
    labelFa: opts.labelFa,
    passed,
    measuredText: summaryParts.join(' · ') || `Vpp=${vpp.toFixed(2)}V`,
    targetText: opts.targetText,
  };
}

export function buildLabEvaluationResult(
  labId: string,
  criteria: LabCriterionResult[]
): LabEvaluationResult {
  const passedCount = criteria.filter((c) => c.passed).length;
  const passed = criteria.length > 0 && passedCount === criteria.length;

  return {
    labId,
    passed,
    criteria,
    summaryEn: passed
      ? `All ${criteria.length}/${criteria.length} engineering checks passed!`
      : `${passedCount}/${criteria.length} checks passed — review highlighted criteria.`,
    summaryFa: passed
      ? `تمامی ${criteria.length} شرط مهندسی آزمایش با موفقیت پاس شد!`
      : `${passedCount} از ${criteria.length} شرط پاس شد — موارد قرمز را بررسی کنید.`,
    evaluatedAt: new Date().toISOString(),
  };
}
