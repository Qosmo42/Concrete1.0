import assert from 'node:assert/strict'
import { createHash, createHmac } from 'node:crypto'
import test from 'node:test'
import { bindingTerm, detailExample, detailScene, detailStep, diagramAction, messageLabHref, messageLabTarget } from '../src/flowDetail.ts'
import { demoSignature } from '../src/demoSignatures.ts'
import { createFxmssExamples } from '../src/fxmss.ts'
import { keyLayout } from '../src/generationPlan.ts'
import { signFormula } from '../src/signingEquations.ts'
import { columnFor, packetSlice, signSteps, signingTrace, stepFor, type SignFocus } from '../src/signingFlow.ts'
import { loadHypertree } from '../src/hyperPath.ts'
import { frameCenter, proofPhases, seekFrame } from '../src/proofPhases.ts'
import { progressAt, signingTimeline } from '../src/proofSteps.ts'
import { signingHref, signingLocation, signingPath, signingSamples, signingTarget, statefulSample } from '../src/signing.ts'
import { traceExample } from '../src/walkthrough.ts'
import { createStatefulExample, hex } from '../src/wots.ts'

const {example,chains} = await createStatefulExample()
const {balanced,unbalanced} = await createFxmssExamples(example,chains)
const {stateful,stateless} = await signingSamples(balanced,loadHypertree(balanced))

test('only message and proof stages offer zoom, preserving a selection in the active stage',()=>{
  for(const verify of [false,true]){
    for(const active of [false,true]){
      assert.equal(diagramAction(0,active,verify),undefined)
      assert.equal(diagramAction(3,active,verify),undefined)
      assert.deepEqual(diagramAction(1,active,verify),{
        label:'Open message diagram',start:active?undefined:'bound',
      })
      assert.deepEqual(diagramAction(2,active,verify),{
        label:verify?'Open root reconstruction diagram':'Open signing diagram',start:active?undefined:'positions',
      })
    }
  }
})

test('message links preserve the exact step for every leaf and both paths',()=>{
  for(const sample of [...stateful,stateless]){
    const sf=sample.path==='stateful'
    for(const [step,node] of [['bound','context'],['R','randomizer'],['inner','inner'],['digest','digest']] as const){
      const url=messageLabHref(sample,step)
      assert.deepEqual(messageLabTarget(url),{
        node,slot:sf?sample.slot:undefined,path:sf?'message-sf':'message-sl',
      })
      assert.equal(detailScene(detailStep(step)),'message')
    }
  }
  assert.equal(bindingTerm('sl_root'),bindingTerm('sf_root'))
  assert.equal(bindingTerm('message'),'message')
  assert.equal(messageLabTarget('#adrs/message/8/inner'),undefined)
  assert.equal(messageLabTarget('#adrs/message/stateless/unknown'),undefined)
  assert.equal(messageLabTarget('#adrs/message')?.node,'context')
  assert.equal(detailScene(detailStep('positions')),'proof')
  assert.equal(detailScene(detailStep('signature')),undefined)
  assert.equal(detailScene(detailStep('send-R')),undefined)
})

test('the focused signing view uses the chosen digest and counter trial',()=>{
  for(const sample of stateful){
    const accepted=detailExample(sample)
    assert.equal(accepted.slot,sample.slot)
    assert.equal(accepted.mapping?.counter,sample.chains.counter)
    assert.deepEqual(accepted.mapping?.positions,sample.chains.rows.map(row=>row.start))
    assert.equal(accepted.mapping?.sum,240)
    const first=detailExample(sample,0)
    assert.equal(first.inputs.digest,sample.inputs.digest)
    assert.equal(first.mapping?.counter,0)
    assert.equal(first.mapping?.sum,sample.trials[0].sum)
  }
  assert.equal(detailExample(stateless).mapping,undefined)
})

test('the inline signing formulas use the exact message, HMAC and SHA-256 inputs on both paths',()=>{
  const secret=keyLayout(balanced).secret
  for(const sample of [...stateful,stateless]){
    const counter=sample.path==='stateful'?sample.slot:null
    const terms=(focus:SignFocus)=>signFormula({sample,secret,counter,focus,first:1,second:0}).equation
      .map(piece=>typeof piece==='string'?'':piece.bytes).join('')
    const {bound,key,macInput,innerInput,outerInput}=sample.inputs
    assert.equal(terms('secret'),secret.hex)
    assert.equal(terms('bound'),bound)
    assert.equal(terms('R'),key+macInput)
    assert.equal(terms('inner'),innerInput)
    assert.equal(terms('digest'),outerInput)
    assert.equal(terms('signature'),hex(sample.bytes))
  }
})

test('every selectable WOTS+C position hashes the displayed operands to the displayed result',()=>{
  const secret=keyLayout(balanced).secret
  for(const sample of stateful){
    for(const row of sample.chains.rows){
      for(let probe=0;probe<=row.start;probe++){
        const result=signFormula({sample,secret,counter:sample.slot,focus:'first',first:row.index+1,second:0,probe})
        const input=result.equation.map(p=>typeof p==='string'?'':p.bytes).join('')
        const digest=createHash('sha256').update(input,'hex').digest('hex')
        assert.equal(result.family,probe?'F':'PRF')
        assert.equal(digest,row.hashes[probe])
        assert.equal(result.values.at(-1)?.bytes,digest.slice(0,32))
      }
    }
  }
})

