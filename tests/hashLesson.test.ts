import { changeCharacter, difference, grindAttempts, original, sampleTrace, toggleBit, traceMessage } from '../src/messageTrace.ts'
import { splitDigest } from '../src/digest.ts'
import { readFileSync } from 'node:fs'
import { hashSteps } from '../src/bipSteps.ts'
import { python } from '../src/bipPython.ts'
import { strict as assert } from 'node:assert'
import test from 'node:test'
import { addressedFunction, familyExample, familyLink, groups, isRoleInput } from '../src/hashFamilies.ts'
import { landmarks, nextHash, pathLeaf, proofLayout, sourceOf } from '../src/addressFlow.ts'
import { locate, neighbor } from '../src/addressNavigation.ts'
import { addressFields, addressKinds, sourceLabel, traceOperand, visitKind } from '../src/addressGuide.ts'
import { decodeHex } from '../src/merkle.ts'
import { createBalancedTree } from '../src/fxmss.ts'
import { loadHypertree } from '../src/hyperPath.ts'
import { signingSamples } from '../src/signing.ts'
import { addressSegments, createStatefulExample, hex } from '../src/wots.ts'
import { callAt, changedBytes, evaluate, expandHmac, functions, start, typeFlags, visit, visitFunction, withInput,
  type FunctionName, type Location, type Scene } from '../src/hashLesson.ts'

const {example,chains}=await createStatefulExample()
const tree=await createBalancedTree(example,chains)
const samples=await signingSamples(tree,loadHypertree(tree))
const at=(patch:Partial<Location>)=>callAt(samples,{...start,...patch})

test('Every type in the directory opens the operation encoded by byte 9',()=>{
  const from:Location={...start,scene:'wots-tw',chain:34,layer:4}
  const kinds=Object.keys(addressKinds) as (keyof typeof addressKinds)[]
  assert.equal(kinds.length,12)
  for(const kind of kinds){
    const location=visitKind(kind,from)
    const call=callAt(samples,location)
    const steps=hashSteps(call,location,pathLeaf(samples,location))
    assert.equal(python[steps[0].id].fn,call.name)
    assert.equal(python[steps[1].id].fn,kind+'.serialize')
    assert.equal(call.kind,kind)
    assert.equal(call.address![9],addressKinds[kind].code)
  }
})

test('a parent in the address lesson links to the branch actually used in each diagram',()=>{
  const lines=readFileSync(new URL('../src/reference/shrincs.py.txt',import.meta.url),'utf8').split('\n')
  for(const scene of ['fors','wots-tw','wots-c'] as const){
    for(let height=1;height<=3;height++){
      const location={...start,scene,tree:1,layer:0,slot:5,node:'parent' as const,height}
      const call=callAt(samples,location)
      const leaf=pathLeaf(samples,location)
      const pair=hashSteps(call,location,leaf).find(s=>s.label==='Pair')!
      const line=lines[Number(pair.focus)-1]
      assert.ok(line.includes((leaf>>(height-1))&1?'sibling + node':'node + sibling'))
    }
  }
})

test('The address focuses the changing step or follows a selected coordinate',()=>{
  const a=at({position:5}).address!, prior=at({position:4}).address!
  const {parts,active}=addressFields(a,prior)
  assert.equal(active.field,'Step')
  assert.equal(active.value,'4')
  const height=parts.find(p=>p.field==='Height')!
  assert.equal(height.value,'252')
  const parent=at({node:'parent',height:1}).address!
  assert.equal(addressFields(parent,a).active.field,'Type')
  assert.equal(addressFields(parent,a,height).active.value,'253')
  const forest=at({scene:'fors',node:'parent',height:1}).address!
  assert.equal(addressFields(forest,parent,height).chosen,undefined)
})

test('Following PRF into F carries the same 16 bytes and the correct input label',()=>{
  for(const scene of ['wots-c','wots-tw'] as const){
    for(let position=0;position<15;position++){
      const loc={...start,scene,position}
      const source=at(loc), next=at({...loc,position:position+1})
      assert.equal(next.terms[3].label,sourceLabel(loc,source))
      assert.equal(next.terms[3].bytes,source.result)
      assert.equal(traceOperand(next,3),'Source')
    }
  }
  assert.equal(at({scene:'fors',node:'leaf'}).terms[3].bytes,at({scene:'fors',node:'secret'}).result)
})

