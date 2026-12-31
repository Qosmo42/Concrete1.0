// Inspect a scene or install a locally baked archive. Never evaluate a data script.
import {createHash} from 'node:crypto'
import {readFile, writeFile, rename, mkdir} from 'node:fs/promises'
import {resolve, basename} from 'node:path'
import {fileURLToPath} from 'node:url'
import {gzipSync, gunzipSync} from 'node:zlib'
import db from '../assets/manifest.json' with {type:'json'}
import {decodePacket} from '../orbit/src/codecs.js'
import {getAsset} from './assets.mjs'
import {losslessPacket} from './encode.mjs'

export async function readRaw(key) {
  if (!Object.hasOwn(db.manifest,key)) throw Error('Unknown archive: ' + key)
  const parts = []
  for (const [name] of db.manifest[key]) parts.push(await readFile(await getAsset(name)))
  const packet = gunzipSync(Buffer.concat(parts))
  const codec = db.codecs[key]
  if (!codec) return packet
  const buf = packet.buffer.slice(packet.byteOffset,packet.byteOffset+packet.byteLength)
  return Buffer.from(decodePacket(buf,codec))
}

export function header(raw) {
  const n = raw.readUInt32LE(0)
  if (n > raw.byteLength-4) throw Error('Truncated header')
  const {meta,tables} = JSON.parse(raw.toString('utf8',4,4+n))
  const start = Math.ceil((4+n)/4)*4
  const widths = {u1:1,i2:2,u2:2,i4:4,u4:4,f4:4}
  for (const [field,t] of Object.entries(tables)) {
    const bytes = widths[t.dtype]
    if (!Number.isInteger(bytes) || !Number.isSafeInteger(t.offset) || t.offset<0 || t.offset%bytes ||
        !Number.isSafeInteger(t.length) || t.length<0 || start+t.offset+bytes*t.length > raw.byteLength) {
      throw Error('Invalid table: ' + field)
    }
  }
  return {meta,tables,start}
}

export function fromBake(text,key) {
  const prefix = 'window.PressData("'+key+'","'
  text = text.trim()
  if (!text.startsWith(prefix) || !text.endsWith('");')) throw Error('Invalid archive wrapper')
  const raw = gunzipSync(Buffer.from(text.slice(prefix.length,-3),'base64'))
  header(raw)
  return raw
}

async function install(path) {
  const key = basename(path,'.js')
  if (!Object.hasOwn(db.manifest,key) || key === 'studio') throw Error('Expected a known scene archive')
  const raw = await readFile(path,'utf8').then(text => fromBake(text,key))
  const codec = db.codecs[key]
  const packed = codec ? losslessPacket(raw,codec) : gzipSync(raw,{level:7})
  const list = []
  const size = 12*1024*1024
  for (let i=0; i<packed.length; i+=size) {
    const chunk = packed.subarray(i,i+size)
    const sha256 = createHash('sha256').update(chunk).digest('hex')
    const name = [key,list.length,sha256.slice(0,12),'bin'].join('.')
    await writeFile('assets/data/'+name,chunk)
    list.push([name,chunk.length])
    db.files['data/'+name] = {sha256,size:chunk.length}
  }
  db.manifest[key] = list
  const used = new Set(Object.values(db.manifest).flat().map(([name])=>'data/'+name))
  for (const path in db.files) if (!used.has(path)) delete db.files[path]
  const tmp = 'assets/manifest.json.'+process.pid+'.tmp'
  await writeFile(tmp, JSON.stringify(db,null,2)+'\n')
  await rename(tmp,'assets/manifest.json')
  console.log('Updated',key,list)
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command,key] = process.argv.slice(2)
  if (command==='install' && key) await install(key)
  else if (command==='inspect' && key) {
    const raw = await readRaw(key)
    if (key==='studio') console.log(Object.keys(JSON.parse(raw.toString())))
    else console.log(header(raw))
  } else if (command==='extract' && key) {
    const raw = await readRaw(key)
    await mkdir('.cache/extracted',{recursive:true})
    const dest = '.cache/extracted/'+key+'.raw'
    await writeFile(dest,raw)
    console.log(dest,raw.length,'bytes')
  } else throw Error('Usage: node tools/packet.mjs inspect KEY | extract KEY | install FILE.js')
}
