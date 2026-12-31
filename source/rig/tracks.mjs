import * as T from 'three'

export function channels(rig) {
  const count = rig.tracks[0].length / 8
  const time = Float32Array.from({ length: count }, (_, i) => i / rig.rate)
  const tracks = []
  for (const [node, [name]] of rig.order.entries()) {
    const a = rig.tracks[node]
    const bind = rig.bind[name]
    function sample(path, initial, stride) {
      const size = initial.length
      let fixed = true
      const values = new Float32Array(count * size)
      for (let i = 0; i < count; i++)
        for (let k = 0; k < size; k++) {
          const v = a[8 * i + stride + (path === 'scale' ? 0 : k)]
          values[i * size + k] = v
          if (Math.abs(v - initial[k]) > 1e-6) fixed = false
        }
      if (!fixed) tracks.push({ node, name, path, values })
    }
    sample('translation', bind.p.toArray(), 0)
    sample('rotation', bind.q.toArray(), 3)
    sample('scale', [1, 1, 1], 7)
  }
  return { time, tracks }
}

export function animationClip(rig, { bones, rename = {} } = {}) {
  const { time, tracks } = channels(rig)
  const selected = bones ? new Set(bones) : null
  const output = []
  for (const { name, path, values } of tracks) {
    if (selected && !selected.has(name)) continue
    const property = { translation: 'position', rotation: 'quaternion', scale: 'scale' }[path]
    const Track = path === 'rotation' ? T.QuaternionKeyframeTrack : T.VectorKeyframeTrack
    const target = rename[name] ?? name
    output.push(new Track(target + '.' + property, time, values))
  }
  if (!output.length) throw new RangeError('No animated joints selected')
  const clip = new T.AnimationClip(rig.move.name, rig.move.duration, output)
  clip.userData = { id: rig.move.id, hits: rig.move.hits.map((h) => ({ ...h, time: h.frame / 60 })) }
  return clip
}
