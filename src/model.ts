export type Point = { x: number; y: number };
export type Item = Point & {
  id: string;
  kind: string;
  w: number;
  h: number;
  lock?: boolean;
  pinned?: boolean;
  cap?: number;
  accessible?: boolean;
  priority?: string;
};
export type Guest = {
  id: string;
  name: string;
  group: string;
  cat: string;
  status: string;
  senior?: boolean;
  reserve?: string;
  warm: boolean;
  wheel: boolean;
  near: boolean;
  apart: string[];
  seat?: string;
  here?: boolean;
};
export type Spec = {
  mode: "Seats" | "Dimensions";
  n: number;
  length: number;
  depth: number;
  quantity: number;
  limited?: boolean;
};
export type Plan = {
  roof?: "Roofed" | "Roofless";
  seniorHolds?: number;
  sectionNames?: Record<string, string>;
  chairStock?: number;
  heaterStock?: number;
  heaterRange?: number;
  direction?: "Best fit" | "Front to back" | "Left to right";
  specs?: Record<string, Spec>;
  kinds?: string[];
  processed?: string[];

  title: string;
  venue: string;
  date: string;
  mode: string;
  event: string;
  count: number;
  targets: Record<string, number>;
  categories: string[];
  width: number;
  height: number;
  border: Point[];
  items: Item[];
  guests: Guest[];
  shape: string;
  right: string;
  cap: number;
  aisle: number;
  access: number;
  holds: Record<string, number>;
  release: number;
  strict: boolean;
  photo?: string;
};
export const chairs = ["Round", "Square", "Rectangle", "Row"];
export const facilities = [
  "Stage",
  "Entrance",
  "Pillar",
  "Wall",
  "Restricted",
  "Aisle",
  "Draught",
  "Heating",
  "Sunlight",
];
export const tables = (p: Plan) => p.items.filter((t) => !!t.cap);
export const active = (g: Guest) => g.status === "Confirmed";
export const unit = (seat?: string) => seat?.split(".")[0];
export const label = (seat?: string) =>
  seat?.replace(".", " · Seat ") || "Unseated";
export const uid = () => Math.random().toString(36).slice(2, 11);
export function guest(name = "", group = "", cat = "General"): Guest {
  return {
    id: uid(),
    name,
    group,
    cat,
    status: "Confirmed",
    warm: false,
    wheel: false,
    near: false,
    apart: [],
  };
}
export function rectangle(w: number, h: number) {
  return [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ];
}
export function basics(p: Plan) {
  p.border = rectangle(p.width, p.height);
  p.items = [
    item("Stage", p.width / 2, 1.35, Math.min(15, p.width * 0.5), 2.6),
    item(
      "Entrance",
      p.width / 2,
      p.height - 0.65,
      Math.min(p.width * 0.7, 6),
      1.3,
    ),
  ];
}
export function item(
  kind: string,
  x: number,
  y: number,
  w?: number,
  h?: number,
  cap?: number,
): Item {
  const dims: Record<string, number[]> = {
    Pillar: [1.2, 1.2],
    Stage: [12, 2.5],
    Entrance: [5, 1.3],
    Wall: [7, 0.4],
    Aisle: [2, 10],
  };
  const [a, b] = dims[kind] || [7, 5];
  if (cap) {
    const f = size(kind, profile(kind, cap));
    return { kind, x, y, w: w || f.w, h: h || f.h, id: uid(), cap };
  }
  return { kind, x, y, w: w || a, h: h || b, id: uid() };
}
export function profile(
  kind: string,
  n = kind === "Rectangle" ? 12 : kind === "Square" ? 4 : 10,
): Spec {
  const d =
    kind === "Round"
      ? Math.max(0.8, Math.ceil(((n * 0.65) / Math.PI) * 100) / 100)
      : kind === "Square"
        ? Math.max(0.8, Math.ceil(n / 4) * 0.65)
        : kind === "Row"
          ? n * 0.65
          : Math.ceil(n / 2) * 0.65;
  return {
    mode: "Seats",
    n,
    length: +d.toFixed(2),
    depth: kind === "Row" ? 0.8 : kind === "Rectangle" ? 1 : d,
    quantity: 0,
  };
}
export function spec(p: Plan, k: string) {
  return p.specs?.[k] || profile(k);
}
export function size(k: string, s: Spec) {
  const by = s.mode === "Seats",
    base = by ? profile(k, s.n) : s;
  const a = base.length,
    b = k === "Row" ? 0.8 : k === "Rectangle" ? base.depth : a;
  const n = by
    ? s.n
    : Math.min(
        60,
        Math.floor((a * (k === "Round" ? Math.PI : 1) + 1e-7) / 0.65) *
          (k === "Square" ? 4 : k === "Rectangle" ? 2 : 1),
      );
  return {
    cap: n,
    w: a + (k === "Row" ? 0 : 1.6),
    h: b + (k === "Row" ? 0 : 1.6),
  };
}
export function asSpec(t: Item): Spec {
  const inset = t.kind === "Row" ? 0 : 1.6;
  return {
    mode: "Dimensions",
    length: +(t.w - inset).toFixed(3),
    depth: +(t.h - inset).toFixed(3),
    n: t.cap!,
    quantity: 0,
  };
}
export function makeUnit(p: Plan, k: string, x: number, y: number) {
  return { ...item(k, x, y), ...size(k, spec(p, k)) };
}
export function dimensionsError(t: Item) {
  if (!t.cap) return "";
  const s = asSpec(t);
  return size(t.kind, s).cap < t.cap ||
    s.depth < 0.8 - 1e-6 ||
    s.length < 0.65 - 1e-6 ||
    (["Round", "Square"].includes(t.kind) && Math.abs(t.w - t.h) > 1e-5)
    ? t.id + " is too small for the configured seats."
    : "";
}
export function resize(p: Plan, width: number, height: number) {
  const sx = width / p.width,
    sy = height / p.height;
  const q = {
    ...p,
    width,
    height,
    border: p.border.map((v) => ({ x: v.x * sx, y: v.y * sy })),
    items: p.items.map((t) => {
      if (t.cap || t.lock) return t;
      const x =
        t.x - t.w / 2 < 0.1
          ? t.w / 2
          : p.width - t.x - t.w / 2 < 0.1
            ? width - t.w / 2
            : t.x * sx;
      const y =
        t.y - t.h / 2 < 0.1
          ? t.h / 2
          : p.height - t.y - t.h / 2 < 0.1
            ? height - t.h / 2
            : t.y * sy;
      return { ...t, x, y };
    }),
  };
  generate(q);
  return q;
}
export const hit = (t: Item, x: number, y: number) =>
  Math.abs(t.x - x) <= t.w / 2 && Math.abs(t.y - y) <= t.h / 2;
