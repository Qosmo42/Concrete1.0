import { Relief } from '../../player/VehicleDetails.js';

const navy = 0x233344,
  chrome = 0xb6ced3,
  teak = 0xaa6d42;

export function fitWaterBus(body, doorZ) {
  const g = new Relief();
  // Slightly proud of the sloping apron so the running lights stay visible.
  g.bezel(0, 1.14, 4.726, 1.14, 0.211, 0.083, 0xa65318);
  g.surround(0, 1.14, 4.728, 1.16, 0.223, 0.082, 0.026, 0.012, 0xffe18b);
  for (const side of [-1, 1]) {
    const p = (x, y, z) => [side * x, y, z];
    g.turn(
      3,
      side * 0.96,
      1.12,
      4.688,
      [
        [0.162, 0, 0x85492a],
        [0.148, 0.031, navy],
        [0.12, 0.055, chrome],
        [0.091, 0.055, navy],
        [0.091, 0.042, 0xf4d493],
        [0, 0.042, 0xfdf1cc],
      ],
      12,
    );
    g.strip([p(0.02, 1.15, 4.735), p(0.161, 1.097, 4.735), p(0.395, 1.175, 4.735)], [0, 0.028, 0], 0xffd461, 3);
    g.strip([p(1.535, 2.315, -5.31), p(1.535, 2.315, 3.89)], [0, 0.055, 0], 0x99571f, side);
    for (const [a, b] of [
      [-5.36, -2.88],
      [-1.94, 4.22],
    ]) {
      g.strip([p(1.528, 0.841, a), p(1.528, 0.841, b)], [0, 0.092, 0], 0xfde9ac, side);
      g.strip([p(1.528, 0.944, a), p(1.528, 0.944, b)], [0, 0.035, 0], 0xac5d24, side);
    }
    // Door kickplate with punched anti-slip bars and an inset handle.
    g.strip([p(1.54, 0.749, doorZ - 0.33), p(1.54, 0.749, doorZ + 0.33)], [0, 0.17, 0], navy, side);
    for (const y of [0.786, 0.849])
      g.strip([p(1.545, y, doorZ - 0.283), p(1.545, y, doorZ + 0.283)], [0, 0.021, 0], chrome, side);
    g.strip([p(1.54, 1.409, doorZ + 0.05), p(1.54, 1.409, doorZ + 0.29)], [0, 0.06, 0], navy, side);
    g.strip([p(1.546, 1.425, doorZ + 0.062), p(1.546, 1.425, doorZ + 0.27)], [0, 0.026, 0], chrome, side);
    // Two roof vents, including the return lips and transverse slats.
    for (const z of [-4.59, 0.23]) {
      g.strip([p(0.036, 2.688, z - 0.455), p(0.79, 2.688, z - 0.455)], [0, 0, 0.91], 0xc78624, 2);
      g.strip([p(0.082, 2.691, z - 0.395), p(0.726, 2.691, z - 0.395)], [0, 0, 0.79], 0x765627, 2);
      for (let i = 0; i < 6; i++) {
        const a = z - 0.365 + i * 0.127;
        g.strip([p(0.086, 2.694, a), p(0.719, 2.694, a)], [0, 0.03, 0.069], 0xffd058, 2);
      }
    }
    g.strip([p(1.558, 2.67, -5.4), p(1.558, 2.67, 3.67)], [-side * 0.046, 0.018, 0], 0xffdc72, 2);
  }
  body.push({ geo: g.geometry(), disposeSource: true });
}

