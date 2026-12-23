import type { FxTree } from './fxmss.ts'
import { hashInput, hex } from './wots.ts'
import { leafRange, topInput, topSteps, TOP_LEAVES, TW_CHAINS, XMSS_HEIGHT, type XmssLevels } from './xmss.ts'

// A leaf number is the one-time key slot. On the short side of an
// unbalanced FXMSS tree its address index is different from that slot.
export function rootPath(tree:FxTree, top:boolean, slot:number) {
  const leaves=top?TOP_LEAVES:tree.proofs.length
  if (!Number.isInteger(slot)||slot<0||slot>=leaves) throw new RangeError('Invalid tree leaf')
  const depth=top?XMSS_HEIGHT:tree.proofs[slot].leaf.depth
  const steps={...topSteps,end:topSteps.leaf+depth}
  return {
    top,slot,leaves,depth,steps,tree,
    name:top?'Top XMSS':'FXMSS',
    scheme:top?'WOTS-TW':'WOTS+C',
    root:top?'sl_root' as const:'sf_root' as const,
    chains:top?TW_CHAINS:tree.proofs[slot].chains.rows.length,
    compression:top?'T_sl':'T_sf',
  }
}
export type RootPath=ReturnType<typeof rootPath>

// Read the same two children used by key generation, in address order.
// A round is counted from the selected leaf, never from the root.
export function parentHash(path:RootPath,round:number,levels?:XmssLevels) {
  const {top,tree,slot,depth}=path
  if (!Number.isInteger(round)||round<1||round>depth) throw new RangeError('Invalid pair')
  if(top){
    if(!levels)return
    const index=slot>>round
    const children=levels[round-1]
    const label=(side:number)=>(round===1?'Leaf ':'Leaves ')+leafRange(round-1,index*2+side)
    return {index,height:round,left:label(0),right:label(1),
      parts:topInput.pair(round,index,children[index*2],children[index*2+1]),
      result:hex(levels[round][index])}
  }
  const parent=tree.proofs[slot].path[round]
  const {index}=parent
  const children=tree.rows[parent.depth+1]
  const left=children[2*index],right=children[2*index+1]
  const label=(node:typeof left)=>node.slot===undefined
    ? 'Height '+(255-node.depth)+', index '+node.index:'Leaf '+node.slot
  return {index,height:255-parent.depth,left:label(left),right:label(right),
    parts:hashInput.parent(left.digest,right.digest,parent.depth,index),result:parent.digest}
}

// Preserve all nine levels on the selected XMSS path. Only fold branches
// off that path. The seven other groups of 64 retain their outline from
// the key pair view. FXMSS is small enough to draw every individual leaf.
export type RootNode={
  depth:number, index:number, slot?:number, folded:boolean, active:boolean,
  first:number, x:number, y:number, children?:[RootNode,RootNode]
}
export function rootDiagram({top,tree,slot,depth}:RootPath) {
  const nodes:RootNode[]=[]
  const height=top?XMSS_HEIGHT:tree.rows.length-1
  let cursor=0
  function visit(d:number,i:number):RootNode {
    const h=height-d
    const active=top?(slot>>h)===i:tree.proofs[slot].path[depth-d]?.index===i
    const leaf=top?(h===0?i:undefined):tree.rows[d][i].slot
    const folded=top&&!active&&d>=3&&h>0
    const start=cursor
    let children:RootNode['children']
    if(leaf!==undefined) {
      // Reserve enough room for both numbered leaves in the magnified pair.
      cursor+=top ? 1.65 : 1
    } else if(folded) {
      cursor+=h<6 ? .79 : 1
    } else {
      children=[visit(d+1,2*i),visit(d+1,2*i+1)]
    }
    const first=leaf??children?.[0].first??(i<<h)
    const node={depth:d,index:i,slot:leaf,folded,active,first,children,
      x:leaf!==undefined?0:h/height, y:(start+cursor)/2}
    nodes.push(node)
    return node
  }
  visit(0,0)
  for(const node of nodes)node.y/=cursor
  return nodes
}
