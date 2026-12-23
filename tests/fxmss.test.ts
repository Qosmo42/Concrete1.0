import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { advanceFx, changedProof, createFxmssExamples, initialFxState, rebuildFxmss } from '../src/fxmss.ts'
import { buildFrame, generationPlan, keyLayout, keyStages, keyStep, keyTrace, publicKeyFields } from '../src/generationPlan.ts'
import { forsRootInputs, HYPER_BYTES, LAYER_BYTES, layerPair, loadHypertree, pathLayout, routeDigits } from '../src/hyperPath.ts'
import { rootPath, rootDiagram, parentHash } from '../src/rootPath.ts'
import { traceExample } from '../src/walkthrough.ts'
import { buildTopTree, buildTwKey, topInput, topSteps } from '../src/xmss.ts'
import { pathMilestones, keyTimeline, longestChain, pairAt, progressAt, roundAt, SUM, timeline } from '../src/proofSteps.ts'
import { createTwChains, generateTwChains, digitAt, inspectOperation, signatureOffset, tipInputs, twPositions } from '../src/wotsTw.ts'
import { signatureLayout } from '../src/signatureLayout.ts'
import { chainColumns, chainRows, moveChainCell, positionAtX } from '../src/chainLayout.ts'
import { frameCenter, proofPhases, seekFrame } from '../src/proofPhases.ts'
import { addressSegments, chainOperation, chainPositions, createStatefulExample, hashInput } from '../src/wots.ts'

const { example, chains } = await createStatefulExample()
const { balanced, unbalanced } = await createFxmssExamples(example, chains)

test('both signature examples recover the corresponding root of the same key', async () => {
  const [, stateless, stateful] = publicKeyFields(balanced)
  for (const path of ['stateful', 'stateless'] as const) {
    const sample = await traceExample(balanced, path)
    assert.equal(sample.message, 'Pay Bob 5 sats')
    assert.equal(sample.sig.length, path === 'stateful' ? 580 : 5777)
    assert.equal(sample.proof.kind, path)
    assert.equal(sample.proof.root, path === 'stateful' ? stateful.value : stateless.value)
    assert.equal(sample.valid, true)
  }
})

test('the displayed hypertree path signs the preceding root at all five layers', async () => {
  const {proof} = await traceExample(balanced,'stateless')
  assert.equal(proof.kind, 'stateless')
  assert.equal(proof.layers.length, 5)
  for (const [layer,step] of proof.layers.entries()) {
    assert.equal(step.signed, layer ? proof.layers[layer-1].root : proof.leaf)
    if (layer) assert.equal(step.tree * 512 + step.key, proof.layers[layer-1].tree)
    assert.equal(step.siblings.length, 9)
    assert.equal(step.tips.length, 35)
    assert.equal(step.path.length, 10)
    assert.equal(Buffer.from(step.path[9]).toString('hex'), step.root)
    for (const [i,sibling] of step.siblings.entries()) {
      const header = Buffer.alloc(86)
      header[64] = layer
      header.writeBigUInt64BE(BigInt(step.tree),65)
      header[73] = 2
      header.writeUInt32BE(i+1,78)
      header.writeUInt32BE(step.key >> (i+1),82)
      const pair = [step.path[i],sibling]
      if ((step.key >> i) % 2) pair.reverse()
      const parent = createHash('sha256').update(Buffer.concat([header,...pair])).digest().subarray(0,16)
      assert.deepEqual(Buffer.from(step.path[i+1]), parent)
      const shown = layerPair(step,layer,i+1)
      assert.equal(shown.result, parent.toString('hex'))
      assert.deepEqual(Buffer.concat(shown.parts),Buffer.concat([header,...pair]))
      assert.equal(shown.left,Buffer.from(pair[0]).toString('hex'))
      assert.equal(shown.right,Buffer.from(pair[1]).toString('hex'))
    }
  }
  assert.equal(proof.layers[4].root,publicKeyFields(balanced)[1].value)
})

test('zooming into a layer uses the actual signature, addressed WOTS-TW chains and FORS input', async () => {
  const {original,changed,keys} = await loadHypertree(balanced)
  const {proof,sig} = original
  const fors = forsRootInputs(proof)
  const digest = (parts:Uint8Array[])=>createHash('sha256').update(Buffer.concat(parts)).digest('hex').slice(0,32)
  assert.equal(digest(fors),proof.leaf)
  assert.deepEqual(addressSegments(fors[1]).map(s=>s.field),['Layer','Tree','Type','Key','Padding'])
  assert.equal(fors[1][9],4)
  assert.equal(HYPER_BYTES,3520)
  assert.equal(LAYER_BYTES,704)
  const route = routeDigits(proof.layers[0].tree,proof.layers[0].key)
  for (const [layer,step] of proof.layers.entries()) {
    const key = keys[layer]
    assert.deepEqual([route[layer].tree,route[layer].key],[step.tree,step.key])
    assert.equal(key.message,step.signed)
    assert.equal(key.publicKey,Buffer.from(step.path[0]).toString('hex'))
    assert.equal(digest(tipInputs(key)),key.publicKey)
    const offset:number = sig.length-HYPER_BYTES+LAYER_BYTES*layer
    assert.deepEqual(Buffer.concat([...step.values,...step.siblings]),Buffer.from(sig.slice(offset,offset+704)))
    for (const [i,row] of key.rows.entries()) {
      assert.equal(row.start,step.digits[i])
      assert.deepEqual(row.tip,step.tips[i])
      for (const j of [0,1,15]) {
        const {parts} = inspectOperation(key,i,j)
        const address = Buffer.from(parts[1])
        assert.equal(address[0],layer)
        assert.equal(Number(address.readBigUInt64BE(1)),step.tree)
        assert.equal(address[9],j===0 ? 5 : 0)
        assert.equal(address.readUInt32BE(10),step.key)
        assert.equal(address.readUInt32BE(14),i)
        assert.equal(address.readUInt32BE(18),Math.max(0,j-1))
        assert.equal(digest(parts),row.hashes[j].slice(0,32))
      }
    }
  }
  assert.equal(changed.valid,false)
  assert.equal(original.expected,changed.expected)
  assert.deepEqual(changed.sig.slice(0,-1),sig.slice(0,-1))
  assert.equal(changed.sig.at(-1)! ^ sig.at(-1)!,1)
  assert.deepEqual(changed.proof.layers[4].path.slice(0,9),proof.layers[4].path.slice(0,9))
  assert.notEqual(changed.proof.root,proof.root)
})

