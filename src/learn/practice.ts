import {
  challenge, operationAt, type Cell, type Chapter, type Examples, type FlowStep, type Place, type ReviewState, type Walk
} from './course.ts'
import { sampleMessage, editedMessage } from '../demoSignatures.ts'
import { decodeHex, LEAVES } from '../merkle.ts'
import { readFields } from '../signatureFormat.ts'
import { signingHref, signingPath, type SignatureField, type StateCounter } from '../signing.ts'
import { stateHref, stateLocation } from '../signingState.ts'
import { hex } from '../wots.ts'
import type { KeyFocus } from '../generationPlan.ts'

type Field=Omit<SignatureField,'value'>
// Only an explicit trip from Learn carries a visit. A copied URL still opens the ordinary explorer.
export type Visit={chapter:Chapter['id'],target:string,keyFocus?:KeyFocus,where?:FlowStep,field?:Field}
export type StartPractice=(url:string,visit:Visit)=>void

type Choices={
  review:ReviewState,walk:Walk,cell:Cell,at:Place,which:number,slot:number,
  changed:boolean,oneTimeChanged?:boolean,counter:StateCounter,next:StateCounter
}

export function practiceHref(chapter:Chapter,data:Examples,choices:Choices){
  const {review,walk,cell,at,which,slot,changed,counter,next}=choices
  switch(chapter.id){
    case 'signatures': return changed?'#verification/message':chapter.href
    case 'addresses': return '#adrs/'+hex(operationAt(data,cell).parts[1])
    case 'one-time': return choices.oneTimeChanged?'#verification/message':'#verification/wots-c/value/'+(which+1)
    case 'fxmss': return '#fxmss/'+slot
    case 'state': return stateHref(next)
    case 'fors': return '#fors/'+at.tree
    case 'stateless': return at.layer===null?'#hypertree':'#hypertree/'+at.layer
    case 'shrincs': return signingPath(counter)==='stateless'?'#verification/stateless/decode':chapter.href
    case 'signing': return signingHref(walk.path==='stateful'?0:walk.exhausted?LEAVES:null)
    case 'verification': return '#verification'+(walk.path==='stateless'?'/stateless':'')+(walk.changed?'/message':'')
    case 'complete': return challenge(data,review).href
    default: return chapter.href
  }
}

// Use the parsed signature to keep the byte ranges in Learn and Explore identical.
// Keep only its location and labels in the browser's navigation state.
export function signingField(data:Examples,walk:Walk,where:FlowStep):Field|undefined{
  if(where.stage!==3||where.detail===0)return
  const {fields}=readFields(data.original[walk.path].sig)
  const {id,label,variable,start,end}=fields[Math.min(where.detail,fields.length)-1]
  return {id,label,variable,start,end}
}

function exercise(selector:string,action:string,goal:string,observation:string,stage?:number,shortAction?:string){
  return {selector,action,goal,observation,stage,shortAction}
}

function keyTask(focus:KeyFocus='seed',bip=true){
  switch(focus){
    case 'sk_seed': return exercise('button[data-port="seed_sk_seed"]',bip?'sk_seed':'Secret seed','Which trees need these bytes?',
      'Both trees use the secret seed. Follow it to Alice’s secret key. Bob never receives this seed.')
    case 'pk_seed': return exercise('button[data-port="seed_pk_seed"]',bip?'pk_seed':'Public seed','Where else do these 16 bytes appear?',
      'The public seed goes into both trees and both keys. Bob uses it to repeat Alice’s hashes.')
    case 'sf_structure': return exercise('button[aria-label^="FXMSS settings"]','FXMSS settings','Which tree does the shape affect?',
      'Try Unbalanced. The stateful root changes while the stateless root stays the same.')
    case 'sf_root': return exercise('button[aria-label^="Inspect the stateful root"]',bip?'sf_root':'Stateful root','Trace the FXMSS root into both keys.',
      'This root comes from eight WOTS+C leaves. It occupies the last 16 bytes of Alice’s public key.')
    case 'sl_root': return exercise('button[aria-label^="Inspect the stateless root"]',bip?'sl_root':'Stateless root','Trace the top XMSS root into both keys.',
      'This root comes from the 512 leaves of the top tree. It follows the public seed in Alice’s public key.')
    case 'secret': return exercise('button[aria-label^="Inspect secret key"]','Secret key','Which parts does Alice keep to herself?',
      'Alice keeps both secrets and the tree settings. The other three fields also appear in the public key.')
    case 'public': return exercise('button[aria-label^="Inspect public key"]','Public key','Find the three pieces Bob needs.',
      'Alice gives Bob the public seed and both roots. The same key checks either path.')
    case 'seed':
    case 'sk_prf': return exercise('button[data-port="seed_sk_prf"]',bip?'sk_prf':'Signing secret','Find the seed piece Alice saves for signing.',
      'The signing secret appears in Alice’s secret key. Neither tree uses it to build its root.')
  }
}

