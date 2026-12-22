/**
 * @zeropart/cad-web-tools — Core CAD & CNC Engineering Geometry Library
 *
 * Pure ES2020 ESM, zero runtime dependencies, 100% MIT License.
 * Works identically in Node.js (>= 18) and modern browsers.
 *
 * Copyright (c) 2026 ZeroPart (NOH KIJIN)
 * https://zeropart.dev/tools
 */

// ============================================================================
// 1. DXF Parser & 2D Contour / Area / Cut-Length Analyzer
// ============================================================================

const DXF_INSUNITS_MAP = Object.freeze({
  0: { name: 'Unitless (assumed mm)', scale: 1.0 },
  1: { name: 'Inches (converted to mm)', scale: 25.4 },
  2: { name: 'Feet (converted to mm)', scale: 304.8 },
  4: { name: 'Millimeters (mm)', scale: 1.0 },
  5: { name: 'Centimeters (converted to mm)', scale: 10.0 },
  6: { name: 'Meters (converted to mm)', scale: 1000.0 }
});

function dxfGetNum(fields, code, def) {
  for (let i = 0; i < fields.length; i++) {
    if (fields[i].code === code) {
      const n = parseFloat(fields[i].val);
      return Number.isFinite(n) ? n : def;
    }
  }
  return def;
}

function dxfGetStr(fields, code, def) {
  for (let i = 0; i < fields.length; i++) {
    if (fields[i].code === code) return fields[i].val || def;
  }
  return def;
}

function parseDxfEntity(type, fields) {
  const layer = dxfGetStr(fields, 8, '0');
  if (type === 'LINE') {
    return {
      type: 'LINE',
      layer,
      x1: dxfGetNum(fields, 10, 0),
      y1: dxfGetNum(fields, 20, 0),
      x2: dxfGetNum(fields, 11, 0),
      y2: dxfGetNum(fields, 21, 0)
    };
  }
  if (type === 'CIRCLE') {
    const r = dxfGetNum(fields, 40, 0);
    if (r <= 0) return null;
    return {
      type: 'CIRCLE',
      layer,
      cx: dxfGetNum(fields, 10, 0),
      cy: dxfGetNum(fields, 20, 0),
      r
    };
  }
  if (type === 'ARC') {
    const r = dxfGetNum(fields, 40, 0);
    if (r <= 0) return null;
    return {
      type: 'ARC',
      layer,
      cx: dxfGetNum(fields, 10, 0),
      cy: dxfGetNum(fields, 20, 0),
      r,
      startAngle: dxfGetNum(fields, 50, 0),
      endAngle: dxfGetNum(fields, 51, 360)
    };
  }
  if (type === 'LWPOLYLINE') {
    const flags = parseInt(dxfGetStr(fields, 70, '0'), 10) || 0;
    const vertices = [];
    let cur = null;
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i];
      if (f.code === 10) {
        if (cur) vertices.push(cur);
        cur = { x: parseFloat(f.val) || 0, y: 0, bulge: 0 };
      } else if (f.code === 20 && cur) {
        cur.y = parseFloat(f.val) || 0;
      } else if (f.code === 42 && cur) {
        cur.bulge = parseFloat(f.val) || 0;
      }
    }
    if (cur) vertices.push(cur);
    if (vertices.length < 2) return null;
    return {
      type: 'LWPOLYLINE',
      layer,
      closed: (flags & 1) === 1,
      vertices
    };
  }
  if (type === 'ELLIPSE') {
    return {
      type: 'ELLIPSE',
      layer,
      cx: dxfGetNum(fields, 10, 0),
      cy: dxfGetNum(fields, 20, 0),
      mx: dxfGetNum(fields, 11, 1),
      my: dxfGetNum(fields, 21, 0),
      ratio: dxfGetNum(fields, 40, 1),
      startParam: dxfGetNum(fields, 41, 0),
      endParam: dxfGetNum(fields, 42, Math.PI * 2)
    };
  }
  if (type === 'SPLINE') {
    const flags = parseInt(dxfGetStr(fields, 70, '0'), 10) || 0;
    const degree = parseInt(dxfGetStr(fields, 71, '3'), 10) || 3;
    const controlPoints = [];
    const fitPoints = [];
    const knots = [];
    let curC = null;
    let curF = null;
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i];
      if (f.code === 10) {
        if (curC) controlPoints.push(curC);
        curC = { x: parseFloat(f.val) || 0, y: 0 };
      } else if (f.code === 20 && curC) {
        curC.y = parseFloat(f.val) || 0;
      } else if (f.code === 11) {
        if (curF) fitPoints.push(curF);
        curF = { x: parseFloat(f.val) || 0, y: 0 };
      } else if (f.code === 21 && curF) {
        curF.y = parseFloat(f.val) || 0;
      } else if (f.code === 40) {
        const k = parseFloat(f.val);
        if (Number.isFinite(k)) knots.push(k);
      }
    }
    if (curC) controlPoints.push(curC);
    if (curF) fitPoints.push(curF);
    if (controlPoints.length < 2 && fitPoints.length < 2) return null;
    return {
      type: 'SPLINE',
      layer,
      closed: (flags & 1) === 1,
      degree,
      controlPoints,
      fitPoints,
      knots
    };
  }
  return null;
}

function sampleBulgeSegment(p1, p2, bulge) {
  if (!bulge || Math.abs(bulge) < 1e-7) {
    return { points: [p2], length: Math.hypot(p2.x - p1.x, p2.y - p1.y) };
  }
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const d = Math.hypot(dx, dy);
  if (d < 1e-9) return { points: [p2], length: 0 };

  const theta = 4 * Math.atan(bulge);
  const halfD = d * 0.5;
  const h = (halfD * (1 - bulge * bulge)) / (2 * bulge);
  const mx = (p1.x + p2.x) * 0.5;
  const my = (p1.y + p2.y) * 0.5;
  const cx = mx - (dy / d) * h;
  const cy = my + (dx / d) * h;
  const r = Math.hypot(p1.x - cx, p1.y - cy);
  const startA = Math.atan2(p1.y - cy, p1.x - cx);
  const steps = Math.max(12, Math.ceil(Math.abs(theta) / (Math.PI / 24)));
  const points = [];
  for (let s = 1; s <= steps; s++) {
    const a = startA + (theta * s) / steps;
    points.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
  }
  return { points, length: Math.abs(theta) * r };
}

