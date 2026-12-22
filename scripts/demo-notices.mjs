import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const read = (path) => readFileSync(path, 'utf8')
const hash = (path) => createHash('sha256').update(readFileSync(path)).digest('hex')
const header = [
  'LICENSE',
  'NOTICE',
  'packages/studio/LICENSE',
  'THIRD_PARTY_NOTICES.md',
  ...readdirSync('packages/studio/licenses')
    .sort()
    .map((f) => 'packages/studio/licenses/' + f),
]
const notices = header.map(read)
const inventory = []
const lock = JSON.parse(read('package-lock.json')).packages
// Include optional production dependencies even when a given demo chunk does not use them.
for (const [folder, meta] of Object.entries(lock)) {
  if (!folder.startsWith('node_modules/') || meta.link || meta.dev) continue
  const pkg = JSON.parse(read(folder + '/package.json'))
  assert.equal(pkg.version, meta.version, folder)
  const files = readdirSync(folder, { withFileTypes: true })
    .filter((f) => f.isFile() && /^(license|licence|copying|notice)([.\-_]|$)/i.test(f.name))
    .map((f) => f.name)
    .sort()
  assert(files.length && meta.license && meta.integrity && meta.resolved, 'Review ' + folder)
  const texts = files.map((f) => read(folder + '/' + f))
  notices.push([pkg.name + ' ' + meta.version, meta.license, meta.resolved, ...texts].join('\n'))
  inventory.push({
    name: pkg.name,
    version: meta.version,
    license: meta.license,
    source: meta.resolved,
    integrity: meta.integrity,
    optional: !!meta.optional,
    notices: files.map((file) => ({ file, sha256: hash(folder + '/' + file) })),
  })
}
for (const name of ['react', 'react-dom', 'scheduler', '@coderline/alphatab', 'jspdf', 'fflate', 'tone']) {
  assert(
    inventory.some((p) => p.name === name),
    'Missing runtime notice for ' + name,
  )
}
const assets = [
  'packages/studio/dist/VoxScoreSymbols.woff2',
  'packages/studio/src/chordShapes.ts',
  'packages/studio/src/markArt.ts',
  'packages/studio/src/markCatalog.ts',
  ...header,
]
mkdirSync('artifacts', { recursive: true })
writeFileSync(
  'artifacts/dependencies.json',
  JSON.stringify({ inventory, assets: assets.map((file) => ({ file, sha256: hash(file) })) }, null, 2),
)
writeFileSync('apps/playground/dist/NOTICES.txt', notices.join('\n\n'))
console.log(inventory.length, 'runtime and optional dependencies inventoried')