export const solid = (i: Item) =>
  !["Draught", "Heating", "Sunlight"].includes(i.kind);
export function inside(b: Point[], x: number, y: number) {
  let yes = false;
  for (let i = 0, j = b.length - 1; i < b.length; j = i++) {
    const a = b[i],
      c = b[j],
      dx = c.x - a.x,
      dy = c.y - a.y;
    if (
      Math.abs(dx * (y - a.y) - dy * (x - a.x)) < 1e-7 &&
      (x - a.x) * (x - c.x) + (y - a.y) * (y - c.y) <= 0
    )
      return true;
    if (a.y > y != c.y > y && x < (dx * (y - a.y)) / dy + a.x) yes = !yes;
  }
  return yes;
}
function distance(a: Point, b: Point, c: Point) {
  let dx = c.x - b.x,
    dy = c.y - b.y,
    k = Math.min(
      1,
      Math.max(
        0,
        ((a.x - b.x) * dx + (a.y - b.y) * dy) / (dx * dx + dy * dy || 1),
      ),
    );
  return Math.hypot(a.x - b.x - k * dx, a.y - b.y - k * dy);
}
export function fits(p: Plan, t: Item, others = p.items) {
  const x = t.x - t.w / 2,
    y = t.y - t.h / 2;
  if (
    x < -0.00001 ||
    y < -0.00001 ||
    x + t.w > p.width + 0.00001 ||
    y + t.h > p.height + 0.00001
  )
    return false;
  const gap = t.cap ? p.aisle / 2 : 0;
  const corners = rectangle(t.w, t.h).map((v) => ({ x: v.x + x, y: v.y + y }));
  if (corners.some((v) => !inside(p.border, v.x, v.y))) return false;
  for (let i = 0; i < p.border.length; i++) {
    const a = p.border[i],
      b = p.border[(i + 1) % p.border.length];
    if (
      corners.some((v) => distance(v, a, b) < gap - 1e-6) ||
      corners.some((v, k) => distance(a, v, corners[(k + 1) % 4]) < gap - 1e-6)
    )
      return false;
    // Clip boundary segments against the open rectangle to catch concave notches.
    let lo = 0,
      hi = 1;
    for (const [u, v, m, n] of [
      [a.x, b.x, x, x + t.w],
      [a.y, b.y, y, y + t.h],
    ]) {
      if (u === v) {
        if (u <= m + 1e-6 || u >= n - 1e-6) hi = -1;
        continue;
      }
      const r = (m + 1e-6 - u) / (v - u),
        s = (n - 1e-6 - u) / (v - u);
      lo = Math.max(lo, Math.min(r, s));
      hi = Math.min(hi, Math.max(r, s));
    }
    if (lo < hi) return false;
  }
  return !others.some((o) => {
    if (o.id === t.id || !solid(o) || !solid(t)) return false;
    const g =
      (t.cap || o.cap) && ![t.kind, o.kind].includes("Aisle") ? p.aisle : 0;
    return (
      Math.abs(t.x - o.x) < (t.w + o.w) / 2 + g - 1e-6 &&
      Math.abs(t.y - o.y) < (t.h + o.h) / 2 + g - 1e-6
    );
  });
}
export function errors(p: Plan) {
  const e: string[] = stockErrors(p);
  if (!p.items.some((o) => o.kind === "Entrance"))
    e.push("Mark at least one entrance.");
  if (new Set(p.items.map((o) => o.id)).size !== p.items.length)
    return ["Furniture and facilities must have unique IDs."];
  if (
    p.items.some(
      (t) => t.cap && (!Number.isInteger(t.cap) || t.cap > 60 || t.cap < 1),
    )
  )
    return ["Choose 1–60 places per unit."];
  for (const t of tables(p)) {
    const msg = dimensionsError(t);
    if (msg) e.push(msg);
  }
  const b = p.border;
  if (
    b.length < 3 ||
    !p.width ||
    !p.height ||
    p.items.length > 500 ||
    b.length > 300
  )
    return ["Use 3–300 boundary points and at most 500 objects."];
  for (const d of p.items.filter((o) => o.kind === "Entrance")) {
    const near = b.some((a, i) => {
      const v = b[(i + 1) % b.length],
        dx = v.x - a.x,
        dy = v.y - a.y;
      return (
        distance(d, a, v) <=
        ((Math.abs(dx) * d.h) / 2 + (Math.abs(dy) * d.w) / 2) /
          (Math.hypot(dx, dy) || 1) +
          0.15
      );
    });
    if (!near || Math.max(d.w, d.h) < p.aisle)
      e.push("Place the entrance on the perimeter, at least one aisle wide.");
  }
  for (let i = 0; i < b.length; i++)
    for (let j = i + 1; j < b.length; j++) {
      if (j === i + 1 || (i === 0 && j === b.length - 1)) continue;
      let a = b[i],
        c = b[(i + 1) % b.length],
        d = b[j],
        f = b[(j + 1) % b.length];
      const cross = (u: Point, v: Point, w: Point) =>
        (v.x - u.x) * (w.y - u.y) - (w.x - u.x) * (v.y - u.y);
      if (
        cross(a, c, d) * cross(a, c, f) < 0 &&
        cross(d, f, a) * cross(d, f, c) < 0
      )
        return ["The boundary crosses itself. Redraw it."];
    }
  for (const o of p.items)
    if (!fits(p, o))
      e.push(
        (o.cap ? o.id : o.kind) +
          " overlaps another object, crosses a boundary or needs more clearance.",
      );
  return e;
}
export function nextId(items: Item[], kind: string) {
  let n = 1,
    s: string;
  do {
    s = (kind === "Row" ? "R" : "T") + String(n++).padStart(2, "0");
  } while (items.some((t) => t.id === s));
  return s;
}
// Older layouts encoded unlimited supply as zero. An explicit zero now means no stock.
export function supply(s: Spec) {
  return s.limited || s.quantity > 0 ? s.quantity : undefined;
}
function remaining(p: Plan, k: string, keep: Item[]) {
  return Math.max(
    0,
    (supply(spec(p, k)) ?? 500) - keep.filter((t) => t.kind === k).length,
  );
}
export function stockErrors(p: Plan) {
  const errors: string[] = [];
  if (p.roof != null && !["Roofless", "Roofed"].includes(p.roof))
    errors.push("Check venue roof.");
  if (!((p.heaterRange ?? 6) >= 1 && (p.heaterRange ?? 6) <= 20))
    errors.push("Use a heater radius from 1 to 20 m.");
  if (
    [
      p.chairStock,
      p.heaterStock,
      ...chairs.map((k) => supply(spec(p, k))),
    ].some((n) => n != null && (!Number.isInteger(n) || n < 0))
  )
    errors.push("Use whole, non-negative stock counts.");
  if (p.items.some((t) => t.kind === "Heater" && (t.w !== 0.5 || t.h !== 0.5)))
    errors.push("Regenerate the heaters.");
  const total = tables(p).reduce((sum, t) => sum + t.cap!, 0);
  if (total > (p.chairStock ?? Infinity))
    errors.push(
      "Chair stock exceeded by " +
        (total - p.chairStock!) +
        ". Reduce seats or regenerate.",
    );
  for (const k of chairs) {
    const used = tables(p).filter((t) => t.kind === k).length;
    const limit = supply(spec(p, k));
    if (used > (limit ?? Infinity))
      errors.push(
        k +
          " stock exceeded · " +
          used +
          " used, " +
          limit +
          " available. Unlock excess units and regenerate.",
      );
  }
  const heaters = p.items.filter((t) => t.kind === "Heater").length;
  if (heaters > (p.roof === "Roofless" ? (p.heaterStock ?? 500) : 0))
    errors.push("Heater stock exceeded.");
  return errors;
}