test('all 45 index bits survive the five successive base-512 splits', () => {
  for (const tree of [0,1,511,512,2**32,2**36-1]) {
    for (const leaf of [0,1,511]) {
      const route = routeDigits(tree,leaf)
      assert.equal(route[4].tree,0)
      const word = route.map(r=>r.bits).reverse().join('')
      assert.equal(word.length,45)
      assert.equal(parseInt(word,2),tree*512+leaf)
    }
  }
  for (const [tree,key] of [[-1,0],[2**36,0],[1,512],[0,-1],[0,1.5]]) {
    assert.throws(()=>routeDigits(tree,key),RangeError)
  }
})

test('every XMSS layout preserves left/right order and leaves space around sibling labels', () => {
  for (const width of [288,390,430,746]) {
    for (let leaf=0;leaf<512;leaf++) {
      const positions = pathLayout(leaf,width,390)
      assert.equal(positions.length,10)
      assert.equal(positions[9].siblingX,null)
      for (let h=0;h<9;h++) {
        const {x,y,siblingX} = positions[h]
        const sibling = siblingX!
        assert.equal(sibling<x,!!((leaf >> h) & 1))
        assert.ok(y>positions[h+1].y)
        assert.ok(Math.min(x,sibling)>=41.9 && Math.max(x,sibling)<=width-41.9)
        assert.ok(Math.abs(x-sibling)>30)
      }
    }
  }
})

test('one-bit changes to the message or last sibling fail at the expected check', async () => {
  for (const path of ['stateful', 'stateless'] as const) {
    const original = await traceExample(balanced, path)
    const message = await traceExample(balanced, path, 'message')
    const signature = await traceExample(balanced, path, 'signature')
    assert.equal(message.valid, false)
    assert.deepEqual(message.sig, original.sig)
    assert.notEqual(message.digest, original.digest)
    if (message.proof.kind === 'stateful') {
      assert.equal(message.proof.sum, 253)
      assert.equal(message.proof.root, null)
    } else {
      assert.equal(message.proof.layers.length, 5)
      assert.notEqual(message.proof.root, original.expected)
    }
    assert.equal(signature.valid, false)
    assert.equal(signature.digest, original.digest)
    assert.equal(signature.proof.leaf, original.proof.leaf)
    assert.ok(signature.proof.root)
    assert.notEqual(signature.proof.root, original.expected)
  }
})

test('the three build timelines put their root after the last pair', () => {
  for (const [plan,depth] of [[generationPlan(balanced).steps,3],[generationPlan(unbalanced).steps,7],[topSteps,9]] as const) {
    assert.equal(buildFrame(plan,'seeds'),0)
    assert.equal(buildFrame(plan,'leaves'),17)
    assert.equal(buildFrame(plan,'root'),17+depth)
  }
})

test('the seed and two tree settings give the exact secret and public key layouts', () => {
  const both = [keyLayout(balanced),keyLayout(unbalanced)]
  for (const [i, { seed,secret,public:published }] of both.entries()) {
    const sk = Buffer.from(secret.hex,'hex')
    const pk = Buffer.from(published.hex,'hex')
    const root = i ? unbalanced.root.digest : balanced.root.digest
    assert.deepEqual([seed.bytes,sk.length,pk.length],[48,82,48])
    assert.equal(seed.hex,'000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f'+'00'.repeat(16))
    assert.equal(sk.subarray(0,48).toString('hex'),seed.hex)
    assert.equal(sk.subarray(64,66).toString('hex'),i ? '0007' : '0103')
    assert.equal(sk.subarray(66).toString('hex'),root)
    assert.deepEqual(pk,Buffer.concat([sk.subarray(32,64),sk.subarray(66)]))
    for (const row of [seed,secret,published]) {
      assert.equal(row.hex.length,2*row.bytes)
      for (const part of row.parts) {
        assert.equal(row.hex.slice(part.start*2,part.end*2),part.value)
      }
    }
  }
  assert.deepEqual(both[0].secret.parts.slice(0,4),both[1].secret.parts.slice(0,4))
  assert.deepEqual(both[0].public.parts.slice(0,2),both[1].public.parts.slice(0,2))
  assert.notEqual(both[0].public.parts[2].value,both[1].public.parts[2].value)
})

