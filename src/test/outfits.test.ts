import { describe, it, expect } from 'vitest'
import * as THREE from 'three'
import {
  applyBodyPartVisibility,
  bindOutfitToBaseSkeleton,
  classifyBodyPart,
  collectBoneNames,
  groupBodyParts,
  matchSkeletons,
  normalizeBoneName,
  parseTrackTarget,
  retargetClip,
  retargetClipsForSkeleton,
} from '../lib/outfits'

function makeRig(names: string[]) {
  const root = new THREE.Group()
  const bones: THREE.Bone[] = []
  let parent: THREE.Object3D = root
  for (const name of names) {
    const bone = new THREE.Bone()
    bone.name = name
    parent.add(bone)
    bones.push(bone)
    parent = bone
  }
  const geo = new THREE.BoxGeometry(1, 2, 1)
  const skinIndex = new Float32Array(geo.attributes.position.count * 4)
  const skinWeight = new Float32Array(geo.attributes.position.count * 4)
  for (let i = 0; i < geo.attributes.position.count; i++) skinWeight[i * 4] = 1
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4))
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4))

  const mat = new THREE.MeshStandardMaterial()
  const mesh = new THREE.SkinnedMesh(geo, mat)
  mesh.name = 'Character_Mesh'
  const skeleton = new THREE.Skeleton(bones)
  mesh.add(bones[0])
  mesh.bind(skeleton)
  root.add(mesh)
  return { root, bones, mesh }
}

describe('normalizeBoneName', () => {
  it('strips Mixamo, Armature, slash hierarchy, and namespace prefixes', () => {
    expect(normalizeBoneName('mixamorig:Hips')).toBe('hips')
    expect(normalizeBoneName('mixamorig_LeftArm')).toBe('leftarm')
    expect(normalizeBoneName('Armature|Spine_01')).toBe('spine_01')
    expect(normalizeBoneName('Root/Rig/UpperArm.L')).toBe('upperarm_l')
    expect(normalizeBoneName('chr1:Head')).toBe('head')
  })
})

describe('matchSkeletons & bindOutfitToBaseSkeleton', () => {
  it('matches exact and normalized bone names and detects missing bones', () => {
    const base = ['Hips', 'Spine', 'Head', 'LeftArm', 'RightArm']
    const exact = matchSkeletons(base, ['Hips', 'Spine', 'Head'])
    expect(exact.compatible).toBe(true)
    expect(exact.missing).toEqual([])
    expect(exact.ratio).toBe(1)

    const prefixed = matchSkeletons(base, ['mixamorig:Hips', 'mixamorig:Spine', 'Tail'])
    expect(prefixed.matched).toBe(2)
    expect(prefixed.missing).toEqual(['Tail'])
    expect(prefixed.compatible).toBe(true)

    const incompatible = matchSkeletons(base, ['Wing1', 'Wing2', 'Wing3'])
    expect(incompatible.compatible).toBe(false)
    expect(incompatible.ratio).toBe(0)
  })

  it('rebinds a SkinnedMesh outfit onto the base character bones (even with Mixamo prefixes)', () => {
    const base = makeRig(['Hips', 'Spine', 'Head'])
    const outfit = makeRig(['mixamorig:Head', 'mixamorig:Hips', 'mixamorig:Spine']) // different order + prefix!
    outfit.mesh.name = 'Jacket'

    expect(collectBoneNames(base.root)).toEqual(['Hips', 'Spine', 'Head'])

    const summary = bindOutfitToBaseSkeleton(outfit.root, base.root)
    expect(summary.totalSkinned).toBe(1)
    expect(summary.boundMeshes).toBe(1)
    expect(summary.matchedBones).toBe(3)
    expect(summary.totalOutfitBones).toBe(3)
    expect(summary.missingBones).toEqual([])
    expect(summary.exactMatch).toBe(true)

    // Verify bones in the outfit skeleton are literally the base character Bone instances.
    expect(outfit.mesh.skeleton.bones[0]).toBe(base.bones[2]) // Head
    expect(outfit.mesh.skeleton.bones[1]).toBe(base.bones[0]) // Hips
    expect(outfit.mesh.skeleton.bones[2]).toBe(base.bones[1]) // Spine
  })

  it('reports partial matches honestly when an outfit has extra unmatched bones', () => {
    const base = makeRig(['Hips', 'Spine'])
    const outfit = makeRig(['Hips', 'Spine', 'CapeTip'])
    const summary = bindOutfitToBaseSkeleton(outfit.root, base.root)
    expect(summary.exactMatch).toBe(false)
    expect(summary.matchedBones).toBe(2)
    expect(summary.missingBones).toEqual(['CapeTip'])
  })
})

