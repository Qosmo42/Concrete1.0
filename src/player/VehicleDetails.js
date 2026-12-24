import * as THREE from 'three';

// Small metalwork made once, in the coordinates of the part that carries it.
// No new objects in the scene. Keep the colours when passing this geometry
// through mergeWithVertexColors (don't supply an overriding entry.color).
export class Relief {
  constructor() {
    this.xyz = [];
    this.rgb = [];
    this.index = [];
    this.tint = new THREE.Color();
  }

  vertex(x, y, z, color, gain = 1) {
    const c = this.tint.set(color);
    this.rgb.push(c.r * gain, c.g * gain, c.b * gain);
    return this.xyz.push(x, y, z) / 3 - 1;
  }

  // Convex stamped plates. normalAxis is signed, e.g. -3 for the back of a car.
  face(points, color, normalAxis = 0, gains) {
    const start = this.xyz.length / 3;
    for (let i = 0; i < points.length; i++) {
      const [x, y, z] = points[i];
      this.vertex(x, y, z, color, gains?.[i] ?? 1);
    }
    let reverse = false;
    if (normalAxis) {
      const a = Math.abs(normalAxis) % 3,
        b = (a + 1) % 3;
      const [p, q, r] = points;
      reverse = ((q[a] - p[a]) * (r[b] - p[b]) - (q[b] - p[b]) * (r[a] - p[a])) * normalAxis < 0;
    }
    for (let i = start + 1; i < start + points.length - 1; i++) {
      if (reverse) this.index.push(start, i + 1, i);
      else this.index.push(start, i, i + 1);
    }
  }

  // A circular turned section, with independent outer and inside radii.
  // Each tuple holds [radius, distance along the outward normal, colour].
  turn(axis, x, y, z, rings, n = 12, phase = 0, oval = 1) {
    const sign = Math.sign(axis),
      dir = Math.abs(axis);
    const first = this.xyz.length / 3;
    for (let i = 0; i < n; ++i) {
      const a = phase + (i * 2 * Math.PI) / n;
      const u = Math.cos(a),
        v = Math.sin(a);
      for (const [r, d, c] of rings) {
        if (dir === 1) this.vertex(x + sign * d, y + r * u, z + oval * r * v, c);
        else if (dir === 2) this.vertex(x + oval * r * v, y + sign * d, z + r * u, c);
        else this.vertex(x + r * u, y + oval * r * v, z + sign * d, c);
      }
    }
    for (let i = 0; i < n; i++) {
      let p = first + i * rings.length,
        q = first + ((i + 1) % n) * rings.length;
      for (let j = 0; j < rings.length - 1; j++, p++, q++) {
        if (rings[j][0] !== 0) {
          if (sign > 0) this.index.push(p, q, p + 1);
          else this.index.push(p, p + 1, q);
        }
        if (rings[j + 1][0] !== 0) {
          if (sign > 0) this.index.push(q, q + 1, p + 1);
          else this.index.push(q, p + 1, q + 1);
        }
      }
    }
  }

  // Close the upper wheel well without protruding below the tyre at rest.
  wheelWell(side, x, y, z, r, color = 0x1b2026) {
    const border = [[side * x, y * 0.58, z - r]];
    for (let i = 0; i <= 10; i++) {
      const a = (i * Math.PI) / 10;
      border.push([side * x, y + r * Math.sin(a), z - r * Math.cos(a)]);
    }
    border.push([side * x, y * 0.58, z + r]);
    this.face(border, color, side);
  }

  // A narrow inset or highlight following a 3D panel crease.
  strip(points, offset, color, axis) {
    const shifted = points.map(([x, y, z]) => [x + offset[0], y + offset[1], z + offset[2]]);
    for (let i = 1; i < points.length; i++)
      this.face([points[i - 1], points[i], shifted[i], shifted[i - 1]], color, axis, [1, 1, 0.64, 0.64]);
  }

  outline(x, y, z, w, h, corner) {
    const a = w / 2,
      b = h / 2,
      d = Math.min(corner, a * 0.93, b * 0.93);
    return [
      [-a + d, b],
      [a - d, b],
      [a, b - d],
      [a, -b + d],
      [a - d, -b],
      [-a + d, -b],
      [-a, -b + d],
      [-a, b - d],
    ].map(([u, v]) => [x + u, y + v, z]);
  }

