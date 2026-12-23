// Notification centre state shared by the bell, the page and the toasts.
// Fed by the one live connection of the tab (lib/live.js); a fetch at start-up fills the gaps.
import { useEffect, useState } from 'react'
import { api } from './api'
import { onLive } from './live'

const state = { unread: 0, latest: [], loaded: false }
const subs = new Set()
const toastSubs = new Set()
const emit = () => subs.forEach((fn) => fn({ ...state }))

export const KIND_ICON = { message: '💬', call: '📞', class: '🏫', assignment: '📝', live: '🎮', reminder: '⏰', points: '⭐', system: '📢', security: '🔐', support: '🛟' }

export async function refreshNotifications() {
  try {
    const d = await api.get('/api/notifications')
    state.unread = d.unread; state.latest = d.items.slice(0, 8); state.loaded = true
    emit()
  } catch { /* signed out */ }
}

export function setUnread(n) { state.unread = n; emit() }

export async function markRead(id) {
  const d = await api.post(`/api/notifications/${id}/read`)
  state.latest = state.latest.map((n) => (n.id === id ? { ...n, read: true } : n))
  state.unread = d.unread; emit()
}

export async function markAllRead() {
  await api.post('/api/notifications/read-all', {})
  state.latest = state.latest.map((n) => ({ ...n, read: true })); state.unread = 0; emit()
}

export function resetNotifications() { state.unread = 0; state.latest = []; state.loaded = false; emit() }

let wired = false
function wire() {
  if (wired) return
  wired = true
  onLive((e) => {
    if (e.type !== 'notification' || !e.notification) return
    const n = e.notification
    state.latest = [n, ...state.latest.filter((x) => x.id !== n.id)].slice(0, 8)
    state.unread = e.unread
    emit()
    toastSubs.forEach((fn) => fn(n))
  })
}

export function useNotifications(active) {
  const [s, setS] = useState({ ...state })
  useEffect(() => {
    if (!active) return undefined
    wire()
    subs.add(setS)
    if (!state.loaded) refreshNotifications()
    return () => subs.delete(setS)
  }, [active])
  return s
}

export function onNotificationToast(fn) { toastSubs.add(fn); return () => toastSubs.delete(fn) }
