import { beam } from '../landmarks/luobozhou-sunset-bar/TerraceKit.js';
import { box, cyl, ring, ink, brass, cream, colors, walnut } from './PoolKit.js';

// Vary architectural details above the same clear storefront and play lanes.
// No theme adds a post or hanging decoration inside a player's reach.
export function crest(h, parts, lit) {
  const { light, main } = colors(h);
  if (h.style === 'fan') {
    // Folded striped gallery canopy with a scalloped valance.
    for (let i = -6; i <= 6; i++) {
      const x = i * 0.496,
        color = i % 2 ? main : 0xf3d2a3;
      parts.push(
        box(0.494, 0.071, 0.994, x, 3.14, 2.364, color, [0.23, 0, 0]),
        cyl(0.211, 0.211, 0.042, 14, x, 2.978, 2.793, color, [Math.PI / 2, 0, 0]),
        box(0.491, 0.195, 0.077, x, 3.059, 2.831, color)
      );
    }
  } else if (h.style === 'steel') {
    for (const s of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const x = s * (2.18 + i * 0.332);
        parts.push(box(0.144, 0.48 + 0.082 * i, 1.451, x, 4.619, 0.991, main, [-0.15, 0, 0]));
        lit.push(box(0.058, 0.224 + 0.082 * i, 0.07, x, 4.714, 1.725, light));
        parts.push(beam([x, 2.53, 1.36], [x, 3.111, 2.029], 0.039, ink, 6));
      }
    }
  } else if (h.style === 'deco') {
    for (let i = -4; i <= 4; i++) {
      const x = i * 0.246,
        dy = 0.875 - Math.abs(i) * 0.144;
      parts.push(box(0.236, dy, 0.284, x, 4.611 + dy / 2, 1.512, main));
      lit.push(box(0.037, dy * 0.76, 0.056, x, 4.604 + dy / 2, 1.658, light));
    }
    for (const s of [-1, 1]) {
      parts.push(box(0.313, 1.395, 0.198, s * 3.464, 3.932, 1.831, brass));
      lit.push(box(0.16, 1.097, 0.06, s * 3.464, 3.935, 1.945, cream));
    }
  } else if (h.style === 'wave') {
    for (let i = -17; i <= 17; i++) {
      const x = i * 0.21,
        depth = 1.342 + 0.294 * Math.cos(x * 2.3);
      parts.push(box(0.197, 0.096, depth, x, 3.034, 1.385 + depth / 2, main));
      lit.push(box(0.151, 0.035, 0.049, x, 3.014, 1.394 + depth, light));
    }
  }
}

export function relief(h, s, z, frame, glow) {
  const { main, light } = colors(h);
  const at = (u, v, depth = 0) => [s * (12.72 - depth), 2.844 + v, z + u];
  const dot = (r, tube, color, d = 0) => ring(r, tube, 6, 24, ...at(0, 0, d), color, [0, Math.PI / 2, 0]);
  frame.push(box(0.138, 2.653, 3.995, s * 12.847, 2.9, z, ink));
  if (h.style === 'fan') {
    frame.push(dot(1.05, 0.053, walnut), dot(0.898, 0.064, main));
    for (let k = -7; k <= 7; k++) {
      const a = k * 0.17;
      frame.push(
        beam(
          at(0.25 * Math.sin(a), -0.445 + 0.25 * Math.cos(a)),
          at(1.68 * Math.sin(a), -0.445 + 1.53 * Math.cos(a)),
          0.032,
          brass,
          5
        )
      );
      glow.push(
        beam(
          at(0.48 * Math.sin(a), -0.445 + 0.48 * Math.cos(a), 0.06),
          at(1.39 * Math.sin(a), -0.445 + 1.3 * Math.cos(a), 0.06),
          0.022,
          light,
          5
        )
      );
    }
    glow.push(cyl(0.264, 0.264, 0.104, 20, ...at(0, -0.492, 0.106), cream, [0, 0, Math.PI / 2]));
  } else if (h.style === 'steel') {
    for (let j = -2; j <= 2; j++) {
      const u = j * 0.679;
      for (const k of [-1, 1]) {
        frame.push(beam(at(u - 0.314, 1.18 * k), at(u + 0.312, -1.18 * k), 0.044, main, 6));
        glow.push(beam(at(u - 0.303, 0.57 * k, 0.099), at(u + 0.303, 0, 0.099), 0.036, light, 5));
      }
    }
  } else if (h.style === 'deco') {
    glow.push(dot(1.086, 0.022, light));
    frame.push(dot(1.161, 0.038, brass), dot(0.679, 0.073, main));
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8;
      const v = i % 4 === 0 ? 1.12 : i % 2 ? 0.537 : 0.89;
      glow.push(
        beam(
          at(0.124 * Math.sin(a), 0.124 * Math.cos(a), 0.075),
          at(v * Math.sin(a), v * Math.cos(a), 0.075),
          i % 4 ? 0.025 : 0.046,
          i % 4 ? brass : cream,
          5
        )
      );
    }
    for (const d of [-1, 1])
      for (let i = -2; i <= 2; i++) frame.push(box(0.082, 0.052, 0.624, ...at(1.518 * d, i * 0.172), brass));
  } else if (h.style === 'wave') {
    for (const k of [-1, 0, 1]) {
      const p = (j) => at(j * 0.222, 0.387 * k + 0.325 * Math.cos(j * 0.593 - k * 0.41));
      for (let j = -8; j < 8; j++) glow.push(beam(p(j), p(j + 1), k ? 0.037 : 0.055, k ? light : cream, 5));
    }
  } else {
    for (let j = 0; j < 15; j++) {
      const t = j / 14,
        height = 0.371 + 0.79 * Math.sin(Math.PI * t) ** 2 + 0.24 * Math.sin(t * 27);
      frame.push(box(0.096, height + 0.287, 0.154, ...at((t - 0.5) * 3.56, 0), main));
      glow.push(box(0.054, height, 0.061, ...at((t - 0.5) * 3.56, 0, 0.07), j % 4 ? light : cream));
    }
  }
}
