import {
  allocateBeds,
  type SimParams,
  type SimResult,
  type ZoneConfig,
} from "./seir.ts";

/* ============================================================================
 * PHASE 1: Allocation over time (static peak split vs dynamic daily split)
 * ============================================================================ */

export interface DailyAllocPoint {
  day: number;
  demandTotal: number;
  demands: number[];
  givenDynamic: number[];
  unmetDynamic: number[];
  wsDynamic: number;
  givenStatic: number[];
  unmetStatic: number[];
  wsStatic: number;
  wsEqual: number;
}

export interface AllocOverTimeResult {
  points: DailyAllocPoint[];
  totalWsPriorityDynamic: number;
  totalWsPriorityStatic: number;
  totalWsEqual: number;
  staticCaps: number[];
  day111: DailyAllocPoint;
  priorityNeverWorseThanEqual: boolean;
}

export function computeAllocationOverTime(
  sim: SimResult,
  bedLimit: number,
  zones: ZoneConfig[]
): AllocOverTimeResult {
  const peakAlloc = allocateBeds(bedLimit, sim.peakH, zones);
  const staticCaps = peakAlloc.greedy;

  let totalWsPriorityDynamic = 0;
  let totalWsPriorityStatic = 0;
  let totalWsEqual = 0;
  let priorityNeverWorseThanEqual = true;

  const points: DailyAllocPoint[] = sim.t.map((day, idx) => {
    const H = sim.H[idx];
    const dyn = allocateBeds(bedLimit, H, zones);

    // Static split: zone r always capped at its peak-day greedy allocation
    const givenStatic = dyn.demands.map((d, r) => Math.min(d, staticCaps[r]));
    const unmetStatic = dyn.demands.map((d, r) => Math.max(0, d - givenStatic[r]));
    const wsStatic = unmetStatic.reduce((s, u, r) => s + dyn.weights[r] * u, 0);

    totalWsPriorityDynamic += dyn.wsGreedy;
    totalWsPriorityStatic += wsStatic;
    totalWsEqual += dyn.wsEqual;

    if (dyn.wsGreedy > dyn.wsEqual + 1e-6) {
      priorityNeverWorseThanEqual = false;
    }

    return {
      day,
      demandTotal: H,
      demands: dyn.demands,
      givenDynamic: dyn.greedy,
      unmetDynamic: dyn.unmetGreedy,
      wsDynamic: dyn.wsGreedy,
      givenStatic,
      unmetStatic,
      wsStatic,
      wsEqual: dyn.wsEqual,
    };
  });

  const day111 = points[Math.min(111, points.length - 1)];

  return {
    points,
    totalWsPriorityDynamic,
    totalWsPriorityStatic,
    totalWsEqual,
    staticCaps,
    day111,
    priorityNeverWorseThanEqual,
  };
}

/* ============================================================================
 * PHASE 2: Validation helpers (bisection final size, RK4, step-size study)
 * ============================================================================ */

