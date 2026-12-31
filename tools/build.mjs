import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { rolldown } from 'rolldown'
import { mapNames } from '../source/rig/textures.mjs'
import { catalog } from '../source/motions/index.mjs'

const source = (path) => readFileSync(path, 'utf8')
const binary = (path) => readFileSync(path).toString('base64')
const jpeg = (path) => 'data:image/jpeg;base64,' + binary(path)
const materials = Object.fromEntries(
  mapNames.map((name) => [name, jpeg('source/textures/' + name + '.jpg')]),
)
const notices = [source('LICENSE'), source('docs/Three-LICENSE.txt')].join('\n')
const script = (s) => s.replaceAll(/<\/script/gi, '<\\/script')
async function bundle(input, options, output) {
  const config = await rolldown({ input, ...options })
  try {
    const result = await config.generate({
      codeSplitting: false,
      minify: true,
      comments: false,
      ...output,
    })
    if (result.output.length !== 1) throw new Error('Expected a single bundle')
    return result.output[0].code
  } finally {
    await config.close()
  }
}
export async function buildViewer(destination = 'dist/index.html', options = {}) {
  const boards = {},
    audio = {}
  for (const skin of ['dummy', 'warden']) {
    for (const { id } of catalog) {
      const key = skin + '-' + id
      boards[key] = jpeg('source/ui/boards/' + key + '.jpg')
      const file = options.audio?.(skin, id) ?? 'dist/audio/' + skin + '/' + id + '.wav'
      audio[key] = binary(file)
    }
  }
  const data = JSON.stringify({
    boards,
    audio,
    textures: materials,
    references: options.references,
    label: options.label,
  })
  const code = await bundle('source/ui/viewer.mjs', {}, { format: 'iife' })
  const main = 'window.kestrelMedia=' + data + ';\n' + code
  const doc = source('source/ui/index.html')
    .replace('<style data-layout></style>', () => '<style>' + source('source/ui/layout.css') + '</style>')
    .replace(
      '<template id="notices"></template>',
      () =>
        '<template id="notices"><pre>' +
        notices.replaceAll('&', '&amp;').replaceAll('<', '&lt;') +
        '</pre></template>',
    )
    .replace('<script data-boot></script>', () => '<script>' + script(main) + '</script>')
  writeFileSync(destination, doc)
  console.log(destination, (doc.length / 1048576).toFixed(1) + ' MiB')
}
async function buildModule() {
  const file = resolve('source/rig/artwork.mjs')
  const module = await bundle(
    'source/kit.mjs',
    {
      external: ['three'],
      plugins: [
        {
          name: 'embed-materials',
          load(id) {
            if (id === file)
              return (
                'const files=' + JSON.stringify(materials) + ';export const artwork=name=>files[name]'
              )
          },
        },
      ],
    },
    { format: 'es' },
  )
  if (!module.includes('data:image/jpeg;base64,')) throw new Error('Missing materials')
  const motion = await bundle('source/motion.mjs', { external: ['three'] }, { format: 'es' })
  writeFileSync('dist/motion.mjs', motion)
  console.log('dist/motion.mjs', Math.round(motion.length / 1024) + ' KiB')
  writeFileSync('dist/kestrel.mjs', module)
  writeFileSync('dist/attacks.json', JSON.stringify(catalog, null, 2) + '\n')
  writeFileSync('dist/LICENSE', source('LICENSE'))
  writeFileSync('dist/kestrel.d.mts', source('source/kit.d.mts'))
  writeFileSync('dist/motion.d.mts', source('source/motion.d.mts'))
  console.log('dist/kestrel.mjs', (module.length / 1048576).toFixed(1) + ' MiB')
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  mkdirSync('dist', { recursive: true })
  await import('./audio.mjs')
  await buildModule()
  await buildViewer()
}
