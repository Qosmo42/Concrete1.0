/* ZeroPart Free Online DXF Viewer, Area & Hole Checker — 100% Pure Vanilla ES2020 JS */
(function () {
  'use strict';

  const INSUNITS_MAP = {
    0: { name: 'Unitless (assumed mm)', scale: 1.0 },
    1: { name: 'Inches (converted to mm)', scale: 25.4 },
    2: { name: 'Feet (converted to mm)', scale: 304.8 },
    4: { name: 'Millimeters (mm)', scale: 1.0 },
    5: { name: 'Centimeters (converted to mm)', scale: 10.0 },
    6: { name: 'Meters (converted to mm)', scale: 1000.0 }
  };

  const LAYER_COLORS = [
    '#38bdf8', '#34d399', '#a78bfa', '#f472b6', '#fbbf24', '#fb7185', '#22d3ee', '#818cf8'
  ];

  // ---------- Sample DXF Generators (Valid ASCII DXF strings) ----------
  function dxfHeader(insunits) {
    return [
      '0', 'SECTION',
      '2', 'HEADER',
      '9', '$ACADVER',
      '1', 'AC1015',
      '9', '$INSUNITS',
      '70', String(insunits || 4),
      '0', 'ENDSEC',
      '0', 'SECTION',
      '2', 'ENTITIES'
    ];
  }

  function dxfFooter() {
    return ['0', 'ENDSEC', '0', 'EOF'];
  }

  function dxfCircle(layer, cx, cy, r) {
    return [
      '0', 'CIRCLE',
      '8', layer,
      '10', cx.toFixed(4),
      '20', cy.toFixed(4),
      '40', r.toFixed(4)
    ];
  }

  function dxfLwPolyline(layer, verts, closed) {
    const out = [
      '0', 'LWPOLYLINE',
      '8', layer,
      '90', String(verts.length),
      '70', closed ? '1' : '0'
    ];
    for (let i = 0; i < verts.length; i++) {
      const v = verts[i];
      out.push('10', v.x.toFixed(4), '20', v.y.toFixed(4));
      if (v.bulge && Math.abs(v.bulge) > 1e-9) {
        out.push('42', v.bulge.toFixed(6));
      }
    }
    return out;
  }

  function dxfRoundedRect(layer, x, y, w, h, r) {
    const cr = Math.max(0, Math.min(r, w / 2, h / 2));
    if (cr < 1e-6) {
      return dxfLwPolyline(layer, [
        { x: x, y: y },
        { x: x + w, y: y },
        { x: x + w, y: y + h },
        { x: x, y: y + h }
      ], true);
    }
    // Bulge for +90 deg CCW arc = tan(pi/8) = sqrt(2) - 1
    const b90 = Math.SQRT2 - 1;
    return dxfLwPolyline(layer, [
      { x: x + cr, y: y, bulge: 0 },
      { x: x + w - cr, y: y, bulge: b90 },
      { x: x + w, y: y + cr, bulge: 0 },
      { x: x + w, y: y + h - cr, bulge: b90 },
      { x: x + w - cr, y: y + h, bulge: 0 },
      { x: x + cr, y: y + h, bulge: b90 },
      { x: x, y: y + h - cr, bulge: 0 },
      { x: x, y: y + cr, bulge: b90 }
    ], true);
  }

  function dxfSlot(layer, cx, cy, length, width, angleDeg) {
    // Pill-shaped slot centered at (cx, cy), length >= width, rotated by angleDeg
    const r = width / 2;
    const half = Math.max(0.01, (length - width) / 2);
    const rad = (angleDeg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    function rot(lx, ly) {
      return { x: cx + lx * cos - ly * sin, y: cy + lx * sin + ly * cos };
    }
    const p1 = rot(-half, -r);
    const p2 = rot(half, -r);
    const p3 = rot(half, r);
    const p4 = rot(-half, r);
    return dxfLwPolyline(layer, [
      { x: p1.x, y: p1.y, bulge: 0 },
      { x: p2.x, y: p2.y, bulge: 1.0 },
      { x: p3.x, y: p3.y, bulge: 0 },
      { x: p4.x, y: p4.y, bulge: 1.0 }
    ], true);
  }

  function buildSampleDroneArm() {
    // 5-Inch Carbon Drone Arm (~136 mm long): rounded frame mount end at x=0, tapered arm, circular R14.5 motor pad at x=112
    const lines = dxfHeader(4);
    const b90 = Math.SQRT2 - 1;
    // Outer arm contour with smooth semicircular motor pad (bulge on right side) and rounded frame mount end
    const motorX = 112;
    const motorR = 14.5;
    const armHalfH = 7.5;
    // Intersection of y = +-7.5 with circle centered at (112, 0) of radius 14.5
    const dxInt = Math.sqrt(motorR * motorR - armHalfH * armHalfH);
    const xJoin = motorX - dxInt; // ~99.59 mm
    // Swept angle around motor pad from bottom join (-alpha) CCW around right (+x) to top join (+alpha)
    const alpha = Math.atan2(armHalfH, -dxInt); // > pi/2
    const thetaMotor = 2 * alpha; // ~242.3 deg CCW
    const bulgeMotor = Math.tan(thetaMotor / 4);

    // Frame end: rounded at x=0, half-height 12 mm -> radius 6 mm corners
    lines.push(...dxfLwPolyline('OUTER_PROFILE', [
      { x: 6, y: -12, bulge: 0 },
      { x: 32, y: -12, bulge: 0 },
      { x: 42, y: -armHalfH, bulge: 0 },
      { x: xJoin, y: -armHalfH, bulge: bulgeMotor },
      { x: xJoin, y: armHalfH, bulge: 0 },
      { x: 42, y: armHalfH, bulge: 0 },
      { x: 32, y: 12, bulge: 0 },
      { x: 6, y: 12, bulge: b90 },
      { x: 0, y: 6, bulge: 0 },
      { x: 0, y: -6, bulge: b90 }
    ], true));

    // Center motor shaft clearance hole (8.0 mm dia)
    lines.push(...dxfCircle('MOTOR_MOUNT', motorX, 0, 4.0));

    // 4x M3 motor mount slots (16 mm to 19 mm bolt circle) at 45, 135, 225, 315 deg
    const slotAngles = [45, 135, 225, 315];
    const rMid = 8.75; // midpoint between R8.0 (16mm) and R9.5 (19mm)
    for (let i = 0; i < slotAngles.length; i++) {
      const a = slotAngles[i];
      const rad = (a * Math.PI) / 180;
      const sx = motorX + rMid * Math.cos(rad);
      const sy = rMid * Math.sin(rad);
      lines.push(...dxfSlot('MOTOR_MOUNT', sx, sy, 4.7, 3.2, a));
    }

    // 2x M3 frame mount bolt holes (3.2 mm dia)
    lines.push(...dxfCircle('FRAME_HOLES', 12, 0, 1.6));
    lines.push(...dxfCircle('FRAME_HOLES', 28, 0, 1.6));

    // Lightening slot in arm spar
    lines.push(...dxfSlot('LIGHTENING', 68, 0, 26, 6.0, 0));

    lines.push(...dxfFooter());
    return lines.join('\n');
  }

  function buildSampleNema23() {
    // NEMA 23 Motor Mount Plate: 60x60 mm plate (R4 corners), 38.1 mm center pilot bore, 4x 5.5 mm corner holes at 47.14 mm spacing
    const lines = dxfHeader(4);
    lines.push(...dxfRoundedRect('OUTER_PLATE', -30, -30, 60, 60, 4));
    // 38.1 mm pilot bore (radius 19.05 mm)
    lines.push(...dxfCircle('PILOT_BORE', 0, 0, 19.05));
    // 4x 5.5 mm bolt holes on 47.14 mm square (+/- 23.57 mm)
    const h = 47.14 / 2;
    const coords = [[-h, -h], [h, -h], [h, h], [-h, h]];
    for (let i = 0; i < coords.length; i++) {
      lines.push(...dxfCircle('MOUNT_HOLES', coords[i][0], coords[i][1], 2.75));
    }
    lines.push(...dxfFooter());
    return lines.join('\n');
  }

  function buildSamplePanel() {
    // CNC Enclosure Front Panel: 140x70 mm panel (R5 corners) + 64x34 mm display cutout + 4x M4 corner mount holes + 2x 12 mm switch bores
    const lines = dxfHeader(4);
    lines.push(...dxfRoundedRect('PANEL_OUTER', 0, 0, 140, 70, 5));
    // Rectangular OLED display cutout (64x34 mm, R2 corners)
    lines.push(...dxfRoundedRect('DISPLAY_CUTOUT', 20, 18, 64, 34, 2));
    // 4x corner mount holes (4.2 mm dia, inset 7 mm)
    const corners = [[7, 7], [133, 7], [133, 63], [7, 63]];
    for (let i = 0; i < corners.length; i++) {
      lines.push(...dxfCircle('MOUNT_HOLES', corners[i][0], corners[i][1], 2.1));
    }
    // 2x panel switch bores (12.0 mm dia)
    lines.push(...dxfCircle('SWITCH_BORES', 108, 46, 6.0));
    lines.push(...dxfCircle('SWITCH_BORES', 108, 24, 6.0));
    // Indicator LED bore (5.0 mm dia)
    lines.push(...dxfCircle('SWITCH_BORES', 124, 35, 2.5));
    lines.push(...dxfFooter());
    return lines.join('\n');
  }

  // ---------- Pure-JS ASCII DXF Parser ----------
  function parseDXF(text) {
    const rawLines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    const pairs = [];
    for (let i = 0; i + 1 < rawLines.length; i += 2) {
      const code = parseInt(rawLines[i].trim(), 10);
      if (Number.isNaN(code)) continue;
      pairs.push({ code: code, val: rawLines[i + 1].trim() });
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
          const poly = parsePolylineEntity(fields);
          while (idx < pairs.length) {
            if (pairs[idx].code === 0 && pairs[idx].val.toUpperCase() === 'VERTEX') {
              idx += 1;
              const vFields = [];
              while (idx < pairs.length && pairs[idx].code !== 0) {
                vFields.push(pairs[idx]);
                idx += 1;
              }
              const vx = getNum(vFields, 10, 0);
              const vy = getNum(vFields, 20, 0);
              const bulge = getNum(vFields, 42, 0);
              poly.vertices.push({ x: vx, y: vy, bulge: bulge });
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
          const ent = parseEntity(type, fields);
          if (ent) entities.push(ent);
        }
        continue;
      }

      idx += 1;
    }

    const unitInfo = INSUNITS_MAP[insunits] || INSUNITS_MAP[0];
    return { insunits: insunits, unitInfo: unitInfo, entities: entities };
  }

  function getNum(fields, code, def) {
    for (let i = 0; i < fields.length; i++) {
      if (fields[i].code === code) {
        const n = parseFloat(fields[i].val);
        return Number.isFinite(n) ? n : def;
      }
    }
    return def;
  }

  function getStr(fields, code, def) {
    for (let i = 0; i < fields.length; i++) {
      if (fields[i].code === code) return fields[i].val || def;
    }
    return def;
  }

  function parsePolylineEntity(fields) {
    const flags = parseInt(getStr(fields, 70, '0'), 10) || 0;
    return {
      type: 'POLYLINE',
      layer: getStr(fields, 8, '0'),
      closed: (flags & 1) === 1,
      vertices: []
    };
  }

  function parseEntity(type, fields) {
    const layer = getStr(fields, 8, '0');
    if (type === 'LINE') {
      return {
        type: 'LINE',
        layer: layer,
        x1: getNum(fields, 10, 0),
        y1: getNum(fields, 20, 0),
        x2: getNum(fields, 11, 0),
        y2: getNum(fields, 21, 0)
      };
    }
    if (type === 'CIRCLE') {
      const r = getNum(fields, 40, 0);
      if (r <= 0) return null;
      return {
        type: 'CIRCLE',
        layer: layer,
        cx: getNum(fields, 10, 0),
        cy: getNum(fields, 20, 0),
        r: r
      };
    }
    if (type === 'ARC') {
      const r = getNum(fields, 40, 0);
      if (r <= 0) return null;
      return {
        type: 'ARC',
        layer: layer,
        cx: getNum(fields, 10, 0),
        cy: getNum(fields, 20, 0),
        r: r,
        startAngle: getNum(fields, 50, 0),
        endAngle: getNum(fields, 51, 360)
      };
    }
    if (type === 'LWPOLYLINE') {
      const flags = parseInt(getStr(fields, 70, '0'), 10) || 0;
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
        layer: layer,
        closed: (flags & 1) === 1,
        vertices: vertices
      };
    }
    if (type === 'ELLIPSE') {
      return {
        type: 'ELLIPSE',
        layer: layer,
        cx: getNum(fields, 10, 0),
        cy: getNum(fields, 20, 0),
        mx: getNum(fields, 11, 1),
        my: getNum(fields, 21, 0),
        ratio: getNum(fields, 40, 1),
        startParam: getNum(fields, 41, 0),
        endParam: getNum(fields, 42, Math.PI * 2)
      };
    }
    if (type === 'SPLINE') {
      const flags = parseInt(getStr(fields, 70, '0'), 10) || 0;
      const degree = parseInt(getStr(fields, 71, '3'), 10) || 3;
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
        layer: layer,
        closed: (flags & 1) === 1,
        degree: degree,
        controlPoints: controlPoints,
        fitPoints: fitPoints,
        knots: knots
      };
    }
    return null;
  }

  // ---------- Geometry Sampling & Bulge Interpolation ----------
  function sampleBulgeSegment(p1, p2, bulge) {
    if (!bulge || Math.abs(bulge) < 1e-7) {
      return [p2];
    }
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const d = Math.hypot(dx, dy);
    if (d < 1e-9) return [p2];

    const theta = 4 * Math.atan(bulge);
    const halfD = d * 0.5;
    // Signed distance from chord midpoint to arc center along left unit normal (-dy/d, dx/d)
    const h = halfD * (1 - bulge * bulge) / (2 * bulge);
    const mx = (p1.x + p2.x) * 0.5;
    const my = (p1.y + p2.y) * 0.5;
    const cx = mx - (dy / d) * h;
    const cy = my + (dx / d) * h;
    const r = Math.hypot(p1.x - cx, p1.y - cy);
    const startA = Math.atan2(p1.y - cy, p1.x - cx);
    const steps = Math.max(8, Math.ceil(Math.abs(theta) / (Math.PI / 18)));
    const pts = [];
    for (let s = 1; s <= steps; s++) {
      const a = startA + (theta * s) / steps;
      pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
    }
    return pts;
  }

  function evaluateBSpline(ctrl, degree, knots, numSamples) {
    const n = ctrl.length;
    const p = Math.min(degree, n - 1);
    let K = knots;
    if (!K || K.length !== n + p + 1) {
      // Construct clamped uniform knot vector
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
      return {
        closed: false,
        layer: ent.layer,
        points: [
          { x: ent.x1 * s, y: ent.y1 * s },
          { x: ent.x2 * s, y: ent.y2 * s }
        ]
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
      return { closed: true, layer: ent.layer, points: pts, exactLength: 2 * Math.PI * r, exactArea: Math.PI * r * r };
    }
    if (ent.type === 'ARC') {
      const cx = ent.cx * s;
      const cy = ent.cy * s;
      const r = ent.r * s;
      let a0 = (ent.startAngle * Math.PI) / 180;
      let a1 = (ent.endAngle * Math.PI) / 180;
      while (a1 <= a0) a1 += Math.PI * 2;
      const sweep = a1 - a0;
      const segs = Math.max(8, Math.ceil(sweep / (Math.PI / 18)));
      const pts = [];
      for (let i = 0; i <= segs; i++) {
        const a = a0 + (sweep * i) / segs;
        pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
      }
      return { closed: false, layer: ent.layer, points: pts, exactLength: r * sweep };
    }
    if (ent.type === 'LWPOLYLINE' || ent.type === 'POLYLINE') {
      const verts = ent.vertices.map(function (v) {
        return { x: v.x * s, y: v.y * s, bulge: v.bulge || 0 };
      });
      const pts = [{ x: verts[0].x, y: verts[0].y }];
      const count = ent.closed ? verts.length : verts.length - 1;
      for (let i = 0; i < count; i++) {
        const v1 = verts[i];
        const v2 = verts[(i + 1) % verts.length];
        const segPts = sampleBulgeSegment(v1, v2, v1.bulge);
        for (let k = 0; k < segPts.length; k++) pts.push(segPts[k]);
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
      return { closed: closed, layer: ent.layer, points: pts };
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
      const full = Math.abs((t1 - t0) - Math.PI * 2) < 1e-3;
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
        const scaled = ent.controlPoints.map(function (pt) { return { x: pt.x * s, y: pt.y * s }; });
        pts = evaluateBSpline(scaled, ent.degree, ent.knots, Math.max(24, scaled.length * 8));
      } else {
        pts = ent.fitPoints.map(function (pt) { return { x: pt.x * s, y: pt.y * s }; });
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
      return { closed: closed, layer: ent.layer, points: pts };
    }
    return null;
  }

  // ---------- Loop Chaining, Shoelace Area & Nesting ----------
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

  function signedArea(pts) {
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
      const xi = poly[i].x, yi = poly[i].y;
      const xj = poly[j].x, yj = poly[j].y;
      const intersect = ((yi > pt.y) !== (yj > pt.y)) &&
        (pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-18) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function chainOpenSegments(openSegs, tol) {
    const used = new Array(openSegs.length).fill(false);
    const closedLoops = [];
    const remainingOpen = [];

    function dist(a, b) {
      return Math.hypot(a.x - b.x, a.y - b.y);
    }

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
            const prefix = seg.slice(0, seg.length - 1);
            chain = prefix.concat(chain);
            used[j] = true;
            extended = true;
            break;
          } else if (dist(head, sFirst) <= tol) {
            const prefix = seg.slice(1).reverse();
            chain = prefix.concat(chain);
            used[j] = true;
            extended = true;
            break;
          }
        }
      }

      if (chain.length >= 3 && dist(chain[0], chain[chain.length - 1]) <= tol) {
        chain.pop();
        closedLoops.push({ layer: layer, points: chain, closed: true });
      } else {
        remainingOpen.push({ layer: layer, points: chain, closed: false });
      }
    }

    return { closedLoops: closedLoops, openPaths: remainingOpen };
  }

  function analyzeGeometry(polylines) {
    const closedLoops = [];
    const openInputs = [];
    let totalCutLength = 0;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

    for (let i = 0; i < polylines.length; i++) {
      const pl = polylines[i];
      if (!pl || pl.points.length < 2) continue;
      for (let k = 0; k < pl.points.length; k++) {
        const pt = pl.points[k];
        if (pt.x < minX) minX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y > maxY) maxY = pt.y;
      }
      totalCutLength += pl.exactLength != null ? pl.exactLength : polylineLength(pl.points, pl.closed);
      if (pl.closed) {
        closedLoops.push(pl);
      } else {
        openInputs.push(pl);
      }
    }

    const chained = chainOpenSegments(openInputs, 0.05);
    const allLoops = closedLoops.concat(chained.closedLoops).map(function (loop) {
      const absArea = loop.exactArea != null ? loop.exactArea : Math.abs(signedArea(loop.points));
      let lMinX = Infinity, lMinY = Infinity, lMaxX = -Infinity, lMaxY = -Infinity;
      for (let i = 0; i < loop.points.length; i++) {
        const p = loop.points[i];
        if (p.x < lMinX) lMinX = p.x;
        if (p.y < lMinY) lMinY = p.y;
        if (p.x > lMaxX) lMaxX = p.x;
        if (p.y > lMaxY) lMaxY = p.y;
      }
      return {
        layer: loop.layer,
        points: loop.points,
        area: absArea,
        bbox: { minX: lMinX, minY: lMinY, maxX: lMaxX, maxY: lMaxY },
        depth: 0,
        kind: 'outer'
      };
    });

    // Sort descending by area so nesting checks are deterministic
    allLoops.sort(function (a, b) { return b.area - a.area; });

    let outerCount = 0;
    let holeCount = 0;
    let netAreaMm2 = 0;

    for (let i = 0; i < allLoops.length; i++) {
      const child = allLoops[i];
      // Use midpoint of first edge slightly nudged or vertex 0 for robust nesting test
      const testPt = child.points[0];
      let depth = 0;
      for (let j = 0; j < i; j++) {
        const parent = allLoops[j];
        if (parent.area <= child.area + 1e-6) continue;
        if (
          testPt.x < parent.bbox.minX || testPt.x > parent.bbox.maxX ||
          testPt.y < parent.bbox.minY || testPt.y > parent.bbox.maxY
        ) continue;
        if (pointInPolygon(testPt, parent.points)) {
          depth += 1;
        }
      }
      child.depth = depth;
      if (depth % 2 === 0) {
        child.kind = 'outer';
        outerCount += 1;
        netAreaMm2 += child.area;
      } else {
        child.kind = 'hole';
        holeCount += 1;
        netAreaMm2 -= child.area;
      }
    }

    if (!Number.isFinite(minX)) {
      minX = 0; minY = 0; maxX = 0; maxY = 0;
    }

    return {
      loops: allLoops,
      openPaths: chained.openPaths,
      outerCount: outerCount,
      holeCount: holeCount,
      openCount: chained.openPaths.length,
      netAreaMm2: Math.max(0, netAreaMm2),
      totalCutLength: totalCutLength,
      bbox: {
        minX: minX,
        minY: minY,
        maxX: maxX,
        maxY: maxY,
        width: maxX - minX,
        height: maxY - minY
      }
    };
  }

  // ---------- Application State & Canvas 2D Viewer ----------
  const state = {
    filename: '',
    parsed: null,
    polylines: [],
    layers: [],
    activeLayers: new Set(),
    analysis: null,
    showGrid: true,
    cam: { cx: 0, cy: 0, zoom: 1 },
    dragging: false,
    lastMouse: { x: 0, y: 0 }
  };

  let canvas, ctx;

  function resizeCanvas() {
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(300, Math.round(rect.width));
    const h = Math.max(300, Math.round(rect.height));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function fitCamera() {
    if (!canvas || !state.analysis) return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(300, rect.width);
    const h = Math.max(300, rect.height);
    const b = state.analysis.bbox;
    const bw = Math.max(1, b.width);
    const bh = Math.max(1, b.height);
    const pad = 0.78;
    state.cam.cx = (b.minX + b.maxX) * 0.5;
    state.cam.cy = (b.minY + b.maxY) * 0.5;
    state.cam.zoom = Math.min((w * pad) / bw, (h * pad) / bh);
    render();
  }

  function worldToScreen(wx, wy, w, h) {
    return {
      x: (wx - state.cam.cx) * state.cam.zoom + w * 0.5,
      y: h * 0.5 - (wy - state.cam.cy) * state.cam.zoom
    };
  }

  function render() {
    if (!canvas || !ctx) return;
    resizeCanvas();
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(300, rect.width);
    const h = Math.max(300, rect.height);

    ctx.fillStyle = '#07090e';
    ctx.fillRect(0, 0, w, h);

    if (state.showGrid) {
      drawGrid(w, h);
    }

    if (!state.analysis) return;

    // Subtle filled region for outer contours vs holes using even-odd fill rule
    if (state.analysis.loops.length > 0) {
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < state.analysis.loops.length; i++) {
        const pts = state.analysis.loops[i].points;
        if (pts.length < 3) continue;
        const p0 = worldToScreen(pts[0].x, pts[0].y, w, h);
        ctx.moveTo(p0.x, p0.y);
        for (let k = 1; k < pts.length; k++) {
          const pk = worldToScreen(pts[k].x, pts[k].y, w, h);
          ctx.lineTo(pk.x, pk.y);
        }
        ctx.closePath();
      }
      ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
      ctx.fill('evenodd');
      ctx.restore();
    }

    // Draw closed loops (outer = cyan #38bdf8, hole = emerald #34d399)
    for (let i = 0; i < state.analysis.loops.length; i++) {
      const loop = state.analysis.loops[i];
      const pts = loop.points;
      if (pts.length < 2) continue;
      ctx.beginPath();
      const p0 = worldToScreen(pts[0].x, pts[0].y, w, h);
      ctx.moveTo(p0.x, p0.y);
      for (let k = 1; k < pts.length; k++) {
        const pk = worldToScreen(pts[k].x, pts[k].y, w, h);
        ctx.lineTo(pk.x, pk.y);
      }
      ctx.closePath();
      ctx.strokeStyle = loop.kind === 'outer' ? '#38bdf8' : '#34d399';
      ctx.lineWidth = loop.kind === 'outer' ? 2.1 : 1.85;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }

    // Draw open paths (amber #fbbf24)
    for (let i = 0; i < state.analysis.openPaths.length; i++) {
      const pts = state.analysis.openPaths[i].points;
      if (pts.length < 2) continue;
      ctx.beginPath();
      const p0 = worldToScreen(pts[0].x, pts[0].y, w, h);
      ctx.moveTo(p0.x, p0.y);
      for (let k = 1; k < pts.length; k++) {
        const pk = worldToScreen(pts[k].x, pts[k].y, w, h);
        ctx.lineTo(pk.x, pk.y);
      }
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.0;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Highlight open endpoints with amber dots
      const pEnd = worldToScreen(pts[pts.length - 1].x, pts[pts.length - 1].y, w, h);
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(p0.x, p0.y, 3.2, 0, Math.PI * 2);
      ctx.arc(pEnd.x, pEnd.y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw subtle bounding box callout
    const b = state.analysis.bbox;
    if (b.width > 0 || b.height > 0) {
      const tl = worldToScreen(b.minX, b.maxY, w, h);
      const br = worldToScreen(b.maxX, b.minY, w, h);
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(154, 163, 184, 0.28)';
      ctx.lineWidth = 1;
      ctx.strokeRect(tl.x, tl.y, br.x - tl.x, br.y - tl.y);
      ctx.restore();

      ctx.font = '500 11px "JetBrains Mono", monospace';
      ctx.fillStyle = '#9aa3b8';
      ctx.textAlign = 'center';
      ctx.fillText(b.width.toFixed(2) + ' mm', (tl.x + br.x) * 0.5, tl.y - 8);
      ctx.save();
      ctx.translate(br.x + 14, (tl.y + br.y) * 0.5);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(b.height.toFixed(2) + ' mm', 0, 0);
      ctx.restore();
    }
  }

  function drawGrid(w, h) {
    const zoom = state.cam.zoom;
    if (zoom <= 0) return;
    // Choose nice metric grid spacing (1, 2, 5, 10, 20, 50, 100 mm)
    const targetPx = 44;
    const rawStep = targetPx / zoom;
    const pow10 = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const norm = rawStep / pow10;
    const step = (norm <= 1.5 ? 1 : norm <= 3.5 ? 2 : norm <= 7.5 ? 5 : 10) * pow10;

    const minWX = state.cam.cx - (w * 0.5) / zoom;
    const maxWX = state.cam.cx + (w * 0.5) / zoom;
    const minWY = state.cam.cy - (h * 0.5) / zoom;
    const maxWY = state.cam.cy + (h * 0.5) / zoom;

    const startX = Math.floor(minWX / step) * step;
    const startY = Math.floor(minWY / step) * step;

    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
    ctx.beginPath();
    for (let x = startX; x <= maxWX; x += step) {
      const sx = (x - state.cam.cx) * zoom + w * 0.5;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, h);
    }
    for (let y = startY; y <= maxWY; y += step) {
      const sy = h * 0.5 - (y - state.cam.cy) * zoom;
      ctx.moveTo(0, sy);
      ctx.lineTo(w, sy);
    }
    ctx.stroke();

    // Origin axes
    const orig = worldToScreen(0, 0, w, h);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.beginPath();
    ctx.moveTo(orig.x, 0);
    ctx.lineTo(orig.x, h);
    ctx.moveTo(0, orig.y);
    ctx.lineTo(w, orig.y);
    ctx.stroke();

    // Scale badge in bottom-left
    ctx.font = '500 11px "JetBrains Mono", monospace';
    ctx.fillStyle = '#677086';
    ctx.textAlign = 'left';
    ctx.fillText('Grid: ' + step + ' mm', 12, h - 12);
  }

  // ---------- UI Updates (100% textContent / createElement DOM API) ----------
  function renderLayerPills() {
    const container = document.getElementById('dxf-layers');
    if (!container) return;
    while (container.firstChild) container.removeChild(container.firstChild);

    state.layers.forEach(function (layerName, idx) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'layer-pill' + (state.activeLayers.has(layerName) ? ' active' : '');
      btn.setAttribute('aria-pressed', state.activeLayers.has(layerName) ? 'true' : 'false');

      const dot = document.createElement('span');
      dot.className = 'layer-dot';
      dot.style.background = LAYER_COLORS[idx % LAYER_COLORS.length];

      const label = document.createElement('span');
      label.textContent = layerName;

      btn.appendChild(dot);
      btn.appendChild(label);
      btn.addEventListener('click', function () {
        if (state.activeLayers.has(layerName)) {
          state.activeLayers.delete(layerName);
        } else {
          state.activeLayers.add(layerName);
        }
        renderLayerPills();
        recomputeActive();
      });
      container.appendChild(btn);
    });
  }

  function formatCutTime(minutes) {
    if (!Number.isFinite(minutes) || minutes <= 0) return '0 s';
    const totalSec = Math.round(minutes * 60);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    if (m === 0) return s + ' s';
    return m + 'm ' + String(s).padStart(2, '0') + 's';
  }

  function updateMetrics() {
    const a = state.analysis;
    if (!a) return;
    const areaCm2 = a.netAreaMm2 / 100;
    const feedEl = document.getElementById('dxf-feed');
    const feed = Math.max(10, parseFloat(feedEl && feedEl.value) || 600);
    const cutMinutes = a.totalCutLength / feed;

    const areaEl = document.getElementById('dxf-area');
    const areaSub = document.getElementById('dxf-area-sub');
    const holesEl = document.getElementById('dxf-holes');
    const holesSub = document.getElementById('dxf-holes-sub');
    const bboxEl = document.getElementById('dxf-bbox');
    const unitsSub = document.getElementById('dxf-units-sub');
    const cutLenEl = document.getElementById('dxf-cut-length');
    const cutTimeEl = document.getElementById('dxf-cut-time');
    const cutTimeSub = document.getElementById('dxf-cut-time-sub');
    const entEl = document.getElementById('dxf-entities');
    const openSub = document.getElementById('dxf-open-sub');

    areaEl.textContent = a.netAreaMm2.toLocaleString('en-US', { maximumFractionDigits: 1 }) + ' mm²';
    areaSub.textContent = areaCm2.toFixed(2) + ' cm² net material area';

    holesEl.textContent = a.outerCount + ' Outer · ' + a.holeCount + ' Holes';
    holesSub.textContent = a.openCount > 0 ? (a.openCount + ' open path(s) flagged in amber') : 'All contours watertight closed';

    bboxEl.textContent = a.bbox.width.toFixed(2) + ' × ' + a.bbox.height.toFixed(2) + ' mm';
    unitsSub.textContent = state.parsed ? state.parsed.unitInfo.name : 'Millimeters (mm)';

    cutLenEl.textContent = a.totalCutLength.toLocaleString('en-US', { maximumFractionDigits: 1 }) + ' mm';

    cutTimeEl.textContent = formatCutTime(cutMinutes);
    cutTimeSub.textContent = cutMinutes.toFixed(2) + ' min at ' + feed.toLocaleString('en-US') + ' mm/min';

    const activeCount = state.polylines.filter(function (p) { return state.activeLayers.has(p.layer); }).length;
    entEl.textContent = activeCount + ' Entities · ' + a.openCount + ' Open';
    openSub.textContent = a.openCount === 0 ? 'Ready for kerf compensation' : 'Close amber paths before laser CAM';
  }

  function recomputeActive() {
    const filtered = state.polylines.filter(function (p) {
      return state.activeLayers.has(p.layer);
    });
    state.analysis = analyzeGeometry(filtered);
    updateMetrics();
    render();
  }

  function loadDXFText(filename, text) {
    const parsed = parseDXF(text);
    const scale = parsed.unitInfo.scale;
    const polylines = [];
    const layerSet = new Set();

    for (let i = 0; i < parsed.entities.length; i++) {
      const pl = entityToPolyline(parsed.entities[i], scale);
      if (pl) {
        polylines.push(pl);
        layerSet.add(pl.layer);
      }
    }

    state.filename = filename;
    state.parsed = parsed;
    state.polylines = polylines;
    state.layers = Array.from(layerSet);
    state.activeLayers = new Set(state.layers);

    const fileLabel = document.getElementById('dxf-file-label');
    if (fileLabel) fileLabel.textContent = filename + ' (' + polylines.length + ' entities)';

    renderLayerPills();
    recomputeActive();
    fitCamera();

    const status = document.getElementById('dxf-status');
    if (status) status.textContent = polylines.length > 0 ? 'Parsed locally ✓' : 'No supported entities found';
  }

  function setSampleActive(btnId) {
    ['sample-arm', 'sample-nema23', 'sample-panel'].forEach(function (id) {
      const el = document.getElementById(id);
      if (!el) return;
      el.classList.toggle('btn-accent', id === btnId);
      el.classList.toggle('btn-ghost', id !== btnId);
    });
  }

  function buildJsonReport() {
    if (!state.analysis) return '{}';
    const feedEl = document.getElementById('dxf-feed');
    const feed = Math.max(10, parseFloat(feedEl && feedEl.value) || 600);
    const a = state.analysis;
    return JSON.stringify({
      tool: 'ZeroPart DXF Inspector',
      file: state.filename,
      units: state.parsed ? state.parsed.unitInfo.name : 'mm',
      bounding_box_mm: {
        width: Number(a.bbox.width.toFixed(3)),
        height: Number(a.bbox.height.toFixed(3))
      },
      net_area_mm2: Number(a.netAreaMm2.toFixed(2)),
      net_area_cm2: Number((a.netAreaMm2 / 100).toFixed(4)),
      outer_contours: a.outerCount,
      inner_holes: a.holeCount,
      open_paths: a.openCount,
      entity_count: state.polylines.filter(function (p) { return state.activeLayers.has(p.layer); }).length,
      total_cut_path_mm: Number(a.totalCutLength.toFixed(2)),
      feed_rate_mm_min: feed,
      estimated_cut_time_min: Number((a.totalCutLength / feed).toFixed(3)),
      active_layers: Array.from(state.activeLayers)
    }, null, 2);
  }

  // ---------- Event Wiring ----------
  function init() {
    canvas = document.getElementById('dxf-canvas');
    if (!canvas) return;
    ctx = canvas.getContext('2d');

    // Pointer pan & wheel zoom
    canvas.addEventListener('pointerdown', function (e) {
      state.dragging = true;
      state.lastMouse = { x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!state.dragging) return;
      const dx = e.clientX - state.lastMouse.x;
      const dy = e.clientY - state.lastMouse.y;
      state.lastMouse = { x: e.clientX, y: e.clientY };
      state.cam.cx -= dx / state.cam.zoom;
      state.cam.cy += dy / state.cam.zoom;
      render();
    });
    canvas.addEventListener('pointerup', function () { state.dragging = false; });
    canvas.addEventListener('pointercancel', function () { state.dragging = false; });

    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      state.cam.zoom = Math.max(0.02, Math.min(500, state.cam.zoom * factor));
      render();
    }, { passive: false });

    document.getElementById('dxf-zoom-in').addEventListener('click', function () {
      state.cam.zoom = Math.min(500, state.cam.zoom * 1.25);
      render();
    });
    document.getElementById('dxf-zoom-out').addEventListener('click', function () {
      state.cam.zoom = Math.max(0.02, state.cam.zoom / 1.25);
      render();
    });
    document.getElementById('dxf-zoom-fit').addEventListener('click', fitCamera);

    const gridBtn = document.getElementById('dxf-grid-toggle');
    gridBtn.addEventListener('click', function () {
      state.showGrid = !state.showGrid;
      gridBtn.textContent = state.showGrid ? 'Grid: On' : 'Grid: Off';
      gridBtn.setAttribute('aria-pressed', state.showGrid ? 'true' : 'false');
      gridBtn.classList.toggle('btn-accent', state.showGrid);
      gridBtn.classList.toggle('btn-ghost', !state.showGrid);
      render();
    });

    // Feed rate input
    document.getElementById('dxf-feed').addEventListener('input', updateMetrics);

    // File upload & drag-drop
    const fileInput = document.getElementById('dxf-file-input');
    const dropzone = document.getElementById('dxf-dropzone');

    function handleFile(file) {
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function () {
        setSampleActive('');
        loadDXFText(file.name, String(reader.result || ''));
      };
      reader.readAsText(file);
    }

    fileInput.addEventListener('change', function () {
      if (fileInput.files && fileInput.files[0]) handleFile(fileInput.files[0]);
    });

    dropzone.addEventListener('dragover', function (e) {
      e.preventDefault();
      dropzone.classList.add('dragover');
    });
    dropzone.addEventListener('dragleave', function () {
      dropzone.classList.remove('dragover');
    });
    dropzone.addEventListener('drop', function (e) {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
        handleFile(e.dataTransfer.files[0]);
      }
    });

    // Sample buttons
    document.getElementById('sample-arm').addEventListener('click', function () {
      setSampleActive('sample-arm');
      loadDXFText('5-inch-carbon-drone-arm.dxf', buildSampleDroneArm());
    });
    document.getElementById('sample-nema23').addEventListener('click', function () {
      setSampleActive('sample-nema23');
      loadDXFText('nema23-motor-mount-plate.dxf', buildSampleNema23());
    });
    document.getElementById('sample-panel').addEventListener('click', function () {
      setSampleActive('sample-panel');
      loadDXFText('cnc-enclosure-front-panel.dxf', buildSamplePanel());
    });

    // Copy JSON report
    const copyBtn = document.getElementById('dxf-copy-json');
    copyBtn.addEventListener('click', function () {
      const json = buildJsonReport();
      const orig = copyBtn.textContent;
      function done() {
        copyBtn.textContent = 'Copied JSON ✓';
        setTimeout(function () { copyBtn.textContent = orig; }, 1600);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(json).then(done).catch(function () {
          fallbackCopy(json);
          done();
        });
      } else {
        fallbackCopy(json);
        done();
      }
    });

    window.addEventListener('resize', render);

    // Auto-load Sample 1 on page load
    setSampleActive('sample-arm');
    loadDXFText('5-inch-carbon-drone-arm.dxf', buildSampleDroneArm());
  }

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (_) {}
    document.body.removeChild(ta);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
