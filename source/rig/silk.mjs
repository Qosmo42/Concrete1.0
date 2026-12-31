import {
  V,
  Q,
  X,
  Y,
  PI,
  sin,
  cos,
  sub,
  add,
  rot,
  mid,
  along,
  clamp,
  projectOff,
  basis,
  cross,
  rx,
  smooth,
} from '../math.mjs'
import { bands, tails } from './skeleton.mjs'
import { attachment } from './solve.mjs'

export function simulateSilk(samples, rate) {
  const N = samples.length - 1
  const pins = samples.map(attachment),
    dt = 1 / rate
  const hull = samples.map((c) => [
    [along(c.head, c.out.head.q, 0.009, 0.094), 0.172],
    [along(c.head, c.out.head.q, 0.084, 0.046), 0.143],
    [along(c.chest, c.tq, 0, 0.047), 0.21],
    [along(c.chest, c.tq, 0, -0.117), 0.177],
    [c.out.upperarm_l.p, 0.135],
    [c.out.upperarm_r.p, 0.135],
    [c.out.lowerarm_l.p, 0.097],
    [c.out.lowerarm_r.p, 0.097],
    [c.center, 0.174],
  ])
  const behind = samples.map((c) => {
    const w = rot(V(-1, 0.08, 0), c.out.neck.q)
    return w.lerp(rot(V(-1, 0.0, 0), c.out.head.q), 0.28).normalize()
  })
  const wrap = (i) => ((i % N) + N) % N
  for (let k = 0; k < 2; k++) {
    const { count: n, length } = bands[k],
      l = length / n
    const p = Array.from({ length: n + 1 }, (_, i) => add(pins[0].p, X, -l * i))
    const prev = p.map((a) => a.clone()),
      tmp = V()
    const side = k === 0 ? 1 : -1
    const tangent = X.clone(),
      normal = Y.clone()
    const guide = p.map(() => V())
    const tmpq = Q()
    for (let step = -Math.round(rate * 1.1); step < N; step++) {
      const i = wrap(step),
        pin = pins[i],
        a = samples[i],
        t = (2 * PI * i) / N
      const speed = (behind[wrap(i + 4)].distanceTo(behind[wrap(i - 4)]) * rate) / 8
      const spin = smooth(2, 10, speed)
      const air = clamp(
        (samples[wrap(i + 1)].center.x - samples[wrap(i - 1)].center.x) * rate * 0.5,
        -4,
        5,
      )
      const collar = pin.p
      p[0].copy(collar)
      guide[0].copy(collar)
      for (let j = 1; j <= n; j++) {
        const u = j / n,
          b = p[j],
          b0 = prev[j],
          vel = sub(b, b0).multiplyScalar(Math.pow(0.943, 120 * dt))
        b0.copy(b)
        const wave = 4 * t - 6.7 * u + k * 1.02 - 0.411
        const curl = sin(wave) * 0.68 + sin(7 * t - 9 * u + k * 0.93) * 0.34
        const late = i - rate * (0.009 + 0.067 * u) * smooth(0.03, 0.44, u),
          idx = Math.floor(late)
        const dir = mid(behind[wrap(idx)], behind[wrap(idx + 1)], late - idx).normalize()
        const flank = cross(dir, Y).normalize()
        dir.addScaledVector(flank, side * (0.24 + 0.075 * cos(4 * t + u * 5)))
        dir.y += side * 0.112 + 0.06
        const draft = V(
          -1,
          -0.06 + 0.162 * side + 0.68 * curl - 0.24,
          0.09 + 0.1 * cos(wave + 0.8) - side * 0.09,
        )
        dir.lerp(draft, (1 - spin * 0.86) * (0.23 + 0.61 * smooth(0.08, 0.57, u))).normalize()
        guide[j].copy(guide[j - 1]).addScaledVector(dir, l)
        const drift = V(
          -28 - air * 3.8 + 4 * cos(wave),
          -13.2 + 0.66 * air + 4.29 * side + curl * 42,
          2 - side * (4 + u) + sin(wave + 0.8) * 7,
        )
        const tether =
          (2800 * (1 - smooth(0.02, 0.31, u)) + spin * (710 - 425 * u) + 79) * (120 * dt) ** 2
        b.add(vel)
          .addScaledVector(drift, dt * dt)
          .lerp(guide[j], Math.min(0.55, tether / 14400))
      }
      function deflect(b) {
        for (const [pt, R] of hull[i]) {
          if (b.distanceToSquared(pt) >= R * R) continue
          tmp.copy(b).sub(pt)
          const len = Math.max(0.0001, tmp.length())
          b.addScaledVector(tmp, (R - len) / len)
        }
        b.y = Math.max(b.y, 0.072)
      }
      for (let h = 0; h < 9; h++) {
        for (let j = 1; j < n; j++) {
          const u = j / n
          tmp
            .copy(p[j - 1])
            .lerp(p[j + 1], 0.5)
            .sub(p[j])
            .multiplyScalar(0.161 * (1 - 0.5 * u))
          p[j].add(tmp)
          if (j > 1) p[j - 1].addScaledVector(tmp, -0.5)
          p[j + 1].addScaledVector(tmp, -0.5)
        }
        for (let j = 1; j <= n; j++) {
          const b = p[j],
            b0 = p[j - 1]
          tmp.copy(b).sub(b0)
          const r = tmp.length()
          tmp.multiplyScalar((r - l) / Math.max(0.0001, r))
          if (j === 1) b.sub(tmp)
          else {
            b.addScaledVector(tmp, -0.55)
            b0.addScaledVector(tmp, 0.45)
          }
          if (j <= 4) b.lerp(guide[j], (0.16 + 0.12 * spin) * (1 - smooth(0, 5, j)))
          deflect(b)
        }
      }
      for (let j = 1; j <= n; j++) {
        const b = p[j],
          b0 = p[j - 1]
        for (let it = 0; it < 2; it++) {
          tmp.copy(b).sub(b0).setLength(l)
          b.copy(b0).add(tmp)
          deflect(b)
        }
        tmp.copy(b).sub(b0).setLength(l)
        b.copy(b0).add(tmp)
      }
      const rootX = sub(p[0], p[1]).normalize()
      normal.applyQuaternion(tmpq.setFromUnitVectors(tangent, rootX))
      tangent.copy(rootX)
      const goal = projectOff(Y, rootX)
      const alpha = Math.atan2(cross(normal, goal).dot(rootX), normal.dot(goal))
      normal.applyAxisAngle(rootX, clamp(alpha, -0.135, 0.135) * goal.length())
      let x = rootX,
        y = normal.clone()
      for (let j = 0; j <= n; j++) {
        const newX = sub(p[Math.max(0, j - 1)], p[Math.min(n, j + 1)]).normalize()
        y.applyQuaternion(tmpq.setFromUnitVectors(x, newX))
        y = projectOff(y, newX).normalize()
        x = newX
        const u = j / n
        const twist = -17 + side * (8 + u * 9) + 25 * sin(3 * t - 4 * u + k) + 17 * sin(6 * t - 9 * u + k)
        const q = basis(x, y, cross(x, y)).multiply(rx(twist))
        if (step >= 0) a.put(tails(k, j), p[j].clone(), q)
      }
    }
    for (let j = 0; j <= n; j++) {
      const id = tails(k, j),
        b = samples[0].out[id]
      samples[N].put(id, b.p.clone(), b.q.clone())
    }
  }
}
