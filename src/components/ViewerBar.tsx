import { useEffect, useState, type RefObject } from 'react'
import { Camera, Maximize, Minimize, Monitor, RefreshCw, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react'
import { useStore } from '../store'
import {
  activeFullscreenElement, canLockOrientation, enterFullscreen, exitFullscreen, keepScreenOn,
  lockLandscape, unlockOrientation,
} from '../lib/fullscreen'

/** Buttons floating over the 3D view. Full screen turns the viewer into a clean, chrome-free inspection mode. */
export default function ViewerBar({ target }: { target: RefObject<HTMLElement | null> }) {
  const fullscreen = useStore((s) => s.fullscreen)
  const hasModel = useStore((s) => !!s.source)
  const autoRotate = useStore((s) => s.autoRotate)
  const { set, zoom, resetView, requestCapture } = useStore()
  const [hint, setHint] = useState(false)
  const [landscape, setLandscape] = useState(false)

  const enter = async () => {
    const el = target.current
    if (!el) return
    set({ fullscreen: await enterFullscreen(el) })
  }
  const leave = async () => {
    await exitFullscreen()
    setLandscape(false)
    set({ fullscreen: 'off' })
  }
  const toggleLandscape = async () => {
    if (landscape) { unlockOrientation(); setLandscape(false); return }
    setLandscape(await lockLandscape())
  }

  // The browser can leave fullscreen by itself (back gesture, Esc): keep our state in step.
  useEffect(() => {
    const onChange = () => {
      if (!activeFullscreenElement() && useStore.getState().fullscreen === 'native') {
        unlockOrientation()
        setLandscape(false)
        set({ fullscreen: 'off' })
      }
    }
    document.addEventListener('fullscreenchange', onChange)
    document.addEventListener('webkitfullscreenchange', onChange)
    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      document.removeEventListener('webkitfullscreenchange', onChange)
    }
  }, [set])

  // Esc closes the CSS fallback (native fullscreen already handles Esc itself).
  useEffect(() => {
    if (fullscreen !== 'css') return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') set({ fullscreen: 'off' }) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [fullscreen, set])

  // While in fullscreen: keep the screen awake and show the gesture hint briefly.
  useEffect(() => {
    if (fullscreen === 'off') return
    let live = true
    let release = () => {}
    void keepScreenOn().then((r) => { if (live) release = r; else r() })
    setHint(true)
    const t = setTimeout(() => setHint(false), 3800)
    return () => { live = false; release(); clearTimeout(t) }
  }, [fullscreen])

  if (!hasModel) return null
  const full = fullscreen !== 'off'
  return (
    <>
      <div className="viewer-bar" role="toolbar" aria-label="Viewer controls">
        {full ? (
          <>
            <button type="button" className="vbtn" onClick={() => void leave()} aria-label="Exit full screen"><Minimize size={20} /></button>
            <button type="button" className="vbtn" onClick={() => zoom('in')} aria-label="Zoom in"><ZoomIn size={20} /></button>
            <button type="button" className="vbtn" onClick={() => zoom('out')} aria-label="Zoom out"><ZoomOut size={20} /></button>
            <button type="button" className="vbtn" onClick={resetView} aria-label="Reset camera"><RotateCcw size={20} /></button>
            <button type="button" className={`vbtn${autoRotate ? ' on' : ''}`} aria-pressed={autoRotate}
              onClick={() => set({ autoRotate: !autoRotate })} aria-label="Auto-rotate"><RefreshCw size={20} /></button>
            <button type="button" className="vbtn" onClick={requestCapture} aria-label="Save screenshot"><Camera size={20} /></button>
            {fullscreen === 'native' && canLockOrientation() && (
              <button type="button" className={`vbtn${landscape ? ' on' : ''}`} aria-pressed={landscape}
                onClick={() => void toggleLandscape()} aria-label="Lock landscape"><Monitor size={20} /></button>
            )}
          </>
        ) : (
          <button type="button" className="vbtn" onClick={() => void enter()} aria-label="Full screen"><Maximize size={20} /></button>
        )}
      </div>
      {full && hint && <div className="viewer-hint" role="status">Drag to rotate · pinch to zoom · two fingers to move</div>}
    </>
  )
}
