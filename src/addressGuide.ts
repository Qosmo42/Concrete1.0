import type { AddressKind } from './AddressView.tsx'
import { pathHeight } from './addressFlow.ts'
import { changedBytes, visit, type Calculation, type Location } from './hashLesson.ts'
import { addressSegments } from './wots.ts'

export type Segment = ReturnType<typeof addressSegments>[number]
export type Field = Segment['field']
export type Cue = Field | 'Source' | 'Output' | 'Left' | 'Right' | 'Bundle' | 'Start' | undefined

// Byte 9 chooses the layout of the last 12 bytes. The two paths deliberately
// leave a gap between their codes. FORS uses type 3 for both F and H.
export const addressKinds:Record<AddressKind,{code:number,role:string}>={
  WotsCHash: {code:16,role:'WOTS+C step'},
  WotsCPk: {code:17,role:'32 tips → FXMSS leaf'},
  FxmssTree: {code:18,role:'FXMSS parent'},
  WotsCPrf: {code:21,role:'WOTS+C start'},
  WotsCGrind: {code:22,role:'Counter search'},
  WotsTwHash: {code:0,role:'WOTS-TW step'},
  WotsTwPk: {code:1,role:'35 tips → XMSS leaf'},
  XmssTree: {code:2,role:'XMSS parent'},
  ForsTree: {code:3,role:'FORS leaf or parent'},
  ForsRoots: {code:4,role:'10 roots → FORS key'},
  WotsTwPrf: {code:5,role:'WOTS-TW start'},
  ForsPrf: {code:6,role:'FORS secret'},
}

export function visitKind(kind:AddressKind,at:Location):Location{
  const scene=kind.startsWith('Fors')?'fors':addressKinds[kind].code<16?'wots-tw':'wots-c'
  const target=visit(scene,at)
  switch(kind){
    case 'WotsCPrf': case 'WotsTwPrf': return {...target,node:'chain',position:0}
    case 'WotsCHash': case 'WotsTwHash': return {...target,node:'chain',position:at.position||1}
    case 'WotsCPk': case 'WotsTwPk': return {...target,node:'tips'}
    case 'FxmssTree': case 'XmssTree': return {...target,node:'parent',height:1}
    case 'WotsCGrind': return {...target,scene:'message-sf',node:'grind'}
    case 'ForsPrf': return {...target,node:'secret'}
    case 'ForsTree': return {...target,node:'leaf'}
    case 'ForsRoots': return {...target,node:'roots'}
  }
}

export function addressFields(address:Uint8Array,previous?:Uint8Array,picked?:Segment){
  const parts=addressSegments(address)
  const delta=previous?changedBytes(previous,address):[]
  const changed=parts.filter(part=>part.field!=='Padding'&&delta.some(i=>part.start<=i&&i<part.end))
  // Keep an intentional selection as the reader moves between nodes, but
  // never confuse a prefix coordinate with a coordinate in the payload.
  const chosen=parts.find(s=>s.field===picked?.field&&s.start===picked.start)
  const active=chosen??changed.find(p=>p.field==='Type')??changed.at(-1)??parts.filter(p=>p.field!=='Padding').at(-1)!
  return {parts,active,delta,chosen}
}

export function sourceLabel(at:Location,call:Calculation){
  if(call.name==='F'&&!call.result)return 'Trial hash'
  switch(at.node){
    case 'chain': return 'value['+at.position+']'
    case 'tips': return at.scene==='wots-c'?'Leaf '+at.slot:'XMSS leaf'
    case 'leaf': return 'FORS leaf'
    case 'secret': return 'Secret'
    case 'roots': return 'FORS key'
    case 'parent':
      if(at.height!==pathHeight(at))return 'Parent'
      return at.scene==='fors'?'Root '+at.tree:at.scene==='wots-c'?'FXMSS root':'XMSS root'
    case 'randomizer': return 'R'
    case 'inner': return 'inner'
    case 'digest': return 'digest'
    case 'grind': return '32 digits'
  }
}

export function traceOperand(call:Calculation,choice:number|undefined):Cue{
  if(choice===-1)return 'Output'
  const term=choice===undefined?undefined:call.terms[choice]
  if(!term)return undefined
  if(term.group)return 'Bundle'
  switch(term.label){
    case 'left':return 'Left'
    case 'right':return 'Right'
    case 'sk_seed':return 'Start'
    case 'secret':case 'fixed input':return 'Source'
    default:return term.label.startsWith('value[')?'Source':undefined
  }
}
