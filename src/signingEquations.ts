import { sampleMessage } from './demoSignatures.ts'
import { siblingCount } from './fxmss.ts'
import { calculation, type Part, type FlowFormula, type FlowTerm } from './signingTerms.ts'
import { chainSteps, choiceSteps, counterSteps, keySteps, processSteps, signatureSteps, step } from './bipSteps.ts'
import { splitDigest } from './digest.ts'
import { decodeHex } from './merkle.ts'
import { chainOperation, hex } from './wots.ts'
import { FORS_HEIGHT, forestIndex, forsInputs } from './fors.ts'
import { TW_CHAINS } from './xmss.ts'
import type { KeyLayout } from './generationPlan.ts'
import type { SigningSample, StateCounter, SignatureField } from './signing.ts'
import { packetID, fromField, signingTrial, packetSlice, forsWords, xmssWords, type SignFocus, type SignProbe } from './signingFlow.ts'

type State = {
  sample:SigningSample,secret:KeyLayout['secret'],counter:StateCounter,
  focus:SignFocus,first:number,second:number,probe?:SignProbe
}
export type Term=FlowTerm<SignFocus>
type Expression=(string|Term)[]
export type SignFormula=FlowFormula<SignFocus>
const term=(name:string,label:string,bytes:string,why:string,node?:SignFocus):Term=>({name,label,bytes,why,node})
const join=(items:Term[],sep=' ∥ '):Expression=>items.flatMap((t,i)=>i?[sep,t]:[t])
const num=(v:number,size=1)=>v.toString(16).padStart(2*size,'0')
const src:Partial<Record<string,SignFocus>>={
  message:'message',ctx:'ctx','len(ctx)':'ctx',sk_seed:'sk_seed',pk_seed:'pk_seed',sk_prf:'sk_prf',
  opt_rand:'pk_seed',sl_root:'sl_root',sf_root:'sf_root',R:'R',inner:'inner',leaf_index:'counter',leaf_height:'counter'
}

function fieldInfo({id,start,end}:SignatureField){
  switch(id){
    case 'height':return 'The first byte is the leaf height. A value below 255 tells the verifier to use the stateful path.'
    case 'tag':return 'The first byte is ff. It tells the verifier to read the rest as a stateless signature.'
    case 'R':return 'Copy the 16-byte randomizer into bytes 1–16. The verifier uses it to repeat the two message hashes.'
    case 'index':return 'Height and index identify the leaf. The signature uses one index byte here. The message hashes use eight.'
    case 'wots':return 'The WOTS+C signature starts with the two-byte search counter, followed by one 16-byte value per chain.'
    case 'auth':return 'Append '+siblingCount((end-start)/16)+' from the leaf up. The path adds '+(end-start)+' bytes.'
    case 'fors':return 'Ten FORS proofs occupy bytes '+start+'–'+(end-1)+'. Each has one secret value and thirteen siblings.'
    case 'hypertree':return 'Each of five layers contributes 35 WOTS-TW values and nine siblings. The bottom layer comes first.'
  }
}

