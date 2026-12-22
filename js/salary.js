// Salary-growth curve for a career, years 0–10.
// Two sourced anchor points per career (starting pay and pay after ~5 years) give a yearly growth rate
// for the low and high end of the range. Years 6–10 are a projection where growth slows to half that rate,
// which is the usual pattern as careers mature. It's a projection, not a promise, and the app labels it so.
export function salaryCurve(career, years = 10) {
  const rate = (a, b) => Math.pow(b / a, 1 / 5) - 1;
  const gLo = rate(career.start[0], career.five[0]);
  const gHi = rate(career.start[1], career.five[1]);
  const at = (s0, s5, g, t) => (t <= 5 ? s0 * Math.pow(1 + g, t) : s5 * Math.pow(1 + g / 2, t - 5));
  return Array.from({ length: years + 1 }, (_, t) => {
    const lo = at(career.start[0], career.five[0], gLo, t);
    const hi = at(career.start[1], career.five[1], gHi, t);
    return { year: t, lo, hi, mid: Math.sqrt(lo * hi), projected: t > 5 };
  });
}

// Years until total earnings (mid estimate) cover the course cost (mid estimate).
export function paybackYears(career, cost) {
  const total = (cost[0] + cost[1]) / 2;
  if (!total) return 0;
  const curve = salaryCurve(career, 30);
  let earned = 0;
  for (let t = 1; t < curve.length; t++) {
    earned += curve[t - 1].mid; // a year of work at that year's salary
    if (earned >= total) return t;
  }
  return null;
}
