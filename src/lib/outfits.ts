import * as THREE from 'three'

export interface BoneMatchSummary {
  boundMeshes: number
  totalSkinned: number
  matchedBones: number
  totalOutfitBones: number
  missingBones: string[]
  exactMatch: boolean
}

export interface SkeletonMatchResult {
  matched: number
  totalOutfitBones: number
  missing: string[]
  extra: string[]
  ratio: number
  compatible: boolean
}

export interface BodyPartGroup {
  id: string
  label: string
  meshNames: string[]
  meshCount: number
}

export interface RetargetResult {
  clip: THREE.AnimationClip
  retargetedTracks: number
  droppedTracks: number
}

export interface RetargetBatchResult {
  clips: THREE.AnimationClip[]
  totalTracks: number
  retargetedTracks: number
  droppedTracks: number
}

/**
 * Strips common rig prefixes (Mixamo, Blender Armature, namespaces) so bones exported
 * from different tools still match cleanly.
 */
export function normalizeBoneName(name: string): string {
  return name
    .trim()
    .replace(/^.*\//, '') // strip slash hierarchy prefix e.g. Root/Armature/Hips
    .replace(/^.*\|/, '') // strip pipe hierarchy prefix e.g. Armature|Hips
    .replace(/^[^:]+:/, '') // strip namespace prefix e.g. mixamorig:Hips or chr1:Hips
    .replace(/^(mixamorig_|mixamorig\d*_|armature_|rig_)/i, '')
    .toLowerCase()
    .replace(/[\s.-]+/g, '_')
}

/** Lists all unique bone names found in a Three.js hierarchy (both Bone nodes and SkinnedMesh skeletons). */
export function collectBoneNames(root: THREE.Object3D): string[] {
  const seen = new Set<string>()
  root.traverse((obj) => {
    if ((obj as THREE.Bone).isBone && obj.name) seen.add(obj.name)
    const skinned = obj as THREE.SkinnedMesh
    if (skinned.isSkinnedMesh && skinned.skeleton) {
      for (const bone of skinned.skeleton.bones) {
        if (bone?.name) seen.add(bone.name)
      }
    }
  })
  return [...seen]
}

/** Maps exact and normalized bone names to their Bone instances on a rig. */
export function buildBoneLookup(root: THREE.Object3D): {
  exact: Map<string, THREE.Bone>
  normalized: Map<string, THREE.Bone>
} {
  const exact = new Map<string, THREE.Bone>()
  const normalized = new Map<string, THREE.Bone>()

  const register = (bone: THREE.Bone) => {
    if (!bone?.name) return
    if (!exact.has(bone.name)) exact.set(bone.name, bone)
    const norm = normalizeBoneName(bone.name)
    if (norm && !normalized.has(norm)) normalized.set(norm, bone)
  }

  root.traverse((obj) => {
    if ((obj as THREE.Bone).isBone) register(obj as THREE.Bone)
    const skinned = obj as THREE.SkinnedMesh
    if (skinned.isSkinnedMesh && skinned.skeleton) {
      for (const bone of skinned.skeleton.bones) register(bone)
    }
  })

  return { exact, normalized }
}

/** Compares outfit bone names against base body bone names. */
export function matchSkeletons(baseBoneNames: string[], outfitBoneNames: string[]): SkeletonMatchResult {
  if (outfitBoneNames.length === 0) {
    return { matched: 0, totalOutfitBones: 0, missing: [], extra: [], ratio: 0, compatible: false }
  }
  const baseExact = new Set(baseBoneNames)
  const baseNorm = new Set(baseBoneNames.map(normalizeBoneName))
  const outfitNorm = new Set(outfitBoneNames.map(normalizeBoneName))

  let matched = 0
  const missing: string[] = []
  for (const b of outfitBoneNames) {
    if (baseExact.has(b) || baseNorm.has(normalizeBoneName(b))) matched++
    else missing.push(b)
  }
  const extra = baseBoneNames.filter((b) => !outfitNorm.has(normalizeBoneName(b)))
  const ratio = matched / outfitBoneNames.length
  return {
    matched,
    totalOutfitBones: outfitBoneNames.length,
    missing,
    extra,
    ratio,
    compatible: matched > 0 && ratio >= 0.5,
  }
}

/**
 * Rebinds every SkinnedMesh inside an outfit GLB to the matching Bone instances of the base body.
 * Once bound, the base AnimationMixer animates the outfit in exact lockstep with zero extra mixer cost.
 */
export function bindOutfitToBaseSkeleton(
  outfitRoot: THREE.Object3D,
  baseRoot: THREE.Object3D,
): BoneMatchSummary {
  const { exact, normalized } = buildBoneLookup(baseRoot)
  let totalSkinned = 0
  let boundMeshes = 0
  const seenBones = new Set<string>()
  const matchedBones = new Set<string>()
  const missingBones = new Set<string>()

  // Make sure base matrices are current before computing bind references.
  baseRoot.updateMatrixWorld(true)
  outfitRoot.updateMatrixWorld(true)

  outfitRoot.traverse((obj) => {
    const skinned = obj as THREE.SkinnedMesh
    if (!skinned.isSkinnedMesh || !skinned.skeleton) return
    totalSkinned++

    const srcBones = skinned.skeleton.bones
    const mapped: THREE.Bone[] = []
    let meshMatches = 0

    for (const bone of srcBones) {
      const name = bone?.name ?? ''
      if (name) seenBones.add(name)
      const target = exact.get(name) ?? normalized.get(normalizeBoneName(name))
      if (target) {
        mapped.push(target)
        meshMatches++
        if (name) matchedBones.add(name)
      } else {
        mapped.push(bone)
        if (name) missingBones.add(name)
      }
    }

    if (meshMatches > 0) {
      // Preserve inverse bind matrices from the outfit rig so proportions stay exact.
      const inverses = skinned.skeleton.boneInverses.map((m) => m.clone())
      const nextSkeleton = new THREE.Skeleton(mapped, inverses)
      skinned.bind(nextSkeleton, skinned.bindMatrix.clone())
      skinned.skeleton.update()
      boundMeshes++
    }
  })

  return {
    boundMeshes,
    totalSkinned,
    matchedBones: matchedBones.size,
    totalOutfitBones: seenBones.size,
    missingBones: [...missingBones],
    exactMatch: totalSkinned > 0 && missingBones.size === 0 && matchedBones.size > 0,
  }
}

interface PartRule {
  id: string
  label: string
  re: RegExp
}

// Ordered from most specific (hair/hands/feet/accessories) to broader regions (torso/legs).
const PART_RULES: PartRule[] = [
  { id: 'hair', label: 'Hair', re: /\b(hair|bangs|ponytail|braid|bun|beard|mustache|moustache|eyebrow|eyelash|brow|lash|fur)\b/i },
  { id: 'head', label: 'Head', re: /\b(head|face|skull|jaw|mouth|teeth|tooth|tongue|eye|eyes|iris|cornea|pupil|ear|ears|nose|cheek|chin|lip|lips)\b/i },
  { id: 'hands', label: 'Hands', re: /\b(hand|hands|wrist|finger|fingers|thumb|palm|glove|gloves|gauntlet|mitt)\b/i },
  { id: 'arms', label: 'Arms', re: /\b(arm|arms|bicep|tricep|forearm|elbow|sleeve|sleeves|shoulder|pauldrons?)\b/i },
  { id: 'feet', label: 'Feet', re: /\b(foot|feet|toe|toes|ankle|heel|shoe|shoes|boot|boots|sneaker|sandal|sock|socks)\b/i },
  { id: 'legs', label: 'Legs', re: /\b(leg|legs|thigh|calf|calves|knee|knees|shin|hip|hips|pelvis|pant|pants|trouser|jeans|short|shorts|skirt|greave)\b/i },
  { id: 'accessories', label: 'Accessories', re: /\b(hat|cap|helmet|helm|crown|mask|glasses|sunglasses|goggle|bag|backpack|belt|buckle|cape|cloak|scarf|wing|wings|tail|horn|horns|weapon|sword|axe|shield|bow|gun|staff|ring|necklace|pendant|earring|watch|jewelry|jewellery|holster)\b/i },
  { id: 'torso', label: 'Torso', re: /\b(torso|chest|breast|belly|abdomen|stomach|waist|spine|back|neck|rib|collar|shirt|tshirt|tee|top|jacket|coat|vest|hoodie|sweater|dress|robe|tunic|armor|armour|cuirass|suit)\b/i },
]

const GROUP_ORDER = ['head', 'hair', 'torso', 'arms', 'hands', 'legs', 'feet', 'accessories', 'other']

function tokenizeName(name: string): string {
  return name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2') // camelCase -> words
    .replace(/[_\-.:/|]+/g, ' ')
    .replace(/\d+/g, ' ')
    .toLowerCase()
}

/** Classifies a character mesh into a hide/show body-part group based on mesh and material names. */
export function classifyBodyPart(meshName: string, materialName = ''): { id: string; label: string } {
  const combined = `${tokenizeName(meshName)} ${tokenizeName(materialName)}`.trim()
  for (const rule of PART_RULES) {
    if (rule.re.test(combined)) return { id: rule.id, label: rule.label }
  }
  return { id: 'other', label: 'Other' }
}

/** Collects toggleable body-part groups from a list of mesh names/material names. */
export function groupBodyParts(meshes: { name: string; materialName?: string }[]): BodyPartGroup[] {
  const map = new Map<string, BodyPartGroup>()
  for (const m of meshes) {
    const clean = m.name.trim()
    if (!clean) continue
    const part = classifyBodyPart(clean, m.materialName)
    let group = map.get(part.id)
    if (!group) {
      group = { id: part.id, label: part.label, meshNames: [], meshCount: 0 }
      map.set(part.id, group)
    }
    if (!group.meshNames.includes(clean)) {
      group.meshNames.push(clean)
      group.meshCount = group.meshNames.length
    }
  }
  return [...map.values()].sort((a, b) => {
    const ia = GROUP_ORDER.indexOf(a.id)
    const ib = GROUP_ORDER.indexOf(b.id)
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib)
  })
}

