// Whiteboard shape geometry — pure functions, no DOM. A shape is
// stored as an ordinary stroke (a list of normalised [x, y] points),
// so shapes save, sync, undo and erase exactly like freehand lines.
// The board is not square, so circles and arrowheads are worked out
// in a space where one unit is the same on screen in both directions:
// X = x * aspect, Y = y, where aspect = board width / board height.

export function isShapeTool(tool) {
  return tool === 'line' || tool === 'rect' || tool === 'circle' || tool === 'arrow';
}

// A tap (no real drag) is a dot, not an invisible shape.
function isTap(a, b) {
  return Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) < 0.005;
}

export function linePoints(a, b) {
  return [[a[0], a[1]], [b[0], b[1]]];
}

export function rectPoints(a, b) {
  return [
    [a[0], a[1]],
    [b[0], a[1]],
    [b[0], b[1]],
    [a[0], b[1]],
    [a[0], a[1]],
  ];
}

const CIRCLE_SEGMENTS = 48;

export function circlePoints(a, b, aspect) {
  const s = aspect && aspect > 0 ? aspect : 1;
  const ax = a[0] * s;
  const ay = a[1];
  const bx = b[0] * s;
  const by = b[1];
  const cx = (ax + bx) / 2;
  const cy = (ay + by) / 2;
  const r = Math.hypot(bx - ax, by - ay) / 2;
  if (r <= 0) return [[a[0], a[1]]];
  const points = [];
  for (let i = 0; i <= CIRCLE_SEGMENTS; i++) {
    const angle = (i / CIRCLE_SEGMENTS) * Math.PI * 2;
    points.push([(cx + r * Math.cos(angle)) / s, cy + r * Math.sin(angle)]);
  }
  return points;
}

export function arrowPoints(a, b, aspect) {
  const s = aspect && aspect > 0 ? aspect : 1;
  const ax = a[0] * s;
  const ay = a[1];
  const bx = b[0] * s;
  const by = b[1];
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy);
  if (len <= 0) return [[a[0], a[1]]];
  const ux = dx / len;
  const uy = dy / len;
  // The head is a fraction of the shaft, in screen units.
  const headLen = Math.min(0.05, Math.max(0.015, len * 0.3));
  const angle = (25 * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  // Head edges run from the tip back along the shaft, ±25°.
  function headPoint(sign) {
    const backX = -ux;
    const backY = -uy;
    const rx = backX * cos - backY * sin * sign;
    const ry = backX * sin * sign + backY * cos;
    return [(bx + rx * headLen) / s, by + ry * headLen];
  }
  const h1 = headPoint(1);
  const h2 = headPoint(-1);
  // Drawn as one line: shaft, then one head edge, back along it,
  // then the other edge. The retrace is invisible.
  return [[a[0], a[1]], [b[0], b[1]], h1, [b[0], b[1]], h2];
}

// Points for a shape dragged from `a` to `b`, or null for a tool
// that is not a shape. `aspect` is board width / board height.
export function shapePoints(tool, a, b, aspect) {
  if (!isShapeTool(tool)) return null;
  if (isTap(a, b)) return [[a[0], a[1]]];
  if (tool === 'line') return linePoints(a, b);
  if (tool === 'rect') return rectPoints(a, b);
  if (tool === 'circle') return circlePoints(a, b, aspect);
  return arrowPoints(a, b, aspect);
}
