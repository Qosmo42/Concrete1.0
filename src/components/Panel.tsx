import { lazy, Suspense, useRef, useState } from 'react'
import {
  Bone, Camera, Download, Eye, EyeOff, Film, FolderPlus, Info, Palette, Pause, Play,
  RotateCcw, Shirt, SlidersHorizontal, Sparkles, Trash2, Wand2,
} from 'lucide-react'
import { BACKGROUNDS, ENV_PRESETS, useStore, type EnvPreset, type ParticlePreset, type QualityMode } from '../store'
import { formatBytes, formatNumber } from '../lib/files'
import { PARTICLE_PRESETS, RANGES, SLOT_LABELS, TEXTURE_SLOTS } from '../lib/constants'
import { buildLook, parseLook, serializeLook } from '../lib/look'
import { downloadBlob } from '../lib/download'
import { BundleError, prepareModel } from '../lib/bundle'
import { HEAVY_MODEL_BYTES, HEAVY_TRIANGLES } from '../lib/perf'
import { getDirection, t } from '../lib/i18n'

const ExportTab = lazy(() => import('./ExportTab'))
const RigTab = lazy(() => import('./RigTab'))
const GenerateTab = lazy(() => import('./GenerateTab'))

type Tab = 'animation' | 'scene' | 'effects' | 'materials' | 'outfits' | 'export' | 'rig' | 'generate' | 'info'
const OUTFIT_ACCEPT = '.glb,.gltf,.bin,.zip,.png,.jpg,.jpeg,.webp,model/gltf-binary,model/gltf+json,application/zip'

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="row">
      <span className="row-label">{label}</span>
      <div className="row-body">{children}</div>
    </div>
  )
}

function Toggle({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" className={`chip${on ? ' on' : ''}`} aria-pressed={on} onClick={onClick}>
      {children}
    </button>
  )
}

function Range({ label, value, min, max, step, onChange, digits = 2 }: {
  label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; digits?: number
}) {
  return (
    <Row label={`${label} ${value.toFixed(digits)}`}>
      <input type="range" min={min} max={max} step={step} value={value} aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))} />
    </Row>
  )
}

function AnimationTab() {
  const { clipNames, activeClip, playing, speed, source, lang } = useStore()
  const { setActiveClip, setPlaying, set } = useStore()
  if (!source) return <p className="hint">{t(lang, 'animNeedModel')}</p>
  if (clipNames.length === 0) return <p className="hint">{t(lang, 'animNone')}</p>
  return (
    <>
      <Row label={t(lang, 'animClip')}>
        <select value={activeClip ?? ''} onChange={(e) => setActiveClip(e.target.value)} aria-label={t(lang, 'animClip')}>
          {clipNames.map((n, i) => <option key={`${n}-${i}`} value={n}>{n || `Clip ${i + 1}`}</option>)}
        </select>
        <button type="button" className="icon-btn" onClick={() => setPlaying(!playing)} aria-label={playing ? t(lang, 'pause') : t(lang, 'play')}>
          {playing ? <Pause size={18} /> : <Play size={18} />}
        </button>
      </Row>
      <Row label={`${t(lang, 'animSpeed')} ${speed.toFixed(2)}×`}>
        <input type="range" min="0.1" max="2" step="0.05" value={speed}
          onChange={(e) => set({ speed: Number(e.target.value) })} aria-label={t(lang, 'animSpeed')} />
      </Row>
    </>
  )
}