  // Clipped-corner front or rear lamp, vent or badge.
  bezel(x, y, z, w, h, corner, color, sign = 1) {
    this.face(this.outline(x, y, z, w, h, corner), color, sign * 3, [1.14, 1.14, 1, 0.75, 0.62, 0.62, 0.75, 1]);
  }

  // Bevel around an opening. Interior stays free for a live lamp or plate.
  surround(x, y, z, w, h, corner, border, depth, color, sign = 1) {
    const outer = this.outline(x, y, z, w, h, corner);
    const inner = this.outline(
      x,
      y,
      z + depth * sign,
      w - border * 2,
      h - border * 2,
      Math.max(0.002, corner - border * 0.52),
    );
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8;
      const edge = i === 0 ? 1.21 : i === 4 ? 0.58 : 0.86;
      this.face([outer[i], outer[j], inner[j], inner[i]], color, sign * 3, [edge, edge, edge * 0.69, edge * 0.69]);
    }
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.xyz, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.rgb, 3));
    g.setIndex(this.index);
    g.computeVertexNormals();
    return g;
  }
}

// Axis X, Y up, Z forward. Both sides are visible on bikes. A car only
// needs an inboard rubber back, and mirrors the same wheel on the other side.
export function roadWheel(
  radius,
  width,
  {
    bike = false,
    compact = false,
    spokes = 6,
    rim = 0xaab4bc,
    edge = 0xe5ebed,
    inset = 0x252d38,
    cap = 0x38404f,
    spoke = 0.12,
    twist = 0,
    split = false,
    plate = false,
    rotor = true,
    pinstripe = 0,
    whitewall = 0,
    n = bike ? 16 : 18,
    center = 0.17,
    dish = 0.76,
    studs = 5,
    tire = 0x21242a,
    hubRadius = 0.075,
  } = {},
) {
  const g = new Relief(),
    r = radius,
    w = width / 2;
  // One continuous curved tyre with an open centre and a bead shadow.
  const lip = r * dish;
  const sidewall = [
    [r, w * 0.52, tire],
    [r * 0.965, w * 0.91, 0x30343c],
    [r * 0.886, w, 0x202329],
    [lip + 0.004, w * 0.94, 0x171b23],
  ];
  if (compact) sidewall.splice(1, 1);
  g.turn(
    1,
    0,
    0,
    0,
    [
      ...(bike
        ? sidewall
            .slice()
            .reverse()
            .map(([a, b, c]) => [a, -b, c])
        : [
            [0, -w * 0.84, 0x15181c],
            [r * 0.92, -w * 0.84, tire],
            [r, -w * 0.62, tire],
          ]),
      ...sidewall,
    ],
    n,
  );
  for (const s of bike ? [1, -1] : [1]) {
    const ring = (data, segments = n) => g.turn(s, 0, 0, 0, data, segments);
    if (compact)
      ring([
        [lip + 0.005, w * 0.935, 0x5f6c78],
        [lip - 0.009, w * 0.97, edge],
        [lip - 0.016, w * 0.51, inset],
      ]);
    else
      ring([
        [lip + 0.005, w * 0.935, 0x47515b],
        [lip - 0.004, w * 0.98, edge],
        [lip - 0.019, w * 0.92, rim],
        [lip - 0.02, w * 0.38, inset],
      ]);
    if (whitewall)
      ring([
        [r * 0.9, w * 0.965, whitewall],
        [r * 0.825, w * 0.976, whitewall],
      ]);
    if (pinstripe)
      ring([
        [lip + 0.002, w * 0.998, pinstripe],
        [lip - 0.006, w * 1.01, pinstripe],
      ]);
    if (rotor && (!compact || s === 1 || rotor === 'both')) {
      const depth = bike ? w + 0.003 : w * 0.52,
        disc = r * (bike ? 0.49 : 0.55);
      ring(
        [
          [disc, depth, 0x515965],
          [disc * 0.87, depth + 0.001, 0xb7bab8],
          [disc * 0.66, depth, 0x697079],
        ],
        bike ? 14 : 12,
      );
      for (let i = 0; i < 8; i++) {
        const ang = (i * Math.PI) / 4;
        const point = (rad, delta) => [
          s * (depth + 0.0018),
          disc * rad * Math.cos(ang + delta),
          disc * rad * Math.sin(ang + delta),
        ];
        g.face([point(0.94, 0), point(0.94, 0.108), point(0.78, 0.23), point(0.78, 0.09)], 0x282d35, s);
        if (bike && !compact)
          g.face([point(0.75, 0.29), point(0.75, 0.53), point(0.29, 0.68), point(0.29, 0.32)], 0x454c56, s);
      }
    }
    if (plate)
      ring(
        [
          [lip - 0.014, w * 0.76, rim],
          [r * center, w * 0.86, inset],
        ],
        n,
      );
    const R = r * center;
    for (let i = 0; i < spokes; i++) {
      const a = (i * 2 * Math.PI) / spokes;
      const point = (rr, off, d) => [s * w * d, rr * Math.cos(a + off), rr * Math.sin(a + off)];
      for (const t of split ? [-1, 1] : [0]) {
        const b = twist + t * 0.115;
        const p0 = point(0.86 * R, t * 0.14 - spoke * 1.95, 0.87),
          p1 = point(0.86 * R, t * 0.14 + spoke * 1.95, 0.87);
        const p2 = point(lip - 0.012, b + spoke * 0.65, 0.88),
          p3 = point(lip - 0.012, b - spoke * 0.65, 0.88);
        const p4 = point(lip - 0.012, b - spoke * 0.79, 0.57),
          p5 = point(R, t * 0.14 - spoke * 2.15, 0.58);
        g.face([p0, p1, p2, p3], rim, s, [0.54, 0.86, 1.3, 0.91]);
        g.face([p0, p3, p4, p5], inset, s);
        if (!split && !compact)
          g.face(
            [p1, point(R, t * 0.14 + spoke * 1.4, 0.886), point(lip - 0.014, b + spoke * 0.47, 0.899), p2],
            edge,
            s,
          );
      }
    }
    ring(
      [
        [R, w * 0.84, inset],
        [R * 0.82, w * 0.944, rim],
        [0, w * 0.96, cap],
      ],
      10,
    );
    if (!compact)
      ring(
        [
          [r * hubRadius, w * 0.97, edge],
          [r * hubRadius * 0.77, w * 1.008, cap],
          [0, w * 1.011, cap],
        ],
        8,
      );
    for (let i = 0; i < studs; i++) {
      const a = ((i + 0.5) * Math.PI * 2) / studs;
      g.turn(
        s,
        s * w * 0.973,
        R * 0.68 * Math.cos(a),
        R * 0.68 * Math.sin(a),
        [
          [r * 0.025, 0, 0x222933],
          [0, 0.002, edge],
        ],
        5,
      );
    }
  }
  return g.geometry();
}