// Give each selected type a contiguous strip. Grow sections in turns, then
// redistribute spare space when stock runs out or the next row won't fit.
function sections(
  p: Plan,
  keep: Item[],
  units: Item[],
  target: number,
  top: number,
  bottom: number,
) {
  let best: Item[] = keep,
    bestScore = -Infinity;
  for (const vertical of [false, true]) {
    if (
      (p.direction === "Front to back" && vertical) ||
      (p.direction === "Left to right" && !vertical)
    )
      continue;
    const span = vertical ? bottom - top : p.width,
      depth = vertical ? p.width : bottom - top;
    const bands = units
      .map((unit) => {
        const pitch = (vertical ? unit.h : unit.w) + p.aisle;
        const line = (vertical ? unit.w : unit.h) + p.aisle;
        return {
          unit,
          max: remaining(p, unit.kind, keep),
          pitch,
          line,
          cols: Math.floor(span / pitch + 1e-8),
        };
      })
      .filter((b) => b.max && b.cols);
    // Try balanced allocation first, then favor dense layouts in tight spaces.
    for (const dense of [false, true]) {
      const plan = bands.map((b) => ({ ...b, n: 0, rows: 0 }));
      const order = [...plan];
      if (dense)
        order.sort(
          (a, b) =>
            (b.cols * b.unit.cap!) / b.line - (a.cols * a.unit.cap!) / a.line,
        );
      let room = depth,
        capacity = 0,
        count = keep.length;
      while (capacity < target && count < 500) {
        let grew = false;
        for (const b of order) {
          if (b.n >= b.max || (b.n === b.rows * b.cols && room < b.line - 1e-7))
            continue;
          if (b.n === b.rows * b.cols) {
            room -= b.line;
            b.rows++;
          }
          b.n++;
          capacity += b.unit.cap!;
          grew = true;
          count++;
          if (
            count === 500 ||
            capacity >= target ||
            (dense && order.every((t) => t.n))
          )
            break;
        }
        if (!grew) break;
      }
      const live = plan.filter((b) => b.rows);
      // Spread seats evenly where possible. A denser pass can bypass pillars.
      for (const compact of [false, true]) {
        const items = [...keep];
        let from = vertical ? 0 : top,
          total = 0,
          represented = 0;
        for (const b of live) {
          const band = b.rows * b.line + room / live.length;
          const rows = compact ? Math.floor(band / b.line + 1e-8) : b.rows;
          const cols = compact ? b.cols : Math.ceil(b.n / rows);
          let placed = 0;
          for (let j = 0; j < rows && placed < b.n; j++) {
            const cells = compact
              ? cols
              : Math.min(cols, Math.ceil((b.n - placed) / (rows - j)));
            for (let i = 0; i < cells && placed < b.n; i++) {
              const along = (span * (i + 0.5)) / cells,
                across = from + (band * (j + 0.5)) / rows;
              const t = {
                ...b.unit,
                id: uid(),
                x: vertical ? across : along,
                y: vertical ? along + top : across,
              };
              if (!fits(p, t, keep)) continue;
              items.push(t);
              placed++;
              total += t.cap!;
            }
          }
          if (placed) represented++;
          from += band;
        }
        const score =
          Math.min(target, total) * 10000 +
          represented * 500 -
          Math.max(0, total - target) -
          Number(compact) * 30 -
          Number(dense) * 10;
        if (score > bestScore) {
          bestScore = score;
          best = items;
        }
      }
    }
  }
  return best;
}

