import { V, add, PI } from '../math.mjs'
import { mul, lift, floor, ringAt } from './ground.mjs'
export function volt(fx, rand) {
  const { point, lamp, trail, glowAt, shower, haze, burst, dustWave, thread, arc, fissure, debris } = fx
  const bolt = [3.984, 2.042, 0.443],
    sun = [4.6, 3.28, 1.484],
    gold = [1.15, 0.51, 0.083]
  const at = (f, y = 0) => point(f, 'hammer', 0.865, y)
  const line = []
  for (let f = 47; f < 83; f += 0.5) {
    const p = floor(at(f), 0.049)
    line.push(p)
    shower(p, f, bolt, 4, 4.5, V(-0.94, 0.35, 0.07), 1.18, 21, 0.009)
    if (f % 2 === 0) {
      haze(p, f, V(-0.71, 0.51, 0.4), 27 + rand() * 19, 0.23, [0.13, 0.094, 0.077])
      glowAt(p, f, 0.29, mul(bolt, 0.86), 5)
    }
  }
  thread(line, 47, 31, 0.049, bolt, { delay: 35, taper: 0.08, style: 1 })
  lamp(46, 87, (f) => floor(at(f), 0.097), gold, 1.6, { rise: 2, fade: 6 })
  trail('hammer', 0.59, 1.05, 76, 111, bolt, { life: 10, power: 0.49, rate: 1.31, flare: 0.09 })
  lamp(84, 137, (f) => at(f), gold, 3.31, { rise: 14, fade: 6 })
  for (let f = 84; f < 135; f += 1.7) {
    const p = at(f),
      q = at(f + 0.75)
    const a = rand() * PI * 2,
      r = 0.26 + rand() * 0.44
    const b = ringAt(q, a, r, rand() * 0.97 - 0.39)
    arc(p, b, f, 4.6, 0.026, bolt, 0.53, 2)
    if (rand() > 0.43) arc(b, at(f + 1.23, rand() - 0.5), f + 0.3, 4, 0.018, sun, 0.6, 1)
    glowAt(p, f, 0.44, mul(gold, 0.53), 6)
    shower(p, f, bolt, 5, 3.3, V(0, -0.24, 0), 0.72, 21, 0.009)
  }
  for (let f of [113, 121, 128, 132]) {
    const p = at(f)
    const q = add(p, V(rand() * 1.6 - 1, 2.76, rand() - 0.5))
    arc(q, p, f, 6, 0.067, sun, 0.34, 4)
    glowAt(p, f, 1.41, mul(bolt, 1.27), 7, 2)
    lamp(f - 0.2, f + 6, p, gold, 5.28, { rise: 0.6, fade: 5 })
  }
  trail('hammer', 0.457, 1.119, 126, 139, bolt, { life: 8, power: 0.78, rate: 2.11, flare: 0.2 })
  const p = floor(at(138))
  burst(p, 137.5, 4.18, bolt, 29, 1)
  burst(p, 139, 2.61, sun, 19)
  burst(p, 143, 2.95, gold, 35, 1)
  fissure(p, 138, bolt, 2.816, 14, 75)
  debris(p, 138, 132, bolt, 1.13)
  dustWave(p, 138, 2.44, 47, [0.151, 0.099, 0.053])
  dustWave(p, 141, 1.33, 19, [0.122, 0.117, 0.111])
  shower(p, 138, sun, 149, 11, V(0.09, 0.28, 0), 1.17, 26, 0.01)
  shower(p, 140, bolt, 95, 6, V(0.19, 0.39, 0), 1.54, 41, 0.01)
  lamp(137.6, 151, lift(p, 0.58), [1, 0.738, 0.44], 26, { rise: 0.68, fade: 12 })
  lamp(138, 181, lift(p, 0.249), gold, 7.9, { rise: 2, fade: 41 })
  glowAt(lift(p, 0.33), 138, 1.37, mul(bolt, 0.723), 9)
  glowAt(lift(p, 0.35), 138, 1.997, mul(sun, 2.72), 8, 2)
  for (let f of [137.3, 138.7, 141, 145]) {
    const a = add(p, V(0.83 * rand() - 0.246, 4.5, rand() - 0.63))
    arc(a, p, f, 6.45, f === 137.3 ? 0.146 : 0.058, sun, 0.24, 5)
  }
  for (let i = 0; i < 22; i++) {
    const a = 2 * PI * rand()
    const l = 0.75 + rand() * 1.64
    const q = ringAt(p, a, l)
    const f = 138 + rand() * 8
    const h = ringAt(lift(p, 0.23 + rand() * 0.7), a, l * 0.62)
    arc(lift(p, 0.02), h, f, 8, 0.037, bolt, 0.62, 1)
    arc(h, q, f + 1, 9, 0.028, bolt, 0.47, 2)
    shower(q, f + 1, bolt, 7, 3.36, V(0.17, 0.5, 0.19), 1.23, 22, 0.009)
    if (i % 3 === 0) glowAt(q, f, 0.63, mul(bolt, 0.71), 21)
  }
}