// A pressed cushion / cover. Two bands and a flat inset face take the place
// of uniform bevel subdivisions on the invisible bottom of each small part.
export function pressedBox(w, h, d, cut) {
  const half = [w * 0.5, h * 0.5, d * 0.5];
  const axis = half.indexOf(Math.min(...half)),
    a = (axis + 1) % 3,
    b = (axis + 2) % 3;
  const bevel = Math.min(cut, half[axis] * 0.86);
  const xyz = [],
    idx = [];
  for (const [at, inset] of [
    [-half[axis], bevel],
    [-half[axis] + bevel, 0],
    [half[axis] - bevel, 0],
    [half[axis], bevel],
  ]) {
    const u = half[a] - inset,
      v = half[b] - inset,
      r = Math.min(bevel * 1.36, u * 0.62, v * 0.62);
    for (const [x, y] of [
      [u - r, v],
      [-u + r, v],
      [-u, v - r],
      [-u, -v + r],
      [-u + r, -v],
      [u - r, -v],
      [u, -v + r],
      [u, v - r],
    ]) {
      const p = [0, 0, 0];
      p[a] = x;
      p[b] = y;
      p[axis] = at;
      xyz.push(...p);
    }
  }
  for (let i = 0; i < 8; i++)
    for (let k = 0; k < 24; k += 8) {
      const p = i + k,
        q = ((i + 1) % 8) + k;
      idx.push(p, q, p + 8, q, q + 8, p + 8);
    }
  // Separate normals on the broad faces keep the sides free of diagonals.
  xyz.push(...xyz.slice(0, 24), ...xyz.slice(72, 96));
  for (let i = 1; i < 7; i++) idx.push(32, 33 + i, 32 + i, 40, 40 + i, 41 + i);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Gently darken a lower sill without changing its hue. Baked while assembling
// the shared prototype, so the tint works with vertex colours and instancing.
export function shadeFromSill(geometry, bottom, shoulder, gain = 0.46) {
  const { position, color } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const t = THREE.MathUtils.clamp((position.getY(i) - bottom) / (shoulder - bottom), 0, 1);
    const scale = gain + (1 - gain) * t;
    color.setXYZ(i, scale * color.getX(i), scale * color.getY(i), scale * color.getZ(i));
  }
  return geometry;
}

