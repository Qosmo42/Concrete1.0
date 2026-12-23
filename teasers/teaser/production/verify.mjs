// Run with Node 24. Check the story against the actual lesson, including both rendered states.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createStatefulExample } from '../../src/wots.ts'
import { createBalancedTree } from '../../src/fxmss.ts'
import { verificationExamples } from '../../src/verification.ts'

const {example,chains} = await createStatefulExample()
const load = verificationExamples(await createBalancedTree(example,chains))
const {stateful:original} = await load(0,'none')
const {stateful:edited} = await load(0,'signature')
const read = name => readFileSync(new URL(name,import.meta.url),'utf8')
const stage = read('./motion.h')
const changedBits = (a,b) => {
  assert.equal(a.length,b.length)
  return a.reduce((sum,x,i)=>sum+(x^b[i]).toString(2).replaceAll('0','').length,0)
}
assert.equal(original.valid,true)
assert.equal(edited.valid,false)
assert.equal(original.expected,edited.expected)
assert.equal(original.message,edited.message)
assert.equal(original.sig.length*8,4640)
assert.equal(original.sig.at(-1),0x1a)
assert.equal(edited.sig.at(-1),0x1b)
assert.equal(changedBits(original.sig,edited.sig),1)
for (const [trace,file,verdict] of [[original,'valid4','Valid'],[edited,'reject4','Invalid']]){
  const body = JSON.parse(read('../capture/'+file+'.json')).body
  assert.ok(body.includes(verdict+' signature'))
  assert.ok(body.includes(trace.proof.root.slice(0,8)))
  assert.ok(stage.includes('"'+trace.proof.root+'"'))
}
const root = trace => Buffer.from(trace.proof.root,'hex')
assert.equal(root(original).length*8,128)
assert.equal(changedBits(root(original),root(edited)),65)
console.log('Verified against stateful leaf 0. One of 4,640 signature bits flipped. 65 of 128 rebuilt root bits changed. Both captured verdicts match.')