// Stay on the step a reader picked, including a failed sum which has no root.
function flowTask({target,chapter,where,field}:Visit,bip:boolean){
  const verify=chapter==='verification'
  const sf=!target.includes('/stateless')
  const edited=target.endsWith('/message')
  const stopped=sf&&edited
  const {stage,detail}=where??{stage:0,detail:0}
  if(stage===0&&detail===0)return verify?
    exercise('button[data-sign-port="signature"]','Signature','Find the byte that tells Bob which path to follow.',
      sf?'The first byte is fc. Bob expects a stateful proof for a leaf three levels below the root.':
        'The first byte is ff. Bob expects a stateless proof with a forest and five tree layers.',1):
    exercise('[data-sign-port="counter"] > button.sn-label',bip?'state_ctr':'State counter','Why did Alice take this path?',
      sf?'With leaf 0 available, Alice can use a short stateful proof. The saved count stays with her.':
        'Alice has no usable stateful leaf. She can sign statelessly with the same secret key.',1)
  if(stage===0&&detail===1)return verify?
    exercise('button[data-sign-port="key"]','Public key','Find the root used for comparison.',
      'Bob compares the '+(sf?'stateful':'stateless')+' root. The other root goes into the bound message.',1):
    exercise('button[data-sign-port="secret"]','Secret key','Find the two secrets Alice needs.',
      'The first makes chain starts. The second makes the randomizer R.',1)
  if(stage===1){
    if(detail===0)return exercise('button[data-sign-port="bound"]','Bind message','Which root sits beside the message?',
      'The '+(sf?'stateless':'stateful')+' root is included here. The other root enters the first hash.',2)
    if(detail===2)return exercise('button[data-sign-port="inner"]','First hash','Where does this 32-byte result go?',
      'Look for inner in the Digest calculation. It carries the message into the second SHA-256 hash.',2)
    if(detail===3)return exercise('button[data-sign-port="digest"]','Digest','What does the second hash choose?',
      sf?'The digest and a trial number determine 32 chain positions.':'The digest selects ten FORS leaves and a location in the hypertree.',2)
  }
  if(stage===2){
    if(detail===0||stopped)return exercise('button[data-sign-port="positions"]',sf?verify?'Check sum':'Grinding':'Split digest',
      sf?'Where do the 32 chain positions come from?':'Which bits choose the ten leaves?',
      stopped?'The positions add up to 253. Bob stops here because WOTS+C requires 240.':
      sf?'The trial number and digest give positions that sum to 240. Bob checks the number Alice sent.':
        'The first 130 bits give ten 13-bit leaf numbers. Other bits choose the hypertree location.',3)
    if(detail===1)return exercise('[data-sign-port="first"] > button.sn-label',sf?'WOTS+C':'FORS',
      sf?'Find the value for one chain.':'Find the proof for one tree.',
      sf?'Every chain contributes one value. Bob can finish the chains and reconstruct a leaf from the tips.':
        'A proof has one secret and 13 neighboring hashes. The ten roots together produce the FORS key.',3)
    return exercise('[data-sign-port="second"] > button.sn-label',sf?'FXMSS':'Hypertree',
      'What connects the proof to the root?',
      sf?'The three siblings let Bob reach the stateful root in three hashes.':
        'Each layer signs the root of the tree below it, starting with the FORS key at layer 0.',3)
  }
  if(stage===3&&!verify&&field){
    const {id,label,variable,start,end}=field
    const range=end===start+1?'byte '+start:'bytes '+start+'–'+(end-1)
    return exercise('button[data-sign-port="send-'+id+'"]',bip?variable:id==='R'?'R':label,
      'Where in the signature does this field go?',
      label+' occupies '+range+' of the signature. Choose Decode to inspect these bytes in order.',4)
  }
  if(stage===3)return verify?
    exercise('button.vr-verdict',edited?'Invalid signature':'Valid signature','What determined the result?',
      stopped?'The sum failed before a root could be built. Restore the message to see the comparison.':
      edited?'The rebuilt root differs from the stateless root in Alice’s public key. Restore the message to see the roots match.':
        'All 16 bytes match. Change the message and see whether Bob reaches this same root.',4):
    exercise('button[data-sign-port="signature"]','Signature','Find the first byte, then R.',
      'Byte 0 selects the path. The next 16 bytes carry R. Pick a field to locate it in the signature.',4)
  return verify?exercise('button[data-sign-port="R"]','Read R','Where does Bob get the randomizer?',
    'Bob reads R from the signature. He can repeat the message hashes using only public inputs.',2):
    exercise('button[data-sign-port="R"]','Randomizer','Find the value Alice creates and sends to Bob.',
      'Alice uses her signing secret to make R. Look for the same 16 bytes in Assemble.',2)
}