function evaluateBSpline(ctrl, degree, knots, numSamples) {
  const n = ctrl.length;
  const p = Math.min(degree, n - 1);
  let K = knots;
  if (!K || K.length !== n + p + 1) {
    K = [];
    for (let i = 0; i <= p; i++) K.push(0);
    const interior = n - p - 1;
    for (let i = 1; i <= interior; i++) K.push(i / (interior + 1));
    for (let i = 0; i <= p; i++) K.push(1);
  }
  const tMin = K[p];
  const tMax = K[n];
  if (Math.abs(tMax - tMin) < 1e-12) return ctrl.slice();

  const pts = [];
  for (let s = 0; s <= numSamples; s++) {
    let t = tMin + ((tMax - tMin) * s) / numSamples;
    if (s === numSamples) t = tMax - 1e-10;
    let span = p;
    for (let i = p; i < n; i++) {
      if (t >= K[i] && t < K[i + 1]) {
        span = i;
        break;
      }
    }
    const d = [];
    for (let j = 0; j <= p; j++) {
      const pt = ctrl[Math.max(0, Math.min(n - 1, span - p + j))];
      d.push({ x: pt.x, y: pt.y });
    }
    for (let r = 1; r <= p; r++) {
      for (let j = p; j >= r; j--) {
        const iIdx = span - p + j;
        const denom = K[iIdx + p - r + 1] - K[iIdx];
        const alpha = Math.abs(denom) > 1e-12 ? (t - K[iIdx]) / denom : 0;
        d[j] = {
          x: (1 - alpha) * d[j - 1].x + alpha * d[j].x,
          y: (1 - alpha) * d[j - 1].y + alpha * d[j].y
        };
      }
    }
    pts.push(d[p]);
  }
  return pts;
}

function entityToPolyline(ent, scale) {
  const s = scale || 1;
  if (ent.type === 'LINE') {
    const x1 = ent.x1 * s;
    const y1 = ent.y1 * s;
    const x2 = ent.x2 * s;
    const y2 = ent.y2 * s;
    return {
      closed: false,
      layer: ent.layer,
      points: [{ x: x1, y: y1 }, { x: x2, y: y2 }],
      exactLength: Math.hypot(x2 - x1, y2 - y1)
    };
  }
  if (ent.type === 'CIRCLE') {
    const segs = 64;
    const pts = [];
    const cx = ent.cx * s;
    const cy = ent.cy * s;
    const r = ent.r * s;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
    }
    return {
      closed: true,
      layer: ent.layer,
      points: pts,
      exactLength: 2 * Math.PI * r,
      exactArea: Math.PI * r * r
    };
  }
  if (ent.type === 'ARC') {
    const cx = ent.cx * s;
    const cy = ent.cy * s;
    const r = ent.r * s;
    let a0 = (ent.startAngle * Math.PI) / 180;
    let a1 = (ent.endAngle * Math.PI) / 180;
    while (a1 <= a0) a1 += Math.PI * 2;
    const sweep = a1 - a0;
    const segs = Math.max(12, Math.ceil(sweep / (Math.PI / 24)));
    const pts = [];
    for (let i = 0; i <= segs; i++) {
      const a = a0 + (sweep * i) / segs;
      pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
    }
    return {
      closed: false,
      layer: ent.layer,
      points: pts,
      exactLength: r * sweep
    };
  }
  if (ent.type === 'LWPOLYLINE' || ent.type === 'POLYLINE') {
    const verts = ent.vertices.map((v) => ({ x: v.x * s, y: v.y * s, bulge: v.bulge || 0 }));
    const pts = [{ x: verts[0].x, y: verts[0].y }];
    let exactLength = 0;
    const count = ent.closed ? verts.length : verts.length - 1;
    for (let i = 0; i < count; i++) {
      const v1 = verts[i];
      const v2 = verts[(i + 1) % verts.length];
      const seg = sampleBulgeSegment(v1, v2, v1.bulge);
      exactLength += seg.length;
      for (let k = 0; k < seg.points.length; k++) pts.push(seg.points[k]);
    }
    let closed = ent.closed;
    if (closed && pts.length > 2) {
      const first = pts[0];
      const last = pts[pts.length - 1];
      if (Math.hypot(first.x - last.x, first.y - last.y) < 1e-4) pts.pop();
    } else if (!closed && pts.length > 2) {
      const first = pts[0];
      const last = pts[pts.length - 1];
      if (Math.hypot(first.x - last.x, first.y - last.y) < 0.05) {
        closed = true;
        pts.pop();
      }
    }
    return { closed, layer: ent.layer, points: pts, exactLength };
  }
  if (ent.type === 'ELLIPSE') {
    const cx = ent.cx * s;
    const cy = ent.cy * s;
    const mx = ent.mx * s;
    const my = ent.my * s;
    const aLen = Math.hypot(mx, my);
    const bLen = aLen * ent.ratio;
    const rot = Math.atan2(my, mx);
    const cosR = Math.cos(rot);
    const sinR = Math.sin(rot);
    const t0 = ent.startParam;
    let t1 = ent.endParam;
    while (t1 <= t0) t1 += Math.PI * 2;
    const full = Math.abs(t1 - t0 - Math.PI * 2) < 1e-3;
    const segs = 64;
    const pts = [];
    const limit = full ? segs - 1 : segs;
    for (let i = 0; i <= limit; i++) {
      const t = t0 + ((t1 - t0) * i) / segs;
      const lx = aLen * Math.cos(t);
      const ly = bLen * Math.sin(t);
      pts.push({ x: cx + lx * cosR - ly * sinR, y: cy + lx * sinR + ly * cosR });
    }
    return { closed: full, layer: ent.layer, points: pts };
  }
  if (ent.type === 'SPLINE') {
    let pts;
    if (ent.controlPoints.length >= 2) {
      const scaled = ent.controlPoints.map((pt) => ({ x: pt.x * s, y: pt.y * s }));
      pts = evaluateBSpline(scaled, ent.degree, ent.knots, Math.max(24, scaled.length * 8));
    } else {
      pts = ent.fitPoints.map((pt) => ({ x: pt.x * s, y: pt.y * s }));
    }
    let closed = ent.closed;
    if (!closed && pts.length > 2) {
      const first = pts[0];
      const last = pts[pts.length - 1];
      if (Math.hypot(first.x - last.x, first.y - last.y) < 0.05) {
        closed = true;
        pts.pop();
      }
    }
    return { closed, layer: ent.layer, points: pts };
  }
  return null;
}