// Standalone heater footprints are physical obstacles. Heat is a planning
// estimate at each chair, never an override for a door draught.
export function planHeat(p: Plan) {
  p.items = p.items.filter(
    (t) =>
      t.kind !== "Heater" || (p.roof === "Roofless" && (t.pinned || t.lock)),
  );
  if (p.roof !== "Roofless" || p.heaterStock === 0 || !tables(p).length) return;
  const fixed = p.items.filter((o) => o.kind === "Heater").length;
  const radius = p.heaterRange ?? 6,
    max = Math.min((p.heaterStock ?? 500) - fixed, 500 - p.items.length);
  if (max <= 0) return;
  const demands = seats(p).filter(
    (s) =>
      !s.heat &&
      s.walk >= 8 &&
      !p.items.some((o) => o.kind === "Draught" && hit(o, s.t.x, s.t.y)),
  );
  const candidates: { t: Item; indices: number[] }[] = [];
  function candidate(x: number, y: number) {
    const t = item("Heater", x, y, 0.5, 0.5);
    if (!fits(p, t)) return;
    // Preserve the entrance and designated wheelchair approaches.
    if (
      p.items.some(
        (o) =>
          o.kind === "Entrance" &&
          Math.hypot(o.x - x, o.y - y) < Math.max(o.w, o.h) / 2 + p.aisle,
      )
    )
      return;
    if (
      demands.some(
        (s) => s.access && Math.hypot(s.x - x, s.y - y) < p.aisle + 1.2,
      )
    )
      return;
    const indices: number[] = [];
    demands.forEach((s, i) => {
      if ((s.x - x) ** 2 + (s.y - y) ** 2 <= radius ** 2 + 1e-8)
        indices.push(i);
    });
    if (indices.length) candidates.push({ t, indices });
  }
  const step = Math.max(1, Math.min(p.width, p.height) / 62);
  for (let x = 0.35; x < p.width; x += step)
    for (let y = 0.35; y < p.height; y += step) candidate(x, y);
  for (const t of tables(p)) {
    for (const sign of [-1, 1]) {
      candidate(t.x + sign * (t.w / 2 + p.aisle + 0.25), t.y);
      candidate(t.x, t.y + sign * (t.h / 2 + p.aisle + 0.25));
    }
  }
  const covered = new Set<number>();
  for (let n = 0; n < max && covered.size < demands.length; n++) {
    let top = 0,
      choice: (typeof candidates)[number] | undefined;
    for (const c of candidates) {
      let score = 0;
      for (const i of c.indices)
        if (!covered.has(i)) score += demands[i].access ? 1.1 : 1;
      if (score > top && fits(p, c.t)) {
        choice = c;
        top = score;
      }
    }
    if (!choice) break;
    p.items.push({ ...choice.t, id: uid() });
    choice.indices.forEach((i) => covered.add(i));
  }
}
export function generate(p: Plan) {
  const keep = p.items.filter((t) =>
    t.kind === "Heater"
      ? p.roof === "Roofless" && (t.pinned || t.lock)
      : !t.cap || t.lock,
  );
  let best = keep,
    score = -Infinity;
  const kinds =
    p.shape === "Mixed"
      ? p.kinds?.length
        ? p.kinds
        : ["Round", p.right]
      : [p.shape];
  const target = Math.max(
    0,
    Math.min(p.count, p.chairStock ?? Infinity) -
      keep.reduce((n, t) => n + (t.cap || 0), 0),
  );
  const top =
    keep
      .filter((t) => t.kind === "Stage" && t.y < 4)
      .reduce((n, t) => Math.max(n, t.y + t.h / 2), 0) +
    p.aisle / 2;
  const bottom =
    p.height -
    keep
      .filter((t) => t.kind === "Entrance" && t.y > p.height - 3)
      .reduce((n, t) => Math.max(n, p.height - t.y + t.h / 2), 0) -
    p.aisle / 2;
  const space = bottom - top;
  for (const group of p.shape === "Auto" ? chairs.map((k) => [k]) : [kinds]) {
    const units = group.map((k) => makeUnit(p, k, 0, 0)).filter((t) => !!t.cap);
    if (
      !units.length ||
      !target ||
      !units.some((t) => remaining(p, t.kind, keep))
    )
      continue;
    if (p.shape === "Mixed") {
      best = sections(p, keep, units, target, top, bottom);
      break;
    }
    // Compare uniform grids with and without a central corridor.
    const dx = Math.max(...units.map((t) => t.w)) + p.aisle,
      dy = Math.max(...units.map((t) => t.h)) + p.aisle;
    const span = p.width - p.aisle,
      maxC = Math.max(p.width >= dx ? 1 : 0, 2 * Math.floor(span / 2 / dx)),
      maxR = Math.floor(space / dy);
    for (let cols = maxC === 1 ? 1 : 2; cols <= maxC; cols += 2) {
      let limit = Math.ceil(
        target / Math.max(...units.map((t) => t.cap!)) / cols,
      );
      for (
        let rows = Math.max(1, Math.min(maxR, limit));
        rows <= maxR;
        rows++
      ) {
        const items = [...keep],
          nums = new Map<string, number>();
        let total = 0;
        for (let j = 0; j < rows && total < target && items.length < 500; j++)
          for (
            let i = 0;
            i < cols && total < target && items.length < 500;
            i++
          ) {
            const t0 = units[(j * cols + i) % units.length];
            const available = (t: Item) =>
              (nums.get(t.kind) || 0) < remaining(p, t.kind, keep);
            const src = available(t0) ? t0 : units.find(available);
            if (!src) break;
            const t = {
              ...src,
              id: uid(),
              x:
                cols === 1
                  ? p.width / 2
                  : (span / cols) * (i + 0.5) + (i < cols / 2 ? 0 : p.aisle),
              y: top + (space / rows) * (j + 0.5),
            };
            if (fits(p, t, keep)) {
              items.push(t);
              total += t.cap!;
              nums.set(t.kind, (nums.get(t.kind) || 0) + 1);
            }
          }
        const rating =
          Math.min(total, target) * 10000 +
          nums.size * 100 -
          (total - target > 0 ? total - target : 0) -
          Math.abs(cols * rows - (items.length - keep.length)) * 2 -
          Math.abs(span / cols - space / rows) -
          chairs.indexOf(group[0]) * 0.5;
        if (rating > score) {
          best = items;
          score = rating;
        }
        if (total >= target) break;
      }
    }
    if (
      units.length > 1 ||
      best.length === keep.length ||
      best.slice(keep.length).reduce((n, t) => n + t.cap!, 0) < target
    ) {
      const items = [...keep],
        nums = new Map<string, number>();
      let y = top,
        total = 0,
        j = 0;
      while (y < bottom && total < target && items.length < 500) {
        let placed = false;
        for (let offset = 0; offset < units.length; offset++) {
          const src = units[(j + offset) % units.length],
            pitch = src.w + p.aisle,
            cols = Math.floor(p.width / pitch),
            line = src.h + p.aisle;
          if (y + line > bottom + 1e-6 || !cols) continue;
          const max = remaining(p, src.kind, keep);
          for (
            let i = 0;
            i < cols &&
            items.length < 500 &&
            total < target &&
            (nums.get(src.kind) || 0) < max;
            i++
          ) {
            const t = {
              ...src,
              id: uid(),
              x: (p.width * (i + 0.5)) / cols,
              y: y + line / 2,
            };
            if (fits(p, t, items)) {
              items.push(t);
              total += t.cap!;
              nums.set(t.kind, (nums.get(t.kind) || 0) + 1);
              placed = true;
            }
          }
          if (placed) {
            y += line;
            j++;
            break;
          }
        }
        if (!placed) y += 0.5;
      }
      const rating =
        Math.min(total, target) * 10000 +
        nums.size * 100 -
        Math.max(0, total - target) -
        30;
      if (rating > score) {
        score = rating;
        best = items;
      }
    }
  }
  let extra = Math.max(
    0,
    p.access - keep.filter((t) => t.cap && t.accessible).length,
  );
  const added = best.slice(keep.length);
  const ids = new Set(keep.map((t) => t.id));
  let n = 0;
  for (const t of added) {
    do {
      t.id = (t.kind === "Row" ? "R" : "T") + String(++n).padStart(2, "0");
    } while (ids.has(t.id));
  }
  for (const t of [...added].sort(
    (a, b) =>
      Math.abs(a.x - p.width / 2) - Math.abs(b.x - p.width / 2) || b.y - a.y,
  ))
    t.accessible = extra-- > 0;
  let left =
    (p.chairStock ?? Infinity) - keep.reduce((n, t) => n + (t.cap || 0), 0);
  for (const t of added) {
    if (t.cap! > left) {
      t.cap = Math.max(0, left);
      if (t.kind === "Row") t.w = t.cap * 0.65;
    }
    left -= t.cap!;
  }
  p.items = keep.concat(added.filter((t) => t.cap));
  planHeat(p);
}
export type Seat = {
  rotation: number;
  id: string;
  t: Item;
  access: boolean;
  cold: boolean;
  heat: boolean;
  hold: string;
  owner?: string;
  senior?: boolean;
  walk: number;
  front: number;
  x: number;
  y: number;
};
export function seats(p: Plan): Seat[] {
  const entrances = p.items.filter((o) => o.kind === "Entrance"),
    stage = p.items.find((o) => o.kind === "Stage");
  const expired =
    Date.now() >=
      Date.parse(p.date + "T00:00:00+05:30") - p.release * 3600000 &&
    p.release >= 0;
  const heaters = p.items.filter((o) => o.kind === "Heater");
  const all = tables(p).flatMap((t) => {
    const n = t.cap!,
      test = (k: string) =>
        p.items.some((o) => o.kind === k && hit(o, t.x, t.y));
    const cold =
      test("Draught") ||
      entrances.some((o) => Math.hypot(t.x - o.x, t.y - o.y) < 8);
    const walk = Math.min(
      999,
      ...entrances.map((o) => Math.hypot(t.x - o.x, t.y - o.y)),
    );
    const front = Math.hypot(
      t.x - (stage?.x ?? p.width / 2),
      t.y - (stage?.y ?? 0),
    );
    return Array.from({ length: n }, (_, i) => {
      const angle = (2 * Math.PI * i) / n;
      let dx = (t.w / 2 - 0.4) * Math.cos(angle),
        dy = (t.h / 2 - 0.4) * Math.sin(angle),
        rotation = 90 + (i * 360) / n;
      if (t.kind === "Row") {
        dx = t.w * (0.5 - (i + 0.5) / n);
        dy = 0;
        rotation = 0;
      } else if (t.kind === "Square" || t.kind === "Rectangle") {
        const sides = t.kind === "Square" ? 4 : 2,
          side = i % sides,
          qty = Math.ceil((n - side) / sides),
          frac = (Math.floor(i / sides) + 0.5) / qty - 0.5;
        dx =
          side < 2
            ? (t.w - 1.6) * frac
            : (side === 2 ? 1 : -1) * (t.w / 2 - 0.4);
        dy =
          side < 2
            ? (side === 0 ? 1 : -1) * (t.h / 2 - 0.4)
            : (t.h - 1.6) * frac;
        rotation = side < 2 ? 0 : 90;
      }
      const outdoor = p.roof === "Roofless";
      const heat = outdoor
        ? heaters.some(
            (o) =>
              (t.x + dx - o.x) ** 2 + (t.y + dy - o.y) ** 2 <=
              (p.heaterRange ?? 6) ** 2 + 1e-8,
          )
        : test("Heating") || test("Sunlight");
      return {
        t,
        id: t.id + "." + (i + 1),
        access: !!t.accessible && i === 0,
        cold: cold || (outdoor && !heat),
        heat,
        walk,
        front,
        hold: expired ? "" : t.priority || "",
        x: t.x + dx,
        rotation,
        y: t.y + dy,
      };
    });
  });
  const privateSeats = new Set(
    p.guests
      .filter((g) => g.status !== "Declined" && g.reserve)
      .map((g) => g.reserve),
  );
  if (!expired) {
    const sorted = [...all].sort((a, b) => a.front - b.front);
    for (const cat of p.categories) {
      let left = (p.holds[cat] || 0) - all.filter((s) => s.hold === cat).length;
      let need =
        p.guests.filter(
          (g) => g.cat === cat && g.wheel && g.status !== "Declined",
        ).length - all.filter((s) => s.access && s.hold === cat).length;
      for (const s of sorted)
        if (
          s.access &&
          !s.hold &&
          !privateSeats.has(s.id) &&
          need > 0 &&
          left > 0
        ) {
          s.hold = cat;
          need--;
          left--;
        }
      for (const s of sorted)
        if (!s.access && !s.hold && !privateSeats.has(s.id) && left > 0) {
          s.hold = cat;
          left--;
        }
    }
  }
  protect(p, all);
  return all;
}
export function reserved(s: Seat) {
  return !!(s.hold || s.senior || s.owner);
}
function protect(p: Plan, all: Seat[]) {
  const roster = p.guests.filter((g) => g.status !== "Declined");
  const map = new Map(all.map((s) => [s.id, s]));
  for (const g of roster) {
    const s = g.reserve && map.get(g.reserve);
    if (s) {
      s.owner = g.id;
      s.senior = !!g.senior;
    }
  }
  // Protect seniors independently of the release time for category holds.
  const close = all
    .filter((s) => !s.cold && !s.owner)
    .sort(
      (a, b) =>
        Number(a.t.kind === "Row") - Number(b.t.kind === "Row") ||
        a.walk - b.walk ||
        a.front - b.front,
    );
  const older = roster
    .filter((g) => g.senior)
    .sort((a, b) => Number(b.wheel) - Number(a.wheel));
  for (const g of older) {
    if (g.reserve) continue;
    const valid = (s: Seat) =>
      !s.senior && (!g.wheel || s.access) && (!s.hold || s.hold === g.cat);
    const s =
      close.find((s) => valid(s) && s.hold === g.cat && s.access === g.wheel) ||
      close.find((s) => valid(s) && s.access === g.wheel) ||
      close.find(valid);
    if (s) s.senior = true;
  }
  let n = (p.seniorHolds ?? 0) - all.filter((s) => s.senior).length;
  for (const s of close)
    if (n > 0 && !s.senior && !s.hold && !s.access) {
      s.senior = true;
      n--;
    }
}
export function reservationErrors(p: Plan, inventory = seats(p)) {
  const issues: string[] = [];
  if (
    !Number.isInteger(p.seniorHolds ?? 0) ||
    (p.seniorHolds ?? 0) < 0 ||
    (p.seniorHolds ?? 0) > 1000
  )
    issues.push("Choose 0–1,000 senior seats.");
  const named = p.guests.filter((g) => g.status !== "Declined" && g.reserve);
  const ids = new Set<string>();
  for (const g of named) {
    const s = inventory.find((s) => s.id === g.reserve);
    if (ids.has(g.reserve!))
      issues.push("Two guests have reserved " + label(g.reserve) + ".");
    else if (!s || !ok(p, g, s))
      issues.push(
        "Change the reservation for " +
          g.name +
          " · " +
          label(g.reserve) +
          " is missing or incompatible.",
      );
    else if (
      named.some(
        (o) => o !== g && separate(o, g) && unit(o.reserve) === unit(g.reserve),
      )
    )
      issues.push("Choose separate tables for reserved guests.");
    ids.add(g.reserve!);
  }
  return issues;
}
// Choose distant seats, preferring unoccupied chairs and preserving arrivals.
export function reservePair(p: Plan, idA: string, idB: string) {
  const a = p.guests.find((g) => g.id === idA),
    b = p.guests.find((g) => g.id === idB);
  if (!a || !b || a === b || [a, b].some((g) => g.status === "Declined"))
    throw Error("Choose two different guests who have not declined.");
  const pair = [a, b];
  const copy = {
    ...p,
    guests: p.guests.map((g) =>
      pair.includes(g) ? { ...g, reserve: undefined } : g,
    ),
  };
  const all = seats(copy);
  const occupied = new Map(
    p.guests.filter((g) => g.seat && !pair.includes(g)).map((g) => [g.seat, g]),
  );
  const choices = (g: Guest) =>
    all.filter(
      (s) =>
        ok(copy, { ...g, reserve: undefined }, s) &&
        (!g.here || s.id === g.seat) &&
        !occupied.get(s.id)?.here &&
        !p.guests.some(
          (o) =>
            !pair.includes(o) &&
            o.status !== "Declined" &&
            separate(o, g) &&
            unit(o.reserve || o.seat) === s.t.id,
        ),
    );
  const right = choices(b);
  let best = -Infinity,
    first: Seat | undefined,
    second: Seat | undefined;
  const penalty = (g: Guest, s: Seat) =>
    (s.t.kind === "Row" ? 300 : 0) +
    (occupied.has(s.id) ? 2000 : 0) +
    (s.access && !g.wheel ? 500 : 0) +
    (s.hold && s.hold !== g.cat ? 500 : 0);
  for (const x of choices(a))
    for (const y of right) {
      if (x.t === y.t) continue;
      const score =
        Math.hypot(x.x - y.x, x.y - y.y) - penalty(a, x) - penalty(b, y);
      if (score > best) {
        best = score;
        first = x;
        second = y;
      }
    }
  if (!first || !second)
    throw Error(
      "No compatible pair of separate tables. Check holds, stock and arrivals.",
    );
  a.reserve = first.id;
  b.reserve = second.id;
  if (!separate(a, b)) a.apart = [...a.apart, b.id];
  return {
    distance: Math.hypot(first.x - second.x, first.y - second.y),
    first,
    second,
  };
}

