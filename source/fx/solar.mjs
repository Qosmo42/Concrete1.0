import { V, add, sub, mid, cos, sin, PI, smooth } from '../math.mjs'
import { mul, lift, floor, ringAt } from './ground.mjs'
export function solar(fx, rand) {
  const { point, dir, lamp, trail, lance, emit, glowAt, shower, haze, burst, fissure, dustWave, debris } =
    fx
  const fire = [3.23, 0.381, 0.016],
    wheat = [4.69, 1.673, 0.271],
    copper = [1, 0.172, 0.018]
  const at = (f, x = 1.323) => point(f, 'greatsword', x)
  const tip = at(49, 1.37)
  trail('greatsword', 0.28, 1.39, 34, 52, fire, { life: 7, power: 0.69 })
  lance(tip, dir(49, 'greatsword'), 47, 1.25, 0.092, fire, { spiral: false, life: 12 })
  lamp(31, 60, (f) => at(f, 1), copper, 1.69, { rise: 14, fade: 11 })
  lamp(47, 61, tip, copper, 4.21, { rise: 2, fade: 12 })
  trail('greatsword', 0.204, 1.407, 64, 131, fire, { life: 15, power: 0.776, rate: 1.53, up: 0.3 })
  lamp(65, 135, (f) => at(f, 0.98), copper, 3.52, { rise: 8, fade: 10 })
  for (let f = 64; f < 160; f += 0.26) {
    const height = smooth(65, 78, f) * (0.86 - 0.58 * smooth(121, 133, f) + 0.92 * smooth(142, 154, f))
    const p = at(f, 0.48 + 0.92 * rand())
    const v = add(V(rand() - 0.5, 0.49 + rand() * 2, rand() - 0.5), sub(p, at(f - 0.2, 0.93)), 1.16)
    emit(
      p,
      f,
      v,
      6 + rand() * 12,
      0.033 + 0.133 * height * rand(),
      mul(fire, 0.22 + 0.4 * height),
      0,
      1.13,
      0,
      4,
    )
  }
  for (let f of [90, 110]) {
    const p = at(f)
    shower(p, f, wheat, 42, 6.7, V(0.4, 0.15, -0.7), 0.67, 17, 0.009)
    glowAt(p, f, 1.09, mul(wheat, 1.15), 8, 2)
    lamp(f - 1, f + 9, p, copper, 3.84, { rise: 1 })
  }
  lamp(126, 163, (f) => at(f, 1.01), copper, 3.1, { rise: 17, fade: 3 })
  trail('greatsword', 0.31, 1.41, 148, 161, fire, {
    life: 13,
    power: 0.873,
    rate: 2,
    flare: 0.23,
    up: 0.12,
  })
  const p = floor(at(160, 1.27))
  burst(p, 159, 3.03, fire, 28)
  burst(p, 163, 2.11, wheat, 26)
  fissure(p, 159, fire, 1.851, 9, 68)
  debris(p, 159, 58, fire, 0.7)
  dustWave(p, 159, 1.54, 32, [0.155, 0.073, 0.036])
  shower(p, 159, wheat, 148, 8, V(0.11, 0.22, 0), 1.4, 34, 0.012)
  lamp(158, 192, lift(p, 0.52), copper, 12.3, { rise: 2, fade: 31 })
  glowAt(lift(p, 0.18), 159, 1.09, mul(fire, 1.26), 17)
  glowAt(lift(p, 0.22), 159, 2.1, mul(wheat, 3.15), 11, 2)
  for (let i = 0; i < 97; i++) {
    const a = 2 * PI * rand(),
      s = rand()
    const q = ringAt(p, a, s * 0.72)
    const v = V(s * cos(a) * 2.61, 0.64 + rand() * (5.39 - 2 * s), s * sin(a) * 2.61)
    const f = 159 + rand() * 12
    emit(
      q,
      f,
      v,
      14 + rand() * 19,
      0.097 + 0.23 * rand(),
      mul(fire, 0.14 + 0.64 * rand()),
      4.1,
      1.78,
      0,
      4,
    )
    if (i % 3 === 0)
      haze(q, f + 5, v.multiplyScalar(0.64), 35 + rand() * 24, 0.24 + rand() * 0.28, [0.087, 0.066, 0.06])
  }
  for (const s of [-1, 1]) {
    const q = ringAt(p, s * 1.37, 1.1)
    lamp(164, 202, lift(q, 0.19), copper, 1.3, { rise: 5, fade: 29 })
    for (let j = 0; j < 26; j++) {
      const w = mid(p, q, rand())
      emit(
        w,
        161 + rand() * 29,
        V(0.16, 0.57 + rand(), rand() * 0.31),
        20 + rand() * 14,
        0.09 + rand() * 0.096,
        mul(fire, 0.314),
        0,
        2.3,
        0,
        4,
      )
    }
  }
}
