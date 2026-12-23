import { test } from 'node:test'
import assert from 'node:assert/strict'
import { advanceDemo, exampleCounter, heldLeaf, interrupted, leafStatus, signingChoice,
  startDemo, stateHref, stateLocation } from '../src/signingState.ts'
import { LEAVES } from '../src/merkle.ts'

test('the saved counter advances before signing and allows only one reservation',()=>{
  const initial=startDemo(5)
  assert.equal(leafStatus(initial,4),'spent')
  assert.equal(leafStatus(initial,5),'next')
  for(const event of ['sign','crash','stateless'] as const) assert.equal(advanceDemo(initial,event),initial)
  const reserved=advanceDemo(initial,'save')
  assert.equal(reserved.next,6)
  assert.equal(heldLeaf(reserved),5)
  assert.equal(signingChoice(reserved),5)
  assert.equal(exampleCounter(reserved),5)
  assert.equal(leafStatus(reserved,5),'reserved')
  assert.equal(leafStatus(reserved,6),'next')
  for(const event of ['save','lose','restore','exhaust','stateless','fail'] as const)
    assert.equal(advanceDemo(reserved,event),reserved)
  const signed=advanceDemo(reserved,'sign')
  assert.equal(heldLeaf(signed),undefined)
  assert.equal(leafStatus(signed,5),'spent')
  assert.equal(exampleCounter(signed),5)
  assert.equal(signingChoice(signed),6)
  assert.equal(advanceDemo(signed,'sign'),signed)
  assert.equal(initial.next,5)
})

test('a crash leaves a gap even after signing again and exhausting the tree',()=>{
  const crash=advanceDemo(advanceDemo(startDemo(2),'save'),'crash')
  assert.ok(interrupted(crash))
  assert.equal(leafStatus(crash,2),'skipped')
  assert.equal(exampleCounter(crash),3)
  assert.equal(signingChoice(crash),3)
  assert.equal(advanceDemo(crash,'sign'),crash)
  const issued=advanceDemo(advanceDemo(crash,'save'),'sign')
  const exhausted=advanceDemo(issued,'exhaust')
  assert.equal(exhausted.next,LEAVES)
  assert.equal(leafStatus(exhausted,2),'skipped')
  assert.equal(leafStatus(exhausted,3),'spent')
  assert.equal(leafStatus(exhausted,7),'spent')
  assert.equal(exampleCounter(exhausted),LEAVES)
  assert.equal(signingChoice(exhausted),null)
})

test('the final reservation can still sign, including when the next call must be stateless',()=>{
  const saved=advanceDemo(startDemo(7),'save')
  assert.equal(saved.next,8)
  assert.equal(signingChoice(saved),7)
  const signed=advanceDemo(saved,'sign')
  const crashed=advanceDemo(saved,'crash')
  assert.equal(exampleCounter(signed),7)
  assert.equal(exampleCounter(crashed),8)
  for(const end of [signed,crashed,startDemo(8)]){
    assert.equal(signingChoice(end),null)
    assert.equal(advanceDemo(end,'save'),end)
    const sl=advanceDemo(end,'stateless')
    assert.equal(sl.outcome,'stateless')
    assert.equal(exampleCounter(sl),8)
    assert.equal(sl.next,8)
    assert.equal(interrupted(sl),false)
  }
})

test('unknown state after loss, key restore or unconfirmed save never selects a fresh leaf',()=>{
  for(const action of ['lose','restore','fail'] as const){
    const missing=advanceDemo(startDemo(5),action)
    assert.equal(missing.next,null)
    assert.equal(signingChoice(missing),null)
    assert.equal(interrupted(missing),action==='fail')
    for(let i=0;i<LEAVES;i++)assert.equal(leafStatus(missing,i),'unknown')
    for(const event of ['save','sign','crash','exhaust'] as const)assert.equal(advanceDemo(missing,event),missing)
    const sl=advanceDemo(missing,'stateless')
    assert.equal(sl.outcome,'stateless')
    assert.equal(interrupted(sl),false)
    assert.equal(exampleCounter(sl),null)
    assert.equal(advanceDemo(sl,'save'),sl)
  }
})

test('all 256 sign and crash sequences retire every one-time key exactly once',()=>{
  for(let mask=0;mask<2**LEAVES;mask++){
    let run=startDemo(0)
    for(let slot=0;slot<LEAVES;slot++){
      assert.equal(signingChoice(run),slot)
      const reserved=advanceDemo(run,'save')
      assert.equal(heldLeaf(reserved),slot)
      run=advanceDemo(reserved,mask&(1<<slot)?'crash':'sign')
      assert.equal(run.next,slot+1)
      for(let i=0;i<=slot;i++)assert.equal(leafStatus(run,i),mask&(1<<i)?'skipped':'spent')
    }
    assert.equal(signingChoice(run),null)
  }
})

test('state lesson links preserve the distinction between missing and exhausted',()=>{
  for(const start of [null,...Array.from({length:LEAVES+1},(_,i)=>i)])
    assert.equal(stateLocation(stateHref(start)),start)
  assert.equal(stateHref(0),'#signing/state')
  assert.equal(stateHref(8),'#signing/stateless/exhausted/state')
  for(const path of ['#signing','#signing/9/state','#signing/5','#signing/stateless/state/x','#fxmss'])
    assert.equal(stateLocation(path),undefined)
  for(const invalid of [-1,9,3.5,NaN]) assert.throws(()=>startDemo(invalid),RangeError)
})
