import { useEffect, useMemo, useRef, useState } from 'react'
import { Copy, Download, ExternalLink, FolderOpen, ImagePlus, RefreshCw, Square, Wand2 } from 'lucide-react'
import { useStore } from '../store'
import { formatBytes, formatNumber } from '../lib/files'
import { downloadBlob } from '../lib/download'
import { BundleError, prepareModel } from '../lib/bundle'
import { generateInBrowser3D } from '../lib/imageToMesh'
import { checkKaggleServer, generateViaKaggleApi } from '../lib/kaggleClient'
import { safeExternalHref } from '../lib/urlSafety'
import { t } from '../lib/i18n'
import {
  DEFAULT_KAGGLE_SETTINGS,
  KAGGLE_API_SERVER_CELL,
  KAGGLE_FACE_OPTIONS,
  KAGGLE_HY3D_URLS,
  KAGGLE_OCTREE_OPTIONS,
  KAGGLE_TEX_RES_OPTIONS,
  KAGGLE_VIEW_OPTIONS,
  buildKaggleSettingsSnippet,
  type KaggleHunyuanSettings,
  type OctreeRes,
  type TextureRes,
} from '../lib/kaggle'

type GenMode = 'browser' | 'kaggle'
const MODEL_ACCEPT = '.glb,.gltf,.bin,.zip,.png,.jpg,.jpeg,.webp,model/gltf-binary,model/gltf+json,application/zip'

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="row">
      <span className="row-label">{label}</span>
      <div className="row-body">{children}</div>
    </div>
  )
}

