/**
 * CircuitLoft — Live Interactive Physics Engine for All 32 Component Lessons
 *
 * Drives real-time telemetry, thermal ODE heating, realistic permanent burnout,
 * 3D cutaway visual parameters (flowSpeed, fluxIntensity, depletionWidth,
 * channelConductance, ledBrightness, chargeLevel), and live SVG physics curves.
 */

import { getDefaultParams15 } from '../catalog';
import { AMBIENT_TEMP_C, stepComponentThermalAndBurnout } from '../simulation/thermal';
import type { BurnReason } from '../contracts';
import type {
  LearningComponentId,
  LearningControlValues,
  LessonChartPoint,
  LessonPhysicsOutput,
  LessonStatusTone,
} from './types';

function num(controls: LearningControlValues, key: string, fallback: number): number {
  const v = controls[key];
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function bool(controls: LearningControlValues, key: string, fallback: boolean): boolean {
  const v = controls[key];
  return typeof v === 'boolean' ? v : fallback;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function makeBaseOutput(lessonId: LearningComponentId, maxTempC: number): LessonPhysicsOutput {
  return {
    lessonId,
    voltageV: 0,
    currentA: 0,
    powerW: 0,
    tempC: AMBIENT_TEMP_C,
    maxTempC,
    burnedOut: false,
    burnReason: null,
    statusBadgeFa: 'سالم',
    statusBadgeEn: 'Healthy',
    statusTone: 'ok',
    flowSpeed: 0,
    flowDirection: 0,
    fluxIntensity: 0,
    depletionWidth: 0.35,
    channelConductance: 0,
    ledBrightness: 0,
    chargeLevel: 0,
    secondaryV: 0,
    outputV: 0,
    operatingRegion: null,
    chartTitleLtr: 'I–V Curve',
    chartXLabelLtr: 'V (V)',
    chartYLabelLtr: 'I (mA)',
    chartKind: 'iv',
    chartPoints: [],
  };
}

function burnedStatus(reason: BurnReason | null): { fa: string; en: string } {
  switch (reason) {
    case 'reverse_polarity':
      return { fa: 'سوخته! (قطبیت معکوس)', en: 'BURNED! (Reverse Polarity)' };
    case 'overvoltage':
      return { fa: 'سوخته! (اضافه‌ولتاژ)', en: 'BURNED! (Over-Voltage)' };
    case 'overcurrent':
      return { fa: 'سوخته! (اضافه‌جریان)', en: 'BURNED! (Over-Current)' };
    case 'fuse_blown':
      return { fa: 'فیوز ذوب شد! (مدار باز)', en: 'FUSE BLOWN! (Open Circuit)' };
    default:
      return { fa: 'سوخته! (داغ‌شدن بیش از حد)', en: 'BURNED! (Over-Temp)' };
  }
}

/**
 * Evaluate one interactive physics step for a 3D Learning Studio component lesson.
 */
export function evaluateComponentLessonPhysics(
  lessonId: LearningComponentId,
  controls: LearningControlValues,
  prevState: LessonPhysicsOutput | null,
  dtSec: number
): LessonPhysicsOutput {
  const dt = clamp(Number.isFinite(dtSec) ? dtSec : 0.05, 0.005, 0.25);
  const prevSame = prevState && prevState.lessonId === lessonId ? prevState : null;
  const prevTemp = prevSame?.tempC ?? AMBIENT_TEMP_C;
  const alreadyBurned = prevSame?.burnedOut ?? false;
  const prevReason = prevSame?.burnReason ?? null;

  // =========================================================================
  // 1. AXIAL FILM RESISTOR
  // =========================================================================
  if (lessonId === 'resistor') {
    const v = num(controls, 'voltageV', 5);
    const r = Math.max(10, num(controls, 'resistanceOhms', 1000));
    const params = {
      ...getDefaultParams15('res-1k'),
      nominalValue: r,
      ratedPowerW: 0.25,
      thermalResistanceCPerW: 260,
      thermalCapacitanceJPerC: 0.022,
      maxTempC: 155,
      maxVoltageV: 250,
      maxCurrentA: 1.5,
    };

    const rawI = alreadyBurned ? 0 : v / r;
    const rawP = alreadyBurned ? 0 : v * rawI;
    const th = stepComponentThermalAndBurnout({
      catalogId: 'res-1k',
      prevTempC: prevTemp,
      alreadyBurnedOut: alreadyBurned,
      prevBurnReason: prevReason,
      voltageV: v,
      currentA: rawI,
      powerW: rawP,
      params15: params,
      dtSec: dt,
    });

    const effI = th.burnedOut ? 0 : rawI;
    const effP = th.burnedOut ? 0 : rawP;

    const pts: LessonChartPoint[] = [];
    for (let x = 0; x <= 35; x += 2.5) {
      pts.push({ x, y: (x / r) * 1000 });
    }

    const out = makeBaseOutput(lessonId, params.maxTempC);
    out.voltageV = v;
    out.currentA = effI;
    out.powerW = effP;
    out.tempC = th.tempC;
    out.burnedOut = th.burnedOut;
    out.burnReason = th.burnReason;
    out.flowDirection = effI > 1e-5 ? 1 : 0;
    out.flowSpeed = effI > 1e-5 ? clamp(Math.log10(1 + effI * 1000) / 2.2, 0.12, 1.5) : 0;
    out.chartTitleLtr = `Ohm's Law I–V (R = ${r >= 1000 ? `${r / 1000}kΩ` : `${r}Ω`})`;
    out.chartXLabelLtr = 'V (V)';
    out.chartYLabelLtr = 'I (mA)';
    out.chartKind = 'iv';
    out.chartPoints = pts;
    out.highlightX = v;
    out.highlightY = effI * 1000;

    if (th.burnedOut) {
      const b = burnedStatus(th.burnReason);
      out.statusBadgeFa = b.fa;
      out.statusBadgeEn = b.en;
      out.statusTone = 'danger';
    } else if (effP > 0.25 || th.tempC > 85) {
      out.statusBadgeFa = 'داغ — بیش از توان ۱/۴ وات!';
      out.statusBadgeEn = 'Overheating (> 0.25 W)!';
      out.statusTone = 'warn';
    } else if (effI < 1e-5) {
      out.statusBadgeFa = 'بدون جریان';
      out.statusBadgeEn = 'Idle (0 V)';
      out.statusTone = 'idle';
    } else {
      out.statusBadgeFa = 'ایمن و پایدار';
      out.statusBadgeEn = 'Safe Linear Operation';
      out.statusTone = 'ok';
    }
    return out;
  }

  // =========================================================================
  // 2. ELECTROLYTIC CAPACITOR
  // =========================================================================
  if (lessonId === 'capacitor') {
    const vSource = num(controls, 'voltageV', 12);
    const charging = bool(controls, 'charging', true);
    const maxRatedV = 25;
    const prevCharge = prevSame?.chargeLevel ?? (charging && vSource > 0 ? clamp(vSource / maxRatedV, 0, 1) * 0.4 : 0);

    const targetV = charging ? vSource : 0;
    const prevCapV = prevCharge * maxRatedV * (vSource < 0 && charging ? -1 : 1);
    const tau = 0.45; // Visual charging/discharging time constant (s)
    const nextCapV = alreadyBurned
      ? 0
      : targetV + (prevCapV - targetV) * Math.exp(-dt / tau);
    const rSeries = 220;
    const rawI = alreadyBurned ? 0 : (targetV - nextCapV) / rSeries;

    let burnedOut = alreadyBurned;
    let burnReason: BurnReason | null = prevReason;
    let tempC = prevTemp;

    if (!burnedOut) {
      if (charging && vSource < -1.5) {
        burnedOut = true;
        burnReason = 'reverse_polarity';
        tempC = 148;
      } else if (charging && vSource > 26.0) {
        burnedOut = true;
        burnReason = 'overvoltage';
        tempC = 152;
      } else {
        const pHeat = Math.abs(rawI * rawI * 12);
        const tTarget = AMBIENT_TEMP_C + pHeat * 80;
        tempC = Number((tTarget + (prevTemp - tTarget) * Math.exp(-dt / 0.4)).toFixed(2));
      }
    } else {
      tempC = Number((AMBIENT_TEMP_C + (prevTemp - AMBIENT_TEMP_C) * Math.exp(-dt / 1.2)).toFixed(2));
    }

    const effI = burnedOut ? 0 : rawI;
    const chargeLevel = burnedOut ? 0 : clamp(Math.abs(nextCapV) / maxRatedV, 0, 1);

    // RC exponential V(t) & I(t) curves over 0..5 tau
    const ptsV: LessonChartPoint[] = [];
    const ptsI: LessonChartPoint[] = [];
    const vRef = Math.max(1, Math.abs(vSource));
    for (let k = 0; k <= 25; k++) {
      const tNorm = (k / 25) * 5;
      const e = Math.exp(-tNorm);
      ptsV.push({ x: tNorm, y: charging ? vRef * (1 - e) : vRef * e });
      ptsI.push({ x: tNorm, y: charging ? (vRef / rSeries) * 1000 * e : -(vRef / rSeries) * 1000 * e });
    }

    const ratio = vRef > 0.1 ? clamp(Math.abs(nextCapV) / vRef, 0, 0.995) : 0;
    const curTNorm = charging
      ? -Math.log(Math.max(0.01, 1 - ratio))
      : -Math.log(Math.max(0.01, ratio));

    const out = makeBaseOutput(lessonId, 105);
    out.voltageV = burnedOut ? 0 : Number(nextCapV.toFixed(2));
    out.currentA = effI;
    out.powerW = Math.abs(out.voltageV * effI);
    out.tempC = tempC;
    out.burnedOut = burnedOut;
    out.burnReason = burnReason;
    out.chargeLevel = Number(chargeLevel.toFixed(3));
    out.flowDirection = Math.abs(effI) < 5e-4 ? 0 : effI > 0 ? 1 : -1;
    out.flowSpeed = Math.abs(effI) < 5e-4 ? 0 : clamp(Math.abs(effI) * 18, 0.12, 1.4);
    out.chartTitleLtr = charging ? 'RC Charge V_C(t) & I(t)' : 'RC Discharge V_C(t) & I(t)';
    out.chartXLabelLtr = 't / τ';
    out.chartYLabelLtr = 'V_C (V)';
    out.chartKind = 'rc';
    out.chartPoints = ptsV;
    out.chartPoints2 = ptsI;
    out.highlightX = clamp(curTNorm, 0, 5);
    out.highlightY = Math.abs(out.voltageV);

    if (burnedOut) {
      const b = burnedStatus(burnReason);
      out.statusBadgeFa = b.fa;
      out.statusBadgeEn = b.en;
      out.statusTone = 'danger';
    } else if (!charging && chargeLevel < 0.03) {
      out.statusBadgeFa = 'کاملاً تخلیه شده';
      out.statusBadgeEn = 'Discharged (0 V)';
      out.statusTone = 'idle';
    } else if (charging && Math.abs(effI) < 0.002) {
      out.statusBadgeFa = 'شارژ کامل (ذخیره پایدار)';
      out.statusBadgeEn = 'Fully Charged';
      out.statusTone = 'ok';
    } else if (charging) {
      out.statusBadgeFa = 'در حال شارژ...';
      out.statusBadgeEn = 'Charging...';
      out.statusTone = 'ok';
    } else {
      out.statusBadgeFa = 'در حال تخلیه (دشارژ)...';
      out.statusBadgeEn = 'Discharging...';
      out.statusTone = 'warn';
    }
    return out;
  }

  // =========================================================================
  // 3. AXIAL FERRITE INDUCTOR
  // =========================================================================
  if (lessonId === 'inductor') {
    const v = num(controls, 'voltageV', 5);
    const freqKhz = num(controls, 'freqKhz', 5);
    const L = 500e-6; // 500 µH ferrite inductor: X_L ≈ 15.7 Ω @ 5 kHz -> cool ~317 mA, strong B-flux!
    const rCoil = 1.2; // Ω copper winding resistance (high DC current at 0 kHz -> coil overheat!)
    const xl = 2 * Math.PI * (freqKhz * 1000) * L;
    const z = Math.hypot(rCoil, xl);

    const rawI = alreadyBurned ? 0 : v / z;
    const rawP = alreadyBurned ? 0 : rawI * rawI * rCoil;

    const params = {
      ...getDefaultParams15('ind-axial-100u'),
      ratedPowerW: 0.5,
      thermalResistanceCPerW: 180,
      thermalCapacitanceJPerC: 0.024,
      maxTempC: 130,
      maxCurrentA: 2.0,
    };

    const th = stepComponentThermalAndBurnout({
      catalogId: 'ind-axial-100u',
      prevTempC: prevTemp,
      alreadyBurnedOut: alreadyBurned,
      prevBurnReason: prevReason,
      voltageV: v,
      currentA: rawI,
      powerW: rawP,
      params15: params,
      dtSec: dt,
    });

    const effI = th.burnedOut ? 0 : rawI;
    const effP = th.burnedOut ? 0 : rawP;
    const flux = th.burnedOut ? 0 : clamp(effI / 0.52, 0, 1);

    // Frequency response I(f) over 0..50 kHz
    const pts: LessonChartPoint[] = [];
    for (let f = 0; f <= 50; f += 2.5) {
      const zf = Math.hypot(rCoil, 2 * Math.PI * f * 1000 * L);
      pts.push({ x: f, y: Math.min(1500, (v / zf) * 1000) });
    }

    const out = makeBaseOutput(lessonId, params.maxTempC);
    out.voltageV = v;
    out.currentA = effI;
    out.powerW = effP;
    out.tempC = th.tempC;
    out.burnedOut = th.burnedOut;
    out.burnReason = th.burnReason;
    out.reactanceOhms = Number(xl.toFixed(2));
    out.fluxIntensity = Number(flux.toFixed(3));
    out.flowDirection = effI > 1e-4 ? 1 : 0;
    out.flowSpeed = effI > 1e-4 ? clamp(effI * 1.8, 0.14, 1.5) : 0;
    out.chartTitleLtr = `Inductive Reactance I(f)  (X_L = ${xl.toFixed(1)} Ω)`;
    out.chartXLabelLtr = 'f (kHz)';
    out.chartYLabelLtr = 'I (mA)';
    out.chartKind = 'iv';
    out.chartPoints = pts;
    out.highlightX = freqKhz;
    out.highlightY = Math.min(1500, effI * 1000);

    if (th.burnedOut) {
      const b = burnedStatus(th.burnReason);
      out.statusBadgeFa = b.fa;
      out.statusBadgeEn = b.en;
      out.statusTone = 'danger';
    } else if (freqKhz === 0 && v > 1.2) {
      out.statusBadgeFa = 'هشدار DC — اتصال کوتاه سلف!';
      out.statusBadgeEn = 'DC Warning — Coil Heating!';
      out.statusTone = 'warn';
    } else if (effI < 1e-4) {
      out.statusBadgeFa = 'بدون شار مغناطیسی';
      out.statusBadgeEn = 'Zero Flux (0 V)';
      out.statusTone = 'idle';
    } else {
      out.statusBadgeFa = 'شار مغناطیسی پایدار';
      out.statusBadgeEn = 'Active Magnetic B-Field';
      out.statusTone = 'ok';
    }
    return out;
  }

  // =========================================================================
  // 4. SILICON DIODE (1N4007)
  // =========================================================================
  if (lessonId === 'diode') {
    const v = num(controls, 'voltageV', 1.5);
    const vf = 0.7;
    const rSeries = 2.0; // Ω internal + test lead resistance

    const diodeCurrent = (vd: number): number => {
      if (vd <= 0) return -1e-6 * Math.abs(vd);
      if (vd < 0.45) return 0.001 * Math.exp((vd - vf) / 0.045);
      // Smooth exponential knee transitioning into linear series R slope
      const knee = Math.max(0, vd - 0.65);
      return knee / rSeries + 0.004 * Math.exp(Math.min(0, (vd - 0.65) / 0.05));
    };

    const rawI = alreadyBurned ? 0 : diodeCurrent(v);
    const rawP = alreadyBurned ? 0 : Math.abs(v * rawI);

    // Depletion width: 0.08 (thin forward > 0.7V) -> 0.35 (0V) -> 1.0 (wide reverse -15V)
    const depletionWidth =
      v >= vf
        ? clamp(0.08 + 0.04 * Math.exp(-(v - vf) * 3), 0.08, 0.14)
        : v >= 0
          ? 0.35 - (v / vf) * 0.25
          : clamp(0.35 + (Math.abs(v) / 15) * 0.65, 0.35, 1.0);

    const params = {
      ...getDefaultParams15('diode-1n4007'),
      ratedPowerW: 0.9,
      thermalResistanceCPerW: 110,
      thermalCapacitanceJPerC: 0.018,
      maxTempC: 150,
      maxCurrentA: 0.85,
    };

    const th = stepComponentThermalAndBurnout({
      catalogId: 'diode-1n4007',
      prevTempC: prevTemp,
      alreadyBurnedOut: alreadyBurned,
      prevBurnReason: prevReason,
      voltageV: v,
      currentA: rawI,
      powerW: rawP,
      params15: params,
      dtSec: dt,
    });

    // Forward voltage above 2.5 V pushes heavy over-current (> 0.9 A, P > 2.3 W)
    let burnedOut = th.burnedOut;
    let burnReason = th.burnReason;
    let tempC = th.tempC;
    if (!burnedOut && v > 2.5 && rawI > 0.9) {
      // Accelerate thermal rise cleanly above 2.5V so students see clear over-current failure
      const nextT = tempC + dt * 120 * (v - 2.3);
      tempC = Number(nextT.toFixed(2));
      if (tempC >= params.maxTempC) {
        burnedOut = true;
        burnReason = 'overcurrent';
      }
    }

    const effI = burnedOut ? 0 : rawI;
    const effP = burnedOut ? 0 : rawP;

    const pts: LessonChartPoint[] = [];
    for (let x = -15; x <= 3.0; x += 0.5) {
      pts.push({ x, y: Math.min(1200, diodeCurrent(x) * 1000) });
    }

    const out = makeBaseOutput(lessonId, params.maxTempC);
    out.voltageV = v;
    out.currentA = effI;
    out.powerW = effP;
    out.tempC = tempC;
    out.burnedOut = burnedOut;
    out.burnReason = burnReason;
    out.depletionWidth = Number(depletionWidth.toFixed(3));
    out.flowDirection = effI > 0.001 ? 1 : 0;
    out.flowSpeed = effI > 0.001 ? clamp(Math.log10(1 + effI * 400) / 1.8, 0.15, 1.5) : 0;
    out.chartTitleLtr = '1N4007 Shockley I–V Curve';
    out.chartXLabelLtr = 'V_D (V)';
    out.chartYLabelLtr = 'I_D (mA)';
    out.chartKind = 'iv';
    out.chartPoints = pts;
    out.highlightX = clamp(v, -15, 3.0);
    out.highlightY = Math.min(1200, effI * 1000);

    if (burnedOut) {
      const b = burnedStatus(burnReason);
      out.statusBadgeFa = b.fa;
      out.statusBadgeEn = b.en;
      out.statusTone = 'danger';
    } else if (v > 2.5) {
      out.statusBadgeFa = 'اضافه‌جریان شدید (خطر سوختن!)';
      out.statusBadgeEn = 'Forward Over-Current!';
      out.statusTone = 'warn';
    } else if (v >= 0.65) {
      out.statusBadgeFa = 'بایاس مستقیم (هدایت فعال)';
      out.statusBadgeEn = 'Forward Biased (Conducting)';
      out.statusTone = 'ok';
    } else if (v < -0.1) {
      out.statusBadgeFa = 'بایاس معکوس (سد عریض — مسدود)';
      out.statusBadgeEn = 'Reverse Biased (Blocked)';
      out.statusTone = 'idle';
    } else {
      out.statusBadgeFa = 'زیر ولتاژ آستانه (0.7 V)';
      out.statusBadgeEn = 'Below Knee (< 0.7 V)';
      out.statusTone = 'idle';
    }
    return out;
  }

  // =========================================================================
  // 5. RED 5MM LED
  // =========================================================================
  if (lessonId === 'led') {
    const v = num(controls, 'voltageV', 5);
    const hasResistor = bool(controls, 'hasSeriesResistor', true);
    const vf = 1.9;
    const rTotal = hasResistor ? 330 + 12 : 12;
    const rawI = alreadyBurned ? 0 : v > vf ? (v - vf) / rTotal : 0;
    const vLed = alreadyBurned ? 0 : Math.min(v, vf + rawI * 12);
    const rawP = alreadyBurned ? 0 : vLed * rawI;

    const params = {
      ...getDefaultParams15('led-red'),
      maxCurrentA: 0.03,
      ratedPowerW: 0.08,
      thermalResistanceCPerW: 340,
      thermalCapacitanceJPerC: 0.015,
      maxTempC: 105,
    };

    const th = stepComponentThermalAndBurnout({
      catalogId: 'led-red',
      prevTempC: prevTemp,
      alreadyBurnedOut: alreadyBurned,
      prevBurnReason: prevReason,
      voltageV: vLed,
      currentA: rawI,
      powerW: rawP,
      params15: params,
      dtSec: dt,
    });

    const effI = th.burnedOut ? 0 : rawI;
    const effP = th.burnedOut ? 0 : rawP;
    const brightness =
      th.burnedOut || effI < 0.0003
        ? 0
        : clamp(Math.pow((effI - 0.0003) / 0.018, 0.65), 0, 1);

    const pts: LessonChartPoint[] = [];
    for (let x = 0; x <= 12; x += 0.5) {
      const iPt = x > vf ? ((x - vf) / rTotal) * 1000 : 0;
      pts.push({ x, y: Math.min(120, iPt) });
    }

    const out = makeBaseOutput(lessonId, params.maxTempC);
    out.voltageV = Number(vLed.toFixed(2));
    out.currentA = effI;
    out.powerW = effP;
    out.tempC = th.tempC;
    out.burnedOut = th.burnedOut;
    out.burnReason = th.burnReason;
    out.ledBrightness = Number(brightness.toFixed(3));
    out.flowDirection = effI > 0.0002 ? 1 : 0;
    out.flowSpeed = effI > 0.0002 ? clamp(effI * 55, 0.15, 1.5) : 0;
    out.chartTitleLtr = hasResistor ? 'LED + 330 Ω Safe Curve' : 'LED WITHOUT Resistor (Danger!)';
    out.chartXLabelLtr = 'V_s (V)';
    out.chartYLabelLtr = 'I_LED (mA)';
    out.chartKind = 'iv';
    out.chartPoints = pts;
    out.highlightX = v;
    out.highlightY = Math.min(120, effI * 1000);

    if (th.burnedOut) {
      const b = burnedStatus(th.burnReason);
      out.statusBadgeFa = b.fa;
      out.statusBadgeEn = b.en;
      out.statusTone = 'danger';
    } else if (!hasResistor && v > 2.4) {
      out.statusBadgeFa = 'بدون مقاومت محافظ — خطر سوختن!';
      out.statusBadgeEn = 'No Series Resistor — Danger!';
      out.statusTone = 'warn';
    } else if (effI < 0.0003) {
      out.statusBadgeFa = 'خاموش (ولتاژ < 1.9 V)';
      out.statusBadgeEn = 'Off (V < 1.9 V)';
      out.statusTone = 'idle';
    } else {
      out.statusBadgeFa = `روشن (${Math.round(brightness * 100)}٪ درخشش)`;
      out.statusBadgeEn = `Glowing (${Math.round(brightness * 100)}%)`;
      out.statusTone = 'ok';
    }
    return out;
  }

  // =========================================================================
  // 6. NPN BJT TRANSISTOR (2N2222A)
  // =========================================================================
  if (lessonId === 'bjt') {
    const vbe = num(controls, 'vbeV', 0.72);
    const vce = num(controls, 'vceV', 9);
    const beta = 180;

    // Realistic base drive through internal base spreading + virtual 1.2k bias
    const iB = alreadyBurned ? 0 : vbe > 0.55 ? ((vbe - 0.55) / 1200) * 1.4 : 0;
    const iCActive = beta * iB;
    // Saturation roll-off when V_CE is very low (< 0.35 V)
    const satFactor = vce <= 0 ? 0 : 1 - Math.exp(-vce / 0.18);
    const rawIC = alreadyBurned ? 0 : iCActive * satFactor;
    const rawP = alreadyBurned ? 0 : Math.abs(vce * rawIC) + Math.abs(vbe * iB);

    const region: 'cutoff' | 'active' | 'saturation' =
      iB < 1e-6 || vbe < 0.56
        ? 'cutoff'
        : vce < 0.4
          ? 'saturation'
          : 'active';

    const params = {
      ...getDefaultParams15('bjt-2n2222a'),
      ratedPowerW: 0.625,
      thermalResistanceCPerW: 200,
      thermalCapacitanceJPerC: 0.02,
      maxTempC: 150,
      maxCurrentA: 0.6,
    };

    const th = stepComponentThermalAndBurnout({
      catalogId: 'bjt-2n2222a',
      prevTempC: prevTemp,
      alreadyBurnedOut: alreadyBurned,
      prevBurnReason: prevReason,
      voltageV: vce,
      currentA: rawIC,
      powerW: rawP,
      params15: params,
      dtSec: dt,
    });

    const effIC = th.burnedOut ? 0 : rawIC;
    const effIB = th.burnedOut ? 0 : iB;
    const effP = th.burnedOut ? 0 : rawP;

    // I_C vs V_CE characteristic curve at current I_B
    const pts: LessonChartPoint[] = [];
    for (let x = 0; x <= 18; x += 0.75) {
      const f = x <= 0 ? 0 : 1 - Math.exp(-x / 0.18);
      pts.push({ x, y: Math.min(200, iCActive * f * 1000) });
    }

    const out = makeBaseOutput(lessonId, params.maxTempC);
    out.voltageV = vce;
    out.currentA = effIC;
    out.baseCurrentA = effIB;
    out.powerW = effP;
    out.tempC = th.tempC;
    out.burnedOut = th.burnedOut;
    out.burnReason = th.burnReason;
    out.operatingRegion = th.burnedOut ? null : region;
    out.flowDirection = effIC > 1e-4 ? 1 : 0;
    out.flowSpeed = effIC > 1e-4 ? clamp(effIC * 14, 0.15, 1.5) : 0;
    out.chartTitleLtr = `2N2222A I_C–V_CE (I_B = ${(effIB * 1e6).toFixed(0)} µA)`;
    out.chartXLabelLtr = 'V_CE (V)';
    out.chartYLabelLtr = 'I_C (mA)';
    out.chartKind = 'iv';
    out.chartPoints = pts;
    out.highlightX = vce;
    out.highlightY = Math.min(200, effIC * 1000);

    if (th.burnedOut) {
      const b = burnedStatus(th.burnReason);
      out.statusBadgeFa = b.fa;
      out.statusBadgeEn = b.en;
      out.statusTone = 'danger';
    } else if (effP > 0.625) {
      out.statusBadgeFa = 'اضافه‌توان (> 0.625 W) — داغ!';
      out.statusBadgeEn = 'Over-Power (> 0.625 W)!';
      out.statusTone = 'warn';
    } else if (region === 'cutoff') {
      out.statusBadgeFa = 'ناحیه قطع (Cutoff)';
      out.statusBadgeEn = 'Cutoff (OFF)';
      out.statusTone = 'idle';
    } else if (region === 'saturation') {
      out.statusBadgeFa = 'ناحیه اشباع (کلید وصل)';
      out.statusBadgeEn = 'Saturation (Switch ON)';
      out.statusTone = 'ok';
    } else {
      out.statusBadgeFa = 'ناحیه فعال خطی (تقویت)';
      out.statusBadgeEn = 'Forward Active (Amp)';
      out.statusTone = 'ok';
    }
    return out;
  }

  // =========================================================================
  // 7. POWER MOSFET (IRF540N)
  // =========================================================================
  if (lessonId === 'mosfet') {
    const vgs = num(controls, 'vgsV', 6);
    const vds = num(controls, 'vdsV', 10);
    const vth = 3.2;
    const vov = Math.max(0, vgs - vth);
    const channelConductance = alreadyBurned ? 0 : clamp(vov / 6.0, 0, 1);

    // Bench-calibrated transconductance with TO-220 heatsink tab R_th = 30 °C/W:
    // V_GS = 6..8 V @ V_DS = 10 V stays cool & conducting (< 75 °C, luminous N-channel!),
    // while extreme overload (V_GS >= 11 V & V_DS >= 18 V) exceeds 2.8 W and burns cleanly.
    const knEdu = 0.014;
    const rawID =
      alreadyBurned || vov <= 0 || vds <= 0
        ? 0
        : vds < vov
          ? knEdu * (vov * vds - 0.5 * vds * vds)
          : 0.5 * knEdu * vov * vov;
    const rawP = alreadyBurned ? 0 : rawID * vds;

    const params = {
      ...getDefaultParams15('mosfet-irf540n'),
      ratedPowerW: 2.8,
      thermalResistanceCPerW: 30,
      thermalCapacitanceJPerC: 0.04,
      maxTempC: 175,
      maxCurrentA: 12,
    };

    const th = stepComponentThermalAndBurnout({
      catalogId: 'mosfet-irf540n',
      prevTempC: prevTemp,
      alreadyBurnedOut: alreadyBurned,
      prevBurnReason: prevReason,
      voltageV: vds,
      currentA: rawID,
      powerW: rawP,
      params15: params,
      dtSec: dt,
    });

    const effID = th.burnedOut ? 0 : rawID;
    const effP = th.burnedOut ? 0 : rawP;
    const effChan = th.burnedOut ? 0 : channelConductance;

    // Transfer curve I_D vs V_GS (0..12 V)
    const pts: LessonChartPoint[] = [];
    for (let x = 0; x <= 12; x += 0.5) {
      const ov = Math.max(0, x - vth);
      const idPt = ov <= 0 || vds <= 0 ? 0 : vds < ov ? knEdu * (ov * vds - 0.5 * vds * vds) : 0.5 * knEdu * ov * ov;
      pts.push({ x, y: idPt * 1000 });
    }

    const out = makeBaseOutput(lessonId, params.maxTempC);
    out.voltageV = vds;
    out.currentA = effID;
    out.powerW = effP;
    out.tempC = th.tempC;
    out.burnedOut = th.burnedOut;
    out.burnReason = th.burnReason;
    out.channelConductance = Number(effChan.toFixed(3));
    out.operatingRegion = th.burnedOut
      ? null
      : vov <= 0
        ? 'cutoff'
        : vds < vov
          ? 'saturation' // ohmic/triode switch ON
          : 'active';
    out.flowDirection = effID > 1e-4 ? 1 : 0;
    out.flowSpeed = effID > 1e-4 ? clamp(effID * 4.5, 0.18, 1.5) : 0;
    out.chartTitleLtr = 'IRF540N Transfer Curve (I_D vs V_GS)';
    out.chartXLabelLtr = 'V_GS (V)';
    out.chartYLabelLtr = 'I_D (mA)';
    out.chartKind = 'iv';
    out.chartPoints = pts;
    out.highlightX = vgs;
    out.highlightY = effID * 1000;

    if (th.burnedOut) {
      const b = burnedStatus(th.burnReason);
      out.statusBadgeFa = b.fa;
      out.statusBadgeEn = b.en;
      out.statusTone = 'danger';
    } else if (effP > 2.8 || th.tempC > 115) {
      out.statusBadgeFa = 'اضافه‌بار حرارتی (> 2.8 W)!';
      out.statusBadgeEn = 'Thermal Overload (> 2.8 W)!';
      out.statusTone = 'warn';
    } else if (vgs <= vth) {
      out.statusBadgeFa = 'کانال بسته (V_GS < 3.2 V)';
      out.statusBadgeEn = 'Channel OFF (V_GS < V_th)';
      out.statusTone = 'idle';
    } else {
      out.statusBadgeFa = `کانال N فعال (${Math.round(effChan * 100)}٪)`;
      out.statusBadgeEn = `N-Channel Formed (${Math.round(effChan * 100)}%)`;
      out.statusTone = 'ok';
    }
    return out;
  }

  // =========================================================================
  // 8. E-I CORE TRANSFORMER
  // =========================================================================
  if (lessonId === 'transformer') {
    const vPri = num(controls, 'primaryVrms', 12);
    const freqHz = num(controls, 'freqHz', 50);
    const ratio = num(controls, 'turnsRatio', 0.5); // N2 / N1
    const isDc = freqHz < 1;

    const rPriDc = 3.5; // Ω copper primary DC winding resistance
    const rLoadSec = 100; // Ω educational secondary load
    const vSec = alreadyBurned || isDc ? 0 : vPri * ratio;
    const iSec = alreadyBurned || isDc ? 0 : vSec / rLoadSec;
    const iPri = alreadyBurned
      ? 0
      : isDc
        ? vPri / rPriDc
        : iSec * ratio + vPri * 0.008;
    const pLoss = alreadyBurned ? 0 : isDc ? iPri * iPri * rPriDc : iPri * iPri * 0.6 + 0.05 * vPri * 0.02;

    const params = {
      ...getDefaultParams15('xfmr-220-12ct'),
      ratedPowerW: 5.0,
      thermalResistanceCPerW: 35,
      thermalCapacitanceJPerC: 0.08,
      maxTempC: 130,
      maxCurrentA: 4.5,
    };

    const th = stepComponentThermalAndBurnout({
      catalogId: 'xfmr-220-12ct',
      prevTempC: prevTemp,
      alreadyBurnedOut: alreadyBurned,
      prevBurnReason: prevReason,
      voltageV: vPri,
      currentA: iPri,
      powerW: pLoss,
      params15: params,
      dtSec: dt,
    });

    const effVSec = th.burnedOut ? 0 : vSec;
    const effIPri = th.burnedOut ? 0 : iPri;
    const flux = th.burnedOut || vPri < 0.2
      ? 0
      : isDc
        ? clamp(vPri / 24, 0, 1) * 0.2
        : clamp(vPri / 20, 0.15, 1);

    // 2 cycles of V_pri(t) & V_sec(t)
    const ptsPri: LessonChartPoint[] = [];
    const ptsSec: LessonChartPoint[] = [];
    for (let k = 0; k <= 36; k++) {
      const deg = (k / 36) * 720;
      const rad = (deg * Math.PI) / 180;
      ptsPri.push({ x: deg, y: isDc ? vPri : vPri * Math.SQRT2 * Math.sin(rad) });
      ptsSec.push({ x: deg, y: isDc || th.burnedOut ? 0 : effVSec * Math.SQRT2 * Math.sin(rad) });
    }

    const out = makeBaseOutput(lessonId, params.maxTempC);
    out.voltageV = vPri;
    out.secondaryV = Number(effVSec.toFixed(2));
    out.outputV = Number(effVSec.toFixed(2));
    out.currentA = effIPri;
    out.powerW = th.burnedOut ? 0 : pLoss;
    out.tempC = th.tempC;
    out.burnedOut = th.burnedOut;
    out.burnReason = th.burnReason;
    out.fluxIntensity = Number(flux.toFixed(3));
    out.flowDirection = effIPri > 0.002 ? 1 : 0;
    out.flowSpeed = effIPri > 0.002 ? clamp(effIPri * 1.2, 0.2, 1.5) : 0;
    out.chartTitleLtr = `V_pri (${vPri} V) vs V_sec (${effVSec.toFixed(1)} V)`;
    out.chartXLabelLtr = 'Phase (°)';
    out.chartYLabelLtr = 'V (V)';
    out.chartKind = 'wave';
    out.chartPoints = ptsPri;
    out.chartPoints2 = ptsSec;

    if (th.burnedOut) {
      const b = burnedStatus(th.burnReason);
      out.statusBadgeFa = b.fa;
      out.statusBadgeEn = b.en;
      out.statusTone = 'danger';
    } else if (isDc && vPri > 0.5) {
      out.statusBadgeFa = 'DC بدون القا (V_sec = 0 V — داغ‌شدن اولیه!)';
      out.statusBadgeEn = 'DC Blocked (V_sec = 0 V, Coil Overheating!)';
      out.statusTone = 'warn';
    } else if (vPri < 0.5) {
      out.statusBadgeFa = 'خاموش (0 V)';
      out.statusBadgeEn = 'No Excitation';
      out.statusTone = 'idle';
    } else {
      out.statusBadgeFa = `القای فعال (${effVSec.toFixed(1)} Vrms ثانویه)`;
      out.statusBadgeEn = `Inducing ${effVSec.toFixed(1)} Vrms`;
      out.statusTone = 'ok';
    }
    return out;
  }

  // =========================================================================
  // 9. DIP-8 OP-AMP IC (LM741)
  // =========================================================================
  if (lessonId === 'ic-dip8') {
    const vin = num(controls, 'vinV', 1.0);
    const gain = num(controls, 'gain', -5);
    const vRail = 11.0;
    const vIdeal = gain * vin;
    const vOut = clamp(vIdeal, -vRail, vRail);
    const clipped = Math.abs(vIdeal) > vRail + 1e-6;
    const iOut = Math.abs(vOut) / 1000; // driving 1 kΩ load
    const powerW = 0.045 + Math.abs(vOut * iOut);
    const tempC = Number((AMBIENT_TEMP_C + powerW * 95).toFixed(2));

    const pts: LessonChartPoint[] = [];
    for (let x = -3; x <= 3.001; x += 0.25) {
      pts.push({ x: Number(x.toFixed(2)), y: clamp(gain * x, -vRail, vRail) });
    }

    const out = makeBaseOutput(lessonId, 125);
    out.voltageV = vin;
    out.outputV = Number(vOut.toFixed(2));
    out.currentA = iOut;
    out.powerW = powerW;
    out.tempC = tempC;
    out.operatingRegion = clipped ? 'saturation' : 'active';
    out.flowDirection = Math.abs(vOut) < 0.05 ? 0 : vOut > 0 ? 1 : -1;
    out.flowSpeed = Math.abs(vOut) < 0.05 ? 0 : clamp(Math.abs(vOut) / 10, 0.15, 1.3);
    out.chartTitleLtr = `LM741 Transfer (A_v = ${gain > 0 ? `+${gain}` : gain}×, ±11V Rail)`;
    out.chartXLabelLtr = 'V_in (V)';
    out.chartYLabelLtr = 'V_out (V)';
    out.chartKind = 'iv';
    out.chartPoints = pts;
    out.highlightX = vin;
    out.highlightY = vOut;

    if (clipped) {
      out.statusBadgeFa = `اشباع ریل تغذیه (${vOut > 0 ? '+11 V' : '−11 V'} Clipping)`;
      out.statusBadgeEn = `Rail Clipping (${vOut > 0 ? '+11 V' : '−11 V'})`;
      out.statusTone = 'warn';
    } else if (Math.abs(vin) < 0.05) {
      out.statusBadgeFa = 'ورودی صفر (V_out = 0 V)';
      out.statusBadgeEn = 'Zero Input (0 V)';
      out.statusTone = 'idle';
    } else {
      out.statusBadgeFa = `تقویت خطی (${vOut.toFixed(1)} V)`;
      out.statusBadgeEn = `Linear Gain (${vOut.toFixed(1)} V)`;
      out.statusTone = 'ok';
    }
    return out;
  }

  // =========================================================================
  // 10. ROTARY POTENTIOMETER (10 kΩ)
  // =========================================================================
  if (lessonId === 'potentiometer') {
    const wiperPct = clamp(num(controls, 'wiperPct', 50), 0, 100);
    const vin = num(controls, 'vinV', 10);
    const rTotal = 10_000;
    const alpha = wiperPct / 100;
    const rBot = Math.round(rTotal * alpha);
    const rTop = rTotal - rBot;
    const vOut = vin * alpha;
    const iTrack = vin / rTotal;
    const pTrack = vin * iTrack;
    const tempC = Number((AMBIENT_TEMP_C + pTrack * 180).toFixed(2));

    const pts: LessonChartPoint[] = [];
    for (let pct = 0; pct <= 100; pct += 10) {
      pts.push({ x: pct, y: (vin * pct) / 100 });
    }

    const out = makeBaseOutput(lessonId, 110);
    out.voltageV = vin;
    out.outputV = Number(vOut.toFixed(2));
    out.currentA = iTrack;
    out.powerW = pTrack;
    out.tempC = tempC;
    out.rTopOhms = rTop;
    out.rBotOhms = rBot;
    out.flowDirection = iTrack > 1e-5 ? 1 : 0;
    out.flowSpeed = iTrack > 1e-5 ? clamp(iTrack * 450, 0.15, 1.1) : 0;
    out.chartTitleLtr = `Potentiometer V_out = ${vOut.toFixed(2)} V (${wiperPct}%)`;
    out.chartXLabelLtr = 'Wiper (%)';
    out.chartYLabelLtr = 'V_out (V)';
    out.chartKind = 'iv';
    out.chartPoints = pts;
    out.highlightX = wiperPct;
    out.highlightY = vOut;

    if (vin < 0.1) {
      out.statusBadgeFa = 'بدون تغذیه (0 V)';
      out.statusBadgeEn = 'Unpowered (0 V)';
      out.statusTone = 'idle';
    } else {
      out.statusBadgeFa = `خروجی جاروبک: ${vOut.toFixed(2)} V (${wiperPct}٪)`;
      out.statusBadgeEn = `Wiper Output: ${vOut.toFixed(2)} V (${wiperPct}%)`;
      out.statusTone = 'ok';
    }
    return out;
  }

  // =========================================================================
  // 11. FAST-BLOW GLASS FUSE (500 mA)
  // =========================================================================
  if (lessonId === 'fuse') {
    const loadMa = num(controls, 'loadCurrentMa', 200);
    const loadA = loadMa / 1000;
    const rFil = 0.18;
    const iRated = 0.5;
    const maxTempC = 180;

    let burnedOut = alreadyBurned;
    let burnReason: BurnReason | null = prevReason;
    let tempC = prevTemp;

    if (!burnedOut) {
      if (loadA > iRated) {
        // Rapid incandescent heating over ~0.35s so 3D filament visibly glows red-white before snapping!
        const excess = (loadA - iRated) / iRated;
        const rate = 260 + excess * 480;
        tempC = Number(Math.min(240, prevTemp + rate * dt).toFixed(2));
        if (tempC >= maxTempC) {
          burnedOut = true;
          burnReason = 'fuse_blown';
        }
      } else {
        const tTarget = AMBIENT_TEMP_C + (loadA / iRated) * (loadA / iRated) * 42;
        tempC = Number((tTarget + (prevTemp - tTarget) * Math.exp(-dt / 0.25)).toFixed(2));
      }
    } else {
      tempC = Number((AMBIENT_TEMP_C + (prevTemp - AMBIENT_TEMP_C) * Math.exp(-dt / 0.8)).toFixed(2));
    }

    const effI = burnedOut ? 0 : loadA;
    const vDrop = effI * rFil;
    const effP = effI * vDrop;

    const pts: LessonChartPoint[] = [
      { x: 0, y: 0 },
      { x: 250, y: 250 },
      { x: 500, y: 500 },
      { x: 510, y: 0 },
      { x: 1000, y: 0 },
    ];

    const out = makeBaseOutput(lessonId, maxTempC);
    out.voltageV = Number(vDrop.toFixed(3));
    out.currentA = effI;
    out.powerW = effP;
    out.tempC = tempC;
    out.burnedOut = burnedOut;
    out.burnReason = burnReason;
    out.flowDirection = effI > 1e-4 ? 1 : 0;
    out.flowSpeed = effI > 1e-4 ? clamp(effI * 2.2, 0.15, 1.5) : 0;
    out.chartTitleLtr = 'Fuse Protection Profile (I_blow = 500 mA)';
    out.chartXLabelLtr = 'Load (mA)';
    out.chartYLabelLtr = 'I_out (mA)';
    out.chartKind = 'bar';
    out.chartPoints = pts;
    out.highlightX = loadMa;
    out.highlightY = effI * 1000;

    if (burnedOut) {
      const b = burnedStatus(burnReason);
      out.statusBadgeFa = b.fa;
      out.statusBadgeEn = b.en;
      out.statusTone = 'danger';
    } else if (loadA > iRated) {
      out.statusBadgeFa = 'رشته گداخته — در آستانه ذوب!';
      out.statusBadgeEn = 'Filament Glowing — Blowing!';
      out.statusTone = 'warn';
    } else if (loadMa < 5) {
      out.statusBadgeFa = 'آماده (0 mA)';
      out.statusBadgeEn = 'Standby (0 mA)';
      out.statusTone = 'idle';
    } else {
      out.statusBadgeFa = 'سالم — عبور ایمن جریان';
      out.statusBadgeEn = 'Intact — Safe Conduction';
      out.statusTone = 'ok';
    }
    return out;
  }

  // =========================================================================
  // 12. 4-PIN TACTILE PUSH SWITCH
  // =========================================================================
  if (lessonId === 'switch') {
    const pressed = bool(controls, 'pressed', false);
    const supplyV = num(controls, 'supplyV', 5);
    const rLoad = 100;
    const effI = pressed ? supplyV / rLoad : 0;
    const effP = pressed ? supplyV * effI : 0;
    const tempC = Number((AMBIENT_TEMP_C + (pressed ? effI * effI * 0.5 * 80 : 0)).toFixed(2));

    const pts: LessonChartPoint[] = [
      { x: 0, y: 0 },
      { x: 1, y: (supplyV / rLoad) * 1000 },
    ];

    const out = makeBaseOutput('switch', 110);
    out.voltageV = supplyV;
    out.outputV = pressed ? supplyV : 0;
    out.currentA = effI;
    out.powerW = effP;
    out.tempC = tempC;
    out.flowDirection = effI > 1e-4 ? 1 : 0;
    out.flowSpeed = effI > 1e-4 ? clamp(effI * 14, 0.25, 1.4) : 0;
    out.chartTitleLtr = 'Tactile Switch State (100 Ω Test Load)';
    out.chartXLabelLtr = 'State';
    out.chartYLabelLtr = 'I (mA)';
    out.chartKind = 'bar';
    out.chartPoints = pts;
    out.highlightX = pressed ? 1 : 0;
    out.highlightY = effI * 1000;

    if (pressed && supplyV > 0.1) {
      out.statusBadgeFa = `کلید وصل (CLOSED — ${(effI * 1000).toFixed(0)} mA)`;
      out.statusBadgeEn = `CLOSED (${(effI * 1000).toFixed(0)} mA)`;
      out.statusTone = 'ok';
    } else {
      out.statusBadgeFa = 'کلید قطع (OPEN — مدار باز)';
      out.statusBadgeEn = 'OPEN (No Current)';
      out.statusTone = 'idle';
    }
    return out;
  }

  // =========================================================================
  // 13. 74HCxx CMOS LOGIC GATES (NOT / AND / OR / NAND / NOR / XOR / XNOR)
  // =========================================================================
  if (lessonId === 'logic-gates') {
    const gateType = Math.round(clamp(num(controls, 'gateType', 1), 0, 6));
    const a = bool(controls, 'inputA', true);
    const b = bool(controls, 'inputB', true);
    const vcc = 5.0;

    const gateNames = ['NOT (74HC04)', 'AND (74HC08)', 'OR (74HC32)', 'NAND (74HC00)', 'NOR (74HC02)', 'XOR (74HC86)', 'XNOR (74HC266)'];
    let y = false;
    switch (gateType) {
      case 0: y = !a; break;
      case 1: y = a && b; break;
      case 2: y = a || b; break;
      case 3: y = !(a && b); break;
      case 4: y = !(a || b); break;
      case 5: y = a !== b; break;
      case 6: y = a === b; break;
    }

    const vOut = y ? 4.95 : 0.05;
    const iOut = y ? vOut / 1000 : 0.00004; // 1 kΩ test load + 40 µA CMOS quiescent
    const pW = vcc * iOut;
    const tempC = Number((AMBIENT_TEMP_C + pW * 45).toFixed(2));

    // CMOS Voltage Transfer Characteristic (VTC) sigmoid around V_th = 2.5 V
    const isInverting = gateType === 0 || gateType === 3 || gateType === 4 || gateType === 6;
    const pts: LessonChartPoint[] = [];
    for (let vin = 0; vin <= 5.001; vin += 0.25) {
      const sig = 1 / (1 + Math.exp(-(vin - 2.5) * 4.2));
      const vtc = isInverting ? vcc * (1 - sig) : vcc * sig;
      pts.push({ x: Number(vin.toFixed(2)), y: Number(vtc.toFixed(2)) });
    }

    const out = makeBaseOutput(lessonId, 125);
    out.voltageV = vcc;
    out.outputV = Number(vOut.toFixed(2));
    out.currentA = iOut;
    out.powerW = pW;
    out.tempC = tempC;
    out.logicOutputHigh = y;
    out.ledBrightness = y ? 1.0 : 0.05;
    out.flowDirection = y ? 1 : 0;
    out.flowSpeed = y ? 0.85 : 0;
    out.chartTitleLtr = `${gateNames[gateType]} CMOS VTC (V_th = 2.5 V)`;
    out.chartXLabelLtr = 'V_in (V)';
    out.chartYLabelLtr = 'V_out (V)';
    out.chartKind = 'iv';
    out.chartPoints = pts;
    out.highlightX = a ? 5.0 : 0.0;
    out.highlightY = vOut;
    out.statusBadgeFa = `${gateNames[gateType]}: خروجی ${y ? 'HIGH (1 — 4.95 V)' : 'LOW (0 — 0.05 V)'}`;
    out.statusBadgeEn = `${gateNames[gateType]}: Y = ${y ? 'HIGH (1, 4.95 V)' : 'LOW (0, 0.05 V)'}`;
    out.statusTone = y ? 'ok' : 'idle';
    return out;
  }

  // =========================================================================
  // 14. SN74HC74N DUAL RISING-EDGE D FLIP-FLOP
  // =========================================================================
  if (lessonId === 'flipflop-74hc74') {
    const dataD = bool(controls, 'dataD', true);
    const clkHigh = bool(controls, 'clockHigh', false);
    const asyncMode = Math.round(clamp(num(controls, 'asyncMode', 0), 0, 2)); // 0=normal, 1=Preset, 2=Clear
    const vcc = 5.0;

    const prevClkHigh = prevSame ? prevSame.chargeLevel >= 0.5 : false;
    const prevQ = prevSame ? Boolean(prevSame.logicOutputHigh) : false;

    let qState = prevQ;
    let eventFa = 'حفظ حافظه (Hold)';
    let eventEn = 'Holding Latched State';

    if (asyncMode === 1) {
      qState = true;
      eventFa = 'Preset غیرهمزمان (Q = 1)';
      eventEn = 'Async Preset Active (Q = 1)';
    } else if (asyncMode === 2) {
      qState = false;
      eventFa = 'Clear غیرهمزمان (Q = 0)';
      eventEn = 'Async Clear Active (Q = 0)';
    } else if (!prevSame) {
      qState = clkHigh ? dataD : false;
      eventFa = clkHigh ? `ثبت اولیه Q = ${qState ? 1 : 0}` : 'آماده لبه بالارونده CLK';
      eventEn = clkHigh ? `Initial Q = ${qState ? 1 : 0}` : 'Ready for Rising CLK Edge';
    } else if (!prevClkHigh && clkHigh) {
      qState = dataD;
      eventFa = `لبه بالارونده! ثبت D → Q = ${qState ? 1 : 0}`;
      eventEn = `Rising Edge! Latched Q = ${qState ? 1 : 0}`;
    }

    const vOut = qState ? 4.95 : 0.05;
    const iOut = 0.0002 + (qState ? 0.0049 : 0.0012);
    const pW = vcc * iOut;
    const tempC = Number((AMBIENT_TEMP_C + pW * 50).toFixed(2));

    // Timing diagram: 4 CLK cycles (chartPoints2) & divide-by-2 Q waveform (chartPoints)
    const ptsQ: LessonChartPoint[] = [];
    const ptsClk: LessonChartPoint[] = [];
    for (let k = 0; k <= 32; k++) {
      const cyc = k / 8; // 0..4 clock cycles
      const clkVal = Math.floor(cyc * 2) % 2 === 1 ? 5 : 0;
      const qToggle = asyncMode === 1 ? 5 : asyncMode === 2 ? 0 : Math.floor((cyc + 0.5) / 2) % 2 === 1 ? 5 : 0;
      ptsClk.push({ x: Number(cyc.toFixed(2)), y: clkVal });
      ptsQ.push({ x: Number(cyc.toFixed(2)), y: qToggle });
    }

    const out = makeBaseOutput(lessonId, 125);
    out.voltageV = vcc;
    out.outputV = vOut;
    out.currentA = iOut;
    out.powerW = pW;
    out.tempC = tempC;
    out.chargeLevel = clkHigh ? 1 : 0; // Persists prior CLK level for true rising-edge detection
    out.logicOutputHigh = qState;
    out.ledBrightness = qState ? 1.0 : 0.08;
    out.flowDirection = qState ? 1 : 0;
    out.flowSpeed = qState ? 0.75 : 0.1;
    out.chartTitleLtr = 'SN74HC74N Timing: Q (÷2) vs Rising CLK';
    out.chartXLabelLtr = 'CLK Cycles';
    out.chartYLabelLtr = 'V (V)';
    out.chartKind = 'wave';
    out.chartPoints = ptsQ;
    out.chartPoints2 = ptsClk;
    out.statusBadgeFa = `Q = ${qState ? '1' : '0'} (Q̅ = ${qState ? '0' : '1'}) — ${eventFa}`;
    out.statusBadgeEn = `Q = ${qState ? '1' : '0'} (Q̅ = ${qState ? '0' : '1'}) — ${eventEn}`;
    out.statusTone = asyncMode !== 0 ? 'warn' : qState ? 'ok' : 'idle';
    return out;
  }

  // =========================================================================
  // 15. SN74HC90N 4-BIT BCD DECADE COUNTER
  // =========================================================================
  if (lessonId === 'counter-74hc90') {
    const pulses = Math.max(0, Math.round(num(controls, 'pulseCount', 5)));
    const qaToCkb = bool(controls, 'qaToCkbWired', true);
    const resetMode = Math.round(clamp(num(controls, 'resetMode', 0), 0, 2)); // 0=count, 1=R0(0), 2=R9(9)
    const vcc = 5.0;

    let bcd = 0;
    if (resetMode === 1) {
      bcd = 0;
    } else if (resetMode === 2) {
      bcd = 9;
    } else {
      bcd = qaToCkb ? pulses % 10 : pulses % 2;
    }

    const qd = (bcd >> 3) & 1;
    const qc = (bcd >> 2) & 1;
    const qb = (bcd >> 1) & 1;
    const qa = bcd & 1;
    const activeBits = qd + qc + qb + qa;
    const bitsStr = `${qd}${qc}${qb}${qa}`;
    const iOut = 0.0008 + activeBits * 0.0047;
    const pW = vcc * iOut;
    const tempC = Number((AMBIENT_TEMP_C + pW * 55).toFixed(2));

    // Decade rollover staircase over 0..11 input clock pulses
    const pts: LessonChartPoint[] = [];
    for (let c = 0; c <= 11; c++) {
      const val = resetMode === 1 ? 0 : resetMode === 2 ? 9 : qaToCkb ? c % 10 : c % 2;
      pts.push({ x: c, y: val });
    }

    const out = makeBaseOutput(lessonId, 125);
    out.voltageV = vcc;
    out.outputV = Number(((bcd / 9) * 5).toFixed(2));
    out.currentA = iOut;
    out.powerW = pW;
    out.tempC = tempC;
    out.digitValue = bcd;
    out.ledBrightness = clamp(activeBits / 4, 0.1, 1);
    out.flowDirection = activeBits > 0 ? 1 : 0;
    out.flowSpeed = activeBits > 0 ? clamp(0.3 + activeBits * 0.25, 0.3, 1.3) : 0;
    out.chartTitleLtr = qaToCkb ? 'SN74HC90N Mod-10 BCD Rollover (0→9→0)' : 'QA→CKB Open! Only ÷2 (QA) Toggles';
    out.chartXLabelLtr = 'CLK Pulse';
    out.chartYLabelLtr = 'BCD Value';
    out.chartKind = 'bar';
    out.chartPoints = pts;
    out.highlightX = pulses % 12;
    out.highlightY = bcd;

    if (resetMode === 1) {
      out.statusBadgeFa = 'ریست R0 فعال — خروجی 0 (0000)';
      out.statusBadgeEn = 'R0 Reset Active — 0 (0000)';
      out.statusTone = 'warn';
    } else if (resetMode === 2) {
      out.statusBadgeFa = 'ست R9 فعال — خروجی 9 (1001)';
      out.statusBadgeEn = 'R9 Set-9 Active — 9 (1001)';
      out.statusTone = 'warn';
    } else if (!qaToCkb) {
      out.statusBadgeFa = `سیم QA→CKB قطع! فقط ÷2 فعال (${bcd} / ${bitsStr})`;
      out.statusBadgeEn = `QA→CKB Open! ÷2 Only (${bcd} / ${bitsStr})`;
      out.statusTone = 'warn';
    } else {
      out.statusBadgeFa = `شمارش BCD: ${bcd} (باینری ${bitsStr})`;
      out.statusBadgeEn = `BCD Count: ${bcd} (Binary ${bitsStr})`;
      out.statusTone = 'ok';
    }
    return out;
  }

  // =========================================================================
  // 16. CD4511BE BCD-TO-7-SEGMENT LATCH/DECODER
  // =========================================================================
  if (lessonId === 'decoder-cd4511') {
    const bcd = Math.round(clamp(num(controls, 'bcdValue', 8), 0, 15));
    const lampTest = bool(controls, 'lampTest', false);
    const blanking = bool(controls, 'blanking', false);
    const vdd = 5.0;
    const vf = 2.0;
    const rSeg = 330;

    // Authentic TI CD4511 lit segment counts for digits 0..9 (6 without top bar, 9 without bottom bar)
    const segCounts = [6, 2, 5, 5, 4, 5, 5, 3, 7, 5];
    let activeSegs = 0;
    let shownDigit = bcd;
    if (lampTest) {
      activeSegs = 7;
      shownDigit = 8;
    } else if (blanking || bcd > 9) {
      activeSegs = 0;
      shownDigit = -1;
    } else {
      activeSegs = segCounts[bcd];
    }

    const iPerSeg = (vdd - vf) / rSeg; // ~9.09 mA per lit segment
    const iTotal = 0.0005 + activeSegs * iPerSeg;
    const pW = vdd * iTotal;
    const tempC = Number((AMBIENT_TEMP_C + pW * 55).toFixed(2));

    const pts: LessonChartPoint[] = [];
    for (let code = 0; code <= 15; code++) {
      const segs = code <= 9 ? segCounts[code] : 0;
      pts.push({ x: code, y: Number(((0.0005 + segs * iPerSeg) * 1000).toFixed(1)) });
    }

    const out = makeBaseOutput(lessonId, 125);
    out.voltageV = vdd;
    out.outputV = activeSegs > 0 ? 4.85 : 0.05;
    out.currentA = iTotal;
    out.powerW = pW;
    out.tempC = tempC;
    out.digitValue = shownDigit;
    out.ledBrightness = clamp(activeSegs / 7, 0, 1);
    out.flowDirection = activeSegs > 0 ? 1 : 0;
    out.flowSpeed = activeSegs > 0 ? clamp(0.25 + (activeSegs / 7) * 1.0, 0.25, 1.3) : 0;
    out.chartTitleLtr = 'CD4511BE Segment Drive Current vs BCD Code (0–15)';
    out.chartXLabelLtr = 'BCD Code';
    out.chartYLabelLtr = 'I_total (mA)';
    out.chartKind = 'bar';
    out.chartPoints = pts;
    out.highlightX = bcd;
    out.highlightY = Number((iTotal * 1000).toFixed(1));

    if (lampTest) {
      out.statusBadgeFa = 'تست لامپ فعال (LT=0) — هر ۷ سگمنت روشن (رقم 8)';
      out.statusBadgeEn = 'Lamp Test (LT=0) — All 7 Segments ON';
      out.statusTone = 'warn';
    } else if (blanking) {
      out.statusBadgeFa = 'خاموش‌کن فعال (BL=0) — نمایشگر خاموش';
      out.statusBadgeEn = 'Blanked (BL=0) — All Segments OFF';
      out.statusTone = 'idle';
    } else if (bcd > 9) {
      out.statusBadgeFa = `کد نامعتبر BCD (${bcd}) — خاموشی خودکار`;
      out.statusBadgeEn = `Invalid BCD (${bcd}) — Auto-Blanked`;
      out.statusTone = 'warn';
    } else {
      out.statusBadgeFa = `دیکد رقم ${bcd} (${activeSegs} سگمنت روشن — ${(iTotal * 1000).toFixed(1)} mA)`;
      out.statusBadgeEn = `Decoded Digit ${bcd} (${activeSegs} Segs ON, ${(iTotal * 1000).toFixed(1)} mA)`;
      out.statusTone = 'ok';
    }
    return out;
  }

  // =========================================================================
  // 17. CD4026BE DECADE COUNTER & 7-SEGMENT DRIVER
  // =========================================================================
  if (lessonId === 'counter-cd4026') {
    const countVal = Math.round(clamp(num(controls, 'countVal', 3), 0, 9));
    const displayEnable = bool(controls, 'displayEnable', true);
    const clockInhibit = bool(controls, 'clockInhibit', false);
    const vdd = 5.0;

    const segCounts = [6, 2, 5, 5, 4, 5, 6, 3, 7, 6];
    const carryOutHigh = countVal <= 4; // CD4026 CO = HIGH for 0..4, LOW for 5..9
    const activeSegs = displayEnable ? segCounts[countVal] : 0;
    const iPerSeg = 0.0065; // CMOS self-limited ~6.5 mA/seg @ 5 V
    const iTotal = 0.0004 + activeSegs * iPerSeg;
    const pW = vdd * iTotal;
    const tempC = Number((AMBIENT_TEMP_C + pW * 55).toFixed(2));

    const ptsSeg: LessonChartPoint[] = [];
    const ptsCo: LessonChartPoint[] = [];
    for (let n = 0; n <= 9; n++) {
      ptsSeg.push({ x: n, y: Number(((0.0004 + (displayEnable ? segCounts[n] : 0) * iPerSeg) * 1000).toFixed(1)) });
      ptsCo.push({ x: n, y: n <= 4 ? 50 : 0 }); // Scaled 50 = 5V HIGH on CO for clear dual plot
    }

    const out = makeBaseOutput(lessonId, 125);
    out.voltageV = vdd;
    out.outputV = carryOutHigh ? 5.0 : 0.0;
    out.currentA = iTotal;
    out.powerW = pW;
    out.tempC = tempC;
    out.digitValue = countVal;
    out.logicOutputHigh = carryOutHigh;
    out.ledBrightness = displayEnable ? clamp(activeSegs / 7, 0.2, 1) : 0;
    out.flowDirection = activeSegs > 0 ? 1 : 0;
    out.flowSpeed = activeSegs > 0 ? clamp(0.25 + (activeSegs / 7) * 0.9, 0.25, 1.2) : 0;
    out.chartTitleLtr = 'CD4026BE Segment Current (mA) & Carry-Out CO (0–9)';
    out.chartXLabelLtr = 'Count (0–9)';
    out.chartYLabelLtr = 'I (mA) / CO';
    out.chartKind = 'wave';
    out.chartPoints = ptsSeg;
    out.chartPoints2 = ptsCo;
    out.highlightX = countVal;
    out.highlightY = Number((iTotal * 1000).toFixed(1));

    if (!displayEnable) {
      out.statusBadgeFa = `رقم داخلی ${countVal} — نمایشگر خاموش (DE=0، صرفه‌جویی توان)`;
      out.statusBadgeEn = `Internal Count ${countVal} — Display Blanked (DE=0)`;
      out.statusTone = 'idle';
    } else if (clockInhibit) {
      out.statusBadgeFa = `رقم ${countVal} قفل‌شده (CKI=1) — CO = ${carryOutHigh ? 'HIGH' : 'LOW'}`;
      out.statusBadgeEn = `Count ${countVal} Paused (CKI=1) — CO = ${carryOutHigh ? 'HIGH' : 'LOW'}`;
      out.statusTone = 'warn';
    } else {
      out.statusBadgeFa = `شمارش ${countVal} (${activeSegs} سگمنت) — CO = ${carryOutHigh ? 'HIGH (0–4)' : 'LOW (5–9)'}`;
      out.statusBadgeEn = `Count ${countVal} (${activeSegs} Segs) — CO = ${carryOutHigh ? 'HIGH' : 'LOW'}`;
      out.statusTone = 'ok';
    }
    return out;
  }

  // =========================================================================
  // 18. 5161AS COMMON-CATHODE & 4-PIN BCD-4 7-SEGMENT DISPLAYS
  // =========================================================================
  if (lessonId === 'seven-seg-5161as') {
    const digit = Math.round(clamp(num(controls, 'digit', 8), 0, 9));
    const driveMode = Math.round(clamp(num(controls, 'driveMode', 0), 0, 2)); // 0=5161AS+330Ω, 1=BCD-4, 2=Direct 5V Danger!
    const supplyV = num(controls, 'supplyV', 5.0);
    const vf = 2.0;
    const segCounts = [6, 2, 5, 5, 4, 5, 6, 3, 7, 6];
    const activeSegs = segCounts[digit];

    const segCurrentAt = (vs: number, mode: number): number => {
      if (mode === 1) {
        // 4-pin BCD-4 / TIL311 internal constant-current driver (~10 mA/seg above 4.2 V)
        if (vs < 2.2) return 0;
        return 0.010 * clamp((vs - 2.2) / 2.0, 0, 1);
      }
      if (vs <= vf) return 0;
      const rEff = mode === 0 ? 330 + 22 : 22;
      return (vs - vf) / rEff;
    };

    const rawISeg = alreadyBurned ? 0 : segCurrentAt(supplyV, driveMode);
    const logicBaseI = driveMode === 1 && supplyV >= 3.0 && !alreadyBurned ? 0.008 : 0;
    const rawITotal = alreadyBurned ? 0 : activeSegs * rawISeg + logicBaseI;
    const vLed = alreadyBurned ? 0 : Math.min(supplyV, vf + rawISeg * 22);
    const rawP = alreadyBurned ? 0 : activeSegs * vLed * rawISeg + logicBaseI * supplyV;

    const params = {
      ...getDefaultParams15('display-7seg-5161as'),
      maxCurrentA: 0.22,
      ratedPowerW: 0.55,
      thermalResistanceCPerW: 190,
      thermalCapacitanceJPerC: 0.02,
      maxTempC: 110,
    };

    const th = stepComponentThermalAndBurnout({
      catalogId: 'display-7seg-5161as',
      prevTempC: prevTemp,
      alreadyBurnedOut: alreadyBurned,
      prevBurnReason: prevReason,
      voltageV: vLed,
      currentA: rawITotal,
      powerW: rawP,
      params15: params,
      dtSec: dt,
    });

    const effITotal = th.burnedOut ? 0 : rawITotal;
    const effISeg = th.burnedOut ? 0 : rawISeg;
    const effP = th.burnedOut ? 0 : rawP;
    const brightness = th.burnedOut || effISeg < 0.0004 ? 0 : clamp(effISeg / 0.014, 0, 1);

    const pts: LessonChartPoint[] = [];
    for (let vs = 0; vs <= 6.001; vs += 0.5) {
      const iTot = activeSegs * segCurrentAt(vs, driveMode) + (driveMode === 1 && vs >= 3.0 ? 0.008 : 0);
      pts.push({ x: Number(vs.toFixed(1)), y: Number(Math.min(350, iTot * 1000).toFixed(1)) });
    }

    const out = makeBaseOutput(lessonId, params.maxTempC);
    out.voltageV = supplyV;
    out.outputV = Number(vLed.toFixed(2));
    out.currentA = effITotal;
    out.powerW = effP;
    out.tempC = th.tempC;
    out.burnedOut = th.burnedOut;
    out.burnReason = th.burnReason;
    out.digitValue = th.burnedOut ? -1 : digit;
    out.ledBrightness = Number(brightness.toFixed(3));
    out.flowDirection = effITotal > 0.0005 ? 1 : 0;
    out.flowSpeed = effITotal > 0.0005 ? clamp(effITotal * 14, 0.2, 1.5) : 0;
    out.chartTitleLtr =
      driveMode === 1
        ? `BCD-4 / TIL311 Digit ${digit} Regulated Current`
        : driveMode === 0
          ? `5161AS + 330 Ω/seg (Digit ${digit}, ${activeSegs} Segs)`
          : `5161AS Direct WITHOUT Resistors (Danger!)`;
    out.chartXLabelLtr = 'V_s (V)';
    out.chartYLabelLtr = 'I_COM (mA)';
    out.chartKind = 'iv';
    out.chartPoints = pts;
    out.highlightX = supplyV;
    out.highlightY = Number(Math.min(350, effITotal * 1000).toFixed(1));

    if (th.burnedOut) {
      const b = burnedStatus(th.burnReason);
      out.statusBadgeFa = b.fa;
      out.statusBadgeEn = b.en;
      out.statusTone = 'danger';
    } else if (driveMode === 2 && supplyV > 2.6) {
      out.statusBadgeFa = `بدون مقاومت سری — جریان خطرناک ${(effITotal * 1000).toFixed(0)} mA!`;
      out.statusBadgeEn = `No Resistors — Over-Current ${(effITotal * 1000).toFixed(0)} mA!`;
      out.statusTone = 'warn';
    } else if (effISeg < 0.0004) {
      out.statusBadgeFa = 'خاموش (ولتاژ زیر آستانه)';
      out.statusBadgeEn = 'Display Off (Below Vf)';
      out.statusTone = 'idle';
    } else if (driveMode === 1) {
      out.statusBadgeFa = `BCD-4 هوشمند: رقم ${digit} (${(effITotal * 1000).toFixed(1)} mA ایمن)`;
      out.statusBadgeEn = `BCD-4 Smart: Digit ${digit} (${(effITotal * 1000).toFixed(1)} mA Safe)`;
      out.statusTone = 'ok';
    } else {
      out.statusBadgeFa = `5161AS رقم ${digit} (${activeSegs} سگمنت — ${(effITotal * 1000).toFixed(1)} mA)`;
      out.statusBadgeEn = `5161AS Digit ${digit} (${activeSegs} Segs, ${(effITotal * 1000).toFixed(1)} mA)`;
      out.statusTone = 'ok';
    }
    return out;
  }

  // =========================================================================
  // 19. 5MM COMMON-CATHODE RGB LED
  // =========================================================================
  if (lessonId === 'rgb-led') {
    const rPct = clamp(num(controls, 'redPct', 80), 0, 100);
    const gPct = clamp(num(controls, 'greenPct', 40), 0, 100);
    const bPct = clamp(num(controls, 'bluePct', 90), 0, 100);
    const vcc = 5.0;
    const rSer = 220;

    const iR = (rPct / 100) * ((vcc - 2.0) / rSer); // ~13.6 mA @ 100%
    const iG = (gPct / 100) * ((vcc - 3.1) / rSer); // ~8.6 mA @ 100%
    const iB = (bPct / 100) * ((vcc - 3.2) / rSer); // ~8.2 mA @ 100%
    const iTotal = iR + iG + iB;
    const pDie = 2.0 * iR + 3.1 * iG + 3.2 * iB;
    const tempC = Number((AMBIENT_TEMP_C + pDie * 165).toFixed(2));

    const toHex = (pct: number) => Math.round((pct / 100) * 255).toString(16).padStart(2, '0');
    const rgbHex = `#${toHex(rPct)}${toHex(gPct)}${toHex(bPct)}`;
    const brightness = clamp(iTotal / 0.028, 0, 1);

    // Dual I-V comparison: Red AlGaInP die (Vf=2.0V) vs Blue InGaN die (Vf=3.2V) with 220 Ω
    const ptsRed: LessonChartPoint[] = [];
    const ptsBlue: LessonChartPoint[] = [];
    for (let v = 0; v <= 5.001; v += 0.25) {
      ptsRed.push({ x: Number(v.toFixed(2)), y: Number((v > 2.0 ? ((v - 2.0) / rSer) * 1000 : 0).toFixed(2)) });
      ptsBlue.push({ x: Number(v.toFixed(2)), y: Number((v > 3.2 ? ((v - 3.2) / rSer) * 1000 : 0).toFixed(2)) });
    }

    const out = makeBaseOutput(lessonId, 105);
    out.voltageV = vcc;
    out.outputV = Number(((rPct * 2.0 + gPct * 3.1 + bPct * 3.2) / Math.max(1, rPct + gPct + bPct)).toFixed(2));
    out.currentA = iTotal;
    out.powerW = pDie;
    out.tempC = tempC;
    out.rgbHex = rgbHex;
    out.ledBrightness = Number(brightness.toFixed(3));
    out.flowDirection = iTotal > 0.0005 ? 1 : 0;
    out.flowSpeed = iTotal > 0.0005 ? clamp(iTotal * 40, 0.15, 1.4) : 0;
    out.chartTitleLtr = `RGB Channel I–V (Red Vf=2.0V vs Blue Vf=3.2V, ${rgbHex})`;
    out.chartXLabelLtr = 'V_s (V)';
    out.chartYLabelLtr = 'I_ch (mA)';
    out.chartKind = 'iv';
    out.chartPoints = ptsRed;
    out.chartPoints2 = ptsBlue;
    out.highlightX = vcc;
    out.highlightY = Number((iR * 1000).toFixed(1));
    out.statusBadgeFa =
      iTotal < 0.0005
        ? 'خاموش (RGB = 0%)'
        : `ترکیب رنگ ${rgbHex.toUpperCase()} — I_COM = ${(iTotal * 1000).toFixed(1)} mA`;
    out.statusBadgeEn =
      iTotal < 0.0005
        ? 'OFF (RGB = 0%)'
        : `Mixed ${rgbHex.toUpperCase()} (I_COM = ${(iTotal * 1000).toFixed(1)} mA)`;
    out.statusTone = iTotal < 0.0005 ? 'idle' : 'ok';
    return out;
  }

  // =========================================================================
  // 20. GL5528 CDS PHOTORESISTOR (LDR)
  // =========================================================================
  if (lessonId === 'ldr-gl5528') {
    const lux = clamp(num(controls, 'lux', 100), 1, 1000);
    const rFixed = Math.max(100, num(controls, 'rFixedOhms', 10000));
    const vcc = 5.0;

    // Authentic GL5528 power law: R(lux) = 10 kΩ * (lux / 10)^(-0.7)
    const rLdrAt = (l: number) => 10000 * Math.pow(Math.max(0.5, l) / 10, -0.7);
    const rLdr = rLdrAt(lux);
    const iDiv = vcc / (rLdr + rFixed);
    const vOut = iDiv * rFixed;
    const pLdr = iDiv * iDiv * rLdr;
    const tempC = Number((AMBIENT_TEMP_C + pLdr * 180).toFixed(2));

    // Power-law curve R_LDR (kΩ) vs illuminance (1..1000 lux) + divider V_out
    const luxSamples = [1, 2, 5, 10, 20, 40, 70, 100, 150, 220, 320, 450, 600, 800, 1000];
    const ptsR: LessonChartPoint[] = [];
    const ptsV: LessonChartPoint[] = [];
    for (const l of luxSamples) {
      const rl = rLdrAt(l);
      ptsR.push({ x: l, y: Number((rl / 1000).toFixed(2)) });
      ptsV.push({ x: l, y: Number(((vcc * rFixed) / (rl + rFixed)).toFixed(2)) });
    }

    const out = makeBaseOutput(lessonId, 85);
    out.voltageV = vcc;
    out.outputV = Number(vOut.toFixed(2));
    out.currentA = iDiv;
    out.powerW = pLdr;
    out.tempC = tempC;
    out.resistanceOhms = Math.round(rLdr);
    out.ledBrightness = Number(clamp(Math.log10(lux) / 3, 0.08, 1).toFixed(3));
    out.flowDirection = 1;
    out.flowSpeed = clamp(iDiv * 250, 0.12, 1.4);
    out.chartTitleLtr = `GL5528 R(lux) = ${(rLdr / 1000).toFixed(2)} kΩ  (V_out = ${vOut.toFixed(2)} V)`;
    out.chartXLabelLtr = 'Illuminance (lux)';
    out.chartYLabelLtr = 'R_LDR (kΩ)';
    out.chartKind = 'iv';
    out.chartPoints = ptsR;
    out.chartPoints2 = ptsV;
    out.highlightX = lux;
    out.highlightY = Number((rLdr / 1000).toFixed(2));

    if (lux < 15) {
      out.statusBadgeFa = `تاریک (${lux} lux) — R = ${(rLdr / 1000).toFixed(1)} kΩ، V_out = ${vOut.toFixed(2)} V`;
      out.statusBadgeEn = `Dark (${lux} lux) — R = ${(rLdr / 1000).toFixed(1)} kΩ, V_out = ${vOut.toFixed(2)} V`;
      out.statusTone = 'idle';
    } else {
      out.statusBadgeFa = `روشنایی ${lux} lux — R = ${rLdr >= 1000 ? `${(rLdr / 1000).toFixed(2)} kΩ` : `${Math.round(rLdr)} Ω`}`;
      out.statusBadgeEn = `Illuminated (${lux} lux) — R = ${rLdr >= 1000 ? `${(rLdr / 1000).toFixed(2)} kΩ` : `${Math.round(rLdr)} Ω`}`;
      out.statusTone = 'ok';
    }
    return out;
  }

  // =========================================================================
  // 21. MF52-103 10 kΩ NTC THERMISTOR (B = 3950 K)
  // =========================================================================
  if (lessonId === 'ntc-mf52') {
    const sensedTempC = clamp(num(controls, 'ambientTempC', 25), -10, 100);
    const vcc = num(controls, 'supplyV', 5.0);
    const r25 = 10000;
    const beta = 3950;
    const t25K = 298.15;

    const rNtcAt = (tc: number) => r25 * Math.exp(beta * (1 / (tc + 273.15) - 1 / t25K));
    const rNtc = rNtcAt(sensedTempC);
    const rRef = 10000;
    const iDiv = vcc / (rNtc + rRef);
    const vOut = vcc * (rRef / (rNtc + rRef)); // Increases monotonically with temperature
    const pNtc = iDiv * iDiv * rNtc;

    const pts: LessonChartPoint[] = [];
    for (let tc = -10; tc <= 100; tc += 5) {
      pts.push({ x: tc, y: Number((rNtcAt(tc) / 1000).toFixed(2)) });
    }

    const out = makeBaseOutput(lessonId, 125);
    out.voltageV = vcc;
    out.outputV = Number(vOut.toFixed(2));
    out.currentA = iDiv;
    out.powerW = pNtc;
    out.tempC = sensedTempC;
    out.resistanceOhms = Math.round(rNtc);
    out.flowDirection = 1;
    out.flowSpeed = clamp(iDiv * 2200, 0.15, 1.4);
    out.chartTitleLtr = `MF52-103 Steinhart-Hart R(T) (B = 3950 K)`;
    out.chartXLabelLtr = 'T (°C)';
    out.chartYLabelLtr = 'R_NTC (kΩ)';
    out.chartKind = 'iv';
    out.chartPoints = pts;
    out.highlightX = sensedTempC;
    out.highlightY = Number((rNtc / 1000).toFixed(2));

    const rFmt = rNtc >= 1000 ? `${(rNtc / 1000).toFixed(2)} kΩ` : `${Math.round(rNtc)} Ω`;
    if (sensedTempC >= 70) {
      out.statusBadgeFa = `دمای بالا (${sensedTempC} °C) — R = ${rFmt}، V_out = ${vOut.toFixed(2)} V`;
      out.statusBadgeEn = `Hot (${sensedTempC} °C) — R = ${rFmt}, V_out = ${vOut.toFixed(2)} V`;
      out.statusTone = 'warn';
    } else if (sensedTempC <= 5) {
      out.statusBadgeFa = `دمای سرد (${sensedTempC} °C) — R = ${rFmt}`;
      out.statusBadgeEn = `Cold (${sensedTempC} °C) — R = ${rFmt}`;
      out.statusTone = 'idle';
    } else {
      out.statusBadgeFa = `دمای ${sensedTempC} °C — R_NTC = ${rFmt} (V_out = ${vOut.toFixed(2)} V)`;
      out.statusBadgeEn = `T = ${sensedTempC} °C — R_NTC = ${rFmt} (V_out = ${vOut.toFixed(2)} V)`;
      out.statusTone = 'ok';
    }
    return out;
  }

  // =========================================================================
  // 22. LM7805CT +5V LINEAR VOLTAGE REGULATOR
  // =========================================================================
  if (lessonId === 'reg-lm7805') {
    const vin = clamp(num(controls, 'vinV', 9), 0, 24);
    const loadMa = clamp(num(controls, 'loadMa', 200), 0, 1200);
    const dropoutV = 2.0;

    const vOutAt = (vInVal: number): number => {
      if (vInVal < 1.4) return 0;
      if (vInVal < 5.0 + dropoutV) return clamp(vInVal - dropoutV, 0, 5.0);
      return 5.0;
    };

    const rawVOut = alreadyBurned ? 0 : vOutAt(vin);
    const iQuiescent = !alreadyBurned && vin >= 2.0 ? 0.005 : 0;
    const rawILoad = alreadyBurned || rawVOut < 0.1 ? 0 : (loadMa / 1000) * (rawVOut / 5.0);
    const rawITotal = rawILoad + iQuiescent;
    const rawPLoss = alreadyBurned ? 0 : Math.max(0, vin - rawVOut) * rawILoad + vin * iQuiescent;

    const params = {
      ...getDefaultParams15('reg-lm7805'),
      ratedPowerW: 4.0,
      thermalResistanceCPerW: 28,
      thermalCapacitanceJPerC: 0.045,
      maxTempC: 150,
      maxVoltageV: 35,
      maxCurrentA: 1.5,
    };

    const th = stepComponentThermalAndBurnout({
      catalogId: 'reg-lm7805',
      prevTempC: prevTemp,
      alreadyBurnedOut: alreadyBurned,
      prevBurnReason: prevReason,
      voltageV: vin,
      currentA: rawITotal,
      powerW: rawPLoss,
      params15: params,
      dtSec: dt,
    });

    const effVOut = th.burnedOut ? 0 : rawVOut;
    const effILoad = th.burnedOut ? 0 : rawILoad;
    const effPLoss = th.burnedOut ? 0 : rawPLoss;
    const effPct = vin > 0.5 && effILoad > 0 ? ((effVOut * effILoad) / (vin * (effILoad + iQuiescent))) * 100 : 0;

    const pts: LessonChartPoint[] = [];
    for (let x = 0; x <= 24; x += 1) {
      pts.push({ x, y: Number(vOutAt(x).toFixed(2)) });
    }

    const out = makeBaseOutput(lessonId, params.maxTempC);
    out.voltageV = vin;
    out.outputV = Number(effVOut.toFixed(2));
    out.currentA = effILoad + (th.burnedOut ? 0 : iQuiescent);
    out.powerW = effPLoss;
    out.tempC = th.tempC;
    out.burnedOut = th.burnedOut;
    out.burnReason = th.burnReason;
    out.efficiencyPct = Number(effPct.toFixed(1));
    out.flowDirection = effILoad > 0.001 ? 1 : 0;
    out.flowSpeed = effILoad > 0.001 ? clamp(effILoad * 1.4, 0.2, 1.5) : 0;
    out.chartTitleLtr = `LM7805CT Dropout & +5.0V Regulation (η = ${effPct.toFixed(0)}%)`;
    out.chartXLabelLtr = 'V_in (V)';
    out.chartYLabelLtr = 'V_out (V)';
    out.chartKind = 'iv';
    out.chartPoints = pts;
    out.highlightX = vin;
    out.highlightY = effVOut;

    if (th.burnedOut) {
      const b = burnedStatus(th.burnReason);
      out.statusBadgeFa = b.fa;
      out.statusBadgeEn = b.en;
      out.statusTone = 'danger';
    } else if (effPLoss > 4.0 || th.tempC > 105) {
      out.statusBadgeFa = `تلفات گرمایی شدید (${effPLoss.toFixed(1)} W) — نیاز به هیت‌سینک!`;
      out.statusBadgeEn = `Heavy Heat (${effPLoss.toFixed(1)} W) — Needs Heatsink!`;
      out.statusTone = 'warn';
    } else if (vin < 7.0) {
      out.statusBadgeFa = `ناحیه Dropout (V_in < 7 V) — خروجی ${effVOut.toFixed(2)} V`;
      out.statusBadgeEn = `In Dropout (V_in < 7 V) — V_out = ${effVOut.toFixed(2)} V`;
      out.statusTone = 'warn';
    } else {
      out.statusBadgeFa = `تثبیت پایدار +5.00 V (بازده ${effPct.toFixed(0)}٪، گرما ${effPLoss.toFixed(2)} W)`;
      out.statusBadgeEn = `Regulated +5.00 V (η = ${effPct.toFixed(0)}%, Loss ${effPLoss.toFixed(2)} W)`;
      out.statusTone = 'ok';
    }
    return out;
  }

  // =========================================================================
  // 23. 6F22 9V ALKALINE BATTERY
  // =========================================================================
  if (lessonId === 'battery-9v') {
    const loadOhms = clamp(num(controls, 'loadOhms', 100), 5, 500);
    const socPct = clamp(num(controls, 'socPct', 100), 10, 100);
    const soc = socPct / 100;

    // 6-cell alkaline model: V_oc 6.6..9.0 V, R_int 1.5 Ω fresh -> 7.35 Ω depleted
    const vOc = 6.6 + 2.4 * soc;
    const rInt = 1.5 + (1 - soc) * 6.5;
    const iLoad = vOc / (rInt + loadOhms);
    const vTerm = iLoad * loadOhms;
    const pLoad = vTerm * iLoad;
    const pInt = iLoad * iLoad * rInt;
    const effPct = (loadOhms / (rInt + loadOhms)) * 100;
    const tTarget = AMBIENT_TEMP_C + pInt * 14;
    const tempC = Number((tTarget + (prevTemp - tTarget) * Math.exp(-dt / 0.5)).toFixed(2));

    // Terminal voltage sag V_term(I) and delivered load power P_load(I) across 0..1.5 A
    const ptsV: LessonChartPoint[] = [];
    const ptsP: LessonChartPoint[] = [];
    for (let k = 0; k <= 15; k++) {
      const iAmp = k * 0.1;
      const vt = Math.max(0, vOc - iAmp * rInt);
      ptsV.push({ x: Number(iAmp.toFixed(1)), y: Number(vt.toFixed(2)) });
      ptsP.push({ x: Number(iAmp.toFixed(1)), y: Number((vt * iAmp).toFixed(2)) });
    }

    const out = makeBaseOutput(lessonId, 85);
    out.voltageV = Number(vTerm.toFixed(2));
    out.outputV = Number(vTerm.toFixed(2));
    out.currentA = iLoad;
    out.powerW = pLoad;
    out.tempC = tempC;
    out.chargeLevel = Number(soc.toFixed(2));
    out.resistanceOhms = Number(rInt.toFixed(2));
    out.efficiencyPct = Number(effPct.toFixed(1));
    out.flowDirection = iLoad > 0.001 ? 1 : 0;
    out.flowSpeed = clamp(iLoad * 1.6, 0.15, 1.5);
    out.chartTitleLtr = `6F22 Terminal Sag V_term(I) (V_OC=${vOc.toFixed(1)}V, R_int=${rInt.toFixed(1)}Ω)`;
    out.chartXLabelLtr = 'I_load (A)';
    out.chartYLabelLtr = 'V_term (V)';
    out.chartKind = 'iv';
    out.chartPoints = ptsV;
    out.chartPoints2 = ptsP;
    out.highlightX = Number(clamp(iLoad, 0, 1.5).toFixed(2));
    out.highlightY = Number(vTerm.toFixed(2));

    if (iLoad > 0.8 || pInt > 1.5) {
      out.statusBadgeFa = `جریان سنگین (${(iLoad * 1000).toFixed(0)} mA) — افت شدید به ${vTerm.toFixed(2)} V!`;
      out.statusBadgeEn = `Heavy Drain (${(iLoad * 1000).toFixed(0)} mA) — Sags to ${vTerm.toFixed(2)} V!`;
      out.statusTone = 'warn';
    } else if (socPct <= 20) {
      out.statusBadgeFa = `باتری ضعیف (${socPct}٪ — R_int = ${rInt.toFixed(1)} Ω، ${vTerm.toFixed(2)} V)`;
      out.statusBadgeEn = `Low Battery (${socPct}% — R_int = ${rInt.toFixed(1)} Ω, ${vTerm.toFixed(2)} V)`;
      out.statusTone = 'warn';
    } else {
      out.statusBadgeFa = `ولتاژ ترمینال ${vTerm.toFixed(2)} V (جریان ${(iLoad * 1000).toFixed(0)} mA)`;
      out.statusBadgeEn = `Terminal ${vTerm.toFixed(2)} V (${(iLoad * 1000).toFixed(0)} mA, SoC ${socPct}%)`;
      out.statusTone = 'ok';
    }
    return out;
  }

  // =========================================================================
  // 24. SS12D00 SPDT SLIDE & DS-04 4-BIT DIP SWITCHES
  // =========================================================================
  if (lessonId === 'switches-spdt-dip') {
    const nibble = Math.round(clamp(num(controls, 'dipNibble', 5), 0, 15));
    const spdtPos = bool(controls, 'spdtPos', false);
    const vcc = num(controls, 'supplyV', 5.0);

    const s4 = (nibble >> 3) & 1;
    const s3 = (nibble >> 2) & 1;
    const s2 = (nibble >> 1) & 1;
    const s1 = nibble & 1;
    const bitsOn = s4 + s3 + s2 + s1;
    const binStr = `${s4}${s3}${s2}${s1}`;

    const rPull = 10000;
    const rSpdtLoad = 1000;
    const iDip = bitsOn * (vcc / rPull);
    const iSpdt = vcc / rSpdtLoad;
    const iTotal = iDip + iSpdt;
    const pW = vcc * iTotal;
    const tempC = Number((AMBIENT_TEMP_C + pW * 20).toFixed(2));

    // Weighted 4-bit binary code ladder (0..15)
    const pts: LessonChartPoint[] = [];
    for (let code = 0; code <= 15; code++) {
      pts.push({ x: code, y: Number(((code / 15) * vcc).toFixed(2)) });
    }

    const out = makeBaseOutput(lessonId, 110);
    out.voltageV = vcc;
    out.outputV = Number(((nibble / 15) * vcc).toFixed(2));
    out.currentA = iTotal;
    out.powerW = pW;
    out.tempC = tempC;
    out.digitValue = nibble;
    out.resistanceOhms = 0.05;
    out.logicOutputHigh = spdtPos;
    out.flowDirection = 1;
    out.flowSpeed = clamp(0.25 + bitsOn * 0.25, 0.25, 1.3);
    out.chartTitleLtr = `DS-04 4-Bit Binary Code (${binStr} = ${nibble}) & SPDT Throw ${spdtPos ? 2 : 1}`;
    out.chartXLabelLtr = 'DIP Code (0–15)';
    out.chartYLabelLtr = 'Weighted V (V)';
    out.chartKind = 'bar';
    out.chartPoints = pts;
    out.highlightX = nibble;
    out.highlightY = Number(((nibble / 15) * vcc).toFixed(2));
    out.statusBadgeFa = `DIP: ${binStr} (${nibble}) | SPDT → مسیر ${spdtPos ? '2' : '1'}`;
    out.statusBadgeEn = `DIP: ${binStr} (${nibble}) | SPDT → Throw ${spdtPos ? '2' : '1'}`;
    out.statusTone = bitsOn > 0 ? 'ok' : 'idle';
    return out;
  }

  // =========================================================================
  // 25. FA-130 BRUSHED DC MOTOR (BACK-EMF & BIDIRECTIONAL CONTROL)
  // =========================================================================
  if (lessonId === 'motor-dc') {
    const v = clamp(num(controls, 'voltageV', 6), -9, 9);
    const loadPct = clamp(num(controls, 'mechLoadPct', 20), 0, 100);
    const absV = Math.abs(v);
    const rArm = 12.0; // Ω authentic FA-130 armature resistance
    const loadFrac = loadPct / 100;

    // Back-EMF physics: free spin induces 88% of applied voltage; 100% load stalls (E_b = 0)
    const rawRpmMag = alreadyBurned || absV < 0.4 ? 0 : (absV / 6.0) * 12000 * (1 - loadFrac);
    const eBack = alreadyBurned || absV < 0.4 ? 0 : (rawRpmMag / 12000) * 6.0 * 0.88;
    const rawI = alreadyBurned || absV < 0.4 ? 0 : Math.max(0, (absV - eBack) / rArm);
    const pCu = alreadyBurned ? 0 : rawI * rawI * rArm; // Copper Joule heating inside armature
    const pElec = alreadyBurned ? 0 : absV * rawI;

    const params = {
      ...getDefaultParams15('motor-dc-fa130'),
      ratedPowerW: 3.2,
      thermalResistanceCPerW: 34,
      thermalCapacitanceJPerC: 0.035,
      maxTempC: 125,
      maxVoltageV: 12,
      maxCurrentA: 1.2,
    };

    const th = stepComponentThermalAndBurnout({
      catalogId: 'motor-dc-fa130',
      prevTempC: prevTemp,
      alreadyBurnedOut: alreadyBurned,
      prevBurnReason: prevReason,
      voltageV: absV,
      currentA: rawI,
      powerW: pCu,
      params15: params,
      dtSec: dt,
    });

    const effI = th.burnedOut ? 0 : rawI;
    const effRpm = th.burnedOut ? 0 : Math.round(rawRpmMag) * (v < 0 ? -1 : 1);
    const effBackEmf = th.burnedOut ? 0 : eBack;

    // Iconic DC Motor Torque-Load curve: RPM (×100) [chartPoints] & I_a (mA) [chartPoints2] vs Load (%)
    const ptsRpm: LessonChartPoint[] = [];
    const ptsCurr: LessonChartPoint[] = [];
    for (let lp = 0; lp <= 100; lp += 5) {
      const lf = lp / 100;
      const rpmPt = absV < 0.4 ? 0 : (absV / 6.0) * 12000 * (1 - lf);
      const ebPt = absV < 0.4 ? 0 : (rpmPt / 12000) * 6.0 * 0.88;
      const iPt = absV < 0.4 ? 0 : ((absV - ebPt) / rArm) * 1000;
      ptsRpm.push({ x: lp, y: Number((rpmPt / 100).toFixed(1)) });
      ptsCurr.push({ x: lp, y: Number(iPt.toFixed(1)) });
    }

    const out = makeBaseOutput(lessonId, params.maxTempC);
    out.voltageV = v;
    out.outputV = Number(effBackEmf.toFixed(2));
    out.currentA = effI;
    out.powerW = th.burnedOut ? 0 : pElec;
    out.tempC = th.tempC;
    out.burnedOut = th.burnedOut;
    out.burnReason = th.burnReason;
    out.rpm = effRpm;
    out.backEmfV = Number(effBackEmf.toFixed(2));
    out.fluxIntensity = Number(clamp(effI / 0.65, 0, 1).toFixed(3));
    out.flowDirection = effI < 0.001 ? 0 : v >= 0 ? 1 : -1;
    out.flowSpeed = effI < 0.001 ? 0 : clamp(Math.abs(effRpm) / 9000, 0.15, 1.5);
    out.chartTitleLtr = `FA-130 Speed (×100 RPM) & Current (mA) vs Load`;
    out.chartXLabelLtr = 'Mech Load (%)';
    out.chartYLabelLtr = 'RPM×100 / mA';
    out.chartKind = 'iv';
    out.chartPoints = ptsRpm;
    out.chartPoints2 = ptsCurr;
    out.highlightX = loadPct;
    out.highlightY = Number((Math.abs(effRpm) / 100).toFixed(1));

    if (th.burnedOut) {
      const b = burnedStatus(th.burnReason);
      out.statusBadgeFa = b.fa;
      out.statusBadgeEn = b.en;
      out.statusTone = 'danger';
    } else if (loadPct >= 95 && absV >= 4) {
      out.statusBadgeFa = `قفل کامل شفت (STALL)! I = ${(effI * 1000).toFixed(0)} mA — سیم‌پیچ داغ!`;
      out.statusBadgeEn = `STALLED! I_stall = ${(effI * 1000).toFixed(0)} mA — Overheating!`;
      out.statusTone = 'warn';
    } else if (absV < 0.4) {
      out.statusBadgeFa = 'متوقف (0 RPM)';
      out.statusBadgeEn = 'Stopped (0 RPM)';
      out.statusTone = 'idle';
    } else {
      const dirFa = v >= 0 ? 'ساعتگرد' : 'پادساعتگرد';
      const dirEn = v >= 0 ? 'CW' : 'CCW';
      out.statusBadgeFa = `${Math.abs(effRpm)} RPM (${dirFa}) — E_b = ${effBackEmf.toFixed(1)} V`;
      out.statusBadgeEn = `${Math.abs(effRpm)} RPM (${dirEn}) — Back-EMF ${effBackEmf.toFixed(1)} V`;
      out.statusTone = 'ok';
    }
    return out;
  }

  // =========================================================================
  // 26. ARDUINO UNO R3 (ATMEGA328P 5V MCU)
  // =========================================================================
  if (lessonId === 'arduino-uno') {
    const pwmPct = clamp(num(controls, 'pwmDutyPct', 50), 0, 100);
    const adcInV = clamp(num(controls, 'adcInputV', 2.5), 0, 5.0);
    const ioLoadMa = clamp(num(controls, 'ioLoadMa', 15), 0, 60);
    const vcc = 5.0;

    const pwmAvgV = vcc * (pwmPct / 100);
    const adc10 = Math.round((adcInV / vcc) * 1023);
    const baseBoardA = 0.045;
    const rawI = alreadyBurned ? 0 : baseBoardA + ioLoadMa / 1000;
    const pinStressPower = ioLoadMa > 40 ? ((ioLoadMa - 35) / 25) * 2.2 : 0;
    const rawP = alreadyBurned ? 0 : vcc * rawI + pinStressPower;

    const params = {
      ...getDefaultParams15('arduino-uno-r3'),
      ratedPowerW: 1.4,
      thermalResistanceCPerW: 45,
      thermalCapacitanceJPerC: 0.05,
      maxTempC: 95,
      maxCurrentA: 0.5,
    };

    const th = stepComponentThermalAndBurnout({
      catalogId: 'arduino-uno-r3',
      prevTempC: prevTemp,
      alreadyBurnedOut: alreadyBurned,
      prevBurnReason: prevReason,
      voltageV: vcc,
      currentA: rawI,
      powerW: rawP,
      params15: params,
      dtSec: dt,
    });

    // 2 periods of 490 Hz PWM waveform + DC average line
    const ptsPwm: LessonChartPoint[] = [];
    const ptsAvg: LessonChartPoint[] = [];
    const duty = pwmPct / 100;
    for (let k = 0; k <= 40; k++) {
      const tNorm = (k / 40) * 2.0; // 0..2 periods
      const frac = tNorm - Math.floor(tNorm);
      const yPwm = th.burnedOut ? 0 : duty >= 0.99 ? vcc : duty <= 0.01 ? 0 : frac < duty ? vcc : 0;
      ptsPwm.push({ x: Number(tNorm.toFixed(2)), y: yPwm });
      ptsAvg.push({ x: Number(tNorm.toFixed(2)), y: th.burnedOut ? 0 : Number(pwmAvgV.toFixed(2)) });
    }

    const out = makeBaseOutput(lessonId, params.maxTempC);
    out.voltageV = vcc;
    out.outputV = th.burnedOut ? 0 : Number(pwmAvgV.toFixed(2));
    out.currentA = th.burnedOut ? 0 : rawI;
    out.powerW = th.burnedOut ? 0 : vcc * rawI;
    out.tempC = th.tempC;
    out.burnedOut = th.burnedOut;
    out.burnReason = th.burnReason;
    out.digitValue = adc10;
    out.ledBrightness = th.burnedOut ? 0 : Number(duty.toFixed(3));
    out.flowDirection = th.burnedOut ? 0 : 1;
    out.flowSpeed = th.burnedOut ? 0 : clamp(0.25 + duty * 0.9, 0.2, 1.3);
    out.chartTitleLtr = `Uno PWM (${pwmPct}%, V_avg=${pwmAvgV.toFixed(2)}V) | ADC=${adc10}/1023`;
    out.chartXLabelLtr = 'Periods (T)';
    out.chartYLabelLtr = 'V_PWM (V)';
    out.chartKind = 'wave';
    out.chartPoints = ptsPwm;
    out.chartPoints2 = ptsAvg;

    if (th.burnedOut) {
      const b = burnedStatus(th.burnReason);
      out.statusBadgeFa = b.fa;
      out.statusBadgeEn = b.en;
      out.statusTone = 'danger';
    } else if (ioLoadMa > 40) {
      out.statusBadgeFa = `هشدار GPIO (${ioLoadMa} mA > سقف 40 mA)! نیاز به ترانزیستور`;
      out.statusBadgeEn = `GPIO Overload (${ioLoadMa} mA > 40 mA Max)!`;
      out.statusTone = 'warn';
    } else {
      out.statusBadgeFa = `PWM ${pwmPct}٪ (${pwmAvgV.toFixed(2)} V) | A0 = ${adc10}/1023`;
      out.statusBadgeEn = `PWM ${pwmPct}% (${pwmAvgV.toFixed(2)} V) | ADC = ${adc10}/1023`;
      out.statusTone = 'ok';
    }
    return out;
  }

  // =========================================================================
  // 27. ESP32 DEVKIT V1 (3.3V DUAL-CORE WI-FI MCU)
  // =========================================================================
  if (lessonId === 'esp32-devkit') {
    const powerMode = Math.round(clamp(num(controls, 'powerMode', 1), 0, 2)); // 0=DeepSleep, 1=Active240, 2=WiFiTX
    const gpioInV = clamp(num(controls, 'gpioInV', 3.3), 0, 5.0);
    const pwmPct = clamp(num(controls, 'pwmDutyPct', 60), 0, 100);
    const vdd = 3.3;

    const modeCurrentsA = [0.00015, 0.08, 0.24];
    const modeNamesFa = ['Deep Sleep', 'Active 240 MHz', 'Wi-Fi TX'];
    const modeNamesEn = ['Deep Sleep', 'Active 240 MHz', 'Wi-Fi TX Burst'];

    let burnedOut = alreadyBurned;
    let burnReason: BurnReason | null = prevReason;
    let tempC = prevTemp;

    const baseI = modeCurrentsA[powerMode];
    const baseP = vdd * baseI;

    if (!burnedOut) {
      if (gpioInV > 3.6) {
        // 5V on non-5V-tolerant ESP32 GPIO drives heavy ESD clamp current & silicon overvoltage failure
        const excessV = gpioInV - 3.6;
        tempC = Number(Math.min(145, prevTemp + dt * (55 + excessV * 130)).toFixed(2));
        if (gpioInV >= 4.4 || tempC >= 85) {
          burnedOut = true;
          burnReason = 'overvoltage';
          tempC = Math.max(tempC, 96);
        }
      } else {
        const tTarget = AMBIENT_TEMP_C + baseP * 32;
        tempC = Number((tTarget + (prevTemp - tTarget) * Math.exp(-dt / 0.4)).toFixed(2));
      }
    } else {
      tempC = Number((AMBIENT_TEMP_C + (prevTemp - AMBIENT_TEMP_C) * Math.exp(-dt / 1.0)).toFixed(2));
    }

    const effI = burnedOut ? 0 : baseI;
    const effP = burnedOut ? 0 : baseP;
    const adc12 = Math.round((clamp(gpioInV, 0, vdd) / vdd) * 4095);
    const pwmAvgV = vdd * (pwmPct / 100);

    // ESP32 Power Profile across 6 operating modes (mA)
    const pts: LessonChartPoint[] = [
      { x: 0, y: 0.15 }, // Deep Sleep
      { x: 1, y: 0.8 },  // Light Sleep
      { x: 2, y: 20 },   // Modem Sleep
      { x: 3, y: 45 },   // CPU 80 MHz
      { x: 4, y: 80 },   // CPU 240 MHz
      { x: 5, y: 240 },  // Wi-Fi TX Burst
    ];
    const hlIdx = powerMode === 0 ? 0 : powerMode === 1 ? 4 : 5;

    const out = makeBaseOutput(lessonId, 85);
    out.voltageV = vdd;
    out.outputV = burnedOut ? 0 : Number(pwmAvgV.toFixed(2));
    out.currentA = effI;
    out.powerW = effP;
    out.tempC = tempC;
    out.burnedOut = burnedOut;
    out.burnReason = burnReason;
    out.digitValue = adc12;
    out.ledBrightness = burnedOut ? 0 : powerMode === 0 ? 0.05 : Number((pwmPct / 100).toFixed(3));
    out.flowDirection = effI > 0.001 ? 1 : 0;
    out.flowSpeed = effI > 0.001 ? clamp(effI * 5, 0.2, 1.5) : 0;
    out.chartTitleLtr = `ESP32 Power Modes (mA) | ADC12=${adc12}/4095`;
    out.chartXLabelLtr = 'Mode (0=Sleep..5=WiFi)';
    out.chartYLabelLtr = 'I_DD (mA)';
    out.chartKind = 'bar';
    out.chartPoints = pts;
    out.highlightX = hlIdx;
    out.highlightY = Number((effI * 1000).toFixed(2));

    if (burnedOut) {
      const b = burnedStatus(burnReason);
      out.statusBadgeFa = b.fa;
      out.statusBadgeEn = b.en;
      out.statusTone = 'danger';
    } else if (gpioInV > 3.6) {
      out.statusBadgeFa = `هشدار اضافه‌ولتاژ GPIO (${gpioInV.toFixed(1)} V > 3.6 V)!`;
      out.statusBadgeEn = `GPIO Over-Voltage (${gpioInV.toFixed(1)} V > 3.6 V Max)!`;
      out.statusTone = 'warn';
    } else {
      out.statusBadgeFa = `${modeNamesFa[powerMode]} (${(effI * 1000).toFixed(1)} mA) | ADC = ${adc12}`;
      out.statusBadgeEn = `${modeNamesEn[powerMode]} (${(effI * 1000).toFixed(1)} mA) | ADC = ${adc12}`;
      out.statusTone = powerMode === 0 ? 'idle' : 'ok';
    }
    return out;
  }

  // =========================================================================
  // 28. HC-SR04 40 kHz ULTRASONIC DISTANCE SENSOR
  // =========================================================================
  if (lessonId === 'hcsr04') {
    const distanceCm = clamp(num(controls, 'distanceCm', 35), 2, 400);
    const airTempC = clamp(num(controls, 'airTempC', 20), 0, 45);
    const vcc = 5.0;

    const vSound = 331.3 + 0.606 * airTempC; // m/s authentic acoustic speed in air
    const echoUsAt = (dCm: number) => ((2 * (dCm / 100)) / vSound) * 1e6;
    const echoUs = echoUsAt(distanceCm);
    const iActive = 0.015; // 15 mA sonar drive
    const pW = vcc * iActive;
    const tempC = Number((AMBIENT_TEMP_C + pW * 45).toFixed(2));

    // Echo pulse duration (ms) vs Target Distance (2..400 cm)
    const pts: LessonChartPoint[] = [];
    for (let d = 0; d <= 400; d += 20) {
      const dClamped = Math.max(2, d);
      pts.push({ x: dClamped, y: Number((echoUsAt(dClamped) / 1000).toFixed(2)) });
    }

    const out = makeBaseOutput(lessonId, 85);
    out.voltageV = vcc;
    out.outputV = Number(clamp((echoUs / 23500) * 5.0, 0, 5).toFixed(2));
    out.currentA = iActive;
    out.powerW = pW;
    out.tempC = tempC;
    out.distanceCm = distanceCm;
    out.echoUs = Number(echoUs.toFixed(1));
    out.fluxIntensity = Number(clamp(1 - distanceCm / 420, 0.1, 1).toFixed(3));
    out.flowDirection = 1;
    out.flowSpeed = clamp(1.2 - distanceCm / 420, 0.2, 1.2);
    out.chartTitleLtr = `HC-SR04 Echo Time vs Distance (c = ${vSound.toFixed(1)} m/s)`;
    out.chartXLabelLtr = 'Distance (cm)';
    out.chartYLabelLtr = 't_echo (ms)';
    out.chartKind = 'iv';
    out.chartPoints = pts;
    out.highlightX = distanceCm;
    out.highlightY = Number((echoUs / 1000).toFixed(2));
    out.statusBadgeFa = `فاصله ${distanceCm} cm — پالس ECHO = ${Math.round(echoUs)} µs`;
    out.statusBadgeEn = `Range ${distanceCm} cm — ECHO = ${Math.round(echoUs)} µs`;
    out.statusTone = distanceCm < 10 ? 'warn' : 'ok';
    return out;
  }

  // =========================================================================
  // 29. ENVIRONMENTAL SENSORS (DHT22, PIR HC-SR501 & SOIL MOISTURE)
  // =========================================================================
  if (lessonId === 'dht22-soil-pir') {
    const sensedTempC = clamp(num(controls, 'tempC', 24), -20, 60);
    const moisturePct = clamp(num(controls, 'moisturePct', 42), 0, 100);
    const pirMotion = bool(controls, 'pirMotion', false);
    const vcc = 5.0;
    const thresholdPct = 50;

    const vSoilAo = vcc * (1 - moisturePct / 100);
    const soilDryAlarm = moisturePct < thresholdPct;
    const iSuite = 0.0015 + 0.015 + (pirMotion ? 0.003 : 0.0001); // DHT22 + LM393 Soil + PIR
    const pW = vcc * iSuite;

    // Soil Moisture Analog V_AO (V) & LM393 Digital Threshold DO (V) across 0..100%
    const ptsAo: LessonChartPoint[] = [];
    const ptsDo: LessonChartPoint[] = [];
    for (let m = 0; m <= 100; m += 5) {
      ptsAo.push({ x: m, y: Number((vcc * (1 - m / 100)).toFixed(2)) });
      ptsDo.push({ x: m, y: m < thresholdPct ? 5.0 : 0.0 });
    }

    const out = makeBaseOutput(lessonId, 85);
    out.voltageV = vcc;
    out.outputV = Number((pirMotion ? 3.3 : vSoilAo).toFixed(2));
    out.currentA = iSuite;
    out.powerW = pW;
    out.tempC = sensedTempC;
    out.logicOutputHigh = pirMotion || soilDryAlarm;
    out.ledBrightness = pirMotion ? 1.0 : soilDryAlarm ? 0.65 : 0.12;
    out.flowDirection = 1;
    out.flowSpeed = pirMotion ? 1.1 : 0.45;
    out.chartTitleLtr = `Soil V_AO & LM393 DO (50% Th) | DHT22 ${sensedTempC}°C`;
    out.chartXLabelLtr = 'Moisture (%)';
    out.chartYLabelLtr = 'V_out (V)';
    out.chartKind = 'iv';
    out.chartPoints = ptsAo;
    out.chartPoints2 = ptsDo;
    out.highlightX = moisturePct;
    out.highlightY = Number(vSoilAo.toFixed(2));

    if (pirMotion) {
      out.statusBadgeFa = `حرکت PIR تشخیص داده شد (3.3 V) | ${sensedTempC}°C / ${moisturePct}٪`;
      out.statusBadgeEn = `PIR Motion HIGH (3.3 V) | ${sensedTempC}°C / ${moisturePct}% RH`;
      out.statusTone = 'warn';
    } else if (soilDryAlarm) {
      out.statusBadgeFa = `خاک خشک (DO=HIGH، AO=${vSoilAo.toFixed(2)} V) | ${sensedTempC}°C`;
      out.statusBadgeEn = `Dry Soil Alert (DO=HIGH, AO=${vSoilAo.toFixed(2)} V) | ${sensedTempC}°C`;
      out.statusTone = 'warn';
    } else {
      out.statusBadgeFa = `محیط پایدار: ${sensedTempC}°C، رطوبت ${moisturePct}٪، بدون حرکت`;
      out.statusBadgeEn = `Normal: ${sensedTempC}°C, ${moisturePct}% Moisture, PIR Idle`;
      out.statusTone = 'ok';
    }
    return out;
  }

  // =========================================================================
  // 30. MFRC522 13.56 MHz SPI RFID READER
  // =========================================================================
  if (lessonId === 'rfid-rc522') {
    const distCm = clamp(num(controls, 'cardDistanceCm', 2.0), 0, 8);
    const cardType = Math.round(clamp(num(controls, 'cardType', 1), 0, 2)); // 0=None, 1=Auth, 2=Unauth
    const supplyV = num(controls, 'supplyV', 3.3);
    const rCoil = 2.2; // cm effective planar antenna radius

    const couplingAt = (d: number) => 1 / Math.pow(1 + Math.pow(d / rCoil, 2), 1.5);
    const kField = couplingAt(distCm);
    const inRange = cardType !== 0 && distCm <= 4.5;

    let burnedOut = alreadyBurned;
    let burnReason: BurnReason | null = prevReason;
    let tempC = prevTemp;

    const rawI = burnedOut ? 0 : 0.026 + (inRange ? 0.008 : 0);
    if (!burnedOut) {
      if (supplyV > 3.6) {
        burnedOut = true;
        burnReason = 'overvoltage';
        tempC = 112;
      } else {
        const tTarget = AMBIENT_TEMP_C + supplyV * rawI * 65;
        tempC = Number((tTarget + (prevTemp - tTarget) * Math.exp(-dt / 0.4)).toFixed(2));
      }
    } else {
      tempC = Number((AMBIENT_TEMP_C + (prevTemp - AMBIENT_TEMP_C) * Math.exp(-dt / 1.0)).toFixed(2));
    }

    const effI = burnedOut ? 0 : rawI;
    const pts: LessonChartPoint[] = [];
    for (let d = 0; d <= 8.001; d += 0.5) {
      pts.push({ x: Number(d.toFixed(1)), y: Number((couplingAt(d) * 100).toFixed(1)) });
    }

    const out = makeBaseOutput(lessonId, 85);
    out.voltageV = supplyV;
    out.outputV = burnedOut ? 0 : inRange ? 0.0 : 3.3; // Active-LOW IRQ drops to 0 V on valid tag read
    out.currentA = effI;
    out.powerW = burnedOut ? 0 : supplyV * effI;
    out.tempC = tempC;
    out.burnedOut = burnedOut;
    out.burnReason = burnReason;
    out.distanceCm = distCm;
    out.fluxIntensity = burnedOut ? 0 : Number(clamp(cardType === 0 ? 0.35 : kField, 0.1, 1).toFixed(3));
    out.logicOutputHigh = !burnedOut && inRange && cardType === 1;
    out.ledBrightness = burnedOut ? 0 : inRange ? 1.0 : 0.25;
    out.flowDirection = effI > 0.001 ? 1 : 0;
    out.flowSpeed = burnedOut ? 0 : inRange ? 1.1 : 0.4;
    out.chartTitleLtr = 'MFRC522 13.56 MHz Near-Field Coupling k(d) (%)';
    out.chartXLabelLtr = 'Distance (cm)';
    out.chartYLabelLtr = 'Coupling (%)';
    out.chartKind = 'iv';
    out.chartPoints = pts;
    out.highlightX = distCm;
    out.highlightY = Number((kField * 100).toFixed(1));

    if (burnedOut) {
      const b = burnedStatus(burnReason);
      out.statusBadgeFa = b.fa;
      out.statusBadgeEn = b.en;
      out.statusTone = 'danger';
    } else if (cardType === 0) {
      out.statusBadgeFa = 'آماده اسکن — بدون کارت در میدان ۱۳.۵۶MHz';
      out.statusBadgeEn = 'Scanning 13.56 MHz — No Card';
      out.statusTone = 'idle';
    } else if (!inRange) {
      out.statusBadgeFa = `کارت خارج از برد (${distCm.toFixed(1)} cm > 4.5 cm)`;
      out.statusBadgeEn = `Out of Range (${distCm.toFixed(1)} cm > 4.5 cm)`;
      out.statusTone = 'idle';
    } else if (cardType === 1) {
      out.statusBadgeFa = 'کارت مجاز خوانده شد (UID A3:4F:19:02 — IRQ=LOW)';
      out.statusBadgeEn = 'Authorized UID A3:4F:19:02 (IRQ=LOW)';
      out.statusTone = 'ok';
    } else {
      out.statusBadgeFa = 'کارت غیرمجاز شناسایی شد (UID FF:00:E1:7B)!';
      out.statusBadgeEn = 'Unauthorized Tag FF:00:E1:7B Denied!';
      out.statusTone = 'warn';
    }
    return out;
  }

  // =========================================================================
  // 31. LCD 16×4 (HD44780) & 0.96" I2C OLED (SSD1306) DISPLAYS
  // =========================================================================
  if (lessonId === 'lcd-oled-displays') {
    const tech = Math.round(clamp(num(controls, 'displayTech', 0), 0, 1)); // 0=OLED, 1=LCD16x4
    const litPct = clamp(num(controls, 'litPixelsPct', 35), 0, 100);
    const blOn = bool(controls, 'backlightOn', true);

    const isOled = tech === 0;
    const vSupply = isOled ? 3.3 : 5.0;
    const iOledAt = (pct: number) => (blOn ? 0.002 + (pct / 100) * 0.022 : 0.0005);
    const iLcd = 0.002 + (blOn ? 0.045 : 0);
    const effI = isOled ? iOledAt(litPct) : iLcd;
    const pW = vSupply * effI;
    const tempC = Number((AMBIENT_TEMP_C + pW * 55).toFixed(2));

    // Direct power comparison: OLED self-emissive scaling vs LCD flat backlight current
    const ptsOled: LessonChartPoint[] = [];
    const ptsLcd: LessonChartPoint[] = [];
    for (let pct = 0; pct <= 100; pct += 10) {
      ptsOled.push({ x: pct, y: Number((iOledAt(pct) * 1000).toFixed(1)) });
      ptsLcd.push({ x: pct, y: Number((iLcd * 1000).toFixed(1)) });
    }

    const out = makeBaseOutput(lessonId, 85);
    out.voltageV = vSupply;
    out.outputV = vSupply;
    out.currentA = effI;
    out.powerW = pW;
    out.tempC = tempC;
    out.ledBrightness = blOn ? (isOled ? clamp(litPct / 100, 0.1, 1) : 0.85) : 0;
    out.flowDirection = effI > 0.0008 ? 1 : 0;
    out.flowSpeed = clamp(effI * 22, 0.12, 1.3);
    out.chartTitleLtr = 'OLED (Linear) vs LCD 16×4 (Constant Backlight) Current';
    out.chartXLabelLtr = 'Lit Pixels (%)';
    out.chartYLabelLtr = 'I (mA)';
    out.chartKind = 'iv';
    out.chartPoints = ptsOled;
    out.chartPoints2 = ptsLcd;
    out.highlightX = litPct;
    out.highlightY = Number((effI * 1000).toFixed(1));

    if (!blOn) {
      out.statusBadgeFa = isOled ? 'OLED خاموش (0.5 mA خواب)' : 'نور پس‌زمینه LCD خاموش (2.0 mA)';
      out.statusBadgeEn = isOled ? 'OLED Sleep (0.5 mA)' : 'LCD Backlight OFF (2.0 mA)';
      out.statusTone = 'idle';
    } else if (isOled) {
      out.statusBadgeFa = `OLED I2C: ${litPct}٪ پیکسل روشن — ${(effI * 1000).toFixed(1)} mA (۲ سیم SDA/SCL)`;
      out.statusBadgeEn = `OLED I2C: ${litPct}% Lit — ${(effI * 1000).toFixed(1)} mA (2-Wire)`;
      out.statusTone = 'ok';
    } else {
      out.statusBadgeFa = `LCD 16×4: نور پس‌زمینه ثابت — ${(effI * 1000).toFixed(1)} mA (۶ خط موازی)`;
      out.statusBadgeEn = `LCD 16×4: Constant Backlight — ${(effI * 1000).toFixed(1)} mA (6-Wire)`;
      out.statusTone = 'ok';
    }
    return out;
  }

  // =========================================================================
  // 32. ACTUATORS: SG90 PWM SERVO, 5V SPDT RELAY & ACTIVE PIEZO BUZZER
  // =========================================================================
  if (lessonId === 'actuators-servo-relay-buzzer') {
    const mode = Math.round(clamp(num(controls, 'actuatorMode', 0), 0, 2)); // 0=SG90, 1=Relay, 2=Buzzer
    const pulseMs = clamp(num(controls, 'pulseWidthMs', 1.5), 0.5, 2.5);
    const active = bool(controls, 'triggerActive', true);
    const vcc = 5.0;

    const out = makeBaseOutput(lessonId, 85);
    out.voltageV = vcc;

    if (mode === 0) {
      // SG90 Micro Servo: 0.5..2.5 ms @ 50 Hz -> 0°..180°
      const angleDeg = active ? Number(clamp(((pulseMs - 0.5) / 2.0) * 180, 0, 180).toFixed(1)) : 0;
      const iServo = active ? 0.015 + 0.14 * (0.4 + Math.abs(pulseMs - 1.5) * 0.45) : 0.008;
      const pW = vcc * iServo;
      const pts: LessonChartPoint[] = [];
      for (let k = 0; k <= 20; k++) {
        const pw = 0.5 + k * 0.1;
        pts.push({ x: Number(pw.toFixed(1)), y: Number((((pw - 0.5) / 2.0) * 180).toFixed(1)) });
      }
      out.outputV = active ? vcc : 0;
      out.currentA = iServo;
      out.powerW = pW;
      out.tempC = Number((AMBIENT_TEMP_C + pW * 28).toFixed(2));
      out.servoAngleDeg = angleDeg;
      out.pulseWidthMs = pulseMs;
      out.flowDirection = active ? 1 : 0;
      out.flowSpeed = active ? clamp(iServo * 6, 0.25, 1.3) : 0.05;
      out.chartTitleLtr = `SG90 50 Hz PWM Pulse Width vs Angle (${angleDeg.toFixed(0)}°)`;
      out.chartXLabelLtr = 't_pulse (ms)';
      out.chartYLabelLtr = 'Angle (°)';
      out.chartKind = 'iv';
      out.chartPoints = pts;
      out.highlightX = pulseMs;
      out.highlightY = angleDeg;
      out.statusBadgeFa = active
        ? `سروو SG90: پالس ${pulseMs.toFixed(1)} ms → زاویه ${angleDeg.toFixed(0)}°`
        : 'سروو SG90 آماده (بدون پالس PWM)';
      out.statusBadgeEn = active
        ? `SG90 Servo: ${pulseMs.toFixed(1)} ms → ${angleDeg.toFixed(0)}°`
        : 'SG90 Idle (No PWM Pulse)';
      out.statusTone = active ? 'ok' : 'idle';
      return out;
    }

    if (mode === 1) {
      // 5V SPDT Relay Coil (70 Ω, ~71 mA, RL energization curve)
      const rCoil = 70;
      const iCoil = active ? vcc / rCoil : 0;
      const pW = vcc * iCoil;
      const tauMs = 4.5;
      const pts: LessonChartPoint[] = [];
      for (let t = 0; t <= 25; t += 1.25) {
        const iMs = active ? (vcc / rCoil) * 1000 * (1 - Math.exp(-t / tauMs)) : (vcc / rCoil) * 1000 * Math.exp(-t / tauMs);
        pts.push({ x: Number(t.toFixed(2)), y: Number(iMs.toFixed(1)) });
      }
      out.outputV = active ? vcc : 0;
      out.currentA = iCoil;
      out.powerW = pW;
      out.tempC = Number((AMBIENT_TEMP_C + pW * 48).toFixed(2));
      out.fluxIntensity = active ? 0.92 : 0;
      out.logicOutputHigh = active;
      out.ledBrightness = active ? 1.0 : 0.05;
      out.flowDirection = active ? 1 : 0;
      out.flowSpeed = active ? 0.95 : 0;
      out.chartTitleLtr = '5V SPDT Relay Coil RL Current Response (70 Ω + Flyback)';
      out.chartXLabelLtr = 't (ms)';
      out.chartYLabelLtr = 'I_coil (mA)';
      out.chartKind = 'rc';
      out.chartPoints = pts;
      out.highlightX = 20;
      out.highlightY = Number((iCoil * 1000).toFixed(1));
      out.statusBadgeFa = active
        ? 'رله فعال (COM ↔ NO وصل — بوبین 71 mA)'
        : 'رله خاموش (COM ↔ NC وصل — 0 mA)';
      out.statusBadgeEn = active
        ? 'Relay Energized (COM ↔ NO Closed, 71 mA)'
        : 'Relay Idle (COM ↔ NC Closed, 0 mA)';
      out.statusTone = active ? 'ok' : 'idle';
      return out;
    }

    // 5V Active Piezo Buzzer (2.4 kHz self-oscillating tone, 25 mA)
    const iBuz = active ? 0.025 : 0;
    const pW = vcc * iBuz;
    const pts: LessonChartPoint[] = [];
    for (let k = 0; k <= 32; k++) {
      const tMs = (k / 32) * 1.0; // 1.0 ms window (~2.4 cycles @ 2.4 kHz)
      const phase = (tMs * 2.4) % 1;
      pts.push({ x: Number(tMs.toFixed(3)), y: active ? (phase < 0.5 ? 5.0 : 0.0) : 0.0 });
    }
    out.outputV = active ? vcc : 0;
    out.currentA = iBuz;
    out.powerW = pW;
    out.tempC = Number((AMBIENT_TEMP_C + pW * 40).toFixed(2));
    out.logicOutputHigh = active;
    out.ledBrightness = active ? 0.95 : 0;
    out.flowDirection = active ? 1 : 0;
    out.flowSpeed = active ? 1.15 : 0;
    out.chartTitleLtr = 'Active Piezo Buzzer 2.4 kHz Internal Drive Waveform';
    out.chartXLabelLtr = 't (ms)';
    out.chartYLabelLtr = 'V_piezo (V)';
    out.chartKind = 'wave';
    out.chartPoints = pts;
    out.statusBadgeFa = active ? 'بازر فعال: بوق 2.4 kHz (85 dB — 25 mA)' : 'بازر خاموش (0 mA)';
    out.statusBadgeEn = active ? 'Buzzer Sounding: 2.4 kHz (85 dB, 25 mA)' : 'Buzzer Silent (0 mA)';
    out.statusTone = active ? 'ok' : 'idle';
    return out;
  }

  // Unreachable fallback
  return makeBaseOutput(lessonId, 125);
}
