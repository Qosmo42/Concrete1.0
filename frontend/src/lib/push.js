// Web Push on this device: the browser creates a subscription (an address at its own push service
// plus encryption keys) and we give it to our server. Free and standard, no third-party account.
// Needs HTTPS (or http://localhost), a service worker and the person's permission.
import { api } from './api'

const KEY = 'svt.push'

export function pushSupport() {
  if (typeof window === 'undefined') return { ok: false, why: '' }
  if (!window.isSecureContext) return { ok: false, why: 'insecure' }          // http:// on a LAN address
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    const ios = /iPhone|iPad/.test(navigator.userAgent)
    return { ok: false, why: ios ? 'ios-install' : 'browser' }
  }
  return { ok: true, why: '' }
}

export const permission = () => (typeof Notification !== 'undefined' ? Notification.permission : 'denied')

function b64ToBytes(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4)
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

async function registration() {
  const existing = await navigator.serviceWorker.getRegistration('/')
  return existing || navigator.serviceWorker.register('/sw.js')
}

async function currentSub() {
  if (!pushSupport().ok) return null
  const reg = await navigator.serviceWorker.getRegistration('/')
  return reg ? reg.pushManager.getSubscription() : null
}

/** Ask permission (must follow a click), subscribe and register with the server. */
export async function enablePush() {
  const support = pushSupport()
  if (!support.ok) throw new Error(support.why)
  const cfg = await api.get('/api/notifications/push/config')
  if (!cfg.enabled) throw new Error('server')
  const perm = permission() === 'granted' ? 'granted' : await Notification.requestPermission()
  if (perm !== 'granted') { localStorage.setItem(KEY, 'off'); throw new Error('denied') }
  const reg = await registration()
  await navigator.serviceWorker.ready
  let sub = await reg.pushManager.getSubscription()
  const key = b64ToBytes(cfg.public_key)
  if (sub && sub.options?.applicationServerKey) {
    const same = new Uint8Array(sub.options.applicationServerKey).every((b, i) => b === key[i])
    if (!same) { await sub.unsubscribe(); sub = null }                  // server keys changed
  }
  if (!sub) {
    // the browser contacts its own push service (needs Internet): never wait forever
    const timeout = new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 20000))
    sub = await Promise.race([reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }), timeout])
  }
  await api.post('/api/notifications/push/subscribe', sub.toJSON())
  localStorage.setItem(KEY, 'on')
  return true
}

export async function disablePush() {
  localStorage.setItem(KEY, 'off')
  const sub = await currentSub().catch(() => null)
  if (sub) {
    await api.post('/api/notifications/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {})
    await sub.unsubscribe().catch(() => {})
  }
}

export async function pushActive() {
  if (localStorage.getItem(KEY) !== 'on' || permission() !== 'granted') return false
  return Boolean(await currentSub().catch(() => null))
}

/** At app start (signed in): re-send the subscription. After a logout, a password change or
 *  "log out all devices" the server forgot it; this restores it for whoever is signed in now. */
export async function refreshPush() {
  if (localStorage.getItem(KEY) !== 'on' || permission() !== 'granted' || !pushSupport().ok) return
  try {
    const sub = await currentSub()
    if (sub) await api.post('/api/notifications/push/subscribe', sub.toJSON())
    else await enablePush()
  } catch { /* stays in-app only */ }
}

/** Logout: this browser must stop receiving the previous account's notifications. */
export async function forgetPushOnLogout() {
  const sub = await currentSub().catch(() => null)
  if (sub) await sub.unsubscribe().catch(() => {})
}

export const PUSH_WHY = {
  insecure: 'Les notifications push demandent HTTPS. En local, ouvrez le site via https:// (voir « HTTPS en local » dans le README) ou via http://localhost sur cet ordinateur.',
  'ios-install': 'Sur iPhone/iPad : ajoutez d’abord Ilmova à l’écran d’accueil (Partager › Sur l’écran d’accueil), puis ouvrez-le depuis l’icône.',
  browser: 'Ce navigateur ne gère pas les notifications push.',
  denied: 'Notifications bloquées : autorisez-les dans les réglages du site (icône du cadenas dans la barre d’adresse).',
  server: 'Les notifications push sont désactivées sur ce serveur.',
  timeout: 'Le service de notification du navigateur ne répond pas. Vérifiez la connexion Internet de cet appareil puis réessayez.',
}
