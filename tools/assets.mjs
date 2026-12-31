// Data is content-addressed. The starter setup ships with the source.
// A supplied directory is a strict offline mirror, never a download target.
import {createHash, randomUUID} from 'node:crypto'
import {mkdir, readFile, rename, rm, writeFile} from 'node:fs/promises'
import {join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {setTimeout as sleep} from 'node:timers/promises'
import db from '../assets/manifest.json' with {type: 'json'}

const source = 'https://pressitall.pages.dev/data/'
const cache = '.cache/data'
const pending = new Map()
export const chunks = new Map(Object.entries(db.files).map(([path, info]) => {
  if (!/^data\/[a-z0-9-]+\.\d+\.[a-f0-9]{12}\.bin$/.test(path) ||
      !Number.isSafeInteger(info.size) || info.size < 1 || info.size > 12 * 1024 ** 2 ||
      !/^[a-f0-9]{64}$/.test(info.sha256) || !path.endsWith('.' + info.sha256.slice(0,12) + '.bin')) {
    throw Error('Invalid entry in assets/manifest.json: ' + path)
  }
  return [path.slice(5), info]
}))

export function verify(file, bytes) {
  const meta = chunks.get(file)
  if (!meta || bytes.length !== meta.size ||
      createHash('sha256').update(bytes).digest('hex') !== meta.sha256) {
    throw Error('Asset verification failed: ' + file)
  }
}

async function download(file) {
  const response = await fetch(source + file, {signal: AbortSignal.timeout(90_000), redirect: 'error'})
  if (!response.ok || !response.body) throw Error(file + ' returned HTTP ' + response.status)
  const payload = Buffer.alloc(chunks.get(file).size)
  let offset = 0
  for await (const part of response.body) {
    if (offset + part.byteLength > payload.length) throw Error('Oversized asset: ' + file)
    payload.set(part, offset)
    offset += part.byteLength
  }
  verify(file, payload.subarray(0,offset))
  return payload
}

async function locate(file) {
  if (!chunks.has(file)) throw Error('Unknown asset')
  const mirror = process.env.PRESS_ASSET_DIR
  for (const root of ['assets/data', mirror || cache]) {
    const path = join(root, file)
    try {
      verify(file, await readFile(path))
      return path
    } catch (e) {
      if (e.code !== 'ENOENT') throw e
    }
  }
  if (mirror) throw Error('Missing offline asset: ' + file)
  await mkdir(cache, {recursive:true})
  const path = join(cache, file)
  const tmp = path + '.' + randomUUID() + '.tmp'
  for (let i=0; i<4; i++) {
    let bytes
    try {
      bytes = await download(file)
    } catch (err) {
      if (i === 3) throw err
      console.warn('Retrying',file,err.message)
      await sleep(1000 * (2 ** i))
      continue
    }
    try {
      await writeFile(tmp, bytes, {flag:'wx'})
      await rename(tmp, path)
    } finally {
      await rm(tmp, {force:true})
    }
    return path
  }
}

export function getAsset(file) {
  if (!pending.has(file)) pending.set(file, locate(file).finally(() => pending.delete(file)))
  return pending.get(file)
}

export async function allAssets(consume = async () => {}) {
  const todo = chunks.keys()
  let count = 0
  async function worker() {
    for (const file of todo) {
      const path = await getAsset(file)
      await consume(file, path)
      count++
      if (count % 20 === 0 || count === chunks.size) console.log('Verified',count,'of',chunks.size,'chunks')
    }
  }
  await Promise.all(Array.from({length:4},worker))
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await allAssets()