function polylineLength(pts, closed) {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  if (closed && pts.length > 2) {
    len += Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y);
  }
  return len;
}

function signedShoelaceArea(pts) {
  let sum = 0;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    sum += a.x * b.y - b.x * a.y;
  }
  return 0.5 * sum;
}

function pointInPolygon(pt, poly) {
  let inside = false;
  const n = poly.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      (yi > pt.y) !== (yj > pt.y) &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-18) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function chainOpenSegments(openSegs, tol = 0.05) {
  const used = new Array(openSegs.length).fill(false);
  const closedLoops = [];
  const openPaths = [];

  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  for (let i = 0; i < openSegs.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    let chain = openSegs[i].points.slice();
    const layer = openSegs[i].layer;

    let extended = true;
    while (extended) {
      extended = false;
      const head = chain[0];
      const tail = chain[chain.length - 1];
      if (chain.length >= 3 && dist(head, tail) <= tol) break;

      for (let j = 0; j < openSegs.length; j++) {
        if (used[j]) continue;
        const seg = openSegs[j].points;
        const sFirst = seg[0];
        const sLast = seg[seg.length - 1];

        if (dist(tail, sFirst) <= tol) {
          for (let k = 1; k < seg.length; k++) chain.push(seg[k]);
          used[j] = true;
          extended = true;
          break;
        } else if (dist(tail, sLast) <= tol) {
          for (let k = seg.length - 2; k >= 0; k--) chain.push(seg[k]);
          used[j] = true;
          extended = true;
          break;
        } else if (dist(head, sLast) <= tol) {
          chain = seg.slice(0, seg.length - 1).concat(chain);
          used[j] = true;
          extended = true;
          break;
        } else if (dist(head, sFirst) <= tol) {
          chain = seg.slice(1).reverse().concat(chain);
          used[j] = true;
          extended = true;
          break;
        }
      }
    }

    if (chain.length >= 3 && dist(chain[0], chain[chain.length - 1]) <= tol) {
      chain.pop();
      closedLoops.push({ layer, points: chain, closed: true });
    } else {
      openPaths.push({ layer, points: chain, closed: false });
    }
  }

  return { closedLoops, openPaths };
}

/**
 * Parse an ASCII DXF string and compute 2D manufacturing metrics.
 * Supports LINE, CIRCLE, ARC, LWPOLYLINE (with bulge arcs), POLYLINE, ELLIPSE, and SPLINE.
 * Automatically chains open LINE/ARC segments into closed loops and classifies
 * outer contours vs. inner holes via even-odd point-in-polygon nesting.
 *
 * @param {string} dxfText - Raw ASCII DXF file contents
 * @returns {{
 *   entityCount: number,
 *   outerContours: number,
 *   innerHoles: number,
 *   openSegments: number,
 *   netAreaMm2: number,
 *   totalCutLengthMm: number,
 *   bbox: { minX: number, minY: number, maxX: number, maxY: number, width: number, height: number }
 * }}
 */