test('each stateless drill-down follows its selected FORS or XMSS value back to the signature',()=>{
  const secret=keyLayout(balanced).secret
  for(const field of stateless.fields.slice(2)){
    const fors=field.id==='fors'
    const count=packetSlice(field,0).count
    for(let i=0;i<count;i++){
      const segment=packetSlice(field,i)
      const formula=signFormula({sample:stateless,secret,counter:null,focus:fors?'first':'second',
        first:fors?i:0,second:fors?0:i,probe:'piece'})
      assert.equal(formula.values.some(v=>v.bytes===segment.bytes),true,segment.target?.label)
      if(fors&&i%14===0){
        const input=formula.equation.map(p=>typeof p==='string'?'':p.bytes).join('')
        assert.equal(createHash('sha256').update(input,'hex').digest('hex').slice(0,32),segment.bytes)
      }
      assert.equal(formula.lhs==='sibling_index',fors?i%14!==0:i%44>=35)
    }
  }
})

test('each displayed signature value maps back to the matching proof and covers its own bytes exactly once',()=>{
  for (const sample of [...stateful,stateless]) {
    let offset=0
    for(const field of sample.fields){
      const {count}=packetSlice(field,0)
      for(let i=0;i<count;i++){
        const piece=packetSlice(field,i)
        assert.equal(piece.start,offset)
        assert.equal(piece.bytes,hex(sample.bytes.slice(piece.start,piece.end)))
        assert.equal(piece.end-piece.start,field.id==='wots'&&i===0?2:Math.min(16,field.end-field.start))
        if(piece.target)assert.deepEqual(piece.target,signingTarget(piece.target.view,i))
        offset=piece.end
      }
      assert.equal(offset,field.end)
      assert.throws(()=>packetSlice(field,count),RangeError)
    }
    assert.equal(offset,sample.bytes.length)
  }
})

test('signing keeps the stage while highlighting only the inputs for that path',()=>{
  assert.deepEqual(signSteps.map(columnFor),[0,0,1,1,1,1,2,2,2,3])
  assert.equal(stepFor('sk_prf'),'inputs')
  assert.equal(stepFor('send-fors'),'signature')
  for(const sample of [stateful[5],stateless]){
    const sf=sample.path==='stateful'
    const trace=(focus:SignFocus)=>signingTrace(sample,focus)
    assert.equal(trace('bound')('sl_root'),sf)
    assert.equal(trace('bound')('sf_root'),!sf)
    assert.equal(trace('inner')('sf_root'),sf)
    assert.equal(trace('inner')('sl_root'),!sf)
    assert.equal(trace('R')('sk_prf'),true)
    assert.equal(trace('R')('sk_seed'),false)
    assert.equal(trace('R')('counter'),sf)
    assert.equal(trace('send-R')('R'),true)
    assert.equal(trace('second')('first'),!sf)
    assert.equal(trace('first')(sf?'send-wots':'send-fors'),true)
  }
})

test('missing, exhausted and available counters follow the right routes', async ()=>{
  for (const counter of [null,0,1,2,3,4,5,6,7,8]) {
    const sf=counter!==null && counter<8
    assert.equal(signingPath(counter),sf?'stateful':'stateless')
    const blocks = sf ? ['wots-c','fxmss'] as const : ['fors','hypertree'] as const
    for (const view of [undefined,...blocks]) {
      assert.deepEqual(signingLocation(signingHref(counter,view)),{counter,view})
    }
  }
  assert.equal(signingLocation('#signing/8'),undefined)
  assert.equal(signingLocation('#signing/stateless/fxmss'),undefined)
  assert.equal(signingLocation('#signing/2/fors'),undefined)
  assert.throws(()=>signingPath(-1),RangeError)
  await assert.rejects(statefulSample(balanced,8),RangeError)
  assert.equal((await statefulSample(unbalanced,0)).bytes.length,548)
})

test('the displayed context, HMAC and both SHA-256 calls match the draft for either path', ()=>{
  const sha=(s:string)=>createHash('sha256').update(s,'hex').digest('hex')
  const prf='101112131415161718191a1b1c1d1e1f'
  const pk='00'.repeat(16)
  const sfRoot=balanced.root.digest
  const slRoot=stateless.data.original.proof.root
  for (const s of [...stateful,stateless]) {
    const sf=s.path==='stateful'
    const v=s.inputs
    const bound='0000'+(sf?slRoot:sfRoot)+Buffer.from('Pay Bob 5 sats').toString('hex')
    const leaf=sf?'fc'+s.slot.toString(16).padStart(16,'0'):''
    const key=Buffer.from(prf+(sf?'ff'.repeat(48):''),'hex')
    const mac=createHmac('sha256',key).update(pk+leaf+bound,'hex').digest('hex')
    const R=mac.slice(0,32)
    const inner=sha(R+pk+(sf?sfRoot:slRoot)+leaf+bound)
    const digest=sha(R+pk+inner+(sf?leaf:'00000000'))
    assert.deepEqual([v.bound,v.address,v.mac,v.R,v.inner,v.digest],[bound,leaf,mac,R,inner,digest])
    assert.equal(hex(s.bytes.slice(1,17)),R)
    assert.equal(s.fields[0].start,0)
    for (const [i,f] of s.fields.entries()) {
      assert.equal(f.end,s.fields[i+1]?.start??s.bytes.length)
      assert.equal(hex(s.bytes.slice(f.start,f.end)),f.value)
    }
  }
})