export function solveFinalSizeBisection(r0: number): number {
  if (r0 <= 1) return 0;
  let lo = 1e-9;
  let hi = 1.0 - 1e-12;
  for (let i = 0; i < 120; i++) {
    const mid = 0.5 * (lo + hi);
    const f = mid - (1 - Math.exp(-r0 * mid));
    if (f < 0) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

export function simulateRK4(
  params: SimParams,
  dt = 0.05
): { peakI: number; peakIDay: number; peakH: number; attackRate: number } {
  const days = 300;
  const steps = Math.round(days / dt);
  const N = params.N;
  const beta = params.beta;
  const sigma = 1.0 / params.incubation;
  const gamma = 1.0 / params.infectious;
  const pHosp = params.hospPct / 100.0;
  const los = params.los;

  const rhs = (y: [number, number, number, number, number]): [number, number, number, number, number] => {
    const [S, E, I, , H] = y;
    const inf = (beta * S * I) / N;
    const prog = sigma * E;
    const rec = gamma * I;
    const dis = H / los;
    return [-inf, inf - prog, prog - rec, rec, pHosp * prog - dis];
  };

  let y: [number, number, number, number, number] = [N - params.E0 - params.I0, params.E0, params.I0, 0, 0];
  let peakI = y[2];
  let peakIDay = 0;
  let peakH = y[4];

  for (let k = 0; k < steps; k++) {
    const k1 = rhs(y);
    const y2: [number, number, number, number, number] = [
      y[0] + 0.5 * dt * k1[0],
      y[1] + 0.5 * dt * k1[1],
      y[2] + 0.5 * dt * k1[2],
      y[3] + 0.5 * dt * k1[3],
      y[4] + 0.5 * dt * k1[4],
    ];
    const k2 = rhs(y2);
    const y3: [number, number, number, number, number] = [
      y[0] + 0.5 * dt * k2[0],
      y[1] + 0.5 * dt * k2[1],
      y[2] + 0.5 * dt * k2[2],
      y[3] + 0.5 * dt * k2[3],
      y[4] + 0.5 * dt * k2[4],
    ];
    const k3 = rhs(y3);
    const y4: [number, number, number, number, number] = [
      y[0] + dt * k3[0],
      y[1] + dt * k3[1],
      y[2] + dt * k3[2],
      y[3] + dt * k3[3],
      y[4] + dt * k3[4],
    ];
    const k4 = rhs(y4);

    y = [
      y[0] + (dt / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]),
      y[1] + (dt / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]),
      y[2] + (dt / 6) * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2]),
      y[3] + (dt / 6) * (k1[3] + 2 * k2[3] + 2 * k3[3] + k4[3]),
      y[4] + (dt / 6) * (k1[4] + 2 * k2[4] + 2 * k3[4] + k4[4]),
    ];

    const t = (k + 1) * dt;
    if (y[2] > peakI) {
      peakI = y[2];
      peakIDay = t;
    }
    if (y[4] > peakH) peakH = y[4];
  }

  return { peakI, peakIDay, peakH, attackRate: (N - y[0]) / N };
}

export function simulateEulerCustomDt(
  params: SimParams,
  dt: number
): { dt: number; peakI: number; peakIDay: number; peakH: number; maxDrift: number } {
  const days = 300;
  const steps = Math.round(days / dt);
  const N = params.N;
  const beta = params.beta;
  const sigma = 1.0 / params.incubation;
  const gamma = 1.0 / params.infectious;
  const pHosp = params.hospPct / 100.0;
  const los = params.los;

  let S = N - params.E0 - params.I0;
  let E = params.E0;
  let I = params.I0;
  let R = 0;
  let H = 0;
  let peakI = I;
  let peakIDay = 0;
  let peakH = H;
  let maxDrift = 0;

  for (let k = 0; k < steps; k++) {
    const inf = (beta * S * I) / N;
    const prog = sigma * E;
    const rec = gamma * I;
    const dis = H / los;
    S += -inf * dt;
    E += (inf - prog) * dt;
    I += (prog - rec) * dt;
    R += rec * dt;
    H += (pHosp * prog - dis) * dt;

    const drift = Math.abs(S + E + I + R - N);
    if (drift > maxDrift) maxDrift = drift;
    const t = (k + 1) * dt;
    if (I > peakI) {
      peakI = I;
      peakIDay = t;
    }
    if (H > peakH) peakH = H;
  }

  return { dt, peakI, peakIDay, peakH, maxDrift };
}

/* ============================================================================
 * PHASE 3: Seeded Monte Carlo uncertainty band (Mulberry32 PRNG)
 * ============================================================================ */

export interface MCRanges {
  betaMin: number;
  betaMax: number;
  incMin: number;
  incMax: number;
  infMin: number;
  infMax: number;
  hospMin: number;
  hospMax: number;
  losMin: number;
  losMax: number;
}

export const DEFAULT_MC_RANGES: MCRanges = {
  betaMin: 0.25,
  betaMax: 0.35,
  incMin: 4.5,
  incMax: 6.0,
  infMin: 6.0,
  infMax: 8.0,
  hospMin: 3.0,
  hospMax: 6.0,
  losMin: 6.0,
  losMax: 10.0,
};