test('key generation separates seed inputs, stored fields and the public copy', () => {
  for (const tree of [balanced,unbalanced]) {
    const layout=keyLayout(tree)
    const names=layout.secret.parts.map(f=>f.name)
    const inputs=names.slice(0,3).concat('sf_structure')
    const trace=(focus:Parameters<typeof keyTrace>[1])=>keyTrace(layout,focus)

    for(const field of layout.seed.parts){
      const path=trace(field.name)
      assert.deepEqual([path.top,path.fx],field.name==='sk_prf'?[false,false]:[true,true])
      assert.deepEqual(inputs.filter(path.input),[field.name])
      assert.deepEqual(names.filter(path.copy),[field.name])
    }
    assert.deepEqual(inputs.filter(trace('sl_root').input),['sk_seed','pk_seed'])
    assert.deepEqual(inputs.filter(trace('sf_root').input),['sk_seed','pk_seed','sf_structure'])
    assert.deepEqual(names.filter(trace('public').copy),['pk_seed','sl_root','sf_root'])
    assert.deepEqual(names.filter(trace('secret').copy),names)
    assert.deepEqual(names.filter(trace('seed').copy),['sk_seed','sk_prf','pk_seed'])

    const settings=trace('sf_structure')
    const other=keyLayout(tree===balanced?unbalanced:balanced)
    const changed=layout.secret.parts.filter((p,i)=>p.value!==other.secret.parts[i].value)
    assert.deepEqual([settings.top,settings.fx],[false,true])
    assert.deepEqual(inputs.filter(settings.input),['sf_structure'])
    assert.deepEqual(names.filter(settings.copy),changed.map(p=>p.name))
  }
})

test('each key field leads to its own generation step', () => {
  keyStages.forEach((stage,i)=>assert.equal(keyStep(stage),i))
  for(const field of ['sk_seed','sk_prf','pk_seed','sf_structure'] as const)
    assert.equal(keyStages[keyStep(field)],'seed')
})

test('key generation builds each parent after both children and ends at the proof root', () => {
  for (const tree of [balanced, unbalanced]) {
    const { steps, readyAt, parents } = generationPlan(tree)
    assert.equal(steps.tips - steps.first, 15)
    assert.deepEqual(tree.proofs.map(p => readyAt(p.leaf)), Array(8).fill(steps.leaf))
    assert.equal(parents.length, 7)
    for (const { node, left, right, frame } of parents) {
      assert.equal(frame, Math.max(readyAt(left), readyAt(right)) + 1)
      assert.equal(left.index, 2 * node.index)
      assert.equal(right.index, 2 * node.index + 1)
    }
    assert.equal(readyAt(tree.root), steps.end)
    assert.equal(progressAt(steps.end, steps).comparing, false)
    const fields = publicKeyFields(tree)
    assert.deepEqual(fields.map(f => f.name), ['pk_seed', 'sl_root', 'sf_root'])
    assert.equal(fields.map(f => f.value).join('').length, 48 * 2)
    assert.equal(fields[2].value, tree.root.digest)
  }
  assert.deepEqual(publicKeyFields(balanced).slice(0,2), publicKeyFields(unbalanced).slice(0,2))
})

test('all 512 WOTS-TW leaves and nine XMSS levels match independent SHA-256 calculations', async () => {
  const levels = await buildTopTree()
  const [block,,seed] = hashInput.prf(chains[0], 0)
  const prefix = Buffer.alloc(64 + 22)
  prefix.set(block)
  prefix[64] = 4 // top layer, tree address zero
  function hash(type: number, key: number, chain: number, step: number, input: Uint8Array) {
    prefix[73] = type
    prefix.writeUInt32BE(key, 74)
    prefix.writeUInt32BE(chain, 78)
    prefix.writeUInt32BE(step, 82)
    return createHash('sha256').update(prefix).update(input).digest().subarray(0,16)
  }
  let row = Array.from({length:512}, (_,key) => {
    const tips = Array.from({length:35}, (_,i) => {
      let value = hash(5, key, i, 0, seed)
      for (let j = 0; j < 15; j++) value = hash(0, key, i, j, value)
      return value
    })
    return hash(1, key, 0, 0, Buffer.concat(tips))
  })
  assert.deepEqual(levels[0].map(n => Buffer.from(n)), row)
  for (let height = 1; height <= 9; height++) {
    row = Array.from({length:row.length/2}, (_,i) =>
      hash(2, 0, height, i, Buffer.concat([row[2*i],row[2*i+1]])))
    assert.deepEqual(levels[height].map(n => Buffer.from(n)), row)
  }
  assert.equal(row[0].toString('hex'), publicKeyFields(balanced)[1].value)
  // Check the inputs exposed by the diagram against every independently
  // calculated node. Both sides of a pair must resolve to the same parent.
  for(let slot=0;slot<512;slot++){
    const path=rootPath(balanced,true,slot)
    assert.equal(parentHash(path,1),undefined)
    for(let i=1;i<=path.depth;i++){
      const shown=parentHash(path,i,levels)!
      const index=slot>>i
      assert.equal(shown.height,i)
      assert.equal(shown.index,index)
      assert.deepEqual(shown.parts,topInput.pair(i,index,levels[i-1][2*index],levels[i-1][2*index+1]))
      assert.equal(shown.result,Buffer.from(levels[i][index]).toString('hex'))
    }
  }
})

