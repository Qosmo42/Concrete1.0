import type { FxTree } from '../fxmss.ts'
import { chainOperation, sha256 } from '../wots.ts'
import { amountIndex, sampleMessage } from '../demoSignatures.ts'
import { twPositions } from '../wotsTw.ts'
import { publicKeyFields } from '../generationPlan.ts'
import { decodeHex } from '../merkle.ts'
import { splitDigest } from '../digest.ts'
import type { verificationExamples } from '../verification.ts'

export const lessons=[
  {id:'signatures',name:'Digital signatures',title:'Did Alice sign ',em:'this message?',
    intro:'Alice signs with her secret key. Bob already has her public key, so he can check what she signed.',
    explore:'Verification',href:'#verification'},
  {id:'hashes',name:'Hash functions',title:'What changes when ',em:'one bit flips?',
    intro:'A hash is a fixed-size fingerprint. Here we hash just the text. Each square represents one bit, a 0 or a 1.',
    explore:'Message hashes',href:'#adrs/message/0/digest'},
  {id:'chains',name:'Hash chains',title:'What if we ',em:'hash again?',
    intro:'Start with a secret value. Each hash produces the input for the next step. The last value is called the tip.',
    explore:'WOTS+C',href:'#wots-c/0'},
  {id:'one-time',name:'One-time signatures',title:'How does ',em:'Alice sign?',
    intro:'Alice uses the message hash and a trial number to pick one position on each of her 32 chains.',
    explore:'WOTS+C',href:'#wots-c/0'},
  {id:'trees',name:'Merkle trees',title:'Can eight keys share ',em:'one root?',
    intro:'Alice needs a fresh one-time key for each message. She puts eight public keys at the bottom of a tree as leaves.',
    explore:'FXMSS tree',href:'#fxmss/keygen'},
  {id:'fxmss',name:'Proving a leaf',title:'Does Bob need ',em:'the whole tree?',
    intro:'Bob rebuilds one leaf from the one-time signature. Just one neighboring hash at each level lets him reach the root.',
    explore:'FXMSS',href:'#fxmss/5'},
  {id:'state',name:'Keeping count',title:'Which key can Alice ',em:'use next?',
    intro:'Alice keeps a counter that points to the next unused key. This saved information is called state.',
    explore:'Manage state',href:'#signing/state'},
  {id:'stateless',name:'Stateless signatures',title:'What if Alice ',em:'loses count?',
    intro:'A message hash picks a route through a forest and five linked layers called a hypertree. No saved count needed.',
    explore:'Hypertree',href:'#hypertree'},
  {id:'shrincs',name:'Two signing paths',title:'Why does SHRINCS have ',em:'two paths?',
    intro:'One public key contains both roots. The first signature byte tells Bob which root to check.',
    explore:'Signature decoder',href:'#verification/decode'},
  {id:'complete',name:'Put it together',title:'Can you ',em:'check a signature?',
    intro:'Help Alice sign a message. Then decide whether Bob should accept what he receives.',
    explore:'Verification',href:'#verification'},
] as const

// Keep the supplementary examples available at their published local links.
// Their parent determines where a reader can rejoin the ten lessons.
const supplements=[
  {id:'addresses',parent:'chains',name:'Hash addresses',title:'How can one seed start ',em:'many chains?',
    intro:'Alice will reveal one value from each of 32 chains. She makes all 32 starting values from a single secret called a seed.',
    explore:'ADRS & hashes',href:'#adrs'},
  {id:'fors',parent:'stateless',name:'FORS',title:'What if Alice ',em:'loses count?',
    intro:'The stateless path uses a forest called FORS. The message fingerprint, called a digest, picks one leaf in each of its ten trees.',
    explore:'FORS',href:'#fors/0'},
  {id:'wots-tw',parent:'stateless',name:'WOTS-TW',title:'Why add ',em:'three more chains?',
    intro:'WOTS‑TW uses 32 chains to sign the forest’s key or a tree root. Three extra chains record how many steps are left, called the checksum.',
    explore:'WOTS-TW',href:'#wots-tw'},
  {id:'key-generation',parent:'signatures',name:'Key generation',title:'How does Alice ',em:'make her keys?',
    intro:'Alice starts with a seed and builds both trees. Follow the pieces she keeps and the ones she shares with Bob.',
    explore:'Key generation',href:'#key-generation'},
  {id:'signing',parent:'shrincs',name:'Signing',title:'How does Alice ',em:'sign?',
    intro:'Follow the four steps Alice takes to sign “'+sampleMessage+'” on either path.',
    explore:'Signing',href:'#signing'},
  {id:'verification',parent:'shrincs',name:'Verification',title:'What does Bob ',em:'check?',
    intro:'Bob checks the message and signature against one root in Alice’s public key.',
    explore:'Verification',href:'#verification'},
] as const