export interface MCResult {
  runs: number;
  seed: number;
  p10: number[];
  p50: number[];
  p90: number[];
  peaks: number[];
  peakP10: number;
  peakP50: number;
  peakP90: number;
  pctExceedLimit: number;
  bins: Array<{ lo: number; hi: number; count: number }>;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function runMonteCarlo(
  baseParams: SimParams,
  ranges: MCRanges,
  runs = 300,
  seed = 202604
): MCResult {
  const rng = mulberry32(seed);
  const dt = 0.2; // fast 1,500 steps per run for smooth 300-run Worker execution
  const steps = Math.round(300 / dt);
  const dailyEvery = Math.round(1 / dt);
  const numDays = 301;

  // Store daily values transposed: daySeries[day][runIdx]
  const daySeries: number[][] = Array.from({ length: numDays }, () => new Array(runs));
  const peaks: number[] = new Array(runs);
  let exceedCount = 0;

  for (let r = 0; r < runs; r++) {
    const beta = ranges.betaMin + rng() * (ranges.betaMax - ranges.betaMin);
    const inc = ranges.incMin + rng() * (ranges.incMax - ranges.incMin);
    const inf = ranges.infMin + rng() * (ranges.infMax - ranges.infMin);
    const hosp = (ranges.hospMin + rng() * (ranges.hospMax - ranges.hospMin)) / 100.0;
    const los = ranges.losMin + rng() * (ranges.losMax - ranges.losMin);

    const sigma = 1.0 / Math.max(0.5, inc);
    const gamma = 1.0 / Math.max(0.5, inf);
    const N = baseParams.N;
    const intDay = baseParams.intEff > 0 ? baseParams.intDay : null;
    const intEff = baseParams.intEff / 100.0;

    let S = N - baseParams.E0 - baseParams.I0;
    let E = baseParams.E0;
    let I = baseParams.I0;
    let H = 0;
    let peakH = 0;

    for (let k = 0; k <= steps; k++) {
      if (k % dailyEvery === 0) {
        const d = Math.floor(k / dailyEvery);
        if (d < numDays) daySeries[d][r] = H;
      }
      if (H > peakH) peakH = H;
      if (k === steps) break;

      const t = k * dt;
      const b = intDay !== null && t >= intDay ? beta * (1 - intEff) : beta;
      const infRate = (b * S * I) / N;
      const progRate = sigma * E;
      const recRate = gamma * I;
      const disRate = H / los;

      S += -infRate * dt;
      E += (infRate - progRate) * dt;
      I += (progRate - recRate) * dt;
      H += (hosp * progRate - disRate) * dt;
    }

    peaks[r] = peakH;
    if (peakH > baseParams.beds) exceedCount += 1;
  }

  const p10 = new Array<number>(numDays);
  const p50 = new Array<number>(numDays);
  const p90 = new Array<number>(numDays);

  for (let d = 0; d < numDays; d++) {
    const col = daySeries[d].slice().sort((a, b) => a - b);
    p10[d] = quantile(col, 0.1);
    p50[d] = quantile(col, 0.5);
    p90[d] = quantile(col, 0.9);
  }

  const sortedPeaks = peaks.slice().sort((a, b) => a - b);
  const minP = sortedPeaks[0];
  const maxP = sortedPeaks[sortedPeaks.length - 1];
  const binCount = 16;
  const span = Math.max(10, maxP - minP);
  const step = span / binCount;
  const bins = Array.from({ length: binCount }, (_, i) => ({
    lo: minP + i * step,
    hi: minP + (i + 1) * step,
    count: 0,
  }));
  for (const p of peaks) {
    const idx = Math.min(binCount - 1, Math.max(0, Math.floor((p - minP) / step)));
    bins[idx].count += 1;
  }

  return {
    runs,
    seed,
    p10,
    p50,
    p90,
    peaks,
    peakP10: quantile(sortedPeaks, 0.1),
    peakP50: quantile(sortedPeaks, 0.5),
    peakP90: quantile(sortedPeaks, 0.9),
    pctExceedLimit: (exceedCount / runs) * 100,
    bins,
  };
}

/* ============================================================================
 * PHASE 4: Best intervention finder (day 0..150 x cut 0..60% heatmap)
 * ============================================================================ */

export interface InterventionGridResult {
  days: number[];
  cuts: number[];
  peakGrid: number[][]; // peakGrid[cutIdx][dayIdx]
  bestSmallestCut: { day: number; cut: number; peak: number } | null;
  bestLatestDay: { day: number; cut: number; peak: number } | null;
}

export function searchInterventions(baseParams: SimParams): InterventionGridResult {
  const days: number[] = [];
  for (let d = 0; d <= 150; d += 10) days.push(d); // 16 points
  const cuts: number[] = [];
  for (let c = 0; c <= 60; c += 5) cuts.push(c); // 13 points

  const dt = 0.25;
  const steps = Math.round(300 / dt);
  const N = baseParams.N;
  const sigma = 1.0 / baseParams.incubation;
  const gamma = 1.0 / baseParams.infectious;
  const pHosp = baseParams.hospPct / 100.0;
  const los = baseParams.los;

  const peakGrid: number[][] = cuts.map(() => new Array<number>(days.length).fill(0));
  let bestSmallestCut: { day: number; cut: number; peak: number } | null = null;
  let bestLatestDay: { day: number; cut: number; peak: number } | null = null;

  for (let ci = 0; ci < cuts.length; ci++) {
    const cut = cuts[ci];
    const eff = cut / 100.0;
    for (let di = 0; di < days.length; di++) {
      const startDay = days[di];
      let S = N - baseParams.E0 - baseParams.I0;
      let E = baseParams.E0;
      let I = baseParams.I0;
      let H = 0;
      let peakH = 0;

      for (let k = 0; k < steps; k++) {
        const t = k * dt;
        const b = eff > 0 && t >= startDay ? baseParams.beta * (1 - eff) : baseParams.beta;
        const infRate = (b * S * I) / N;
        const progRate = sigma * E;
        const recRate = gamma * I;
        const disRate = H / los;
        S += -infRate * dt;
        E += (infRate - progRate) * dt;
        I += (progRate - recRate) * dt;
        H += (pHosp * progRate - disRate) * dt;
        if (H > peakH) peakH = H;
      }

      peakGrid[ci][di] = peakH;
      if (peakH <= baseParams.beds) {
        if (
          bestSmallestCut === null ||
          cut < bestSmallestCut.cut ||
          (cut === bestSmallestCut.cut && startDay > bestSmallestCut.day)
        ) {
          bestSmallestCut = { day: startDay, cut, peak: peakH };
        }
        if (
          bestLatestDay === null ||
          startDay > bestLatestDay.day ||
          (startDay === bestLatestDay.day && cut < bestLatestDay.cut)
        ) {
          bestLatestDay = { day: startDay, cut, peak: peakH };
        }
      }
    }
  }

  return { days, cuts, peakGrid, bestSmallestCut, bestLatestDay };
}

/* ============================================================================
 * PHASE 6: Fit beta to early case data (day,new_cases) via golden-section search
 * ============================================================================ */

export interface CasePoint {
  day: number;
  newCases: number;
}

export interface FitResult {
  fittedBeta: number;
  impliedR0: number;
  rmse: number;
  predicted: Array<{ day: number; newCases: number }>;
}

export function parseCaseCsv(raw: string): CasePoint[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.toLowerCase().startsWith("day"));
  const pts: CasePoint[] = [];
  for (const line of lines) {
    const [dStr, cStr] = line.split(/[,\s;]+/);
    const day = Number(dStr);
    const newCases = Number(cStr);
    if (Number.isFinite(day) && Number.isFinite(newCases) && day >= 0 && newCases >= 0) {
      pts.push({ day, newCases });
    }
  }
  return pts.sort((a, b) => a.day - b.day);
}

