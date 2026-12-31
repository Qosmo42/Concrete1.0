/**
 * CircuitLoft — Phase 53 & Phase 54 Dedicated Physics Models
 *
 * Pure, deterministic, unit-testable physics helpers for:
 *  - Photovoltaic Solar Cell I-V curve (live 3D optical lux coupling)
 *  - TEC1-12706 Peltier Thermoelectric cold/hot plate temperature & polarity reversal
 *  - EC11 2-bit Gray-code quadrature encoder phase states
 *  - RF Antenna series-RLC resonant radiation impedance, VSWR, S11 Return Loss,
 *    telescopic whip length tuning, hinged polarization angle, and live Friis
 *    over-the-air TX -> RX coupling telemetry across breadboard antennas!
 */

import type { AntennaRfTelemetry, ComponentParameters15, PeltierVisualState } from '../contracts';
import { ANTENNA_RF_SPECS, isAntennaCatalogId } from '../phase53Catalog';
import { getHoleWorldPosition } from '../breadboardGeometry';
import type { BenchModule, PlacedComponent } from '../types';

export interface SolarCellOperatingPoint {
  vocV: number;
  iscA: number;
  seriesR: number;
  lux: number;
}

/** Real logarithmic V_oc + linear I_sc photovoltaic model driven by live 3D optical illuminance */
export function computeSolarCellOutput(
  p15: ComponentParameters15,
  effectiveLux?: number
): SolarCellOperatingPoint {
  const lux = Math.max(0, effectiveLux ?? p15.lightLux ?? 600);
  const vNom = Math.max(0.5, p15.nominalValue || 5.5);
  const iMax = Math.max(0.005, p15.maxCurrentA || 0.06);
  const rs = Math.max(2, p15.seriesResistanceRs || 12);

  if (lux < 1) {
    return { vocV: 0, iscA: 0, seriesR: 1e5, lux };
  }
  // Open-circuit voltage rises logarithmically with irradiance, saturating near vNom at 1000 lux
  const vocV = Math.min(vNom * 1.12, vNom * (Math.log1p(lux / 10) / Math.log1p(100)));
  // Short-circuit current scales linearly with illuminance
  const iscA = Math.min(iMax * 1.8, iMax * (lux / 1000));
  return {
    vocV: Number(vocV.toFixed(4)),
    iscA: Number(iscA.toFixed(5)),
    seriesR: rs,
    lux,
  };
}

/** EC11 Quadrature 2-bit Gray code phase table (detent 0..23 -> A, B closed to Common C) */
const GRAY_STATES: ReadonlyArray<readonly [boolean, boolean]> = [
  [false, false], // 00
  [true, false],  // 10
  [true, true],   // 11
  [false, true],  // 01
];

export function computeEncoderGrayBits(wiperPosition: number | undefined): {
  detent: number;
  phaseAClosed: boolean;
  phaseBClosed: boolean;
  shaftAngleRad: number;
} {
  const raw = Number.isFinite(wiperPosition) ? (wiperPosition as number) : 0;
  // Store detent index as wiperPosition * 24 (0..23) cleanly compatible with 0..1 normalized wiper
  const detent = ((Math.round(raw * 24) % 24) + 24) % 24;
  const [phaseAClosed, phaseBClosed] = GRAY_STATES[detent % 4];
  return {
    detent,
    phaseAClosed,
    phaseBClosed,
    shaftAngleRad: (detent / 24) * Math.PI * 2,
  };
}

