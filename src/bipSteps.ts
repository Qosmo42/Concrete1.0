import { keyPosition } from './fxmss.ts'
import type { python } from './bipPython.ts'
import type { AddressKind } from './AddressView.tsx'
import type { Segment } from './addressGuide.ts'
import type { Calculation, Location } from './hashLesson.ts'
import { selectedRange, type Destination, type SplitDigest } from './digest.ts'
import { FORS_HEIGHT, FORS_LEAVES } from './fors.ts'
import type { FieldName, KeyRow } from './generationPlan.ts'
import type { SignatureField } from './signing.ts'
import { LEAVES, HEIGHT } from './merkle.ts'
import { TW_CHAINS, XMSS_HEIGHT } from './xmss.ts'

export type Excerpt=keyof typeof python
export type LineChoice=number|readonly [number,number]
export type CodeStep={id:Excerpt,label:string,example?:string,focus?:LineChoice,shaCall?:'inner'|'digest'}
export function step(id:Excerpt,label:string,example?:string,focus?:LineChoice):CodeStep{
  return {id,label,example,focus}
}

// Values here describe the selected example. Never interpolate them into
// the original lines, so the reader can still compare the source verbatim.
export function choiceSteps(data:SplitDigest,at:Destination,signing=false):CodeStep[]{
  const r=selectedRange(data,at)
  if(at.kind==='fors'){
    const i=at.index
    const pending=(8-r.end%8)%8
    const total=parseInt(data.binary.slice(r.start,r.end+pending),2)
    const index=i*FORS_LEAVES+r.value
    return [
      step('base_2b','Read bits',`b = ${FORS_HEIGHT}   ·   baseb[${i}] = ${total} >> ${pending} = ${r.value}`),
      step(signing?'forsPick':'forsRead','Forest index',`i = ${i}   ·   tree_index = ${i} × ${FORS_LEAVES} + ${r.value} = ${index}`,signing?1490:1534),
      step('forsPrefix','Digest',`FORS_DIGEST_SIZE = ${data.prefix.length}   ·   fors_digest = digest[:${data.prefix.length}]`),
    ]
  }
  const tree=step('addressBits','Tree index',`SPHX_TREE_INDEX_BITS = ${data.tree.bits.length}   ·   tree_index = ${data.tree.value}`,1586)
  const leaf=step('addressBits','Leaf index',`SPHX_XMSS_HEIGHT = ${XMSS_HEIGHT}   ·   leaf_index = ${data.leaf.value}`,1587)
  if(at.kind==='tree')return [tree,leaf]
  if(at.index===0)return [leaf,tree]
  const prev=data.layers[at.index-1],now=data.layers[at.index]
  return [
    step(signing?'htSign':'htVerify','Layer '+at.index,
      `tree_index = ${prev.tree}  →  leaf_index = ${now.value}   ·   tree_index = ${now.tree}`,
      signing?[1160,1161]:[1198,1199]),
    tree,
  ]
}

// The first ten bytes belong to Address.pack. The remaining three words
// depend on the concrete address type. A field may span several zero words.
export function addressSteps(kind:AddressKind,part?:Segment):CodeStep[]{
  const bytes=part ? (part.end-part.start===1?'Byte '+part.start:'Bytes '+part.start+'–'+(part.end-1))+'   ·   '+part.field+' = '+part.value : undefined
  const packLine=(offset:number)=>offset===0?277:offset<9?278:offset===9?279:280+Math.floor((offset-10)/4)
  const pack=step('pack','Pack bytes',bytes,part?[packLine(part.start),packLine(part.end-1)]:undefined)
  // Multi-line serializers give the type and the word assignments separate lines.
  const type=part?.field==='Type'
  let line:LineChoice|undefined
  if(kind==='WotsCPrf')line=type?349:part?.field==='Chain'?351:part?350:[348,352]
  if(kind==='WotsTwHash'&&part)line=type?290:291
  if(kind==='ForsTree'&&part)line=type?319:320
  const build=step(kind,'ADRS',bytes,line)
  return part&&(part.start<10||part.field==='Padding')?[pack,build]:[build,pack]
}

export function chainSteps(tw:boolean,i:number,position:number,supplied=false,signing=false):CodeStep[]{
  const sign=step(tw?'twSign':'cSign','Sign',`i = ${i}`,tw?[784,786]:[956,958])
  if(supplied)return [
    step(tw?'twRead':'cRead','Signature',`i = ${i}   ·   indexes[${i}] = ${position}`),
    step(tw?'wots_tw_message_to_indexes':'wots_c_map_digest','Digits',undefined,tw?(i<32?699:704):849),
  ]
  if(!position)return [
    signing?{...sign,focus:tw?783:[952,955]}:step(tw?'twStart':'cStart','Chain start',`i = ${i}`),
    step('PRF','PRF'),step(tw?'WotsTwPrf':'WotsCPrf','ADRS'),
  ]
  const steps=[
    step(tw?'wots_tw_chain_iter':'wots_c_chain_iter','Step',`chain_index = ${i}   ·   j = ${position-1}   ·   position ${position-1} → ${position}`),
    step('F','F'),step(tw?'WotsTwHash':'WotsCHash','ADRS'),
  ]
  if(signing)steps.push(sign)
  return steps
}