export function simulateDailyNewCases(
  baseParams: SimParams,
  beta: number,
  maxDay: number,
  reportingFraction = 1.0
): number[] {
  const dt = 0.1;
  const steps = Math.round(maxDay / dt);
  const N = baseParams.N;
  const sigma = 1.0 / baseParams.incubation;
  const gamma = 1.0 / baseParams.infectious;

  let S = N - baseParams.E0 - baseParams.I0;
  let E = baseParams.E0;
  let I = baseParams.I0;

  const daily: number[] = new Array(maxDay + 1).fill(0);
  daily[0] = sigma * E * reportingFraction;

  for (let k = 0; k < steps; k++) {
    const inf = (beta * S * I) / N;
    const prog = sigma * E;
    const rec = gamma * I;
    S += -inf * dt;
    E += (inf - prog) * dt;
    I += (prog - rec) * dt;
    if ((k + 1) % 10 === 0) {
      const d = Math.round((k + 1) * dt);
      if (d <= maxDay) {
        daily[d] = sigma * E * reportingFraction;
      }
    }
  }
  return daily;
}

export function fitBetaGoldenSection(
  points: CasePoint[],
  baseParams: SimParams,
  reportingFraction = 1.0
): FitResult {
  const maxDay = Math.max(1, ...points.map((p) => Math.round(p.day)));
  const phi = (Math.sqrt(5) - 1) / 2;

  const sse = (beta: number): number => {
    const pred = simulateDailyNewCases(baseParams, beta, maxDay, reportingFraction);
    let err = 0;
    for (const pt of points) {
      const d = Math.min(maxDay, Math.max(0, Math.round(pt.day)));
      const diff = pred[d] - pt.newCases;
      err += diff * diff;
    }
    return err;
  };

  let a = 0.08;
  let b = 0.8;
  let c = b - phi * (b - a);
  let d = a + phi * (b - a);
  let fc = sse(c);
  let fd = sse(d);

  for (let iter = 0; iter < 42; iter++) {
    if (fc < fd) {
      b = d;
      d = c;
      fd = fc;
      c = b - phi * (b - a);
      fc = sse(c);
    } else {
      a = c;
      c = d;
      fc = fd;
      d = a + phi * (b - a);
      fd = sse(d);
    }
  }

  const fittedBeta = 0.5 * (a + b);
  const predDaily = simulateDailyNewCases(baseParams, fittedBeta, maxDay, reportingFraction);
  const rmse = Math.sqrt(sse(fittedBeta) / Math.max(1, points.length));
  const predicted = points.map((pt) => {
    const day = Math.min(maxDay, Math.max(0, Math.round(pt.day)));
    return { day, newCases: predDaily[day] };
  });

  return {
    fittedBeta,
    impliedR0: fittedBeta * baseParams.infectious,
    rmse,
    predicted,
  };
}

