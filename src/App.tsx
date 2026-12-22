import { useCallback, useEffect, useRef, useState } from 'react'
import { Box, FolderOpen, Languages, Sparkles, X } from 'lucide-react'
import Scene from './components/Scene'
import Panel from './components/Panel'
import ViewerBar from './components/ViewerBar'
import PWAInstallButton from './components/PWAInstallButton'
import OfflineBanner from './components/OfflineBanner'
import { useStore } from './store'
import { prepareModel, BundleError } from './lib/bundle'
import { HEAVY_MODEL_BYTES } from './lib/perf'
import { applyDocumentLocale, t } from './lib/i18n'

const ACCEPT = '.glb,.gltf,.bin,.zip,.png,.jpg,.jpeg,.webp,model/gltf-binary,model/gltf+json,application/zip'

export default function App() {
  const input = useRef<HTMLInputElement>(null)
  const stage = useRef<HTMLElement>(null)
  const [dragging, setDragging] = useState(false)
  const { source, error, notice, loading, fullscreen, lang } = useStore()
  const { setSource, setError, setNotice, setLoading, setLang } = useStore()

  useEffect(() => {
    applyDocumentLocale(lang)
  }, [lang])

  const openFiles = useCallback(async (files: File[]) => {
    if (files.length === 0) return
    setLoading(true)
    try {
      const m = await prepareModel(files)
      setSource({ url: m.url, name: m.name, bytes: m.bytes, revoke: true, extraUrls: m.extraUrls, assets: m.assets })
      const perfHint = m.bytes >= HEAVY_MODEL_BYTES ? `. ${t(lang, 'largeFileHint')}` : ''
      setNotice(`${m.notice}${perfHint}`)
    } catch (e) {
      setError(e instanceof BundleError ? e.message : `Could not open this file. ${e instanceof Error ? e.message : ''}`)
    }
  }, [lang, setSource, setError, setNotice, setLoading])

  const openDemo = useCallback(async () => {
    try {
      const url = `${import.meta.env.BASE_URL}demo.glb`
      const res = await fetch(url)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const blob = await res.blob()
      setSource({ url: URL.createObjectURL(blob), name: 'demo.glb', bytes: blob.size, revoke: true })
    } catch (e) {
      setError(`Could not load the demo model. ${e instanceof Error ? e.message : ''}`)
    }
  }, [setSource, setError])

  // Release the blob URLs if the page closes.
  useEffect(() => () => { useStore.getState().setSource(null) }, [])

  // Status messages fade away by themselves.
  useEffect(() => {
    if (!notice) return
    const tId = setTimeout(() => setNotice(null), 6000)
    return () => clearTimeout(tId)
  }, [notice, setNotice])

  return (
    <div className="app"
      onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragging(false) }}
      onDrop={(e) => { e.preventDefault(); setDragging(false); void openFiles(Array.from(e.dataTransfer.files)) }}>
      <a href="#controls-panel" className="skip-link">{t(lang, 'skipToControls')}</a>
      <header className="top">
        <div className="brand"><Box size={20} aria-hidden="true" /><span>{t(lang, 'appName')}</span></div>
        {source && <span className="filename" title={source.name}>{source.name}</span>}
        <div className="top-actions">
          <PWAInstallButton />
          <button
            type="button"
            className="btn ghost small-btn"
            aria-label={t(lang, 'langToggleAria')}
            onClick={() => setLang(lang === 'en' ? 'ur' : 'en')}
          >
            <Languages size={15} aria-hidden="true" />
            <span>{t(lang, 'langToggleLabel')}</span>
          </button>
          <button type="button" className="btn small-btn" onClick={() => input.current?.click()}>
            <FolderOpen size={16} aria-hidden="true" /> {t(lang, 'open')}
          </button>
        </div>
        <input ref={input} type="file" accept={ACCEPT} multiple hidden
          onChange={(e) => { void openFiles(Array.from(e.target.files ?? [])); e.target.value = '' }} />
      </header>
      <OfflineBanner />

      <main ref={stage} className={`stage${fullscreen === 'css' ? ' css-full' : ''}${fullscreen !== 'off' ? ' is-full' : ''}`}>
        <Scene />
        <ViewerBar target={stage} />
        {!source && (
          <div className="empty">
            <h1>{t(lang, 'emptyHeading')}</h1>
            <p>{t(lang, 'emptyBody')}</p>
            <div className="empty-actions">
              <button type="button" className="btn" onClick={() => input.current?.click()}><FolderOpen size={16} aria-hidden="true" /> {t(lang, 'openFile')}</button>
              <button type="button" className="btn ghost" onClick={() => void openDemo()}><Sparkles size={16} aria-hidden="true" /> {t(lang, 'tryDemo')}</button>
            </div>
          </div>
        )}
        {loading && <div className="loading" role="status" aria-live="polite">{t(lang, 'loadingModel')}</div>}
        {error && (
          <div className="toast" role="alert">
            <span>{error}</span>
            <button type="button" className="icon-btn" onClick={() => setError(null)} aria-label={t(lang, 'dismiss')}><X size={16} aria-hidden="true" /></button>
          </div>
        )}
        {!error && notice && (
          <div className="toast info" role="status" aria-live="polite">
            <span>{notice}</span>
            <button type="button" className="icon-btn" onClick={() => setNotice(null)} aria-label={t(lang, 'dismiss')}><X size={16} aria-hidden="true" /></button>
          </div>
        )}
        {dragging && <div className="drop">{t(lang, 'dropHint')}</div>}
      </main>

      <Panel />
    </div>
  )
}
