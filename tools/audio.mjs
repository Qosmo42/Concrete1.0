import { mkdirSync, writeFileSync } from 'node:fs'
import { catalog, renderSound } from '../source/kit.mjs'

function wave({ channels, sampleRate, length }) {
  const step = channels.length * 2
  const bytes = length * step
  const b = Buffer.alloc(44 + bytes)
  b.write('RIFF', 0)
  b.writeUInt32LE(bytes + 36, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(channels.length, 22)
  b.writeUInt32LE(sampleRate, 24)
  b.writeUInt32LE(step * sampleRate, 28)
  b.writeUInt16LE(step, 32)
  b.writeUInt16LE(16, 34)
  b.write('data', 36)
  b.writeUInt32LE(bytes, 40)
  let j = 44
  for (let i = 0; i < length; i++) {
    for (const ch of channels) {
      if (!Number.isFinite(ch[i]) || Math.abs(ch[i]) > 1) throw new RangeError('Invalid PCM data')
      b.writeInt16LE(Math.round(ch[i] * 32767), j)
      j += 2
    }
  }
  return b
}

for (const skin of ['dummy', 'warden']) {
  const dir = 'dist/audio/' + skin
  mkdirSync(dir, { recursive: true })
  for (const { id } of catalog) {
    const file = dir + '/' + id + '.wav'
    writeFileSync(file, wave(renderSound(id, { skin })))
    console.log(file)
  }
}
