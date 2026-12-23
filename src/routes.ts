import { Plan, Item, inside, tables, item } from "./model";
// Conservative rectilinear clearance search for offline previews.
// Include exact envelope offsets so a corridor precisely one aisle wide can be found.
export function routeError(p: Plan) {
  const r = p.aisle / 2,
    doors = p.items.filter((t) => t.kind === "Entrance");
  const blocks = p.items.filter(
    (t) =>
      !!t.cap ||
      ["Stage", "Wall", "Pillar", "Heater", "Restricted"].includes(t.kind),
  );
  const envelope = (o: Item) => [
    o.x - o.w / 2 - r,
    o.x + o.w / 2 + r,
    o.y - o.h / 2 - r,
    o.y + o.h / 2 + r,
  ];
  const shapes = blocks.map(envelope);
  function axis(size: number, idx: number) {
    const n = Math.ceil(size / 0.45);
    const raw = [
      r,
      size - r,
      ...shapes.flatMap((s) => s.slice(idx, idx + 2)),
      ...doors.map((d) => (idx ? d.y : d.x)),
      ...Array.from({ length: n }, (_, i) => (i * size) / n),
    ];
    return [
      ...new Set(
        raw
          .filter((x) => x >= r - 0.00001 && x <= size - r + 0.00001)
          .map((v) => +v.toFixed(5)),
      ),
    ].sort((a, b) => a - b);
  }
  const xs = axis(p.width, 0),
    ys = axis(p.height, 2),
    w = xs.length,
    h = ys.length,
    n = w * h;
  const blocked = new Uint8Array(n),
    queue: number[] = [];
  for (const [x0, x1, y0, y1] of shapes) {
    const start = xs.findIndex((x) => x > x0 + 0.00001),
      end = xs.findIndex((x) => x >= x1 - 0.00001);
    if (start === -1) continue;
    ys.forEach((y, j) => {
      if (y > y0 + 0.00001 && y < y1 - 0.00001)
        blocked.fill(1, j * w + start, j * w + (end < 0 ? w : end));
    });
  }
  const b = p.border;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i;
      if (blocked[k]) continue;
      const x = xs[i],
        y = ys[j];
      if (
        !inside(b, x, y) ||
        b.some((a, l) => {
          const o = b[(l + 1) % b.length],
            dx = o.x - a.x,
            dy = o.y - a.y;
          const t = Math.max(
            0,
            Math.min(
              1,
              ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1),
            ),
          );
          return (
            (x - a.x - t * dx) ** 2 + (y - a.y - t * dy) ** 2 <
            (r - 0.00001) ** 2
          );
        })
      ) {
        blocked[k] = 1;
        continue;
      }
      if (
        doors.some(
          (d) =>
            Math.abs(x - d.x) <= d.w / 2 + r &&
            Math.abs(y - d.y) <= d.h / 2 + r,
        )
      ) {
        blocked[k] = 2;
        queue.push(k);
      }
    }
  function visit(k: number) {
    if (blocked[k] === 0) {
      blocked[k] = 2;
      queue.push(k);
    }
  }
  for (let i = 0; i < queue.length; i++) {
    const k = queue[i];
    if (k % w) visit(k - 1);
    if (k % w < w - 1) visit(k + 1);
    if (k >= w) visit(k - w);
    if (k < n - w) visit(k + w);
  }
  for (const o of tables(p)) {
    const [a, b, c, d] = envelope(o);
    const flat = o.kind === "Rectangle" || o.kind === "Square";
    const approachX =
      o.x +
      (o.w - 1.6) *
        (0.5 / Math.ceil(o.cap! / (o.kind === "Rectangle" ? 2 : 4)) - 0.5);
    if (
      !queue.some((k) => {
        const x = xs[k % w],
          y = ys[Math.floor(k / w)];
        return o.accessible
          ? flat
            ? Math.abs(y - d) < 0.18 && Math.abs(x - approachX) < 0.35
            : Math.abs(x - b) < 0.18 && Math.abs(y - o.y) < 0.35
          : x >= a - 0.1 && x <= b + 0.1 && y >= c - 0.1 && y <= d + 0.1;
      })
    )
      return (
        "No clear approach to " + o.id + ". Move furniture or mark an entrance."
      );
  }
  return "";
}