export function assignment(visit:Visit,bip=true){
  const {chapter,target,keyFocus}=visit
  switch(chapter){
    case 'signatures': return target.endsWith('/message')?
      exercise('button[aria-label="Restore original message"]','Restore','Does Bob accept the original amount?',
        'The same signature passes for “'+sampleMessage+'” and fails for “'+editedMessage+'”.',4):
      exercise('button[aria-label="Flip one message bit"]','Message','Watch the verdict when the amount changes.',
        'The same signature passes for “'+sampleMessage+'” and fails for “'+editedMessage+'”.',4)
    case 'hashes': return exercise('.mf-input-label button','Flip one bit',
      'Watch the digest after editing just the amount.',
      'SHRINCS also mixes in the key and a randomizer. This digest differs from the text-only hash in Learn.')
    case 'chains': return exercise('button.key-generation','Key generation',
      'Find the source of position 0 in each row.',
      'The lines come from the PRF. Pick a start in column 0 to see its inputs.')
    case 'addresses': {
      // The lesson offers positions 0–4 on the first two chains.
      const address=decodeHex(target.slice('#adrs/'.length))
      const next=address[17]===1?0:1
      const step=address[9]===21?0:address[21]+1
      return exercise('[aria-label^="Chain '+next+', position '+step+' ·"]','Chain '+next+', position '+step,
        'Try the same position on the other chain.',
        'Look at the Chain field in ADRS. The chain number changed while the operation stayed the same.')
    }
    case 'one-time': return target==='#verification/message'?
      exercise('button[data-sign-port="positions"]','Check sum','Why can’t Bob finish the chains?',
        'With the changed amount, the same trial number gives a sum of 253. Bob stops before rebuilding a leaf.',3):
      exercise('button.hash-tips','Finish chains',
      'Follow the 32 striped values to their tips.',
      'Each row ends at position 15. The final hash combines all 32 tips into one public key.')
    case 'trees': return exercise('button.proof-progress','48 B public key',
      'Which part contains the root you just built?',
      'The FXMSS root occupies the last 16 bytes. Its BIP name is sf_root.')
    case 'fxmss': return exercise('.trace-experiment button.lesson-link','Check root',
      'Check the leaf you picked in Learn.',
      'Bob used one sibling per level. Try Flip bit to see how changing the proof affects the root.')
    case 'state': {
      const next=stateLocation(target)??null
      if(next===null||next===LEAVES)return exercise('button.sm-primary','Sign statelessly',
        next===null?'What can Alice do with a missing count?':'What can Alice do after spending every leaf?',
        'Alice kept her secret key, so she can still sign. Bob checks the stateless root in the same public key.')
      return exercise('button.sm-primary','Save '+(next+1)+' first',
        'Advance the counter before releasing a signature.',
        'Key '+next+' is reserved. Even if you simulate a crash now, Alice will skip that key.')
    }
    case 'fors': return exercise('button.fs-ruler-title','13 bits',
      'Find the digest bits that selected this leaf.',
      'Those 13 bits are one leaf number. The other nine trees each take a different group.')
    case 'wots-tw': return exercise('button.lab-trigger','Try the checksum',
      'Find the three extra positions in the tree root example.',
      'Change a message digit. Compare its row with the checksum rows at the end.')
    case 'stateless': return target==='#hypertree'?
      exercise('button.hp-fors-toggle','Show FORS','Find the start of layer 0.',
        'The ten roots form the FORS public key. The first WOTS-TW signature signs that key.'):
      exercise('button.hp-address','How leaves are chosen','Find the digest bits for this layer’s leaf.',
        'Nine bits select each leaf. Layer 0 uses the leaf index. Layers 1 to 4 take their bits from the tree index.',undefined,'Leaf index')
    case 'shrincs': return exercise('button[aria-label^="Randomizer, bytes"]','Randomizer',
      'Find R in the signature bytes.',
      'R follows the first byte. It always occupies bytes 1 through 16, on either path.')
    case 'key-generation': return keyTask(keyFocus,bip)
    case 'signing':
    case 'verification': return flowTask(visit,bip)
    case 'complete': return target==='#key-generation'?keyTask('public'):
      target.startsWith('#signing')?exercise('button[data-sign-port="digest"]','Digest','Find what Alice signs.',
        'Follow the digest to see which one-time values go into the signature.',2):
      exercise('button.vr-verdict',target.endsWith('/message')?'Invalid signature':'Valid signature',
        'Compare the verdict with your prediction.',
        'Bob checks the message he received. Try changing just the message and compare the results.',4)
  }
}