export const chapters=[...lessons,...supplements]
export type Chapter=typeof chapters[number]
type LessonId=typeof lessons[number]['id']

export const lessonHref=(index:number)=>index===0?'#learn':'#learn/'+lessons[index].id

// Bookmarks made during the short tour go to the corresponding experiment.
const aliases=new Map<string,LessonId>([
  ['message','signatures'],['fingerprint','hashes'],['one-key','chains'],
  ['counter','state'],['other-path','stateless'],['two-ways','shrincs'],
])

export function learnLocation(hash:string){
  const slug=hash.split('/')[1]
  const id=aliases.get(slug)??slug
  const chapter=chapters.find(item=>item.id===id)??lessons[0]
  const parent='parent' in chapter?chapter.parent:chapter.id
  return {index:lessons.findIndex(item=>item.id===parent),chapter}
}
export type LearnLocation=ReturnType<typeof learnLocation>

export function bits(bytes:Uint8Array){
  return Array.from(bytes,b=>b.toString(2).padStart(8,'0')).join('')
}

export function difference(left:string,right:string) {
  if(left.length!==right.length)throw new RangeError('Different bit lengths')
  return Array.from(left,(bit,i)=>bit!==right[i]).filter(Boolean).length
}

// Stay on the fixed eight-leaf example, independent of any explorer controls.
// Chapter 2 uses plain SHA-256 of text. All signature verdicts use the full
// verification traces, with the very same signature for either message.
export async function lessonExamples(tree:FxTree,check:ReturnType<typeof verificationExamples>){
  const [original,edited]=await Promise.all([check(0,'none'),check(0,'message')])
  if(tree.shape!=='balanced'||original.stateless.proof.kind!=='stateless')throw new Error('Unexpected lesson example')
  const inputs=await Promise.all([original,edited].map(async sample=>{
    const message=sample.stateful.message
    const bytes=new TextEncoder().encode(message)
    return {message,amountBits:bits(bytes.subarray(amountIndex,amountIndex+1)),digest:bits(await sha256(bytes))}
  }))
  const locations=splitDigest(decodeHex(original.stateless.digest))
  return {original,edited,inputs,tree,locations,fields:publicKeyFields(tree),stateless:original.stateless.proof}
}
export type Examples=Awaited<ReturnType<typeof lessonExamples>>
export type ExampleProps={data:Examples}

// Selections shared by a lesson, its neighboring chapters and the full diagram.
export type Walk={path:keyof Examples['original'],changed:boolean,exhausted?:boolean}
export const firstWalk:Walk={path:'stateful',changed:false}
export type FlowStep={stage:number,detail:number}
export type Place={tree:number,layer:number|null}
export type Cell={row:number,position:number}
export const firstCell:Cell={row:0,position:0}
// In the balanced teaching signature, chain 8 stops at 6. Use it in
// both lessons so the nine remaining hashes are visible in the diagram.
export const openingChain=8

export function operationAt(data:Examples,cell:Cell){
  return chainOperation(data.tree.proofs[0].chains,cell.row,cell.position)
}

export type ChecksumMove='original'|'step'|'carry'

// The separate carry example stops each chain at 7. Each has 8 steps
// left, so the checksum is 32 × 8 = 256 regardless of the signed input.
export function checksumView(input:string,selected:number,move:ChecksumMove){
  const sample=decodeHex(input)
  const start=twPositions(sample)
  const step=start.positions[selected]===15?-1:1
  if(move==='step')sample[selected>>1]+=step*(selected%2===0?16:1)
  if(move==='carry')sample.fill(0x77)
  return {start,step,picked:selected,sample,...twPositions(sample)}
}

export type Prediction='sum'|'root'
export type ReviewState={
  stage:'keys'|'sign'|'check'|'predict'|'result'
  missing:boolean
  changed:boolean
  choice?:boolean
  prediction?:Prediction
}
export const firstReview:ReviewState={stage:'keys',missing:true,changed:false}

// The counter determines the signing scenario. The received message is a
// separate choice, so either path can demonstrate either verification result.
export function challenge(data:Examples,review:ReviewState){
  const {missing,changed,stage}=review
  const path=missing?'stateless':'stateful'
  const trace=(changed?data.edited:data.original)[path]
  const address=missing?'/stateless':''
  const href=stage==='keys'?'#key-generation':stage==='sign'?'#signing'+address:
    '#verification'+address+(changed?'/message':'')
  const failure=trace.valid?undefined:trace.proof.root===null?'sum':'root'
  return {trace,path,href,failure,opposite:missing?'stateful':'stateless'} as const
}
