// Ativar / desativar notificações no celular (Web Push).
import { supabase } from './supabase'

export const VAPID_PUBLIC = 'BL9y2xfGcV3dFa3vgNFUM9IzsLNmpHVcNEmnvDETnWOTgCfZw1360BLkisFTPvlxU_K0TEmKAslhTRQ1E6nBpzc'

export const pushSupported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
export const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true

const b64ToBytes = (b64: string) => {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4)
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

async function registration() {
  return (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register('/sw.js'))
}

export async function currentSubscription() {
  if (!pushSupported()) return null
  const reg = await registration()
  return reg.pushManager.getSubscription()
}

export async function enablePush() {
  if (!pushSupported()) throw new Error('Este navegador não aceita notificações. No iPhone, adicione o painel à Tela de Início primeiro.')
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') throw new Error('As notificações foram bloqueadas. Libere nas configurações do navegador/celular.')
  const reg = await registration()
  await navigator.serviceWorker.ready
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(VAPID_PUBLIC) }))
  const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } }
  const { error } = await supabase!
    .from('push_subscriptions')
    .upsert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth, device: navigator.userAgent.slice(0, 200) }, { onConflict: 'endpoint' })
  if (error) throw new Error(error.message.includes('push_subscriptions') ? 'Falta rodar o SQL das notificações no Supabase.' : error.message)
}

export async function disablePush() {
  const sub = await currentSubscription()
  if (!sub) return
  await supabase!.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
  await sub.unsubscribe()
}

export async function sendTest() {
  const { error } = await supabase!.rpc('push_test')
  if (error) throw new Error(error.message)
}