/** TEC1-12706 Thermoelectric Peltier Heat Pump Model (Cold & Hot plate temperatures, polarity reversible) */
export function computePeltierThermalState(
  voltageV: number,
  currentA: number,
  ambientTempC = 25
): PeltierVisualState {
  const absI = Math.abs(currentA);
  const reversed = currentA < -0.02 || (Math.abs(currentA) < 1e-4 && voltageV < -0.1);
  if (absI < 0.02) {
    return {
      coldTempC: ambientTempC,
      hotTempC: ambientTempC,
      deltaC: 0,
      currentA: Number(currentA.toFixed(4)),
      reversed: false,
    };
  }
  // Peltier pumping Qc = alpha*T*I - 0.5*I^2*R (peaking around 3.5-5A), Joule heat dumps on hot plate
  const alphaT = 14.5; // effective cooling K per A before Joule roll-off
  const jouleSelfHeat = 1.45 * absI * absI;
  const netColdDrop = Math.max(-18, Math.min(34, alphaT * Math.min(absI, 5.5) * 0.85 - jouleSelfHeat * 0.42));
  const hotRise = Math.min(72, absI * 6.5 + jouleSelfHeat * 1.15);

  const coldPlateC = Number(Math.max(-10, ambientTempC - netColdDrop).toFixed(1));
  const hotPlateC = Number(Math.min(130, ambientTempC + hotRise).toFixed(1));

  // If polarity is reversed, physical top "ColdPlate" heats up and bottom "HotPlate" cools!
  return reversed
    ? {
        coldTempC: hotPlateC,
        hotTempC: coldPlateC,
        deltaC: Number((hotPlateC - coldPlateC).toFixed(1)),
        currentA: Number(currentA.toFixed(4)),
        reversed: true,
      }
    : {
        coldTempC: coldPlateC,
        hotTempC: hotPlateC,
        deltaC: Number((hotPlateC - coldPlateC).toFixed(1)),
        currentA: Number(currentA.toFixed(4)),
        reversed: false,
      };
}

/** Resolve live resonant frequency of an antenna (telescopic whip tunes dynamically with extension 0..1!) */
export function computeEffectiveAntennaResonantHz(
  catalogId: string,
  p15: ComponentParameters15
): number {
  const spec = ANTENNA_RF_SPECS[catalogId];
  if (!spec) return Math.max(1e5, p15.resonantFreqHz ?? 433.92e6);
  if (catalogId === 'ant-whip-telescopic' && spec.minTuneFreqHz && spec.maxTuneFreqHz) {
    // wiperPosition = 1.0 -> fully extended -> lowest f_0 (98 MHz FM); wiperPosition = 0.0 -> retracted -> highest f_0 (450 MHz)
    const ext = Math.max(0, Math.min(1, p15.wiperPosition ?? 0.75));
    const invF =
      (1 / spec.maxTuneFreqHz) + ext * (1 / spec.minTuneFreqHz - 1 / spec.maxTuneFreqHz);
    return 1 / invF;
  }
  return Math.max(1e5, p15.resonantFreqHz ?? spec.resonantFreqHz);
}

/** Resolve hinged rubber duck polarization tilt angle in radians (0°, 45°, or 90°) */
export function computeRubberDuckHingeRad(p15: ComponentParameters15): number {
  const pos = Math.max(0, Math.min(1, p15.wiperPosition ?? 0));
  if (pos >= 0.75) return Math.PI / 2;
  if (pos >= 0.25) return Math.PI / 4;
  return 0;
}

export interface AntennaImpedanceResult {
  rOhms: number;
  xOhms: number;
  zMagOhms: number;
  gammaMag: number;
  vswr: number;
  returnLossDb: number;
  matchEfficiency: number;
  resonantFreqHz: number;
}