test('the expanded XMSS path covers the whole tree and keeps every selected parent visible', () => {
  for(let slot=0;slot<512;slot++){
    const path=rootPath(balanced,true,slot)
    const nodes=rootDiagram(path)
    assert.equal(path.steps.end-path.steps.leaf,9)
    assert.equal(path.chains,35)
    assert.deepEqual(nodes.filter(n=>n.active).map(n=>[n.depth,n.index]),
      Array.from({length:10},(_,i)=>[9-i,slot>>i]))
    // The visible pair and all the folded branches partition the 512
    // leaves in order, with no gaps, even across 63/64 and 255/256.
    let start=0
    for(const node of nodes){
      assert.ok(node.x>=0 && node.x<=1 && node.y>0 && node.y<1)
      if(node.children){
        const [left,right]=node.children
        assert.ok(left.y<node.y && right.y>node.y)
        assert.ok(left.x<node.x && right.x<node.x)
        assert.equal(node.active,left.active||right.active)
      }else{
        assert.equal(node.first,start)
        assert.equal(node.folded,node.slot===undefined)
        assert.ok(!node.active||node.slot===slot)
        start+=2**(9-node.depth)
      }
    }
    assert.equal(start,512)
    assert.deepEqual(nodes.filter(n=>n.slot!==undefined).map(n=>n.slot),[slot&~1,slot|1])
  }
})

test('FXMSS root diagrams use each actual leaf depth and the exact ordered inputs to H', () => {
  for(const tree of [balanced,unbalanced]){
    for(const proof of tree.proofs){
      const path=rootPath(tree,false,proof.slot)
      assert.equal(path.chains,32)
      assert.equal(path.steps.end-path.steps.leaf,proof.leaf.depth)
      const nodes=rootDiagram(path)
      assert.equal(nodes.length,15)
      assert.deepEqual(nodes.filter(n=>n.active).map(n=>[n.depth,n.index]),
        proof.path.map(n=>[n.depth,n.index]))
      assert.deepEqual(nodes.flatMap(n=>n.slot??[]).sort(),[0,1,2,3,4,5,6,7])
      for(let i=1;i<=path.depth;i++){
        const shown=parentHash(path,i)!
        const parent=proof.path[i]
        const [left,right]=tree.rows[parent.depth+1].slice(parent.index*2)
        assert.equal(shown.height,255-parent.depth)
        assert.equal(shown.index,parent.index)
        assert.equal(shown.result,parent.digest)
        assert.equal(Buffer.from(shown.parts[2]).toString('hex'),left.digest)
        assert.equal(Buffer.from(shown.parts[3]).toString('hex'),right.digest)
        assert.equal(createHash('sha256').update(Buffer.concat(shown.parts)).digest('hex').slice(0,32),shown.result)
      }
    }
  }
  assert.throws(()=>rootPath(balanced,true,512),RangeError)
  assert.throws(()=>rootPath(unbalanced,false,8),RangeError)
  assert.throws(()=>parentHash(rootPath(unbalanced,false,0),2),RangeError)
})

test('the final checksum chain uses the displayed address and 15 input steps', async () => {
  const {rows, tips, leaf} = await buildTwKey(511)
  const generated = await generateTwChains(511)
  assert.equal(generated.publicKey, Buffer.from(leaf).toString('hex'))
  assert.equal(generated.rows.length,35)
  assert.ok(generated.rows.every(row=>row.start===0 && row.values.length===16))
  assert.deepEqual(generated.rows.map(row=>row.tip),tips)
  assert.deepEqual(inspectOperation(generated,34,0).parts,topInput.start(511,34))
  assert.deepEqual(tipInputs(generated),topInput.leaf(511,tips))
  assert.equal(rows.length, 35)
  assert.equal(rows[34].length, 16)
  const parts = topInput.step(511,34,14,rows[34][14])
  assert.deepEqual(addressSegments(parts[1]).map(s => [s.field,s.hex]), [
    ['Layer','04'], ['Tree','0000000000000000'], ['Type','00'],
    ['Key','000001ff'], ['Chain','00000022'], ['Step','0000000e'],
  ])
  assert.equal(Buffer.from(tips[34]).toString('hex'), 'cffa1c60c29cb10d34078dba8419b8f3')
  assert.equal(Buffer.concat(tips).length, 560)
})

test('two shapes have eight slots in the draft’s signing order', () => {
  assert.equal(balanced.root.digest, example.root.digest)
  assert.deepEqual(balanced.proofs.map(p => p.leaf.digest), example.tree[0].map(n => n.digest))
  assert.deepEqual(unbalanced.proofs.map(({ leaf }) => [leaf.depth, leaf.index]), [
    [1, 1], [2, 1], [3, 1], [4, 1], [5, 1], [6, 1], [7, 1], [7, 0],
  ])
  assert.deepEqual(balanced.proofs.map(p => p.bytes), Array(8).fill(562))
  assert.deepEqual(unbalanced.proofs.map(p => p.bytes), [530, 546, 562, 578, 594, 610, 626, 626])
  assert.notEqual(balanced.root.digest, unbalanced.root.digest)
})