export default function GenerateTab() {
  const lang = useStore((s) => s.lang)
  const setSource = useStore((s) => s.setSource)
  const setNotice = useStore((s) => s.setNotice)
  const setError = useStore((s) => s.setError)
  const setLoading = useStore((s) => s.setLoading)

  const fileInput = useRef<HTMLInputElement>(null)
  const modelInput = useRef<HTMLInputElement>(null)
  const abortRef = useRef<AbortController | null>(null)

  const [mode, setMode] = useState<GenMode>('browser')
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)

  // Instant in-browser 3D mesh options
  const [resolution, setResolution] = useState(72)
  const [depth, setDepth] = useState(0.14)
  const [relief, setRelief] = useState(0.18)
  const [removeBg, setRemoveBg] = useState(true)
  const [bgTolerance, setBgTolerance] = useState(26)

  // Kaggle Dual-T4 Hunyuan3D 2.1 live GPU API
  const [kaggleUrl, setKaggleUrl] = useState('')
  const [gpuInfo, setGpuInfo] = useState<string | null>(null)
  const [checkingGpu, setCheckingGpu] = useState(false)
  const [kaggleSettings, setKaggleSettings] = useState<KaggleHunyuanSettings>(DEFAULT_KAGGLE_SETTINGS)
  const kaggleSnippet = useMemo(() => buildKaggleSettingsSnippet(kaggleSettings), [kaggleSettings])

  const [running, setRunning] = useState(false)
  const [lastOutput, setLastOutput] = useState<{ blob: Blob; filename: string; summary: string } | null>(null)

  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  useEffect(() => () => {
    abortRef.current?.abort()
  }, [])

  const pickImage = (file: File | undefined) => {
    if (!file) return
    if (!/\.(png|jpe?g|webp)$/i.test(file.name) && !file.type.startsWith('image/')) {
      setError(t(lang, 'genNeedImage'))
      return
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setImageFile(file)
    setPreviewUrl(URL.createObjectURL(file))
    setLastOutput(null)
  }

  const openExistingResult = async (files: File[]) => {
    if (files.length === 0) return
    setLoading(true)
    try {
      const m = await prepareModel(files)
      setSource({ url: m.url, name: m.name, bytes: m.bytes, revoke: true, extraUrls: m.extraUrls, assets: m.assets })
      setNotice(m.notice)
    } catch (e) {
      setError(e instanceof BundleError ? e.message : `Could not open this file. ${e instanceof Error ? e.message : ''}`)
    }
  }

  const copyText = async (text: string, okKey: 'genCopiedServer' | 'genCopiedSettings') => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text)
        setNotice(t(lang, okKey))
      } else {
        setNotice(t(lang, 'genCopyFailed'))
      }
    } catch {
      setNotice(t(lang, 'genCopyFailed'))
    }
  }

  const onCheckGpu = async () => {
    if (!kaggleUrl.trim()) {
      setError(t(lang, 'genNeedKaggleUrl'))
      return
    }
    setCheckingGpu(true)
    setGpuInfo(null)
    try {
      const h = await checkKaggleServer(kaggleUrl)
      const label = `${t(lang, 'genGpuOnline')}${h.gpus ? ` (${h.gpus} GPU)` : ''}`
      setGpuInfo(label)
      setNotice(label)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not reach Kaggle GPU server.')
    } finally {
      setCheckingGpu(false)
    }
  }

  const runGenerate = async () => {
    if (!imageFile) {
      setError(t(lang, 'genNeedImage'))
      return
    }

    if (mode === 'browser') {
      setRunning(true)
      setLastOutput(null)
      try {
        const res = await generateInBrowser3D(imageFile, {
          resolution,
          depth,
          relief,
          removeBackground: removeBg,
          bgTolerance,
        })
        const url = URL.createObjectURL(res.blob)
        setSource({ url, name: res.filename, bytes: res.blob.size, revoke: true })
        setLastOutput({
          blob: res.blob,
          filename: res.filename,
          summary: `${formatNumber(res.triangles)} tris · ${formatBytes(res.blob.size)}`,
        })
        setNotice(t(lang, 'genBrowserDone'))
      } catch (e) {
        setError(e instanceof Error ? e.message : '3D generation failed.')
      } finally {
        setRunning(false)
      }
      return
    }

    if (!kaggleUrl.trim()) {
      setError(t(lang, 'genNeedKaggleUrl'))
      return
    }

    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    setRunning(true)
    setLastOutput(null)
    try {
      const res = await generateViaKaggleApi(
        kaggleUrl,
        imageFile,
        imageFile.name,
        kaggleSettings,
        controller.signal,
      )
      const url = URL.createObjectURL(res.blob)
      setSource({ url, name: res.filename, bytes: res.blob.size, revoke: true })
      setLastOutput({
        blob: res.blob,
        filename: res.filename,
        summary: `${(res.elapsedMs / 1000).toFixed(1)}s · ${formatBytes(res.blob.size)}`,
      })
      setNotice(t(lang, 'genKaggleDone'))
    } catch (e) {
      if (!controller.signal.aborted) {
        setError(e instanceof Error ? e.message : 'Kaggle 3D generation failed.')
      }
    } finally {
      setRunning(false)
      abortRef.current = null
    }
  }

  const kaggleMainHref = safeExternalHref(KAGGLE_HY3D_URLS.mainNotebook)
  const kaggleWeightsHref = safeExternalHref(KAGGLE_HY3D_URLS.weightsNotebook)

  return (
    <>
      <p className="hint tight">{t(lang, 'genTitle')}</p>

      <Row label={t(lang, 'genRefLabel')}>
        <button type="button" className="chip on" disabled={running} onClick={() => fileInput.current?.click()}>
          <ImagePlus size={14} className="inline-ico" aria-hidden="true" />
          {imageFile ? t(lang, 'genChangeImage') : t(lang, 'genPickImage')}
        </button>
        {imageFile && <span className="gen-file">{imageFile.name} ({formatBytes(imageFile.size)})</span>}
        <input
          ref={fileInput}
          type="file"
          accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
          hidden
          onChange={(e) => { pickImage(e.target.files?.[0]); e.target.value = '' }}
        />
      </Row>

      {previewUrl && (
        <div className="gen-preview">
          <img src={previewUrl} alt="Reference preview" />
        </div>
      )}

      <Row label={t(lang, 'genModeLabel')}>
        <button
          type="button"
          className={`chip${mode === 'browser' ? ' on' : ''}`}
          aria-pressed={mode === 'browser'}
          onClick={() => setMode('browser')}
        >
          {t(lang, 'genModeBrowser')}
        </button>
        <button
          type="button"
          className={`chip${mode === 'kaggle' ? ' on' : ''}`}
          aria-pressed={mode === 'kaggle'}
          onClick={() => setMode('kaggle')}
        >
          {t(lang, 'genModeKaggle')}
        </button>
      </Row>

      {mode === 'browser' ? (
        <>
          <p className="hint cloud-note">{t(lang, 'genBrowserNote')}</p>
          <Row label={`${t(lang, 'genDepth')} ${depth.toFixed(2)}`}>
            <input
              type="range"
              min={0.05}
              max={0.30}
              step={0.01}
              value={depth}
              aria-label={t(lang, 'genDepth')}
              onChange={(e) => setDepth(Number(e.target.value))}
            />
          </Row>
          <Row label={`${t(lang, 'genDetail')} ${resolution}`}>
            <input
              type="range"
              min={32}
              max={96}
              step={8}
              value={resolution}
              aria-label={t(lang, 'genDetail')}
              onChange={(e) => setResolution(Number(e.target.value))}
            />
          </Row>
          <Row label={`${t(lang, 'genRelief')} ${relief.toFixed(2)}`}>
            <input
              type="range"
              min={0}
              max={0.4}
              step={0.02}
              value={relief}
              aria-label={t(lang, 'genRelief')}
              onChange={(e) => setRelief(Number(e.target.value))}
            />
          </Row>
          <Row label="">
            <button
              type="button"
              className={`chip${removeBg ? ' on' : ''}`}
              aria-pressed={removeBg}
              onClick={() => setRemoveBg((v) => !v)}
            >
              {t(lang, 'genRemoveBg')}
            </button>
          </Row>
          {removeBg && (
            <Row label={`${t(lang, 'genBgTol')} ${bgTolerance}`}>
              <input
                type="range"
                min={5}
                max={80}
                step={1}
                value={bgTolerance}
                aria-label={t(lang, 'genBgTol')}
                onChange={(e) => setBgTolerance(Number(e.target.value))}
              />
            </Row>
          )}
        </>
      ) : (
        <>
          <p className="hint cloud-note">{t(lang, 'genKaggleNote')}</p>
          <Row label={t(lang, 'genKaggleUrlLabel')}>
            <input
              id="kaggle-api-url"
              type="url"
              className="text-input"
              placeholder="https://xxxx.trycloudflare.com"
              value={kaggleUrl}
              aria-label={t(lang, 'genKaggleUrlLabel')}
              onChange={(e) => { setKaggleUrl(e.target.value); setGpuInfo(null) }}
            />
            <button type="button" className="chip small" disabled={checkingGpu} onClick={() => void onCheckGpu()}>
              <RefreshCw size={13} className="inline-ico" aria-hidden="true" />
              {checkingGpu ? t(lang, 'genChecking') : t(lang, 'genCheckGpu')}
            </button>
          </Row>
          {gpuInfo && <p className="perf-note" role="status">{gpuInfo}</p>}

          <details className="mesh-details kaggle-card">
            <summary>{t(lang, 'genKaggleSetupSummary')}</summary>
            <ol className="kaggle-steps">
              <li>{t(lang, 'genStep1')}</li>
              <li>{t(lang, 'genStep2')}</li>
              <li>{t(lang, 'genStep3')}</li>
            </ol>
            <div className="kaggle-links">
              {kaggleMainHref && (
                <a className="chip small" href={kaggleMainHref} target="_blank" rel="noopener noreferrer" aria-label={t(lang, 'genOpenMain')}>
                  <ExternalLink size={13} aria-hidden="true" /> {t(lang, 'genOpenMain')}
                </a>
              )}
              {kaggleWeightsHref && (
                <a className="chip small" href={kaggleWeightsHref} target="_blank" rel="noopener noreferrer" aria-label={t(lang, 'genOpenWeights')}>
                  {t(lang, 'genOpenWeights')}
                </a>
              )}
            </div>
            <pre className="kaggle-code" dir="ltr"><code>{KAGGLE_API_SERVER_CELL}</code></pre>
            <button type="button" className="chip small on" onClick={() => void copyText(KAGGLE_API_SERVER_CELL, 'genCopiedServer')}>
              <Copy size={13} className="inline-ico" aria-hidden="true" />
              {t(lang, 'genCopyServerCell')}
            </button>

            <div className="gen-adv">
              <Row label={t(lang, 'genOctree')}>
                <select
                  value={kaggleSettings.octree_resolution}
                  aria-label={t(lang, 'genOctree')}
                  onChange={(e) => setKaggleSettings((s) => ({ ...s, octree_resolution: Number(e.target.value) as OctreeRes }))}
                >
                  {KAGGLE_OCTREE_OPTIONS.map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </Row>
              <Row label={t(lang, 'genMaxFaces')}>
                <select
                  value={kaggleSettings.max_faces}
                  aria-label={t(lang, 'genMaxFaces')}
                  onChange={(e) => setKaggleSettings((s) => ({ ...s, max_faces: Number(e.target.value) }))}
                >
                  {KAGGLE_FACE_OPTIONS.map((v) => <option key={v} value={v}>{v.toLocaleString()}</option>)}
                </select>
              </Row>
              <Row label={t(lang, 'genViews')}>
                <select
                  value={kaggleSettings.texture_views}
                  aria-label={t(lang, 'genViews')}
                  onChange={(e) => setKaggleSettings((s) => ({ ...s, texture_views: Number(e.target.value) }))}
                >
                  {KAGGLE_VIEW_OPTIONS.map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
              </Row>
              <Row label={t(lang, 'genTexRes')}>
                <select
                  value={kaggleSettings.texture_resolution}
                  aria-label={t(lang, 'genTexRes')}
                  onChange={(e) => setKaggleSettings((s) => ({ ...s, texture_resolution: Number(e.target.value) as TextureRes }))}
                >
                  {KAGGLE_TEX_RES_OPTIONS.map((v) => <option key={v} value={v}>{v}px</option>)}
                </select>
              </Row>
              <Row label={`${t(lang, 'genSteps')} ${kaggleSettings.steps}`}>
                <input
                  type="range"
                  min={10}
                  max={60}
                  step={5}
                  value={kaggleSettings.steps}
                  aria-label={t(lang, 'genSteps')}
                  onChange={(e) => setKaggleSettings((s) => ({ ...s, steps: Number(e.target.value) }))}
                />
              </Row>
              <Row label={t(lang, 'genSeed')}>
                <input
                  type="number"
                  className="text-input"
                  value={kaggleSettings.seed}
                  aria-label={t(lang, 'genSeed')}
                  onChange={(e) => setKaggleSettings((s) => ({ ...s, seed: Number(e.target.value) || 0 }))}
                />
              </Row>
              <pre className="kaggle-code" dir="ltr"><code>{kaggleSnippet}</code></pre>
              <button type="button" className="chip small" onClick={() => void copyText(kaggleSnippet, 'genCopiedSettings')}>
                <Copy size={13} className="inline-ico" aria-hidden="true" />
                {t(lang, 'genCopySettings')}
              </button>
            </div>
          </details>
        </>
      )}

      <Row label="">
        {running && mode === 'kaggle' ? (
          <button type="button" className="btn ghost small-btn" onClick={() => abortRef.current?.abort()}>
            <Square size={14} aria-hidden="true" /> {t(lang, 'genCancel')}
          </button>
        ) : (
          <button type="button" className="btn small-btn" disabled={!imageFile || running} onClick={() => void runGenerate()}>
            <Wand2 size={15} aria-hidden="true" />
            {running ? t(lang, 'genCreating') : t(lang, 'genCreateBtn')}
          </button>
        )}
        <button type="button" className="chip small" onClick={() => modelInput.current?.click()}>
          <FolderOpen size={13} className="inline-ico" aria-hidden="true" />
          {t(lang, 'genOpenGlbZip')}
        </button>
        {lastOutput && (
          <button type="button" className="chip small on" onClick={() => downloadBlob(lastOutput.blob, lastOutput.filename)}>
            <Download size={13} className="inline-ico" aria-hidden="true" />
            {t(lang, 'genDownloadGlb')}
          </button>
        )}
        <input
          ref={modelInput}
          type="file"
          accept={MODEL_ACCEPT}
          multiple
          hidden
          onChange={(e) => { void openExistingResult(Array.from(e.target.files ?? [])); e.target.value = '' }}
        />
      </Row>
      {lastOutput && <p className="perf-note" role="status">{lastOutput.filename} — {lastOutput.summary}</p>}
    </>
  )
}
