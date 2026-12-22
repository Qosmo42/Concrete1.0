export interface SimParams {
  N: number;
  E0: number;
  I0: number;
  beta: number;
  incubation: number; // days (1 / sigma)
  infectious: number; // days (1 / gamma)
  hospPct: number;    // % of progressions needing a bed (4.0 = 4%)
  los: number;        // mean length of stay in days
  beds: number;       // total available bed limit
  leadTime: number;   // surge build lead time in days
  intDay: number;     // intervention start day (0 = off if intEff = 0)
  intEff: number;     // % cut in beta (0..70)
}

export interface ZoneConfig {
  id: string;
  name: string;
  shortName: string;
  share: number;  // fraction summing to 1.0
  weight: number; // priority weight
  note: string;
}

export interface SimResult {
  t: number[];
  S: number[];
  E: number[];
  I: number[];
  R: number[];
  H: number[];
  peakI: number;
  peakIDay: number;
  peakH: number;
  peakHDay: number;
  sEnd: number;
  attackRate: number;
  r0: number;
  maxDrift: number;
  overStart: number | null;
  overEnd: number | null;
  daysOver: number;
  shortfall: number;
  buildByDay: number | null;
}

export interface AllocationResult {
  demands: number[];
  weights: number[];
  greedy: number[];
  equal: number[];
  proportional: number[];
  wsGreedy: number;
  wsEqual: number;
  wsProportional: number;
  pctLowerVsEqual: number;
  unmetGreedy: number[];
}

export const DEFAULT_PARAMS: SimParams = {
  N: 100000,
  E0: 20,
  I0: 10,
  beta: 0.3,
  incubation: 5.2,
  infectious: 7.0,
  hospPct: 4.0,
  los: 8,
  beds: 328,
  leadTime: 10,
  intDay: 0,
  intEff: 0,
};

export const DEFAULT_ZONES: ZoneConfig[] = [
  {
    id: "icu",
    name: "ICU",
    shortName: "ICU",
    share: 0.22,
    weight: 4,
    note: "Critical ventilator & continuous monitoring beds",
  },
  {
    id: "hdu",
    name: "High-dependency",
    shortName: "HDU",
    share: 0.22,
    weight: 3,
    note: "High-flow oxygen & step-down acute beds",
  },
  {
    id: "isolation",
    name: "Isolation",
    shortName: "ISO",
    share: 0.18,
    weight: 2,
    note: "Negative-pressure & infectious containment beds",
  },
  {
    id: "general",
    name: "General",
    shortName: "GEN",
    share: 0.38,
    weight: 1,
    note: "Standard inpatient observation & ward beds",
  },
];

export const SCENARIO_PRESETS: Array<{
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  patch: Partial<SimParams>;
}> = [
  {
    id: "baseline",
    label: "No action",
    shortLabel: "No action",
    description: "Unchecked spread, R0 = 2.1",
    patch: { intDay: 0, intEff: 0, hospPct: 4.0 },
  },
  {
    id: "day40",
    label: "Act day 40",
    shortLabel: "Day 40",
    description: "33% cut in transmission from day 40",
    patch: { intDay: 40, intEff: 33, hospPct: 4.0 },
  },
  {
    id: "day80",
    label: "Act day 80",
    shortLabel: "Day 80",
    description: "33% cut in transmission from day 80",
    patch: { intDay: 80, intEff: 33, hospPct: 4.0 },
  },
  {
    id: "day100",
    label: "Act day 100",
    shortLabel: "Day 100",
    description: "33% cut in transmission from day 100",
    patch: { intDay: 100, intEff: 33, hospPct: 4.0 },
  },
];

/**
 * Exact SEIR + hospital compartment simulation.
 * Fixed Forward Euler, dt = 0.1 day, 300 days (3,000 steps).
 */
