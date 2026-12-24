export function roundAverageMinorUnits(totalMinor, count) {
  if (!Number.isSafeInteger(totalMinor) || totalMinor < 0 || !Number.isSafeInteger(count) || count < 0) {
    throw new RangeError("Daily sales totals and counts must be non-negative safe integers.");
  }
  if (count === 0) return 0;
  const whole = Math.floor(totalMinor / count);
  const remainder = totalMinor % count;
  return whole + (remainder >= Math.ceil(count / 2) ? 1 : 0);
}