describe('body-part grouping & visibility (anti-clipping)', () => {
  it('classifies common character mesh names and respects group order', () => {
    expect(classifyBodyPart('Character_Head_Geo').id).toBe('head')
    expect(classifyBodyPart('longHairMesh').id).toBe('hair')
    expect(classifyBodyPart('Body_Torso_Top').id).toBe('torso')
    expect(classifyBodyPart('LeftHand', 'LeatherGlove').id).toBe('hands')
    expect(classifyBodyPart('Legs_Pants').id).toBe('legs')
    expect(classifyBodyPart('Boots_L').id).toBe('feet')
    expect(classifyBodyPart('Sword_Mesh').id).toBe('accessories')
    expect(classifyBodyPart('Custom_Mesh_42').id).toBe('other')

    const groups = groupBodyParts([
      { name: 'Boots_L' },
      { name: 'Head_Main' },
      { name: 'Torso_Skin' },
      { name: 'Boots_R' },
    ])
    expect(groups.map((g) => `${g.id}:${g.meshCount}`)).toEqual(['head:1', 'torso:1', 'feet:2'])
  })

  it('hides and restores base meshes by group and by individual mesh name', () => {
    const root = new THREE.Group()
    const head = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())
    head.name = 'Head_Mesh'
    const torso = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())
    torso.name = 'Torso_Mesh'
    const legs = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())
    legs.name = 'Legs_Mesh'
    root.add(head, torso, legs)

    expect(applyBodyPartVisibility(root, new Set(['torso']), new Set(['Legs_Mesh']))).toBe(2)
    expect(head.visible).toBe(true)
    expect(torso.visible).toBe(false)
    expect(legs.visible).toBe(false)

    expect(applyBodyPartVisibility(root, new Set(), new Set())).toBe(0)
    expect(torso.visible).toBe(true)
    expect(legs.visible).toBe(true)
  })
})

describe('animation retargeting across outfits', () => {
  it('parses standard, Mixamo, and Blender dot-suffixed track targets', () => {
    expect(parseTrackTarget('Hips.position')).toEqual({ node: 'Hips', property: 'position' })
    expect(parseTrackTarget('mixamorig:LeftArm.quaternion')).toEqual({
      node: 'mixamorig:LeftArm',
      property: 'quaternion',
    })
    expect(parseTrackTarget('UpperArm.L.quaternion')).toEqual({
      node: 'UpperArm.L',
      property: 'quaternion',
    })
    expect(parseTrackTarget('Face.morphTargetInfluences[smile]')).toEqual({
      node: 'Face',
      property: 'morphTargetInfluences[smile]',
    })
  })

  it('retargets compatible tracks and drops tracks missing on target skeleton', () => {
    const tPos = new THREE.VectorKeyframeTrack('mixamorig:Hips.position', [0, 1], [0, 0, 0, 0, 1, 0])
    const tRot = new THREE.QuaternionKeyframeTrack('mixamorig:Spine.quaternion', [0, 1], [0, 0, 0, 1, 0, 0.5, 0, 0.866])
    const tMissing = new THREE.QuaternionKeyframeTrack('ExtraTail.quaternion', [0, 1], [0, 0, 0, 1, 0, 0, 0, 1])
    const clip = new THREE.AnimationClip('Walk', 1, [tPos, tRot, tMissing])

    const res = retargetClip(clip, ['Hips', 'Spine', 'Head'])
    expect(res.retargetedTracks).toBe(2)
    expect(res.droppedTracks).toBe(1)
    expect(res.clip.name).toBe('Walk')
    expect(res.clip.tracks.map((t) => t.name)).toEqual(['Hips.position', 'Spine.quaternion'])
    // Original clip must not be mutated
    expect(clip.tracks[0].name).toBe('mixamorig:Hips.position')
  })

  it('batch-retargets clips and omits clips with zero matching tracks', () => {
    const valid = new THREE.AnimationClip('Idle', 1, [
      new THREE.VectorKeyframeTrack('Armature|Hips.position', [0, 1], [0, 0, 0, 0, 0.1, 0]),
    ])
    const incompatible = new THREE.AnimationClip('TailWag', 1, [
      new THREE.QuaternionKeyframeTrack('Tail.quaternion', [0, 1], [0, 0, 0, 1, 0, 0, 0, 1]),
    ])
    const batch = retargetClipsForSkeleton([valid, incompatible], ['Hips', 'Spine'])
    expect(batch.clips.map((c) => c.name)).toEqual(['Idle'])
    expect(batch.totalTracks).toBe(2)
    expect(batch.retargetedTracks).toBe(1)
    expect(batch.droppedTracks).toBe(1)
  })
})