export function parseDxfMetrics(dxfText) {
  if (typeof dxfText !== 'string') {
    throw new TypeError('dxfText must be a string');
  }

  const rawLines = dxfText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const pairs = [];
  for (let i = 0; i + 1 < rawLines.length; i += 2) {
    const code = parseInt(rawLines[i].trim(), 10);
    if (Number.isNaN(code)) continue;
    pairs.push({ code, val: rawLines[i + 1].trim() });
  }

  let insunits = 4;
  let inHeader = false;
  let inEntities = false;
  let lastHeaderVar = '';
  const entities = [];

  let idx = 0;
  while (idx < pairs.length) {
    const p = pairs[idx];
    if (p.code === 0 && p.val === 'SECTION') {
      const next = pairs[idx + 1];
      if (next && next.code === 2) {
        inHeader = next.val === 'HEADER';
        inEntities = next.val === 'ENTITIES';
        idx += 2;
        continue;
      }
    }
    if (p.code === 0 && p.val === 'ENDSEC') {
      inHeader = false;
      inEntities = false;
      idx += 1;
      continue;
    }

    if (inHeader) {
      if (p.code === 9) {
        lastHeaderVar = p.val;
      } else if (lastHeaderVar === '$INSUNITS' && p.code === 70) {
        const u = parseInt(p.val, 10);
        if (!Number.isNaN(u)) insunits = u;
        lastHeaderVar = '';
      }
      idx += 1;
      continue;
    }

    if (inEntities && p.code === 0) {
      const type = p.val.toUpperCase();
      idx += 1;
      const fields = [];
      while (idx < pairs.length && pairs[idx].code !== 0) {
        fields.push(pairs[idx]);
        idx += 1;
      }

      if (type === 'POLYLINE') {
        const flags = parseInt(dxfGetStr(fields, 70, '0'), 10) || 0;
        const poly = {
          type: 'POLYLINE',
          layer: dxfGetStr(fields, 8, '0'),
          closed: (flags & 1) === 1,
          vertices: []
        };
        while (idx < pairs.length) {
          if (pairs[idx].code === 0 && pairs[idx].val.toUpperCase() === 'VERTEX') {
            idx += 1;
            const vFields = [];
            while (idx < pairs.length && pairs[idx].code !== 0) {
              vFields.push(pairs[idx]);
              idx += 1;
            }
            poly.vertices.push({
              x: dxfGetNum(vFields, 10, 0),
              y: dxfGetNum(vFields, 20, 0),
              bulge: dxfGetNum(vFields, 42, 0)
            });
          } else if (pairs[idx].code === 0 && pairs[idx].val.toUpperCase() === 'SEQEND') {
            idx += 1;
            while (idx < pairs.length && pairs[idx].code !== 0) idx += 1;
            break;
          } else {
            break;
          }
        }
        if (poly.vertices.length >= 2) entities.push(poly);
      } else {
        const ent = parseDxfEntity(type, fields);
        if (ent) entities.push(ent);
      }
      continue;
    }

    idx += 1;
  }

  const unitInfo = DXF_INSUNITS_MAP[insunits] || DXF_INSUNITS_MAP[0];
  const scale = unitInfo.scale;

  const polylines = [];
  for (let i = 0; i < entities.length; i++) {
    const pl = entityToPolyline(entities[i], scale);
    if (pl && pl.points.length >= 2) polylines.push(pl);
  }

  const closedInputs = [];
  const openInputs = [];
  let totalCutLengthMm = 0;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (let i = 0; i < polylines.length; i++) {
    const pl = polylines[i];
    for (let k = 0; k < pl.points.length; k++) {
      const pt = pl.points[k];
      if (pt.x < minX) minX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y > maxY) maxY = pt.y;
    }
    totalCutLengthMm +=
      pl.exactLength != null ? pl.exactLength : polylineLength(pl.points, pl.closed);
    if (pl.closed) {
      closedInputs.push(pl);
    } else {
      openInputs.push(pl);
    }
  }

  const chained = chainOpenSegments(openInputs, 0.05);
  const allLoops = closedInputs.concat(chained.closedLoops).map((loop) => {
    const area = loop.exactArea != null ? loop.exactArea : Math.abs(signedShoelaceArea(loop.points));
    let lMinX = Infinity;
    let lMinY = Infinity;
    let lMaxX = -Infinity;
    let lMaxY = -Infinity;
    for (let i = 0; i < loop.points.length; i++) {
      const pt = loop.points[i];
      if (pt.x < lMinX) lMinX = pt.x;
      if (pt.y < lMinY) lMinY = pt.y;
      if (pt.x > lMaxX) lMaxX = pt.x;
      if (pt.y > lMaxY) lMaxY = pt.y;
    }
    return {
      points: loop.points,
      area,
      bbox: { minX: lMinX, minY: lMinY, maxX: lMaxX, maxY: lMaxY }
    };
  });

  allLoops.sort((a, b) => b.area - a.area);

  let outerContours = 0;
  let innerHoles = 0;
  let netAreaMm2 = 0;

  for (let i = 0; i < allLoops.length; i++) {
    const child = allLoops[i];
    const testPt = child.points[0];
    let depth = 0;
    for (let j = 0; j < i; j++) {
      const parent = allLoops[j];
      if (parent.area <= child.area + 1e-6) continue;
      if (
        testPt.x < parent.bbox.minX ||
        testPt.x > parent.bbox.maxX ||
        testPt.y < parent.bbox.minY ||
        testPt.y > parent.bbox.maxY
      ) {
        continue;
      }
      if (pointInPolygon(testPt, parent.points)) {
        depth += 1;
      }
    }
    if (depth % 2 === 0) {
      outerContours += 1;
      netAreaMm2 += child.area;
    } else {
      innerHoles += 1;
      netAreaMm2 -= child.area;
    }
  }

  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 0;
    maxY = 0;
  }

  return {
    entityCount: polylines.length,
    outerContours,
    innerHoles,
    openSegments: chained.openPaths.length,
    netAreaMm2: Math.max(0, netAreaMm2),
    totalCutLengthMm,
    bbox: {
      minX,
      minY,
      maxX,
      maxY,
      width: maxX - minX,
      height: maxY - minY
    }
  };
}

// ============================================================================
// 2. Binary & ASCII STL Parser, Divergence-Theorem Volume & Watertightness
// ============================================================================

function parseBinaryStlView(view, triCount) {
  const verts = new Float32Array(triCount * 9);
  let offset = 84;
  for (let i = 0; i < triCount; i++) {
    offset += 12; // skip stored facet normal
    const base = i * 9;
    for (let k = 0; k < 9; k++) {
      verts[base + k] = view.getFloat32(offset, true);
      offset += 4;
    }
    offset += 2; // attribute byte count
  }
  return { format: 'Binary STL', triangleCount: triCount, verts };
}

function parseAsciiStlText(text) {
  const numList = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.length < 7) continue;
    if (line.slice(0, 6).toLowerCase() === 'vertex') {
      const parts = line.split(/\s+/);
      if (parts.length >= 4) {
        const x = parseFloat(parts[1]);
        const y = parseFloat(parts[2]);
        const z = parseFloat(parts[3]);
        if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
          numList.push(x, y, z);
        }
      }
    }
  }
  const triangleCount = Math.floor(numList.length / 9);
  if (triangleCount === 0) {
    throw new Error('No triangle vertices found in ASCII STL.');
  }
  const verts = new Float32Array(triangleCount * 9);
  for (let i = 0; i < triangleCount * 9; i++) verts[i] = numList[i];
  return { format: 'ASCII STL', triangleCount, verts };
}

/**
 * Parse a Binary (`84 + 50 * N` bytes) or ASCII STL mesh and compute exact
 * divergence-theorem volume, surface area, bounding box, directed half-edge
 * watertightness, and part mass.
 *
 * Coordinates are assumed to be in millimeters (mm), returning volume in cm^3,
 * surface area in cm^2, and mass in grams (g).
 *
 * @param {ArrayBuffer | ArrayBufferView | string} bufferOrText - STL bytes or ASCII text
 * @param {number} [densityGCm3=2.70] - Material density in g/cm^3 (default Al 6061-T6 = 2.70)
 * @returns {{
 *   format: 'Binary STL' | 'ASCII STL',
 *   triangleCount: number,
 *   volumeCm3: number,
 *   surfaceAreaCm2: number,
 *   bbox: { minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number, dx: number, dy: number, dz: number },
 *   badEdges: number,
 *   watertight: boolean,
 *   massG: number
 * }}
 */
