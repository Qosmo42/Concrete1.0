import test from 'node:test'
import assert from 'node:assert/strict'
import { demoSignature } from '../src/demoSignatures.ts'
import { readFormat, readFields, statefulBytes, parseSignatureHex } from '../src/signatureFormat.ts'
import { decoderHome, decoderLocation, decodeHref, decodeSelection, locateByte, tryFormat } from '../src/decoder.ts'
import { hex } from '../src/wots.ts'

function example(depth:number,index:number) {
  const width=Math.ceil(Math.min(depth,32)/8)
  const sig=new Uint8Array(17+width+514+depth*16)
  sig[0]=255-depth
  for(let i=0;i<width;i++)sig[17+i]=Math.floor(index/256**(width-1-i))%256
  return sig
}

test('all 255 stateful indicators determine the depth, index width and exact proof boundary',()=>{
  for(let depth=1;depth<=255;depth++){
    const highest=2**Math.min(depth,32)-1
    const sig=example(depth,highest)
    const format=readFormat(sig)
    assert.ok(!format.issue)
    assert.equal(format.index,highest)
    assert.equal(format.depth,depth)
    assert.equal(format.expected,sig.length)
    const fields=readFields(sig).fields
    assert.deepEqual(fields.map(f=>f.id),['height','R','index','wots','auth'])
    assert.equal(fields[2].end-fields[2].start,depth<=8?1:depth<=16?2:depth<=24?3:4)
    assert.equal(fields[3].end-fields[3].start,514)
    assert.equal(fields[4].start,sig.length-depth*16)
    const last=locateByte(fields,sig.length-1)
    assert.equal(last.word,depth-1)
    assert.equal(last.target?.label,'Sibling '+depth)
    assert.ok(readFormat(sig.slice(0,-1)).issue)
    assert.ok(readFormat(Uint8Array.from([...sig,0])).issue)
  }
  assert.equal(statefulBytes(1).total,548)
  assert.equal(statefulBytes(255).total,4615)
})

test('initial checks stop at the first failed constraint, including big-endian multi-byte indices',()=>{
  assert.equal(readFormat(new Uint8Array()).issue,'empty')
  assert.equal(readFormat(Uint8Array.of(0xfc)).issue,'bounds')
  assert.equal(readFormat(Uint8Array.of(0xff)).issue,'stateless')
  const matching=example(27,0x01234567)
  const format=readFormat(matching)
  assert.ok(!format.issue)
  assert.equal(format.index,0x01234567)
  assert.equal(readFields(matching).fields[2].value,'01234567')
  for(const d of [1,3,7,9,15,17,23,25,31]){
    const bytes=example(d,0)
    const valid=readFormat(bytes)
    assert.ok(!valid.issue)
    assert.equal(readFormat(tryFormat(bytes,valid,'index')).issue,'index')
    assert.equal(readFormat(bytes).issue,undefined)
    assert.throws(()=>readFields(example(d,2**d)),/index/)
  }
  assert.equal(readFormat(example(3,8).slice(0,-1)).issue,'index')
  assert.equal(readFormat(example(3,8).slice(0,512)).issue,'bounds')
  assert.equal(readFormat(example(3,5).slice(0,-1)).issue,'proof')
})

test('every byte of each public reference signature maps back to the exact transmitted value',()=>{
  for(const sig of [demoSignature('stateful'),demoSignature('stateless'),demoSignature('stateless','unbalanced')]){
    const {fields,bytes}=readFields(sig)
    assert.deepEqual(Array.from(bytes),Array.from(sig))
    for(let i=0;i<sig.length;i++){
      const part=locateByte(fields,i)
      assert.ok(part.start<=i&&i<part.end)
      assert.equal(part.bytes,hex(sig.slice(part.start,part.end)))
      assert.equal(decodeSelection(fields,'read-'+part.field.id,part.word,part.word),part.start)
      assert.equal(decodeSelection(fields,'send-'+part.field.id,part.word,part.word),part.start)
    }
    for(const invalid of [-1,1.5,sig.length])assert.throws(()=>locateByte(fields,invalid),RangeError)
  }
})

test('the search counter, chain values and sibling nodes do not share a byte',()=>{
  const {fields}=readFields(demoSignature('stateful'))
  for(const [offset,expected] of [[18,'Counter search'],[19,'Counter search'],[20,'Chain 0'],[531,'Chain 31'],
    [532,'Sibling 1'],[579,'Sibling 3']] as const)
    assert.equal(locateByte(fields,offset).target?.label,expected)
  assert.equal(locateByte(fields,17).field.id,'index')
})

test('stateless decoding preserves the outer indicator, ten FORS trees and five XMSS layers',()=>{
  const sig=demoSignature('stateless')
  const {fields}=readFields(sig)
  assert.deepEqual(fields.map(f=>[f.id,f.start,f.end]),[['tag',0,1],['R',1,17],['fors',17,2257],['hypertree',2257,5777]])
  for(const [offset,expected] of [[17,'Tree 0 · secret'],[240,'Tree 0 · sibling 13'],[241,'Tree 1 · secret'],
    [2256,'Tree 9 · sibling 13'],[2257,'Layer 0 · chain 0'],[2816,'Layer 0 · chain 34'],
    [2817,'Layer 0 · sibling 1'],[5776,'Layer 4 · sibling 9']] as const)
    assert.equal(locateByte(fields,offset).target?.label,expected)
  assert.equal(readFormat(sig.slice(0,-1)).issue,'stateless')
})

test('the format experiments leave the source untouched and distinguish parsing from verification',()=>{
  for(const path of ['stateful','stateless'] as const){
    const sig=demoSignature(path)
    const format=readFormat(sig)
    assert.ok(!format.issue)
    assert.ok(readFormat(tryFormat(sig,format,'truncate')).issue)
    assert.ok(readFormat(tryFormat(sig,format,'indicator')).issue)
    assert.equal(hex(sig),hex(demoSignature(path)))
    const edited=sig.slice()
    edited[edited.length-1]^=1
    assert.equal(readFormat(edited).issue,undefined)
    assert.notEqual(readFields(edited).fields.at(-1)!.value,readFields(sig).fields.at(-1)!.value)
  }
})

test('hex input tolerates spaces, newlines and an optional prefix, and never drops a partial byte',()=>{
  assert.deepEqual(parseSignatureHex('  0Xfc 00\nA4  21 ').bytes,Uint8Array.of(252,0,164,33))
  for(const text of ['','0x','fz','11 2','01:00','ff'.repeat(5778)])assert.ok(parseSignatureHex(text).error)
  assert.equal(parseSignatureHex('ff'.repeat(5777)).bytes?.length,5777)
})

test('decoder links preserve the source lesson, fallback cause and altered examples',()=>{
  for(const [home,slot] of [['#signing',0],['#signing/7',7],['#signing/stateless/exhausted',3],
    ['#verification/5/message',5],['#verification/stateless/signature',4],['#verification',0]] as const){
    const url=decodeHref(home,17)
    const route=decoderLocation(url)
    assert.ok(route)
    assert.equal(route.offset,17)
    assert.equal(decoderHome(route,slot),home)
  }
  for(const bad of ['#verification/8/decode','#signing/3/wots-c/decode','#verification/decode/-1','#signing/5/state'])
    assert.equal(decoderLocation(bad),undefined)
})
