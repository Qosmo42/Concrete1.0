import * as THREE from 'three'

/** All values are fractions of model height. Model must stand upright, face +Z, arms in A-pose. */
export interface RigParams {
  shoulderY: number
  shoulderX: number
  handY: number
  handX: number
  hipY: number
  hipX: number
}

export const DEFAULT_RIG: RigParams = {
  shoulderY: 0.76,
  shoulderX: 0.11,
  handY: 0.46,
  handX: 0.24,
  hipY: 0.48,
  hipX: 0.06,
}

export function autoRig(source: THREE.Object3D, p: RigParams = DEFAULT_RIG) {
  source.updateMatrixWorld(true)
  const meshes: THREE.Mesh[] = []
  source.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) throw new Error('This model already has bones.')
    if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh)
  })
  if (meshes.length === 0) throw new Error('No mesh found in this model.')

  const box = new THREE.Box3().setFromObject(source)
  const h = box.max.y - box.min.y
  if (!Number.isFinite(h) || h <= 1e-6) throw new Error('Model has zero height and cannot be rigged.')
  const c = box.getCenter(new THREE.Vector3())
  const at = (x: number, y: number) => new THREE.Vector3(c.x + x * h, box.min.y + y * h, c.z)

  const bones: THREE.Bone[] = []
  const world: THREE.Vector3[] = []
  const segs: { bone: number; a: THREE.Vector3; b: THREE.Vector3; side: number; leg: boolean }[] = []

  const add = (name: string, pos: THREE.Vector3, end: THREE.Vector3, parent = -1, side = 0, leg = false) => {
    const bone = new THREE.Bone()
    bone.name = name
    bone.position.copy(pos)
    if (parent >= 0) {
      bone.position.sub(world[parent])
      bones[parent].add(bone)
    }
    bones.push(bone)
    world.push(pos)
    segs.push({ bone: bones.length - 1, a: pos, b: end, side, leg })
    return bones.length - 1
  }

  const mid = (p.shoulderY + p.hipY) / 2
  const hips = add('Hips', at(0, p.hipY), at(0, p.hipY + 0.05))
  const spine = add('Spine', at(0, mid - 0.05), at(0, mid + 0.05), hips)
  const chest = add('Chest', at(0, mid + 0.06), at(0, p.shoulderY), spine)
  add('Head', at(0, p.shoulderY + 0.07), at(0, 0.97), chest)

  for (const [n, s] of [['Left', 1], ['Right', -1]] as const) {
    const sh = at(s * p.shoulderX, p.shoulderY)
    const hand = at(s * p.handX, p.handY)
    const elbow = sh.clone().lerp(hand, 0.52)
    const arm = add(`${n}Arm`, sh, elbow, chest, s)
    const fore = add(`${n}ForeArm`, elbow, hand, arm, s)
    add(`${n}Hand`, hand, hand.clone().add(hand.clone().sub(elbow).multiplyScalar(0.35)), fore, s)

    const hip = at(s * p.hipX, p.hipY - 0.02)
    const knee = at(s * p.hipX, p.hipY / 2)
    const ankle = at(s * p.hipX, 0.05)
    const up = add(`${n}UpLeg`, hip, knee, hips, s, true)
    const low = add(`${n}Leg`, knee, ankle, up, s, true)
    add(`${n}Foot`, ankle, at(s * p.hipX, 0.01).setZ(c.z + 0.08 * h), low, s, true)
  }

  const root = new THREE.Group()
  root.name = 'RiggedCharacter'
  root.add(bones[0])
  root.updateMatrixWorld(true)

  const skeleton = new THREE.Skeleton(bones)
  const v = new THREE.Vector3()
  const near = new THREE.Vector3()
  const line = new THREE.Line3()

  for (const mesh of meshes) {
    const geo = mesh.geometry.clone()
    geo.morphAttributes = {}
    geo.applyMatrix4(mesh.matrixWorld)
    const pos = geo.getAttribute('position')
    const index = new Uint16Array(pos.count * 4)
    const weight = new Float32Array(pos.count * 4)

    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i)
      const found: [number, number][] = []
      for (const s of segs) {
        if (s.side && (v.x - c.x) * s.side < 0) continue
        if (s.leg && v.y > box.min.y + (p.hipY + 0.03) * h) continue
        line.set(s.a, s.b).closestPointToPoint(v, true, near)
        const d = Math.max(v.distanceTo(near) / h, 0.004)
        found.push([s.bone, d ** -6])
      }
      const top = found.sort((a, b) => b[1] - a[1]).slice(0, 4)
      const sum = top.reduce((acc, x) => acc + x[1], 0)
      if (top.length === 0 || !Number.isFinite(sum) || sum <= 0) {
        index[i * 4] = hips
        weight[i * 4] = 1
      } else {
        top.forEach(([b, w], k) => {
          index[i * 4 + k] = b
          weight[i * 4 + k] = w / sum
        })
      }
    }

    geo.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4))
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4))
    const skinned = new THREE.SkinnedMesh(geo, mesh.material)
    skinned.name = mesh.name
    root.add(skinned)
    skinned.bind(skeleton, new THREE.Matrix4())
  }

  return { root, skeleton, clips: makeClips() }
}

type Pose = (u: number) => Record<string, [number, number, number]>

function clip(name: string, seconds: number, pose: Pose) {
  const times = Array.from({ length: 33 }, (_, i) => (i / 32) * seconds)
  const values: Record<string, number[]> = {}
  const q = new THREE.Quaternion()
  times.forEach((_, i) => {
    for (const [bone, r] of Object.entries(pose((i / 32) * Math.PI * 2))) {
      q.setFromEuler(new THREE.Euler(...r))
      ;(values[bone] ??= []).push(q.x, q.y, q.z, q.w)
    }
  })
  const tracks = Object.entries(values).map(
    ([b, val]) => new THREE.QuaternionKeyframeTrack(`${b}.quaternion`, times, val),
  )
  return new THREE.AnimationClip(name, seconds, tracks)
}

function makeClips() {
  const s = Math.sin
  return [
    clip('Idle', 3, (u) => ({ Chest: [0.02 * s(u), 0, 0], Head: [0, 0.05 * s(u), 0] })),
    clip('Wave', 2, (u) => ({ RightArm: [0, 0, -1.8], RightForeArm: [0, 0, -0.9 + 0.35 * s(3 * u)], Head: [0, 0, 0.06] })),
    clip('Explain', 4, (u) => ({ LeftArm: [-0.4, 0, 0.1], LeftForeArm: [-1 - 0.2 * s(2 * u), 0, 0], Head: [0.05 * s(3 * u), 0.1 * s(u), 0] })),
    clip('Walk', 1, (u) => ({
      LeftUpLeg: [0.4 * s(u), 0, 0],
      RightUpLeg: [-0.4 * s(u), 0, 0],
      LeftLeg: [Math.max(0, -Math.cos(u)) * 0.6, 0, 0],
      RightLeg: [Math.max(0, Math.cos(u)) * 0.6, 0, 0],
      LeftArm: [-0.3 * s(u), 0, 0],
      RightArm: [0.3 * s(u), 0, 0],
    })),
  ]
}
