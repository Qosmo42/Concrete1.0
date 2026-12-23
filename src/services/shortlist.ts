import type { SavedPlace } from '../appTypes'

export const SHORTLIST_KEY = 'stoop_shortlist_v1'
function storageOrDefault(storage?: Storage | null) { try { return storage ?? (typeof globalThis.localStorage === 'undefined' ? null : globalThis.localStorage) } catch { return null } }
export function loadShortlist(storage?: Storage | null): SavedPlace[] {
  try { const raw = storageOrDefault(storage)?.getItem(SHORTLIST_KEY); if (!raw) return []; const parsed = JSON.parse(raw) as unknown; if (!Array.isArray(parsed)) return []; return parsed.filter((item): item is SavedPlace => !!item && typeof item === 'object' && !!(item as SavedPlace).data?.place?.id && typeof (item as SavedPlace).result?.score === 'number').slice(-3) } catch { return [] }
}
export function saveShortlist(places: SavedPlace[], storage?: Storage | null) {
  try { storageOrDefault(storage)?.setItem(SHORTLIST_KEY, JSON.stringify(places.slice(-3))) } catch { /* quota/private mode: keep in-memory */ }
}
