import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { exampleSelection, exampleUrl } from '../src/exampleRoute.ts'
import { createStatefulExample, hex } from '../src/wots.ts'
import { createFxmssExamples, keySlot } from '../src/fxmss.ts'
import { fxSketch } from '../src/fxSketch.ts'
import { keyLayout, publicKeyFields } from '../src/generationPlan.ts'
import { callAt, evaluate, start, type Location } from '../src/hashLesson.ts'
import { locate } from '../src/addressNavigation.ts'
import { nextHash, pathHeight } from '../src/addressFlow.ts'
import { loadHypertree } from '../src/hyperPath.ts'
import { signingSamples, signingHref, signingLocation } from '../src/signing.ts'
import { signFormula } from '../src/signingEquations.ts'
import { verificationExamples, receivedSignature } from '../src/verification.ts'
import { verifyExample } from '../src/walkthrough.ts'
import { verificationHref, verificationLocation } from '../src/VerificationNavigation.ts'
import { verificationData, verificationPlan } from '../src/verificationFlow.ts'
import { verifyFormula } from '../src/verificationEquations.ts'

// SHA-256 of the complete reference signatures, in state counter order 0–7
// then None. Generated independently with the bundled BIP Python reference,
// seed 00..1f || zeros(16), structures 0103 / 0007, "Pay Bob 5 sats", ctx=b'',
// opt_rand=None. Keeping the hashes avoids storing 16 more signatures.
const reference={
  balanced: {
    pk:'000000000000000000000000000000001d635d2a1d62252684e1b21dd3768137598d5c683766b6c209faaf5ca6f6fc96',
    hashes:[
      '4ee818d3b7161a30243fd029ed3a1ebf2385dc098586cbadef6d5142bc0d8ccd',
      'd5a74076f24f9b4e0bc8339612126c51623dc5b1d935b4d6129e216669dc4244',
      'eb41e5da11daab6f44a2d590737d03d33b4f282cdf31d0000f5f1228d6df899a',
      'a2792f679c39d9c34b54e6b7bf80881efb1e37200e3ae2d017df3d2846d1344a',
      '65d12614332f079d1fec14f361ee209aebc6021428fcee6c0510f15070e669f4',
      '3b0398139df8309b635fd80b6dc46146561c7331a10dfa3bae845cb840923b19',
      'ec8c45bc6e19945026bace280cc7a1b8d76c6e9f15f9e6d79787f5829959ab7c',
      'a9c67d208f25988d4a2954ea9707db728baa53293520387b88c7c27a9a6258cc',
      'b81b9682b709de3df994938055b17e0f1f4e5dcb30abf3d665d5751440b3f44a',
    ],
  },
  unbalanced: {
    pk:'000000000000000000000000000000001d635d2a1d62252684e1b21dd376813785936c54f19866cc0e4c06f2c8643976',
    hashes:[
      'f6ba3dca0b068afdd4276a4e80ad6bc23a8123b8f51c6f213b2ead9c267d6563',
      '8d7391341c81a6cb8370e0fa96800de4a1dcc8d2f15998689dbc3853a4d852b5',
      '304bf99b129b208feac819fe05d054958e970cdc53b8b4c5ea187c8088500573',
      '94e45895e9c3edb0a67e9ede75a8962934a6d72fa6d334856d4ce0a911d88987',
      '8e6df7d81f4adb158bdf68808b44f7e76ad5dba77e946b8c759604aa6e08dcbd',
      '7c3af7a11e020bd32070ca48a44828f4b29550842a7128cd1919711c1e0a93f8',
      'b9b343c2de66a448b01236c97a8e6a3e9d6b68dd2bf15c823d52570ab9ac187b',
      '537efbdfb1060bb0bd900bd18c15e04de3ad4fc97b2e8b90d15a82876f906357',
      '2b1f6bbbb17ecf21a119e28d34c31647293c7439b2d90b038c444eb7a842acff',
    ],
  },
}

const {example,chains}=await createStatefulExample()
const trees=await createFxmssExamples(example,chains)
const sha=(sig:Uint8Array)=>createHash('sha256').update(sig).digest('hex')

