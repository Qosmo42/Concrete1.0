// One live connection per tab to /api/messages/stream (Server-Sent Events).
// The browser reconnects by itself and sends the last event id it saw, so no message is lost
// when the server closes the stream (every ~50 s) or the network drops for a moment.
const listeners = new Set()
let source = null

function open() {
  if (source || typeof EventSource === 'undefined') return
  source = new EventSource('/api/messages/stream', { withCredentials: true })
  source.onmessage = (e) => {
    let data
    try { data = JSON.parse(e.data) } catch { return }
    listeners.forEach((fn) => fn(data))
  }
}

export function startLive() { open() }

export function stopLive() {
  if (source) source.close()
  source = null
}

/** Subscribe to live events; returns the unsubscribe function. */
export function onLive(fn) {
  listeners.add(fn)
  open()
  return () => listeners.delete(fn)
}
