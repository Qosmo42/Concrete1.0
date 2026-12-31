import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile, readdir} from 'node:fs/promises'
import {gunzipSync} from 'node:zlib'
import {specimens} from '../orbit/src/catalog.js'
import {translation, browserLanguage} from '../orbit/src/game/text.js'
import {companions, sample} from '../orbit/src/source.js'
import db from '../assets/manifest.json' with {type:'json'}
import {chunks, verify, getAsset} from '../tools/assets.mjs'
import {losslessPacket} from '../tools/encode.mjs'
import {header, readRaw} from '../tools/packet.mjs'

const setups = specimens.flatMap(item=>item.takes.map(([seed])=>item.id+'-'+seed))
const opening = ['studio','hydraulic','can-52','snd-can-52','light-can-52']

test('every setup has a card, geometry, companions and sound at every rate', async () => {
  assert.equal(specimens.length,20)
  assert.equal(new Set(setups).size,41)
  const required = new Set(['studio','hydraulic'])
  for (const key of setups) {
    for (const name of [key,'snd-'+key,'rates-'+key,...Object.values(companions(key))]) required.add(name)
    const image = await readFile('assets/cards/'+key+'.webp')
    assert.equal(image.toString('ascii',8,12),'WEBP')
  }
  assert.deepEqual(required,new Set(Object.keys(db.manifest)))
  const used = new Set()
  for (const [key,pages] of Object.entries(db.manifest)) {
    assert.ok(pages.length)
    for (const [i,[file,size]] of pages.entries()) {
      assert.ok(file.startsWith(key+'.'+i+'.'))
      assert.equal(chunks.get(file).size,size)
      used.add(file)
    }
  }
  assert.deepEqual(used,new Set(chunks.keys()))
  for (const [key,codec] of Object.entries(db.codecs)) {
    assert.ok(required.has(key))
    assert.ok(['audio','mask','studio','shell'].includes(codec))
  }
})

test('bundled starter works offline and all four codecs round-trip', async () => {
  for (const key of opening) {
    const [name] = db.manifest[key][0]
    assert.equal(db.manifest[key].length,1)
    const part = await readFile('assets/data/'+name)
    verify(name,part)
    assert.throws(()=>verify(name,part.subarray(1)),/verification failed/)
    const raw = await readRaw(key)
    const repacked = losslessPacket(raw,db.codecs[key])
    assert.ok(gunzipSync(repacked).equals(gunzipSync(part)),key)
    if (key==='studio') assert.ok(JSON.parse(raw).shop)
    else assert.ok(Object.keys(header(raw).tables).length)
  }
})

test('can trajectory has contact, load, a finite stop and a return', async () => {
  const raw = await readRaw('can-52')
  const {start,tables} = header(raw)
  const table = tables.clock
  const clock = new Float32Array(raw.buffer,raw.byteOffset+start+table.offset,table.length)
  let min=Infinity, peak=0
  for (let i=0;i<clock.length;i+=4) {
    if (i) assert.ok(clock[i]>clock[i-4])
    min=Math.min(min,clock[i+1])
    peak=Math.max(peak,clock[i+2])
  }
  assert.ok(min>0 && min<clock[1] && min<clock.at(-3) && peak>0)
  const t=(clock[4]+clock[8])/2
  assert.equal(sample({clock},t).gap,(clock[5]+clock[9])/2)
})

test('WASM has matching source and no unresolved imports', async () => {
  const files = await readdir('orbit/geometry')
  for (const file of files.filter(f=>f.endsWith('.wasm'))) {
    assert.ok(files.includes(file.replace('.wasm','.cpp')))
    const mod = await WebAssembly.compile(await readFile('orbit/geometry/'+file))
    assert.deepEqual(WebAssembly.Module.imports(mod),[])
    assert.ok(WebAssembly.Module.exports(mod).some(e=>e.kind==='memory'))
  }
})

test('language selection and setup labels', () => {
  for (const [tag,lang] of [['en-US','en'],['es-MX','es'],['ja-JP','ja'],['zh-CN','en'],['fr','en']]) {
    assert.equal(browserLanguage({languages:[tag]}),lang)
    const t=translation(lang)
    for (const item of specimens) {
      assert.ok(t.title(item))
      for (const take of item.takes) assert.ok(t.setup(item,take))
    }
  }
})

test('unknown filenames are rejected before fetching', async () => {
  await assert.rejects(getAsset('../package.json'),/Unknown asset/)
  await assert.rejects(getAsset('https://example.invalid'),/Unknown asset/)
})