export function parseStlMetrics(bufferOrText, densityGCm3 = 2.70) {
  let mesh;

  if (typeof bufferOrText === 'string') {
    if (!/facet\s+normal/i.test(bufferOrText) || !/vertex/i.test(bufferOrText)) {
      throw new Error('Unsupported or invalid ASCII STL text.');
    }
    mesh = parseAsciiStlText(bufferOrText);
  } else {
    let view;
    let byteSlice;
    if (bufferOrText instanceof ArrayBuffer) {
      view = new DataView(bufferOrText);
      byteSlice = new Uint8Array(bufferOrText);
    } else if (ArrayBuffer.isView(bufferOrText)) {
      view = new DataView(bufferOrText.buffer, bufferOrText.byteOffset, bufferOrText.byteLength);
      byteSlice = new Uint8Array(bufferOrText.buffer, bufferOrText.byteOffset, bufferOrText.byteLength);
    } else {
      throw new TypeError('bufferOrText must be an ArrayBuffer, TypedArray/Buffer, or ASCII STL string.');
    }

    if (byteSlice.byteLength < 15) {
      throw new Error('Input is too small to be a valid STL.');
    }

    let parsedBinary = false;
    if (byteSlice.byteLength >= 84) {
      const triCount = view.getUint32(80, true);
      if (triCount > 0 && 84 + triCount * 50 === byteSlice.byteLength) {
        mesh = parseBinaryStlView(view, triCount);
        parsedBinary = true;
      }
    }

    if (!parsedBinary) {
      const text = new TextDecoder('utf-8').decode(byteSlice);
      if (/facet\s+normal/i.test(text) && /vertex/i.test(text)) {
        mesh = parseAsciiStlText(text);
      } else {
        throw new Error('Unsupported or corrupted STL file.');
      }
    }
  }

  const { verts, triangleCount, format } = mesh;
  let signedVol = 0;
  let surfaceAreaMm2 = 0;
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  // Quantize vertices to 1 um (0.001 mm) to reliably match shared float32 vertices
  const vertMap = new Map();
  let nextVid = 0;
  const edgeCounts = new Map();

  function getVid(x, y, z) {
    const key = `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`;
    let id = vertMap.get(key);
    if (id === undefined) {
      id = nextVid++;
      vertMap.set(key, id);
    }
    return id;
  }

  function addHalfEdge(u, v) {
    if (u === v) return;
    const key = (BigInt(u) << 32n) | BigInt(v);
    edgeCounts.set(key, (edgeCounts.get(key) || 0) + 1);
  }

  for (let i = 0; i < triangleCount; i++) {
    const b = i * 9;
    const x0 = verts[b];
    const y0 = verts[b + 1];
    const z0 = verts[b + 2];
    const x1 = verts[b + 3];
    const y1 = verts[b + 4];
    const z1 = verts[b + 5];
    const x2 = verts[b + 6];
    const y2 = verts[b + 7];
    const z2 = verts[b + 8];

    if (x0 < minX) minX = x0;
    if (x0 > maxX) maxX = x0;
    if (y0 < minY) minY = y0;
    if (y0 > maxY) maxY = y0;
    if (z0 < minZ) minZ = z0;
    if (z0 > maxZ) maxZ = z0;

    if (x1 < minX) minX = x1;
    if (x1 > maxX) maxX = x1;
    if (y1 < minY) minY = y1;
    if (y1 > maxY) maxY = y1;
    if (z1 < minZ) minZ = z1;
    if (z1 > maxZ) maxZ = z1;

    if (x2 < minX) minX = x2;
    if (x2 > maxX) maxX = x2;
    if (y2 < minY) minY = y2;
    if (y2 > maxY) maxY = y2;
    if (z2 < minZ) minZ = z2;
    if (z2 > maxZ) maxZ = z2;

    // Divergence theorem signed tetrahedron volume: v0 . (v1 x v2) / 6
    const cx = y1 * z2 - z1 * y2;
    const cy = z1 * x2 - x1 * z2;
    const cz = x1 * y2 - y1 * x2;
    signedVol += (x0 * cx + y0 * cy + z0 * cz) / 6.0;

    // Triangle area: 0.5 * |(v1 - v0) x (v2 - v0)|
    const ax = x1 - x0;
    const ay = y1 - y0;
    const az = z1 - z0;
    const bx = x2 - x0;
    const by = y2 - y0;
    const bz = z2 - z0;
    const nx = ay * bz - az * by;
    const ny = az * bx - ax * bz;
    const nz = ax * by - ay * bx;
    surfaceAreaMm2 += 0.5 * Math.hypot(nx, ny, nz);

    // Directed half-edges
    const id0 = getVid(x0, y0, z0);
    const id1 = getVid(x1, y1, z1);
    const id2 = getVid(x2, y2, z2);
    addHalfEdge(id0, id1);
    addHalfEdge(id1, id2);
    addHalfEdge(id2, id0);
  }

  let badEdges = 0;
  const mask = (1n << 32n) - 1n;
  for (const [key, count] of edgeCounts.entries()) {
    const u = key >> 32n;
    const v = key & mask;
    const twinKey = (v << 32n) | u;
    const twinCount = edgeCounts.get(twinKey) || 0;
    if (count !== 1 || twinCount !== 1) {
      badEdges += 1;
    }
  }

  const volumeCm3 = Math.abs(signedVol) / 1000.0;
  const surfaceAreaCm2 = surfaceAreaMm2 / 100.0;
  const massG = volumeCm3 * densityGCm3;

  return {
    format,
    triangleCount,
    volumeCm3,
    surfaceAreaCm2,
    bbox: {
      minX,
      minY,
      minZ,
      maxX,
      maxY,
      maxZ,
      dx: maxX - minX,
      dy: maxY - minY,
      dz: maxZ - minZ
    },
    badEdges,
    watertight: triangleCount >= 4 && badEdges === 0,
    massG
  };
}

// ============================================================================
// 3. ISO Metric Thread Dataset & Lookup (ISO 261 / ISO 273 / ISO 4762)
// ============================================================================

/**
 * Verified ISO 261 / ISO 273 / ISO 4762 / ISO 7380 / ISO 10642 dataset
 * covering M1.6 through M24 coarse pitches plus common fine pitches.
 */
