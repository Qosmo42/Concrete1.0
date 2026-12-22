import { create } from 'zustand'
import type { ModelStats } from './lib/modelStats'
import {
  BACKGROUNDS, ENV_PRESETS, PARTICLE_PRESETS, type EnvPreset, type MaterialEdit, type ParticlePreset, type TextureSlot,
} from './lib/constants'
import type { MaterialInfo } from './lib/materialEdit'
import type { ImageAsset } from './lib/bundle'
import type { Bounds } from './lib/particles'
import type { Look } from './lib/look'
import type { QualityMode } from './lib/perf'
import type { BodyPartGroup, BoneMatchSummary } from './lib/outfits'
import { loadSavedLang, saveLang, type Lang } from './lib/i18n'

export { BACKGROUNDS, ENV_PRESETS }
export type { EnvPreset, ParticlePreset, MaterialInfo, ImageAsset, QualityMode, BodyPartGroup, BoneMatchSummary, Lang }

export interface ModelSource {
  url: string
  name: string
  bytes: number
  revoke: boolean // true when url is a blob: URL we must release
  extraUrls?: string[] // more blob: URLs (glTF buffers, textures) released together with url
  assets?: ImageAsset[] // images that came with the model (ZIP / multi-file)
}

export interface OutfitItem {
  id: string
  name: string
  url: string
  bytes: number
  visible: boolean
  extraUrls: string[]
  boneMatch: BoneMatchSummary | null
  clipNames: string[]
  retargetedTracks: number
  status: 'loading' | 'ready' | 'error'
  error?: string
}

export type FullscreenMode = 'off' | 'native' | 'css'
export type TextureAssign = Record<string, Partial<Record<TextureSlot, string>>>

export interface ParticleSettings { preset: ParticlePreset; count: number; size: number; speed: number; color: string }

interface State {
  source: ModelSource | null
  error: string | null
  notice: string | null
  loading: boolean
  stats: ModelStats | null
  bounds: Bounds
  // animation
  clipNames: string[]
  activeClip: string | null
  playing: boolean
  speed: number
  // scene
  env: EnvPreset
  exposure: number
  shadows: boolean
  grid: boolean
  autoRotate: boolean
  background: string
  wireframe: boolean
  qualityMode: QualityMode
  // effects
  bloom: boolean
  bloomStrength: number
  bloomRadius: number
  bloomThreshold: number
  particles: ParticleSettings
  // materials
  materials: MaterialInfo[]
  materialEdits: Record<string, MaterialEdit>
  textureAssign: TextureAssign
  assets: ImageAsset[]
  // outfits (Phase 3)
  outfits: OutfitItem[]
  baseBones: string[]
  bodyParts: BodyPartGroup[]
  hiddenBodyParts: string[]
  hiddenMeshes: string[]
  // viewer
  fullscreen: FullscreenMode
  lang: Lang
  // signals
  resetNonce: number
  captureNonce: number
  zoomNonce: number
  zoomDir: 'in' | 'out'

  setSource: (s: ModelSource | null) => void
  setError: (e: string | null) => void
  setNotice: (n: string | null) => void
  setLoading: (v: boolean) => void
  setStats: (s: ModelStats | null) => void
  setBounds: (b: Bounds) => void
  setClips: (names: string[]) => void
  addClipNames: (names: string[]) => void
  setActiveClip: (n: string) => void
  setPlaying: (v: boolean) => void
  setQualityMode: (m: QualityMode) => void
  setMaterials: (m: MaterialInfo[]) => void
  editMaterial: (key: string, patch: MaterialEdit) => void
  resetMaterial: (key: string) => void
  assignTexture: (key: string, slot: TextureSlot, assetName: string | null) => void
  setTextureAssign: (a: TextureAssign) => void
  addAsset: (name: string, url: string) => string
  // Phase 3 outfit & body-part actions
  addOutfit: (item: { id: string; name: string; url: string; bytes: number; extraUrls?: string[] }) => void
  updateOutfit: (id: string, patch: Partial<OutfitItem>) => void
  toggleOutfit: (id: string) => void
  removeOutfit: (id: string) => void
  clearOutfits: () => void
  setBaseRig: (bones: string[], parts: BodyPartGroup[]) => void
  toggleBodyPart: (groupId: string) => void
  toggleMeshVisibility: (meshName: string) => void
  resetBodyVisibility: () => void
  applyLook: (look: Look) => void
  setLang: (lang: Lang) => void
  set: (patch: Partial<State>) => void
  resetView: () => void
  requestCapture: () => void
  zoom: (dir: 'in' | 'out') => void
}

function safeRevoke(url: string) {
  if (url.startsWith('blob:') && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(url)
  }
}

function releaseOutfitUrls(outfit: OutfitItem) {
  safeRevoke(outfit.url)
  for (const u of outfit.extraUrls) safeRevoke(u)
}

function releaseUrls(s: ModelSource | null, assets: ImageAsset[], outfits: OutfitItem[]) {
  if (s?.revoke) safeRevoke(s.url)
  for (const u of s?.extraUrls ?? []) safeRevoke(u)
  for (const a of assets) safeRevoke(a.url)
  for (const o of outfits) releaseOutfitUrls(o)
}

