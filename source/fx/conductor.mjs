import { V, X, Y, mix, mid, add, sub, along, cos, sin, PI, smooth, rot } from '../math.mjs'
import { poseAt } from '../rig/solve.mjs'
import { mul } from './ground.mjs'
export function conductor(move, fx, rand) {
  const cache = new Map()
  function pose(f) {
    if (!cache.has(f)) cache.set(f, poseAt(move, f).out)
    return cache.get(f)
  }
  const point = (f, j, x = 0, y = 0, z = 0) => {
    const k = pose(f)[j]
    return along(k.p, k.q, x, y, z)
  }
  const dir = (f, j) => rot(X, pose(f)[j].q)
  const lightEvents = []
  function lamp(f, end, location, color, power, { rise = 2, fade = 8, variance = 0.13 } = {}) {
    lightEvents.push({ f, end, location, color, power, rise, fade, variance })
  }
  function lightAt(f, lights) {
    const list = []
    for (const v of lightEvents) {
      if (f < v.f || f > v.end) continue
      const amp = v.power * smooth(v.f, v.f + v.rise, f) * smooth(v.end, v.end - v.fade, f)
      const power = amp * (1 + v.variance * (sin(f * 0.83) * 0.68 + 0.35 * cos(1.85 * f)))
      const p = typeof v.location === 'function' ? v.location(f) : v.location
      list.push({ p, power, color: v.color })
    }
    list.sort((a, b) => b.power - a.power)
    for (let i = 0; i < lights.length; i++) {
      const l = lights[i],
        v = list[i]
      l.intensity = v?.power || 0
      if (!v) continue
      l.position.copy(v.p)
      l.color.setRGB(...v.color)
    }
    cache.clear()
  }
  function trail(
    j,
    lo,
    hi,
    f0,
    f1,
    hue,
    { life = 15, power = 1, type = 0, rate = 1, up = 0.11, flare = 0.17, offset = 0 } = {},
  ) {
    const pts = [],
      steps = 4
    for (let f = f0; f <= f1; f += 1 / steps) {
      const a = point(f, j, lo),
        b = point(f, j, hi, offset)
      const v = sub(b, point(f - 0.5, j, hi, offset)).multiplyScalar(120)
      const speed = v.length()
      const r = smooth(f0, f0 + 3, f) * smooth(f1, f1 - 2, f)
      const amp = (0.22 + 0.78 * smooth(0.1, 11, speed)) * r
      pts.push([f, a, b, amp])
      if (rand() < amp * 0.78 * rate) {
        const x = mid(a, b, 0.21 + 0.86 * rand())
        const u = add(V(rand() - 0.5, rand() * 1.12, rand() - 0.5), v, 0.02 + rand() * 0.056)
        fx.emit(
          x,
          f,
          u,
          mix(10, 40, rand()),
          0.003 + 0.011 * rand(),
          mul(hue, 0.39 + rand() * 2.7),
          1.65 + rand() * 2.8,
          1.32,
          0.019,
        )
      }
    }
    fx.wake(pts, {
      life,
      hue,
      power,
      type,
      flare,
      drift: (p, f, u) =>
        V(0.057 * u * sin(f * 0.48), up + u * 0.068 * cos(f), 0.066 * cos(f * 0.31) * u),
    })
  }
  function lance(p, d, f, length, r, c, { spiral = true, life = 14 } = {}) {
    const n = d.clone().normalize(),
      a = V().crossVectors(n, Y).normalize(),
      b = V().crossVectors(a, n)
    const axis = Array.from({ length: 15 }, (_, k) => add(p, n, length * (k / 14 - 0.17)))
    fx.thread(axis, f, life, (t) => r * (1.15 - t), mul(c, 3), { taper: 0.22, delay: 3 })
    for (let i = 0; i < (spiral ? 5 : 2); i++) {
      const off = rand() * PI * 2,
        sgn = rand() < 0.5 ? 1 : -1
      const pts = Array.from({ length: 39 }, (_, k) => {
        const u = k / 38,
          v = off + u * sgn * (spiral ? 9 : 3.1)
        const w = Math.pow(1 - u, 0.66) * r * (1.5 + i * 0.47)
        return add(add(add(p, n, length * u * 0.83), a, w * sin(v)), b, w * cos(v))
      })
      fx.thread(pts, f + i * 0.44, life - 2, r * 0.29, mul(c, 0.72 + rand()), { delay: 4, taper: 0.34 })
    }
    fx.glowAt(p, f, 5.8 * r, mul(c, 0.51), life)
    fx.glowAt(p, f, 12 * r, mul(c, 2.7), life * 0.66, 2)
    fx.shower(p, f, c, 47, 6, n, 0.74, 18, 0.009)
  }
  return { point, dir, lamp, lightAt, trail, lance }
}
