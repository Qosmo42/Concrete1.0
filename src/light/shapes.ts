import { polygonOf, type Light, type Shape } from './rim-light';

/** The same outlines as the shader's outline(), as SVG paths. */
const QUARTER = Math.PI / 2;

/** How far the outline is from the middle at each angle, for a shape two units wide and high. */
const REACH: Partial<Record<Shape, (a: number) => number>> = {
  ring: () => 1,
  squircle: (a) => (Math.cos(a) ** 4 + Math.sin(a) ** 4) ** -0.25,
  flower: (a) => 0.93 + 0.07 * Math.cos(5 * (a + QUARTER)),
  blob: (a) => 0.92 + 0.05 * Math.cos(2 * a - 0.6) + 0.06 * Math.cos(3 * a + 1.1) + 0.02 * Math.cos(5 * a + 0.4),
};

const POINTS = 40;
const short = (...values: number[]) => values.map((v) => String(+v.toFixed(1) || 0)).join(' ');

/** Drawn round 0,0. `width` and `height` are the shape's own settings. */
export function shapePath(shape: Shape, width: number, height: number): string {
  const w = width / 2;
  const h = height / 2;
  if (shape === 'ring')
    return `M${short(-w, 0)}A${short(w, h)} 0 1 1 ${short(w, 0)}A${short(w, h)} 0 1 1 ${short(-w, 0)}Z`;
  if (shape === 'pill') {
    const r = Math.min(w, h);
    const [x, y] = [w - r, h - r];
    const arc = (toX: number, toY: number) => `A${short(r, r)} 0 0 1 ${short(toX, toY)}`;
    return `M${short(-x, -h)}H${short(x)}${arc(w, -y)}V${short(y)}${arc(x, h)}H${short(-x)}${arc(-w, y)}V${short(-y)}${arc(-x, -h)}Z`;
  }

  const polygon = polygonOf(shape, width, height);
  if (polygon) {
    const { corners, radius } = polygon;
    const sides = corners.map(([x, y], i) => {
      const [nextX, nextY] = corners[(i + 1) % corners.length];
      const long = Math.hypot(nextX - x, nextY - y);
      const [outX, outY] = [((nextY - y) / long) * radius, (-(nextX - x) / long) * radius];
      return `${short(x + outX, y + outY)}L${short(nextX + outX, nextY + outY)}`;
    });
    return `M${sides.join(`A${short(radius, radius)} 0 0 1 `)}A${short(radius, radius)} 0 0 1 ${sides[0].split('L')[0]}Z`;
  }

  const reach = REACH[shape]!;
  const at = (a: number) => [w * reach(a) * Math.cos(a), h * reach(a) * Math.sin(a)];
  const step = (2 * Math.PI) / POINTS;
  const spot = (i: number) => {
    const a = i * step;
    const [x, y] = at(a);
    const [ax, ay] = at(a + 1e-4);
    const [bx, by] = at(a - 1e-4);
    // A third of the way along the tangent gives a curve that follows the outline.
    const k = step / 3 / 2e-4;
    return { x, y, dx: (ax - bx) * k, dy: (ay - by) * k };
  };
  const first = spot(0);
  let path = `M${short(first.x, first.y)}C${short(first.x + first.dx, first.y + first.dy)} `;
  for (let i = 1; i <= POINTS; i++) {
    const p = spot(i);
    path += `${i > 1 ? 'S' : ''}${short(p.x - p.dx, p.y - p.dy, p.x, p.y)}`;
  }
  return `${path}Z`;
}

/** The point of the outline that lies this way from the shape's middle, before its tilt. */
function edgeAt({ shape, width, height }: Light, dx: number, dy: number): [number, number] {
  const w = width / 2;
  const h = height / 2;
  const reach = REACH[shape];
  if (reach) {
    const [px, py] = [dx / w, dy / h];
    const k = reach(Math.atan2(py, px)) / Math.hypot(px, py);
    return [dx * k, dy * k];
  }
  // A pill is every point within its radius of a line, the way a polygon is of its corners.
  const r = Math.min(w, h);
  const { corners, radius } = polygonOf(shape, width, height) ?? {
    corners: [[r - w, r - h], [w - r, h - r]], // prettier-ignore
    radius: r,
  };
  const inside = (x: number, y: number) => {
    let within = corners.length > 2;
    let near = Infinity;
    corners.forEach(([ax, ay], i) => {
      const [bx, by] = corners[(i + 1) % corners.length];
      const [ex, ey, qx, qy] = [bx - ax, by - ay, x - ax, y - ay];
      const t = Math.min(1, Math.max(0, (qx * ex + qy * ey) / (ex * ex + ey * ey || 1)));
      near = Math.min(near, Math.hypot(qx - ex * t, qy - ey * t));
      if (ex * qy - ey * qx < 0) within = false;
    });
    return within || near <= radius;
  };
  let [low, high] = [0, (width + height) / Math.hypot(dx, dy)];
  for (let i = 0; i < 16; i++) {
    const k = (low + high) / 2;
    if (inside(dx * k, dy * k)) low = k;
    else high = k;
  }
  return [dx * low, dy * low];
}

