import * as T from 'three'
import { V, rot, sub } from '../math.mjs'
export const sizes = {
  femur: 0.465,
  tibia: 0.452,
  arm: 0.318,
  forearm: 0.359,
  hip: 0.108,
  ankle: 0.089,
  shoulder: 0.209,
}
export const bands = [
  { count: 16, length: 1.142, width: 0.111 },
  { count: 14, length: 0.935, width: 0.083 },
]
export const side = (s) => (s > 0 ? 'r' : 'l')
export const tails = (k, i) => 'tail_' + (k + 1) + '_' + String(i).padStart(2, '0')
export const digits = ['index', 'middle', 'ring', 'pinky']
export const fingerRoot = (i) => V(0.008 - i * 0.0008, 0.034 - i * 0.024, 0.036)
export const digitSize = (i) => [1, 1.06, 0.99, 0.84][i]
export const scarfPin = V(-0.103, 0.023, 0.018)

export function makeArmature(type) {
  const model = new T.Group()
  model.name = 'Kestrel'
  const list = [],
    joints = {},
    order = []
  function bone(name, parent, x = 0, y = 0, z = 0) {
    const b = new T.Bone()
    b.name = name
    b.position.set(x, y, z)
    joints[name] = b
    list.push(b)
    order.push([name, parent])
    ;(parent ? joints[parent] : model).add(b)
    return b
  }
  const l = sizes
  bone('root', null)
  bone('pelvis', 'root', 0, l.ankle + l.femur + l.tibia)
  bone('spine_1', 'pelvis', 0, 0.1)
  bone('spine_2', 'spine_1', 0, 0.133)
  bone('chest', 'spine_2', 0, 0.127)
  bone('neck', 'chest', 0.004, 0.194)
  bone('head', 'neck', 0.02, 0.058)
  for (const s of [-1, 1]) {
    const k = '_' + side(s)
    bone('clavicle' + k, 'chest', 0, 0.123, 0.065 * s)
    bone('upperarm' + k, 'clavicle' + k, 0, -0.003, (l.shoulder - 0.065) * s)
    bone('lowerarm' + k, 'upperarm' + k, 0, -l.arm)
    bone('hand' + k, 'lowerarm' + k, 0, -l.forearm)
    bone('thigh' + k, 'pelvis', 0, 0, s * l.hip)
    bone('calf' + k, 'thigh' + k, 0, -l.femur)
    bone('foot' + k, 'calf' + k, 0, -l.tibia)
    bone('ball' + k, 'foot' + k, 0.119, -0.057, 0)
  }
  for (let k = 0; k < bands.length; k++) {
    const b = bands[k]
    for (let i = 0; i <= b.count; i++) {
      if (i === 0) bone(tails(k, i), 'neck', ...scarfPin.toArray())
      else bone(tails(k, i), tails(k, i - 1), -b.length / b.count)
    }
  }
  if (type === 'daggers') {
    bone('dagger_r', 'hand_r')
    bone('dagger_l', 'hand_l')
  } else if (type === 'bow') {
    for (let k = 0; k < 4; k++) {
      const j = digits[k],
        r = digitSize(k)
      bone(j + '_1_r', 'hand_r', ...fingerRoot(k).toArray())
      bone(j + '_2_r', j + '_1_r', 0.035 * r)
      bone(j + '_3_r', j + '_2_r', 0.026 * r)
    }
    bone('bow', 'hand_l')
    bone('nock', 'bow', -0.187, 0.049)
    bone('upper_tip', 'bow', -0.187, 0.817)
    bone('lower_tip', 'bow', -0.187, -0.719)
    bone('arrow_1', 'root')
    bone('arrow_2', 'root')
  } else bone(type, 'hand_' + (type === 'hammer' ? 'r' : 'l'))
  model.updateMatrixWorld(true)
  const skeleton = new T.Skeleton(list)
  const bind = Object.fromEntries(
    list.map((j) => [j.name, { p: j.position.clone(), q: j.quaternion.clone() }]),
  )
  return { model, list, joints, skeleton, bind, order, type }
}
export function localize(rig, pose) {
  const out = {}
  for (const [name, parent] of rig.order) {
    const value = pose[name]
    if (!value) throw Error('Missing joint: ' + name)
    let { p, q } = value
    if (parent) {
      const a = pose[parent],
        inv = a.q.clone().invert()
      p = rot(sub(p, a.p), inv)
      q = inv.multiply(q).normalize()
    }
    out[name] = { p, q, s: value.s || 1 }
  }
  return out
}
export function applyPose(rig, pose) {
  for (const bone of rig.list) {
    const { p, q, s } = pose[bone.name]
    bone.position.copy(p)
    bone.quaternion.copy(q)
    bone.scale.setScalar(s || 1)
  }
  rig.model.updateMatrixWorld(true)
}
