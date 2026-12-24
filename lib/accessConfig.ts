const OFF_VALUES = new Set([
  "0",
  "false",
  "off",
  "no",
  "disabled",
  "disable",
]);

/**
 * Saklar gerbang kode akses harian.
 * Default ON (aman). Nilai false/off/0/no/disabled mematikan gerbang.
 */
export function accessGateEnabled(): boolean {
  const raw = (process.env.ACCESS_GATE_ENABLED ?? "").trim().toLowerCase();
  if (!raw) return true;
  return !OFF_VALUES.has(raw);
}
