// Same math as src/vagaxcore/scoring/fit_engine.py: up to 45 points for requirements, with less
// certainty when the posting has few of them. A test compares both.
export const OTHER_POINTS = 20 + 20 + 15; // Area, location and level, all a match in the example.

export function requirementPoints(known, total) {
  const prior = (2 * Math.max(0, 6 - total)) / 6;
  const points = (45 * (known + prior / 2)) / (total + prior);
  const rounded = Math.round(points);
  return rounded - points === 0.5 && rounded % 2 ? rounded - 1 : rounded; // Python rounds halves to even.
}
