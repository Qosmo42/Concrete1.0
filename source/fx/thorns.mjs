import { V, add, sub, PI, smooth } from '../math.mjs'
import { mul } from './ground.mjs'
export function thorns(fx, rand) {
  const { point, dir, lamp, trail, glowAt, shower, haze, burst, dustWave, chip, thread, wake } = fx
  const hues = [
      [1.774, 0.114, 3.347],
      [3.43, 0.046, 0.351],
    ],
    petal = [0.157, 0.004, 0.011]
  const at = (s, f, x = 0.546) => point(f, s ? 'dagger_r' : 'dagger_l', x, 0.06)
  function drift(p, f, n, v = V()) {
    for (let k = 0; k < n; k++) {
      const u = add(V(rand() - 0.5, rand() - 0.18, rand() - 0.5).multiplyScalar(3.184), v)
      const q = add(p, V(rand() - 0.5, rand() - 0.5, rand() - 0.5), 0.16)
      chip(
        q,
        f + 1.3 * rand(),
        u,
        32 + rand() * 46,
        0.012 + rand() * 0.022,
        mul(petal, 0.35 + rand() * 1.4),
        { mode: 2, slender: 1.66, thick: 0.163 },
      )
    }
  }
  for (let s = 0; s < 2; s++) {
    const j = s ? 'dagger_r' : 'dagger_l',
      h = hues[s]
    for (const [a, b, power, life] of s
      ? [
          [41, 82, 0.89, 15],
          [92, 109, 0.85, 11],
          [109, 151, 1.19, 15],
        ]
      : [
          [26, 54, 1, 13],
          [55, 87, 0.99, 16],
          [102, 148, 1.21, 15],
        ]) {
      trail(j, 0.047, 0.583, a, b, h, {
        power,
        life,
        type: 2,
        up: s ? 0.14 : -0.04,
        flare: 0.29,
        rate: 1.36,
        offset: 0.064,
      })
      lamp(a, b + 3, (f) => at(s, f, 0.44), mul(h, 0.29), 1.77, { rise: 4, fade: 7 })
      const pts = []
      for (let f = a; f <= b; f += 0.5) {
        const p = at(s, f),
          v = sub(p, at(s, f - 0.5))
        let out = add(p, dir(f, j), 0.221)
        pts.push([
          f,
          add(out, v, -0.156),
          add(out, dir(f, j), 0.149),
          smooth(a, a + 4, f) * smooth(b, b - 4, f),
        ])
        if (rand() < 0.48) drift(p, f, 1, v.multiplyScalar(3.2))
        if (rand() < 0.37)
          haze(p, f, V(rand() - 0.5, -0.08, rand() - 0.5), 18 + rand() * 14, 0.23, mul(h, 0.024))
      }
      wake(pts, { hue: h, type: 2, power: 0.47, life: life * 1.24, drift: V(0, s ? 0.19 : -0.14, 0) })
    }
    for (let t of s ? [66, 99, 126, 149] : [43, 83, 129]) {
      const p = at(s, t)
      glowAt(p, t, 0.67, mul(h, 2.13), 7, 2)
      shower(p, t, h, 33, 5.9, V(0.1, 0, -0.19), 0.83, 22, 0.008)
      drift(p, t, 11)
    }
  }
  const strike = at(1, 151)
  const center = V(1.51, 0.81, -0.045)
  for (let s = 0; s < 2; s++) {
    const sign = 2 * s - 1
    const h = hues[s],
      f = 146 + s * 2
    const pts = []
    for (let i = 0; i <= 80; i++) {
      const t = i / 80,
        u = t * 2 - 1
      const p = add(center, V(sign * u * 0.76, -u * 1.211, 0.62 * u * sign - 0.23 * (1 - u * u)))
      pts.push([f + t * 6, add(p, V(0.43 * sign, 0.17, 0)), p, Math.sin(t * PI) ** 0.68])
    }
    wake(pts, { hue: h, type: 2, power: 2.04, life: 12, drift: V(0.21, -0.18, 0.07) })
    thread(
      pts.map((q) => q[2]),
      f + 1,
      13,
      0.048,
      h,
      { delay: 6, taper: 0.48 },
    )
  }
  lamp(148, 171, center, [1, 0.053, 0.31], 6.41, { rise: 2, fade: 21 })
  glowAt(center, 150, 1.41, [6.7, 0.88, 2.71], 10, 2)
  shower(center, 150, hues[1], 95, 6, V(0.61, 0.21, 0))
  drift(center, 149, 48, V(0.78, 0, 0))
  burst(strike, 151, 1.81, hues[1], 22)
  dustWave(strike, 151, 1.11, 19, [0.123, 0.043, 0.125])
}