function SceneTab() {
  const { env, exposure, shadows, grid, autoRotate, background, qualityMode, source, stats, lang } = useStore()
  const { set, setQualityMode } = useStore()
  const autoSmooth = qualityMode === 'auto' && ((source?.bytes ?? 0) >= HEAVY_MODEL_BYTES || (stats?.triangles ?? 0) >= HEAVY_TRIANGLES)
  return (
    <>
      <Row label={t(lang, 'lighting')}>
        <select value={env} onChange={(e) => set({ env: e.target.value as EnvPreset })} aria-label={t(lang, 'lighting')}>
          {ENV_PRESETS.map((p) => <option key={p} value={p}>{p[0].toUpperCase() + p.slice(1)}</option>)}
        </select>
      </Row>
      <Row label={`${t(lang, 'exposure')} ${exposure.toFixed(2)}`}>
        <input type="range" min="0.2" max="2.5" step="0.05" value={exposure}
          onChange={(e) => set({ exposure: Number(e.target.value) })} aria-label={t(lang, 'exposure')} />
      </Row>
      <Row label={t(lang, 'quality')}>
        <select value={qualityMode} onChange={(e) => setQualityMode(e.target.value as QualityMode)} aria-label={t(lang, 'quality')}>
          <option value="auto">{t(lang, 'qualityAuto')}</option>
          <option value="smooth">{t(lang, 'qualitySmooth')}</option>
          <option value="high">{t(lang, 'qualityHigh')}</option>
        </select>
      </Row>
      {autoSmooth && (
        <p className="perf-note">{t(lang, 'autoSmoothNote')}</p>
      )}
      <Row label={t(lang, 'display')}>
        <Toggle on={shadows} onClick={() => set({ shadows: !shadows })}>{t(lang, 'shadow')}</Toggle>
        <Toggle on={grid} onClick={() => set({ grid: !grid })}>{t(lang, 'grid')}</Toggle>
        <Toggle on={autoRotate} onClick={() => set({ autoRotate: !autoRotate })}>{t(lang, 'autoRotate')}</Toggle>
      </Row>
      <Row label={t(lang, 'backdrop')}>
        {BACKGROUNDS.map((b) => (
          <button key={b.id} type="button" className={`swatch${background === b.value ? ' on' : ''}`}
            style={{ background: b.value }} aria-label={b.label} aria-pressed={background === b.value}
            onClick={() => set({ background: b.value })} />
        ))}
      </Row>
    </>
  )
}

function EffectsTab() {
  const { bloom, bloomStrength, bloomRadius, bloomThreshold, wireframe, particles, lang } = useStore()
  const { set, setError, setNotice, applyLook } = useStore()
  const lookInput = useRef<HTMLInputElement>(null)

  const saveLook = () => {
    const look = buildLook(useStore.getState())
    downloadBlob(new Blob([serializeLook(look)], { type: 'application/json' }), 'model-studio-look.json')
  }
  const loadLook = async (file: File) => {
    if (file.size > 1024 * 1024) { setError(t(lang, 'lookTooLarge')); return }
    const res = parseLook(await file.text())
    if (!res.ok) { setError(res.reason); return }
    applyLook(res.look)
    setNotice(t(lang, 'lookLoaded'))
  }
  const choosePreset = (id: ParticlePreset) => {
    const color = PARTICLE_PRESETS.find((p) => p.id === id)?.color ?? particles.color
    set({ particles: { ...particles, preset: id, color } })
  }
  const setP = (patch: Partial<typeof particles>) => set({ particles: { ...particles, ...patch } })

  return (
    <>
      <Row label={t(lang, 'glow')}>
        <Toggle on={bloom} onClick={() => set({ bloom: !bloom })}>{t(lang, 'bloom')}</Toggle>
        <Toggle on={wireframe} onClick={() => set({ wireframe: !wireframe })}>{t(lang, 'wireframe')}</Toggle>
      </Row>
      {bloom && (
        <>
          <Range label={t(lang, 'strength')} value={bloomStrength} min={RANGES.bloomStrength[0]} max={RANGES.bloomStrength[1]} step={0.05}
            onChange={(v) => set({ bloomStrength: v })} />
          <Range label={t(lang, 'radius')} value={bloomRadius} min={RANGES.bloomRadius[0]} max={RANGES.bloomRadius[1]} step={0.05}
            onChange={(v) => set({ bloomRadius: v })} />
          <Range label={t(lang, 'threshold')} value={bloomThreshold} min={RANGES.bloomThreshold[0]} max={RANGES.bloomThreshold[1]} step={0.05}
            onChange={(v) => set({ bloomThreshold: v })} />
          <p className="hint">{t(lang, 'bloomHint')}</p>
        </>
      )}
      <Row label={t(lang, 'particles')}>
        <select value={particles.preset} onChange={(e) => choosePreset(e.target.value as ParticlePreset)} aria-label={t(lang, 'particles')}>
          {PARTICLE_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
        {particles.preset !== 'off' && (
          <input type="color" className="color-input" value={particles.color} aria-label="Particle colour"
            onChange={(e) => setP({ color: e.target.value })} />
        )}
      </Row>
      {particles.preset !== 'off' && (
        <>
          <Range label={t(lang, 'amount')} value={particles.count} min={RANGES.particleCount[0]} max={RANGES.particleCount[1]} step={50} digits={0}
            onChange={(v) => setP({ count: v })} />
          <Range label={t(lang, 'size')} value={particles.size} min={RANGES.particleSize[0]} max={RANGES.particleSize[1]} step={0.01}
            onChange={(v) => setP({ size: v })} />
          <Range label={t(lang, 'animSpeed')} value={particles.speed} min={RANGES.particleSpeed[0]} max={RANGES.particleSpeed[1]} step={0.1}
            onChange={(v) => setP({ speed: v })} />
        </>
      )}
      <Row label={t(lang, 'look')}>
        <button type="button" className="chip" onClick={saveLook}>{t(lang, 'saveLook')}</button>
        <button type="button" className="chip" onClick={() => lookInput.current?.click()}>{t(lang, 'loadLook')}</button>
        <input ref={lookInput} type="file" accept=".json,application/json" hidden
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void loadLook(f); e.target.value = '' }} />
      </Row>
      <p className="hint">{t(lang, 'lookHint')}</p>
    </>
  )
}

