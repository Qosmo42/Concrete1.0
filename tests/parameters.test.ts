import assert from 'node:assert/strict'
import test from 'node:test'
import { demoSignature } from '../src/demoSignatures.ts'
import {
  parameters, constants, entries, digestByte, digestFields, digestWidth, isStateful,
  lookup, searchEntries, signatureParts, statefulBytes,
} from '../src/parameterGuide.ts'

// Compare to the draft tables independently of the lesson calculations.
test('the two tables follow the draft order, values and path split', () => {
  assert.deepEqual(parameters.map(p=>p.value), [4,32,255,32,32,16,4,5,9,13,10])
  assert.deepEqual(constants.map(p=>p.value), [
    512,240,530,4594,548,4615,32,480,3,35,560,704,3520,17,2240,5776,5777,36,5,2,45,24,
  ])
  assert.equal(new Set(entries.map(p=>p.name)).size,33)
  assert.deepEqual(parameters.filter(isStateful),parameters.slice(0,5))
  assert.deepEqual(constants.filter(isStateful),constants.slice(0,6))
  for (const entry of entries) {
    assert.equal(lookup(entry.name),entry)
    if (entry.fips) assert.equal(lookup(entry.fips),entry)
  }
  for (const {formula} of constants) {
    assert.ok(formula)
    for (const symbol of formula.match(/[A-Z][A-Z_0-9]+/g)??[]) assert.equal(lookup(symbol)?.name,symbol)
  }
})

test('lookups cover both tables and distinguish height from per-layer height', () => {
  for (const [q,name] of [
    ['h','h'],['h′','SPHX_XMSS_HEIGHT'],["h'","SPHX_XMSS_HEIGHT"],['d','SPHX_LAYER_COUNT'],
    ['k','SPHX_FORS_COUNT'],['a','SPHX_FORS_HEIGHT'],['len2','WOTS_TW_CHAIN_COUNT2'],
    ['wots+c chain bits','WOTS_C_CHAIN_BITS'],['FXMSS index bits','FXMSS_INDEX_BITS'],
    ['WOTS-TW chain count','WOTS_TW_CHAIN_COUNT'],['m','SPHX_DIGEST_PREFIX_SIZE'],
  ]) assert.deepEqual(searchEntries(q).map(e=>e.name),[name])
  assert.equal(searchEntries('FORS').length,4)
  assert.equal(searchEntries('not an entry').length,0)
})

test('the signature index gains a byte at depths 9, 17 and 25 and stops at four', () => {
  for (const [depth,index] of [[1,1],[8,1],[9,2],[16,2],[17,3],[24,3],[25,4],[32,4],[33,4],[255,4]]) {
    const proof=2+32*16+16*depth
    assert.deepEqual(statefulBytes(depth), {index,proof,total:17+index+proof})
  }
  assert.equal(statefulBytes(3).total,demoSignature('stateful').length)
  for (const depth of [0,-1,2.5,256]) assert.throws(()=>statefulBytes(depth), RangeError)
})

test('signature strips cover each byte once and link to known entries', () => {
  const signatures=constants.filter(p=>p.name.includes('SIGNATURE_SIZE'))
  assert.equal(signatures.length,9)
  for (const entry of signatures) {
    const fields=signatureParts(entry.name)
    assert.equal(fields.reduce((sum,p)=>sum+p.size,0),entry.value,entry.name)
    assert.ok(fields.every(p=>p.size>0 && (!p.ref || lookup(p.ref))))
  }
  assert.deepEqual(signatureParts('SHRINCS_SF_SIGNATURE_SIZE_MAX').map(p=>p.size),[1,16,4,4594])
  assert.deepEqual(signatureParts('SPHX_SIGNATURE_SIZE').map(p=>p.size),[16,2240,3520])
  assert.equal(lookup('SHRINCS_SL_SIGNATURE_SIZE')!.value,demoSignature('stateless').length)
})

test('the 24-byte digest prefix discards the low 6, high 4 and high 7 bits in different bytes', () => {
  assert.equal(digestWidth,24)
  const used=digestFields.map(()=>0)
  const unused:number[][]=[]
  for (let i=0;i<digestWidth;i++) {
    const {field,skipLeft,skipRight}=digestByte(i)
    assert.ok(i>=field.start && i<field.start+field.bytes)
    used[digestFields.indexOf(field)]+=8-skipLeft-skipRight
    if (skipLeft||skipRight) unused.push([i,skipLeft,skipRight])
  }
  assert.deepEqual(used,[130,36,9])
  assert.deepEqual(unused,[[16,0,6],[17,4,0],[22,7,0]])
  for (const index of [-1,24,.5]) assert.throws(()=>digestByte(index),RangeError)
})