test('each leaf uses the first valid grind counter, discloses its selected values and verifies', async ()=>{
  assert.deepEqual(stateful[0].bytes,demoSignature('stateful'))
  for (const {slot,bytes,chains,proof,inputs,fields,trials} of stateful) {
    assert.deepEqual(fields.map(f=>f.start),[0,1,17,18,532])
    assert.deepEqual([bytes.length,bytes[0],bytes[17]],[580,252,slot])
    assert.equal(bytes[18]*256+bytes[19],chains.counter)
    assert.equal(trials.length,chains.counter+1)
    for (let c=0;c<=chains.counter;c++) {
      const input='00'.repeat(64)+inputs.address+'16'+inputs.digest+c.toString(16).padStart(20,'0')
      const mapped=createHash('sha256').update(input,'hex').digest('hex').slice(0,32)
      const digits=[...mapped].map(v=>parseInt(v,16))
      const sum=digits.reduce((a,b)=>a+b,0)
      assert.deepEqual(trials[c],{mapped,positions:digits,sum})
      assert.equal(sum===240,c===chains.counter)
      if (c===chains.counter) assert.deepEqual(chains.rows.map(r=>r.start),digits)
    }
    for (const row of chains.rows) {
      const offset=20+16*row.index
      assert.equal(hex(bytes.slice(offset,offset+16)),row.hashes[row.start].slice(0,32))
    }
    assert.equal(hex(bytes.slice(532)),proof.siblings.map(node=>node.digest).join(''))
    const check=await traceExample(balanced,'stateful','none',slot)
    assert.deepEqual(check.sig,bytes)
    assert.equal(check.valid,true)
    assert.equal(check.digest,inputs.digest)
  }
  assert.equal((await traceExample(balanced,'stateful','signature',7)).valid,false)
  assert.equal((await traceExample(balanced,'stateful','message',5)).valid,false)
})

test('the assembled stateless example includes all ten secrets and all five sets of WOTS-TW values',()=>{
  const {data,fields,bytes} = stateless
  assert.deepEqual(bytes,demoSignature('stateless'))
  assert.deepEqual(fields.map(f=>f.start),[0,1,17,2257])
  assert.equal(bytes.length,5777)
  for (const [t,tree] of data.original.proof.forest.trees.entries()) {
    assert.equal(hex(bytes.slice(17+t*224,33+t*224)),hex(tree.preimage))
  }
  for (const [layer,key] of data.keys.entries()) {
    for (const row of key.rows) {
      const start=2257+layer*704+row.index*16
      assert.equal(hex(bytes.slice(start,start+16)),row.hashes[row.start].slice(0,32))
    }
  }
})

test('the signing player ends at the last selected position, including the checksum rows',()=>{
  for (const key of [...stateful.map(s=>s.chains),...stateless.data.keys]) {
    const steps=signingTimeline(key)
    const phases=proofPhases(steps,key.scheme==='WOTS-TW')
    assert.deepEqual(phases.map(p=>p.label),['PRF','Hash chains','Signature'])
    assert.equal(steps.end,1+Math.max(...key.rows.map(r=>r.start)))
    for (let i=0;i<=steps.end;i++) {
      assert.equal(seekFrame(phases,frameCenter(phases,i)),i)
      assert.equal(progressAt(i,steps).rounds,Math.min(i,steps.maxRounds))
    }
  }
})

test('links from individual signature values open the correct tree, level, or chain',()=>{
  for (const [view,count] of [['wots-c',33],['fxmss',3],['fors',140],['hypertree',220]] as const) {
    const counter = view==='fors'||view==='hypertree'?null:5
    for (let value=0;value<count;value++) {
      assert.deepEqual(signingLocation(signingHref(counter,view,value)),{counter,view,value})
    }
    assert.equal(signingLocation(signingHref(counter,view,count)),undefined)
    assert.throws(()=>signingTarget(view,count),RangeError)
  }
  assert.equal(signingTarget('wots-c',0).chain,undefined)
  assert.equal(signingTarget('wots-c',32).chain,31)
  assert.equal(signingTarget('fxmss',2).step,3)
  assert.equal(signingTarget('fors',139).tree,9)
  assert.equal(signingTarget('fors',139).step,14)
  assert.equal(signingTarget('hypertree',210).chain,34)
  assert.equal(signingTarget('hypertree',219).step,9)
  assert.equal(signingTarget('hypertree',219).layer,4)
})