/* ============================================================================
 * PHASE 7: Bed types (ICU / Oxygen / Ordinary) & Surge cost planner
 * ============================================================================ */

export interface BedTypeConfig {
  id: string;
  name: string;
  share: number;     // fraction of admissions needing this bed type
  stayDays: number;  // mean length of stay for this type
  available: number; // available beds of this type
}

export const DEFAULT_BED_TYPES: BedTypeConfig[] = [
  { id: "icu", name: "ICU", share: 0.22, stayDays: 10, available: 72 },
  { id: "oxygen", name: "Oxygen", share: 0.40, stayDays: 8, available: 131 },
  { id: "ordinary", name: "Ordinary", share: 0.38, stayDays: 6, available: 125 },
];

export interface BedTypeSimResult {
  id: string;
  name: string;
  peakDemand: number;
  peakDay: number;
  available: number;
  shortfall: number;
  overStart: number | null;
  daysOver: number;
  series: number[];
}

export function simulateBedTypes(
  params: SimParams,
  bedTypes: BedTypeConfig[]
): BedTypeSimResult[] {
  const dt = 0.1;
  const steps = Math.round(300 / dt);
  const N = params.N;
  const sigma = 1.0 / params.incubation;
  const gamma = 1.0 / params.infectious;
  const pHosp = params.hospPct / 100.0;
  const intDay = params.intEff > 0 ? params.intDay : null;
  const intEff = params.intEff / 100.0;

  let S = N - params.E0 - params.I0;
  let E = params.E0;
  let I = params.I0;
  const H = bedTypes.map(() => 0);
  const series = bedTypes.map(() => new Array<number>());
  const peaks = bedTypes.map(() => 0);
  const peakDays = bedTypes.map(() => 0);
  const overStarts: Array<number | null> = bedTypes.map(() => null);
  const overCounts = bedTypes.map(() => 0);

  for (let k = 0; k <= steps; k++) {
    const t = k * dt;
    if (k % 10 === 0) {
      bedTypes.forEach((_, idx) => series[idx].push(H[idx]));
    }
    bedTypes.forEach((bt, idx) => {
      if (H[idx] > peaks[idx]) {
        peaks[idx] = H[idx];
        peakDays[idx] = t;
      }
      if (H[idx] > bt.available) {
        if (overStarts[idx] === null) overStarts[idx] = t;
        overCounts[idx] += 1;
      }
    });
    if (k === steps) break;

    const b = intDay !== null && t >= intDay ? params.beta * (1 - intEff) : params.beta;
    const inf = (b * S * I) / N;
    const prog = sigma * E;
    const rec = gamma * I;

    S += -inf * dt;
    E += (inf - prog) * dt;
    I += (prog - rec) * dt;
    for (let idx = 0; idx < bedTypes.length; idx++) {
      const bt = bedTypes[idx];
      const inflow = pHosp * bt.share * prog;
      const outflow = H[idx] / Math.max(1, bt.stayDays);
      H[idx] += (inflow - outflow) * dt;
    }
  }

  return bedTypes.map((bt, idx) => ({
    id: bt.id,
    name: bt.name,
    peakDemand: peaks[idx],
    peakDay: peakDays[idx],
    available: bt.available,
    shortfall: Math.max(0, peaks[idx] - bt.available),
    overStart: overStarts[idx],
    daysOver: overCounts[idx] * dt,
    series: series[idx],
  }));
}