export const useStore = create<State>((set, get) => ({
  source: null, error: null, notice: null, loading: false, stats: null, bounds: { height: 1, radius: 0.5 },
  clipNames: [], activeClip: null, playing: true, speed: 1,
  env: 'studio', exposure: 1, shadows: true, grid: true, autoRotate: false,
  background: BACKGROUNDS[0].value, wireframe: false, qualityMode: 'auto',
  bloom: false, bloomStrength: 0.6, bloomRadius: 0.4, bloomThreshold: 0.9,
  particles: { preset: 'off', count: 400, size: 0.06, speed: 1, color: PARTICLE_PRESETS[1].color },
  materials: [], materialEdits: {}, textureAssign: {}, assets: [],
  outfits: [], baseBones: [], bodyParts: [], hiddenBodyParts: [], hiddenMeshes: [],
  fullscreen: 'off',
  lang: loadSavedLang(),
  resetNonce: 0, captureNonce: 0, zoomNonce: 0, zoomDir: 'in',

  setSource: (s) => {
    const st = get()
    releaseUrls(st.source, st.assets, st.outfits)
    set({
      source: s, error: null, notice: null, stats: null, clipNames: [], activeClip: null, playing: true, loading: !!s,
      materials: [], materialEdits: {}, textureAssign: {}, assets: s?.assets ?? [],
      outfits: [], baseBones: [], bodyParts: [], hiddenBodyParts: [], hiddenMeshes: [],
    })
  },
  setError: (error) => set({ error, loading: false }),
  setNotice: (notice) => set({ notice }),
  setLoading: (loading) => set({ loading }),
  setStats: (stats) => set({ stats, loading: false }),
  setBounds: (bounds) => set({ bounds }),
  setClips: (names) => set({ clipNames: names, activeClip: names[0] ?? null, playing: true }),
  addClipNames: (names) => set((s) => {
    const merged = [...s.clipNames]
    for (const n of names) {
      if (n && !merged.includes(n)) merged.push(n)
    }
    return { clipNames: merged, activeClip: s.activeClip ?? merged[0] ?? null }
  }),
  setActiveClip: (activeClip) => set({ activeClip, playing: true }),
  setPlaying: (playing) => set({ playing }),
  setQualityMode: (qualityMode) => set({ qualityMode }),
  setMaterials: (materials) => set({ materials }),
  editMaterial: (key, patch) => set((s) => ({ materialEdits: { ...s.materialEdits, [key]: { ...s.materialEdits[key], ...patch } } })),
  resetMaterial: (key) => set((s) => {
    const edits = { ...s.materialEdits }
    delete edits[key]
    const tex = { ...s.textureAssign }
    delete tex[key]
    return { materialEdits: edits, textureAssign: tex }
  }),
  assignTexture: (key, slot, assetName) => set((s) => {
    const cur = { ...s.textureAssign[key] }
    if (assetName) cur[slot] = assetName
    else delete cur[slot]
    return { textureAssign: { ...s.textureAssign, [key]: cur } }
  }),
  setTextureAssign: (textureAssign) => set({ textureAssign }),
  addAsset: (name, url) => {
    const taken = new Set(get().assets.map((a) => a.name))
    let unique = name
    for (let i = 2; taken.has(unique); i++) unique = name.replace(/(\.[^.]*)?$/, `-${i}$1`)
    set((s) => ({ assets: [...s.assets, { name: unique, url }] }))
    return unique
  },
  addOutfit: (item) => set((s) => ({
    outfits: [
      ...s.outfits,
      {
        id: item.id,
        name: item.name,
        url: item.url,
        bytes: item.bytes,
        extraUrls: item.extraUrls ?? [],
        visible: true,
        boneMatch: null,
        clipNames: [],
        retargetedTracks: 0,
        status: 'loading',
      },
    ],
  })),
  updateOutfit: (id, patch) => set((s) => ({
    outfits: s.outfits.map((o) => (o.id === id ? { ...o, ...patch } : o)),
  })),
  toggleOutfit: (id) => set((s) => ({
    outfits: s.outfits.map((o) => (o.id === id ? { ...o, visible: !o.visible } : o)),
  })),
  removeOutfit: (id) => {
    const target = get().outfits.find((o) => o.id === id)
    if (target) releaseOutfitUrls(target)
    set((s) => ({ outfits: s.outfits.filter((o) => o.id !== id) }))
  },
  clearOutfits: () => {
    for (const o of get().outfits) releaseOutfitUrls(o)
    set({ outfits: [] })
  },
  setBaseRig: (baseBones, bodyParts) => set({ baseBones, bodyParts }),
  toggleBodyPart: (groupId) => set((s) => ({
    hiddenBodyParts: s.hiddenBodyParts.includes(groupId)
      ? s.hiddenBodyParts.filter((g) => g !== groupId)
      : [...s.hiddenBodyParts, groupId],
  })),
  toggleMeshVisibility: (meshName) => set((s) => ({
    hiddenMeshes: s.hiddenMeshes.includes(meshName)
      ? s.hiddenMeshes.filter((m) => m !== meshName)
      : [...s.hiddenMeshes, meshName],
  })),
  resetBodyVisibility: () => set({ hiddenBodyParts: [], hiddenMeshes: [] }),
  applyLook: (look) => set((s) => ({
    env: look.scene.env, exposure: look.scene.exposure, shadows: look.scene.shadows, grid: look.scene.grid,
    autoRotate: look.scene.autoRotate, background: look.scene.background, wireframe: look.wireframe,
    bloom: look.bloom.on, bloomStrength: look.bloom.strength, bloomRadius: look.bloom.radius, bloomThreshold: look.bloom.threshold,
    particles: { ...look.particles },
    materialEdits: { ...s.materialEdits, ...look.materials },
  })),
  setLang: (lang) => {
    saveLang(lang)
    set({ lang })
  },
  set: (patch) => set(patch),
  resetView: () => set((s) => ({ resetNonce: s.resetNonce + 1 })),
  requestCapture: () => set((s) => ({ captureNonce: s.captureNonce + 1 })),
  zoom: (zoomDir) => set((s) => ({ zoomDir, zoomNonce: s.zoomNonce + 1 })),
}))