/** Compute series-RLC antenna radiation impedance, VSWR & Return Loss S11 at any frequency */
export function computeAntennaComplexImpedance(
  catalogId: string,
  freqHz: number,
  p15: ComponentParameters15
): AntennaImpedanceResult {
  const spec = ANTENNA_RF_SPECS[catalogId];
  const f0 = computeEffectiveAntennaResonantHz(catalogId, p15);
  const rRad = Math.max(5, p15.radiationResistanceOhm ?? spec?.radiationResistanceOhm ?? 50);
  const q = Math.max(2, p15.antennaQ ?? spec?.qualityFactorQ ?? 15);
  const z0Ref = spec?.balanced ? 73 : 50;

  if (freqHz <= 1) {
    // DC / sub-Hz: monopole/patch/dipole are open-circuit capacitive; ferrite loopstick is a DC copper coil!
    if (catalogId === 'ant-ferrite-loopstick') {
      const rDc = Math.max(0.5, p15.seriesResistanceRs || 3.5);
      return {
        rOhms: rDc,
        xOhms: 0,
        zMagOhms: rDc,
        gammaMag: Math.abs((rDc - z0Ref) / (rDc + z0Ref)),
        vswr: Math.max(1, z0Ref / rDc),
        returnLossDb: 0.5,
        matchEfficiency: 0.05,
        resonantFreqHz: f0,
      };
    }
    return {
      rOhms: rRad,
      xOhms: -1e7,
      zMagOhms: 1e7,
      gammaMag: 0.9999,
      vswr: 99.9,
      returnLossDb: 0.01,
      matchEfficiency: 0.0001,
      resonantFreqHz: f0,
    };
  }

  // Series RLC equivalent around resonant frequency f0: X(f) = R_rad * Q * (f/f0 - f0/f)
  const ratio = freqHz / f0;
  const xOhms = rRad * q * (ratio - 1 / ratio);
  const zMagOhms = Math.hypot(rRad, xOhms);

  // Reflection coefficient Gamma = (Z - Z0) / (Z + Z0)
  const numRe = rRad - z0Ref;
  const denRe = rRad + z0Ref;
  const gammaMag = Math.min(
    0.9995,
    Math.hypot(numRe, xOhms) / Math.max(1e-9, Math.hypot(denRe, xOhms))
  );
  const vswr = Math.min(99.9, (1 + gammaMag) / Math.max(0.0005, 1 - gammaMag));
  const returnLossDb = Math.max(0, Math.min(45, -20 * Math.log10(Math.max(1e-4, gammaMag))));
  const matchEfficiency = Math.max(0.0005, 1 - gammaMag * gammaMag);

  return {
    rOhms: rRad,
    xOhms,
    zMagOhms,
    gammaMag,
    vswr: Number(vswr.toFixed(2)),
    returnLossDb: Number(returnLossDb.toFixed(1)),
    matchEfficiency,
    resonantFreqHz: f0,
  };
}

/**
 * Compute live RF Antenna Telemetry & Friis Over-the-Air TX -> RX coupling across all placed antennas!
 * Uses real 3D Euclidean distances between antennas on the breadboard(s), gain (dBi),
 * frequency resonance match, and polarization tilt alignment.
 */
