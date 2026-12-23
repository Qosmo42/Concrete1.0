import type { Shape } from './fxmss.ts'

export type ExampleSelection = { shape:Shape, slot:number }

// Numbered links still work on their own. Pages without a leaf in the
// fragment keep the selection in the query, including the stateless path.
function numbered(hash:string) {
  return /^(#(?:fxmss|wots-c|adrs\/message|signing|verification)\/)([0-7])(?=\/|$)/.exec(hash)
}

export function exampleSelection(url:URL, fallback=0):ExampleSelection {
  const {hash,searchParams}=url
  const legacy=/^#(?:fxmss(?:\/[0-7]|\/keygen)?|paths\/spent)\/unbalanced$/.test(hash)
  const shape=legacy||hash==='#fxmss/spend'||searchParams.get('tree')==='unbalanced'?'unbalanced':'balanced'
  const explicit=numbered(hash)?.[2]
  // The short signing and verification URLs have always denoted leaf 0.
  const first=/^#(?:signing|verification)(?!\/stateless)(?:\/|$)/.test(hash) || hash==='#fxmss/spend'
  const saved=searchParams.get('leaf')
  const slot=explicit!==undefined?Number(explicit):first?0:saved&&/^[0-7]$/.test(saved)?Number(saved):fallback
  return {shape,slot}
}

export function exampleUrl(source:URL,{shape,slot}:ExampleSelection) {
  const url=new URL(source)
  if (/^#(?:fxmss|paths\/spent)\b/.test(url.hash)) {
    url.hash=url.hash.replace(/\/unbalanced$/,'').replace(/^#fxmss\/spend$/,'#fxmss/0')
  }
  if (shape==='unbalanced') url.searchParams.set('tree',shape)
  else url.searchParams.delete('tree')
  const match=numbered(url.hash)
  if (match) url.hash=match[1]+slot+url.hash.slice(match[0].length)
  if (match||!slot) url.searchParams.delete('leaf')
  else url.searchParams.set('leaf',String(slot))
  return url
}