for(const shape of ['balanced','unbalanced'] as const) {
  const tree=trees[shape]
  const layout=keyLayout(tree)
  const samples=await signingSamples(tree,loadHypertree(tree))
  const verify=verificationExamples(tree)

  test(shape+' • all nine signatures agree with the BIP and reconstruct the roots',async()=>{
    assert.equal(layout.public.hex,reference[shape].pk)
    assert.deepEqual([...samples.stateful,samples.stateless].map(s=>sha(s.bytes)),reference[shape].hashes)
    const sl=samples.stateless
    assert.equal(sl.inputs.bound,'0000'+tree.root.digest+sl.inputs.message)
    assert.equal(sl.inputs.digest,sl.data.original.digest)
    assert.equal(sl.data.keys.at(-1)!.publicKey,hex(sl.data.original.proof.layers.at(-1)!.path[0]))
    for (const signer of samples.stateful) {
      const {slot,proof,inputs,bytes,chains}=signer
      assert.equal(chains,proof.chains)
      assert.equal(chains.digest,inputs.digest)
      assert.equal(chains.publicKey,proof.leaf.digest)
      const {stateful,stateless}=await verify(slot,'none')
      assert.equal(stateful.valid,true)
      assert.equal(stateless.valid,true)
      assert.equal(stateful.digest,inputs.digest)
      assert.equal(stateful.proof.root,tree.root.digest)
      // Verification has only the public key and signature, without a
      // counter or a secret-key structure field.
      const received=await verifyExample(publicKeyFields(tree),bytes,'none')
      assert.equal(received.valid,true)
      assert.equal(received.proof.root,stateful.proof.root)
      assert.deepEqual(receivedSignature(stateful).bytes,bytes)
      assert.deepEqual(receivedSignature(stateless).bytes,sl.bytes)
      assert.ok(stateful.proof.kind==='stateful'&&stateful.proof.chains)
      assert.equal(stateful.proof.slot,slot)
      assert.equal(stateful.proof.chains.keyIndex,proof.leaf.index)
      assert.deepEqual(stateful.proof.hashes,proof.hashes)
      assert.deepEqual(stateful.proof.positions,chains.rows.map(r=>r.start))
      for(const edit of ['message','signature'] as const){
        const changed=await verify(slot,edit)
        assert.equal(changed.stateful.valid,false)
        assert.equal(changed.stateless.valid,false)
      }
    }
  })

  test(shape+' • the diagram, equations, packet targets and address links agree at every level',async()=>{
    for(const sample of samples.stateful) {
      const {slot,proof}=sample
      const sketch=fxSketch(shape,slot)
      assert.equal(keySlot(shape,proof.leaf.depth,proof.leaf.index),slot)
      const trace=(await verify(slot,'none')).stateful
      const data=verificationData(tree,trace)
      const levels=verificationPlan(trace).filter(s=>s.focus==='second')
      assert.equal(levels.length,proof.siblings.length)
      assert.equal(sketch.depth,proof.siblings.length)
      const leaf:Location={...start,slot,shape,node:'tips'}
      assert.equal(pathHeight(leaf),proof.siblings.length)
      for (const node of ['chain','tips','grind'] as const) {
        const at:Location={...leaf,node,scene:node==='grind'?'message-sf':'wots-c'}
        const original=callAt(samples,at)
        const found=locate(samples,original.terms[2].bytes)
        assert.ok(found.matched)
        assert.equal(found.at.slot,slot)
        assert.equal(callAt(samples,found.at).result,original.result)
      }
      let current=leaf
      for(const [i,sibling] of proof.siblings.entries()){
        const target=sketch.siblings[i]
        assert.deepEqual([target.depth,target.index,target.sibling],[sibling.depth,sibling.index,i])
        const link=nextHash(samples,current)!
        assert.equal(link.operand,3+(proof.path[i].index&1))
        current=link.to
        const call=callAt(samples,current)
        assert.equal(call.result,proof.hashes[i+1])
        assert.equal((await evaluate(call)).slice(0,32),call.result)
        const found=locate(samples,call.terms[2].bytes,slot)
        assert.ok(found.matched)
        assert.deepEqual([found.at.slot,found.at.height],[slot,i+1])
        const args={focus:'second' as const,first:1,second:i}
        const sign=signFormula({...args,sample,counter:slot,secret:layout.secret})
        assert.equal(sign.values[0].bytes,sibling.digest)
        const read=verifyFormula({...args,data})
        assert.ok(read.values.some(t=>t.bytes===call.result))
        const href=signingHref(slot,'fxmss',i)
        assert.equal(signingLocation(href,shape)?.value,i)
        const route={slot,path:'stateful',edit:'signature',view:'fxmss',value:i} as const
        assert.deepEqual(verificationLocation(verificationHref(route),shape),route)
      }
      assert.equal(nextHash(samples,current),undefined)
      assert.equal(signingLocation(signingHref(slot,'fxmss',sketch.depth),shape),undefined)
    }
  })
}

test('shareable links keep shape and signing order across pages, including the old FXMSS route',()=>{
  const base='http://127.0.0.1:5173/'
  const selected={shape:'unbalanced',slot:6} as const
  assert.deepEqual(exampleSelection(new URL(base+'#fxmss/6/unbalanced')),selected)
  for(const hash of ['#key-generation','#adrs','#wots-tw','#fxmss/0','#wots-c/0','#signing/0',
    '#verification/0/signature/fxmss/value/6','#signing/stateless','#verification/stateless','#adrs/message/0/digest']){
    const url=exampleUrl(new URL(base+hash),selected)
    assert.deepEqual(exampleSelection(url),selected)
  }
  assert.equal(exampleSelection(new URL(base+'?leaf=6#signing')).slot,0)
  assert.equal(exampleSelection(new URL(base+'?leaf=6#verification/message')).slot,0)
  assert.equal(exampleSelection(new URL(base+'?leaf=9#key-generation')).slot,0)
})