export function tipSteps(tw:boolean,generating:boolean){
  return [
    step(tw?generating?'twKey':'twRecovered':generating?'cKey':'cRecovered','Tips',tw?'35 × 16 bytes':'32 × 16 bytes'),
    step(tw?'T_sl':'T_sf',tw?'T_sl':'T_sf'),step(tw?'WotsTwPk':'WotsCPk','ADRS'),
    step(tw?generating?'xmssLeaf':'xmssRead':generating?'fxLeaf':'fxRead','Leaf'),
  ]
}

export function forsPartSteps(i:number,part:number,reading:boolean):CodeStep[]{
  const slot=part?'i = '+i+'   ·   j = '+(part-1):'i = '+i
  if(reading)return [
    part?step('forsPair','Sibling',slot,1544):step('forsLeaf','Secret',slot,1533),
    step('slRead','FORS signature',undefined,1674),
  ]
  return [
    part?step('forsSign','Sibling',slot,[1494,1497]):step('forsPick','Secret',slot,1491),
    step('forsSign','Join',undefined,[1498,1499]),
  ]
}

export function forsHashSteps(i:number,leaf:number,h:number):CodeStep[]{
  const index=i*FORS_LEAVES+leaf
  if(h===0)return [
    step('forsLeaf','Leaf',`i = ${i}   ·   index_set[${i}] = ${leaf}   ·   tree_index = ${index}`),
    step('F','F'),step('ForsTree','ADRS'),
  ]
  const j=h-1
  return [
    step('forsPair','Pair',`j = ${j}   ·   (${index} >> ${j}) % 2 = ${(index>>j)&1}`,(index>>j)&1?1547:1549),
    step('H','H'),step('forsParent','Parent',`tree_height = ${h}   ·   tree_index = ${index>>h}`),
  ]
}

export function layerPartSteps(layer:number,index:number,signing:boolean):CodeStep[]{
  const chain=index<TW_CHAINS
  const slot=(chain?'i = ':'k = ')+(chain?index:index-TW_CHAINS)
  const read=chain?step('twRead','Chain',slot):step('xmssPair','Sibling',slot,1119)
  if(signing)return [
    chain?step('twSign','Chain',slot,[784,786]):step('xmssSign','Sibling','j = '+(index-TW_CHAINS),[1079,1080]),
    step('htSign','Layer','j = '+layer,1158),
  ]
  return [read,step('xmssRead','XMSS',undefined,chain?1112:1113),step('htVerify','Layer','j = '+layer,1196)]
}

export function xmssSteps(key:number,height:number):CodeStep[]{
  const k=height-1
  return [step('xmssPair','Pair',`k = ${k}   ·   keypair_index = ${key}`,(key>>k)&1?1121:1123),
    step('H','H'),step('XmssTree','ADRS')]
}
export function fxSteps(depth:number,index:number,siblingFirst?:boolean):CodeStep[]{
  const call=siblingFirst===undefined
    ?step('fxNode','Parent',`node_height = ${255-depth}   ·   node_index = ${index}`)
    :step('fxPair','Pair',`ancestor_index = ${2*index+Number(siblingFirst)}`,siblingFirst?1366:1364)
  return [call,step('H','H'),step('FxmssTree','ADRS')]
}

export function hashSteps(call:Calculation,at:Location,leaf:number,picked?:Segment):CodeStep[]{
  const label=at.node==='inner'?'Inner SHA-256':at.node==='digest'?'Outer SHA-256':call.name
  const hash=step(call.name,call.name,call.result?label+' → '+call.result.slice(0,12)+'…':undefined)
  if(at.node==='inner'||at.node==='digest')hash.shaCall=at.node
  if(!call.kind)return call.hmac?[hash,step('hmac_sha256','HMAC')]:[hash]
  const address=addressSteps(call.kind,picked)
  const steps=picked?[...address,hash]:[hash,...address]
  if(at.node==='chain')steps.push(chainSteps(at.scene==='wots-tw',at.chain,at.position)[0])
  if(at.node==='parent'){
    const fx=keyPosition(at.shape,at.slot)
    const pair=at.scene==='fors'?forsHashSteps(at.tree,leaf,at.height):
      at.scene==='wots-tw'?xmssSteps(leaf,at.height):
        fxSteps(fx.depth-at.height,fx.index>>at.height,Boolean((fx.index>>(at.height-1))&1))
    steps.push(pair[0])
  }
  if(at.node==='tips')steps.push(tipSteps(at.scene==='wots-tw',true)[0])
  if(at.node==='secret')steps.push(step('fors_sk_gen','Secret'))
  if(at.node==='leaf')steps.push(step('forsLeaf','Leaf'))
  if(at.node==='roots')steps.push(step('forsKey','Roots'))
  if(at.node==='grind')steps.push(step('wots_c_map_digest','Digits'),step('wots_c_grind_to_constant_sum','Counter search',undefined,[875,878]))
  return steps
}