test('The node equations reproduce both signing paths and all twelve address formats',async()=>{
  const formats=new Set<string>()
  const names=new Set<string>()
  async function check(patch:Partial<Location>){
    const call=at(patch)
    names.add(call.name)
    if(call.kind){
      formats.add(call.kind)
      assert.equal(call.address?.length,22)
      assert.equal(addressSegments(call.address!).at(-1)?.end,22)
      assert.equal(call.terms[2].bytes.length,call.name==='H_grind'?20:44)
      const link=locate(samples,call.terms[2].bytes)
      assert.ok(link.matched)
      assert.equal(callAt(samples,link.at).result,call.result)
      assert.notEqual(hex(callAt(samples,neighbor(link.at)).address!),hex(call.address!))
    }
    const computed=await evaluate(call)
    if(call.hmac){
      const {outer,padding}=await expandHmac(call)
      assert.equal(outer,computed)
      assert.equal(padding,call.name==='PRF_msg_sf'?0:48)
    }
    assert.equal(computed.length,64)
    assert.equal(computed.slice(0,call.result.length),call.result,JSON.stringify(patch))
  }
  for(let slot=0;slot<8;slot++){
    for(const position of [0,5,15]) await check({slot,position})
    await check({slot,node:'tips'})
    for(let height=1;height<=3;height++) await check({slot,node:'parent',height})
    for(const node of ['randomizer','inner','digest','grind'] as const) await check({scene:'message-sf',node,slot})
  }
  for(let layer=0;layer<5;layer++){
    const scene='wots-tw'
    for(const position of [0,5,15]) await check({scene,layer,chain:34,position})
    await check({scene,layer,node:'tips'})
    for(let height=1;height<=9;height++) await check({scene,layer,node:'parent',height})
  }
  for(let tree=0;tree<10;tree++){
    for(const node of ['secret','leaf','roots'] as const) await check({scene:'fors',tree,node})
    for(let height=1;height<=13;height++) await check({scene:'fors',tree,height,node:'parent'})
  }
  for(const node of ['randomizer','inner','digest'] as const) await check({scene:'message-sl',node})
  assert.deepEqual(formats,new Set(Object.keys(typeFlags)))
  assert.deepEqual(names,new Set(Object.keys(functions)))
})

test('Addresses outside the fixed signature cannot silently select a different hash',()=>{
  const outside=at({scene:'wots-tw'}).address!.slice()
  outside[13]^=1
  assert.equal(locate(samples,hex(outside)).matched,false)
  assert.equal(locate(samples,'ff'.repeat(22)).matched,false)
  assert.equal(locate(samples,'00'.repeat(10)).matched,false)
})

test('Moving one step or changing one chain changes exactly the highlighted byte in ADRS',async()=>{
  const previous=at({position:4}),current=at({position:5}),another=at({position:5,chain:3})
  assert.deepEqual(changedBytes(previous.address!,current.address!),[21])
  assert.equal(current.address![21],4)
  assert.deepEqual(changedBytes(current.address!,another.address!),[17])
  assert.deepEqual(changedBytes(at({position:0}).address!,at({position:1}).address!),[9,10,11])
  const held=withInput(another,current)
  assert.equal(held.terms.at(-1)?.bytes,current.terms.at(-1)?.bytes)
  assert.notEqual((await evaluate(held)).slice(0,32),another.result)
  assert.notEqual((await evaluate(held)).slice(0,32),current.result)
})

test('The three BIP families lead to the matching examples, input cues and output sizes',()=>{
  assert.deepEqual(groups.map(g=>[g.id,...g.members]),[
    ['tweak','F','H','T_sf','T_sl','T_k','H_grind'],
    ['prf','PRF','PRF_msg_sf','PRF_msg_sl'],
    ['digest','H_msg_sf','H_msg_sl'],
  ])
  for(const group of groups)for(const name of group.members){
    assert.equal(familyExample(familyLink(name)),name)
    const call=callAt(samples,visitFunction(name,start))
    assert.equal(call.name,name)
    assert.equal(call.result.length/2,group.bytes)
    assert.equal(!!call.hmac,name.startsWith('PRF_msg'))
    const labels=call.terms.map(term=>term.label).filter(label=>isRoleInput(name,label))
    assert.deepEqual(labels,group.id==='digest'?['R','inner']:
      group.id==='prf'?[name==='PRF'?'sk_seed':'sk_prf']:[name==='H_grind'?'ADRS[:10]':'ADRS'])
    if(call.kind)assert.equal(addressedFunction(call.kind,call.terms.length-3),name)
  }
  const inner=at({scene:'message-sl',node:'inner'})
  assert.deepEqual(inner.terms.filter(t=>isRoleInput(inner.name,t.label)).map(t=>t.label),['R','M'])
  assert.equal(addressedFunction('ForsTree',1),'F')
  assert.equal(addressedFunction('ForsTree',2),'H')
  assert.equal(familyExample('#adrs/functions'),'PRF')
  for(const other of ['#adrs','#adrs/digest','#adrs/functions/__proto__','#adrs/functions/constructor','#adrs/functions/other'])
    assert.equal(familyExample(other),undefined)
})