/** Reads all mesh descriptors from a Three.js scene so they can be grouped for clipping control. */
export function collectMeshDescriptors(root: THREE.Object3D): { name: string; materialName: string }[] {
  const out: { name: string; materialName: string }[] = []
  let idx = 0
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh) return
    idx++
    if (!mesh.name) mesh.name = `Mesh_${idx}`
    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
    out.push({ name: mesh.name, materialName: mat?.name ?? '' })
  })
  return out
}

/** Applies body-part group and individual mesh visibility toggles onto the base model. Returns hidden count. */
export function applyBodyPartVisibility(
  root: THREE.Object3D,
  hiddenGroups: ReadonlySet<string>,
  hiddenMeshes: ReadonlySet<string>,
): number {
  let hiddenCount = 0
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh
    if (!mesh.isMesh) return
    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
    const part = classifyBodyPart(mesh.name, mat?.name ?? '')
    const shouldHide = hiddenGroups.has(part.id) || hiddenMeshes.has(mesh.name)
    if (mesh.visible === shouldHide) mesh.visible = !shouldHide
    if (shouldHide) hiddenCount++
  })
  return hiddenCount
}

/** Splits a Three.js KeyframeTrack name into target node name and property path (supports Blender names like UpperArm.L). */
export function parseTrackTarget(trackName: string): { node: string; property: string } | null {
  const known = /^(.+?)\.(position|quaternion|rotation|scale|opacity|color|visible|morphTargetInfluences(?:\[[^\]]+\])?)$/.exec(trackName)
  if (known) return { node: known[1], property: known[2] }
  const dot = trackName.lastIndexOf('.')
  if (dot <= 0) return null
  const node = trackName.slice(0, dot)
  const property = trackName.slice(dot + 1)
  if (!property) return null
  return { node, property }
}

