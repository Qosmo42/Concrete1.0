import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { contextRange, contextSize, python, revision } from '../src/bipPython.ts'
import {
  addressSteps, chainSteps, checkSteps, choiceSteps, counterSteps, forsHashSteps,
  fxSteps, keySteps, processSteps, signatureSteps, step, tipSteps, xmssSteps, type CodeStep, type Excerpt,
} from '../src/bipSteps.ts'
import { splitDigest } from '../src/digest.ts'
import { addressSegments } from '../src/wots.ts'
import { addressKinds } from '../src/addressGuide.ts'

const snapshot=readFileSync(new URL('../src/reference/shrincs.py.txt',import.meta.url),'utf8')
const reference=['',...snapshot.trimEnd().split('\n')]

function marked(item:CodeStep){
  const {first,last,focus}=python[item.id]
  const active=item.focus??focus
  const [lo,hi]=typeof active==='number'?[active,active]:active
  const lines=reference.slice(first,last+1)
  assert.ok(lo<=hi&&lo>=first&&hi<first+lines.length,item.id+' range '+lo+'–'+hi)
  const result=lines.slice(lo-first,hi-first+1).join('\n')
  assert.ok(result.trim(),item.id+' needs a visible highlighted line')
  return result
}

test('each BIP excerpt expands inside the exact pinned function or address class',()=>{
  assert.match(revision,/^[0-9a-f]{40}$/)
  assert.equal(createHash('sha256').update(snapshot).digest('hex'),'c52077fb67f1df92efee6bdbacecb6b286caf2c7f777543a455d9efe2d5010f4')
  for(const [id,source] of Object.entries(python)){
    marked(step(id as Excerpt,id))
    const {fn,start,end,first,last}=source
    const [name,method]=fn.split('.')
    assert.ok(0<start&&start<=first&&first<=last&&last<=end&&end<reference.length,id)
    const body=reference.slice(start,end+1)
    if(method){
      assert.ok(body.includes('class '+name+(name==='Address'?':':'(Address):')),id)
      assert.ok(body.some(line=>line.startsWith('  def '+method+'(')),id)
    }else assert.ok(body[0].startsWith('def '+fn+'('),id)
    assert.ok(!body.slice(1).some(line=>line.startsWith('def ')),id)
    assert.ok(reference[end].trim()&&!reference[end+1]?.trim(),id)
    const above=contextRange(source,contextSize), below=contextRange(source,0,contextSize)
    assert.equal(above.last,last)
    assert.equal(above.first,Math.max(start,first-contextSize))
    assert.equal(below.first,first)
    assert.equal(below.last,Math.min(end,last+contextSize))
    assert.deepEqual(contextRange(source,9999,9999),{first:start,last:end,moreAbove:0,moreBelow:0})
  }
})

test('source examples follow all ten digest groups and all five layers',()=>{
  const bytes=Uint8Array.from({length:32},(_,i)=>(i*37+12)%256)
  bytes.set([0x30,0x2d,0x53,0x96])
  const map=splitDigest(bytes)
  const leaf=choiceSteps(map,{kind:'fors',index:1})
  assert.match(leaf[0].example!,/349078 >> 6 = 5454/)
  assert.match(leaf[1].example!,/8192 \+ 5454 = 13646/)
  for(const signing of [false,true]){
    map.leaves.forEach(({value},index)=>{
      const steps=choiceSteps(map,{kind:'fors',index},signing)
      assert.match(marked(steps[0]),/baseb\[out\] = total >> bits/)
      assert.equal(python[steps[1].id].fn,signing?'fors_sign':'fors_pubkey_from_sig')
      assert.ok(steps[0].example!.endsWith('= '+value))
      assert.ok(steps[1].example!.endsWith('= '+(index*8192+value)))
      steps.forEach(marked)
    })
    for(const l of map.layers){
      const steps=choiceSteps(map,{kind:'layer',index:l.layer},signing)
      assert.ok(steps[0].example!.includes('leaf_index = '+l.value))
      if(l.layer)assert.equal(python[steps[0].id].fn,signing?'hypertree_sign':'hypertree_verify')
      steps.forEach(marked)
    }
    const address=choiceSteps(map,{kind:'tree'},signing)
    assert.match(marked(address[0]),/tree_index = from_bytes/)
    assert.match(marked(address[1]),/leaf_index = from_bytes/)
  }
})