test('all 16 paths rebuild their root with the correct addressed hash and sibling order', async () => {
  for (const { proofs, root } of [balanced, unbalanced]) {
    for (const { leaf, siblings, path, rebuilt } of proofs) {
      let node = Buffer.from(leaf.digest, 'hex')
      assert.equal(siblings.length, leaf.depth)
      for (const [i, sibling] of siblings.entries()) {
        const { depth, index } = path[i + 1]
        const prefix = Buffer.alloc(64 + 22)
        prefix[64] = 255 - depth
        prefix.writeBigUInt64BE(BigInt(index), 65)
        prefix[73] = 18
        const mate = Buffer.from(sibling.digest, 'hex')
        const ordered = path[i].index % 2 === 0 ? [node, mate] : [mate, node]
        node = createHash('sha256').update(Buffer.concat([prefix, ...ordered])).digest().subarray(0, 16)
        assert.equal(node.toString('hex'), path[i + 1].digest)
      }
      assert.equal(rebuilt, root.digest)
      const altered = siblings.map(s => s.digest).with(0, '00'.repeat(16))
      assert.notEqual(await rebuildFxmss(leaf, altered), root.digest)
    }
  }
})

test('the counter experiment recomputes all positions without changing the supplied proof', async () => {
  const key = chains[5]
  const valid = await chainPositions(key, 172)
  assert.deepEqual(valid.positions, key.rows.map(row => row.start))
  assert.equal(valid.sum, 240)
  assert.equal((await chainPositions(key, 171)).sum, 235)
  assert.equal(key.counter, 172)
  await assert.rejects(chainPositions(key, 65536), RangeError)
})

test('one changed bit first affects the leaf or the parent that uses that sibling', async () => {
  for (const proof of [balanced.proofs[5], unbalanced.proofs[0], unbalanced.proofs[7]]) {
    const changed = await changedProof(proof, { kind: 'chain', index: 3 })
    const before = Buffer.from(proof.chains.rows[3].values[0], 'hex')
    before[0] ^= 1
    assert.equal(changed.chains.rows[3].values[0], before.toString('hex'))
    assert.equal(changed.originalByte ^ changed.changedByte, 1)
    assert.equal(changed.chains.rows[4], proof.chains.rows[4])
    assert.notEqual(changed.hashes[0], proof.leaf.digest)
    assert.notEqual(changed.hashes.at(-1), proof.rebuilt)
    for (const index of proof.siblings.keys()) {
      const edited = await changedProof(proof, {kind: 'sibling', index})
      assert.equal(edited.chains, proof.chains)
      assert.deepEqual(edited.hashes.slice(0, index+1), proof.hashes.slice(0, index+1))
      assert.notEqual(edited.hashes[index+1], proof.hashes[index+1])
      assert.notEqual(edited.hashes.at(-1), proof.rebuilt)
    }
    assert.deepEqual(proof.hashes, proof.path.map(node => node.digest))
  }
})

test('inspection cannot consume or reuse keys and the ninth message cannot use FXMSS', () => {
  let state = initialFxState
  for (let slot = 0; slot < 8; slot++) {
    state = advanceFx(state, { type: 'inspect', slot: 7 - slot })
    assert.equal(state.used, slot)
    state = advanceFx(state, { type: 'use' })
    assert.deepEqual(state, { used: slot + 1, selected: slot, inspecting: false })
  }
  assert.deepEqual(advanceFx(state, { type: 'use' }), state)
  const inspected = advanceFx(state, { type: 'inspect', slot: 0 })
  assert.deepEqual(advanceFx(inspected, { type: 'return' }), state)
  assert.deepEqual(advanceFx(inspected, { type: 'reset' }), initialFxState)
})

test('playback visits real rounds only, then every parent before the comparison', () => {
  for (const { proofs } of [balanced, unbalanced]) {
    for (const { chains, siblings } of proofs) {
      const steps = timeline(chains, siblings.length)
      const { tips, leaf, end } = steps
      assert.equal(progressAt(SUM, steps).rounds, 0)
      assert.equal(progressAt(tips, steps).level, -1)
      assert.equal(progressAt(leaf, steps).level, 0)
      assert.equal(progressAt(end-1, steps).comparing, false)
      assert.equal(progressAt(end-1, steps).level, siblings.length)
      assert.equal(progressAt(end, steps).comparing, true)
      assert.equal(progressAt(end, steps).level, siblings.length)
      const followed = longestChain(chains)
      let calls = 0
      for (let frame = SUM+1; frame < tips; frame++) {
        const { rounds } = progressAt(frame, steps)
        const active = chains.rows.filter(r => r.start + rounds <= 15)
        assert.ok(active.some(row => row.index === followed), 'the default row must show a hash in every round')
        for (const r of active) assert.equal(roundAt(chains, r.index, r.start + rounds), frame)
        calls += active.length
      }
      assert.equal(calls, 240)
    }
  }
  assert.equal(timeline(chains[1]).maxRounds, 14)
  assert.equal(timeline(chains[5]).end, timeline(chains[5]).leaf)
})

