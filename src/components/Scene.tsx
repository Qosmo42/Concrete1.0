import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { ContactShadows, Environment, Grid, OrbitControls, useAnimations, useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { useStore, type OutfitItem } from '../store'
import { collectMaterials, computeFit, computeStats } from '../lib/modelStats'
import { SRGB_SLOTS, TEXTURE_SLOTS, type TextureSlot } from '../lib/constants'
import {
  applyMaterialEdit, applyWireframe, materialKeys, snapshotMaterial,
  type EditableMaterial, type MaterialBase,
} from '../lib/materialEdit'
import { autoAssign } from '../lib/textureMatch'
import { createParticleField, setTint, stepParticles } from '../lib/particles'
import { zoomDistance } from '../lib/view'
import { getCaptureRender, setCaptureRender } from '../lib/renderBridge'
import {
  computeRenderProfile, detectSoftwareGl, disposeObject3D, tuneModelTextures, yieldToUI,
  type RenderProfile,
} from '../lib/perf'
import {
  applyBodyPartVisibility, bindOutfitToBaseSkeleton, collectBoneNames, collectMeshDescriptors,
  groupBodyParts, retargetClipsForSkeleton,
} from '../lib/outfits'
import {
  computeTurntablePosition, exportSceneToGlb, exportSceneToObj, sanitizeExportName, turntableAngles,
} from '../lib/export'
import { setExportHandlers } from '../lib/exportBridge'
import { buildZipBlob, type ZipWriteEntry } from '../lib/zipWrite'
import { ErrorBoundary } from './ErrorBoundary'

const HOME = new THREE.Vector3(3.2, 2.2, 4.2)
const MIN_DISTANCE = 0.3
const MAX_DISTANCE = 20

interface MatEntry {
  key: string
  mat: THREE.Material
  base: MaterialBase
  orig: Partial<Record<TextureSlot, THREE.Texture | null>>
}
type SlotRecord = Record<string, THREE.Texture | null>

function DprSync({ value }: { value: number }) {
  const setDpr = useThree((s) => s.setDpr)
  useEffect(() => { setDpr(value) }, [setDpr, value])
  return null
}

function ExposureSync({ value }: { value: number }) {
  const gl = useThree((s) => s.gl)
  useEffect(() => { gl.toneMappingExposure = value }, [gl, value])
  return null
}

/**
 * Loads one outfit GLB, binds its skinned meshes onto the base character skeleton,
 * and retargets any bundled outfit animation clips onto the shared skeleton.
 */
function OutfitModel({
  outfit,
  baseRoot,
  baseBones,
  maxAnisotropy,
  wireframe,
  onRetargetedClips,
}: {
  outfit: OutfitItem
  baseRoot: THREE.Object3D
  baseBones: string[]
  maxAnisotropy: number
  wireframe: boolean
  onRetargetedClips: (id: string, clips: THREE.AnimationClip[]) => void
}) {
  const gltf = useGLTF(outfit.url)
  const updateOutfit = useStore((s) => s.updateOutfit)
  const addClipNames = useStore((s) => s.addClipNames)
  const boundRef = useRef(false)

  useEffect(() => {
    tuneModelTextures(gltf.scene, maxAnisotropy)
  }, [gltf.scene, maxAnisotropy])

  useEffect(() => {
    if (boundRef.current) return
    boundRef.current = true
    const summary = bindOutfitToBaseSkeleton(gltf.scene, baseRoot)

    let retargetedNames: string[] = []
    let retargetedTracks = 0
    if (gltf.animations.length > 0 && baseBones.length > 0) {
      const res = retargetClipsForSkeleton(gltf.animations, baseBones)
      retargetedTracks = res.retargetedTracks
      if (res.clips.length > 0) {
        const existing = new Set(useStore.getState().clipNames)
        const tag = outfit.name.replace(/\.[^.]+$/, '')
        const uniqueClips = res.clips.map((clip) => {
          const nextName = existing.has(clip.name) ? `${tag}: ${clip.name}` : clip.name
          existing.add(nextName)
          if (nextName === clip.name) return clip
          return new THREE.AnimationClip(nextName, clip.duration, clip.tracks, clip.blendMode)
        })
        retargetedNames = uniqueClips.map((c) => c.name)
        onRetargetedClips(outfit.id, uniqueClips)
        addClipNames(retargetedNames)
      }
    }

    updateOutfit(outfit.id, {
      status: 'ready',
      boneMatch: summary,
      clipNames: retargetedNames,
      retargetedTracks,
    })
  }, [gltf, baseRoot, baseBones, outfit.id, outfit.name, updateOutfit, addClipNames, onRetargetedClips])

  useEffect(() => {
    gltf.scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh
      if (!mesh.isMesh || !mesh.material) return
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      for (const m of mats) applyWireframe(m as unknown as EditableMaterial, wireframe)
    })
  }, [gltf.scene, wireframe])

  useEffect(() => () => {
    onRetargetedClips(outfit.id, [])
    disposeObject3D(gltf.scene)
    useGLTF.clear(outfit.url)
  }, [gltf.scene, outfit.id, outfit.url, onRetargetedClips])

  return <primitive object={gltf.scene} visible={outfit.visible} />
}