test('Function shortcuts always land at a real call, including from checksum chains',()=>{
  const scenes:Scene[]=['wots-c','wots-tw','fors','message-sf','message-sl']
  for(const scene of scenes){
    const from=visit(scene,{...start,scene:'wots-tw',chain:34,height:9})
    for(const name of Object.keys(functions) as FunctionName[]){
      const dest=visitFunction(name,from)
      assert.equal(callAt(samples,dest).name,name)
      for(const s of scenes) assert.ok(callAt(samples,visit(s,dest)).result.length)
    }
  }
})

test('each hash example starts at the first operation and every shortcut reaches a real result',()=>{
  for(const scene of ['wots-c','wots-tw','fors','message-sf','message-sl'] as const){
    const first=visit(scene,start)
    const route=landmarks(samples,first)
    assert.equal(first.node,route[0].to.node)
    assert.equal(first.position,0)
    const steps:Location[]=[]
    for(let node:Location|undefined=first;node;node=nextHash(samples,node)?.to){
      steps.push(node)
      assert.ok(steps.length<30)
      const line=landmarks(samples,node)
      assert.ok(line.every((pt,i)=>pt.progress>=0&&pt.progress<=1&&(!i||pt.progress<=line[i-1].progress)))
    }
    const results=steps.map(step=>callAt(samples,step).result)
    const stops=route.map(({to})=>results.indexOf(callAt(samples,to).result))
    assert.equal(stops[0],0)
    assert.equal(stops.at(-1),steps.length-1)
    assert.ok(stops.every((v,i)=>!i||v>stops[i-1]))
  }
})

test('following each result selects its actual bytes, including the correct tip, subtree side or root',()=>{
  function verify(at:Location) {
    const next=nextHash(samples,at)
    if(!next)return
    const input=callAt(samples,next.to).terms[next.operand]
    const result=callAt(samples,at).result
    const start=(next.word??0)*32
    assert.equal(input.group!==undefined,next.word!==undefined)
    assert.equal(input.bytes.slice(start,start+result.length),result)
    const reverse=sourceOf(samples,next.to,next.operand)
    assert.ok(reverse)
    assert.equal(callAt(samples,reverse).result,result)
    if(next.label==='H'){
      const sibling=next.operand===3?4:3
      assert.equal(sourceOf(samples,next.to,sibling),undefined)
      assert.match(callAt(samples,next.to).terms[sibling].explanation,/signature supplies/)
      assert.match(input.explanation,/last hash/)
    }
  }
  function follow(first:Location){
    let at:Location|undefined=first
    while(at){
      verify(at)
      at=nextHash(samples,at)?.to
    }
  }
  for(let slot=0;slot<8;slot++){
    follow({...start,slot,chain:31})
    follow({...visit('message-sf',start),slot})
  }
  for(let layer=0;layer<5;layer++){
    follow({...visit('wots-tw',start),layer,chain:34})
  }
  for(let tree=0;tree<10;tree++){
    follow({...visit('fors',start),tree})
  }
  follow(visit('message-sl',start))
})