test('address selections cover exactly the bytes hashed by each operation', () => {
  const c = chains[5]
  function fields(bytes: Uint8Array) {
    const segments = addressSegments(bytes)
    assert.equal(segments.map(s => s.hex).join(''), Buffer.from(bytes).toString('hex'))
    return segments.map(s => [s.field, s.start, s.end, s.value])
  }
  const common = [['Height', 0, 1, '252'], ['Index', 1, 9, '5']]
  assert.deepEqual(fields(hashInput.prf(c, 31)[1]), [
    ...common, ['Type', 9, 10, '21'], ['Shape', 10, 11, '1'], ['Depth', 11, 12, '3'],
    ['Padding', 12, 14, '0'], ['Chain', 14, 18, '31'], ['Padding', 18, 22, '0'],
  ])
  assert.deepEqual(fields(hashInput.step(c, 3, 14, c.rows[3].tip)[1]), [
    ...common, ['Type', 9, 10, '16'], ['Padding', 10, 14, '0'], ['Chain', 14, 18, '3'], ['Step', 18, 22, '14'],
  ])
  assert.deepEqual(fields(hashInput.grind(c, c.counter)[1]), [...common, ['Type', 9, 10, '22']])
  assert.deepEqual(fields(hashInput.key(c, c.rows)[1]), [...common, ['Type', 9, 10, '17'], ['Padding', 10, 22, '0']])
  assert.deepEqual(fields(hashInput.parent(c.publicKey, chains[4].publicKey, 2, 2)[1]), [
    ['Height', 0, 1, '253'], ['Index', 1, 9, '2'], ['Type', 9, 10, '18'], ['Padding', 10, 22, '0'],
  ])
  const uneven = fields(hashInput.prf(unbalanced.proofs[0].chains, 2)[1])
  assert.deepEqual(uneven.slice(3, 5), [['Shape', 10, 11, '0'], ['Depth', 11, 12, '7']])
})

test('rehashing the byte fields in the inspector reproduces each visible result', async () => {
  const hash = (fields: Uint8Array[]) => createHash('sha256').update(Buffer.concat(fields)).digest('hex').slice(0,32)
  for (const proof of [balanced.proofs[5], unbalanced.proofs[0], unbalanced.proofs[7]]) {
    const c = proof.chains
    const grind = hashInput.grind(c, c.counter)
    assert.deepEqual(grind.map(part => part.length), [64, 10, 32, 8, 2])
    assert.equal(hash(grind), c.mapped)
    assert.deepEqual(Array.from(c.mapped, n => parseInt(n, 16)), c.rows.map(r => r.start))
    for (const row of c.rows) {
      for (let i = 1; i < row.values.length; i++) {
        const fields = hashInput.step(c, row.index, row.start + i - 1, Buffer.from(row.values[i-1], 'hex'))
        assert.equal(hash(fields), row.values[i])
      }
    }
    assert.equal(hash(hashInput.key(c, c.rows)), c.publicKey)
    const changed = await changedProof(proof, { kind:'sibling', index:0 })
    for (const [i, sibling] of changed.siblings.entries()) {
      const pair = pairAt(c, changed.hashes, changed.siblings, i + 1)
      assert.equal(pair.siblingFirst ? pair.left : pair.right, sibling)
      assert.equal(pair.parentIndex, proof.path[i+1].index)
      assert.equal(pair.depth, proof.path[i+1].depth)
      assert.equal(hash(hashInput.parent(pair.left, pair.right, pair.depth, pair.parentIndex)), pair.result)
    }
  }
})

test('key generation begins with all 32 PRF outputs and stops at the public key', () => {
  const { tips, leaf, end } = keyTimeline
  for (let frame = 0; frame <= 15; frame++) {
    const { rounds, level } = progressAt(frame, keyTimeline)
    assert.equal(rounds, frame)
    assert.ok(level < -1)
  }
  assert.deepEqual(progressAt(tips, keyTimeline), { rounds:15, level:-1, comparing:false })
  assert.equal(end, leaf)
  assert.deepEqual(progressAt(end, keyTimeline), { rounds:15, level:0, comparing:false })
})

test('position zero and all 15 steps agree with an independently encoded chain', () => {
  const demo = Buffer.from('000102030405060708090a0b0c0d0e0f', 'hex')
  for (const tree of [balanced, unbalanced]) {
    const isBalanced = tree === balanced
    for (const { chains, leaf } of tree.proofs) {
      const unique = new Set<string>()
      for (const row of chains.rows) {
        let input = demo
        for (let p = 0; p <= 15; p++) {
          const address = Buffer.alloc(22)
          address[0] = 255 - leaf.depth
          address.writeBigUInt64BE(BigInt(leaf.index), 1)
          address[9] = p === 0 ? 21 : 16
          if (p === 0) {
            address[10] = isBalanced ? 1 : 0
            address[11] = isBalanced ? 3 : 7
          } else address.writeUInt32BE(p - 1, 18)
          address.writeUInt32BE(row.index, 14)
          const bytes = Buffer.concat([Buffer.alloc(64), address, input])
          const { digest, parts } = chainOperation(chains, row.index, p)
          assert.deepEqual(Buffer.concat(parts), bytes)
          assert.equal(digest, createHash('sha256').update(bytes).digest('hex'))
          input = Buffer.from(digest.slice(0, 32), 'hex')
          if (p === 0) unique.add(input.toString('hex'))
          if (p >= row.start) assert.equal(input.toString('hex'), row.values[p - row.start])
        }
      }
      assert.equal(unique.size, 32)
    }
  }
})

