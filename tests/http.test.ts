import { describe, expect, it } from 'vitest'
import { cachedJson, clearApiCache } from '../src/services/http'
it('caches successful JSON responses in memory', async () => {
  clearApiCache(); const memory=new Map(); const session={getItem:()=>null,setItem:()=>{},removeItem:()=>{}} as unknown as Storage
  let calls=0
  const globalFetch=globalThis.fetch; globalThis.fetch=(async()=>{calls++;return new Response(JSON.stringify({ok:true}),{status:200})}) as typeof fetch
  const first=await cachedJson<{ok:boolean}>('https://example.test/x',{},{memory,session})
  const second=await cachedJson<{ok:boolean}>('https://example.test/x',{},{memory,session})
  globalThis.fetch=globalFetch
  expect(first.ok).toBe(true); expect(second.ok).toBe(true); expect(calls).toBe(1)
})

it('keys POST cache entries by body so different Overpass queries never collide', async () => {
  const memory=new Map(); const session={getItem:()=>null,setItem:()=>{},removeItem:()=>{}} as unknown as Storage
  let calls=0; const globalFetch=globalThis.fetch
  globalThis.fetch=(async()=>{calls++;return new Response(JSON.stringify({n:calls}),{status:200})}) as typeof fetch
  const a=await cachedJson<{n:number}>('https://example.test/overpass',{method:'POST',body:'data=queryA'},{memory,session})
  const b=await cachedJson<{n:number}>('https://example.test/overpass',{method:'POST',body:'data=queryB'},{memory,session})
  const again=await cachedJson<{n:number}>('https://example.test/overpass',{method:'POST',body:'data=queryA'},{memory,session})
  globalThis.fetch=globalFetch
  expect(calls).toBe(2); expect(a.n).toBe(1); expect(b.n).toBe(2); expect(again.n).toBe(1)
})
