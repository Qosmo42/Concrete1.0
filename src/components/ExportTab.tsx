import { useState } from 'react'
import { Download, Film, FileBox, Images } from 'lucide-react'
import { useStore } from '../store'
import { formatBytes } from '../lib/files'
import { downloadBlob } from '../lib/download'
import { getExportHandlers } from '../lib/exportBridge'
import { TURNTABLE_FRAME_OPTIONS, TURNTABLE_RES_OPTIONS } from '../lib/export'

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="row">
      <span className="row-label">{label}</span>
      <div className="row-body">{children}</div>
    </div>
  )
}

export default function ExportTab() {
  const source = useStore((s) => s.source)
  const clipCount = useStore((s) => s.clipNames.length)
  const setError = useStore((s) => s.setError)
  const setNotice = useStore((s) => s.setNotice)

  const [onlyVisible, setOnlyVisible] = useState(true)
  const [includeAnimations, setIncludeAnimations] = useState(true)
  const [frames, setFrames] = useState<number>(12)
  const [resolution, setResolution] = useState<number>(512)
  const [busy, setBusy] = useState<string | null>(null)
  const [progress, setProgress] = useState<string | null>(null)

  if (!source) return <p className="hint">Load a model to export it as GLB, Mixamo OBJ, or PNG turntable frames.</p>

  const runGlb = async () => {
    const h = getExportHandlers()
    if (!h) { setError('The 3D scene is still loading. Wait a moment and try again.'); return }
    setBusy('glb')
    setProgress('Building GLB…')
    try {
      const res = await h.exportGlb({ onlyVisible, includeAnimations })
      downloadBlob(res.blob, res.filename)
      setNotice(`Exported ${res.filename} (${formatBytes(res.bytes)}).`)
    } catch (e) {
      setError(`GLB export failed. ${e instanceof Error ? e.message : ''}`)
    } finally {
      setBusy(null)
      setProgress(null)
    }
  }

  const runObj = async () => {
    const h = getExportHandlers()
    if (!h) { setError('The 3D scene is still loading. Wait a moment and try again.'); return }
    setBusy('obj')
    setProgress('Building OBJ…')
    try {
      const res = await h.exportObj({ onlyVisible })
      downloadBlob(res.blob, res.filename)
      setNotice(`Exported ${res.filename} (${formatBytes(res.bytes)}). Ready for Mixamo upload.`)
    } catch (e) {
      setError(`OBJ export failed. ${e instanceof Error ? e.message : ''}`)
    } finally {
      setBusy(null)
      setProgress(null)
    }
  }

  const runTurntable = async () => {
    const h = getExportHandlers()
    if (!h) { setError('The 3D scene is still loading. Wait a moment and try again.'); return }
    setBusy('turntable')
    setProgress(`Frame 0/${frames}…`)
    try {
      const res = await h.exportTurntable({
        sourceName: source.name,
        frames,
        resolution,
        onProgress: (done, total) => setProgress(`Frame ${done}/${total}…`),
      })
      downloadBlob(res.blob, res.filename)
      setNotice(`Exported ${frames} PNG turntable frames in ${res.filename} (${formatBytes(res.bytes)}).`)
    } catch (e) {
      setError(`Turntable export failed. ${e instanceof Error ? e.message : ''}`)
    } finally {
      setBusy(null)
      setProgress(null)
    }
  }

  return (
    <>
      <Row label="Options">
        <button
          type="button"
          className={`chip${onlyVisible ? ' on' : ''}`}
          aria-pressed={onlyVisible}
          onClick={() => setOnlyVisible((v) => !v)}
        >
          Visible only
        </button>
        {clipCount > 0 && (
          <button
            type="button"
            className={`chip${includeAnimations ? ' on' : ''}`}
            aria-pressed={includeAnimations}
            onClick={() => setIncludeAnimations((v) => !v)}
          >
            <Film size={13} className="inline-ico" aria-hidden="true" />
            Animations ({clipCount})
          </button>
        )}
      </Row>

      <Row label="3D Files">
        <button type="button" className="btn small-btn" disabled={!!busy} onClick={() => void runGlb()}>
          <Download size={15} /> {busy === 'glb' ? 'Exporting…' : 'Export GLB'}
        </button>
        <button type="button" className="btn ghost small-btn" disabled={!!busy} onClick={() => void runObj()}>
          <FileBox size={15} /> {busy === 'obj' ? 'Exporting…' : 'Export OBJ (Mixamo)'}
        </button>
      </Row>
      <p className="hint">GLB keeps live material edits, textures, and visible outfits. OBJ exports clean geometry for Mixamo rigging.</p>

      <p className="hint tight">PNG Turntable (ZIP)</p>
      <Row label="Frames">
        <select value={frames} onChange={(e) => setFrames(Number(e.target.value))} aria-label="Turntable frames">
          {TURNTABLE_FRAME_OPTIONS.map((n) => <option key={n} value={n}>{n} frames (360°)</option>)}
        </select>
      </Row>
      <Row label="Resolution">
        <select value={resolution} onChange={(e) => setResolution(Number(e.target.value))} aria-label="Turntable resolution">
          {TURNTABLE_RES_OPTIONS.map((r) => <option key={r} value={r}>{r} × {r} px</option>)}
        </select>
      </Row>
      <Row label="">
        <button type="button" className="chip on" disabled={!!busy} onClick={() => void runTurntable()}>
          <Images size={14} className="inline-ico" aria-hidden="true" />
          {busy === 'turntable' && progress ? progress : 'Export turntable ZIP'}
        </button>
      </Row>
    </>
  )
}
