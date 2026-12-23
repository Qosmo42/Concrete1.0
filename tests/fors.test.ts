import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import {
  buildForsNode, flipChoice, forestIndex, forsDigits, forsInputs, forsPair, recoverForest,
} from '../src/fors.ts'
import { forestLayout, forsPath } from '../src/forestLayout.ts'
import { createFxmssExamples } from '../src/fxmss.ts'
import { hyperExample } from '../src/hyperPath.ts'
import { changeForsBit, traceExample } from '../src/walkthrough.ts'
import { bitOwner, selectedRange, splitDigest } from '../src/digest.ts'
import { addressSegments, createStatefulExample, hex } from '../src/wots.ts'

const {example,chains}=await createStatefulExample()
const {balanced}=await createFxmssExamples(example,chains)
const sample=await hyperExample(balanced)
const original=sample.proof.forest

test('the selected bytes and bits match all fifteen real leaf choices, including an edited message',async()=>{
  const other=await traceExample(balanced,'stateless','message')
  for(const {proof,digest} of [sample,other]){
    assert.ok(proof.kind==='stateless')
    const bytes=Buffer.from(digest,'hex')
    const map=splitDigest(bytes)
    assert.equal(map.tree.value,bytes.readUIntBE(17,5)%2**36)
    assert.equal(map.leaf.value,bytes.readUInt16BE(22)%512)
    assert.deepEqual(map.leaves.map(p=>p.value),proof.positions)
    assert.deepEqual(map.layers.map(p=>[p.tree,p.value]),proof.layers.map(p=>[p.tree,p.key]))
    for(const range of [...map.leaves,...map.layers,map.tree]){
      assert.equal(range.bits,map.binary.slice(range.start,range.end))
    }
  }
})

test('each single-bit digest maps to exactly one leaf or an unused bit',()=>{
  for(let bit=0;bit<256;bit++){
    const digest=new Uint8Array(32)
    digest[bit>>3]=128>>(bit%8)
    const split=splitDigest(digest)
    const owner=bitOwner(bit)
    const layer=bit>=183&&bit<192?0:bit>=140&&bit<176?4-Math.floor((bit-140)/9):-1
    const actual=[...split.leaves,...split.layers].filter(r=>r.value!==0)
    if(bit>=130&&layer===-1){
      assert.equal(owner,undefined)
      assert.equal(actual.length,0)
      continue
    }
    assert.deepEqual(owner,bit<130?{kind:'fors',index:Math.floor(bit/13)}:{kind:'layer',index:layer})
    assert.ok(owner)
    const selected=selectedRange(split,owner)
    assert.equal(actual.length,1)
    assert.equal(actual[0],selected)
    assert.equal(selected.value,2**(selected.end-bit-1))
  }
  const ones=splitDigest(new Uint8Array(32).fill(255))
  assert.equal(ones.tree.value,2**36-1)
  assert.equal(ones.leaf.value,511)
  assert.throws(()=>splitDigest(new Uint8Array(24)),RangeError)
})

test('read 130 consecutive bits big-endian and ignore the last six',()=>{
  const bytes=new Uint8Array(17)
  for (let bit=0;bit<130;bit++) {
    const flipped=flipChoice(bytes,bit)
    assert.equal(flipped[bit>>3],2**(7-bit%8))
    const words=forsDigits(flipped)
    assert.equal(words.length,10)
    assert.equal(words.join(''),'0'.repeat(bit)+'1'+'0'.repeat(129-bit))
    assert.equal(parseInt(words[Math.floor(bit/13)],2),2**(12-bit%13))
    assert.deepEqual(flipChoice(flipped,bit),bytes)
  }
  bytes[16]=63
  assert.equal(forsDigits(bytes).join(''),'0'.repeat(130))
  assert.throws(()=>flipChoice(bytes,130),RangeError)
  assert.throws(()=>forsDigits(bytes.subarray(0,16)),RangeError)
})

// Rebuild the 86-byte prefixes independently using the public fixture.
// Each PRF input has a different type from the leaf it feeds.
function prefix(type:number,height:number,index:number) {
  const head=Buffer.alloc(86)
  head.writeBigUInt64BE(14388712444n,65)
  head[73]=type
  head.writeUInt32BE(285,74)
  head.writeUInt32BE(height,78)
  head.writeUInt32BE(index,82)
  return head
}
const digest=(...words:Uint8Array[])=>createHash('sha256').update(Buffer.concat(words)).digest().subarray(0,16)