function Model({
  url,
  maxAnisotropy,
  onReady,
}: {
  url: string
  maxAnisotropy: number
  onReady: (b: { height: number; radius: number }) => void
}) {
  const gltf = useGLTF(url)
  const group = useRef<THREE.Group>(null)
  const [outfitClips, setOutfitClips] = useState<Record<string, THREE.AnimationClip[]>>({})
  const extraClips = useMemo(() => Object.values(outfitClips).flat(), [outfitClips])
  const allClips = useMemo(() => [...gltf.animations, ...extraClips], [gltf.animations, extraClips])
  const { actions, names, mixer } = useAnimations(allClips, group)
  const { gl, scene, camera, size } = useThree()
  const exportRoot = useRef<THREE.Group>(null)

  const activeClip = useStore((s) => s.activeClip)
  const playing = useStore((s) => s.playing)
  const speed = useStore((s) => s.speed)
  const materialEdits = useStore((s) => s.materialEdits)
  const textureAssign = useStore((s) => s.textureAssign)
  const assets = useStore((s) => s.assets)
  const wireframe = useStore((s) => s.wireframe)
  const outfits = useStore((s) => s.outfits)
  const baseBones = useStore((s) => s.baseBones)
  const hiddenBodyParts = useStore((s) => s.hiddenBodyParts)
  const hiddenMeshes = useStore((s) => s.hiddenMeshes)
  const updateOutfit = useStore((s) => s.updateOutfit)

  const fit = useMemo(() => computeFit(gltf.scene), [gltf.scene])
  const entries = useRef<MatEntry[]>([])
  const textures = useRef(new Map<string, Promise<THREE.Texture>>())
  const alive = useRef(true)
  const version = useRef(0)

  const handleRetargetedClips = useCallback((id: string, clips: THREE.AnimationClip[]) => {
    setOutfitClips((prev) => {
      if (clips.length === 0) {
        if (!(id in prev)) return prev
        const next = { ...prev }
        delete next[id]
        return next
      }
      return { ...prev, [id]: clips }
    })
  }, [])

  // Keep texture anisotropy capped according to active performance profile.
  useEffect(() => {
    tuneModelTextures(gltf.scene, maxAnisotropy)
  }, [gltf.scene, maxAnisotropy])

  // Publish stats, clips, rig bones, body-part groups, and materials once per loaded model.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      await yieldToUI()
      if (cancelled) return
      const st = useStore.getState()
      const stats = computeStats(gltf.scene, gltf.animations)
      const boneNames = collectBoneNames(gltf.scene)
      const bodyParts = groupBodyParts(collectMeshDescriptors(gltf.scene))

      st.setStats(stats)
      st.setClips(gltf.animations.map((a) => a.name))
      st.setBaseRig(boneNames, bodyParts)
      onReady({ height: fit.height, radius: fit.radius })

      const found = collectMaterials(gltf.scene)
      const keys = materialKeys(found.map((f) => f.name))
      const list: MatEntry[] = found.map((f, i) => {
        const rec = f.mat as unknown as Record<string, THREE.Texture | null | undefined>
        const orig: Partial<Record<TextureSlot, THREE.Texture | null>> = {}
        for (const slot of TEXTURE_SLOTS) orig[slot] = rec[slot] ?? null
        return { key: keys[i], mat: f.mat, base: snapshotMaterial(f.mat as unknown as EditableMaterial), orig }
      })
      entries.current = list
      st.setMaterials(list.map((e, i) => ({ ...e.base, key: e.key, name: found[i].name || `Material ${i + 1}` })))
      if (st.assets.length > 0) {
        st.setTextureAssign(autoAssign(
          list.map((e, i) => ({ key: e.key, name: found[i].name, has: e.base.slots })),
          st.assets.map((a) => a.name),
        ))
      }
    })()
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gltf])

  // Apply Phase 3 body-part hide/show toggles onto the base body meshes.
  useEffect(() => {
    const partSet = new Set(hiddenBodyParts)
    const meshSet = new Set(hiddenMeshes)
    applyBodyPartVisibility(gltf.scene, partSet, meshSet)
  }, [gltf.scene, hiddenBodyParts, hiddenMeshes])

  // Apply colour/PBR edits, wireframe and swapped textures to the real materials.
  useEffect(() => {
    const v = ++version.current
    const urlByName = new Map(assets.map((a) => [a.name, a.url]))
    const getTexture = (texUrl: string, srgb: boolean): Promise<THREE.Texture> => {
      const cacheKey = `${texUrl}|${srgb ? 's' : 'l'}`
      let p = textures.current.get(cacheKey)
      if (!p) {
        p = new THREE.TextureLoader().loadAsync(texUrl).then((tex) => {
          tex.flipY = false // glTF UVs expect un-flipped images
          tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
          tex.wrapS = tex.wrapT = THREE.RepeatWrapping
          tex.anisotropy = Math.min(maxAnisotropy, gl.capabilities.getMaxAnisotropy())
          return tex
        })
        textures.current.set(cacheKey, p)
      }
      return p
    }

    for (const e of entries.current) {
      const rec = e.mat as unknown as SlotRecord
      const assign = textureAssign[e.key] ?? {}
      const assigned: TextureSlot[] = []
      for (const slot of TEXTURE_SLOTS) {
        if (!(slot in rec)) continue
        const name = assign[slot]
        const texUrl = name ? urlByName.get(name) : undefined
        if (!texUrl) {
          const orig = e.orig[slot] ?? null
          if (rec[slot] !== orig) { rec[slot] = orig; e.mat.needsUpdate = true }
          continue
        }
        assigned.push(slot)
        getTexture(texUrl, SRGB_SLOTS.includes(slot)).then((tex) => {
          if (!alive.current || v !== version.current) return
          if (rec[slot] !== tex) { rec[slot] = tex; e.mat.needsUpdate = true }
        }).catch(() => {
          if (alive.current && v === version.current) useStore.getState().setError(`Could not load the image "${name}".`)
        })
      }
      const editable = e.mat as unknown as EditableMaterial
      applyMaterialEdit(editable, e.base, materialEdits[e.key], assigned)
      applyWireframe(editable, wireframe)
    }
  }, [gltf, materialEdits, textureAssign, assets, wireframe, gl, maxAnisotropy])

  useEffect(() => {
    alive.current = true
    const cache = textures.current
    return () => {
      alive.current = false
      cache.forEach((p) => { void p.then((t) => t.dispose()).catch(() => {}) })
      cache.clear()
    }
  }, [])

  // Switch active clip (crossfade).
  useEffect(() => {
    if (!activeClip) return
    const next = actions[activeClip]
    if (!next) return
    Object.entries(actions).forEach(([n, a]) => { if (n !== activeClip) a?.fadeOut(0.25) })
    next.reset().fadeIn(0.25).play()
    return () => { next.fadeOut(0.25) }
  }, [activeClip, actions, names])

  // Play/pause and speed apply to the whole mixer.
  useEffect(() => { mixer.timeScale = playing ? speed : 0 }, [mixer, playing, speed])

  // Register Phase 4 export handlers (GLB, Mixamo OBJ, PNG turntable ZIP).
  useEffect(() => {
    setExportHandlers({
      getExportRoot: () => exportRoot.current,
      exportGlb: ({ onlyVisible, includeAnimations }) => {
        const root = exportRoot.current
        if (!root) return Promise.reject(new Error('No model is loaded yet.'))
        const name = useStore.getState().source?.name ?? 'model.glb'
        return exportSceneToGlb(root, {
          sourceName: name,
          onlyVisible,
          animations: includeAnimations ? allClips : [],
        })
      },
      exportObj: async ({ onlyVisible }) => {
        const root = exportRoot.current
        if (!root) throw new Error('No model is loaded yet.')
        const name = useStore.getState().source?.name ?? 'model.glb'
        return exportSceneToObj(root, { sourceName: name, onlyVisible })
      },
      exportTurntable: async ({ sourceName, frames, resolution, onProgress }) => {
        const targetY = fit.height / 2
        const target = { x: 0, y: targetY, z: 0 }
        const origPos = camera.position.clone()
        const origQuat = camera.quaternion.clone()
        const origDpr = gl.getPixelRatio()
        const origW = size.width
        const origH = size.height
        const persp = camera as THREE.PerspectiveCamera
        const origAspect = persp.isPerspectiveCamera ? persp.aspect : 1
        const dx = origPos.x - target.x
        const dz = origPos.z - target.z
        const radius = Math.max(1.2, Math.hypot(dx, dz))
        const startAngle = Math.atan2(dx, dz)
        const angles = turntableAngles(frames, startAngle)
        const res = Math.max(256, Math.min(1024, Math.round(resolution)))
        const entries: ZipWriteEntry[] = []

        try {
          gl.setPixelRatio(1)
          gl.setSize(res, res, false)
          if (persp.isPerspectiveCamera) {
            persp.aspect = 1
            persp.updateProjectionMatrix()
          }
          const customRender = getCaptureRender()
          for (let i = 0; i < angles.length; i++) {
            const p = computeTurntablePosition(angles[i], radius, origPos.y, target)
            camera.position.set(p.x, p.y, p.z)
            camera.lookAt(target.x, target.y, target.z)
            camera.updateMatrixWorld(true)
            if (customRender) customRender()
            else gl.render(scene, camera)
            const blob = await new Promise<Blob | null>((resolve) => gl.domElement.toBlob(resolve, 'image/png'))
            if (!blob) throw new Error(`Could not capture frame ${i + 1}.`)
            const bytes = new Uint8Array(await blob.arrayBuffer())
            entries.push({ name: `frame-${String(i + 1).padStart(2, '0')}.png`, data: bytes })
            onProgress?.(i + 1, angles.length)
            await yieldToUI()
          }
        } finally {
          gl.setPixelRatio(origDpr)
          gl.setSize(origW, origH, false)
          if (persp.isPerspectiveCamera) {
            persp.aspect = origAspect
            persp.updateProjectionMatrix()
          }
          camera.position.copy(origPos)
          camera.quaternion.copy(origQuat)
          camera.updateMatrixWorld(true)
          const customRender = getCaptureRender()
          if (customRender) customRender()
          else gl.render(scene, camera)
        }

        const zipBlob = buildZipBlob(entries)
        return {
          blob: zipBlob,
          filename: sanitizeExportName(sourceName, `turntable-${entries.length}f`, 'zip'),
          bytes: zipBlob.size,
        }
      },
    })
    return () => setExportHandlers(null)
  }, [allClips, camera, fit.height, gl, scene, size.height, size.width])

  // Properly free GPU buffers and clear cache when the model is replaced.
  useEffect(() => () => {
    disposeObject3D(gltf.scene)
    useGLTF.clear(url)
  }, [gltf.scene, url])

  return (
    <group ref={group}>
      <group ref={exportRoot} scale={fit.scale} position={fit.offset}>
        <primitive object={gltf.scene} />
        {outfits.map((outfit) => (
          <ErrorBoundary
            key={outfit.id}
            onError={(msg) => updateOutfit(outfit.id, { status: 'error', error: msg })}
          >
            <Suspense fallback={null}>
              <OutfitModel
                outfit={outfit}
                baseRoot={gltf.scene}
                baseBones={baseBones}
                maxAnisotropy={maxAnisotropy}
                wireframe={wireframe}
                onRetargetedClips={handleRetargetedClips}
              />
            </Suspense>
          </ErrorBoundary>
        ))}
      </group>
    </group>
  )
}