export function reason(g: Guest, s?: Seat) {
  return !s
    ? "No compatible seat found. Check capacity, access, draughts, holds and separation."
    : [
        g.senior ? "Senior reservation" : "",
        g.reserve ? "Private reservation" : "",
        g.wheel ? "Wheelchair place" : "",
        g.warm ? "Protected from draughts" : "",
        g.near ? "Entrance preference" : "",
        s.hold === g.cat ? "Priority hold" : "",
        g.apart.length ? "Separation enforced" : "",
        g.group || "Open seating",
      ]
        .filter(Boolean)
        .join(" · ");
}
export function ok(p: Plan, g: Guest, s: Seat) {
  return (
    (!s.owner || s.owner === g.id) &&
    (!g.reserve || g.reserve === s.id) &&
    !!s.senior === !!g.senior &&
    (!(g.warm || g.senior) || !s.cold) &&
    (!g.wheel || s.access) &&
    (!p.strict || !s.hold || s.hold === g.cat)
  );
}
export function separate(a: Guest, b: Guest) {
  return a.apart.includes(b.id) || b.apart.includes(a.id);
}
// Offline constructive solver. Prefer existing seats, then repair via a single displacement.
export function solve(p: Plan) {
  const all = seats(p),
    taken = new Map<string, Guest>(),
    by = new Map<string, Guest[]>(),
    prev = new Map(p.guests.map((g) => [g.id, g.seat]));
  function put(g: Guest, s?: Seat) {
    if (g.seat) {
      taken.delete(g.seat);
      const id = unit(g.seat)!;
      by.set(
        id,
        (by.get(id) || []).filter((x) => x !== g),
      );
    }
    g.seat = s?.id;
    if (s) {
      taken.set(s.id, g);
      by.set(s.t.id, [...(by.get(s.t.id) || []), g]);
    }
  }
  const allowed = (g: Guest, s: Seat, skip?: Guest) =>
    ok(p, g, s) &&
    !(by.get(s.t.id) || []).some((o) => o !== skip && separate(g, o));
  const candidates = (g: Guest, blocked?: Seat, ignore?: Guest) => {
    let best: Seat | undefined,
      value = -Infinity;
    for (const s of all) {
      if (taken.has(s.id) || s === blocked || !allowed(g, s, ignore)) continue;
      const family =
        g.group && (by.get(s.t.id) || []).some((o) => o.group === g.group);
      const v =
        (family ? 400 : 0) +
        (s.hold ? (s.hold === g.cat ? 600 : -800) : 0) +
        (g.warm && s.heat ? 60 : 0) -
        (s.access && !g.wheel ? 350 : 0) -
        (g.near || g.wheel
          ? s.walk
          : s.front * (g.cat === "General" ? 0.2 : 1));
      if (v > value) {
        best = s;
        value = v;
      }
    }
    return best;
  };
  const list = p.guests
    .filter(active)
    .sort(
      (a, b) =>
        Number(!!b.here) - Number(!!a.here) ||
        Number(!!b.reserve) - Number(!!a.reserve) ||
        Number(b.wheel) - Number(a.wheel) ||
        Number(b.warm) - Number(a.warm) ||
        p.categories.indexOf(a.cat) - p.categories.indexOf(b.cat),
    );
  for (const g of p.guests) delete g.seat;
  for (const g of list) {
    const old = all.find((s) => s.id === (g.reserve || prev.get(g.id)));
    if (old && !taken.has(old.id) && allowed(g, old)) put(g, old);
  }
  const families = new Map<string, Guest[]>();
  for (const g of list)
    if (!g.seat) {
      const key = g.group || g.id;
      families.set(key, [...(families.get(key) || []), g]);
    }
  for (const members of families.values()) {
    // Prefer a complete household when placement does not break hard rules or holds.
    if (
      members.length > 1 &&
      !members.some((g) => members.some((o) => separate(g, o)))
    ) {
      const options = tables(p)
        .map((t) => {
          const free = all.filter((s) => s.t === t && !taken.has(s.id));
          const picks: Seat[] = [];
          let value = 0;
          for (const g of members) {
            const choice = free
              .filter((s) => !picks.includes(s) && allowed(g, s))
              .sort(
                (a, b) =>
                  Number(b.hold === g.cat) - Number(a.hold === g.cat) ||
                  Number(a.access) - Number(b.access),
              )[0];
            if (!choice) return;
            picks.push(choice);
            value +=
              (choice.hold ? (choice.hold === g.cat ? 1000 : -2000) : 0) +
              (choice.heat && g.warm ? 140 : 0) -
              (choice.access && !g.wheel ? 200 : 0) -
              (g.near || g.wheel ? choice.walk : choice.front);
            if ((by.get(t.id) || []).some((o) => o.group === g.group))
              value += 500;
          }
          return { picks, value };
        })
        .filter((o) => !!o)
        .sort((a, b) => b.value - a.value);
      if (options.length) {
        members.forEach((g, i) => put(g, options[0].picks[i]));
        continue;
      }
    }
    for (const g of members) {
      let s = candidates(g);
      if (!s)
        for (const q of all) {
          const o = taken.get(q.id);
          if (!o || o.here || !allowed(g, q, o)) continue;
          const alt = candidates(o, q);
          if (alt && (alt.t !== q.t || !separate(g, o))) {
            put(o, alt);
            s = q;
            break;
          }
        }
      if (s) put(g, s);
    }
  }
  return p;
}
export function example() {
  const p: Plan = {
    title: "Aanya & Kabir",
    venue: "Gulab Mahal, Jaipur",
    date: "2027-01-17",
    event: "Wedding",
    count: 400,
    mode: "Hybrid",
    categories: ["VVIP", "VIP", "Family", "General"],
    targets: { VVIP: 10, VIP: 30, Family: 100, General: 260 },
    width: 60,
    height: 40,
    border: [],
    items: [],
    guests: [],
    shape: "Round",
    right: "Row",
    cap: 10,
    aisle: 1.5,
    access: 6,
    holds: { VVIP: 10, VIP: 30 },
    release: 48,
    strict: true,
  };
  if (Date.now() > Date.parse(p.date) - 72 * 3600000)
    p.date = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  basics(p);
  generate(p);
  const names =
    "Meera Mohan Rajesh Suresh Anjali Riya Kabir Priya Arjun Aarav Neha Akash Isha Tara Diya Aman Rohit Ishan Kiran Lakshmi Nikhil Simran Dev Pooja Sana Ravi Jai Kavya Rohan Preeti Aditya Gauri Varun Vivek Shreya Amanpreet Naina Pavan Alia Dhruv".split(
      " ",
    );
  const families =
    "Sharma Kapoor Malhotra Gupta Rao Arora Patel Singh Joshi Reddy Nair Khanna Batra Verma Jain Mathur Mehta Yadav Bajaj Sethi".split(
      " ",
    );
  for (let i = 0; i < 400; i++) {
    const cat =
      i < 100
        ? "General"
        : i < 110
          ? "VVIP"
          : i < 116
            ? "Family"
            : i < 146
              ? "VIP"
              : i < 240
                ? "Family"
                : "General";
    const last = families[Math.floor(i / 4) % 20],
      name =
        names[
          ((i % 4) + 4 * Math.floor(i / 80) + 20 * (Math.floor(i / 4) % 2)) % 40
        ];
    const g = guest(
      name + " " + last,
      last + " · " + (1 + Math.floor(i / 80)),
      cat,
    );
    g.id = "G" + String(i + 1).padStart(3, "0");
    g.status = i < 100 ? "Confirmed" : "Pending";
    if (i >= 110 && i < 116) {
      g.group = "Kapoor family";
      g.name = names[i - 90] + " Kapoor";
    }
    if (i === 2) g.apart = ["G004"];
    if (i < 2) g.warm = true;
    if (i === 4 || i === 116) g.wheel = true;
    p.guests.push(g);
  }
  return solve(p);
}

