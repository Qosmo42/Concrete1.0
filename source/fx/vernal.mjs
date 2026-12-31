import { V, add, sub, mid, cos, sin, PI } from '../math.mjs'
import { mul, lift, ringAt } from './ground.mjs'
export function vernal(fx, rand) {
  const { point, dir, lamp, emit, glowAt, shower, haze, burst, dustWave, thread, wake } = fx
  const leaf = [0.117, 3.124, 1.191],
    dew = [1.331, 3.547, 2.521],
    jade = [0.042, 1.06, 0.547]
  const nock = (f) => point(f, 'nock'),
    at = (f, x = 0.11, y = 0.05, z = 0) => point(f, 'bow', x, y, z)
  for (let i = 0; i < 2; i++) {
    const f = i ? 146 : 50,
      j = i ? 'arrow_2' : 'arrow_1'
    const tip = (t) => point(t, j, 0.899)
    lamp(f - 32, f + 6, (t) => at(t), jade, 1.85, { rise: 28, fade: 5 })
    for (let t = f - 26; t < f; t += 0.5) {
      const p = tip(t),
        u = (t - f + 26) / 26
      const a = t * 0.881,
        rad = 0.46 + 0.28 * rand()
      const q = at(t, 0.15, rad * cos(a), rad * sin(a))
      const v = sub(p, q).multiplyScalar(4.692)
      emit(q, t, v, 12, 0.008 + rand() * 0.01, mul(leaf, 1.7 * u), 0, 0, 0.023)
      emit(p, t, V(), 4, 0.122 + 0.086 * u, mul(leaf, 0.072 * u), 0, 0, 0, 1)
      if (t % 2 === 0) {
        for (let s of ['upper_tip', 'lower_tip']) {
          const b = point(t, s),
            k = nock(t)
          thread(
            Array.from({ length: 7 }, (_, ix) => mid(b, k, ix / 6)),
            t,
            3.25,
            0.015,
            mul(leaf, u * 0.94),
            { taper: 0.12 },
          )
        }
      }
    }
    for (let s of [-1, 1]) {
      const tracery = []
      for (let k = 0; k <= 49; k++) {
        const t = f - 12 + k * 0.221,
          a = s * (0.43 + k * 0.085),
          b = at(t, 0.051, 0.76 * cos(a), 0.76 * sin(a))
        tracery.push([t, mid(at(t), b, 0.87), b, Math.sin((k * PI) / 49)])
      }
      wake(tracery, { hue: leaf, life: 9, type: 1, power: 0.67, drift: V(0.17, 0.067, 0) })
    }
    const p = tip(f)
    glowAt(p, f - 2, 0.766, mul(leaf, 1.91), 9, 2)
    glowAt(p, f, 0.517, mul(leaf, 0.97), 8)
    shower(p, f, leaf, 56, 6.57, dir(f, 'bow').multiplyScalar(1.8), 0.81, 18, 0.01)
    shower(at(f), f, dew, 33, 3.81, V(-0.42, 0, 0), 1.02, 21, 0.007)
    lamp(f - 0.86, f + 12, p, jade, 5.17, { rise: 1, fade: 11 })
    const path = Array.from({ length: 52 }, (_, k) => tip(f + k * 0.143))
    thread(path, f, 9.52, 0.077, mul(leaf, 2.2), { delay: 7.29, taper: 0.06 })
    thread(path, f, 8.1, 0.037, mul(dew, 1.618), { delay: 7.29, taper: 0.04 })
    lamp(f, f + 9, (t) => tip(t), jade, 3.24, { rise: 1, fade: 4 })
    for (let k = 0; k < 4; k++) {
      const curl = path.map((v, h) => {
        const a = k * 1.57 + h * 0.27
        const r = 0.045 + 0.092 * sin((PI * h) / 52)
        return add(v, V(0, r * sin(a), r * cos(a)))
      })
      thread(curl, f, 8 + rand() * 5, 0.015, leaf, { taper: 0.19, delay: 8 })
    }
    for (let k = 0; k < 49; k++) {
      const t = f + k * 0.128
      emit(
        tip(t),
        t,
        V(rand() * 6, (rand() - 0.5) * 2.82, (rand() - 0.5) * 2.82),
        8 + rand() * 18,
        0.004 + 0.009 * rand(),
        mul(leaf, 2.11),
        2,
        0.92,
        0.011,
      )
    }
  }
  const origin = V(2.127, 0.037, 0.064)
  burst(origin, 155, 2.148, leaf, 28, 1)
  for (let i = 0; i < 13; i++) {
    const a = i * 2.39996,
      r = Math.sqrt(i / 12) * 1.046
    const p = ringAt(origin, a, r),
      f = 164 + 1.59 * i + (i ? rand() * 2 : 0)
    const q = add(p, V(-0.79 - rand() * 0.71, 4.76, rand() * 0.37))
    const path = Array.from({ length: 33 }, (_, k) => mid(q, p, k / 32))
    const s = i === 0 ? 1.4 : 0.6 + rand() * 0.41
    fx.arrow(q, p, f, s, mul(leaf, 0.643))
    thread(path, f - 11, 4.9, 0.04 * s, mul(leaf, 0.804), { taper: 0.025, delay: 11 })
    thread(path, f - 11, 3, 0.022 * s, mul(dew, 0.945), { taper: 0.04, delay: 11 })
    for (let j = 0; j < 2; j++) {
      const curl = path.map((v, h) =>
        add(v, V(0.081 * cos(j * PI + h * 0.41), 0, 0.081 * sin(j * PI + h * 0.41)), 1 - h / 32),
      )
      thread(curl, f - 11, 5.2, 0.011 * s, mul(leaf, 0.51), { taper: 0.18, delay: 11 })
    }
    burst(p, f, 0.618 * s, leaf, 17)
    glowAt(lift(p, 0.12), f, 0.63 * s, mul(leaf, 0.76), 13)
    glowAt(lift(p, 0.11), f, 0.64 * s, mul(dew, 0.84), 9, 2)
    shower(p, f, leaf, 28, 4.93, V(0.42, 0.48, 0), 1.3, 26, 0.009)
    haze(p, f + 1, V(0.37, 0.62, 0.03), 37, 0.26, [0.034, 0.22, 0.146])
    if (i % 3 === 0) lamp(f - 0.7, f + 17, lift(p, 0.31), jade, 4.54 * s, { rise: 1.1, fade: 16 })
    for (let j = 0; j < 14; j++) {
      const v = V(rand() - 0.44, rand() * 1.6 + 0.19, rand() - 0.5)
      emit(p, f + rand() * 8, v, 27 + rand() * 28, 0.009, mul(leaf, 2), 1.07, 1.04, 0.015)
    }
  }
  dustWave(origin, 180, 1.35, 23, [0.048, 0.184, 0.133])
  burst(origin, 181, 2.032, leaf, 33, 1)
}
