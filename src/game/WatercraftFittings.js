import * as THREE from 'three';
import { Relief } from '../player/VehicleDetails.js';

// All dimensions in local boat coordinates. The fittings join the existing
// prototype batches. No per-boat meshes, textures or render-time updates.
function append(parts, relief, nearOnly = true) {
  parts.push({ geo: relief.geometry(), disposeSource: true, nearOnly });
}

// Clip teak planking to the inside of the sheer instead of a rectangle.
// Keep the UV spacing in metres so grain and caulking never fan out.
export function fittedTeak(parts, stations, widthScale, lengthScale) {
  const xyz = [],
    uv = [],
    indices = [];
  const start = stations[0][0];
  for (let i = 0; i < stations.length; i++) {
    const [z, half, y] = stations[i];
    for (const side of [-1, 1]) {
      xyz.push(side * half, y, z);
      uv.push((side * half + stations[0][1]) * widthScale, (z - start) * lengthScale);
    }
    const k = i * 2;
    if (i) indices.push(k - 2, k, k - 1, k - 1, k, k + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  parts.push({ geo, keepUv: true, disposeSource: true });
}

// Recessed hatches with flush gaskets, handles, captive fasteners and a
// textured traction strip. This follows the existing rocker on each side.
export function finishFoil(body, glow, stations) {
  const t = new Relief(),
    led = new Relief();
  for (const s of [-1, 1]) {
    const xy = (x, y, z) => [s * x, y, z];
    const border = stations.slice(1, -1).map(([z, w, , yt, rk]) => xy(0.835 * w, yt + rk + 0.026, z));
    t.strip(border, [-0.016 * s, 0.001, 0], 0x223546, 2);
    t.strip(border, [-0.004 * s, 0.002, 0], 0x89cabe, 2);
    for (const [z, wide, y] of [
      [-0.78, 0.244, 0.214],
      [-0.58, 0.28, 0.223],
      [-0.38, 0.302, 0.225],
    ]) {
      t.strip([xy(0.038, y + 0.009, z), xy(wide, y, z + 0.076)], [0, 0, -0.022], 0x334450, 2);
    }
    t.strip(
      [xy(0.041, 0.254, 0.079), xy(0.125, 0.254, 0.117), xy(0.125, 0.254, 0.396)],
      [s * 0.009, 0, -0.007],
      0x466473,
      2,
    );
    for (const z of [0.027, 0.49]) {
      t.turn(
        2,
        0.137 * s,
        0.257,
        z,
        [
          [0.017, 0, 0x4a525b],
          [0.012, 0.002, 0xb8c3bd],
          [0, 0.003, 0x27323e],
        ],
        8,
      );
    }
    t.strip(
      [xy(0.034, 0.248, 0.689), xy(0.114, 0.26, 0.72), xy(0.119, 0.287, 0.859)],
      [-s * 0.027, 0.003, 0.006],
      0x304556,
      2,
    );
    t.strip([xy(0.095, 0.279, 0.798), xy(0.174, 0.29, 0.85)], [-s * 0.016, 0.003, 0.031], 0xd8f542, 2);
    t.strip(
      [xy(0.026, 0.014, -0.092), xy(0.027, -0.334, -0.121), xy(0.022, -0.559, -0.171)],
      [0, 0, -0.032],
      0x34787d,
      s,
    );
    t.strip([xy(0.027, -0.154, -0.113), xy(0.026, -0.249, -0.121)], [0, 0, -0.04], 0xb1e636, s);
    for (let i = 0; i < 3; i++)
      t.strip(
        [xy(0.028, -0.279 - i * 0.036, -0.132), xy(0.027, -0.288 - i * 0.036, -0.132)],
        [0, 0, -0.037],
        0xd4dcd2,
        s,
      );
  }
  t.strip(
    [
      [-0.119, 0.253, 0.399],
      [0.119, 0.253, 0.399],
    ],
    [0, 0, 0.078],
    0x080e16,
    2,
  );
  for (let k = 0; k < 5; k++)
    t.strip(
      [
        [-0.068, 0.253, 0.141 + k * 0.041],
        [0.068, 0.253, 0.141 + k * 0.041],
      ],
      [0, 0, 0.013],
      0x465768,
      2,
    );
  // Internal intake ring. The jet outlet stays hollow.
  t.turn(
    -3,
    0,
    -0.62,
    -0.614,
    [
      [0.088, 0, 0x151d29],
      [0.074, 0.006, 0x88999c],
      [0.067, -0.004, 0x283748],
      [0.055, -0.064, 0x0c141a],
    ],
    14,
  );
  led.bezel(0, 0.171, -1.19, 0.167, 0.01, 0.004, 0xff4547, -1);
  append(body, t);
  append(glow, led);
}

export function finishJetski(body, steer, glow, stations) {
  const trim = new Relief(),
    controls = new Relief(),
    led = new Relief();
  for (const s of [-1, 1]) {
    const p = (x, y, z) => [x * s, y, z];
    // Inset vent follows the changing slope of the cowl, with a raised rim.
    const path = stations.slice(1, -1).map(([z, w, , yt]) => p(w * 0.44, yt + 0.028, z));
    trim.strip(path, [-s * 0.066, 0.006, 0], 0x252f37, 2);
    trim.strip(path, [-s * 0.011, 0.008, 0], 0xb6c1c5, 2);
    for (let k = 0; k < 5; k++) {
      const z = 0.835 + 0.071 * k,
        y = 0.921 - (z - 0.835) * 0.316,
        x = 0.18 - (z - 0.835) * 0.097;
      trim.strip([p(x - 0.055, y, z), p(x, y, z + 0.019)], [0, -0.004, 0.019], 0x4e5965, 2);
    }
    trim.face(
      [p(0.599, 0.534, -0.646), p(0.599, 0.61, -0.384), p(0.599, 0.728, 0.186), p(0.599, 0.558, 0.029)],
      0x263346,
      s,
    );
    trim.strip([p(0.601, 0.553, -0.651), p(0.601, 0.599, -0.37), p(0.601, 0.708, 0.21)], [0, 0.018, 0], 0xf23f46, s);
    trim.strip([p(0.602, 0.682, 0.236), p(0.602, 0.728, 0.304)], [0, 0.014, -0.033], 0xdfef47, s);
    trim.bezel(s * 0.58, 0.93, 0.532, 0.119, 0.057, 0.015, 0x242733, -1);
    trim.bezel(s * 0.58, 0.93, 0.529, 0.1, 0.041, 0.01, 0x99bbc7, -1);
    // Upholstery piping and toe pads.
    for (const [z, half, y] of [
      [-0.059, 0.137, 0.734],
      [-0.777, 0.143, 0.744],
    ]) {
      trim.strip([p(half, y, z - 0.249), p(half, y, z + 0.239)], [-0.012 * s, 0, 0], 0xc1383c, 2);
      for (let j = -2; j <= 2; j++)
        trim.strip(
          [p(0.016, y + 0.001, z + 0.078 * j), p(0.111, y + 0.001, z + 0.078 * j + 0.031)],
          [0, 0, 0.007],
          0x47515a,
          2,
        );
    }
    trim.strip(
      [p(0.322, 0.459, -1.053), p(0.317, 0.503, -0.237), p(0.331, 0.546, 0.151)],
      [0.116 * s, -0.006, 0],
      0x262e37,
      2,
    );
    for (let j = 0; j < 6; j++) {
      const x = 0.458 - 0.025 * j;
      trim.strip([p(x, 0.44, -1.596), p(x - 0.026, 0.44, -1.366)], [-s * 0.014, 0, 0], 0x4f5961, 2);
    }
    trim.turn(
      -3,
      s * 0.26,
      0.22,
      -1.771,
      [
        [0.035, 0, 0xbec7cb],
        [0.025, 0.004, 0x17202e],
        [0, 0.004, 0x161b28],
      ],
      9,
    );
    controls.turn(
      s,
      s * 0.464,
      0.045,
      -0.15,
      [
        [0.034, 0, 0x56606c],
        [0.021, 0.003, 0x222731],
        [0, 0.006, 0xbfc7bd],
      ],
      10,
    );
    controls.turn(
      2,
      s * 0.276,
      0.079,
      -0.069,
      [
        [0.023, 0, 0x111a23],
        [0, 0.004, s > 0 ? 0xf64b39 : 0x48cdaa],
      ],
      8,
    );
    led.bezel(s * 0.406, 0.339, -1.737, 0.167, 0.037, 0.017, 0xfc4144, -1);
    trim.surround(s * 0.406, 0.339, -1.733, 0.194, 0.061, 0.019, 0.014, 0.001, 0x251e25, -1);
  }
  trim.turn(
    -3,
    0,
    0.18,
    -1.912,
    [
      [0.094, 0, 0x687988],
      [0.079, 0.003, 0x90a2a7],
      [0.073, -0.006, 0x364451],
      [0.062, -0.077, 0x172534],
    ],
    14,
  );
  trim.turn(
    -3,
    0,
    0.18,
    -1.866,
    [
      [0.026, 0, 0x52616b],
      [0, 0.013, 0x293139],
    ],
    8,
  );
  append(body, trim);
  append(steer, controls);
  append(glow, led);
}

// Trace the actual curved roof grid, including the upturned corners. Brighter
// ridges and recessed tile seams are baked alongside the original roof.
export function tileEaves(parts, roof) {
  const ridges = new Relief();
  for (let i = 0; i < roof.length - 1; i++) {
    const a = roof[i],
      b = roof[i + 1];
    for (const [f, color, width] of [
      [0.02, 0xb36525, 0.044],
      [0.52, 0xf6bd53, 0.033],
    ]) {
      const row = a.map(([x, y, z], k) => [
        x + (b[k][0] - x) * f,
        y + (b[k][1] - y) * f + 0.026,
        z + (b[k][2] - z) * f,
      ]);
      ridges.strip(row, [0, 0.003, width], color, 2);
    }
  }
  for (const s of [-1, 1]) {
    const eave = roof.map((r) => (s > 0 ? r.at(-1) : r[0]));
    ridges.strip(eave, [s * 0.017, -0.082, 0], 0x8f3824, s);
    ridges.strip(eave, [s * 0.02, 0.043, 0], 0xffcb65, s);
    const verge = s > 0 ? roof.at(-1) : roof[0];
    ridges.strip(verge, [0, -0.075, s * 0.018], 0x913523, 3 * s);
    ridges.strip(verge, [0, 0.028, s * 0.009], 0xeeb455, 3 * s);
  }
  append(parts, ridges);
}

export function finishHuafang(body, glow, bays) {
  const g = new Relief(),
    light = new Relief();
  const gold = 0xf4bf56,
    wood = 0x7c3026,
    bronze = 0xac622b,
    jade = 0x226561;
  for (const s of [-1, 1]) {
    const p = (x, y, z) => [s * x, y, z];
    for (const z of bays) {
      for (const f of [-1, 1]) {
        g.face(
          [p(2.309, 3.52, z), p(2.309, 3.52, z + 0.41 * f), p(2.309, 3.34, z + 0.21 * f), p(2.309, 3.088, z)],
          wood,
          s,
        );
        g.strip(
          [p(2.312, 3.47, z + 0.352 * f), p(2.312, 3.318, z + 0.17 * f), p(2.312, 3.136, z + 0.022 * f)],
          [0, 0.041, 0],
          gold,
          s,
        );
      }
      g.strip([p(2.293, 3.209, z - 0.141), p(2.293, 3.209, z + 0.141)], [0, 0.063, 0], jade, s);
    }
    for (let i = 1; i < bays.length; i++) {
      const z = (bays[i] + bays[i - 1]) * 0.5;
      // Eight hand-painted transoms and rhombus fretwork at both ends.
      g.strip([p(2.231, 3.318, z - 0.905), p(2.231, 3.318, z + 0.905)], [0, 0.083, 0], jade, s);
      for (const d of [-0.62, 0, 0.62]) {
        const k = z + d;
        g.face([p(2.238, 3.296, k), p(2.238, 3.36, k - 0.12), p(2.238, 3.422, k), p(2.238, 3.36, k + 0.12)], gold, s);
      }
      if (i === 1 || i === bays.length - 1) {
        for (const dz of [-0.756, -0.43, 0.43, 0.756]) {
          g.strip([p(2.218, 1.73, z + dz), p(2.218, 2.734, z + dz)], [0, 0, 0.033], wood, s);
        }
        for (const d of [-0.464, 0.464]) {
          const k = z + d;
          g.strip(
            [
              p(2.222, 2.937, k - 0.372),
              p(2.222, 3.117, k),
              p(2.222, 2.937, k + 0.372),
              p(2.222, 2.781, k),
              p(2.222, 2.937, k - 0.372),
            ],
            [0, 0.033, 0],
            bronze,
            s,
          );
        }
      }
      const rail = s * 2.382;
      g.strip(
        [
          [rail, 1.692, z - 0.214],
          [rail, 1.468, z],
          [rail, 1.692, z + 0.214],
        ],
        [0, -0.034, 0],
        gold,
        s,
      );
    }
    for (const z of [-4.65, -1.75, 1.15, 4.05]) {
      g.strip([p(2.58, 2.992, z - 0.024), p(2.58, 2.782, z - 0.059)], [0, 0, 0.066], 0xb32121, s);
      for (const d of [-0.069, 0.069]) {
        g.strip(
          [p(2.672, 3.041, z + d * 0.42), p(2.766, 3.22, z + d), p(2.672, 3.398, z + d * 0.42)],
          [0, 0, 0.014],
          gold,
          s,
        );
      }
      light.face(
        [p(2.785, 3.226, z - 0.072), p(2.785, 3.143, z), p(2.785, 3.226, z + 0.072), p(2.785, 3.295, z)],
        0xffbf56,
        s,
      );
    }
    g.strip(
      [
        p(2.039, 0.752, -6.786),
        p(2.485, 0.71, -5.2),
        p(2.595, 0.722, -2.8),
        p(2.595, 0.722, 2.78),
        p(2.435, 0.764, 5.2),
        p(1.968, 0.862, 6.69),
      ],
      [0, 0.048, 0],
      gold,
      s,
    );
    // Carved dragon cheek, swept whisker, inset enamel eyes.
    g.turn(
      s,
      s * 0.218,
      2.705,
      9.113,
      [
        [0.079, 0, wood],
        [0.064, 0.018, gold],
        [0.05, 0.023, 0x202c31],
        [0, 0.024, 0x161619],
      ],
      9,
    );
    g.strip([p(0.237, 2.718, 9.16), p(0.237, 2.8, 9.073), p(0.196, 2.833, 8.846)], [0, 0.035, -0.017], bronze, s);
    g.strip([p(0.193, 2.582, 9.37), p(0.227, 2.585, 9.115), p(0.214, 2.62, 8.952)], [0, -0.043, 0], 0x762726, s);
    g.strip([p(0.114, 2.71, 9.444), p(0.169, 2.66, 9.444)], [0, -0.027, 0], 0x754035, 3);
    g.strip([p(0.088, 2.466, 9.35), p(0.154, 2.31, 9.198), p(0.187, 2.163, 8.918)], [0, 0.076, -0.061], 0xc33826, s);
  }
  g.surround(0, 3.36, 4.603, 2.506, 0.647, 0.064, 0.027, 0.015, gold, 1);
  for (const z of [-1.15, 0.45])
    for (const x of [-0.188, 0.188]) {
      g.turn(
        2,
        x,
        1.691,
        z,
        [
          [0.047, 0, bronze],
          [0.06, 0.068, 0xffefdb],
          [0.05, 0.071, 0xf4dfb1],
          [0, 0.062, 0x864519],
        ],
        7,
      );
    }
  append(body, g);
  append(glow, light);
}

export function finishYacht(body, glow) {
  const hull = new Relief(),
    cabin = new Relief(),
    led = new Relief();
  const steel = 0xadbcc7,
    ink = 0x122736,
    teal = 0x146153,
    glass = 0x234250;
  for (const s of [-1, 1]) {
    const p = (x, y, z) => [s * x, y, z];
    // Long cabin reveals, recessed portholes and a curved double boot stripe.
    const sheer = [
      p(3.495, 0.51, -9.42),
      p(3.6, 0.49, -6.56),
      p(3.624, 0.48, -2.5),
      p(3.588, 0.502, 1.796),
      p(3.42, 0.58, 4.8),
      p(2.997, 0.671, 7.2),
      p(2.306, 0.813, 9.1),
      p(1.448, 1.007, 10.6),
      p(0.665, 1.352, 11.65),
      p(0.121, 1.95, 12.35),
    ];
    hull.strip(sheer, [s * 0.008, 0.126, 0], ink, s);
    hull.strip(sheer, [s * 0.01, -0.048, 0], teal, s);
    for (const [x, y, z, w] of [
      [3.587, 0.856, -7.82, 1.34],
      [3.64, 0.86, -5.57, 1.48],
      [3.64, 0.859, -3.516, 1.53],
      [3.492, 0.98, 4.01, 1.465],
      [3.143, 1.117, 6.31, 1.547],
      [2.636, 1.274, 8.026, 1.36],
    ]) {
      const rake = z > 7 ? 0.355 : z > 5 ? 0.19 : z > 2 ? 0.06 : z < -6 ? -0.039 : 0;
      const frame = (u, v, offset) => p(x - rake * u + offset, y + v + Math.max(rake, 0) * u * 0.32, z + u);
      for (const [h, l, d, c] of [
        [0.138, w / 2, 0, steel],
        [0.116, w / 2 - 0.019, 0.012, ink],
        [0.079, w / 2 - 0.085, 0.016, glass],
      ]) {
        hull.face(
          [frame(-l + 0.044, h, d), frame(l, h, d), frame(l - 0.067, -h, d), frame(-l, -h, d)],
          c,
          s,
          [1.63, 1.4, 0.59, 0.62],
        );
      }
      hull.strip([frame(0, -0.106, 0.019), frame(0.042, 0.114, 0.019)], [0, 0, 0.032], steel, s);
    }
    hull.strip([p(2.412, 1.646, -3.041), p(2.412, 1.646, 3.478)], [0, 0.068, 0], ink, s);
    hull.strip([p(2.404, 3.028, -2.613), p(2.404, 3.028, 2.993)], [0, 0.084, 0], ink, s);
    hull.strip([p(2.383, 1.701, -3.043), p(2.383, 3.05, -2.571)], [0, 0, 0.1], ink, s);
    hull.strip([p(2.383, 1.723, 3.472), p(2.383, 3.05, 2.967)], [0, 0, -0.119], ink, s);
    for (const z of [-1.436, 0.353, 2.04])
      hull.strip([p(2.37, 1.728, z), p(2.37, 3.052, z - 0.18)], [0, 0, 0.085], 0x203342, s);
    hull.strip([p(2.579, 3.462, -5.15), p(2.579, 3.462, 3.259), p(2.353, 3.458, 3.616)], [0, 0.063, 0], teal, s);
    // Recessed handles and piping on the sun pads and aft lounge.
    for (let j = 0; j < 5; j++) {
      cabin.strip(
        [p(0.626, 1.616, 4.986 + j * 0.204), p(1.878, 1.616, 4.986 + j * 0.204)],
        [0, 0, 0.016],
        0xb5ac9e,
        2,
      );
      cabin.strip(
        [p(1.43, 3.698, -3.357 + j * 0.621), p(2.053, 3.698, -3.357 + j * 0.621)],
        [0, 0, 0.018],
        0x173854,
        2,
      );
    }
    cabin.strip([p(0.48, 1.666, 9.09), p(0.48, 1.666, 10.212)], [s * 0.073, 0, 0], teal, 2);
    cabin.strip([p(0.58, 1.666, 9.09), p(0.58, 1.666, 10.212)], [s * 0.023, 0, 0], teal, 2);
    // Recessed spa liner, no solid top panel occluding the water.
    cabin.strip([p(1.165, 1.54, 6.625), p(1.165, 1.54, 8.577)], [0, -0.138, 0], 0x297c7a, s * -1);
    cabin.strip([p(1.189, 1.583, 6.597), p(1.189, 1.583, 8.603)], [s * 0.046, 0, 0], steel, 2);
    for (const z of [6.476, 8.746])
      cabin.turn(
        2,
        s * 1.297,
        1.587,
        z,
        [
          [0.057, 0, steel],
          [0.039, 0.002, ink],
          [0, 0.002, 0x344854],
        ],
        9,
      );
    for (const z of [-2.345, -0.341, 1.568]) {
      // Shallow tinted skylights, clipped corners.
      const x = s * 1.318,
        y = 5.649;
      cabin.face(
        [
          [x - 0.54, y, z - 0.509],
          [x - 0.45, y, z - 0.581],
          [x + 0.54, y, z - 0.581],
          [x + 0.54, y, z + 0.509],
          [x + 0.45, y, z + 0.581],
          [x - 0.54, y, z + 0.581],
        ],
        0x34536a,
        2,
        [0.54, 0.6, 0.71, 1.06, 1.25, 1.11],
      );
      cabin.strip(
        [
          [x - 0.515, y + 0.003, z - 0.415],
          [x + 0.516, y + 0.003, z - 0.21],
        ],
        [0, 0, 0.065],
        steel,
        2,
      );
    }
    cabin.strip([p(2.4, 5.642, -3.385), p(2.4, 5.642, -1.407), p(2.14, 5.642, 1.721)], [-s * 0.054, 0, 0], steel, 2);
    led.bezel(s * 2.165, 0.507, -12.012, 0.76, 0.058, 0.018, 0xf95247, -1);
  }
  for (const z of [6.627, 8.574]) {
    cabin.strip(
      [
        [-1.19, 1.53, z],
        [1.19, 1.53, z],
      ],
      [0, -0.121, 0],
      0x158f93,
      z < 7 ? 3 : -3,
    );
    cabin.strip(
      [
        [-1.223, 1.583, z],
        [1.223, 1.583, z],
      ],
      [0, 0, z < 7 ? -0.044 : 0.044],
      steel,
      2,
    );
  }
  cabin.strip(
    [
      [-2.314, 5.642, -3.383],
      [2.314, 5.642, -3.383],
    ],
    [0, 0, 0.086],
    teal,
    2,
  );
  cabin.turn(
    2,
    0,
    5.623,
    -0.35,
    [
      [0.574, 0, steel],
      [0.476, 0.052, ink],
      [0.392, 0.052, glass],
    ],
    14,
  );
  cabin.bezel(0, 0.473, -12.011, 3.82, 0.182, 0.056, ink, -1);
  cabin.bezel(0, 0.513, -12.013, 2.96, 0.022, 0.008, steel, -1);
  append(body, hull, false);
  append(body, cabin);
  append(glow, led);
}
