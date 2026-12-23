/** Scalloped ("flower edge") circle path — shared by the hero disc and the intro corner circles. */
export function scallop(cx: number, cy: number, r: number, depth: number, lobes: number) {
  let d = "";
  for (let i = 0; i <= lobes; i++) {
    const a0 = (i / lobes) * Math.PI * 2, a1 = ((i + 0.5) / lobes) * Math.PI * 2;
    const x0 = cx + Math.cos(a0) * (r - depth), y0 = cy + Math.sin(a0) * (r - depth);
    const xc = cx + Math.cos(a1) * (r + depth * 1.4), yc = cy + Math.sin(a1) * (r + depth * 1.4);
    const a2 = ((i + 1) / lobes) * Math.PI * 2;
    const x2 = cx + Math.cos(a2) * (r - depth), y2 = cy + Math.sin(a2) * (r - depth);
    d += i === 0 ? `M${x0.toFixed(1)} ${y0.toFixed(1)}` : "";
    if (i < lobes) d += ` Q${xc.toFixed(1)} ${yc.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  }
  return d + "Z";
}
