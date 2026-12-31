/**
 * CircuitLoft — Thermal ODE, Permanent Component Burnout & FLIR Ironbow Colormap
 *
 * Differential thermal model:
 *   dT/dt = (P - (T - T_amb) / R_th) / C_th
 * Integrated analytically per step so it stays unconditionally stable across any dt.
 *
 * Ideal datasheet parts (`isIdeal === true`) NEVER heat up and NEVER burn out.
 * Real datasheet parts heat realistically with calibrated thermal runaway acceleration
 * under severe overpower (>1.2x / >2.5x ratedPowerW) so 30 V across a real 1/4W 1 kΩ
 * resistor visibly heats and burns out permanently within ~1–2 seconds.
 */

import type { BurnReason, ComponentParameters15 } from '../contracts';

export const AMBIENT_TEMP_C = 25.0;

/**
 * Returns true for any polarized electrolytic capacitor catalog ID — both fixed
 * legacy parts (`cap-elec-*`) and parametric real-datasheet families (`cap-family-electrolytic*`).
 */
export function isPolarizedElectrolyticCatalogId(catalogId: string): boolean {
  return (
    catalogId.startsWith('cap-elec-') ||
    catalogId.startsWith('cap-family-electrolytic') ||
    catalogId === 'cap-family-low-esr-smps' ||
    catalogId === 'cap-family-tantalum-16v' ||
    catalogId === 'cap-family-supercap-5v5'
  );
}

export interface ThermalStepInput {
  catalogId: string;
  isIdeal?: boolean;
  prevTempC: number;
  alreadyBurnedOut: boolean;
  prevBurnReason: BurnReason | null;
  voltageV: number;
  currentA: number;
  powerW: number;
  params15: ComponentParameters15;
  dtSec: number;
}

export interface ThermalStepOutput {
  tempC: number;
  burnedOut: boolean;
  burnReason: BurnReason | null;
  justBurnedOut: boolean;
  thermalStress: number;
}

/**
 * Advance thermal ODE by dtSec and evaluate physical destruction limits:
 * - Ideal datasheet parts (`isIdeal = true`): stay at 25.0 °C, NEVER burn out!
 * - Fuse overcurrent -> 'fuse_blown'
 * - Reverse-biased electrolytic capacitor (V < -1.5 V) -> 'reverse_polarity'
 * - Severe overvoltage (|V| > 1.35 * maxVoltageV) -> 'overvoltage'
 * - Severe overcurrent (|I| > 2.5 * maxCurrentA) -> 'overcurrent'
 * - Over-temperature (T >= maxTempC) with realistic thermal runaway above 1.2x/2.5x P_rated -> 'overtemp'
 */
