import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import test from 'node:test'
import { detailExample } from '../src/flowDetail.ts'
import { createBalancedTree } from '../src/fxmss.ts'
import { verificationLocation, verificationHref } from '../src/VerificationNavigation.ts'
import { comparison, receivedSignature, verificationExamples, verificationInputs } from '../src/verification.ts'
import { createStatefulExample, hex, hashInput } from '../src/wots.ts'
import { verifyExample, type Walkthrough } from '../src/walkthrough.ts'
import { verifyFormula } from '../src/verificationEquations.ts'
import { verificationData, verificationPlan, verificationStep, verificationTrace, readTarget,
  type Probe, type VerifyFocus } from '../src/verificationFlow.ts'
import { forsWords, xmssWords } from '../src/signingFlow.ts'
import { python } from '../src/bipPython.ts'
import { publicKeyFields } from '../src/generationPlan.ts'
import { inspectOperation, tipInputs, type ChainSet } from '../src/wotsTw.ts'

const {example,chains}=await createStatefulExample()
const tree=await createBalancedTree(example,chains)
const examples=verificationExamples(tree)
const sha=(...parts:Uint8Array[])=>createHash('sha256').update(Buffer.concat(parts)).digest('hex')

function checkChains(chains:ChainSet,supplied:string[]) {
  for (const [i,row] of chains.rows.entries()) {
    assert.equal(row.values[0],supplied[i])
    assert.ok(row.hashes.slice(0,row.start).every(h=>h===''))
    for (let j=row.start+1;j<=15;j++) {
      const {parts,digest}=inspectOperation(chains,i,j)
      assert.equal(sha(...parts),digest)
      assert.equal(digest.slice(0,32),row.values[j-row.start])
    }
    assert.equal(hex(row.tip),row.values.at(-1))
  }
  assert.equal(sha(...tipInputs(chains)).slice(0,32),chains.publicKey)
}

test('all eight examples reconstruct FXMSS in index order using only disclosed chain values',async()=>{
  for (let i=0;i<8;i++) {
    const {stateful:t}=await examples(i,'none')
    const {proof}=t
    assert.ok(proof.kind==='stateful' && proof.chains)
    assert.deepEqual(receivedSignature(t).bytes,t.sig)
    assert.equal(proof.chains.leaf,i)
    assert.equal(proof.sum,240)
    checkChains(proof.chains,proof.values)
    assert.equal(proof.hashes[0],proof.chains.publicKey)
    for (let h=0;h<3;h++) {
      const pair=[proof.hashes[h],proof.siblings[h]]
      if ((i>>h)&1) pair.reverse()
      const computed=sha(...hashInput.parent(pair[0],pair[1],2-h,i>>(h+1)))
      assert.equal(computed.slice(0,32),proof.hashes[h+1])
    }
    assert.equal(proof.hashes[3],tree.root.digest)
    assert.equal(comparison(t).filter(b=>b.match).length,16)
  }
})

test('a changed message can halt WOTS+C before a leaf exists, while FORS follows the new digest',async()=>{
  const original=await examples(0,'none')
  const {stateful,stateless}=await examples(0,'message')
  assert.deepEqual(stateful.sig,original.stateful.sig)
  assert.deepEqual(stateless.sig,original.stateless.sig)
  assert.ok(stateful.proof.kind==='stateful' && stateless.proof.kind==='stateless')
  assert.notEqual(stateful.proof.sum,240)
  assert.equal(stateful.proof.chains,null)
  assert.equal(stateful.proof.hashes,null)
  assert.deepEqual(comparison(stateful),[])
  assert.equal(stateful.valid,false)
  assert.equal(stateless.valid,false)
  assert.notDeepEqual(stateless.proof.positions,original.stateless.proof.positions)
  const {inputs}=verificationInputs(tree,stateless)
  assert.equal(inputs.message,Buffer.from('Pay Bob 4 sats').toString('hex'))
  assert.equal(inputs.R,original.stateless.randomizer)
  assert.equal(inputs.digest,stateless.digest)
  for(const t of [stateless,original.stateless]) {
    assert.ok(t.proof.kind==='stateless')
    let input=hex(t.proof.forest.publicKey)
    for(const l of t.proof.layers) {
      assert.equal(l.chains.message,input)
      checkChains(l.chains,l.values.map(hex))
      assert.equal(l.chains.publicKey,hex(l.path[0]))
      assert.equal(l.root,hex(l.path[9]))
      input=l.root
    }
    assert.equal(input,t.proof.root)
    assert.equal(comparison(t).every(b=>b.match),t.valid)
  }
})

test('the edited amount at balanced key 5 passes the position sum but fails the root comparison',async()=>{
  const {stateful:original}=await examples(5,'none')
  const {stateful:edited}=await examples(5,'message')
  assert.equal(original.valid,true)
  assert.deepEqual(edited.sig,original.sig)
  assert.equal(edited.message,'Pay Bob 4 sats')
  assert.ok(edited.proof.kind==='stateful')
  assert.equal(edited.proof.sum,240)
  assert.ok(edited.proof.root)
  assert.notEqual(edited.proof.root,tree.root.digest)
  assert.ok(comparison(edited).some(b=>!b.match))
  assert.equal(edited.valid,false)
})