export const ISO_THREADS = Object.freeze([
  Object.freeze({ id: 'M1.6x0.35', label: 'M1.6 x 0.35', series: 'Coarse', d: 1.6, p: 0.35, cutTap: 1.25, formTap: 1.45, clear: Object.freeze({ close: 1.7, medium: 1.8, free: 2.0 }), shcsHead: 3.0, shcsH: 1.6, cboreD: 3.5, cboreH: 1.8, btnHead: 2.8, btnH: 0.9, cskD: 3.3, cskH: 1.0 }),
  Object.freeze({ id: 'M2x0.4',    label: 'M2 x 0.40',   series: 'Coarse', d: 2.0, p: 0.40, cutTap: 1.60, formTap: 1.80, clear: Object.freeze({ close: 2.2, medium: 2.4, free: 2.6 }), shcsHead: 3.8, shcsH: 2.0, cboreD: 4.4, cboreH: 2.2, btnHead: 3.5, btnH: 1.3, cskD: 4.2, cskH: 1.2 }),
  Object.freeze({ id: 'M2.5x0.45', label: 'M2.5 x 0.45', series: 'Coarse', d: 2.5, p: 0.45, cutTap: 2.05, formTap: 2.30, clear: Object.freeze({ close: 2.7, medium: 2.9, free: 3.1 }), shcsHead: 4.5, shcsH: 2.5, cboreD: 5.4, cboreH: 2.7, btnHead: 4.5, btnH: 1.5, cskD: 5.2, cskH: 1.5 }),
  Object.freeze({ id: 'M3x0.5',    label: 'M3 x 0.50',   series: 'Coarse', d: 3.0, p: 0.50, cutTap: 2.50, formTap: 2.80, clear: Object.freeze({ close: 3.2, medium: 3.4, free: 3.6 }), shcsHead: 5.5, shcsH: 3.0, cboreD: 6.5, cboreH: 3.4, btnHead: 5.7, btnH: 1.65, cskD: 6.4, cskH: 1.8 }),
  Object.freeze({ id: 'M4x0.7',    label: 'M4 x 0.70',   series: 'Coarse', d: 4.0, p: 0.70, cutTap: 3.30, formTap: 3.70, clear: Object.freeze({ close: 4.3, medium: 4.5, free: 4.8 }), shcsHead: 7.0, shcsH: 4.0, cboreD: 8.0, cboreH: 4.4, btnHead: 7.6, btnH: 2.2, cskD: 8.4, cskH: 2.4 }),
  Object.freeze({ id: 'M5x0.8',    label: 'M5 x 0.80',   series: 'Coarse', d: 5.0, p: 0.80, cutTap: 4.20, formTap: 4.65, clear: Object.freeze({ close: 5.3, medium: 5.5, free: 5.8 }), shcsHead: 8.5, shcsH: 5.0, cboreD: 9.5, cboreH: 5.4, btnHead: 9.5, btnH: 2.75, cskD: 10.4, cskH: 2.9 }),
  Object.freeze({ id: 'M6x1.0',    label: 'M6 x 1.00',   series: 'Coarse', d: 6.0, p: 1.00, cutTap: 5.00, formTap: 5.55, clear: Object.freeze({ close: 6.4, medium: 6.6, free: 7.0 }), shcsHead: 10.0, shcsH: 6.0, cboreD: 11.0, cboreH: 6.4, btnHead: 10.5, btnH: 3.3, cskD: 12.4, cskH: 3.4 }),
  Object.freeze({ id: 'M8x1.25',   label: 'M8 x 1.25',   series: 'Coarse', d: 8.0, p: 1.25, cutTap: 6.80, formTap: 7.40, clear: Object.freeze({ close: 8.4, medium: 9.0, free: 10.0 }), shcsHead: 13.0, shcsH: 8.0, cboreD: 14.5, cboreH: 8.6, btnHead: 14.0, btnH: 4.4, cskD: 16.4, cskH: 4.5 }),
  Object.freeze({ id: 'M10x1.5',   label: 'M10 x 1.50',  series: 'Coarse', d: 10.0, p: 1.50, cutTap: 8.50, formTap: 9.30, clear: Object.freeze({ close: 10.5, medium: 11.0, free: 12.0 }), shcsHead: 16.0, shcsH: 10.0, cboreD: 17.5, cboreH: 10.6, btnHead: 17.5, btnH: 5.5, cskD: 20.4, cskH: 5.6 }),
  Object.freeze({ id: 'M12x1.75',  label: 'M12 x 1.75',  series: 'Coarse', d: 12.0, p: 1.75, cutTap: 10.20, formTap: 11.20, clear: Object.freeze({ close: 13.0, medium: 13.5, free: 14.5 }), shcsHead: 18.0, shcsH: 12.0, cboreD: 20.0, cboreH: 12.6, btnHead: 21.0, btnH: 6.6, cskD: 24.4, cskH: 6.6 }),
  Object.freeze({ id: 'M14x2.0',   label: 'M14 x 2.00',  series: 'Coarse', d: 14.0, p: 2.00, cutTap: 12.00, formTap: 13.10, clear: Object.freeze({ close: 15.0, medium: 15.5, free: 16.5 }), shcsHead: 21.0, shcsH: 14.0, cboreD: 23.0, cboreH: 14.6, btnHead: 24.5, btnH: 7.7, cskD: 27.4, cskH: 7.1 }),
  Object.freeze({ id: 'M16x2.0',   label: 'M16 x 2.00',  series: 'Coarse', d: 16.0, p: 2.00, cutTap: 14.00, formTap: 15.10, clear: Object.freeze({ close: 17.0, medium: 17.5, free: 18.5 }), shcsHead: 24.0, shcsH: 16.0, cboreD: 26.0, cboreH: 16.6, btnHead: 28.0, btnH: 8.8, cskD: 30.4, cskH: 7.6 }),
  Object.freeze({ id: 'M20x2.5',   label: 'M20 x 2.50',  series: 'Coarse', d: 20.0, p: 2.50, cutTap: 17.50, formTap: 18.90, clear: Object.freeze({ close: 21.0, medium: 22.0, free: 24.0 }), shcsHead: 30.0, shcsH: 20.0, cboreD: 33.0, cboreH: 20.6, btnHead: 35.0, btnH: 11.0, cskD: 36.4, cskH: 8.6 }),
  Object.freeze({ id: 'M24x3.0',   label: 'M24 x 3.00',  series: 'Coarse', d: 24.0, p: 3.00, cutTap: 21.00, formTap: 22.65, clear: Object.freeze({ close: 25.0, medium: 26.0, free: 28.0 }), shcsHead: 36.0, shcsH: 24.0, cboreD: 39.0, cboreH: 24.6, btnHead: 42.0, btnH: 13.2, cskD: 42.4, cskH: 9.6 }),
  // Common Fine Pitches
  Object.freeze({ id: 'M6x0.75',   label: 'M6 x 0.75 (Fine)',  series: 'Fine', d: 6.0, p: 0.75, cutTap: 5.25, formTap: 5.65, clear: Object.freeze({ close: 6.4, medium: 6.6, free: 7.0 }), shcsHead: 10.0, shcsH: 6.0, cboreD: 11.0, cboreH: 6.4, btnHead: 10.5, btnH: 3.3, cskD: 12.4, cskH: 3.4 }),
  Object.freeze({ id: 'M8x1.0',    label: 'M8 x 1.00 (Fine)',  series: 'Fine', d: 8.0, p: 1.00, cutTap: 7.00, formTap: 7.55, clear: Object.freeze({ close: 8.4, medium: 9.0, free: 10.0 }), shcsHead: 13.0, shcsH: 8.0, cboreD: 14.5, cboreH: 8.6, btnHead: 14.0, btnH: 4.4, cskD: 16.4, cskH: 4.5 }),
  Object.freeze({ id: 'M10x1.25',  label: 'M10 x 1.25 (Fine)', series: 'Fine', d: 10.0, p: 1.25, cutTap: 8.80, formTap: 9.40, clear: Object.freeze({ close: 10.5, medium: 11.0, free: 12.0 }), shcsHead: 16.0, shcsH: 10.0, cboreD: 17.5, cboreH: 10.6, btnHead: 17.5, btnH: 5.5, cskD: 20.4, cskH: 5.6 }),
  Object.freeze({ id: 'M12x1.25',  label: 'M12 x 1.25 (Fine)', series: 'Fine', d: 12.0, p: 1.25, cutTap: 10.80, formTap: 11.40, clear: Object.freeze({ close: 13.0, medium: 13.5, free: 14.5 }), shcsHead: 18.0, shcsH: 12.0, cboreD: 20.0, cboreH: 12.6, btnHead: 21.0, btnH: 6.6, cskD: 24.4, cskH: 6.6 }),
  Object.freeze({ id: 'M16x1.5',   label: 'M16 x 1.50 (Fine)', series: 'Fine', d: 16.0, p: 1.50, cutTap: 14.50, formTap: 15.30, clear: Object.freeze({ close: 17.0, medium: 17.5, free: 18.5 }), shcsHead: 24.0, shcsH: 16.0, cboreD: 26.0, cboreH: 16.6, btnHead: 28.0, btnH: 8.8, cskD: 30.4, cskH: 7.6 })
]);