export function stepComponentThermalAndBurnout(input: ThermalStepInput): ThermalStepOutput {
  const {
    catalogId,
    isIdeal,
    prevTempC,
    alreadyBurnedOut,
    prevBurnReason,
    voltageV,
    currentA,
    powerW,
    params15,
    dtSec,
  } = input;

  // Theoretical Ideal parts have infinite ratings & zero self-heating
  if (isIdeal) {
    return {
      tempC: AMBIENT_TEMP_C,
      burnedOut: false,
      burnReason: null,
      justBurnedOut: false,
      thermalStress: 0,
    };
  }

  const dt = Math.max(0.001, Math.min(dtSec, 2.0));
  const rTh = Math.max(0.5, params15.thermalResistanceCPerW || 120);
  const cTh = Math.max(0.005, params15.thermalCapacitanceJPerC || 0.025);
  const maxTemp = Math.max(55, params15.maxTempC || 150);
  const ratedPower = Math.max(0.005, params15.ratedPowerW || 0.25);

  const absV = Math.abs(voltageV);
  const absI = Math.abs(currentA);
  const safePower = alreadyBurnedOut ? 0 : Math.max(0, powerW);

  // If already burned out, component is open-circuit (P = 0) and cools gradually toward ambient
  if (alreadyBurnedOut) {
    const tau = Math.max(0.25, rTh * cTh);
    const nextTemp = AMBIENT_TEMP_C + (prevTempC - AMBIENT_TEMP_C) * Math.exp(-dt / tau);
    return {
      tempC: Number(Math.max(AMBIENT_TEMP_C, nextTemp).toFixed(2)),
      burnedOut: true,
      burnReason: prevBurnReason ?? 'overtemp',
      justBurnedOut: false,
      thermalStress: Number(
        Math.min(1, Math.max(0, (nextTemp - AMBIENT_TEMP_C) / (maxTemp - AMBIENT_TEMP_C))).toFixed(3)
      ),
    };
  }

  // Realistic thermal runaway acceleration under moderate (>1.2x) & severe (>2.5x) overpower
  const overloadRatio = safePower / ratedPower;
  let runawayAccel = 1.0;
  if (overloadRatio > 2.5) {
    runawayAccel = 2.82 + (overloadRatio - 2.5) * 2.8;
  } else if (overloadRatio > 1.2) {
    runawayAccel = 1.0 + (overloadRatio - 1.2) * 1.4;
  }

  const tSteady = AMBIENT_TEMP_C + safePower * rTh;
  const tau = Math.max(0.04, (rTh * cTh) / runawayAccel);
  let nextTemp = tSteady + (prevTempC - tSteady) * Math.exp(-dt / tau);
  nextTemp = Math.max(AMBIENT_TEMP_C, Math.min(nextTemp, maxTemp + 160));

  let burnReason: BurnReason | null = null;

  // 1. Glass Cartridge Fuse & Flameproof Fusible Resistor clean open-circuit blow check
  const isFusibleDevice =
    catalogId.startsWith('fuse-') || catalogId === 'res-family-fusible-1w';
  if (isFusibleDevice && params15.fuseCurrentA && absI > params15.fuseCurrentA) {
    burnReason = 'fuse_blown';
    nextTemp = Math.max(nextTemp, maxTemp * 1.05);
  }

  // 2. Polarized Electrolytic / Tantalum / Supercapacitor reverse voltage check (pin1 = '+', pin2 = '-')
  const revThreshV = catalogId === 'cap-family-tantalum-16v' ? -0.8 : -1.5;
  if (!burnReason && isPolarizedElectrolyticCatalogId(catalogId) && voltageV < revThreshV) {
    burnReason = 'reverse_polarity';
    nextTemp = Math.max(nextTemp, maxTemp * 1.12);
  }

  // 3. Severe over-voltage dielectric/junction breakdown
  if (!burnReason && params15.maxVoltageV > 0 && absV > 1.35 * params15.maxVoltageV) {
    burnReason = 'overvoltage';
    nextTemp = Math.max(nextTemp, maxTemp * 1.15);
  }

  // 4. Severe over-current bond-wire / junction fusing
  if (!burnReason && params15.maxCurrentA > 0 && absI > 2.5 * params15.maxCurrentA) {
    burnReason = 'overcurrent';
    nextTemp = Math.max(nextTemp, maxTemp * 1.15);
  }

  // 5. Thermal limit exceeded (including accelerated overpower thermal runaway)
  if (!burnReason && nextTemp >= maxTemp) {
    burnReason = 'overtemp';
  }

  const burnedOut = burnReason !== null;
  const thermalStress = Math.min(
    1,
    Math.max(0, (nextTemp - AMBIENT_TEMP_C) / Math.max(10, maxTemp - AMBIENT_TEMP_C))
  );

  return {
    tempC: Number(nextTemp.toFixed(2)),
    burnedOut,
    burnReason,
    justBurnedOut: burnedOut,
    thermalStress: Number(thermalStress.toFixed(3)),
  };
}

// ==================== FLIR IRONBOW THERMAL COLORMAP ====================

interface ColorStop {
  tempC: number;
  r: number;
  g: number;
  b: number;
}

const IRONBOW_STOPS: readonly ColorStop[] = [
  { tempC: 25, r: 14, g: 16, b: 74 },     // Deep cool indigo-blue (ambient 25 °C)
  { tempC: 45, r: 92, g: 16, b: 132 },    // Violet-purple
  { tempC: 75, r: 184, g: 28, b: 96 },    // Crimson-magenta
  { tempC: 110, r: 235, g: 94, b: 26 },   // Hot orange-red
  { tempC: 145, r: 250, g: 198, b: 36 },  // Bright amber-yellow
  { tempC: 180, r: 255, g: 250, b: 214 }, // Incandescent white-yellow
];

/** Compute RGB [0..255] along the standard FLIR Ironbow thermal palette */
export function flirIronbowRGB(tempC: number): [number, number, number] {
  if (!Number.isFinite(tempC) || tempC <= IRONBOW_STOPS[0].tempC) {
    const s = IRONBOW_STOPS[0];
    return [s.r, s.g, s.b];
  }
  const last = IRONBOW_STOPS[IRONBOW_STOPS.length - 1];
  if (tempC >= last.tempC) {
    return [last.r, last.g, last.b];
  }
  for (let i = 0; i < IRONBOW_STOPS.length - 1; i++) {
    const a = IRONBOW_STOPS[i];
    const b = IRONBOW_STOPS[i + 1];
    if (tempC >= a.tempC && tempC <= b.tempC) {
      const t = (tempC - a.tempC) / (b.tempC - a.tempC);
      return [
        Math.round(a.r + (b.r - a.r) * t),
        Math.round(a.g + (b.g - a.g) * t),
        Math.round(a.b + (b.b - a.b) * t),
      ];
    }
  }
  return [last.r, last.g, last.b];
}

/** Convert temperature in °C to a FLIR Ironbow CSS/Three.js `#rrggbb` hex color */
export function flirIronbowHex(tempC: number): string {
  const [r, g, b] = flirIronbowRGB(tempC);
  const toHex = (n: number) => n.toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}