export function computeWorkbenchRfAntennas(args: {
  components: PlacedComponent[];
  modules: BenchModule[];
  compVoltagesV: Record<string, { vPeak: number; vRms: number; freqHz: number }>;
  paramsById: Record<string, ComponentParameters15>;
}): {
  telemetry: Record<string, AntennaRfTelemetry>;
  rxInducedVoltages: Record<string, { vPeak: number; freqHz: number; fromId: string }>;
} {
  const telemetry: Record<string, AntennaRfTelemetry> = {};
  const rxInducedVoltages: Record<string, { vPeak: number; freqHz: number; fromId: string }> = {};

  const antennas = args.components.filter((c) => !c.burnedOut && isAntennaCatalogId(c.catalogId));
  if (antennas.length === 0) return { telemetry, rxInducedVoltages };

  const modById = new Map(args.modules.map((m) => [m.id, m]));
  const getWorldPos = (comp: PlacedComponent): [number, number, number] => {
    const p0 = comp.pins[0];
    if (p0) {
      const m = modById.get(p0.boardId);
      if (m) {
        const w = getHoleWorldPosition(m, p0.holeId);
        if (w) return w;
      }
    }
    return [0, 0.01, 0];
  };

  interface AntNode {
    comp: PlacedComponent;
    p15: ComponentParameters15;
    pos: [number, number, number];
    f0: number;
    gainLin: number;
    polAngleRad: number;
    vRms: number;
    vPeak: number;
    driveFreqHz: number;
    imp: AntennaImpedanceResult;
    pRadW: number;
  }

  const nodes: AntNode[] = antennas.map((comp) => {
    const p15 = args.paramsById[comp.id] ?? {};
    const spec = ANTENNA_RF_SPECS[comp.catalogId];
    const drive = args.compVoltagesV[comp.id] ?? { vPeak: 0, vRms: 0, freqHz: 0 };
    const f0 = computeEffectiveAntennaResonantHz(comp.catalogId, p15 as ComponentParameters15);
    const activeFreq = drive.freqHz > 1 ? drive.freqHz : f0;
    const imp = computeAntennaComplexImpedance(
      comp.catalogId,
      activeFreq,
      p15 as ComponentParameters15
    );
    const gainDbi = p15.antennaGainDbi ?? spec?.gainDbi ?? 2.0;
    const gainLin = Math.pow(10, gainDbi / 10);

    // Polarization angle: vertical=0 rad; hinged rubber duck tilts by 0/45/90 deg; dipole lies horizontal
    let polAngleRad = 0;
    if (comp.catalogId === 'ant-rubber-duck-sma') {
      polAngleRad = computeRubberDuckHingeRad(p15 as ComponentParameters15);
    } else if (comp.catalogId === 'ant-dipole-mini') {
      polAngleRad = Math.PI / 2;
    }

    // Radiated power: P_rad = (V_rms^2 / R_rad) * matchEfficiency (for AC/RF driven antenna)
    const pAvailW =
      drive.freqHz > 1 && drive.vRms > 0.005
        ? (drive.vRms * drive.vRms) / Math.max(10, imp.rOhms)
        : 0;
    const pRadW = pAvailW * imp.matchEfficiency;

    return {
      comp,
      p15: p15 as ComponentParameters15,
      pos: getWorldPos(comp),
      f0,
      gainLin,
      polAngleRad,
      vRms: drive.vRms,
      vPeak: drive.vPeak,
      driveFreqHz: drive.freqHz,
      imp,
      pRadW,
    };
  });

  // 1. Identify active transmitters and compute Friis coupling onto every other antenna
  for (const rx of nodes) {
    let bestRxV = 0;
    let bestFreq = 0;
    let bestFromId: string | undefined;
    let totalEFieldVPerM = 0;

    for (const tx of nodes) {
      if (tx.comp.id === rx.comp.id || tx.pRadW <= 1e-10) continue;
      const distM = Math.max(
        0.025,
        Math.hypot(
          tx.pos[0] - rx.pos[0],
          tx.pos[1] - rx.pos[1],
          tx.pos[2] - rx.pos[2]
        )
      );
      // Far/near-field blended electric field E = sqrt(30 * P_tx * G_tx) / d
      const eField = Math.sqrt(30 * tx.pRadW * tx.gainLin) / distM;
      totalEFieldVPerM += eField;

      // Polarization alignment factor |cos(Delta theta)| (minimum 0.08 cross-pol leakage)
      const polFactor = Math.max(0.08, Math.abs(Math.cos(tx.polAngleRad - rx.polAngleRad)));
      // Receiver resonance match at TX frequency
      const rxImpAtTx = computeAntennaComplexImpedance(rx.comp.catalogId, tx.driveFreqHz, rx.p15);
      // Compact bench Friis-scaled transfer (scaled for 3-25cm breadboard demonstration clarity)
      const pathFactor = Math.min(0.65, (0.045 / distM) * Math.sqrt(tx.gainLin * rx.gainLin));
      const vRxPeak =
        tx.vPeak *
        Math.sqrt(tx.imp.matchEfficiency * rxImpAtTx.matchEfficiency) *
        pathFactor *
        polFactor;

      if (vRxPeak > bestRxV) {
        bestRxV = vRxPeak;
        bestFreq = tx.driveFreqHz;
        bestFromId = tx.comp.id;
      }
    }

    const isTx = rx.pRadW > 1e-7;
    const radPowerDbm = isTx
      ? Number((10 * Math.log10(Math.max(1e-12, rx.pRadW * 1000))).toFixed(1))
      : -120;
    if (isTx) {
      // Self field at 10 cm reference
      totalEFieldVPerM = Math.max(
        totalEFieldVPerM,
        Math.sqrt(30 * rx.pRadW * rx.gainLin) / 0.1
      );
    }

    if (bestRxV > 1e-4 && bestFromId) {
      rxInducedVoltages[rx.comp.id] = {
        vPeak: bestRxV,
        freqHz: bestFreq,
        fromId: bestFromId,
      };
    }

    telemetry[rx.comp.id] = {
      freqHz: isTx ? rx.driveFreqHz : bestFreq || rx.f0,
      resonantFreqHz: Math.round(rx.f0),
      vswr: rx.imp.vswr,
      returnLossDb: rx.imp.returnLossDb,
      radiatedPowerDbm: radPowerDbm,
      eFieldVPerM: Number(totalEFieldVPerM.toFixed(3)),
      receivedVoltageV: Number(bestRxV.toFixed(4)),
      isTransmitting: isTx,
      coupledFromId: bestFromId,
    };
  }

  return { telemetry, rxInducedVoltages };
}
