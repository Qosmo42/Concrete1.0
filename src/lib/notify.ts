import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { fmtDate, fmtTime, addDays, pad, parseDate } from './time'
import { db } from './db'
import type { Item } from './types'

/** days: JS getDay() values (0 = Sunday ... 6 = Saturday). text: custom message; empty => default text of a built-in reminder. */
export interface Reminder { id: string; time: string; enabled: boolean; days: number[]; text?: string; builtin?: boolean }
const WORK = [1, 2, 3, 4, 5]
export const DEFAULT_REMINDERS: Reminder[] = [
  { id: 'materials', time: '18:00', enabled: true, days: WORK, builtin: true },
  { id: 'tools', time: '20:00', enabled: true, days: WORK, builtin: true },
  { id: 'morning', time: '07:00', enabled: true, days: WORK, builtin: true },
  { id: 'endday', time: '16:30', enabled: true, days: WORK, builtin: true },
  { id: 'friday', time: '15:00', enabled: true, days: [5], builtin: true },
]
const KEY = 'ep.reminders'
export const loadReminders = (): Reminder[] => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null') as Partial<Reminder>[] | null
    if (saved) {
      const builtins = DEFAULT_REMINDERS.map(d => ({ ...d, ...saved.find(s => s.id === d.id), builtin: true, days: saved.find(s => s.id === d.id)?.days ?? d.days }))
      const custom = saved.filter(s => s.id && !DEFAULT_REMINDERS.some(d => d.id === s.id)).map(s => ({ time: '08:00', enabled: true, days: WORK, ...s }) as Reminder)
      return [...builtins, ...custom]
    }
  } catch { /* ignore */ }
  return DEFAULT_REMINDERS
}
export const saveReminders = (r: Reminder[]) => { try { localStorage.setItem(KEY, JSON.stringify(r)); localStorage.setItem('ep.settingsUpdated', String(Date.now())) } catch { /* ignore */ } }

export const isNative = () => Capacitor.isNativePlatform()
export const daysOf = (r: Reminder) => r.days

/** Message shown: the custom text if set, otherwise the default text of a built-in reminder. */
export const textOf = (r: Reminder, defaults: Record<string, string>) => (r.text?.trim() || defaults[r.id] || '').trim()

/** Next occurrences of enabled reminders after `now`, soonest first. */
export function nextReminders(list: Reminder[], now: Date, n = 3): { id: string; at: Date }[] {
  const out: { id: string; at: Date }[] = []
  for (const r of list.filter(x => x.enabled && x.days.length)) {
    const [h, m] = r.time.split(':').map(Number)
    for (let d = 0; d < 8; d++) {
      const at = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d, h, m)
      if (at > now && daysOf(r).includes(at.getDay())) { out.push({ id: r.id, at }); break }
    }
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, n)
}

export type SoundId = 'chime' | 'bell' | 'alarm' | 'none'
export interface Prefs { sound: SoundId; vibration: boolean }
const PREF_KEY = 'ep.notifPrefs'
export const loadPrefs = (): Prefs => { try { return { sound: 'chime', vibration: true, ...JSON.parse(localStorage.getItem(PREF_KEY) || '{}') } } catch { return { sound: 'chime', vibration: true } } }
export const savePrefs = (p: Prefs) => { try { localStorage.setItem(PREF_KEY, JSON.stringify(p)) } catch { /* ignore */ } }
export const playSound = (id: SoundId) => { if (id !== 'none') void new Audio(`${import.meta.env.BASE_URL}sounds/${id}.wav`).play().catch(() => { /* ignore */ }) }

/** Android fixes sound/vibration per CHANNEL, so every combination gets its own channel (the plugin's default channel is silent). */
const channelOf = (p: Prefs) => `rem_${p.sound}_${p.vibration ? 'v' : 'x'}`
async function ensureChannel(p: Prefs, label: string) {
  await LocalNotifications.createChannel({
    id: channelOf(p), name: `${label} (${p.sound === 'none' ? '–' : p.sound}${p.vibration ? ' + vibration' : ''})`, description: label,
    importance: p.sound === 'none' && !p.vibration ? 2 : 4, vibration: p.vibration, visibility: 1,
    ...(p.sound === 'none' ? {} : { sound: `ep_${p.sound}.wav` }),
  })
  return channelOf(p)
}

export type Perm = 'granted' | 'denied' | 'prompt' | 'unsupported'
export async function permission(): Promise<Perm> {
  if (isNative()) { const p = await LocalNotifications.checkPermissions(); return p.display === 'granted' ? 'granted' : p.display === 'denied' ? 'denied' : 'prompt' }
  if (typeof Notification === 'undefined') return 'unsupported'
  return Notification.permission === 'default' ? 'prompt' : Notification.permission
}
export async function requestPermission(): Promise<Perm> {
  if (isNative()) { const p = await LocalNotifications.requestPermissions(); return p.display === 'granted' ? 'granted' : 'denied' }
  if (typeof Notification === 'undefined') return 'unsupported'
  const r = await Notification.requestPermission(); return r === 'default' ? 'prompt' : r
}
export async function pendingCount(): Promise<number> { return isNative() ? (await LocalNotifications.getPending()).notifications.length : 0 }

/**
 * Native: let Android's alarm system deliver notifications (works with the app closed).
 * Returns how many are scheduled. Throws if Android refuses, so the UI can show the reason.
 * isExactNotification:true + the USE_EXACT_ALARM permission (AndroidManifest) = delivered on the minute.
 */
