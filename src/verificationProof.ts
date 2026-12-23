import { chainSteps, forsHashSteps, fxSteps, step, tipSteps, xmssSteps, type CodeStep } from './bipSteps.ts'
import { forestIndex, forsInputs, forsPair } from './fors.ts'
import { layerPair } from './hyperPath.ts'
import { pairAt } from './proofSteps.ts'
import { hashInput, hex } from './wots.ts'
import { inspectOperation, tipInputs, type ChainSet } from './wotsTw.ts'
import { TW_CHAINS } from './xmss.ts'
import { forsWords, xmssWords, type PacketId } from './signingFlow.ts'
import type { FlowFormula, FlowTerm } from './signingTerms.ts'
import { receivedValue, type Inspection, type VerifyFocus, type VerifyState } from './verificationFlow.ts'

type Term=FlowTerm<VerifyFocus>
type Formula=FlowFormula<VerifyFocus>
type State=Inspection & Pick<VerifyState,'data'>

// Build every equation from the same ordered public inputs used to
// reconstruct the proof. Even a revealed position zero is a signature read.
export function proofFormula({data,focus,first,second,probe}:State):Formula{
  const {trace,fields,inputs}=data
  const {proof}=trace
  const pk:Term={name:'pk_seed',label:'Public seed',bytes:inputs.pk_seed,
    why:'Use the public seed from bytes 0–15 of the public key.',node:'pk_seed'}
  function received(id:PacketId,i:number,name:string){
    const field=fields.find(f=>f.id===id)!
    const part=receivedValue(field,i)
    const changed=trace.edit==='signature'&&part.end===trace.sig.length
    return {name,label:part.label,bytes:part.bytes,changed,node:'read-'+id as VerifyFocus,
      why:'Read signature bytes '+part.start+'–'+(part.end-1)+'.'+(changed?' The final bit has changed.':'')}
  }
  function hash(family:'F'|'H'|'T_sf'|'T_sl'|'T_k',note:string,lhs:string,parts:Uint8Array[],
    why:string,terms:Term[],bytes:string,steps:CodeStep[]):Formula{
    const adrs:Term={name:'ADRS',label:family+' address',bytes:hex(parts[1]),why}
    const zeros:Term={name:'zeros(48)',label:'Padding',bytes:hex(parts[0].slice(16)),
      why:'These zero bytes extend the public seed to a full SHA-256 block.'}
    const args=[pk,zeros,adrs,...terms]
    return {note,lhs,family,steps,equation:['SHA-256(',...args.flatMap((p,i)=>i?[' ∥ ',p]:[p]),')[:16]'],
      values:[adrs,...terms,{name:lhs,bytes}]}
  }
  function combine(chains:ChainSet){
    const tw=chains.scheme==='WOTS-TW'
    const parts=tipInputs(chains), size=chains.rows.length
    const tips:Term={name:'tips',label:size+' tips',bytes:parts.slice(2).map(hex).join(''),
      why:'Join '+size+' values of 16 bytes each in chain order.',node:tw?'second':'first'}
    return hash(tw?'T_sl':'T_sf','Hash all '+size+' tips together. The one-time public key becomes '+(tw?'XMSS':'FXMSS')+' leaf '+chains.leaf+'.',
      'leaf['+chains.leaf+']',parts,tw?'Layer '+chains.layer+', tree '+chains.tree+', leaf '+chains.leaf+'.':
        'WotsCPk at height '+chains.leafHeight+', index '+chains.keyIndex+'.',[tips],chains.publicKey,tipSteps(tw,false))
  }
  function chain(chains:ChainSet,i:number):Formula{
    const tw=chains.scheme==='WOTS-TW'
    const row=chains.rows[i], start=row.start
    const given=received(tw?'hypertree':'wots',tw?second:i+1,'sig['+i+']')
    const title=(tw?'Layer '+chains.layer+', chain ':'Chain ')+i
    const pos=typeof probe==='number'&&probe>=start&&probe<=15?probe:undefined
    if(pos===start)return {
      note:title+' starts at the supplied value. '+(start===15?'This value is already the tip.':'The verifier only needs positions '+start+' through 15.'),
      lhs:'value['+start+']',equation:[given,'  →  16 B'],values:[given],steps:chainSteps(tw,i,start,true)
    }
    if(pos!==undefined){
      const op=inspectOperation(chains,i,pos)
      const input=pos-1===start?given:{name:'value['+(pos-1)+']',label:'Previous position',bytes:hex(op.parts[2]),
        why:'The previous hash contributed its first 16 bytes.'}
      return hash('F',title+'. F advances from position '+(pos-1)+' to '+pos+'. '+(pos===15?'This is the chain tip.':'Keep the first 16 bytes for the next step.'),
        'value['+pos+']',op.parts,op.addressName+' identifies the source position.',[input],op.digest.slice(0,32),chainSteps(tw,i,pos))
    }
    const count=15-start
    const digit:Term={name:'indexes['+i+']',bytes:start.toString(16).padStart(2,'0'),label:'Start at '+start,
      why:tw?i>=32?'Checksum digit '+(i-32)+'. The checksum is 480 − '+chains.sum+' = '+chains.checksum+'.':
        'Digit '+i+' of the input to layer '+chains.layer+'.':'Digit '+i+' of the hash checked against the constant sum.',
      node:tw?chains.layer?'second':'combine':'positions'}
    const coords=tw?[chains.layer,chains.tree,chains.leaf,i]:[chains.leafHeight,chains.keyIndex,i]
    return {
      note:title+' starts at position '+start+'. '+(count?'Apply F '+count+(count===1?' time':' times')+' to reach the tip.':'The signature already contains its tip.')+
        ' Select a position to inspect it.',
      lhs:'tip['+i+']',equation:[tw?'wots_tw_chain_iter(':'wots_c_chain_iter(',given,', ',digit,', 15, ',pk,', '+coords.join(', ')+')'],
      values:[given,{name:'Tip '+i,bytes:hex(row.tip)}],
      steps:[...chainSteps(tw,i,start,true),step(tw?'wots_tw_chain_iter':'wots_c_chain_iter','Chain'),step('F','F')]
    }
  }
  function parent(pair:{parts:Uint8Array[],siblingFirst:boolean},id:'auth'|'fors'|'hypertree',i:number,
    h:number,index:number,bytes:string,title:string,steps:CodeStep[]):Formula{
    const sibling=received(id,i,'sibling')
    const left=pair.siblingFirst
    const node:Term={name:h===1?'leaf':'node',label:h===1?'Rebuilt leaf':'Previous parent',
      bytes:hex(pair.parts[left?3:2]),why:h===1?'Start at the recovered leaf.':'Use the parent from level '+(h-1)+'.',
      node:id==='auth'&&h===1?'combine':undefined}
    const label=title+'. '+(index%2?'Odd':'Even')+' index '+index+' puts sibling '+h+' on the '+(left?'left':'right')+'.'
    const changed=sibling.changed
    return hash('H',label+(changed?' Its last bit changed, so this root differs.':' Hash the left child first.'),
      'parent['+h+']',pair.parts,'H addresses the parent at height '+(id==='auth'?trace.sig[0]+h:h)+', index '+(index>>1)+'.',
      left?[sibling,node]:[node,sibling],bytes,steps)
  }
  if(proof.kind==='stateful'){
    if(!proof.chains)throw new Error('No chain can be reconstructed after a failed sum check')
    if(focus==='first')return chain(proof.chains,Math.max(0,first-1))
    if(focus==='combine')return combine(proof.chains)
    const pair=pairAt(proof.chains,proof.hashes,proof.siblings,second+1)
    const parts=hashInput.parent(pair.left,pair.right,pair.depth,pair.parentIndex)
    return parent({...pair,parts},'auth',second,second+1,pair.index,pair.result,second===proof.siblings.length-1?'FXMSS root':'FXMSS level '+(second+1),
      fxSteps(pair.depth,pair.parentIndex,pair.siblingFirst))
  }
  const {forest}=proof
  if(focus==='first'){
    const i=Math.floor(first/forsWords),h=first%forsWords
    const branch=forest.trees[i]
    const steps=forsHashSteps(i,branch.position,h)
    if(h)return parent(forsPair(branch,h,forest.address),'fors',first,h,forestIndex(i,branch.position,h-1),
      hex(branch.path[h]),'FORS tree '+i,steps)
    const index=forestIndex(i,branch.position,0)
    const parts=forsInputs(forest.address).leaf(index,branch.preimage)
    return hash('F','Tree '+i+'. Digest bits '+(13*i)+'–'+(13*i+12)+' select leaf '+branch.position+'. Hash the revealed secret, then follow thirteen siblings.',
      'leaf['+branch.position+']',parts,'Tree '+i+' and leaf '+branch.position+' give forest index '+index+'.',
      [received('fors',first,'preimage')],hex(branch.path[0]),steps)
  }
  if(focus==='combine'){
    const roots:Term={name:'roots',label:'Ten FORS roots',bytes:proof.roots.join(''),node:'first',
      why:'Join the 16-byte roots from tree 0 through tree 9 in order.'}
    return hash('T_k','Hash all ten roots together. The resulting FORS public key is the input to hypertree layer 0.',
      'fors_pubkey',forest.parts,'ForsRoots uses tree '+forest.address.tree+' and leaf '+forest.address.key+'.',
      [roots],proof.leaf,[step('forsKey','Roots'),step('T_k','Hash'),step('ForsRoots','ADRS')])
  }
  const layer=Math.floor(second/xmssWords),k=second%xmssWords
  const current=proof.layers[layer]
  if(probe==='tips')return combine(current.chains)
  if(probe!==undefined){
    if(k<TW_CHAINS)return chain(current.chains,k)
    const height=k-TW_CHAINS+1
    const pair=layerPair(current,layer,height)
    return parent(pair,'hypertree',second,height,current.key>>(height-1),pair.result,'Layer '+layer,xmssSteps(current.key,height))
  }
  const input:Term={name:layer?'root['+(layer-1)+']':'fors_pubkey',label:'Layer '+layer+' input',bytes:current.signed,
    why:layer?'Layer '+(layer-1)+' supplied its root.':'The ten FORS roots produced this public key.',node:layer?'second':'combine'}
  const start=fields.find(f=>f.id==='hypertree')!.start+16*xmssWords*layer
  const block:Term={name:'layer_sig',label:'Layer '+layer+' signature',bytes:hex(trace.sig.slice(start,start+16*xmssWords)),node:'read-hypertree',
    why:'Bytes '+start+'–'+(start+16*xmssWords-1)+' contain 35 WOTS-TW values and nine siblings.'}
  return {
    note:'Layer '+layer+'. Recover WOTS-TW leaf '+current.key+' from '+(layer?'the previous root':'the FORS key')+'. Nine siblings lead to '+(layer===4?'the stateless root.':'the input for layer '+(layer+1)+'.'),
    lhs:'root['+layer+']',equation:['xmss_pubkey_from_sig('+current.key+', ',block,', ',input,', ',pk,', '+layer+', '+current.tree+')'],
    steps:[step('htVerify','Layer','j = '+layer),step('xmssRead','Leaf'),step('xmssPair','Siblings')],
    values:[input,{name:'XMSS leaf',bytes:hex(current.path[0])},{name:'Layer root',bytes:current.root}]
  }
}
