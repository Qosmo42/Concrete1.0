import { useState } from 'react'
import { Bone, Download, RotateCcw } from 'lucide-react'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { autoRig, DEFAULT_RIG, type RigParams } from '../lib/autorig'
import { downloadBlob } from '../lib/download'
import { t, type TranslationKey } from '../lib/i18n'
import { useStore } from '../store'

// Unrigged original kept in memory so sliders can be tuned and the rig rebuilt.
let original: { blob: Blob; riggedUrl: string } | null = null

const SLIDERS: { key: keyof RigParams; labelKey: TranslationKey }[] = [
  { key: 'shoulderY', labelKey: 'rigShoulderY' },
  { key: 'shoulderX', labelKey: 'rigShoulderX' },
  { key: 'handY', labelKey: 'rigHandY' },
  { key: 'handX', labelKey: 'rigHandX' },
  { key: 'hipY', labelKey: 'rigHipY' },
  { key: 'hipX', labelKey: 'rigHipX' },
]

export default function RigTab() {
  const source = useStore((s) => s.source)
  const lang = useStore((s) => s.lang)
  const [params, setParams] = useState<RigParams>(DEFAULT_RIG)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Blob | null>(null)

  if (!source) return <p className="hint">{t(lang, 'rigNeedModel')}</p>

  async function run() {
    if (!source) return
    setBusy(true)
    const st = useStore.getState()
    try {
      const reused = original?.riggedUrl === source.url
      const blob = reused ? original!.blob : await (await fetch(source.url)).blob()
      const tmp = reused ? URL.createObjectURL(blob) : source.url
      const gltf = await new GLTFLoader().loadAsync(tmp)
      if (tmp !== source.url) URL.revokeObjectURL(tmp)
      const { root, clips } = autoRig(gltf.scene, params)
      const data = (await new GLTFExporter().parseAsync(root, { binary: true, animations: clips })) as ArrayBuffer
      const out = new Blob([data], { type: 'model/gltf-binary' })
      const url = URL.createObjectURL(out)
      original = { blob, riggedUrl: url }
      setResult(out)
      st.setSource({ url, name: 'rigged.glb', bytes: out.size, revoke: true })
      st.setNotice(t(lang, 'rigDoneNotice'))
    } catch (e) {
      st.setError(e instanceof Error ? e.message : 'Rigging failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <p className="hint">{t(lang, 'rigHint')}</p>
      {SLIDERS.map(({ key, labelKey }) => (
        <div className="row" key={key}>
          <span className="row-label">{t(lang, labelKey)} {params[key].toFixed(2)}</span>
          <div className="row-body">
            <input
              type="range"
              min={0.02}
              max={0.9}
              step={0.01}
              value={params[key]}
              aria-label={t(lang, labelKey)}
              onChange={(e) => setParams((prev) => ({ ...prev, [key]: Number(e.target.value) }))}
            />
          </div>
        </div>
      ))}
      <div className="row">
        <span className="row-label" />
        <div className="row-body">
          <button type="button" className="btn small-btn" disabled={busy} onClick={() => void run()}>
            <Bone size={15} aria-hidden="true" />
            {busy ? t(lang, 'rigAddingBones') : t(lang, 'rigAddBones')}
          </button>
          <button type="button" className="chip" disabled={busy} onClick={() => setParams(DEFAULT_RIG)}>
            <RotateCcw size={13} className="inline-ico" aria-hidden="true" />
            {t(lang, 'rigResetDefaults')}
          </button>
          {result && (
            <button type="button" className="chip on" onClick={() => downloadBlob(result, 'rigged.glb')}>
              <Download size={14} className="inline-ico" aria-hidden="true" />
              {t(lang, 'rigDownloadGlb')}
            </button>
          )}
        </div>
      </div>
    </>
  )
}