// A low-poly hub for a distant vehicle. Use the same radius, width and axle
// as the close-up. The coloured hub and sidewall remain readable in motion.
export function distantWheel(r, width, hub = 0x989fa6, { bike = false, segments = 12, cap = 0x303640 } = {}) {
  const g = new Relief(),
    d = width / 2;
  const profile = [
    [0, -d, 0x191c23],
    [r * 0.93, -d, 0x191c23],
    [r, 0, 0x292d32],
    [r * 0.93, d, 0x25282f],
    [r * 0.67, d, 0x151822],
    [r * 0.62, d, hub],
    [0, d + 0.001, cap],
  ];
  if (bike)
    profile.splice(
      0,
      2,
      [0, -d - 0.001, cap],
      [r * 0.62, -d, hub],
      [r * 0.67, -d, 0x151822],
      [r * 0.93, -d, 0x25282f],
    );
  g.turn(1, 0, 0, 0, profile, segments);
  return g.geometry();
}

// Stationary medium-distance wheels for the four box-bodied vehicles.
// Eight-sided tyres keep the old cylinder budget, including a visible hub.
export function distantAxles({ wheelR: r, track }, axles, width, tyre, hub) {
  const g = new Relief(),
    d = width * 0.5;
  for (const side of [-1, 1])
    for (const z of axles) {
      g.turn(
        side,
        side * track * 0.5,
        r,
        z,
        [
          [0, -d, tyre],
          [r, -d, tyre],
          [r, d, tyre],
          [r * 0.637, d, 0x171b22],
          [0, d + 0.004, hub],
        ],
        8,
      );
    }
  return g;
}

// Four-sided windscreen or hatch, described by half width / height / depth
// at the sill and header. Seal follows the actual rake without new materials.
export function windowSeal(g, [a, b, c], [d, e, f], sign = 1, { wiper = true, demister = sign < 0 } = {}) {
  const p = (u, t, off = 0.004) => [u * (a + (d - a) * t), b + (e - b) * t, c + (f - c) * t + sign * off];
  const band = (u, t, v, r, color) => g.face([p(u, t), p(v, t), p(v, r), p(u, r)], color, sign * 3);
  band(-1, -0.009, 1, 0.058, 0x1d2632);
  band(-1, 0.953, 1, 1.009, 0x202933);
  for (const side of [-1, 1]) band(side * 0.951, 0.049, side * 1.012, 0.959, 0x212c35);
  if (wiper)
    g.strip(
      [p(-0.418, 0.042, 0.011), p(0.136, 0.119, 0.011), p(0.591, 0.108, 0.012)],
      [0, 0.014, sign * 0.002],
      0x141920,
      sign * 3,
    );
  if (demister) for (let j = 1; j <= 7; j++) band(-0.93, j * 0.112, 0.93, j * 0.112 + 0.006, 0x786c67);
}

// Painted steel wheel with recessed cooling holes on delivery vehicles.
export function steelWheel(r, width, rim, cap, slots = 6) {
  const holes = new Relief(),
    half = width * 0.5;
  for (let j = 0; j < slots; j++) {
    const a = (j * Math.PI * 2) / slots;
    holes.turn(
      1,
      half * 0.884,
      r * 0.448 * Math.cos(a),
      r * 0.448 * Math.sin(a),
      [
        [r * 0.078, 0, 0x687678],
        [0, 0.001, 0x151c25],
      ],
      7,
    );
  }
  return [
    {
      geo: roadWheel(r, width, {
        compact: true,
        rim,
        edge: 0xd4d8d1,
        inset: 0x626970,
        cap,
        plate: true,
        rotor: false,
        spokes: 0,
        center: 0.246,
        studs: 5,
        dish: 0.665,
        n: 16,
      }),
    },
    { geo: holes.geometry() },
  ];
}
