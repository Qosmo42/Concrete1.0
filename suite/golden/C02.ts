export function parseHex(s: string): [number, number, number] {
  if (typeof s !== "string") throw new TypeError("color must be a string");
  let m = /^#([0-9a-fA-F]{6})$/.exec(s);
  if (m) { const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  m = /^#([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])$/.exec(s);
  if (m) return [parseInt(m[1] + m[1], 16), parseInt(m[2] + m[2], 16), parseInt(m[3] + m[3], 16)];
  throw new TypeError(`bad color: ${s}`);
}
function unit(x: number, name: string) {
  if (typeof x !== "number" || !Number.isFinite(x) || x < 0 || x > 1) throw new RangeError(`${name} out of range`);
}
export function mixHex(a: string, b: string, t: number): string {
  const ca = parseHex(a), cb = parseHex(b);
  unit(t, "t");
  return "#" + ca.map((v, i) => Math.round(v + (cb[i] - v) * t).toString(16).padStart(2, "0")).join("");
}
export function toRgba(hex: string, alpha: number): string {
  const [r, g, b] = parseHex(hex);
  unit(alpha, "alpha");
  return `rgba(${r}, ${g}, ${b}, ${String(Math.round(alpha * 100) / 100)})`;
}