// White cabin returns, bonded dark glass gaskets and a flush teak foredeck.
// All the corners here are in the original (unscaled) 26.5 m hull coordinates.
export function fitFeifan(body, hull) {
  const g = new Relief();
  for (const s of [-1, 1]) {
    const p = (x, y, z) => [s * x, y, z];
    for (const [za, zb, zc, zd, ya, yb] of [
      [-10.8, -2.55, -1.45, -10.4, 1.75, 1.82],
      [-1.65, 4.78, 3.92, -0.45, 1.88, 1.96],
    ]) {
      g.strip([p(3.281, ya - 0.017, za), p(3.281, yb - 0.017, zb)], [0, 0.134, 0], navy, s);
      g.strip([p(3.281, ya, za), p(3.281, 3.55, zd)], [0, 0, 0.091], navy, s);
      g.strip([p(3.281, yb, zb), p(3.281, 3.55, zc)], [0, 0, -0.094], navy, s);
      g.strip([p(3.282, 3.415, zd), p(3.282, 3.415, zc)], [0, 0.12, 0], navy, s);
    }
    g.strip([p(2.668, 4.016, -8.2), p(2.668, 4.016, 2.6)], [0, 0.241, 0], navy, s);
    g.strip([p(2.582, 5.578, -7.2), p(2.582, 5.578, 1.5)], [0, 0.186, 0], navy, s);
    g.strip([p(2.674, 4.172, -8.2), p(2.57, 5.705, -7.2)], [0, 0, 0.125], navy, s);
    g.strip([p(2.674, 4.172, 2.6), p(2.57, 5.705, 1.5)], [0, 0, -0.125], navy, s);
    for (const z of [-9, -3.2, 2.4]) {
      for (const y of [0.819, 1.218]) {
        g.strip(
          [p(3.706, y, z - 0.127), p(3.787, y, z - 0.06), p(3.787, y, z + 0.06), p(3.706, y, z + 0.127)],
          [0, 0.072, 0],
          0x426084,
          s,
        );
      }
    }
    const stations = hull.filter(([z]) => z >= 5.2 && z < 12);
    for (let i = 1; i < stations.length; i++) {
      const at = (idx, f, y = 0) => {
        const [z, w, , , , deck] = stations[idx];
        return p((w - 0.32) * f, deck + 0.036 + y, z);
      };
      g.face([at(i - 1, 0.81), at(i, 0.81), at(i, 0), at(i - 1, 0)], teak, 2, [0.8, 0.9, 1.12, 1.05]);
      for (const f of [0.16, 0.32, 0.48, 0.64, 0.8])
        g.strip([at(i - 1, f, 0.008), at(i, f, 0.008)], [s * 0.025, 0, 0], 0x693f2c, 2);
    }
    // Continuous stainless rub strip following the changing bow flare.
    g.strip(
      hull.map(([z, w, , , , deck]) => p(w + 0.063, deck - 0.219, z)),
      [0, 0.054, 0],
      0x516f82,
      s,
    );
    g.strip(
      hull.map(([z, w, , , , deck]) => p(w + 0.061, deck - 0.156, z)),
      [0, 0.029, 0],
      0xd6ecf9,
      s,
    );
  }
  body.push({ geo: g.geometry(), disposeSource: true });
}

export function fitPavilion(body, posts, width) {
  const g = new Relief();
  for (const s of [-1, 1]) {
    const p = (y, z) => [s * (width + 0.052), y, z];
    for (let i = 1; i < posts.length; i++) {
      const a = posts[i - 1],
        b = posts[i];
      g.strip([p(5.282, a), p(5.282, b)], [0, 0.252, 0], 0x14594f, s);
      g.strip([p(4.221, a), p(4.221, b)], [0, 0.058, 0], 0xedba44, s);
      for (const f of [0.25, 0.5, 0.75]) {
        const z = a + (b - a) * f,
          x = s * (width + 0.058);
        g.face(
          [
            [x, 5.32, z],
            [x, 5.407, z - 0.156],
            [x, 5.494, z],
            [x, 5.407, z + 0.156],
          ],
          0xf7c756,
          s,
        );
        if (f === 0.5) continue;
        g.strip([p(5.09, z - 0.375), p(4.852, z), p(5.09, z + 0.375)], [0, 0.042, 0], 0x83341e, s);
        g.strip([p(4.88, z), p(4.25, z)], [0, 0, 0.04], 0x862a1c, s);
      }
    }
  }
  body.push({ geo: g.geometry(), disposeSource: true });
}