export const turned = (x: number, y: number, degrees: number): [number, number] => {
  const a = (degrees * Math.PI) / 180;
  return [Math.cos(a) * x - Math.sin(a) * y, Math.sin(a) * x + Math.cos(a) * y];
};

/** The softest point of the outline, from the shape's middle. */
export function softSpot(g: Light): [number, number] {
  const a = (g.soft * Math.PI) / 180;
  const [x, y] = turned(Math.sin(a), -Math.cos(a), -g.tilt);
  return turned(...edgeAt(g, x * g.width ** 2, y * g.height ** 2), g.tilt);
}

/** The other way round: the `soft` that puts the softest point this way from the middle. */
export function softToward(g: Light, dx: number, dy: number): number {
  const [x, y] = turned(dx, dy, -g.tilt);
  const [vx, vy] = turned(x / g.width ** 2, y / g.height ** 2, g.tilt);
  return Math.round((Math.atan2(vx, -vy) * 180) / Math.PI + 360) % 360;
}

/**
 * The tilt once the hand has gone round the shape's middle from one point to another. It catches on the quarter turns;
 * `even` keeps it to steps of 15 degrees.
 */
export function tiltBy(tilt: number, from: readonly [number, number], to: readonly [number, number], even: boolean) {
  const way = ([x, y]: readonly [number, number]) => (Math.atan2(y, x) * 180) / Math.PI;
  const raw = tilt + way(to) - way(from);
  const quarter = Math.round(raw / 90) * 90;
  const now = even ? Math.round(raw / 15) * 15 : Math.abs(raw - quarter) <= 3 ? quarter : Math.round(raw);
  // Between -179 and 180, as on the fader.
  return 180 - ((((180 - now) % 360) + 360) % 360);
}

/** A side (one of them is 0) or a corner of the shape's box: -1 is left or top, 1 is right or bottom. */
export type Grip = readonly [-1 | 0 | 1, -1 | 0 | 1];

/** How far a pull goes along the shape's own width and height, whatever its tilt. */
export const alongShape = (g: Light, dx: number, dy: number) => turned(dx, dy, -g.tilt);

/**
 * The shape with a side or a corner pulled this far along its own width and height, and how far that moves its middle.
 * The other side stays where it is, or the middle does (`centred`). `keep` holds the proportions.
 */
export function pulled(
  g: Light,
  [sideX, sideY]: Grip,
  [pullX, pullY]: readonly [number, number],
  [low, high]: readonly [number, number, number],
  { keep = false, centred = false } = {},
) {
  const twice = centred ? 2 : 1;
  const within = (v: number) => Math.min(high, Math.max(low, v));
  let width = within(g.width + sideX * pullX * twice);
  let height = within(g.height + sideY * pullY * twice);
  if (keep) {
    const [byX, byY] = [width / g.width, height / g.height];
    // The side that was pulled further leads, as far as both have room.
    const lead = Math.abs(byX - 1) > Math.abs(byY - 1) ? byX : byY;
    const k = Math.min(high / Math.max(g.width, g.height), Math.max(low / Math.min(g.width, g.height), lead));
    [width, height] = [g.width * k, g.height * k];
  }
  [width, height] = [2 * Math.round(width / 2), 2 * Math.round(height / 2)];
  const move = centred ? 0 : 0.5;
  const [x, y] = turned(sideX * (width - g.width) * move, sideY * (height - g.height) * move, g.tilt);
  return { width, height, x, y };
}

/** How far the shape and its line reach from its middle, each way. */
export function bounds(g: Light) {
  const points = Array.from({ length: 90 }, (_, i) => {
    const a = (i * Math.PI) / 45;
    return turned(...edgeAt(g, Math.cos(a), Math.sin(a)), g.tilt);
  });
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
  const line = g.line / 2;
  return {
    left: Math.min(...xs) - line,
    right: Math.max(...xs) + line,
    top: Math.min(...ys) - line,
    bottom: Math.max(...ys) + line,
  };
}
