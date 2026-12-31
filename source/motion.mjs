import { motion } from './motions/index.mjs'
import { bake } from './rig/bake.mjs'
import { animationClip } from './rig/tracks.mjs'

export { motion, catalog } from './motions/index.mjs'
export { animationClip }
export const bodyJoints = Object.freeze([
  'root',
  'pelvis',
  'spine_1',
  'spine_2',
  'chest',
  'neck',
  'head',
  ...['l', 'r'].flatMap((s) =>
    ['clavicle', 'upperarm', 'lowerarm', 'hand', 'thigh', 'calf', 'foot', 'ball'].map(
      (part) => part + '_' + s,
    ),
  ),
])
export function createClip(id, { rate = 120, bones, rename } = {}) {
  const rig = bake(motion(id), rate)
  try {
    return animationClip(rig, { bones, rename })
  } finally {
    rig.skeleton.dispose()
  }
}