/** Renders one frame and downloads it as PNG when captureNonce changes. */
function Capture() {
  const { gl, scene, camera } = useThree()
  const nonce = useStore((s) => s.captureNonce)
  useEffect(() => {
    if (!nonce) return
    const render = getCaptureRender()
    if (render) render()
    else gl.render(scene, camera)
    gl.domElement.toBlob((blob) => {
      if (!blob) return
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = 'model-studio.png'
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 2000)
    }, 'image/png')
  }, [nonce, gl, scene, camera])
  return null
}

/** Glow: renders the scene through a bloom pass with adaptive resolution/MSAA for large files. */
function Bloom({ profile }: { profile: RenderProfile }) {
  const { gl, scene, camera, size } = useThree()
  const strength = useStore((s) => s.bloomStrength)
  const radius = useStore((s) => s.bloomRadius)
  const threshold = useStore((s) => s.bloomThreshold)

  const samples = gl.capabilities.isWebGL2 ? profile.bloomSamples : 0
  const scale = profile.bloomScale

  const fx = useMemo(() => {
    const dpr = gl.getPixelRatio()
    const w = Math.max(1, Math.floor(size.width * dpr))
    const h = Math.max(1, Math.floor(size.height * dpr))
    const target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples })
    const composer = new EffectComposer(gl, target)
    composer.addPass(new RenderPass(scene, camera))
    const bloom = new UnrealBloomPass(
      new THREE.Vector2(Math.max(1, Math.floor(size.width * scale)), Math.max(1, Math.floor(size.height * scale))),
      0.6, 0.4, 0.9,
    )
    composer.addPass(bloom)
    composer.addPass(new OutputPass())
    return { composer, bloom, target }
    // size is applied by the effect below so the composer is not rebuilt on every resize
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, scene, camera, samples, scale])

  useEffect(() => {
    fx.composer.setPixelRatio(gl.getPixelRatio())
    fx.composer.setSize(size.width, size.height)
    fx.bloom.resolution.set(Math.max(1, Math.floor(size.width * scale)), Math.max(1, Math.floor(size.height * scale)))
  }, [fx, gl, size.width, size.height, scale])

  useEffect(() => {
    fx.bloom.strength = strength
    fx.bloom.radius = radius
    fx.bloom.threshold = threshold
  }, [fx, strength, radius, threshold])

  useEffect(() => {
    setCaptureRender(() => fx.composer.render())
    return () => {
      setCaptureRender(null)
      fx.bloom.dispose()
      fx.target.dispose()
      fx.composer.dispose()
    }
  }, [fx])

  // Priority 1 takes over the render loop from R3F while this component is mounted.
  useFrame(() => { fx.composer.render() }, 1)
  return null
}

