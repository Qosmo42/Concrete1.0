import { cachedJson } from './http'
import type { LatLng } from './types'
export async function fetchWiki(center: LatLng, signal?: AbortSignal) {
  const url = `https://en.wikipedia.org/w/api.php?action=query&generator=geosearch&ggscoord=${center.lat}|${center.lng}&ggsradius=1000&ggslimit=1&prop=extracts|info&exintro=1&explaintext=1&inprop=url&format=json&origin=*`
  const data = await cachedJson<{ query?: { pages?: Record<string, { title: string; extract?: string; fullurl?: string }> } }>(url, { signal, headers: { Accept: 'application/json' } })
  const page = data.query?.pages && Object.values(data.query.pages)[0]
  return page ? { title: page.title, summary: page.extract ?? '', url: page.fullurl ?? `https://en.wikipedia.org/wiki/${encodeURIComponent(page.title)}` } : null
}