export function signFormula({sample,secret,counter,focus,first,second,probe}:State):SignFormula{
  const sf=sample.path==='stateful'
  const v=sample.inputs
  const balanced=v.sf_structure.startsWith('01')
  const depth=sf?sample.proof.siblings.length:0
  const c=calculation(sample)
  const convert=(p:Part):Term=>p===c.bind?{...p,name:'M',node:'bound'}:{...p,node:src[p.name]}
  const key=term('shrincs_seckey','Secret key',secret.hex,'The 82-byte teaching key from Key generation. Only the signer needs these bytes.','secret')
  const state=term('state_ctr','State counter',counter===null?'':num(counter,8),counter===null?'The signer has no record of the next unused key.':'This external count selects the next one-time key. It stays separate from the secret key.','counter')
  const shape=term('sf_structure','FXMSS settings',v.sf_structure,balanced?'01 selects a balanced tree with eight leaves at depth 3.':'00 selects an unbalanced tree. Its eight leaves span depths 1 to 7.','sf_structure')
  const leaf=term('leaf','Leaf address',v.address,'The one-byte height comes first, then the index as eight big-endian bytes.','counter')
  const pk=term('pk_seed','Public seed',v.pk_seed,'Public input to the address-dependent hashes.','pk_seed')
  const sk=term('sk_seed','Secret seed',v.sk_seed,'Derive a separate starting value for each address.','sk_seed')
  const pad=term('zeros(48)','Padding','00'.repeat(48),'Extend the 16-byte public seed to the first 64-byte SHA-256 block.')
  const shortHash=(address:Term,message:Term):Expression=>['SHA-256(',...join([pk,pad,address,message]),')[:16]']
  const field=secret.parts.find(f=>f.name===focus)
  const output=packetID(focus)
  const sign=[step('signKeys','Secret key'),step('slSelect','Select path',undefined,1850)]
  const fieldTerm=(f:SignatureField)=>term(f.variable,f.label,f.value,fieldInfo(f),`send-${f.id}`)
  if(focus==='inputs')return {
    note:sf?'Sign “'+sampleMessage+'” with the teaching key. A fresh leaf lets the signer use the shorter stateful path.':
      'The message and key stay the same. '+(counter===null?'The counter is missing':'Every leaf is spent')+', so the signer uses the stateless path.',
    lhs:'signature',equation:['shrincs_sign(',...join([convert(c.msg),convert(c.ctx),key,state,
      term('opt_rand','Optional randomness','',sf?'Only the stateless path uses this argument.':'With no extra randomness, this example uses pk_seed.')],', '),')'],
    steps:sign,values:[c.msg,c.ctx,key,state]
  }
  if(focus==='message'||focus==='ctx'){
    const part=focus==='message'?c.msg:c.ctx
    return {note:part.why,lhs:part.name,equation:[focus==='message'?'UTF-8(“'+sampleMessage+'”)  →  '+v.message.length/2+' bytes':'empty  →  len(ctx) = 0'],
      steps:processSteps(sf,false,'bound'),values:[part]}
  }
  if(focus==='secret')return {
    note:'The signer reads six fields from the same 82-byte key. The state counter is stored separately.',
    lhs:key.name,equation:join(secret.parts.map(f=>term(f.name,f.label,f.value,f.text,f.name))),
    steps:sign,values:secret.parts.map(f=>({name:f.name,bytes:f.value}))
  }
  if(field)return {
    note:field.label+'. '+field.text,lhs:field.name,equation:[key,'['+field.start+':'+field.end+']'],
    steps:keySteps('secret',field.name).reverse(),values:[{name:field.name,bytes:field.value}]
  }
  if(focus==='counter')return {
    note:sf?'Reserve leaf '+sample.slot+' and save '+(sample.slot+1)+' before signing. '+(balanced?'Its index equals the counter.':sample.chains.keyIndex?'Each right leaf has index 1 at its own height.':'The final leaf is the left child at index 0.')+' Height = 255 − '+depth+' = '+sample.chains.leafHeight+'.':
      (counter===null?'A missing counter makes it impossible to identify a fresh key.':'All eight one-time keys are spent.')+' Use the stateless path with the same secret key.',
    lhs:'leaf_position',equation:['shrincs_sf_leaf_select(',shape,', ',state,')  →  '+(sf?'('+sample.chains.keyIndex+', '+sample.chains.leafHeight+')':'None')],
    steps:[...counterSteps(counter,balanced),step('slSelect','Choose path',undefined,1850)],
    values:[shape,state,...sf?[leaf]:[]]
  }
  if(focus==='bound')return {
    note:'Bind the message to the '+(sf?'stateless':'stateful')+' root. With an empty context, the mode and length contribute one zero byte each.',
    lhs:sf?'bound_message':'contextualized_msg',equation:join([c.pre,c.len,c.ctx,c.other,c.msg].map(convert)),
    steps:processSteps(sf,false,'bound'),values:[c.bind]
  }
  if(focus==='R')return {
    note:'Derive R with the signing secret. Keep the first 16 bytes and include them in the signature so the verifier can recompute the digest.',
    lhs:'R',equation:['HMAC-SHA-256(',...join(c.keys.map(convert)),', ',...join(c.mac.map(convert)),')[:16]'],
    steps:processSteps(sf,false,'R'),family:sf?'PRF_msg_sf':'PRF_msg_sl',
    values:[{name:'HMAC key',bytes:v.key},{name:'HMAC data',bytes:v.macInput},{name:'HMAC',bytes:v.mac},c.R]
  }
  if(focus==='inner'||focus==='digest'){
    const inner=focus==='inner'
    const steps=processSteps(sf,false,'digest')
    const terms=(inner?c.first:c.last).map(convert)
    if(sf)terms.splice(3,2,leaf)
    return {
      note:inner?'The first SHA-256 call mixes R, the public seed, the '+(sf?'stateful root, leaf address':'stateless root')+' and M. All 32 bytes feed the second hash.':
        'Hash again with R, the public seed, the first hash and '+(sf?'the leaf address. WOTS+C uses the result.':'four zero bytes. The digest selects the FORS leaves and hypertree address.'),
      lhs:inner?'inner':c.digest.name,equation:['SHA-256(',...join(terms),')'],
      steps:[{...steps[0],shaCall:focus},...steps.slice(1)],family:sf?'H_msg_sf':'H_msg_sl',
      values:[{name:'Hash input',bytes:inner?v.innerInput:v.outerInput},inner?c.inner:c.digest]
    }
  }
  const details=sample.fields.map(fieldTerm)
  if(output&&sample.fields.some(f=>f.id===output)){
    const f=sample.fields.find(f=>f.id===output)!
    const pos=fromField(f.id)
    const i=pos==='first'?first:pos==='second'?second:0
    const slice=packetSlice(f,i)
    const sizes:Record<SignatureField['id'],string>={
      height:'255 − '+depth+' = '+(255-depth),tag:'255 = 0xff',R:'16 bytes',index:'⌈'+depth+' / 8⌉ = 1 byte',
      wots:'2 + 32 × 16 = 514 B',auth:depth+' × 16 = '+depth*16+' B',fors:'10 × 14 × 16 = 2,240 B',hypertree:'5 × 44 × 16 = 3,520 B'
    }
    return {note:fieldInfo(f),lhs:'signature['+f.start+':'+f.end+']',equation:[fieldTerm(f),'   ·   '+sizes[f.id]],
      steps:signatureSteps(sf,false,f.id,i),values:[{name:slice.target?.label??f.label,bytes:slice.bytes}]}
  }
  if(focus==='signature')return {
    note:'Join the fields in byte order. Send the '+sample.bytes.length.toLocaleString('en-US')+'-byte signature alongside the message. Keep the secret key private.',
    lhs:'signature',equation:join(details),steps:sf?[step('sfSign','Assemble'),step('fxSign','FXMSS')]:
      [step('slSelect','Tag'),step('slSign','Assemble')],values:details
  }
  const fieldAt=(id:SignatureField['id'])=>sample.fields.find(f=>f.id===id)!
  if(sf){
    const {chains,slot,proof}=sample
    const i=Math.max(0,first-1)
    const {start,hashes}=chains.rows[i]
    const attempt=signingTrial(sample,probe)
    const grind=term('counter','Search counter',num(attempt.counter,2),
      'Try 0, 1, 2… for this digest. The successful two-byte counter travels in the WOTS+C signature. The state counter stays with the signer.','positions')
    const digitByte=chains.mapped.slice(i&~1,(i&~1)+2)
    const pos=term('indexes['+i+']','Chain position '+start,num(start),
      'The '+(i%2?'low':'high')+' four bits of byte '+(i>>1)+' (0x'+digitByte+') give position '+start+'.','positions')
    if(focus==='positions')return {
      note:attempt.accepted?'Counter '+chains.counter+' is the first to give 32 digits that add up to 240. Each digit tells one chain where to stop.':
        'Counter '+attempt.counter+' gives a sum of '+attempt.sum+'. Reject it and try '+(attempt.counter+1)+'. Only the first match at '+chains.counter+' enters the signature.',
      lhs:'indexes',equation:['base_2b(H_grind(',pk,', ',term('ADRS','Grinding address',v.address+'16','Height and index, followed by address type 22. Only these first ten bytes enter H_grind.','counter'),
        ', ',{...c.digest,node:'digest'},', ',grind,'), 4, 32)'],
      family:'H_grind',steps:[step('wots_c_grind_to_constant_sum','Search'),step('wots_c_map_digest','Digits'),step('H_grind','Hash')],
      values:[grind,{name:'32 digits',bytes:attempt.mapped}]
    }
    if(focus==='first'&&typeof probe==='number'&&probe>=0&&probe<=start){
      const op=chainOperation(chains,i,probe)
      const address=term('ADRS',op.addressName,hex(op.parts[1]),op.prf?
        'The key location, tree shape and chain number identify this start.':
        'The address includes the source position '+(probe-1)+' in chain '+i+'.')
      const input=op.prf?sk:term('value['+(probe-1)+']','Previous position',hex(op.parts[2]),
        'The first 16 bytes from the preceding hash become the input to this step.')
      const stop=probe===start?' Include this value in the signature.':' Stop at position '+start+'.'
      return {
        note:'Chain '+i+'. '+(op.prf?'PRF derives position 0 from the seed and this chain’s address.':
          'F hashes position '+(probe-1)+' with its address and keeps the first 16 bytes.')+stop,
        lhs:'value['+probe+']',equation:shortHash(address,input),family:op.prf?'PRF':'F',
        steps:chainSteps(false,i,probe,false,true),
        values:[address,input,{name:'SHA-256',bytes:op.digest},{name:'Position '+probe,bytes:op.digest.slice(0,32)}]
      }
    }
    if(focus==='first')return {
      note:'Chain '+i+' starts at a secret derived by PRF. '+(start?'Hash it '+start+(start===1?' time':' times')+' and include the resulting 16 bytes.':'Position 0 sends that starting value directly.')+' Repeat for all 32 chains.',
      lhs:'sig['+i+']',equation:['wots_c_chain_iter(',term('sk','Chain '+i+' start',hashes[0].slice(0,32),'PRF uses the secret seed, public seed and a unique chain address.','sk_seed'),', 0, ',pos,', ',pk,', '+chains.leafHeight+', '+chains.keyIndex+', '+i+')'],
      steps:[step('cSign','Chain','i = '+i+'   ·   indexes[i] = '+start),...chainSteps(false,i,start,false,true).filter(s=>s.id!=='cSign')],
      values:[{name:'Start',bytes:hashes[0].slice(0,32)},{name:'Position '+start,bytes:packetSlice(fieldAt('wots'),i+1).bytes}]
    }
    const sibling=proof.siblings[second]
    return {
      note:'Leaf '+slot+' needs '+siblingCount(depth)+'. At level '+second+', flip the last bit of the current index to find the '+(sibling.index%2?'right':'left')+' sibling at height '+(chains.leafHeight+second)+'.',
      lhs:'sibling_index',equation:['(',term('leaf_index','Leaf index',num(chains.keyIndex),'Leaf '+slot+' has index '+chains.keyIndex+'. Shift right once per level before flipping the last bit.','counter'),' >> '+second+') ⊕ 1 = '+sibling.index],
      steps:[step('fxSign','Sibling','level = '+second+'   ·   sibling_index = '+sibling.index),step(second?'fxNode':'fxLeaf','Node')],
      values:[{name:'auth_path['+second+']',bytes:sibling.digest}]
    }
  }
  const {proof}=sample.data.original
  const data=splitDigest(decodeHex(v.digest))
  const i=Math.floor(first/forsWords), j=first%forsWords
  const range=data.leaves[i]
  const n=Math.floor(second/xmssWords)
  const layer=proof.layers[n]
  if(focus==='positions')return {
    note:'Read ten groups of 13 bits for FORS. Derive the bottom tree and leaf from the next two byte fields. The last eight bytes are unused.',
    lhs:'digest',equation:join([
      term('FORS · 17 B','Leaves',v.digest.slice(0,34),'Take the high 130 bits, then skip six padding bits.','first'),
      term('tree · 5 B','Tree index',v.digest.slice(34,44),'Read the low 36 bits to select tree '+data.tree.value+'.','second'),
      term('leaf · 2 B','Leaf index',v.digest.slice(44,48),'Read the low nine bits to choose leaf '+data.leaf.value+'.','second'),
      term('unused · 8 B','Unused',v.digest.slice(48),'These eight bytes do not participate in leaf or tree selection.','digest')
    ]),
    steps:[step('forsPrefix','FORS'),step('addressBits','Address'),...choiceSteps(data,{kind:'fors',index:i},true).slice(0,2)],
    values:[c.digest]
  }
  if(focus==='first'){
    const node=forestIndex(i,range.value,0)
    const piece=probe==='piece'
    const slice=packetSlice(fieldAt('fors'),piece?first:i*forsWords)
    if(piece&&!j){
      const address=proof.forest.address
      const adrs=term('ADRS','ForsPrf(0, '+address.tree+', '+address.key+', '+node+')',
        hex(forsInputs(address).preimage(node)[1]),'Tree '+i+' and local leaf '+range.value+' give forest index '+node+'.','positions')
      return {
        note:'PRF derives the secret for tree '+i+', leaf '+range.value+'. Its first 16 bytes go into the signature before the 13 siblings.',
        lhs:'preimage',equation:shortHash(adrs,sk),family:'PRF',
        steps:[step('fors_sk_gen','Secret'),step('PRF','PRF'),step('ForsPrf','ADRS'),step('forsPick','Tree')],
        values:[adrs,{name:'Secret',bytes:slice.bytes}]
      }
    }
    if(piece)return {
      note:'At height '+(j-1)+', flip the last bit of the current forest index. The signer includes this neighbor’s hash as sibling '+j+' of 13.',
      lhs:'sibling_index',equation:['('+node+' >> '+(j-1)+') ⊕ 1 = '+((node>>(j-1))^1)],
      steps:[step('forsSign','Sibling','i = '+i+'   ·   j = '+(j-1),[1494,1497]),step('forsNode','Node')],
      values:[{name:slice.target!.label,bytes:slice.bytes},{name:'Tree root',bytes:proof.roots[i]}]
    }
    return {
      note:'Bits '+range.start+'–'+(range.end-1)+' select leaf '+range.value+' in tree '+i+'. Include its secret and '+FORS_HEIGHT+' siblings. The ten roots give the FORS public key.',
      lhs:'tree_index',equation:[i+' × 8192 + ',term('index_set['+i+']','Leaf '+range.value,'',range.bits+' in binary is '+range.value+'.','positions'),' = '+node],
      steps:[step('forsPick','Leaf','i = '+i,1490),step('forsSign','Proof'),step('forsKey','Public key')],
      values:[{name:slice.target!.label,bytes:slice.bytes},{name:'Tree root',bytes:proof.roots[i]},{name:'FORS public key',bytes:proof.leaf}]
    }
  }
  const signed=term(n?'root['+(n-1)+']':'fors_pubkey','Input to layer '+n,layer.signed,n?'This is the XMSS root from the preceding layer.':'Layer 0 signs the public key computed from the ten FORS roots.',n?'second':'first')
  if(probe==='piece'){
    const k=second%xmssWords
    const slice=packetSlice(fieldAt('hypertree'),second)
    const part={name:slice.target!.label,bytes:slice.bytes}
    const leaf=term('keypair_index','Leaf '+layer.key,num(layer.key,4),'The selected WOTS-TW key in XMSS tree '+layer.tree+'.','positions')
    const steps=signatureSteps(false,false,'hypertree',second)
    if(k>=TW_CHAINS){
      const h=k-TW_CHAINS
      return {
        note:'Layer '+n+' uses leaf '+layer.key+'. '+(h?'Move up '+h+(h===1?' level':' levels')+', then flip':'Flip')+' the lowest bit of the index to select sibling '+(h+1)+' of 9.',
        lhs:'sibling_index',equation:['(',leaf,' >> '+h+') ⊕ 1 = '+((layer.key>>h)^1)],
        steps:[steps[1],step('xmssNode','Node'),steps[2]],values:[part,{name:'Layer root',bytes:layer.root}]
      }
    }
    const key=sample.data.keys[n], row=key.rows[k]
    const digit=term('indexes['+k+']','Stop at '+row.start,num(row.start),
      k<32?'Read the '+(k%2?'low':'high')+' four bits of byte '+(k>>1)+' of the signed input.':
      'The checksum is 480 − '+key.sum+' = '+key.checksum+'. Use checksum digit '+(k-32)+'.')
    const start=term('sk','Chain start',row.hashes[0].slice(0,32),'PRF derives a separate secret for every chain in the layer.','sk_seed')
    return {
      note:'Layer '+n+', WOTS-TW chain '+k+'. The '+(k<32?'message':'checksum')+' digit selects position '+row.start+'. Include the 16 bytes at that position.',
      lhs:'sig['+k+']',equation:['wots_tw_chain_iter(',start,', 0, ',digit,', ',pk,', '+n+', '+layer.tree+', ',leaf,', '+k+')'],
      steps:[steps[1],step('wots_tw_message_to_indexes','Digit',undefined,k<32?699:704),step('wots_tw_chain_iter','Chain'),steps[2]],
      values:[signed,start,part]
    }
  }
  return {
    note:'Layer '+n+' signs '+(n?'the root of layer '+(n-1):'the FORS public key')+' with WOTS-TW at leaf '+layer.key+'. Add nine sibling hashes. '+(n===4?'This reaches the stateless root.':'Its root becomes the next message.'),
    lhs:'sig['+n+']',equation:['xmss_sign(',signed,', ',sk,', '+layer.key+', ',pk,', '+n+', '+layer.tree+')'],
    steps:[step('htSign','Layer','j = '+n),step('xmssSign','XMSS'),step(second%xmssWords<TW_CHAINS?'twSign':'xmssNode','Component')],
    values:[signed,{name:'XMSS leaf',bytes:hex(layer.path[0])},{name:'Root '+n,bytes:layer.root}]
  }
}