test('signature inspector, last parent and comparison agree on both one-bit edits',async()=>{
  const original=await examples(5,'none')
  const edited=await examples(5,'signature')
  for(const path of ['stateful','stateless'] as const) {
    const a=original[path],b=edited[path]
    assert.equal(a.valid,true)
    assert.equal(b.valid,false)
    assert.equal(a.digest,b.digest)
    assert.deepEqual(a.sig.slice(0,-1),b.sig.slice(0,-1))
    assert.equal(a.sig.at(-1)!^b.sig.at(-1)!,1)
    assert.deepEqual(receivedSignature(b).bytes,b.sig)
    assert.ok(comparison(b).some(p=>!p.match))
    assert.equal(b.expected,a.proof.root)
    if(a.proof.kind==='stateful' && b.proof.kind==='stateful')
      assert.deepEqual(a.proof.hashes?.slice(0,-1),b.proof.hashes?.slice(0,-1))
    else if(a.proof.kind==='stateless' && b.proof.kind==='stateless')
      assert.deepEqual(a.proof.layers[4].path.slice(0,-1),b.proof.layers[4].path.slice(0,-1))
    else assert.fail('The path changed')
  }
  assert.equal((await examples(5,'none')).stateful.valid,true)
})

test('nested verification links preserve the chosen signature, edit and proof value',()=>{
  for (const hash of ['#verification','#verification/7','#verification/message',
    '#verification/5/signature/wots-c/value/32','#verification/signature/fxmss/value/2',
    '#verification/stateless','#verification/stateless/message/fors/value/139',
    '#verification/stateless/signature/hypertree/value/219']) {
    const route=verificationLocation(hash)
    assert.ok(route)
    assert.equal(verificationHref(route),hash)
  }
  for (const bad of ['/8','/stateless/fxmss','/stateless/exhausted','/stateless/message/fors/value/140',
    '/7/wots-c/value/33','/7/fors','/signature/message','/fxmss/value/3','/stateless/signature/hypertree/value/220'])
    assert.equal(verificationLocation('#verification'+bad),undefined)
})

test('the first byte selects the example format, which must match its length and index',async()=>{
  const {stateful,stateless}=await examples(7,'none')
  const fields=publicKeyFields(tree)
  for (const sample of [stateful,stateless]) {
    const wrong=sample.sig.slice()
    wrong[0]=sample.path==='stateful'?255:252
    await assert.rejects(verifyExample(fields,wrong,'none'),/layout/)
    await assert.rejects(verifyExample(fields,sample.sig.slice(0,-1),'none'),/layout/)
  }
  const wrong=stateful.sig.slice()
  wrong[17]=8
  await assert.rejects(verifyExample(fields,wrong,'none'),/layout/)
})

function inspection(trace:Walkthrough) {
  const data=verificationData(tree,trace)
  return (focus:VerifyFocus,first=data.sf?1:0,second=0,probe?:Probe)=>{
    const formula=verifyFormula({data,focus,first,second,probe})
    for(const {id,focus} of formula.steps){
      const {first,last}=python[id]
      const lines=focus??python[id].focus
      const [lo,hi]=typeof lines==='number'?[lines,lines]:lines
      assert.ok(first<=lo&&lo<=hi&&hi<=last,id+' points outside the source excerpt')
    }
    const args=formula.equation.filter(p=>typeof p!=='string')
    const input=args.map(p=>p.bytes).join('')
    assert.ok(args.every(p=>!['sk_seed','sk_prf','shrincs_seckey'].includes(p.name)))
    return {formula,args,input}
  }
}

test('the focused verifier uses the received R and counter even when the sum fails',async()=>{
  for(const edit of ['none','message','signature'] as const){
    const {stateful,stateless}=await examples(0,edit)
    for(const trace of [stateful,stateless]){
      const detail=detailExample(trace,0)
      assert.equal(detail.verify,true)
      assert.equal(detail.text,trace.message)
      assert.equal(detail.edit,edit)
      assert.deepEqual(detail.inputs,{
        bound:trace.bound, R:hex(trace.sig.slice(1,17)),inner:trace.inner,digest:trace.digest,
      })
      if(trace.proof.kind==='stateful'){
        assert.equal(detail.mapping?.counter,trace.proof.counter)
        assert.equal(detail.mapping?.sum!==240,trace.proof.root===null)
        assert.deepEqual(detail.mapping?.positions,trace.proof.positions)
      }else assert.equal(detail.mapping,undefined)
    }
  }
})

