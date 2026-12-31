import { Q, clamp, validateTrack } from '../math.mjs'
import { poseAt } from './solve.mjs'
import { makeArmature, localize } from './skeleton.mjs'
import { simulateSilk } from './silk.mjs'

export function bake(m, rate = 120, debug = false) {
  if (!Number.isInteger(rate) || rate < 30 || rate > 480)
    throw new RangeError('Use a sample rate between 30 and 480 Hz')
  for (const t of [
    'body',
    'left',
    'right',
    'elbow',
    'grip',
    'lead',
    'rear',
    'knees',
    'free',
    'string',
    'contact',
  ]) {
    if (m[t]) validateTrack(m[t], m.id + '/' + t)
  }
  const rig = makeArmature(m.id)
  const N = Math.round(rate * m.duration)
  const samples = Array.from({ length: N + 1 }, (_, i) => poseAt(m, (60 * i) / rate))
  simulateSilk(samples, rate)
  const local = samples.map((c) => localize(rig, c.out))
  const tracks = rig.order.map(([key]) => {
    const curve = new Float32Array((N + 1) * 8)
    let q = null
    for (let i = 0; i <= N; i++) {
      const a = local[i][key]
      const offset = 8 * i
      a.p.toArray(curve, offset)
      if (q && q.dot(a.q) < 0) a.q.set(-a.q.x, -a.q.y, -a.q.z, -a.q.w)
      q = a.q
      q.toArray(curve, offset + 3)
      curve[offset + 7] = a.s
    }
    return curve
  })
  const q = Q()
  function apply(frame) {
    const t = clamp((frame * rate) / 60, 0, N)
    const i = Math.min(Math.floor(t), N - 1),
      f = t - i,
      j = i * 8
    for (let k = 0; k < tracks.length; k++) {
      const a = tracks[k],
        b = rig.list[k]
      b.position.set(
        a[j] + f * (a[j + 8] - a[j]),
        a[j + 1] + f * (a[j + 9] - a[j + 1]),
        a[j + 2] + f * (a[j + 10] - a[j + 2]),
      )
      b.quaternion
        .fromArray(a, j + 3)
        .slerp(q.fromArray(a, j + 11), f)
        .normalize()
      b.scale.setScalar(a[j + 7] + f * (a[j + 15] - a[j + 7]))
    }
    rig.model.updateMatrixWorld(true)
  }
  const result = { ...rig, move: m, apply, tracks, rate }
  if (debug) Object.assign(result, { samples, local })
  return result
}
