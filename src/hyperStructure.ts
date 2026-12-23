import { DESCENDING, TOP } from './hyperPath.ts'
import { TOP_LEAVES, XMSS_HEIGHT } from './xmss.ts'

export const numberLabel = (n:number) => n.toLocaleString('en-US')

// A layer holds an array of perfect XMSS trees. Every slot in the array
// above authenticates one contiguous block of 512 roots in this layer.
export function treeCount(layer:number) {
  if (!Number.isInteger(layer) || layer<0 || layer>TOP) throw new RangeError('Invalid layer')
  return TOP_LEAVES ** (TOP-layer)
}

export function childTree(layer:number, tree:number, leaf:number) {
  if (layer===0 || !Number.isSafeInteger(tree) || tree<0 || tree>=treeCount(layer)
    || !Number.isInteger(leaf) || leaf<0 || leaf>=TOP_LEAVES) throw new RangeError('Invalid parent or leaf')
  // The bottom array needs 36 bits, so a JS bitwise shift would lose data.
  return tree * TOP_LEAVES + leaf
}

export const layerSizes = DESCENDING.map(layer=>({layer,count:treeCount(layer)}))

// Height is measured up from the leaves. Depth counts splits from the root.
export function levelsFor(rootHeight:number) {
  return Array.from({length:rootHeight+1},(_,depth)=>{
    const height=rootHeight-depth
    return {depth,height,count:2**depth,span:2**height}
  })
}
export const treeLevels = levelsFor(XMSS_HEIGHT)
export type TreeLevel = typeof treeLevels[number]

export function subtree(leaf:number,level:TreeLevel) {
  const index=Math.floor(leaf/level.span)
  const start=index*level.span
  return {index,start,end:start+level.span-1,center:(index+.5)/level.count}
}

export function leafWindow(leaf:number,size:number) {
  const start=Math.floor(leaf/size)*size
  return Array.from({length:size},(_,i)=>start+i)
}
