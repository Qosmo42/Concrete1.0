// Keeps the screen awake during a call or a voice recording (Screen Wake Lock API).
// Browsers release the lock when the tab is hidden, so it is re-requested when the tab comes back.
// Where the API does not exist (older Safari/Firefox) this does nothing: no error, no fake promise.
const holders = new Set()
let sentinel = null

async function acquire() {
  if (!holders.size || sentinel || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return
  try {
    sentinel = await navigator.wakeLock.request('screen')
    sentinel.addEventListener('release', () => { sentinel = null })
  } catch { sentinel = null }
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') acquire() })
}

export function holdWakeLock(key) {
  holders.add(key)
  acquire()
  return () => {
    holders.delete(key)
    if (!holders.size && sentinel) { sentinel.release().catch(() => {}); sentinel = null }
  }
}

export const wakeLockSupported = () => typeof navigator !== 'undefined' && 'wakeLock' in navigator