function makeSprite(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')
  if (g) {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    grad.addColorStop(0, 'rgba(255,255,255,1)')
    grad.addColorStop(0.35, 'rgba(255,255,255,0.55)')
    grad.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grad
    g.fillRect(0, 0, 64, 64)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function ParticleLayer(props: {
  preset: 'sparkles' | 'aura' | 'embers' | 'snow'; count: number; size: number; speed: number; color: string
  height: number; radius: number
}) {
  const { preset, count, size, speed, color, height, radius } = props
  const field = useMemo(() => createParticleField(preset, count, { height, radius }), [preset, count, height, radius])
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(field.positions, 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('color', new THREE.BufferAttribute(field.colors, 3).setUsage(THREE.DynamicDrawUsage))
    return g
  }, [field])
  const sprite = useMemo(() => makeSprite(), [])
  useEffect(() => () => geometry.dispose(), [geometry])
  useEffect(() => () => sprite.dispose(), [sprite])
  useEffect(() => { setTint(field, color) }, [field, color])
  useFrame((_, dt) => {
    stepParticles(field, Math.min(dt, 0.05) * speed)
    geometry.attributes.position.needsUpdate = true
    geometry.attributes.color.needsUpdate = true
  })
  return (
    <points geometry={geometry} frustumCulled={false}>
      <pointsMaterial map={sprite} size={size} vertexColors transparent depthWrite={false}
        blending={THREE.AdditiveBlending} sizeAttenuation />
    </points>
  )
}

function Particles() {
  const p = useStore((s) => s.particles)
  const bounds = useStore((s) => s.bounds)
  if (p.preset === 'off') return null
  return <ParticleLayer preset={p.preset} count={p.count} size={p.size} speed={p.speed} color={p.color}
    height={bounds.height} radius={bounds.radius} />
}

function Rig({ height, isSoftwareGl }: { height: number; isSoftwareGl: boolean }) {
  const ref = useRef<OrbitControlsImpl>(null)
  const camera = useThree((s) => s.camera)
  const resetNonce = useStore((s) => s.resetNonce)
  const zoomNonce = useStore((s) => s.zoomNonce)
  const autoRotate = useStore((s) => s.autoRotate)
  useEffect(() => {
    camera.position.copy(HOME)
    ref.current?.target.set(0, height / 2, 0)
    ref.current?.update()
  }, [camera, height, resetNonce])

  // Zoom buttons: move the camera along its line of sight to the target.
  useEffect(() => {
    const ctl = ref.current
    if (!zoomNonce || !ctl) return
    const offset = camera.position.clone().sub(ctl.target)
    const next = zoomDistance(offset.length(), useStore.getState().zoomDir, MIN_DISTANCE, MAX_DISTANCE)
    camera.position.copy(ctl.target).add(offset.setLength(next))
    ctl.update()
  }, [camera, zoomNonce])

  return (
    <OrbitControls ref={ref} makeDefault enableDamping={!isSoftwareGl} dampingFactor={0.08}
      minDistance={MIN_DISTANCE} maxDistance={MAX_DISTANCE} maxPolarAngle={Math.PI * 0.499}
      autoRotate={autoRotate && !isSoftwareGl} autoRotateSpeed={1.2} />
  )
}

export default function Scene() {
  const source = useStore((s) => s.source)
  const stats = useStore((s) => s.stats)
  const env = useStore((s) => s.env)
  const exposure = useStore((s) => s.exposure)
  const shadows = useStore((s) => s.shadows)
  const grid = useStore((s) => s.grid)
  const background = useStore((s) => s.background)
  const bloom = useStore((s) => s.bloom)
  const qualityMode = useStore((s) => s.qualityMode)
  const fullscreen = useStore((s) => s.fullscreen)
  const setError = useStore((s) => s.setError)
  const setBounds = useStore((s) => s.setBounds)
  const height = useStore((s) => s.bounds.height)
  const outfitCount = useStore((s) => s.outfits.length)
  const visibleOutfits = useStore((s) => s.outfits.filter((o) => o.visible).length)
  const hiddenCount = useStore((s) => s.hiddenBodyParts.length + s.hiddenMeshes.length)

  const isSoftwareGl = useMemo(() => detectSoftwareGl(), [])
  const profile = useMemo(
    () => computeRenderProfile({
      bytes: source?.bytes ?? 0,
      triangles: stats?.triangles ?? 0,
      mode: qualityMode,
      fullscreen: fullscreen !== 'off',
      devicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio : 1,
      isSoftwareGl,
    }),
    [source?.bytes, stats?.triangles, qualityMode, fullscreen, isSoftwareGl],
  )

  const shadowKey = `${source?.url ?? 'none'}-${profile.contactShadowResolution}-${outfitCount}-${visibleOutfits}-${hiddenCount}`

  return (
    <Canvas
      camera={{ position: HOME.toArray(), fov: 40, near: 0.05, far: 200 }}
      dpr={profile.dpr}
      gl={{
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        toneMapping: THREE.ACESFilmicToneMapping,
      }}
      onCreated={({ gl }) => { gl.toneMappingExposure = exposure }}
      style={{ background }}
    >
      <color attach="background" args={[background]} />
      <DprSync value={profile.dpr} />
      <ExposureSync value={exposure} />
      <Suspense fallback={null}>
        <Environment preset={env} />
      </Suspense>
      <directionalLight position={[3, 5, 2]} intensity={0.6} />
      {source && (
        <ErrorBoundary key={source.url} onError={setError}>
          <Suspense fallback={null}>
            <Model url={source.url} maxAnisotropy={profile.maxAnisotropy} onReady={setBounds} />
          </Suspense>
        </ErrorBoundary>
      )}
      {source && <Particles />}
      {shadows && (
        <ContactShadows
          key={shadowKey}
          position={[0, 0.001, 0]}
          opacity={0.55}
          scale={8}
          blur={2.4}
          far={3}
          frames={profile.contactShadowFrames}
          resolution={profile.contactShadowResolution}
        />
      )}
      {grid && (
        <Grid position={[0, 0, 0]} args={[20, 20]} cellSize={0.5} sectionSize={2.5}
          cellColor="#2a3144" sectionColor="#3d4764" fadeDistance={14} fadeStrength={1.5} infiniteGrid />
      )}
      <Rig height={height} isSoftwareGl={isSoftwareGl} />
      {bloom && !isSoftwareGl && <Bloom profile={profile} />}
      <Capture />
    </Canvas>
  )
}