test('the two inline message hashes reproduce the selected signature and message edits',async()=>{
  for(const edit of ['none','message','signature'] as const){
    for(const t of Object.values(await examples(5,edit))){
      const read=inspection(t)
      assert.equal(read('signature').input,hex(t.sig))
      assert.equal(read('R').formula.values[0].bytes,hex(t.sig.slice(1,17)))
      assert.equal(read('bound').input,t.bound)
      for(const op of ['inner','digest'] as const){
        const {input}=read(op)
        assert.equal(sha(Buffer.from(input,'hex')),t[op])
      }
      const data=verificationData(tree,t)
      const lit=verificationTrace(data,'bound',1)
      assert.equal(lit('sl_root'),data.sf)
      assert.equal(lit('sf_root'),!data.sf)
      assert.ok(!verificationTrace(data,'R',1)('pk_seed'))
      assert.ok(verificationTrace(data,'R',1)('read-R'))
    }
  }
})

test('walkthrough visits every sibling or layer in order, and ends immediately after a failed sum',async()=>{
  for(const edit of ['none','message','signature'] as const){
    for(const t of Object.values(await examples(0,edit))){
      const plan=verificationPlan(t)
      const sf=t.path==='stateful'
      for(const [i,item] of plan.entries()){
        const second=(item.level??0)*(sf?1:xmssWords)
        assert.equal(verificationStep(plan,item.focus,second,sf),i)
        inspection(t)(item.focus,sf?1:0,second)
        if(item.focus==='second'){
          const lit=verificationTrace(verificationData(tree,t),item.focus,sf?1:0,second)
          assert.equal(lit('combine'),item.level===0)
          assert.equal(lit('rebuilt'),plan[i+1].focus==='compare')
        }
      }
      assert.deepEqual(plan.filter(s=>s.focus==='second').map(s=>s.level),
        t.proof.root===null?[]:sf?[0,1,2]:[0,1,2,3,4])
      if(t.proof.root===null){
        assert.deepEqual(plan.slice(-2).map(s=>s.focus),['positions','compare'])
        assert.ok(!plan.some(s=>s.focus==='first'||s.focus==='combine'))
        assert.ok(!verificationTrace(verificationData(tree,t),'compare',1)('rebuilt'))
      }
    }
  }
})

test('the WOTS+C inspector starts at a transmitted value and displays each parent in hash order',async()=>{
  assert.equal(readTarget('wots',0),'positions')
  assert.equal(readTarget('wots',1),'first')
  for(const edit of ['none','signature'] as const){
    const {stateful:t}=await examples(5,edit)
    const read=inspection(t)
    const {proof}=t
    assert.ok(proof.kind==='stateful'&&proof.chains)
    const counter=read('read-wots',0).formula.values[0]
    assert.equal(counter.name,'Received counter')
    assert.equal(counter.bytes,hex(t.sig.slice(18,20)))
    for(const [i,row] of proof.chains.rows.entries()){
      const start=read('first',i+1,0,row.start)
      assert.equal(start.input,proof.values[i])
      assert.equal(start.formula.steps[0].id,'cRead')
      for(let j=row.start+1;j<=15;j++)
        assert.equal(sha(Buffer.from(read('first',i+1,0,j).input,'hex')),row.hashes[j])
    }
    assert.equal(sha(Buffer.from(read('combine').input,'hex')).slice(0,32),proof.leaf)
    for(let i=0;i<3;i++){
      const {input,args}=read('second',1,i)
      assert.equal(sha(Buffer.from(input,'hex')).slice(0,32),proof.hashes[i+1])
      assert.equal(args.find(p=>p.name==='sibling')?.bytes,proof.siblings[i])
    }
  }
})

test('stateless inspector reconstructs each selected FORS root, every layer leaf and all nine parents',async()=>{
  for(const edit of ['none','message','signature'] as const){
    const {stateless:t}=await examples(4,edit)
    const read=inspection(t)
    const {proof}=t
    assert.ok(proof.kind==='stateless')
    const hash16=(input:string)=>sha(Buffer.from(input,'hex')).slice(0,32)
    for(const tree of proof.forest.trees){
      for(const [i,node] of tree.path.entries()){
        assert.equal(hash16(read('first',tree.number*forsWords+i).input),hex(node))
      }
    }
    assert.equal(hash16(read('combine').input),proof.leaf)
    for(const [i,layer] of proof.layers.entries()){
      const base=i*xmssWords
      const signature=read('second',0,base).args.find(p=>p.name==='layer_sig')
      assert.equal(signature?.bytes,layer.values.concat(layer.siblings).map(hex).join(''))
      for(const [j,digit] of layer.digits.entries()){
        const word=read('second',0,base+j,digit)
        assert.equal(word.formula.steps[0].id,'twRead')
        assert.equal(word.input,hex(layer.values[j]))
      }
      assert.equal(hash16(read('second',0,base,'tips').input),hex(layer.path[0]))
      for(const [h,node] of layer.path.slice(1).entries()){
        assert.equal(hash16(read('second',0,base+layer.values.length+h,'piece').input),hex(node))
      }
    }
  }
})
