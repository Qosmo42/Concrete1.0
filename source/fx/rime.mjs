import { V, add, cos, sin, PI, smooth } from '../math.mjs'
import { mul, lift, floor, ringAt } from './ground.mjs'
export function rime(fx, rand) {
  const { point, dir, lamp, trail, lance, emit, glowAt, shower, haze, burst, dustWave, chip } = fx
  const blue = [0.08, 1.41, 3.84],
    mint = [0.31, 2.21, 3.47],
    ice = [0.022, 0.624, 1]
  const at = (f, x = 1.46) => point(f, 'spear', x)
  const spray = (p, f, n, v) => {
    for (let i = 0; i < n; i++) {
      const speed = add(V(rand() - 0.5, rand() - 0.24, rand() - 0.5).multiplyScalar(5), v, rand())
      chip(p, f + 1.7 * rand(), speed, 12 + rand() * 19, 0.005 + rand() * 0.025, blue, {
        cold: true,
        slender: 1 + rand() * 3.2,
      })
    }
  }
  lamp(25, 79, (f) => at(f, 1.33), ice, 2.96, { rise: 19, fade: 11 })
  for (const f of [50, 65]) {
    const p = at(f),
      u = dir(f, 'spear')
    trail('spear', 0.55, 1.5, f - 11, f + 2, mint, { power: 0.7, life: 9, type: 1 })
    lance(p, u, f - 2, 1.59, 0.072, mint)
    lamp(f - 2, f + 10, p, ice, 4.68, { fade: 10 })
    spray(p, f, 22, u.multiplyScalar(6.2))
  }
  trail('spear', 0.62, 1.48, 70, 99, blue, { life: 9, power: 0.56, type: 1 })
  lamp(75, 99, (f) => at(f), ice, 1.86)
  for (let i = 0; i < 106; i++) {
    const f = 97 + rand() * 45,
      p = at(f),
      a = rand() * 2 * PI
    const v = V(0.59 * sin(a), rand() * 0.58 - 0.01, 0.59 * cos(a))
    emit(p, f, v, 10 + rand() * 26, 0.004 + 0.009 * rand(), mul(mint, 1.63), 2.6, 0.88, 0.008)
    if (i % 8 === 0) glowAt(p, f, 0.59, mul(blue, 0.68), 8, 2)
  }
  lamp(97, 151, (f) => at(f, 1.34), ice, 2.72, { rise: 20 })
  trail('spear', 0.44, 1.53, 129, 155, mint, {
    life: 18,
    power: 1.05,
    type: 1,
    up: 0.07,
    rate: 1.82,
    flare: 0.204,
  })
  const pivot = floor(at(151))
  burst(pivot, 150, 2.57, blue, 30, 1)
  dustWave(pivot, 150, 1.4, 19, [0.169, 0.318, 0.451])
  for (let i = 0; i < 15; i++) {
    const u = i / 14
    const a = -1.05 + u * 1.623
    const l = 2.247 + 0.198 * rand() - 0.54 * smooth(0.61, 1, u)
    const p = ringAt(V(0.17, 0.039, -0.059), a, l)
    const hd = smooth(0, 1, u)
    const height = (0.41 + rand() * 0.68) * (1 - 0.32 * hd)
    const f = 145 + 16 * (1 - u) + rand() * 1.5
    const d = V(0.43 * cos(a), 1, 0.47 * sin(a) - 0.48)
    chip(p, f, V(), 48 + rand() * 15, 0.136, mul(blue, 0.69), {
      cold: true,
      mode: 1,
      slender: height / 0.136,
      dir: d,
    })
    for (let j = 0; j < 4; j++) {
      const q = ringAt(p, rand() * 6.28, rand() * 0.26)
      chip(q, f + rand() * 4, V(), 36 + rand() * 21, 0.046 + rand() * 0.069, blue, {
        cold: true,
        mode: 1,
        slender: 2 + rand() * 3.17,
        dir: add(d, V(rand() - 0.5, rand() - 0.5, rand() - 0.5)),
      })
    }
    glowAt(lift(p, 0.15), f, 0.442, mul(blue, 0.67), 17)
    glowAt(lift(p, height * 0.74), f + 5, 0.55, mul(mint, 0.6), 8, 2)
    shower(p, f, mint, 15, 4, V(0, 0.65, -0.82), 1.37, 29, 0.01)
    haze(p, f, V(0.2, 0.53, -1.12), 36 + rand() * 25, 0.34, [0.196, 0.454, 0.668])
    spray(lift(p, 0.17), f + 1, 7, V(0.34, 3.15, -0.88))
    if (i % 5 === 2) lamp(f - 1, f + 38, lift(p, 0.49), ice, 3.43, { rise: 4, fade: 32 })
  }
}
