import { FORS_BITS, FORS_DIGEST_BYTES, FORS_HEIGHT, forsDigits } from './fors.ts'
import { TOP_LEAVES, XMSS_HEIGHT } from './xmss.ts'

export const N_LAYERS=5
export const treeBits = (N_LAYERS - 1) * XMSS_HEIGHT
export const treeBytes = Math.ceil(treeBits / 8)
export const leafBytes = Math.ceil(XMSS_HEIGHT / 8)

// FORS reads from the high end of its byte string. Both integers keep
// their low bits. Rounding is applied separately to all three fields.
export const digestFields = [
  {name:'FORS_DIGEST_SIZE',label:'FORS',bytes:FORS_DIGEST_BYTES,start:0,bits:FORS_BITS,ref:'SPHX_FORS_COUNT'},
  {name:'SPHX_DIGEST_TREE_INDEX_SIZE',label:'Tree index',bytes:treeBytes,start:FORS_DIGEST_BYTES,bits:treeBits,ref:'SPHX_TREE_INDEX_BITS'},
  {name:'SPHX_DIGEST_LEAF_INDEX_SIZE',label:'Leaf index',bytes:leafBytes,start:FORS_DIGEST_BYTES+treeBytes,bits:XMSS_HEIGHT,ref:'SPHX_XMSS_HEIGHT'},
]
export const digestWidth=FORS_DIGEST_BYTES+treeBytes+leafBytes
export function digestByte(offset:number) {
  if (!Number.isInteger(offset) || offset<0 || offset>=digestWidth) throw new RangeError('Invalid digest offset')
  const field=digestFields.find(f=>offset<f.start+f.bytes)!
  const unused=field.bytes*8-field.bits
  const skipLeft=field.start!==0 && offset===field.start ? unused : 0
  const skipRight=offset===FORS_DIGEST_BYTES-1 ? unused : 0
  return {field,skipLeft,skipRight}
}

// Each successive tree number is the quotient. Its remainder is the
// next WOTS-TW address. Use division, since the bottom index is 36 bits.
export function routeDigits(tree:number, key:number) {
  if (!Number.isSafeInteger(tree) || tree < 0 || tree >= TOP_LEAVES**(N_LAYERS-1) ||
      !Number.isInteger(key) || key < 0 || key >= TOP_LEAVES) throw new RangeError('Invalid hypertree address')
  return Array.from({length:N_LAYERS},(_,layer) => {
    const current = {layer,tree,key,bits:key.toString(2).padStart(XMSS_HEIGHT,'0')}
    key = tree % TOP_LEAVES
    tree = Math.floor(tree/TOP_LEAVES)
    return current
  })
}

// Count from the high bit of byte zero. End offsets are exclusive.
export type BitRange={start:number,end:number,bits:string,value:number}
export type Destination={kind:'fors'|'layer',index:number}|{kind:'tree'}

export function splitDigest(bytes:Uint8Array) {
  if(bytes.length!==32)throw new RangeError('Expected a 32-byte H_msg_sl result')
  const binary=Array.from(bytes,b=>b.toString(2).padStart(8,'0')).join('')
  const range=(start:number,bits:string):BitRange=>({
    start,end:start+bits.length,bits,value:parseInt(bits,2),
  })
  const prefix=bytes.slice(0,FORS_DIGEST_BYTES)
  const leaves=forsDigits(prefix).map((bits,i)=>range(i*FORS_HEIGHT,bits))
  const low=(field:typeof digestFields[number])=>{
    const end=(field.start+field.bytes)*8
    return range(end-field.bits,binary.slice(end-field.bits,end))
  }
  const tree=low(digestFields[1]),leaf=low(digestFields[2])
  // Layer zero has its own two-byte field, seven bits after the tree.
  const layers=routeDigits(tree.value,leaf.value).map(({layer,tree:parent,bits})=>{
    const start=layer===0?leaf.start:tree.end-layer*XMSS_HEIGHT
    return {...range(start,bits),layer,tree:parent}
  })
  return {bytes,binary,prefix,leaves,tree,leaf,layers}
}
export type SplitDigest=ReturnType<typeof splitDigest>

export function selectedRange(data:SplitDigest,choice:Destination) {
  return choice.kind==='tree'?data.tree:
    choice.kind==='fors'?data.leaves[choice.index]:data.layers[choice.index]
}

export function bitOwner(bit:number):Destination|undefined {
  if(!Number.isInteger(bit)||bit<0||bit>=digestWidth*8)return
  if(bit<FORS_BITS)return {kind:'fors',index:Math.floor(bit/FORS_HEIGHT)}
  const {field,skipLeft,skipRight}=digestByte(Math.floor(bit/8))
  if(bit%8<skipLeft||bit%8>=8-skipRight)return
  return {kind:'layer',index:field===digestFields[2]?0:
    Math.ceil((digestFields[2].start*8-bit)/XMSS_HEIGHT)}
}
