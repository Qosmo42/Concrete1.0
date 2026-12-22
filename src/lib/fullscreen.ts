/** Real browser fullscreen (hides the Chrome address bar on Android) with a CSS fallback for iOS. */
interface FsElement extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void
}
interface FsDocument extends Document {
  webkitFullscreenElement?: Element | null
  webkitExitFullscreen?: () => Promise<void> | void
}
interface LockableOrientation { lock?: (o: string) => Promise<void>; unlock?: () => void }

export function activeFullscreenElement(): Element | null {
  const d = document as FsDocument
  return d.fullscreenElement ?? d.webkitFullscreenElement ?? null
}

/** Returns which mode was entered. Must be called from a tap/click. */
export async function enterFullscreen(el: HTMLElement): Promise<'native' | 'css'> {
  const e = el as FsElement
  try {
    if (e.requestFullscreen) {
      await e.requestFullscreen({ navigationUI: 'hide' })
      return 'native'
    }
    if (e.webkitRequestFullscreen) {
      await e.webkitRequestFullscreen()
      return 'native'
    }
  } catch {
    // refused (some in-app browsers): fall through to the CSS overlay
  }
  return 'css'
}

export async function exitFullscreen(): Promise<void> {
  const d = document as FsDocument
  try {
    if (d.fullscreenElement && d.exitFullscreen) await d.exitFullscreen()
    else if (d.webkitFullscreenElement && d.webkitExitFullscreen) await d.webkitExitFullscreen()
  } catch {
    // already out
  }
  unlockOrientation()
}

const orientation = () => (screen.orientation as unknown as LockableOrientation | undefined)

export const canLockOrientation = () => typeof orientation()?.lock === 'function'

/** Works only while in native fullscreen; resolves false when the browser refuses. */
export async function lockLandscape(): Promise<boolean> {
  try { await orientation()?.lock?.('landscape'); return true } catch { return false }
}

export function unlockOrientation() {
  try { orientation()?.unlock?.() } catch { /* not locked */ }
}

interface WakeLockLike { request(type: 'screen'): Promise<{ release(): Promise<void> }> }

/** Keeps the screen on while inspecting a model. Returns a release function. */
export async function keepScreenOn(): Promise<() => void> {
  const wl = (navigator as unknown as { wakeLock?: WakeLockLike }).wakeLock
  if (!wl) return () => {}
  try {
    const lock = await wl.request('screen')
    return () => { void lock.release().catch(() => {}) }
  } catch {
    return () => {}
  }
}