test('every visible sibling sits on the input side selected by its leaf and each root has a distinct slot',()=>{
  for(const fors of [true,false]) {
    for(let i=0;i<(fors?10:5);i++){
      const leaf=pathLeaf(samples,{...start,scene:fors?'fors':'wots-tw',tree:fors?i:0,layer:fors?0:i})
      for(const width of fors?[288,350,636,640,832,1024]:[230,288,375,540]){
        const height=fors&&width<640?302:222
        const {nodes,peers,turn,roots}=proofLayout(fors,leaf,width,height)
        assert.equal(nodes.length,fors?14:10)
        assert.equal(peers.length,nodes.length-1)
        assert.equal(roots.length,10)
        for(const [j,p] of peers.entries()){
          const delta=turn&&j===6?p.x-nodes[j].x:p.y-nodes[j].y
          assert.equal(Math.sign(delta),(leaf>>j)&1?-1:1)
        }
        for(const [j,p] of roots.entries()){
          if(j>0)assert.ok(turn?p.x>roots[j-1].x:p.y>roots[j-1].y)
        }
        const points=[...nodes,...peers,...(fors?roots:[])]
        for(const [j,p] of points.entries()){
          assert.ok(p.x>0&&p.x<width&&p.y>0&&p.y<height)
          for(const other of points.slice(0,j)) assert.ok(Math.hypot(p.x-other.x,p.y-other.y)>14)
        }
      }
    }
  }
})

test('Grinding plots only consecutive tries through the first match, with the selected leaf and digest',async()=>{
  for(const sample of samples.stateful) {
    const attempts=await grindAttempts(sample,sample.inputs.digest)
    assert.equal(attempts.length,sample.chains.counter+1)
    assert.equal(attempts.at(-1)!.mapped,sample.chains.mapped)
    for(const [counter,trial] of attempts.entries()){
      const mapping={...trial,counter,match:sample.chains.counter}
      const call=callAt(samples,{...start,slot:sample.slot,scene:'message-sf',node:'grind'},{...sampleTrace(sample),mapping})
      assert.equal(call.terms.at(-1)!.bytes,counter.toString(16).padStart(4,'0'))
      assert.equal((await evaluate(call)).slice(0,32),trial.mapped)
      assert.deepEqual(trial.positions,Array.from(trial.mapped,c=>parseInt(c,16)))
      assert.equal(trial.sum,trial.positions.reduce((a,b)=>a+b,0))
      assert.equal(trial.sum===240,counter===sample.chains.counter)
    }
  }
})

test('A first-try match, a miss and a received edit keep their distinct counter rules',async()=>{
  const sample=samples.stateful[5]
  const one=await traceMessage(samples.stateful[4],original)
  const attempts=await grindAttempts(samples.stateful[4],one.inputs.digest)
  assert.equal(attempts.length,1)
  assert.equal(attempts[0].mapped,one.mapping?.mapped)
  assert.equal(one.mapping?.counter,0)
  assert.equal(one.mapping?.sum,240)
  const trial=await traceMessage(sample,{text:'Pay Bob 6 sats',counter:1})
  assert.equal(trial.attempts?.length,65)
  assert.equal(trial.mapping?.mapped,trial.attempts![1].mapped)
  assert.notEqual(trial.mapping?.sum,240)
  const edited=await traceMessage(sample,{text:'Pay Bob 6 sats',counter:1,bit:0})
  assert.equal(edited.mapping?.counter,64)
  assert.equal(edited.attempts,undefined)
  assert.notEqual(edited.mapping?.mapped,trial.attempts?.at(-1)?.mapped)
  await assert.rejects(grindAttempts(sample,sample.inputs.digest,AbortSignal.abort()),{name:'AbortError'})
})

test('Changing the message updates both hashes, the HMAC and every inspected input',async()=>{
  assert.equal(changeCharacter('Pay Bob 5 sats'),'Pay Bob 4 sats')
  assert.equal(changeCharacter('Pay Bob 4 sats'),'Pay Bob 5 sats')
  assert.equal(changeCharacter(''),undefined)
  for(const text of ['Pay Bob 5 sats','Bonjour !','مرحبا','🙂']){
    const changed=changeCharacter(text)!
    const encode=(word:string)=>hex(new TextEncoder().encode(word))
    assert.equal(difference(encode(text),encode(changed)),1)
  }
  for(const sample of [samples.stateless,samples.stateful[5]]){
    const sf=sample.path==='stateful'
    const saved=sampleTrace(sample)
    assert.equal((await traceMessage(sample,original)).values.digest,sample.inputs.digest)
    for(const text of ['', 'Pay Bob 4 sats','مرحبا']){
      const trace=await traceMessage(sample,{text})
      const {values,inputs}=trace
      assert.notEqual(inputs.R,saved.inputs.R)
      assert.notEqual(values.digest,saved.values.digest)
      assert.equal(inputs.bound,inputs.prefix+(sf?inputs.sl_root:inputs.sf_root)+hex(new TextEncoder().encode(text)))
      for(const node of ['randomizer','inner','digest','grind'] as const){
        if(!sf&&node==='grind')continue
        const call=callAt(samples,{...start,scene:sf?'message-sf':'message-sl',node},trace)
        assert.equal((await evaluate(call)).slice(0,call.result.length),call.result)
      }
      if(sf) {
        assert.equal(trace.mapping!.sum,240)
        assert.equal(trace.mapping!.positions.length,32)
      }else assert.equal(splitDigest(decodeHex(values.digest)).leaves.length,10)
    }
  }
})

