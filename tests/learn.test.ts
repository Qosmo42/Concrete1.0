import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { createBalancedTree } from '../src/fxmss.ts'
import { verificationExamples } from '../src/verification.ts'
import { createStatefulExample } from '../src/wots.ts'
import { decodeHex } from '../src/merkle.ts'
import { twPositions } from '../src/wotsTw.ts'
import { assignment, practiceHref, signingField } from '../src/learn/practice.ts'
import { questions } from '../src/learn/questions.ts'
import { bits, challenge, chapters, checksumView, difference, firstCell, openingChain, firstReview, lessonExamples,
  learnLocation, operationAt, lessonHref, lessons } from '../src/learn/course.ts'

const {example,chains}=await createStatefulExample()
const tree=await createBalancedTree(example,chains)
const data=await lessonExamples(tree,verificationExamples(tree))

test('Learn follows the original ten lessons in order',()=>{
  assert.deepEqual(lessons.map(item=>item.id),[
    'signatures','hashes','chains','one-time','trees','fxmss','state','stateless','shrincs','complete',
  ])
  assert.equal(lessonHref(0),'#learn')
  assert.deepEqual(learnLocation('#learn/unknown'),learnLocation('#learn'))
  for(const [index,chapter] of lessons.entries()){
    assert.deepEqual(learnLocation(lessonHref(index)),{index,chapter})
    assert.ok(!chapter.href.startsWith('#learn'))
  }
})

test('bookmarked examples still work without adding stops to the original sequence',()=>{
  assert.equal(chapters.length,16)
  for(const item of chapters){
    const {chapter,index}=learnLocation('#learn/'+item.id)
    assert.equal(chapter,item)
    assert.equal(lessons[index].id,'parent' in item?item.parent:item.id)
  }
  for(const [old,restored] of Object.entries({
    message:'signatures',fingerprint:'hashes','one-key':'chains',counter:'state',
    'other-path':'stateless','two-ways':'shrincs',
  }))assert.deepEqual(learnLocation('#learn/'+old),learnLocation('#learn/'+restored))
})

const defaults={
  review:firstReview,walk:{path:'stateful',changed:false},cell:firstCell,at:{tree:0,layer:null},
  which:0,slot:0,changed:false,counter:0,next:0
} as const

test('each chapter has a valid playground destination and the saved practice links still work',()=>{
  for(const chapter of chapters){
    const target=practiceHref(chapter,data,defaults)
    const task=assignment({chapter:chapter.id,target})
    assert.ok(task.action&&task.selector&&task.goal&&task.observation)
    if(chapter.id==='complete')continue
    const check=questions[chapter.id]
    assert.ok(check.ask&&check.options[check.answer]&&check.why)
    assert.notEqual(check.options[0],check.options[1])
  }
})

test('the two starts share their seeds and differ only in the chain number supplied to the PRF',()=>{
  assert.deepEqual(firstCell,{row:0,position:0})
  const first=operationAt(data,firstCell)
  const second=operationAt(data,{row:1,position:0})
  assert.ok(first.prf&&second.prf)
  assert.deepEqual(first.parts[0],second.parts[0])
  assert.deepEqual(first.parts[2],second.parts[2])
  assert.deepEqual(first.parts[1].with(17,1),second.parts[1])
  assert.notEqual(first.digest.slice(0,32),second.digest.slice(0,32))
  for(const row of [0,1]){
    for(let position=1;position<=4;position++){
      const previous=operationAt(data,{row,position:position-1})
      const next=operationAt(data,{row,position})
      assert.deepEqual(next.parts[2],decodeHex(previous.digest.slice(0,32)))
      assert.equal(next.parts[1][21],position-1)
    }
  }
})

test('practice opens the exact ADRS operation and asks for the same position on the other chain',()=>{
  const chapter=learnLocation('#learn/addresses').chapter
  for(const row of [0,1])for(let position=0;position<=4;position++){
    const target=practiceHref(chapter,data,{...defaults,cell:{row,position}})
    const address=decodeHex(target.split('/')[1])
    assert.equal(address.length,22)
    assert.equal(address[9],position===0?21:16)
    assert.equal(address[17],row)
    assert.equal(address[21],Math.max(0,position-1))
    assert.equal(assignment({chapter:'addresses',target}).action,'Chain '+(1-row)+', position '+position)
  }
})

test('counter practice reserves the next key and falls back if the count is lost or exhausted',()=>{
  const state=learnLocation('#learn/state').chapter
  for(const next of [0,2,7,8,null]){
    const target=practiceHref(state,data,{...defaults,next})
    const fallback=next===8||next===null
    const wanted=next===null?'/stateless':next===8?'/stateless/exhausted':next?'/'+next:''
    assert.equal(target,'#signing'+wanted+'/state')
    assert.equal(assignment({chapter:'state',target}).action,fallback?'Sign statelessly':'Save '+(next+1)+' first')
  }
})