export function weddingDemo() {
  const p = example();
  p.roof = "Roofless";
  p.heaterStock = 14;
  p.heaterRange = 6;
  p.chairStock = 400;
  p.shape = "Mixed";
  p.kinds = ["Round", "Square", "Rectangle", "Row"];
  p.specs = Object.fromEntries(
    p.kinds.map((k, i) => [
      k,
      { ...profile(k, [10, 8, 12, 10][i]), quantity: [16, 10, 10, 4][i] },
    ]),
  );
  for (const g of p.guests) delete g.seat;
  p.seniorHolds = 2;
  p.guests[0].senior = p.guests[1].senior = true;
  generate(p);
  reservePair(p, "G003", "G004");
  return solve(p);
}

// These edits run on a private draft. Callers validate the entire result before commit.
export function swapElements(p: Plan, a: string, b: string) {
  const x = p.items.find((t) => t.id === a),
    y = p.items.find((t) => t.id === b);
  if (!x || !y || x === y) throw Error("Select two different elements.");
  if (x.lock || y.lock) throw Error("Unlock both elements before swapping.");
  [x.x, y.x] = [y.x, x.x];
  [x.y, y.y] = [y.y, x.y];
  for (const t of [x, y]) if (t.kind === "Heater") t.pinned = true;
}
function extent(units: Item[], axis: "x" | "y") {
  const d = axis === "x" ? "w" : "h";
  const start = Math.min(...units.map((t) => t[axis] - t[d] / 2)),
    end = Math.max(...units.map((t) => t[axis] + t[d] / 2));
  return { start, end, length: end - start, mid: (start + end) / 2 };
}
export function sectionKinds(p: Plan) {
  const live = [...new Set(tables(p).map((t) => t.kind))];
  return [
    ...new Set([...(p.kinds || []).filter((k) => live.includes(k)), ...live]),
  ];
}
export function moveSection(p: Plan, kind: string, dx: number, dy: number) {
  for (const t of tables(p).filter((t) => t.kind === kind)) {
    if (t.lock) throw Error("Unlock " + t.id + " before moving this section.");
    t.x += dx;
    t.y += dy;
  }
}
export function swapSections(p: Plan, a: string, b: string) {
  const kinds = sectionKinds(p);
  if (a === b || !kinds.includes(a) || !kinds.includes(b))
    throw Error("Select two different sections.");
  // Exchange complete bands of unequal depth while retaining the gaps between them.
  for (const axis of ["y", "x"] as const) {
    const bands = kinds
      .map((k) => ({
        k,
        ...extent(
          tables(p).filter((t) => t.kind === k),
          axis,
        ),
      }))
      .sort((l, r) => l.start - r.start);
    if (bands.some((v, i) => i && v.start < bands[i - 1].end - 1e-6)) continue;
    const order = bands.map((v) => (v.k === a ? b : v.k === b ? a : v.k));
    let start = bands[0].start;
    order.forEach((k, i) => {
      const block = bands.find((v) => v.k === k)!;
      const delta = start - block.start;
      if (Math.abs(delta) > 1e-7)
        moveSection(p, k, axis === "x" ? delta : 0, axis === "y" ? delta : 0);
      start += block.length + ((bands[i + 1]?.start ?? 0) - bands[i].end);
    });
    p.kinds = [...order, ...(p.kinds || []).filter((k) => !kinds.includes(k))];
    return;
  }
  throw Error("The sections overlap. Generate separate bands first.");
}
export function editSection(
  p: Plan,
  k: string,
  title: string,
  n: number,
  style?: Spec,
) {
  const members = tables(p).filter((t) => t.kind === k);
  if (!members.length || !Number.isInteger(n) || n < 1 || n > 500)
    throw Error("Choose 1–500 units.");
  p.sectionNames = { ...p.sectionNames, [k]: title.trim() || k };
  if (n === members.length && !style) return;
  if (members.some((t) => t.lock))
    throw Error("Unlock the section’s furniture before resizing.");
  if (n > (supply(spec(p, k)) ?? 500))
    throw Error(
      "This exceeds " + k + " stock. Update tent house inventory first.",
    );
  const x = extent(members, "x"),
    y = extent(members, "y");
  p.items = p.items.filter(
    (t) => t.kind !== k && (t.kind !== "Heater" || t.pinned || t.lock),
  );
  const updated = members.slice(0, n);
  if (style) {
    p.specs = {
      ...p.specs,
      [k]: {
        ...style,
        quantity: spec(p, k).quantity,
        limited: spec(p, k).limited,
      },
    };
    updated.forEach((t) => Object.assign(t, size(k, style)));
  }
  while (updated.length < n)
    updated.push({
      ...makeUnit(p, k, 0, 0),
      id: nextId([...p.items, ...updated], k),
    });
  if (
    n <= members.length &&
    updated.every((t) => fits(p, t, p.items.concat(updated)))
  ) {
    p.items.push(...updated);
    return;
  }
  // Try alternative row and column counts around the old section centre.
  const w = Math.max(...updated.map((t) => t.w)) + p.aisle,
    h = Math.max(...updated.map((t) => t.h)) + p.aisle;
  const grids = Array.from({ length: n }, (_, i) => i + 1)
    .map((cols) => ({ cols, rows: Math.ceil(n / cols) }))
    .filter(
      (g) => g.cols * w <= p.width + 1e-6 && g.rows * h <= p.height + 1e-6,
    )
    .sort(
      (a, b) =>
        Math.abs(a.cols * w - x.length) +
        Math.abs(a.rows * h - y.length) -
        Math.abs(b.cols * w - x.length) -
        Math.abs(b.rows * h - y.length),
    );
  for (const { cols, rows } of grids) {
    const x0 = Math.max(
        0,
        Math.min(p.width - cols * w, x.mid - (cols * w) / 2),
      ),
      y0 = Math.max(0, Math.min(p.height - rows * h, y.mid - (rows * h) / 2));
    const placed = updated.map((t, i) => ({
      ...t,
      x: x0 + ((i % cols) + 0.5) * w,
      y: y0 + (Math.floor(i / cols) + 0.5) * h,
    }));
    if (placed.every((t) => fits(p, t))) {
      p.items.push(...placed);
      return;
    }
  }
  throw Error(
    "No clear space at this size. Try fewer units or generate a new layout.",
  );
}
