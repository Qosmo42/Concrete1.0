import { mkdirSync, writeFileSync } from 'node:fs'
import { validateBytes } from 'gltf-validator'
import { moves, catalog } from '../source/motions/index.mjs'
import { prepare } from '../source/rig/clip.mjs'
import { encodeGLB } from './gltf.mjs'

const selected = process.argv.slice(2)
for (const skin of ['dummy', 'warden']) {
  const directory = 'dist/glb/' + skin
  mkdirSync(directory, { recursive: true })
  for (const attack of moves) {
    if (selected.length && !selected.includes(attack.id)) continue
    const actor = prepare(attack, 120, false, skin)
    const bytes = encodeGLB(actor)
    actor.dispose()
    const file = directory + '/' + attack.id + '.glb'
    const report = await validateBytes(new Uint8Array(bytes), { uri: file, maxIssues: 32 })
    const { numErrors, numWarnings, messages } = report.issues
    if (numErrors || numWarnings) {
      console.error(file, numErrors, 'errors', numWarnings, 'warnings')
      console.error(messages.slice(0, 4))
      throw Error('Invalid glTF')
    }
    writeFileSync(file, bytes)
    console.log(
      file,
      Math.round(bytes.length / 1024) + ' KiB',
      report.info.animationCount + ' take',
      actor.list.length + ' joints',
    )
  }
}
writeFileSync('dist/glb/attacks.json', JSON.stringify(catalog, null, 2) + '\n')