export function counterSteps(n:number|null,balanced=true):CodeStep[]{
  if(n===null)return [step('selectNone','Counter','state_ctr = None')]
  const depth=balanced?HEIGHT:LEAVES-1
  const example='state_ctr = '+n+'   ·   tree_depth = '+depth
  if(n>=LEAVES)return [step('selectExhausted','Spent',example)]
  return [balanced?step('selectBalanced','Balanced',example)
    :step('selectUnbalanced','Unbalanced',example,n===depth?1775:1777)]
}

export function keySteps(row:KeyRow,name:FieldName,checking=false):CodeStep[]{
  const start={sk_seed:0,sk_prf:1,pk_seed:2,sl_root:3,sf_structure:4,sf_root:5}[name]
  if(checking)return [step('readKeys','Public key',undefined,name==='sl_root'?1922:name==='sf_root'?1923:1921)]
  const field=name==='sf_structure'?step('shape','Structure'):name==='sl_root'||name==='sf_root'?
    step('keys','Root',undefined,name==='sl_root'?1724:1725):step('seeds','Seed',undefined,1720+start)
  if(row==='seed')return [field]
  if(row==='public')return [field,step('keys','Join',undefined,1728),step('publicKey','Extract')]
  return [field,step('keys','Join',undefined,1727),step('signKeys','Read',undefined,1835+start)]
}

export function processSteps(sf:boolean,checking:boolean,at:'bound'|'digest'|'R'):CodeStep[]{
  if(at==='bound'){
    if(sf)return [checking?step('verifySf','Bind',undefined,1959):step('sfBind','Bind')]
    return checking?[step('readIndicator','Add root',undefined,1933),step('slVerifyBind','Add context')]
      :[step('slSelect','Add root'),step('slBind','Add context',undefined,1626)]
  }
  if(at==='R'){
    if(checking)return sf?[step('readSf','Read R',undefined,1941)]:
      [step('slRead','Read R','Bytes 1–16 in the full signature · byte 0 was the indicator',1673),step('readIndicator','Indicator',undefined,1933)]
    return [
      step(sf?'PRF_msg_sf':'PRF_msg_sl','Randomizer'),step('hmac_sha256','HMAC'),
      sf?step('sfBind','Inputs',undefined,1864):step('slBind','Inputs',undefined,[1628,1631]),
    ]
  }
  return sf?
    [step('H_msg_sf','Hash'),checking?step('verifySf','Inputs',undefined,[1961,1963]):step('sfDigest','Inputs',undefined,[1867,1869])]:
    [step('H_msg_sl','Hash'),step('forsPrefix','FORS digest'),step('addressBits','Address',undefined,[1586,1587])]
}

export function signatureSteps(sf:boolean,checking:boolean,id:SignatureField['id'],i:number):CodeStep[]{
  if(id==='R')return processSteps(sf,checking,id)
  if(id==='tag')return [checking?step('readIndicator','Indicator'):step('slSelect','Indicator')]
  if(id==='height'||id==='index')return [
    checking?step('readSf','Header',undefined,id==='height'?1942:[1944,1945]):
      step('sfSign','Header',undefined,id==='height'?1880:1878),
    ...(checking?[step('readIndicator','Indicator')]:[]),
  ]
  if(id==='fors'||id==='hypertree'){
    const fors=id==='fors'
    const group=fors?FORS_HEIGHT+1:TW_CHAINS+XMSS_HEIGHT
    const n=Math.floor(i/group),part=i%group
    return [
      checking?step('slRead','Slice',undefined,fors?1674:1675):step('slSign','Sign',undefined,fors?1634:1638),
      ...(fors?forsPartSteps(n,part,checking).filter(s=>s.id!=='slRead'):layerPartSteps(n,part,!checking)),
    ]
  }
  const auth=id==='auth'
  if(checking)return [
    step('fxRead','Slice',undefined,auth?1349:1348),
    auth?step('fxPair','Sibling','level = '+i,1361):i?step('cRead','Chain','i = '+(i-1)):step('cCounter','Counter'),
    step('readProof','Length',undefined,1954),
  ]
  return [
    auth?step('fxSign','Sibling','level = '+i,1309):i?step('cSign','Chain','i = '+(i-1),[956,958]):step('cSearch','Counter'),
    step('fxSign','Join',undefined,1315),step('sfSign','Signature'),
  ]
}

export function checkSteps(sf:boolean,matches:boolean):CodeStep[]{
  const example=(sf?'root == sf_root':'message == sl_root')+'   →   '+(matches?'True':'False')
  return [step(sf?'verifySf':'htCheck','Compare',example),step('readKeys','Expected root',undefined,sf?1923:1922)]
}