test('the supplied secrets, all 130 ordered hashes and T_k agree with the fixed signature',async()=>{
  assert.deepEqual(original.trees.map(t=>t.position),[5765,4119,5079,7819,41,5487,4067,5116,2609,7042])
  const {sig}=sample
  assert.deepEqual(original.signature,sig.slice(17,2257))
  const at=forsInputs(original.address)
  const roots=original.trees.map((t,i)=>{
    const from=17+224*i
    assert.deepEqual(Buffer.concat([t.preimage,...t.siblings]),Buffer.from(sig.slice(from,from+224)))
    let index=i*8192+t.position
    const secret=digest(prefix(6,0,index),Uint8Array.from({length:16},(_,i)=>i))
    assert.deepEqual(secret,Buffer.from(t.preimage))
    assert.deepEqual(addressSegments(at.preimage(index)[1]).map(s=>s.field),['Layer','Tree','Type','Key','Padding','Index'])
    let current=digest(prefix(3,0,index),secret)
    assert.deepEqual(current,Buffer.from(t.path[0]))
    for(let h=1;h<=13;h++) {
      const sibling=sig.slice(from+16*h,from+16*(h+1))
      const pair=index%2?[sibling,current]:[current,sibling]
      index=Math.floor(index/2)
      const parts=[prefix(3,h,index),...pair]
      const shown=forsPair(t,h,original.address)
      assert.deepEqual(addressSegments(shown.parts[1]).map(s=>s.field),['Layer','Tree','Type','Key','Height','Index'])
      assert.deepEqual(Buffer.concat(shown.parts),Buffer.concat(parts))
      current=digest(...parts)
      assert.deepEqual(current,Buffer.from(t.path[h]))
    }
    assert.equal(index,i)
    assert.equal(hex(t.root),current.toString('hex'))
    return current
  })
  const pk=digest(prefix(4,0,0),...roots)
  assert.equal(pk.toString('hex'),'d742a36f6323c4f9e44fab3ade9bbaa4')
  assert.deepEqual(pk,Buffer.from(original.publicKey))
  assert.equal(hex(original.publicKey),sample.proof.layers[0].signed)
  await assert.rejects(recoverForest(original.digest,original.signature.slice(1),original.address),RangeError)
})

test('signer-side sibling details reconstruct the supplied leaf and internal subtrees',async()=>{
  for(const [tree,h] of [[9,0],[8,1],[2,4],[0,12]]) {
    const branch=original.trees[tree]
    const index=forestIndex(tree,branch.position,h)^1
    const node=await buildForsNode(original.address,h,index)
    assert.equal(node.digest,hex(branch.siblings[h]))
    assert.equal(node.inputs.length,h?4:3)
    assert.equal(node.digest,digest(...node.inputs).toString('hex'))
  }
  const controller=new AbortController()
  controller.abort()
  await assert.rejects(buildForsNode(original.address,12,1,controller.signal),{name:'AbortError'})
})

test('a digest edit changes exactly one FORS root and carries a different key through all five XMSS proofs',async()=>{
  for(const bit of [0,129]) {
    const changed=await changeForsBit(sample.sig,original,bit)
    const i=Math.floor(bit/13)
    assert.deepEqual(changed.forest.signature,original.signature)
    assert.deepEqual(changed.forest.address,original.address)
    assert.equal(changed.positions[i],i===0?1669:7043)
    assert.deepEqual(changed.roots.flatMap((root,j)=>root===sample.proof.roots[j]?[]:[j]),[i])
    assert.notEqual(changed.leaf,sample.proof.leaf)
    assert.equal(changed.leaf,changed.layers[0].signed)
    for (const [l,layer] of changed.layers.entries()) {
      assert.notEqual(layer.root,sample.proof.layers[l].root)
      assert.deepEqual(layer.siblings,sample.proof.layers[l].siblings)
    }
    assert.notEqual(changed.root,sample.expected)
  }
  assert.equal(sample.proof.root,sample.expected)
  assert.equal(original.trees[0].bits,'1011010000101')
})

test('both forest orientations and the close-up keep each fork on the side selected by the bit',()=>{
  for (const width of [288,352,640,650,1024]) {
    const layout=forestLayout({width,height:390})
    assert.equal(layout.sideways,width<650)
    for (const t of original.trees) {
      const {bounds,tip}=layout.column(t.number,t.position)
      assert.ok(tip.x>=bounds.left && tip.x<=bounds.left+bounds.width)
      assert.ok(tip.y>=bounds.top && tip.y<=bounds.top+bounds.height)
    }
  }
  for(const [width,height] of [[288,309],[350,321],[650,253],[1024,253],[1024,393]]) {
    const {hub,sideways,column}=forestLayout({width,height},true)
    const last=column(9,8191)
    assert.ok(last.bounds.top+last.bounds.height<=height)
    assert.ok(last.bounds.left+last.bounds.width<=width)
    if (sideways) {
      assert.ok(last.head.x<hub.x-21)
      assert.ok(last.bounds.height>=26)
    } else {
      assert.equal(hub.x,width/2)
      assert.ok(last.head.y>hub.y+30)
      assert.ok(last.tip.y-last.head.y>60)
    }
  }
  for(const [width,height,miniature] of [[245,390,false],[900,390,false],[104,34,true]] as const) {
    const inset=miniature ? 4 : 36
    for(let leaf=0;leaf<8192;leaf++) {
      const {nodes,radius}=forsPath(leaf,{width,height},miniature)
      assert.ok(nodes[0].y<=height-3 && nodes[13].y>=3)
      assert.equal(nodes[13].sibling,null)
      for(let h=0;h<13;h++) {
        const {x,y,sibling}=nodes[h]
        assert.equal(x>sibling!,!!((leaf>>h)&1))
        assert.ok(Math.abs((x+sibling!)/2-nodes[h+1].x)<1e-6)
        assert.ok(Math.abs(x-sibling!)>2*radius && y-nodes[h+1].y>=(miniature?2:24))
        assert.ok(sibling!>=inset && sibling!<=width-inset)
        assert.ok(x>=inset && x<=width-inset)
      }
    }
  }
})