/**
 * Retargets an AnimationClip onto a target skeleton by matching exact or normalized bone names.
 * Tracks whose target bone does not exist on the destination rig are safely skipped.
 */
export function retargetClip(
  clip: THREE.AnimationClip,
  targetBoneNames: string[],
  customMap?: ReadonlyMap<string, string>,
): RetargetResult {
  const exact = new Set(targetBoneNames)
  const normalized = new Map<string, string>()
  for (const name of targetBoneNames) {
    const norm = normalizeBoneName(name)
    if (norm && !normalized.has(norm)) normalized.set(norm, name)
  }

  const retargeted: THREE.KeyframeTrack[] = []
  let droppedTracks = 0

  for (const track of clip.tracks) {
    const parsed = parseTrackTarget(track.name)
    if (!parsed) {
      droppedTracks++
      continue
    }
    const targetNode =
      customMap?.get(parsed.node) ??
      (exact.has(parsed.node) ? parsed.node : undefined) ??
      normalized.get(normalizeBoneName(parsed.node))

    if (!targetNode) {
      droppedTracks++
      continue
    }
    const cloned = track.clone()
    cloned.name = `${targetNode}.${parsed.property}`
    retargeted.push(cloned)
  }

  return {
    clip: new THREE.AnimationClip(clip.name, clip.duration, retargeted, clip.blendMode),
    retargetedTracks: retargeted.length,
    droppedTracks,
  }
}

/** Retargets a list of animation clips onto a target skeleton, omitting clips with zero matching tracks. */
export function retargetClipsForSkeleton(
  clips: THREE.AnimationClip[],
  targetBoneNames: string[],
): RetargetBatchResult {
  const out: THREE.AnimationClip[] = []
  let totalTracks = 0
  let retargetedTracks = 0
  let droppedTracks = 0

  for (const clip of clips) {
    totalTracks += clip.tracks.length
    const res = retargetClip(clip, targetBoneNames)
    retargetedTracks += res.retargetedTracks
    droppedTracks += res.droppedTracks
    if (res.retargetedTracks > 0) out.push(res.clip)
  }

  return { clips: out, totalTracks, retargetedTracks, droppedTracks }
}
