import { siblingCount } from './fxmss.ts'
import { checkSteps, choiceSteps, keySteps, processSteps, signatureSteps, step } from './bipSteps.ts'
import { calculation, type FlowFormula, type FlowTerm, type Part } from './signingTerms.ts'
import { readID, receivedValue, type Inspection, type VerifyFocus, type VerifyState } from './verificationFlow.ts'
import type { PacketId } from './signingFlow.ts'
import { splitDigest } from './digest.ts'
import { decodeHex } from './merkle.ts'
import { hex } from './wots.ts'
import { comparison } from './verification.ts'
import { proofFormula } from './verificationProof.ts'

type Term=FlowTerm<VerifyFocus>
type State=Inspection & Pick<VerifyState,'data'>
const join=(items:Term[],sep=' ∥ ')=>items.flatMap((t,i)=>i?[sep,t]:[t])
const source:Partial<Record<string,VerifyFocus>>={
  message:'message',ctx:'ctx','len(ctx)':'ctx',pk_seed:'pk_seed',sl_root:'sl_root',sf_root:'sf_root',
  message_digest:'digest',digest:'digest',inner:'inner',R:'R',leaf_height:'read-height',leaf_index:'read-index'
}

export function verifyFormula(state:State):FlowFormula<VerifyFocus>{
  const {data,focus,first,second}=state
  const {sf,key,fields,trace,inputs:v}=data
  const {sig,proof,edit}=trace
  const c=calculation(data)
  const convert=(p:Part):Term=>p===c.bind?{...p,name:'M',node:'bound'}:{...p,node:source[p.name]}
  const pub:Term={name:'shrincs_pubkey',label:'Public key',bytes:key.map(k=>k.value).join(''),
    why:'The verifier starts with one public seed and two trusted roots, each 16 bytes long.',node:'key'}
  const depth=255-sig[0]
  const indicator='0x'+sig[0].toString(16)
  const desc=sf?'The first byte '+indicator+' gives height '+sig[0]+'. Byte 17 gives index '+sig[17]+'. The path needs '+siblingCount(depth)+'.':
    'The first byte is 0xff. Read the following 5,776 bytes as a stateless signature. The digest will select the trees.'
  const signature:Term={name:'signature',label:'Received signature',bytes:data.signatureHex,why:desc,node:'signature'}
  const info:Record<PacketId,string>={
    height:indicator+' is '+sig[0]+'. Values below 255 select FXMSS. The depth is 255 − '+sig[0]+' = '+depth+'.',
    tag:'0xff is 255. This selects stateless verification with FORS and the hypertree.',
    R:'Both hashes reuse the 16-byte randomizer supplied by the signer.',
    index:proof.kind==='stateful'?'Leaf '+proof.slot+' in signing order has index '+sig[17]+' at height '+sig[0]+'. The hash address extends this index to eight bytes.':'',
    wots:'Read the two-byte counter first, then one 16-byte value for each of the 32 chains.',
    auth:'Read '+siblingCount(depth)+' from the leaf up, one 16-byte hash per level.',
    fors:'Each of the ten trees contributes a revealed secret followed by thirteen sibling hashes.',
    hypertree:'Read five layers from bottom to top. Each has 35 WOTS-TW values followed by nine siblings.'
  }
  const packet=fields.map(({id,label,value,variable}):Term=>({
    name:variable,label,bytes:value,why:info[id],node:'read-'+id as VerifyFocus
  }))
  const publicParts=key.map(({name,label,value},i):Term=>({
    name,label,bytes:value,node:name,why:'Public key bytes '+(i*16)+'–'+(i*16+15)+'. '+(i===0?
      'The verifier uses the same public seed in both hashes and throughout the proof.':
      name===(sf?'sf_root':'sl_root')?'This is the expected root. It also enters the first message hash.':
        'Bind this root to the message so the signature covers both parts of the public key.')
  }))
  const expected=publicParts[sf?2:1]
  const read=step('readIndicator','Path','indicator = '+sig[0])
  const final=sf?step('verifySf','Result'):step('htCheck','Result')
  if(focus==='inputs')return {
    note:'Can this signature rebuild the '+(sf?'stateful':'stateless')+' root in the public key? Start with the first signature byte, or select any calculation.',
    lhs:'valid',equation:['shrincs_verify(',...join([convert(c.msg),signature,convert(c.ctx),pub],', '),')'],
    values:[c.msg,c.ctx,pub,...packet.slice(0,2)],steps:[read,step('readKeys','Public key'),final]
  }
  if(focus==='message'||focus==='ctx'){
    const message=focus==='message'
    const part=message?c.msg:c.ctx
    return {note:message&&edit==='message'?'One bit changes the amount from 5 sats to 4 sats. The signature and public key stay fixed.':part.why,
      lhs:part.name,equation:[message?'UTF-8(“'+trace.message+'”)  →  '+c.msg.bytes.length/2+' bytes':'empty  →  len(ctx) = 0'],
      steps:processSteps(sf,true,'bound'),values:[part]}
  }
  if(focus==='key')return {
    note:'Read three 16-byte fields in order. Bind one root to the message and check the other against the proof.',
    lhs:'shrincs_pubkey',equation:join(publicParts),values:publicParts,steps:[step('readKeys','Public key')]
  }
  const keyIndex=key.findIndex(k=>k.name===focus)
  if(keyIndex!==-1){
    const part=publicParts[keyIndex]
    return {
      note:part.label+'. '+part.why,lhs:part.name,equation:[pub,'['+keyIndex*16+':'+(keyIndex+1)*16+']'],
      values:[part],steps:keySteps('public',key[keyIndex].name,true)
    }
  }
  if(focus==='signature')return {
    note:desc,lhs:'signature',equation:join(packet),values:packet,
    steps:sf?[read,step('readSf','Header'),step('readProof','Length')]:[read,step('slRead','Fields')]
  }
  const id=readID(focus)
  if(id){
    const f=fields.find(f=>f.id===id)!
    const i=id==='wots'||id==='fors'?first:id==='auth'||id==='hypertree'?second:0
    const cut=receivedValue(f,i)
    return {
      note:info[id],lhs:f.variable,equation:[signature,'['+f.start+':'+f.end+']  →  '+(f.end-f.start)+' B'],
      values:[{name:cut.label,bytes:cut.bytes}],steps:signatureSteps(sf,true,id,i)
    }
  }
  if(focus==='bound')return {
    note:'Bind the '+(sf?'stateless':'stateful')+' root to the received message. The mode byte and the length of the empty context are both zero.',
    lhs:c.bind.name,equation:join([c.pre,c.len,c.ctx,c.other,c.msg].map(convert)),values:[c.bind],steps:processSteps(sf,true,'bound')
  }
  if(focus==='R')return {
    note:'Copy R from bytes 1–16 of the signature. Only the signer needs the secret that generated it.',
    lhs:'R',equation:[signature,'[1:17]  →  16 B'],values:[c.R],steps:processSteps(sf,true,'R')
  }
  if(focus==='inner'||focus==='digest'){
    const inner=focus==='inner'
    const terms=(inner?c.first:c.last).map(convert)
    const steps=processSteps(sf,true,'digest')
    return {
      note:inner?'Hash R, the public seed, the '+(sf?'stateful root, leaf address':'stateless root')+' and the bound message M. Keep all 32 bytes.':
        'Hash again with R, the public seed, the first hash and '+(sf?'the same leaf address. The result determines the WOTS+C positions.':
          'a four-byte zero counter. The result selects the FORS leaves and the hypertree path.'),
      lhs:inner?'inner':c.digest.name,equation:['SHA-256(',...join(terms),')'],family:sf?'H_msg_sf':'H_msg_sl',
      values:[{name:'Hash input',bytes:terms.map(t=>t.bytes).join('')},inner?c.inner:c.digest],
      steps:[{...steps[0],shaCall:focus},...steps.slice(1)]
    }
  }
  if(focus==='positions'&&proof.kind==='stateless'){
    const split=splitDigest(decodeHex(trace.digest))
    return {
      note:'Take ten groups of 13 bits from the first 17 bytes. Two more fields choose the bottom XMSS tree and its leaf.',
      lhs:'digest',equation:join([
        {name:'FORS · 17 B',label:'Ten leaves',bytes:v.digest.slice(0,34),why:'Read the first 130 bits and skip the last six.',node:'first'},
        {name:'tree · 5 B',label:'Bottom tree',bytes:v.digest.slice(34,44),why:'The low 36 bits select tree '+split.tree.value+'.',node:'second'},
        {name:'leaf · 2 B',label:'Bottom leaf',bytes:v.digest.slice(44,48),why:'The low nine bits select leaf '+split.leaf.value+'.',node:'second'},
        {name:'unused · 8 B',label:'Unused',bytes:v.digest.slice(48),why:'The verifier needs only the first 24 bytes of this digest.'}
      ]),values:[c.digest],steps:[step('forsPrefix','FORS'),...choiceSteps(split,{kind:'tree'})]
    }
  }
  if(proof.kind==='stateful'&&(focus==='positions'||proof.root===null)){
    const counter:Term={name:'counter',label:'Received counter '+proof.counter,bytes:hex(sig.slice(18,20)),
      why:'Signature bytes 18–19. The verifier tests this counter once. It does not repeat the search.',node:'read-wots'}
    const failed=proof.root===null
    const check=step('wots_c_map_digest','Sum','sum(indexes) = '+proof.sum,850)
    const mapped={name:'32 digits',bytes:proof.mapped}
    if(focus!=='positions')return {
      note:'The positions add up to '+proof.sum+'. WOTS+C requires 240. Reject the signature here, before hashing a chain or rebuilding a root.',
      lhs:'valid',equation:['sum(',{...mapped,name:'indexes',label:'32 positions',why:'Each digit contributes once to the sum.',node:'positions'},') == 240  →  False'],
      steps:[check,step('cCounter','Reject',undefined,988),step('verifySf','Stop',undefined,[1965,1966])],values:[counter,mapped]
    }
    return {
      note:'Check counter '+proof.counter+' from the signature once. The 32 digits add up to '+proof.sum+
        (failed?' instead of 240. Verification stops here.':', so each digit can serve as a starting position.'),
      lhs:'indexes',equation:['base_2b(H_grind(',convert(c.first[1]),', ',
        {name:'ADRS',label:'Grinding address',bytes:v.address+'16',why:'The height and eight-byte leaf index, followed by type 22.',node:'read-index'},
        ', ',convert(c.digest),', ',counter,'), 4, 32)'],family:'H_grind',
      steps:[step('cCounter','Counter'),step('H_grind','Hash'),check],values:[counter,mapped]
    }
  }
  if(verifyResult(focus)){
    const rebuilt:Term={name:'root',label:'Rebuilt root',bytes:proof.root!,
      why:sf?'The last parent hash on this FXMSS path.':'The root produced by XMSS layer 4.',node:'rebuilt'}
    const summary=trace.valid?'All 16 bytes match. The signature verifies for this message, context and public key.':
      edit==='signature'?'One bit in the last sibling changed. The final parent hash no longer matches the public key.':
        'The edited message changed the digest. The original signature now reconstructs a different root.'
    if(focus==='expected')return {
      note:'The expected root comes directly from the public key. Compare it with the root recovered from the signature.',
      lhs:expected.name,equation:[pub,sf?'[32:48]':'[16:32]'],steps:keySteps('public',sf?'sf_root':'sl_root',true),values:[expected]
    }
    if(focus==='rebuilt')return {
      note:rebuilt.why+' Compare all 16 bytes with '+expected.name+' in the public key.',
      lhs:'root',equation:[{...rebuilt,node:'second',name:sf?'FXMSS parent '+depth:'Layer 4 root'},'  →  16 B'],
      steps:sf?[step('fxPair','Final pair'),final]:[step('htVerify','Top layer'),final],values:[rebuilt]
    }
    const i=state.byte
    const pair=i!==undefined?comparison(trace)[i]:undefined
    return {
      note:pair?'Root byte '+i+' '+(pair.match?'matches':'differs from')+' public key byte '+((sf?32:16)+i!)+'. All 16 pairs must match.':summary,
      lhs:pair?'match['+i+']':'valid',equation:pair?['0x'+pair.rebuilt+' == 0x'+pair.expected+'  →  '+(pair.match?'True':'False')]:
        [rebuilt,' == ',expected,'  →  '+(trace.valid?'True':'False')],
      steps:checkSteps(sf,trace.valid),values:[rebuilt,expected]
    }
  }
  return proofFormula(state)
}

function verifyResult(id:VerifyFocus){return id==='compare'||id==='expected'||id==='rebuilt'}