export function simulateEuler(params: SimParams, useIntervention = true): SimResult {
  const dt = 0.1;
  const days = 300;
  const steps = Math.round(days / dt);

  const N = Math.max(1000, params.N);
  const sigma = 1.0 / Math.max(0.5, params.incubation);
  const gamma = 1.0 / Math.max(0.5, params.infectious);
  const pHosp = params.hospPct / 100.0;
  const los = Math.max(1, params.los);
  const intDay = useIntervention && params.intEff > 0 ? params.intDay : null;
  const intEff = useIntervention ? params.intEff / 100.0 : 0.0;

  let S = N - params.E0 - params.I0;
  let E = params.E0;
  let I = params.I0;
  let R = 0.0;
  let H = 0.0;

  const tDaily: number[] = [];
  const sDaily: number[] = [];
  const eDaily: number[] = [];
  const iDaily: number[] = [];
  const rDaily: number[] = [];
  const hDaily: number[] = [];

  let peakI = I;
  let peakIDay = 0;
  let peakH = H;
  let peakHDay = 0;
  let maxDrift = 0;
  let overStart: number | null = null;
  let overEnd: number | null = null;
  let overCount = 0;

  for (let k = 0; k <= steps; k++) {
    const t = k * dt;
    if (k % 10 === 0) {
      tDaily.push(Math.round(t));
      sDaily.push(S);
      eDaily.push(E);
      iDaily.push(I);
      rDaily.push(R);
      hDaily.push(H);
    }

    if (I > peakI) {
      peakI = I;
      peakIDay = t;
    }
    if (H > peakH) {
      peakH = H;
      peakHDay = t;
    }
    if (H > params.beds) {
      if (overStart === null) overStart = t;
      overEnd = t;
      overCount += 1;
    }

    const drift = Math.abs(S + E + I + R - N);
    if (drift > maxDrift) maxDrift = drift;

    if (k === steps) break;

    const b = intDay !== null && t >= intDay ? params.beta * (1.0 - intEff) : params.beta;
    const infRate = (b * S * I) / N;
    const progRate = sigma * E;
    const recRate = gamma * I;
    const disRate = H / los;

    S += -infRate * dt;
    E += (infRate - progRate) * dt;
    I += (progRate - recRate) * dt;
    R += recRate * dt;
    H += (pHosp * progRate - disRate) * dt;
  }

  return {
    t: tDaily,
    S: sDaily,
    E: eDaily,
    I: iDaily,
    R: rDaily,
    H: hDaily,
    peakI,
    peakIDay,
    peakH,
    peakHDay,
    sEnd: S,
    attackRate: (N - S) / N,
    r0: params.beta / gamma,
    maxDrift,
    overStart,
    overEnd,
    daysOver: overCount * dt,
    shortfall: Math.max(0, peakH - params.beds),
    buildByDay: overStart !== null ? Math.max(0, overStart - params.leadTime) : null,
  };
}

/**
 * Optimal bed allocation (fractional knapsack):
 * minimise sum_r w_r * max(D_r - x_r, 0), s.t. sum x_r <= B, 0 <= x_r <= D_r.
 */
export function allocateBeds(
  totalBeds: number,
  peakDemand: number,
  zones: ZoneConfig[]
): AllocationResult {
  const n = zones.length;
  const demands = zones.map((z) => peakDemand * z.share);
  const weights = zones.map((z) => Math.max(0, z.weight));

  // Greedy by highest weight (provably optimal for fractional knapsack)
  const greedy = new Array<number>(n).fill(0);
  let remaining = Math.max(0, totalBeds);
  const order = Array.from({ length: n }, (_, i) => i).sort(
    (a, b) => weights[b] - weights[a] || a - b
  );
  for (const idx of order) {
    const give = Math.min(demands[idx], remaining);
    greedy[idx] = give;
    remaining -= give;
  }

  // Equal split (capped at zone demand)
  const equal = demands.map((d) => Math.min(d, totalBeds / n));

  // Proportional split
  const totalD = demands.reduce((a, b) => a + b, 0);
  const proportional = demands.map((d) =>
    totalD > 0 ? Math.min(d, totalBeds * (d / totalD)) : 0
  );

  const weightedShortfall = (alloc: number[]) =>
    demands.reduce((sum, d, i) => sum + weights[i] * Math.max(0, d - alloc[i]), 0);

  const wsGreedy = weightedShortfall(greedy);
  const wsEqual = weightedShortfall(equal);
  const wsProportional = weightedShortfall(proportional);
  const pctLowerVsEqual = wsEqual > 0.001 ? ((wsEqual - wsGreedy) / wsEqual) * 100 : 0;

  return {
    demands,
    weights,
    greedy,
    equal,
    proportional,
    wsGreedy,
    wsEqual,
    wsProportional,
    pctLowerVsEqual,
    unmetGreedy: demands.map((d, i) => Math.max(0, d - greedy[i])),
  };
}

export function finalSizeFromR0(r0: number): number {
  if (r0 <= 1) return 0;
  let z = 0.5;
  for (let i = 0; i < 200; i++) {
    const next = 1 - Math.exp(-r0 * z);
    if (Math.abs(next - z) < 1e-10) return next;
    z = next;
  }
  return z;
}

export function runToCsv(params: SimParams, sim: SimResult): string {
  const header = [
    "day",
    "susceptible",
    "exposed",
    "infectious",
    "recovered",
    "beds_needed",
    "bed_limit",
    "overload_beds",
  ].join(",");

  const rows = sim.t.map((day, idx) => {
    const h = sim.H[idx];
    const overload = Math.max(0, h - params.beds);
    return [
      day,
      sim.S[idx].toFixed(2),
      sim.E[idx].toFixed(2),
      sim.I[idx].toFixed(2),
      sim.R[idx].toFixed(2),
      h.toFixed(2),
      params.beds,
      overload.toFixed(2),
    ].join(",");
  });

  return [header, ...rows].join("\n");
}
