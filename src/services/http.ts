const memory = new Map<string, { at: number; value: unknown }>()
const TTL = 5 * 60 * 1000

export function cacheKey(url: string) { return `stoop:${url}` }

export async function cachedJson<T>(url: string, init: RequestInit & { timeoutMs?: number } = {}, deps: { memory?: Map<string, unknown>, session?: Storage | null } = {}): Promise<T> {
  const key = cacheKey(url + (typeof init.body === 'string' ? `::${init.body}` : ''))
  const now = Date.now()
  const mem = (deps.memory as Map<string, { at: number; value: T }> | undefined) ?? memory
  const session = deps.session ?? (typeof globalThis.sessionStorage === 'undefined' ? null : globalThis.sessionStorage)
  const hit = mem.get(key)
  if (hit && now - hit.at < TTL) return hit.value as T
  const raw = session?.getItem(key)
  if (raw) {
    try { const parsed = JSON.parse(raw) as { at: number; value: T }; if (now - parsed.at < TTL) return parsed.value } catch {}
  }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), init.timeoutMs ?? 9000)
  try {
    const signal = init.signal ? AbortSignal.any([init.signal, controller.signal]) : controller.signal
    const response = await fetch(url, { ...init, signal })
    if (!response.ok) throw new Error(`${response.status} ${response.statusText}`)
    const value = await response.json() as T
    mem.set(key, { at: now, value })
    try { session?.setItem(key, JSON.stringify({ at: now, value })) } catch {}
    return value
  } finally { clearTimeout(timer) }
}

export function clearApiCache() {
  memory.clear()
  if (typeof sessionStorage !== 'undefined') Object.keys(sessionStorage).filter(k => k.startsWith('stoop:')).forEach(k => sessionStorage.removeItem(k))
}
