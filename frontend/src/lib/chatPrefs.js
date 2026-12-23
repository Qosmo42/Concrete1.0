// Per-conversation settings (mute, notifications, sound), cached for the live notifier.
const prefs = new Map()
export function rememberRooms(rooms) { for (const r of rooms || []) if (r.prefs) prefs.set(r.id, r.prefs) }
export function rememberPrefs(roomId, p) { prefs.set(roomId, p) }
export function roomPrefs(roomId) { return prefs.get(roomId) || null }
export function isMuted(roomId) {
  const p = prefs.get(roomId)
  return !!p && (p.notify === 'none' || (p.muted && p.muted_until && new Date(p.muted_until) > new Date()))
}