function MaterialsTab() {
  const { source, materials, materialEdits, textureAssign, assets, lang } = useStore()
  const { editMaterial, resetMaterial, assignTexture, addAsset } = useStore()
  const [sel, setSel] = useState(0)
  const imageInput = useRef<HTMLInputElement>(null)

  if (!source) return <p className="hint">{t(lang, 'matNeedModel')}</p>
  if (materials.length === 0) return <p className="hint">{t(lang, 'matReading')}</p>
  const m = materials[Math.min(sel, materials.length - 1)]
  const e = materialEdits[m.key] ?? {}
  const assign = textureAssign[m.key] ?? {}

  return (
    <>
      <Row label={t(lang, 'material')}>
        <select value={m.key} onChange={(ev) => setSel(materials.findIndex((x) => x.key === ev.target.value))} aria-label={t(lang, 'material')}>
          {materials.map((x) => <option key={x.key} value={x.key}>{x.name}</option>)}
        </select>
      </Row>
      <Row label={t(lang, 'colour')}>
        <input type="color" className="color-input" value={e.color ?? m.color} aria-label={t(lang, 'colour')}
          onChange={(ev) => editMaterial(m.key, { color: ev.target.value })} />
      </Row>
      <Row label={t(lang, 'emissive')}>
        <input type="color" className="color-input" value={e.emissive ?? m.emissive} aria-label={t(lang, 'emissive')}
          onChange={(ev) => editMaterial(m.key, { emissive: ev.target.value })} />
      </Row>
      <Range label={t(lang, 'glowPower')} value={e.emissiveIntensity ?? m.emissiveIntensity} min={RANGES.emissiveIntensity[0]}
        max={RANGES.emissiveIntensity[1]} step={0.1} onChange={(v) => editMaterial(m.key, { emissiveIntensity: v })} />
      {m.roughness !== null && (
        <Range label={t(lang, 'roughness')} value={e.roughness ?? m.roughness} min={0} max={1} step={0.01}
          onChange={(v) => editMaterial(m.key, { roughness: v })} />
      )}
      {m.metalness !== null && (
        <Range label={t(lang, 'metalness')} value={e.metalness ?? m.metalness} min={0} max={1} step={0.01}
          onChange={(v) => editMaterial(m.key, { metalness: v })} />
      )}
      <Range label={t(lang, 'opacity')} value={e.opacity ?? m.opacity} min={RANGES.opacity[0]} max={RANGES.opacity[1]} step={0.01}
        onChange={(v) => editMaterial(m.key, { opacity: v })} />
      <p className="hint tight">{t(lang, 'images')}</p>
      {TEXTURE_SLOTS.map((slot) => (
        <Row key={slot} label={SLOT_LABELS[slot]}>
          <select value={assign[slot] ?? ''} aria-label={`${SLOT_LABELS[slot]} image`}
            onChange={(ev) => assignTexture(m.key, slot, ev.target.value || null)}>
            <option value="">{m.slots.includes(slot) ? t(lang, 'modelOwn') : t(lang, 'none')}</option>
            {assets.map((a) => <option key={a.name} value={a.name}>{a.name}</option>)}
          </select>
        </Row>
      ))}
      <Row label="">
        <button type="button" className="chip" onClick={() => imageInput.current?.click()}>{t(lang, 'addImage')}</button>
        <button type="button" className="chip" onClick={() => resetMaterial(m.key)}>{t(lang, 'resetMaterial')}</button>
        <input ref={imageInput} type="file" accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" multiple hidden
          onChange={(ev) => {
            for (const f of Array.from(ev.target.files ?? [])) addAsset(f.name, URL.createObjectURL(f))
            ev.target.value = ''
          }} />
      </Row>
    </>
  )
}