test('the opening change flips a single bit of the amount digit and keeps the signature',()=>{
  const [a,b]=data.inputs
  assert.equal(a.message,'Pay Bob 5 sats')
  assert.equal(b.message,'Pay Bob 4 sats')
  assert.equal(Buffer.byteLength(a.message),14)
  assert.equal(a.amountBits,'00110101')
  assert.equal(b.amountBits,'00110100')
  assert.equal(difference(a.amountBits,b.amountBits),1)
  assert.equal(difference(bits(Buffer.from(a.message)),bits(Buffer.from(b.message))),1)
  assert.equal(difference(a.digest,b.digest),128)
  for(const {digest,message} of data.inputs){
    assert.equal(digest,bits(createHash('sha256').update(message).digest()))
  }
  assert.throws(()=>difference('0','00'),RangeError)
  for(const path of ['stateful','stateless'] as const){
    assert.equal(data.original[path].message,a.message)
    assert.equal(data.edited[path].message,b.message)
    assert.deepEqual(data.original[path].sig,data.edited[path].sig)
    assert.ok(data.original[path].valid)
    assert.equal(data.edited[path].valid,false)
  }
  const first=chapters[0]
  for(const changed of [false,true]){
    const target=practiceHref(first,data,{...defaults,changed})
    assert.equal(target,changed?'#verification/message':'#verification')
    assert.equal(assignment({chapter:first.id,target}).action,changed?'Restore':'Message')
  }
})

test('one-time signing distinguishes the calculated positions from the values Alice sends',()=>{
  const chapter=learnLocation('#learn/one-time').chapter
  const original=data.original.stateful.proof
  const edited=data.edited.stateful.proof
  assert.ok(original.kind==='stateful'&&edited.kind==='stateful')
  assert.equal(original.counter,edited.counter)
  assert.deepEqual(original.values,edited.values)
  assert.equal(original.sum,240)
  assert.equal(edited.sum,253)
  const {rows}=data.tree.proofs[0].chains
  assert.equal(original.positions[openingChain],6)
  assert.equal(rows[openingChain].start,6)
  assert.equal(original.positions[0],0)
  assert.equal(original.positions[27],15)
  for(const [i,row] of rows.entries()){
    assert.equal(parseInt(original.mapped[i],16),row.start)
    assert.equal(original.values[i],row.hashes[row.start].slice(0,32))
    assert.equal(practiceHref(chapter,data,{...defaults,which:i}),'#verification/wots-c/value/'+(i+1))
  }
  const target=practiceHref(chapter,data,{...defaults,oneTimeChanged:true})
  assert.equal(target,'#verification/message')
  assert.equal(assignment({chapter:chapter.id,target}).action,'Check sum')
})

test('each guided one-time key and its three siblings connect to the same stateful root',()=>{
  assert.equal(data.original.stateful.sig.length,580)
  assert.equal(data.tree.proofs.length,8)
  for(const proof of data.tree.proofs){
    assert.equal(proof.chains.rows.length,32)
    assert.equal(proof.chains.rows.reduce((sum,row)=>sum+row.start,0),240)
    assert.equal(proof.chains.publicKey,proof.leaf.digest)
    assert.equal(proof.siblings.length,3)
    assert.equal(proof.hashes.at(-1),data.fields[2].value)
  }
})

test('the stateless diagram reads ten leaf choices and carries the FORS key up five layers',()=>{
  const {stateless,original,fields,locations}=data
  assert.equal(original.stateless.sig.length,5777)
  const digest=bits(Buffer.from(original.stateless.digest,'hex'))
  assert.deepEqual(stateless.positions,Array.from({length:10},(_,i)=>parseInt(digest.slice(i*13,i*13+13),2)))
  for(const [i,range] of locations.leaves.entries()){
    const branch=stateless.forest.trees[i]
    assert.equal(range.bits,branch.bits)
    assert.equal(range.value,branch.position)
    assert.equal(range.end-range.start,branch.siblings.length)
    assert.equal(branch.path.length,branch.siblings.length+1)
  }
  assert.equal(stateless.layers.length,5)
  let previous=stateless.leaf
  for(const [i,layer] of stateless.layers.entries()){
    const range=locations.layers[i]
    assert.equal(range.bits,digest.slice(range.start,range.end))
    assert.equal(range.end-range.start,9)
    assert.ok(range.start>=locations.leaves.at(-1)!.end)
    assert.equal(range.value,layer.key)
    assert.equal(layer.signed,previous)
    assert.ok(layer.key>=0&&layer.key<512)
    assert.equal(layer.siblings.length,9)
    previous=layer.root
  }
  assert.equal(previous,fields[1].value)
})

