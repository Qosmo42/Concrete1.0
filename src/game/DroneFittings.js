import { Relief } from '../player/VehicleDetails.js';

// Wing roots, light alloy cooling fins, battery latches and coated optics.
// Join each detail to a rigid, existing draw batch.
export function addDroneFittings(parts, motors, pro) {
  const shell = new Relief(),
    arms = new Relief();
  const dark = 0x181f2d,
    alloy = 0x9eabb7,
    teal = 0x69cfdf,
    mark = pro ? 0xffac28 : 0xcaf53b;
  for (const m of motors) {
    const r = pro ? 0.031 : 0.025;
    // Machine the bell as one surface, no overlapping cylinder end caps.
    arms.turn(
      2,
      m.x,
      m.y,
      m.z,
      [
        [0, -0.013, 0x1d2430],
        [r * 0.82, -0.013, 0x313940],
        [r, -0.008, dark],
        [r * 0.92, 0.004, 0x2d3747],
        [r * 0.84, 0.006, 0xe17c28],
        [r * 0.84, 0.011, 0xcf7c2f],
        [r * 0.956, 0.013, 0x465263],
        [r * 0.897, pro ? 0.026 : 0.022, dark],
        [r * 0.627, pro ? 0.031 : 0.026, alloy],
        [0, pro ? 0.034 : 0.03, mark],
      ],
      8,
    );
    const point = (at, across) => [
      m.rx + (m.x - m.rx) * at + (m.z - m.rz) * across,
      m.ry + (m.y - m.ry) * at + (pro ? 0.015 : 0.011),
      m.rz + (m.z - m.rz) * at - (m.x - m.rx) * across,
    ];
    arms.face(
      [point(0.125, -0.029), point(0.125, 0.029), point(0.542, 0.015), point(0.629, -0.015)],
      pro ? 0x637082 : 0xb8c1c3,
      2,
    );
    arms.face([point(0.27, -0.023), point(0.27, 0.023), point(0.317, 0.023), point(0.317, -0.023)], mark, 2);
    if (!pro)
      arms.turn(
        2,
        m.rx,
        m.ry + 0.013,
        m.rz,
        [
          [0.01, 0, alloy],
          [0, 0.002, dark],
        ],
        7,
      );
  }
  const x = pro ? 0.093 : 0.075,
    top = pro ? 0.074 : 0.055;
  for (const side of [-1, 1]) {
    const p = (w, y, z) => [w * side, y, z];
    for (let j = 0; j < 5; j++) {
      const z = -0.038 + 0.014 * j;
      shell.strip([p(x, top - 0.029, z), p(x, top - 0.039, z + 0.009)], [0, 0, 0.006], pro ? alloy : dark, side);
    }
    const u = pro ? 0.061 : 0.052;
    shell.strip(
      [p(u, top - 0.004, -0.076), p(u, top + 0.002, 0.011), p(u * 0.862, top - 0.002, 0.066)],
      [side * 0.003, 0, 0],
      pro ? 0x637487 : 0x737e8a,
      2,
    );
    shell.turn(
      2,
      side * (pro ? 0.052 : 0.04),
      top,
      0.033,
      [
        [0.006, 0, alloy],
        [0, 0.002, 0x343e4b],
      ],
      7,
    );
    const zw = pro ? -0.218 : -0.167;
    shell.bezel(side * (pro ? 0.05 : 0.02), pro ? 0.002 : 0, zw, 0.028, 0.006, 0.002, 0x3b4451, -1);
    shell.bezel(side * (pro ? 0.048 : 0.024), pro ? 0.031 : 0.026, zw, 0.019, 0.004, 0.001, alloy, -1);
  }
  const lens = (x, y, z, r) => {
    shell.turn(
      3,
      x,
      y,
      z,
      [
        [r, 0, dark],
        [r * 0.88, 0.002, mark],
        [r * 0.774, 0.002, 0x35425a],
        [r * 0.677, 0.002, teal],
        [r * 0.577, 0.003, 0x132d43],
        [0, 0.003, 0x091329],
      ],
      12,
    );
    shell.turn(
      3,
      x - r * 0.193,
      y + r * 0.268,
      z + 0.0035,
      [
        [r * 0.16, 0, teal],
        [0, 0.0003, 0xe9fcff],
      ],
      7,
    );
  };
  if (pro) {
    lens(-0.014, -0.086, 0.2075, 0.026);
    lens(0.024, -0.078, 0.203, 0.014);
  } else lens(0, -0.056, 0.1725, 0.021);
  parts.push(
    { geo: shell.geometry(), matKey: 'body', disposeSource: true },
    { geo: arms.geometry(), matKey: 'arms', disposeSource: true },
  );
}

export function rotorBlades(len, width, tip) {
  const g = new Relief();
  g.turn(
    2,
    0,
    0,
    0,
    [
      [0, -0.003, 0x303944],
      [0.014, -0.003, 0x424e5b],
      [0.012, 0.01, 0x91a6b7],
      [0.008, 0.012, tip],
      [0, 0.014, 0x3b4246],
    ],
    8,
  );
  // The rise and twist decrease outwards. Use separate suction / pressure
  // surfaces so the tips stay visible even from directly below.
  for (const side of [-1, 1]) {
    let prev;
    for (const [u, w, offset, angle] of [
      [0, 0.28, 0, 0.25],
      [0.28, 0.56, 0, 0.18],
      [0.8, 0.431, 0.2, 0.108],
      [1, 0.266, 0.52, 0.044],
    ]) {
      const x = side * (0.009 + u * (len + 0.011)),
        y = 0.003 + u * u * 0.007;
      const p = (s, dy) => [x, y + dy + s * w * width * angle, side * width * (offset + s * w)];
      const row = [p(-1, 0.0016), p(1, 0.0016), p(1, -0.0016), p(-1, -0.0016)];
      if (prev) {
        const color = u === 1 ? tip : 0x1b2636;
        for (let i = 0; i < 4; i++) {
          const j = (i + 1) % 4;
          g.face(
            [prev[i], prev[j], row[j], row[i]],
            color,
            [2, 3 * side, -2, -3 * side][i],
            [1.26, 0.52, 0.71, 1.23],
          );
        }
      }
      prev = row;
    }
    g.face(prev, tip, side);
  }
  return g.geometry();
}
