import { describe, expect, it, vi } from 'vitest'
import { fetchWithFallback } from '../src/services/overpass'
it('falls back to the second Overpass mirror and retries first on next call', async () => {
  const fetcher=vi.fn(async(endpoint:string)=>{ if(endpoint.includes('overpass-api.de')) throw new Error('busy'); return {elements:[]} })
  const result=await fetchWithFallback('query',['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter'],fetcher as any)
  expect(result.elements).toEqual([]); expect(fetcher).toHaveBeenCalledTimes(2)
})

it('tries a third mirror when both the primary and Kumi fail', async () => {
  const fetcher=vi.fn(async(endpoint:string)=>{ if(!endpoint.includes('openstreetmap.fr')) throw new Error('busy'); return {elements:[]} })
  await fetchWithFallback('query',['https://overpass-api.de/api/interpreter','https://overpass.kumi.systems/api/interpreter','https://overpass.openstreetmap.fr/api/interpreter'],fetcher as any)
  expect(fetcher).toHaveBeenCalledTimes(3)
})