test('both checksum examples use the input signed in that layer and three base-16 positions',()=>{
  const bottom=data.stateless.layers[0]
  const top=data.stateless.layers.at(-1)!
  assert.equal(bottom.signed,data.stateless.leaf)
  assert.equal(top.signed,data.stateless.layers[3].root)
  for(const layer of [bottom,top]){
    const {positions,sum,checksum,checks}=twPositions(decodeHex(layer.signed))
    assert.deepEqual(positions,layer.digits)
    assert.equal(positions.length,35)
    assert.equal(sum+checksum,480)
    assert.equal(checks[0]*256+checks[1]*16+checks[2],checksum)
  }
  assert.deepEqual(top.digits.slice(32),[0,13,3])
})

test('the 256-step illustration carries into the high digit and restores the original input',()=>{
  for(const layer of [data.stateless.layers[0],data.stateless.layers.at(-1)!]){
    for(let i=0;i<32;i++){
      const step=checksumView(layer.signed,i,'step')
      assert.equal(step.checksum,step.start.checksum-step.step)
      const carry=checksumView(layer.signed,i,'carry')
      assert.deepEqual(carry.checks,[1,0,0])
      assert.equal(carry.sum,224)
      assert.deepEqual(carry.positions.slice(0,32),Array(32).fill(7))
      assert.equal(carry.checksum,256)
      assert.equal(carry.picked,i)
      const edited=step.positions.slice(0,32).filter((pos,j)=>pos!==layer.digits[j])
      assert.deepEqual(edited,[layer.digits[i]+step.step])
      assert.deepEqual(checksumView(layer.signed,i,'original').positions,layer.digits)
    }
  }
})

test('the edited message keeps R and reaches a different stopping point on each path',()=>{
  const verify=learnLocation('#learn/verification').chapter
  for(const path of ['stateful','stateless'] as const){
    const target=practiceHref(verify,data,{...defaults,walk:{path,changed:true}})
    assert.equal(target,'#verification'+(path==='stateful'?'':'/stateless')+'/message')
    assert.equal(data.original[path].randomizer,data.edited[path].randomizer)
    assert.notEqual(data.original[path].digest,data.edited[path].digest)
  }
  const sf=data.edited.stateful.proof
  assert.ok(sf.kind==='stateful')
  assert.equal(sf.sum,253)
  assert.equal(sf.root,null)
  const sl=data.edited.stateless
  assert.ok(sl.proof.root)
  assert.notEqual(sl.proof.root,sl.expected)
})

test('assembly practice names the selected field in either notation and covers the signature exactly once',()=>{
  for(const path of ['stateful','stateless'] as const){
    const walk={path,changed:false}
    const target=path==='stateful'?'#signing':'#signing/stateless'
    let offset=0
    assert.equal(signingField(data,walk,{stage:3,detail:0}),undefined)
    const ids=path==='stateful'?['height','R','index','wots','auth']:['tag','R','fors','hypertree']
    for(const [i,id] of ids.entries()){
      const where={stage:3,detail:i+1}
      const field=signingField(data,walk,where)!
      assert.equal(field.id,id)
      assert.equal(field.start,offset)
      assert.ok(field.end>offset)
      assert.ok(!('value' in field))
      offset=field.end
      const visit={chapter:'signing',target,field,where} as const
      assert.equal(assignment(visit).action,field.variable)
      assert.equal(assignment(visit,false).action,id==='R'?'R':field.label)
      assert.match(assignment(visit).selector,new RegExp('send-'+id))
    }
    assert.equal(offset,data.original[path].sig.length)
  }
})

test('a stopped verification practice can only lead to the sum or the verdict',()=>{
  const visit={chapter:'verification',target:'#verification/message'} as const
  for(const detail of [0,1,2]){
    const task=assignment({...visit,where:{stage:2,detail}})
    assert.equal(task.action,'Check sum')
    assert.match(task.observation,/253/)
  }
  assert.equal(assignment({...visit,where:{stage:3,detail:0}}).action,'Invalid signature')
})

test('the review keeps the signing scenario, message edit and reader answer independent',()=>{
  assert.equal(challenge(data,firstReview).href,'#key-generation')
  for(const missing of [false,true]){
    const review={...firstReview,missing}
    const suffix=missing?'/stateless':''
    assert.equal(challenge(data,{...review,stage:'sign'}).href,'#signing'+suffix)
    for(const changed of [false,true])for(const choice of [false,true]){
      const {trace,path,href,failure}=challenge(data,{...review,stage:'result',changed,choice})
      assert.equal(path,missing?'stateless':'stateful')
      assert.equal(href,'#verification'+suffix+(changed?'/message':''))
      assert.equal(trace.valid,!changed)
      assert.equal(failure,changed?(missing?'root':'sum'):undefined)
      if(changed){
        const prompt=challenge(data,{...review,stage:'predict',changed,choice:false})
        assert.equal(prompt.failure,failure)
        assert.equal(prompt.href,href)
      }
      assert.equal(trace.expected,data.fields[missing?1:2].value)
    }
  }
})