test('Stateless opt_rand affects the HMAC but is absent from the digest inputs',async()=>{
  const sample=samples.stateless
  const random='a7'.repeat(16)
  const trial=await traceMessage(sample,{...original,random})
  assert.equal(trial.inputs.macInput,random+sample.inputs.bound)
  assert.equal(trial.inputs.bound,sample.inputs.bound)
  assert.notEqual(trial.inputs.R,sample.inputs.R)
  assert.equal(trial.inputs.innerInput,trial.inputs.R+sample.inputs.pk_seed+sample.inputs.sl_root+sample.inputs.bound)
  assert.equal(trial.inputs.outerInput,trial.inputs.R+sample.inputs.pk_seed+trial.inputs.inner+'00000000')
  await assert.rejects(traceMessage(samples.stateful[2],{...original,random}),/opt_rand/)
  await assert.rejects(traceMessage(sample,{...original,random:'ff'}),/opt_rand/)
})

test('A received R bit changes both message hashes without changing the HMAC or searching again',async()=>{
  for(const sample of [samples.stateful[5],samples.stateless]){
    for(const bit of [0,7,8,127]){
      const trace=await traceMessage(sample,{...original,bit})
      const {inputs,values,reference}=trace
      assert.equal(inputs.mac,sample.inputs.mac)
      assert.equal(toggleBit(values.R,bit),sample.inputs.R)
      assert.equal(difference(values.R,reference.R),1)
      assert.notEqual(values.inner,reference.inner)
      assert.notEqual(values.digest,reference.digest)
      if(sample.path==='stateful')assert.equal(trace.mapping!.counter,sample.chains.counter)
      for(const node of ['inner','digest'] as const){
        const call=callAt(samples,{...start,scene:sample.path==='stateful'?'message-sf':'message-sl',node},trace)
        assert.equal(call.terms[0].bytes,values.R)
        assert.equal(await evaluate(call),values[node])
      }
    }
  }
  const trial=await traceMessage(samples.stateful[5],{...original,counter:0})
  assert.equal(trial.mapping!.counter,0)
  assert.notEqual(trial.mapping!.sum,240)
  assert.equal(trial.mapping!.match,samples.stateful[5].chains.counter)
  assert.throws(()=>toggleBit('00'.repeat(16),128))
  await assert.rejects(traceMessage(samples.stateful[5],original,AbortSignal.abort()))
})

test('The two one-bit experiments keep distinct inputs fixed and expose the same digits as H_grind',async()=>{
  const sample=samples.stateful[5]
  const flipped=await traceMessage(sample,{text:changeCharacter(original.text)!})
  assert.equal(difference(flipped.inputs.message,sample.inputs.message),1)
  assert.equal(difference(flipped.inputs.R,sample.inputs.R),55)
  assert.equal(difference(flipped.inputs.digest,sample.inputs.digest),138)
  const received=await traceMessage(sample,{...original,bit:24})
  assert.equal(received.values.R.slice(6,8),'61')
  assert.equal(received.inputs.message,sample.inputs.message)
  assert.equal(difference(received.values.digest,sample.inputs.digest),129)
  assert.equal(received.mapping!.counter,172)
  assert.equal(received.mapping!.sum,216)
  for(const {mapping} of [sampleTrace(sample),flipped,received]){
    const positions=Array.from(mapping!.mapped,digit=>parseInt(digit,16))
    assert.equal(positions.length,32)
    assert.deepEqual(mapping!.positions,positions)
    assert.equal(mapping!.sum,positions.reduce((a,b)=>a+b))
  }
})