test('the highlighted source follows child order and keeps the three proof types separate',()=>{
  for(const odd of [false,true]){
    const leaf=odd?5:4
    for(const h of [1,2,3]){
      const left=(leaf>>(h-1))%2===1
      const expected=left?'sibling + node':'node + sibling'
      const steps=[forsHashSteps(7,leaf,h),xmssSteps(leaf,h),fxSteps(3-h,leaf>>h,left)]
      for(const choices of steps){
        assert.ok(marked(choices[0]).includes(expected))
        choices.forEach(marked)
      }
    }
  }
  assert.match(marked(forsHashSteps(0,1,0)[0]),/F\(pk_seed, leaf, preimage\)/)
  assert.match(marked(fxSteps(0,0)[0]),/lchild \+ rchild/)
  assert.match(marked(checkSteps(false,false)[0]),/message == sl_root/)
  assert.match(marked(checkSteps(true,true)[0]),/root == sf_root/)
})

test('Contextualize highlights the binding operations before either randomizer',()=>{
  const [sf]=processSteps(true,false,'bound').map(marked)
  const [addRoot,addContext]=processSteps(false,false,'bound').map(marked)
  assert.match(sf,/bound_message = .*ctx \+ sl_root \+ message/)
  assert.match(addRoot,/slh_dsa_sign\(sf_root \+ message, ctx,/)
  assert.match(addContext,/contextualized_msg = .*ctx \+ message/)
  for(const binding of [sf,addRoot,addContext])assert.doesNotMatch(binding,/PRF_msg_|H_msg_/)
})

test('each address field highlights precisely the packing words it uses',()=>{
  for(const kind of Object.keys(addressKinds) as (keyof typeof addressKinds)[]){
    const address=new Uint8Array(22)
    address[9]=addressKinds[kind].code
    for(const field of addressSegments(address)){
      const steps=addressSteps(kind,field)
      steps.forEach(marked)
      const lines=marked(steps.find(s=>s.id==='pack')!)
      const words=['self.height','self.index','address_type','word1','word2','word3']
      const edges=[0,1,9,10,14,18,22]
      words.forEach((word,i)=>assert.equal(lines.includes(word),field.end>edges[i]&&field.start<edges[i+1],kind+' '+field.field+' '+word))
    }
  }
})

test('a supplied signature never teaches the verifier to derive a secret',()=>{
  for(const sf of [true,false]){
    const sign=processSteps(sf,false,'R'),read=processSteps(sf,true,'R')
    assert.match(marked(sign[0]),/hmac_sha256/)
    assert.match(marked(read[0]),/R = signature\[/)
    assert.ok(read.every(s=>!marked(s).includes('sk_prf')))
    for(const signing of [true,false]){
      for(const at of ['R','bound','digest'] as const)processSteps(sf,!signing,at).forEach(marked)
      const fields=sf?{height:1,R:1,index:1,wots:33,auth:3}:{tag:1,R:1,fors:140,hypertree:220}
      for(const [field,count] of Object.entries(fields)){
        for(let i=0;i<count;i++)signatureSteps(sf,!signing,field as Parameters<typeof signatureSteps>[2],i).forEach(marked)
      }
      tipSteps(!sf,signing).forEach(marked)
    }
    assert.match(marked(chainSteps(!sf,0,0,false)[0]),/PRF\(/)
    assert.match(marked(chainSteps(!sf,0,0,true)[0]),/signature\[/)
    assert.match(marked(chainSteps(!sf,1,4)[0]),/node = F\(/)
  }
  assert.match(marked(keySteps('public','sf_root',true)[0]),/shrincs_pubkey\[32:48\]/)
  assert.match(marked(counterSteps(7,false)[0]),/return \(0,/)
  assert.match(marked(counterSteps(6,false)[0]),/return \(1,/)
  assert.match(marked(counterSteps(7)[0]),/return \(state_ctr,/)
  for(const n of [null,8])assert.match(marked(counterSteps(n)[0]),/return None/)
})