/**
 * Look up an ISO metric thread specification by full designation (e.g. "M6x1.0",
 * "M6x0.75") or coarse shorthand (e.g. "M6", "M3").
 *
 * @param {string} id - Thread designation
 * @returns {(typeof ISO_THREADS[number] & { pitchDia: number, minorDia: number }) | null}
 */
export function lookupIsoThread(id) {
  if (typeof id !== 'string') return null;
  const cleaned = id.trim().replace(/\s+/g, '').replace(/[×*]/g, 'x').toUpperCase();
  if (!cleaned) return null;

  let match = ISO_THREADS.find((t) => t.id.toUpperCase() === cleaned);
  if (!match && /^M\d+(\.\d+)?$/.test(cleaned)) {
    const nominal = parseFloat(cleaned.slice(1));
    match = ISO_THREADS.find((t) => t.series === 'Coarse' && Math.abs(t.d - nominal) < 1e-9);
  }
  if (!match) return null;

  return {
    ...match,
    pitchDia: Number((match.d - 0.64952 * match.p).toFixed(4)),
    minorDia: Number((match.d - 1.08253 * match.p).toFixed(4))
  };
}

// ============================================================================
// 4. CNC Milling & Router DFM Evaluator
// ============================================================================

export const CNC_MATERIALS = Object.freeze({
  al6061:   Object.freeze({ name: 'Aluminum 6061-T6', minWallHard: 0.8, minWallRec: 1.0, maxStdLD: 3.0, maxWarnLD: 5.0, thinPlate: false }),
  steel:    Object.freeze({ name: 'Steel 1018 / 304 SS', minWallHard: 0.8, minWallRec: 1.2, maxStdLD: 3.0, maxWarnLD: 4.5, thinPlate: false }),
  titanium: Object.freeze({ name: 'Ti-6Al-4V Titanium', minWallHard: 1.0, minWallRec: 1.5, maxStdLD: 2.5, maxWarnLD: 4.0, thinPlate: false }),
  cfrp:     Object.freeze({ name: 'Carbon Fiber Plate (CFRP)', minWallHard: 1.5, minWallRec: 2.0, maxStdLD: 3.0, maxWarnLD: 4.0, thinPlate: true }),
  plastic:  Object.freeze({ name: 'Acetal / Delrin / Plastic', minWallHard: 1.5, minWallRec: 2.0, maxStdLD: 3.5, maxWarnLD: 5.0, thinPlate: false })
});

/**
 * Evaluate CNC pocket milling DFM rules: tool L/D reach, recommended internal
 * corner radius with cutter relief, minimum wall thickness, and workholding.
 *
 * @param {{
 *   material?: 'al6061' | 'steel' | 'titanium' | 'cfrp' | 'plastic',
 *   pocketDepthMm: number,
 *   cornerRadiusMm: number,
 *   wallThicknessMm: number,
 *   plateThicknessMm: number
 * }} params
 * @returns {{
 *   ldRatio: number,
 *   recommendedMinCornerR: number,
 *   wallStatus: 'pass' | 'warn' | 'fail',
 *   workholding: string,
 *   verdict: 'pass' | 'warn' | 'fail',
 *   ldStatus: 'pass' | 'warn' | 'fail',
 *   maxToolDiaMm: number,
 *   vacuumRequired: boolean,
 *   findings: string[]
 * }}
 */