function OutfitsTab() {
  const source = useStore((s) => s.source)
  const outfits = useStore((s) => s.outfits)
  const baseBones = useStore((s) => s.baseBones)
  const bodyParts = useStore((s) => s.bodyParts)
  const hiddenBodyParts = useStore((s) => s.hiddenBodyParts)
  const hiddenMeshes = useStore((s) => s.hiddenMeshes)
  const lang = useStore((s) => s.lang)
  const { addOutfit, toggleOutfit, removeOutfit, clearOutfits, toggleBodyPart, toggleMeshVisibility, resetBodyVisibility, setError, setNotice } = useStore()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  const handleAdd = async (files: File[]) => {
    if (files.length === 0) return
    setBusy(true)
    try {
      const m = await prepareModel(files)
      const id = `outfit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      addOutfit({
        id,
        name: m.name,
        url: m.url,
        bytes: m.bytes,
        extraUrls: [...m.extraUrls, ...m.assets.map((a) => a.url)],
      })
      setNotice(`Added outfit "${m.name}". Binding to character skeleton…`)
    } catch (e) {
      setError(e instanceof BundleError ? e.message : `Could not open outfit file. ${e instanceof Error ? e.message : ''}`)
    } finally {
      setBusy(false)
    }
  }

  if (!source) return <p className="hint">{t(lang, 'outfitsNeedModel')}</p>

  const hiddenCount = hiddenBodyParts.length + hiddenMeshes.length
  const allMeshes = bodyParts.flatMap((g) => g.meshNames)

  return (
    <>
      <Row label={t(lang, 'outfits')}>
        <button type="button" className="chip on" disabled={busy} onClick={() => input.current?.click()}>
          <FolderPlus size={14} className="inline-ico" />
          {busy ? t(lang, 'opening') : t(lang, 'addOutfit')}
        </button>
        {outfits.length > 1 && (
          <button type="button" className="chip" onClick={clearOutfits}>{t(lang, 'clearAll')}</button>
        )}
        <input
          ref={input}
          type="file"
          accept={OUTFIT_ACCEPT}
          multiple
          hidden
          onChange={(ev) => { void handleAdd(Array.from(ev.target.files ?? [])); ev.target.value = '' }}
        />
      </Row>
      <p className="hint tight">
        {baseBones.length > 0
          ? `Base skeleton: ${formatNumber(baseBones.length)} bones`
          : 'Base model has no skeleton — outfits attach at model origin'}
      </p>

      {outfits.length === 0 ? (
        <p className="hint">{t(lang, 'outfitsHint')}</p>
      ) : (
        <div className="outfit-list" aria-label={t(lang, 'outfits')}>
          {outfits.map((o) => {
            const m = o.boneMatch
            let meta = 'Binding…'
            let metaClass = 'outfit-meta'
            if (o.status === 'error') {
              meta = o.error || 'Failed to load outfit.'
              metaClass = 'outfit-meta err'
            } else if (o.status === 'ready' && m) {
              if (m.totalSkinned === 0) {
                meta = 'Static mesh (no skeleton) · attached to root'
              } else if (m.exactMatch) {
                meta = `Matched ${m.matchedBones}/${m.totalOutfitBones} bones`
                metaClass = 'outfit-meta ok'
              } else {
                meta = `Partial match ${m.matchedBones}/${m.totalOutfitBones} bones · ${m.missingBones.length} unmatched`
              }
              if (o.clipNames.length > 0) {
                meta += ` · ${o.clipNames.length} clip${o.clipNames.length === 1 ? '' : 's'} retargeted`
              }
            }
            return (
              <div key={o.id} className="outfit-item">
                <div className="outfit-info">
                  <div className="outfit-name" title={o.name}>{o.name} ({formatBytes(o.bytes)})</div>
                  <div className={metaClass}>{meta}</div>
                </div>
                <div className="outfit-actions">
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => toggleOutfit(o.id)}
                    aria-label={o.visible ? `Hide ${o.name}` : `Show ${o.name}`}
                    aria-pressed={o.visible}
                  >
                    {o.visible ? <Eye size={17} /> : <EyeOff size={17} />}
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => removeOutfit(o.id)}
                    aria-label={`Remove ${o.name}`}
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      <p className="hint tight">{t(lang, 'bodyPartsTitle')}</p>
      {bodyParts.length === 0 ? (
        <p className="hint">{t(lang, 'readingParts')}</p>
      ) : (
        <>
          <div className="part-chips">
            {bodyParts.map((group) => {
              const hidden = hiddenBodyParts.includes(group.id)
              return (
                <button
                  key={group.id}
                  type="button"
                  className={`chip${hidden ? ' hidden-part' : ' on'}`}
                  aria-pressed={!hidden}
                  onClick={() => toggleBodyPart(group.id)}
                >
                  {group.label} ({group.meshCount})
                </button>
              )
            })}
            {hiddenCount > 0 && (
              <button type="button" className="chip" onClick={resetBodyVisibility}>{t(lang, 'showAll')}</button>
            )}
          </div>
          {allMeshes.length > 1 && (
            <details className="mesh-details">
              <summary>{t(lang, 'individualMeshes')} ({allMeshes.length})</summary>
              <div className="mesh-grid">
                {allMeshes.map((name) => {
                  const hidden = hiddenMeshes.includes(name)
                  return (
                    <button
                      key={name}
                      type="button"
                      className={`chip small${hidden ? ' hidden-part' : ''}`}
                      aria-pressed={!hidden}
                      onClick={() => toggleMeshVisibility(name)}
                    >
                      {name}
                    </button>
                  )
                })}
              </div>
            </details>
          )}
        </>
      )}
    </>
  )
}

function InfoTab() {
  const { stats, source, lang } = useStore()
  if (!source) return <p className="hint">{t(lang, 'infoNeedModel')}</p>
  if (!stats) return <p className="hint">{t(lang, 'infoReading')}</p>
  const items: [string, string][] = [
    [t(lang, 'statFileSize'), formatBytes(source.bytes)],
    [t(lang, 'statTriangles'), formatNumber(stats.triangles)],
    [t(lang, 'statVertices'), formatNumber(stats.vertices)],
    [t(lang, 'statMeshes'), formatNumber(stats.meshes)],
    [t(lang, 'statMaterials'), formatNumber(stats.materials)],
    [t(lang, 'statTextures'), formatNumber(stats.textures)],
    [t(lang, 'statBones'), formatNumber(stats.bones)],
    [t(lang, 'statSize'), `${stats.size.x.toFixed(2)} × ${stats.size.y.toFixed(2)} × ${stats.size.z.toFixed(2)}`],
  ]
  return (
    <dl className="stats">
      {items.map(([k, v]) => (<div key={k}><dt>{k}</dt><dd>{v}</dd></div>))}
    </dl>
  )
}

export default function Panel() {
  const [tab, setTab] = useState<Tab>('animation')
  const { resetView, requestCapture } = useStore()
  const hasModel = useStore((s) => !!s.source)
  const lang = useStore((s) => s.lang)
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({})

  const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: 'animation', label: t(lang, 'tabAnimation'), icon: <Film size={16} aria-hidden="true" /> },
    { id: 'scene', label: t(lang, 'tabScene'), icon: <SlidersHorizontal size={16} aria-hidden="true" /> },
    { id: 'effects', label: t(lang, 'tabEffects'), icon: <Sparkles size={16} aria-hidden="true" /> },
    { id: 'materials', label: t(lang, 'tabMaterials'), icon: <Palette size={16} aria-hidden="true" /> },
    { id: 'outfits', label: t(lang, 'tabOutfits'), icon: <Shirt size={16} aria-hidden="true" /> },
    { id: 'export', label: t(lang, 'tabExport'), icon: <Download size={16} aria-hidden="true" /> },
    { id: 'rig', label: t(lang, 'tabRig'), icon: <Bone size={16} aria-hidden="true" /> },
    { id: 'generate', label: t(lang, 'tabGenerate'), icon: <Wand2 size={16} aria-hidden="true" /> },
    { id: 'info', label: t(lang, 'tabInfo'), icon: <Info size={16} aria-hidden="true" /> },
  ]

  const onTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = tabs.findIndex((item) => item.id === tab)
    if (idx < 0) return
    const rtl = getDirection(lang) === 'rtl'
    let nextIdx = -1
    if (e.key === 'ArrowRight') nextIdx = (idx + (rtl ? -1 : 1) + tabs.length) % tabs.length
    else if (e.key === 'ArrowLeft') nextIdx = (idx + (rtl ? 1 : -1) + tabs.length) % tabs.length
    else if (e.key === 'Home') nextIdx = 0
    else if (e.key === 'End') nextIdx = tabs.length - 1
    if (nextIdx >= 0) {
      e.preventDefault()
      const next = tabs[nextIdx].id
      setTab(next)
      tabRefs.current[next]?.focus()
    }
  }

  return (
    <section id="controls-panel" className="panel" aria-label={t(lang, 'controlsAria')}>
      <div className="tabs" role="tablist" aria-label={t(lang, 'controlsAria')} onKeyDown={onTabKeyDown}>
        {tabs.map((item) => {
          const active = tab === item.id
          return (
            <button
              key={item.id}
              ref={(el) => { tabRefs.current[item.id] = el }}
              id={`tab-${item.id}`}
              role="tab"
              aria-selected={active}
              aria-controls={`tabpanel-${item.id}`}
              tabIndex={active ? 0 : -1}
              className={`tab${active ? ' on' : ''}`}
              onClick={() => setTab(item.id)}
              type="button"
            >
              {item.icon}{item.label}
            </button>
          )
        })}
        <span className="spacer" />
        <button type="button" className="icon-btn" onClick={resetView} aria-label={t(lang, 'resetCamera')}>
          <RotateCcw size={18} aria-hidden="true" />
        </button>
        <button type="button" className="icon-btn" onClick={requestCapture} disabled={!hasModel} aria-label={t(lang, 'saveScreenshot')}>
          <Camera size={18} aria-hidden="true" />
        </button>
      </div>
      <div
        id={`tabpanel-${tab}`}
        role="tabpanel"
        aria-labelledby={`tab-${tab}`}
        className="tab-body"
      >
        <Suspense fallback={<p className="hint">{t(lang, 'loadingTab')}</p>}>
          {tab === 'animation' && <AnimationTab />}
          {tab === 'scene' && <SceneTab />}
          {tab === 'effects' && <EffectsTab />}
          {tab === 'materials' && <MaterialsTab />}
          {tab === 'outfits' && <OutfitsTab />}
          {tab === 'export' && <ExportTab />}
          {tab === 'rig' && <RigTab />}
          {tab === 'generate' && <GenerateTab />}
          {tab === 'info' && <InfoTab />}
        </Suspense>
      </div>
    </section>
  )
}
