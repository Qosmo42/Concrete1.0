import { boxPart } from './LuobozhouBarKit.js';
import { CLUB, RIVER } from './GalleryRail.js';

// A solid dogleg frame, in gate-local coordinates. Only the two uprights are
// on the path. Keep the chamfers, sign cassette and braces above head height.
export function alloyGate(
  kit,
  x,
  z,
  base,
  top,
  span,
  { yaw = 0, width = 0.29, left = RIVER, right = CLUB, header = 0.76 } = {}
) {
  const { details, glow } = kit;
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw);
  function trim(u, y, v, w, h, d, paint, tilt = 0, batch = details) {
    batch.push(boxPart(w, h, d, x + cos * u + sin * v, y, z - sin * u + cos * v, paint, [0, yaw, tilt]));
  }
  const half = span / 2;
  const cut = Math.min(0.54, span * 0.128);
  const shoulder = top - cut;
  const cap = 0x799bbb,
    frame = 0x273650,
    shell = 0x152038;
  trim(0, top - header / 2, 0, span - 0.22, header, 0.235, shell);
  trim(0, top + 0.015, 0, span - 2 * cut + 0.12, 0.19, 0.336, frame);
  for (const side of [-1, 1]) {
    const a = half * side,
      lens = side < 0 ? left : right;
    const j = shoulder - base;
    kit.wall(x + cos * a, z - sin * a, width * 0.86, width * 0.91, base, shoulder + 0.05, frame, yaw, 'pier_post');
    trim(a, base + 0.205, 0, width * 1.13, 0.41, width * 1.1, shell);
    trim(a, base + 0.433, 0, width * 1.11, 0.051, width * 1.06, cap);
    trim(a, base + 0.535, 0, width * 0.94, 0.053, width * 0.98, lens, 0, glow);
    trim(
      a - side * cut * 0.5,
      top - cut * 0.5,
      0,
      width * 0.89,
      cut * Math.SQRT2 + 0.11,
      0.33,
      frame,
      (side * Math.PI) / 4
    );
    // Ribs on the return face keep the frame legible from the upper walk.
    trim(a + side * width * 0.43, base + j * 0.55, 0, 0.036, j * 0.69, 0.146, shell);
    trim(a + side * (width * 0.43 + 0.02), base + j * 0.57, 0, 0.025, j * 0.53, 0.066, lens, 0, glow);
    for (const face of [-1, 1]) {
      const v = face * width * 0.46;
      trim(a, shoulder - (j - 0.78) / 2, v, width * 0.59, j - 0.68, 0.032, shell);
      trim(a, shoulder - (j - 1.2) / 2, v + face * 0.018, width * 0.295, j - 1.2, 0.026, lens, 0, glow);
      for (let i = 0; i < 3; i++) {
        trim(
          a,
          base + 0.82 + i * 0.123,
          v + face * 0.019,
          width * 0.34,
          0.063,
          0.025,
          i === 0 ? cap : lens,
          -side * 0.37,
          glow
        );
      }
      trim(
        a - side * cut * 0.5,
        top - cut * 0.5,
        face * 0.168,
        0.067,
        cut * Math.SQRT2 + 0.027,
        0.025,
        lens,
        (side * Math.PI) / 4,
        glow
      );
      trim(side * (half - cut) * 0.53, top + 0.006, face * 0.172, (half - cut) * 0.956, 0.066, 0.03, lens, 0, glow);
    }
    trim(side * (half - 0.26) * 0.5, top - header - 0.009, 0, half - 0.29, 0.033, 0.164, lens, 0, glow);
  }
}