export function evaluateCncPocketDfm({
  material = 'al6061',
  pocketDepthMm,
  cornerRadiusMm,
  wallThicknessMm,
  plateThicknessMm
}) {
  if (!(pocketDepthMm > 0) || !(cornerRadiusMm > 0) || !(wallThicknessMm > 0) || !(plateThicknessMm > 0)) {
    throw new RangeError('All CNC pocket DFM dimensions must be positive numbers.');
  }

  const mat = CNC_MATERIALS[material] || CNC_MATERIALS.al6061;
  const maxToolDiaMm = cornerRadiusMm * 2.0;
  const ldRatio = pocketDepthMm / maxToolDiaMm;
  const minBaseR = Math.max(pocketDepthMm / 6.0, 1.0);
  const recommendedMinCornerR = minBaseR + 0.2;

  const ldStatus =
    ldRatio <= mat.maxStdLD ? 'pass' : ldRatio <= mat.maxWarnLD ? 'warn' : 'fail';
  const wallStatus =
    wallThicknessMm >= mat.minWallRec ? 'pass' : wallThicknessMm >= mat.minWallHard ? 'warn' : 'fail';
  const vacuumRequired = plateThicknessMm <= 3.0 || mat.thinPlate;

  let workholding;
  if (vacuumRequired) {
    workholding = 'Vacuum Table / Fixture Plate';
  } else if (plateThicknessMm <= 8.0) {
    workholding = 'Soft Jaws / Toe Clamps';
  } else {
    workholding = 'Standard CNC Vise';
  }

  const findings = [];
  if (ldStatus === 'fail') {
    findings.push(
      `Increase internal corner radius to at least ${recommendedMinCornerR.toFixed(2)} mm or reduce pocket depth.`
    );
  } else if (ldStatus === 'warn') {
    findings.push(
      `Pocket requires long-flute tooling (L/D ${ldRatio.toFixed(2)}:1); expect slower feedrate and higher cost.`
    );
  }
  if (cornerRadiusMm < recommendedMinCornerR) {
    findings.push(
      `Corner radius (${cornerRadiusMm.toFixed(2)} mm) is below recommended ${recommendedMinCornerR.toFixed(2)} mm (+0.20 mm cutter relief).`
    );
  }
  if (wallStatus === 'fail') {
    findings.push(
      `Wall thickness (${wallThicknessMm.toFixed(2)} mm) is below ${mat.minWallHard.toFixed(1)} mm hard limit for ${mat.name}.`
    );
  } else if (wallStatus === 'warn') {
    findings.push(
      `Wall thickness (${wallThicknessMm.toFixed(2)} mm) is marginal; increase to >= ${mat.minWallRec.toFixed(1)} mm where possible.`
    );
  }
  if (vacuumRequired) {
    findings.push(
      'Workholding flag: specify Vacuum Table or Fixture Plate instead of standard vise jaws.'
    );
  }
  if (pocketDepthMm > plateThicknessMm) {
    findings.push(
      `Pocket depth (${pocketDepthMm.toFixed(1)} mm) exceeds plate thickness (${plateThicknessMm.toFixed(1)} mm) — feature is a through-cutout.`
    );
  }
  if (findings.length === 0) {
    findings.push('All CNC milling DFM checks passed cleanly for standard 3-axis tooling.');
  }

  let verdict = 'pass';
  if (ldStatus === 'fail' || wallStatus === 'fail') {
    verdict = 'fail';
  } else if (ldStatus === 'warn' || wallStatus === 'warn' || vacuumRequired || cornerRadiusMm < recommendedMinCornerR) {
    verdict = 'warn';
  }

  return {
    ldRatio,
    recommendedMinCornerR,
    wallStatus,
    workholding,
    verdict,
    ldStatus,
    maxToolDiaMm,
    vacuumRequired,
    findings
  };
}

// ============================================================================
// 5. Sheet-Metal Bend Allowance, Bend Deduction & Flat Blank Calculator
// ============================================================================

/**
 * Compute sheet-metal bend allowance (BA), outside setback (OSSB), bend
 * deduction (BD), developed flat blank length, and minimum V-die flange length.
 *
 * Formulas:
 * - BA = (pi / 180) * angleDeg * (R + K * t)
 * - OSSB = tan(angleRad / 2) * (R + t)
 * - BD = 2 * OSSB - BA
 * - Flat Blank = flangeA + flangeB - BD
 * - Min Flange = 4 * t + R
 *
 * @param {{
 *   thicknessMm: number,
 *   insideRadiusMm: number,
 *   angleDeg: number,
 *   kFactor?: number,
 *   flangeAMm: number,
 *   flangeBMm: number
 * }} params
 * @returns {{
 *   bendAllowanceMm: number,
 *   outsideSetbackMm: number,
 *   bendDeductionMm: number,
 *   flatBlankMm: number,
 *   minFlangeMm: number,
 *   rtRatio: number,
 *   flangeOk: boolean,
 *   bendRadiusOk: boolean
 * }}
 */
export function computeSheetMetalBend({
  thicknessMm,
  insideRadiusMm,
  angleDeg,
  kFactor = 0.38,
  flangeAMm,
  flangeBMm
}) {
  if (!(thicknessMm > 0) || !(insideRadiusMm >= 0) || !(angleDeg > 0 && angleDeg < 180)) {
    throw new RangeError('thicknessMm must be > 0, insideRadiusMm >= 0, and 0 < angleDeg < 180.');
  }
  if (!(kFactor > 0 && kFactor <= 1)) {
    throw new RangeError('kFactor must be in (0, 1].');
  }
  if (!(flangeAMm > 0) || !(flangeBMm > 0)) {
    throw new RangeError('flangeAMm and flangeBMm must be positive numbers.');
  }

  const rad = (Math.PI / 180) * angleDeg;
  const bendAllowanceMm = rad * (insideRadiusMm + kFactor * thicknessMm);
  const outsideSetbackMm = Math.tan(rad / 2) * (insideRadiusMm + thicknessMm);
  const bendDeductionMm = 2 * outsideSetbackMm - bendAllowanceMm;
  const flatBlankMm = flangeAMm + flangeBMm - bendDeductionMm;
  const minFlangeMm = 4 * thicknessMm + insideRadiusMm;
  const rtRatio = insideRadiusMm / thicknessMm;

  return {
    bendAllowanceMm,
    outsideSetbackMm,
    bendDeductionMm,
    flatBlankMm,
    minFlangeMm,
    rtRatio,
    flangeOk: flangeAMm >= minFlangeMm && flangeBMm >= minFlangeMm,
    bendRadiusOk: rtRatio >= 1.0
  };
}
