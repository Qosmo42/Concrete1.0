import { FORS_COUNT, FORS_HEIGHT, FORS_LEAVES } from './fors.ts'
import { callAt, start, type Location } from './hashLesson.ts'
import { keySlot } from './fxmss.ts'
import { decodeHex } from './merkle.ts'
import type { SigningExamples } from './signing.ts'
import { addressSegments, hex } from './wots.ts'
import { XMSS_HEIGHT } from './xmss.ts'

// Links from other diagrams carry the public address alone. Never carry
// seeds, message bytes or the input value from a tampering experiment.
export function locate(samples:SigningExamples, encoded?:string, preferred=start.slot){
  const shape=samples.stateful[0].chains.treeShape?'balanced':'unbalanced'
  const initial:Location={...start,shape,slot:preferred}
  const fallback={at:initial,matched:!encoded}
  if(!encoded||!/^([a-f\d]{44}|[a-f\d]{20})$/i.test(encoded))return fallback
  const bytes=decodeHex(encoded)
  const type=bytes[9]
  if((bytes.length===10&&type!==22)||![0,1,2,3,4,5,6,16,17,18,21,22].includes(type))return fallback
  const fields=addressSegments(bytes)
  const get=(name:string)=>Number(fields.find(p=>p.field===name)?.value??0)
  const index=get('Index'),layer=get('Layer'),chain=get('Chain')
  const h=get('Height')
  // A key-generation tree can contain leaves outside the fixed signature.
  // For those, show the same operation and explicitly flag the different path.
  let at:Location={...initial,layer:layer<samples.stateless.data.keys.length?layer:0}
  if(type<16) at.scene='wots-tw'
  else at.slot=keySlot(shape,255-h,index)??preferred
  switch(type){
    case 0: case 5: case 16: case 21:
      at.node='chain'
      at.chain=chain<(type<16?35:32)?chain:0
      at.position=type===5||type===21?0:Math.min(15,get('Step')+1)
      break
    case 1: case 17: at.node='tips'; break
    case 18: {
      // Multiple leaves can reach a parent. Keep the current path when it does.
      const candidates=[samples.stateful[preferred],...samples.stateful]
      at.node='parent'
      at.height=1
      for (const {proof} of candidates) {
        const step=proof.path.findIndex(n=>255-n.depth===h&&n.index===index)
        if(step>0){at.slot=proof.slot;at.height=step;break}
      }
      break
    }
    case 2:
      at.node='parent'
      at.height=h>0&&h<=XMSS_HEIGHT?h:1
      break
    case 3: case 4: case 6: {
      at.scene='fors'
      at.node=type===4?'roots':type===6?'secret':h===0?'leaf':'parent'
      at.height=h>0&&h<=FORS_HEIGHT?h:1
      const tree=Math.floor(index/(FORS_LEAVES>>(at.node==='parent'?at.height:0)))
      at.tree=tree<FORS_COUNT?tree:0
      break
    }
    case 22: at={...at,scene:'message-sf',node:'grind'}; break
  }
  const actual=callAt(samples,at).address!
  return {at,matched:hex(actual.slice(0,bytes.length))===encoded.toLowerCase()}
}

// A first visit compares with an adjacent real operation. The next click
// replaces this reference with the node that the user just left.
export function neighbor(at:Location):Location{
  switch(at.node){
    case 'chain': return at.position>0?{...at,position:at.position-1}:{...at,chain:at.chain?at.chain-1:1}
    case 'parent': return at.height>1?{...at,height:at.height-1}:{...at,node:at.scene==='fors'?'leaf':'tips'}
    case 'tips': return {...at,node:'chain',position:15}
    case 'leaf': return {...at,node:'secret'}
    case 'secret': return {...at,tree:at.tree?at.tree-1:1}
    case 'roots': return {...at,node:'parent',height:FORS_HEIGHT}
    default: return {...at,slot:at.slot?at.slot-1:1}
  }
}