test('the changed proof preserves key generation and uses the edited input from the boundary', async () => {
  const proof = balanced.proofs[5]
  for (const index of [2, 3, 15]) {
    const { chains } = await changedProof(proof, {kind:'chain', index})
    const { start } = chains.rows[index]
    const boundary = chainOperation(chains, index, start)
    assert.equal(boundary.changed, true)
    assert.equal(boundary.digest, chainOperation(proof.chains, index, start).digest)
    assert.notEqual(boundary.supplied, boundary.digest.slice(0, 32))
    if (start < 15) {
      const next = chainOperation(chains, index, start + 1)
      assert.equal(Buffer.from(next.parts[2]).toString('hex'), boundary.supplied)
      assert.equal(createHash('sha256').update(Buffer.concat(next.parts)).digest('hex'), next.digest)
    }
  }
})

test('the checksum uses three big-endian hex digits and changes across a carry', () => {
  assert.throws(() => twPositions(new Uint8Array(15)), RangeError)
  assert.deepEqual(twPositions(new Uint8Array(16)).checks, [1,14,0])
  assert.deepEqual(twPositions(new Uint8Array(16).fill(255)).checks, [0,0,0])
  const input = new Uint8Array(16).fill(0x77)
  const before = twPositions(input)
  assert.equal(before.sum, 224)
  assert.deepEqual(before.checks, [1,0,0])
  input[0] = 0x87
  const after = twPositions(input)
  assert.deepEqual(after.positions.slice(0,2), [8,7])
  assert.deepEqual(after.checks, [0,15,15])
  assert.equal(after.positions.findIndex((n,i) => n < before.positions[i]),32)
})

test('the WOTS-TW grid matches the signed layer, every addressed hash and all 560 signature bytes', async () => {
  const tw = await createTwChains()
  const {proof} = await traceExample(balanced, 'stateless')
  assert.equal(proof.kind, 'stateless')
  const layer = proof.layers[4]
  assert.equal(tw.leaf,107)
  assert.equal(tw.leaf,layer.key)
  assert.equal(tw.message,layer.signed)
  assert.equal(tw.checksum,211)
  assert.equal(tw.sum,269)
  assert.deepEqual(tw.rows.map(row => row.start),layer.digits)
  assert.equal(tw.rows.reduce((n,row) => n + row.values.length-1,0),240)
  const packet = signatureLayout(tw)
  assert.equal(packet.total,560)
  assert.deepEqual(packet.groups.map(g => g.bytes),[512,48])
  assert.equal(packet.fields.map(field => field.value).join(''),Buffer.concat(layer.values).toString('hex'))
  const steps = timeline(tw)
  assert.equal(steps.maxRounds,15)
  assert.equal(steps.end,steps.leaf)
  for (const row of tw.rows) {
    const i = row.index
    assert.equal(parseInt(digitAt(tw,i),16),row.start)
    assert.equal(row.hashes.length,16)
    assert.equal(signatureOffset(tw,i),packet.fields[i].start)
    assert.equal(row.values.length,16-row.start)
    assert.deepEqual(row.tip,layer.tips[i])
    let input: Buffer = Buffer.from('000102030405060708090a0b0c0d0e0f','hex')
    for (let p=0;p<16;p++) {
      const address = Buffer.alloc(22)
      address[0] = 4
      address[9] = p ? 0 : 5
      address.writeUInt32BE(layer.key,10)
      address.writeUInt32BE(i,14)
      address.writeUInt32BE(Math.max(0,p-1),18)
      const bytes = Buffer.concat([Buffer.alloc(64),address,input])
      const op = inspectOperation(tw,i,p)
      assert.deepEqual(Buffer.concat(op.parts),bytes)
      const digest = createHash('sha256').update(bytes).digest()
      assert.equal(op.digest,digest.toString('hex'))
      input = digest.subarray(0,16)
      if (p >= row.start) assert.equal(row.values[p-row.start],input.toString('hex'))
    }
  }
  const result = createHash('sha256').update(Buffer.concat(tipInputs(tw))).digest('hex').slice(0,32)
  assert.equal(tw.publicKey,result)
  assert.equal(result,Buffer.from(layer.path[0]).toString('hex'))
  assert.throws(() => inspectOperation(tw,35,0),RangeError)
  assert.throws(() => inspectOperation(tw,0,16),RangeError)
})

test('the short FXMSS player visits the same hashes as the full proof in both shapes', () => {
  for (const tree of [balanced, unbalanced]) {
    for (const {chains, siblings, bytes} of tree.proofs) {
      const full = timeline(chains,siblings.length)
      const path = timeline(chains,siblings.length,true)
      const {stops,locations,names} = pathMilestones(path)
      assert.equal(path.origin,full.leaf)
      assert.equal(full.origin,0)
      assert.equal(locations[0],0)
      assert.equal(locations.at(-1),100)
      assert.equal(names[0],'Leaf')
      assert.equal(names.at(-1),'Check')
      assert.equal(stops.length,siblings.length+2)
      stops.forEach((frame,i) => {
        assert.equal(frame,full.leaf+i)
        assert.deepEqual(progressAt(frame,path),progressAt(frame,full))
        if (i && i <= siblings.length) assert.equal(names[i],'S'+i)
      })
      const inputs = siblings.map(n => n.digest)
      const packet = signatureLayout(chains,inputs)
      assert.equal(packet.total,bytes)
      assert.equal(packet.fields[0].value,chains.counter.toString(16).padStart(4,'0'))
      assert.deepEqual(packet.fields.slice(33).map(f => f.value),inputs)
      assert.equal(packet.fields.at(-1)!.end,bytes)
      assert.equal(packet.fields[33].start,514)
      chains.rows.forEach(row => assert.equal(packet.fields[row.index+1].start,signatureOffset(chains,row.index)))
    }
  }
  const changed = signatureLayout(balanced.proofs[5].chains)
  assert.equal(changed.total,514)
  assert.deepEqual(changed.groups.map(g => g.bytes),[2,512])
})