export async function applySchedule(list: Reminder[], defaults: Record<string, string>, title: string): Promise<number> {
  if (!isNative()) return 0
  const pending = (await LocalNotifications.getPending()).notifications.filter(n => n.id < ITEM_BASE) // item notifications are managed separately
  if (pending.length) await LocalNotifications.cancel({ notifications: pending.map(n => ({ id: n.id })) })
  if ((await LocalNotifications.checkPermissions()).display !== 'granted') return 0
  const channelId = await ensureChannel(loadPrefs(), title)
  const notifications = list.flatMap((r, idx) => {
    if (!r.enabled || !textOf(r, defaults)) return []
    const [hour, minute] = r.time.split(':').map(Number)
    return daysOf(r).map(d => ({
      id: (idx + 1) * 10 + d, title, body: textOf(r, defaults), channelId,
      schedule: { on: { weekday: d + 1, hour, minute }, allowWhileIdle: true }, // Capacitor weekday: 1 = Sunday
    }))
  })
  if (notifications.length) await LocalNotifications.schedule({ notifications })
  return notifications.length
}

/** A test notification in ~10 s (native) or immediately (browser). */
export async function sendTest(title: string, body: string) {
  if (isNative()) {
    const channelId = await ensureChannel(loadPrefs(), title)
    await LocalNotifications.schedule({ notifications: [{ id: 9999, title, body, channelId, schedule: { at: new Date(Date.now() + 10000), allowWhileIdle: true } }] })
  } else if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    new Notification(title, { body })
  }
}

/** Web/PWA: called every ~20 s while the app is open. */
export function webTick(list: Reminder[], defaults: Record<string, string>, title: string, now = new Date()) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
  const hm = fmtTime(now), today = fmtDate(now)
  for (const r of list) {
    if (!r.enabled || r.time !== hm || !daysOf(r).includes(now.getDay())) continue
    const k = `ep.fired.${r.id}`
    if (localStorage.getItem(k) === today) continue
    localStorage.setItem(k, today)
    const body = textOf(r, defaults); if (!body) continue
    navigator.serviceWorker?.ready.then(reg => reg.showNotification(title, { body, icon: '/icon-192.png', tag: r.id })).catch(() => new Notification(title, { body }))
  }
}

// ───────── one-off notifications for important items ─────────
/** Item notification ids live above this so they never collide with the recurring reminders (ids < 1000). */
export const ITEM_BASE = 1_000_000
export const itemNotifId = (id: string) => { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) | 0; return ITEM_BASE + (Math.abs(h) % 1_000_000_000) }

/** `<input type="datetime-local">` value <-> epoch ms (local time) */
export const toLocalInput = (ms?: number) => { if (!ms) return ''; const d = new Date(ms); return `${fmtDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}` }
export const fromLocalInput = (v: string) => { if (!v) return undefined; const [d, h] = v.split('T'); const dt = parseDate(d); const [hh, mm] = h.split(':').map(Number); dt.setHours(hh, mm, 0, 0); return dt.getTime() }
/** Quick choices relative to the working day the item is for. */
export const presetAt = (forDate: string, kind: 'morning' | 'evening') => fromLocalInput(kind === 'morning' ? `${forDate}T07:00` : `${addDays(forDate, -1)}T18:00`)!
export const remindText = (ms: number, locale: string) => new Date(ms).toLocaleString(locale, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/** Items that still need a notification: not deleted, not yet prepared, in the future. */
export const dueSoon = (items: Item[], now = Date.now()) => items.filter(i => i.remindAt && !i.deletedAt && !i.prepared && i.remindAt > now)

/**
 * Native: make Android's pending item notifications match `items` exactly
 * (prepared / deleted / edited / past items are removed). Safe to call after any change.
 */
export async function syncItemNotifications(items: Item[], title: string, body: (name: string) => string): Promise<number> {
  if (!isNative()) return 0
  const pending = (await LocalNotifications.getPending()).notifications.filter(n => n.id >= ITEM_BASE && n.id !== 9999)
  if (pending.length) await LocalNotifications.cancel({ notifications: pending.map(n => ({ id: n.id })) })
  const want = dueSoon(items)
  if (!want.length || (await LocalNotifications.checkPermissions()).display !== 'granted') return 0
  const channelId = await ensureChannel(loadPrefs(), title)
  await LocalNotifications.schedule({ notifications: want.map(i => ({ id: itemNotifId(i.id), title, body: body(i.name), channelId, schedule: { at: new Date(i.remindAt!), allowWhileIdle: true } })) })
  return want.length
}

/** Web/PWA fallback, called from the 20 s tick: shows item notifications that are due (and not older than 12 h). */
export async function webItemTick(title: string, body: (name: string) => string, now = Date.now()) {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
  const all = await db.items.filter(i => !!i.remindAt && !i.deletedAt && !i.prepared).toArray()
  for (const i of all) {
    if (i.remindAt! > now || i.remindAt! < now - 12 * 3600_000) continue
    const k = `ep.firedItem.${i.id}`
    if (localStorage.getItem(k) === String(i.remindAt)) continue
    localStorage.setItem(k, String(i.remindAt))
    navigator.serviceWorker?.ready.then(reg => reg.showNotification(title, { body: body(i.name), icon: '/icon-192.png', tag: i.id })).catch(() => new Notification(title, { body: body(i.name) }))
  }
}
