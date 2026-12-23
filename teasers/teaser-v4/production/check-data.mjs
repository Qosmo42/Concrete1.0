// Read the three renderer tables and compare them with the site's live examples.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {createStatefulExample, hex} from '../../src/wots.ts'
import {createFxmssExamples} from '../../src/fxmss.ts'
import {hyperExample} from '../../src/hyperPath.ts'
import {FORS_HEIGHT, FORS_COUNT} from '../../src/fors.ts'
import {TOP_LEAVES, XMSS_HEIGHT} from '../../src/xmss.ts'

const code=await readFile(new URL('motion.h',import.meta.url),'utf8')
const ints=name=>code.split('constexpr int '+name+'[')[1].split('{')[1].split('}')[0].split(',').map(Number)
const chosen=Number(code.match(/constexpr int chosenLeaf=(\d+)/)[1])
const {example,chains}=await createStatefulExample()
const {balanced,unbalanced}=await createFxmssExamples(example,chains)
assert.equal(unbalanced.proofs.length,8)
const {leaf,chains:key}=unbalanced.proofs[chosen]
assert.equal(leaf.depth,chosen+1)
assert.equal(leaf.index,1)
assert.equal(key.publicKey,leaf.digest)
assert.equal(key.rows.length,32)
assert.deepEqual(ints('starts'),key.rows.map(r=>r.start))
assert.equal(key.rows.reduce((v,r)=>v+15-r.start,0),240)
for (const r of key.rows) assert.equal(r.start+r.values.length,16)
console.log('Unbalanced FXMSS, slot '+chosen+' • 32 stripes • 240 steps • WOTS+C key matches the leaf')
const {proof,expected}=await hyperExample(balanced)
const forest=proof.forest
assert.equal(FORS_COUNT,10)
assert.equal(FORS_HEIGHT,13)
assert.deepEqual(ints('forsk'),forest.trees.map(b=>b.position))
assert.deepEqual(forest.trees.map(b=>hex(b.root)),proof.roots)
const hash=createHash('sha256').update(Buffer.concat(forest.parts)).digest('hex').slice(0,32)
assert.equal(hash,proof.leaf)
assert.equal(hash,hex(forest.publicKey))
console.log('FORS • 10 leaves • 13 levels per tree • ordered hash matches the FORS public key')
assert.equal(TOP_LEAVES,4*128)
assert.equal(XMSS_HEIGHT,9)
assert.equal(proof.layers.length,5)
assert.deepEqual(ints('slot'),proof.layers.map(l=>l.key))
proof.layers.forEach(({root,signed,siblings,path},i)=>{
  assert.equal(signed,i ? proof.layers[i-1].root : hash)
  assert.equal(siblings.length,9)
  assert.equal(hex(path.at(-1)),root)
})
assert.equal(proof.layers.at(-1).root,expected)
console.log('Hypertree • 5 signatures • every input and final stateless root match')