test('the counter explorer stops at the first valid candidate for all teaching keys', async () => {
  for (const tree of [balanced,unbalanced]) {
    for (const {chains} of tree.proofs) {
      const trials = await Promise.all(Array.from({length:chains.counter+1},(_,i) => chainPositions(chains,i)))
      assert.equal(trials.findIndex(t => t.sum === 240),chains.counter)
      assert.equal(trials.at(-1)!.mapped,chains.mapped)
    }
  }
})

test('grid and formula navigation respect the signing and verification boundaries', () => {
  const rows = [{start:0}, {start:8}, {start:15}]
  const verify = (key:string, chain:number, position:number) => moveChainCell(key,{chain,position},rows,false)
  const sign = (key:string, chain:number, position:number) => moveChainCell(key,{chain,position},rows,true,true)
  assert.deepEqual(verify('ArrowDown',0,4), {chain:1,position:8})
  assert.deepEqual(verify('ArrowDown',1,9), {chain:2,position:15})
  assert.deepEqual(verify('ArrowLeft',1,8), {chain:1,position:8})
  assert.deepEqual(verify('Home',1,12), {chain:1,position:8})
  assert.deepEqual(verify('End',1,8), {chain:1,position:15})
  assert.deepEqual(sign('ArrowUp',2,12), {chain:1,position:8})
  assert.deepEqual(sign('ArrowRight',0,0), {chain:0,position:0})
  assert.deepEqual(sign('Home',1,8), {chain:1,position:0})
  assert.deepEqual(sign('End',1,3), {chain:1,position:8})
  assert.deepEqual(moveChainCell('End',{chain:0,position:4},rows,true), {chain:0,position:15})
  assert.equal(verify('Tab',1,8), undefined)
})

test('scrubbing stays in the available part of a row at phone and desktop widths', () => {
  for (const width of [285, 332, 394, 647, 680, 1024]) for (const key of [true,false]) {
    const { left, tipX } = chainColumns(width,key)
    for (let start = 0; start <= 15; start++) {
      assert.equal(positionAtX(left-50,left,tipX,start),start)
      assert.equal(positionAtX(tipX+50,left,tipX,start),15)
      for (let p = 0; p <= 15; p++) {
        const x = left + p * (tipX-left) / 15
        assert.equal(positionAtX(x,left,tipX,start),Math.max(start,p))
      }
    }
  }
})

test('the chapter track can seek every frame, including the last sibling and comparison', async () => {
  const tw = timeline(await createTwChains())
  const sequences = [tw,keyTimeline,...chains.map(key => timeline(key)),
    generationPlan(balanced).steps, generationPlan(unbalanced).steps]
  for (const {chains:key,siblings} of [...balanced.proofs,...unbalanced.proofs]) {
    sequences.push(timeline(key,siblings.length),timeline(key,siblings.length,true))
  }
  for (const steps of sequences) {
    const phases = proofPhases(steps,steps === tw)
    assert.equal(seekFrame(phases,0),steps.origin ?? 0)
    assert.equal(seekFrame(phases,100),steps.end)
    for (const p of phases) assert.ok(p.jump >= p.start && p.jump <= p.last)
    for (let frame = steps.origin ?? 0; frame <= steps.end; frame++) {
      const x = frameCenter(phases,frame)
      assert.equal(seekFrame(phases,x),frame)
      assert.equal(phases.filter(p => p.start <= frame && frame <= p.last).length,1)
    }
  }
  assert.equal(proofPhases(tw,true).find(p => p.label === 'Checksum')?.jump,SUM)
})

test('both tip fans align with the rows and the WOTS-TW checksum break', () => {
  for (const count of [32,35]) for (const height of [353,418,560,711]) {
    const { y, dy, divider, center } = chainRows(height,count)
    assert.equal(center,(height + 20) / 2)
    assert.equal(y(0),24 + dy/2)
    assert.ok(Math.abs(height - 4 - y(count-1) - dy/2) < 1e-8)
    for (let i = 1; i < count; i++) {
      const breakSize = i === 32 ? 21 : 0
      assert.ok(Math.abs(y(i) - y(i-1) - dy - breakSize) < 1e-8)
    }
    if (count === 35) assert.ok(Math.abs(divider - (y(31) + y(32)) / 2) < 1e-8)
  }
})

test('each compact playback label lands on the operation it names', async () => {
  const c = timeline(chains[0])
  const tw = timeline(await createTwChains())
  const path = timeline(chains[0],3)
  assert.deepEqual(proofPhases(c).map(p => p.jump), [2, c.first + 1, c.leaf])
  assert.deepEqual(proofPhases(tw,true).map(p => p.jump), [1, SUM, tw.first + 1, tw.leaf])
  assert.deepEqual(proofPhases(keyTimeline).map(p => p.jump), [0, 1, keyTimeline.leaf])
  assert.deepEqual(proofPhases(path).map(p => p.jump), [2, path.first + 1, path.leaf, path.end])
})
