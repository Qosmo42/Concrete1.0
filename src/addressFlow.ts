import { FORS_HEIGHT, treeNumbers } from './fors.ts'
import { keyPosition } from './fxmss.ts'
import { XMSS_HEIGHT } from './xmss.ts'
import { isMessage, type Location } from './hashLesson.ts'
import type { SigningExamples } from './signing.ts'

export function pathLeaf(samples:SigningExamples, at:Location) {
  const proof=samples.stateless.data.original.proof
  if(at.scene==='fors') return proof.forest.trees[at.tree].position
  return at.scene==='wots-tw'?proof.layers[at.layer].key:at.slot
}

export function pathHeight(at:Location) {
  return at.scene==='fors'?FORS_HEIGHT:at.scene==='wots-tw'?XMSS_HEIGHT:keyPosition(at.shape,at.slot).depth
}

// Each shortcut is a real output on the selected path, including both
// ends of a chain. Intermediate hashes sit between these destinations.
export function landmarks(samples:SigningExamples,at:Location){
  const leaf=pathLeaf(samples,at)
  const height=pathHeight(at)
  const stop=(label:string,patch:Partial<Location>,progress:number)=>({
    label,to:{...at,...patch},progress:Math.max(0,Math.min(1,progress)),
  })
  if(isMessage(at.scene)) {
    const nodes:Location['node'][]=['randomizer','inner','digest','grind']
    const labels=['Randomizer','First hash','Digest','32 digits']
    return nodes.slice(0,at.scene==='message-sf'?4:3).map((node,i)=>
      stop(labels[i],{node},nodes.indexOf(at.node)-i+1))
  }
  if(at.scene==='fors')return [
    stop('Secret',{node:'secret'},1),
    stop('Leaf '+leaf,{node:'leaf'},at.node==='secret'?0:1),
    stop('Root '+at.tree,{node:'parent',height},at.node==='parent'?at.height/height:at.node==='roots'?1:0),
    stop('FORS key',{node:'roots'},at.node==='roots'?1:0),
  ]
  return [
    stop('Secret',{node:'chain',position:0},1),
    stop('Chain tip',{node:'chain',position:15},at.node==='chain'?at.position/15:1),
    stop('Leaf '+leaf,{node:'tips'},at.node==='chain'?0:1),
    stop((at.scene==='wots-c'?'FXMSS':'XMSS')+' root',{node:'parent',height},at.node==='parent'?at.height/height:0),
  ]
}

export type NextHash={ to:Location, label:string, operand:number, word?:number }

// Follow a node's actual output bytes into the appropriate input of the
// next equation. A tip or a root occupies a particular 16-byte slot.
export function nextHash(samples:SigningExamples,at:Location):NextHash|undefined {
  const link=(patch:Partial<Location>,label:string,operand:number,word?:number)=>
    ({to:{...at,...patch},label,operand,word})
  const sf=at.scene==='wots-c'
  switch(at.node){
    case 'secret':return link({node:'leaf'},'F',3)
    case 'chain':return at.position<15?link({position:at.position+1},'F',3):
      link({node:'tips'},sf?'T_sf':'T_sl',3,at.chain)
    case 'tips':case 'leaf':case 'parent': {
      const h=at.node==='parent'?at.height:0
      if(h===pathHeight(at))return at.scene==='fors'?link({node:'roots'},'T_k',3,at.tree):undefined
      const index=sf?samples.stateful[at.slot].chains.keyIndex:pathLeaf(samples,at)
      const right=(index>>h)&1
      return link({node:'parent',height:h+1},'H',3+right)
    }
    case 'randomizer':return link({node:'inner'},'the first hash',0)
    case 'inner':return link({node:'digest'},'the second hash',2)
    case 'digest':return at.scene==='message-sf'?link({node:'grind'},'H_grind',3):undefined
  }
}

// Only follow a child that is actually computed on this path. The other
// input to H is a sibling supplied in the authentication path.
export function sourceOf(samples:SigningExamples,at:Location,operand:number):Location|undefined {
  let source:Location
  switch(at.node){
    case 'chain':
      if(!at.position)return
      source={...at,position:at.position-1}
      break
    case 'tips':source={...at,node:'chain',position:15}; break
    case 'leaf':source={...at,node:'secret'}; break
    case 'parent':source=at.height===1?{...at,node:at.scene==='fors'?'leaf':'tips'}:{...at,height:at.height-1}; break
    case 'roots':source={...at,node:'parent',height:FORS_HEIGHT}; break
    case 'inner':source={...at,node:'randomizer'}; break
    case 'digest':
      if(operand===0)return {...at,node:'randomizer'}
      source={...at,node:'inner'}
      break
    case 'grind':source={...at,node:'digest'}; break
    default:return
  }
  if(nextHash(samples,source)?.operand===operand)return source
}

export type XY={x:number,y:number}

// The proof moves along one line. Siblings join it from the left-input
// side (above) or right-input side (below). Only narrow FORS paths turn.
export function proofLayout(fors:boolean,index:number,width:number,height:number) {
  const n=fors?FORS_HEIGHT:XMSS_HEIGHT
  const turn=fors&&width<640
  const tight=!fors&&width<280
  const first=turn?20:fors?Math.min(90,width*.098):tight?14:Math.min(38,width*.096)
  const last=turn?width-24:fors?width-Math.min(254,width*.257):width-(tight?14:18)
  // The XMSS leaf holds three digits. Leave extra room for it on phones.
  const gap=tight?4:0
  const step=(last-first-gap)/(turn?7:n)
  const y=height*(fors ? .475 : .52)
  const nodes=Array.from({length:n+1},(_,h)=>{
    if(!turn) return {x:first+h*step+(h?gap:0),y}
    return h<=6 ? {x:first+(h+1)*step,y:46} : {x:first+(14-h)*step,y:144}
  })
  const peers=nodes.slice(0,n).map(({x,y},i)=>{
    const side=(index>>i)&1?-1:1
    if(turn&&i===6)return {x:x+side*16,y:95}
    return {x,y:y+side*(turn?32:height*.25)}
  })
  const rackX=width-Math.min(144,width*.146)
  const roots=treeNumbers.map(i=>turn?
    {x:width*(i+.5)/treeNumbers.length,y:217}:
    {x:rackX,y:height*(i+.5)/treeNumbers.length})
  const key=turn?{x:width/2,y:height-23}:{x:width-39,y}
  const start=turn?{x:first,y:46}:{x:25,y}
  return {nodes,peers,roots,key,start,turn,step}
}
