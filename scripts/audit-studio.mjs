import { build } from 'vite'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { gzipSync } from 'node:zlib'
import assert from 'node:assert/strict'

const base = resolve('artifacts')
mkdirSync(base, { recursive: true })
const temp = mkdtempSync(join(base, 'consumer-'))
try {
  const [manifest] = JSON.parse(
    execFileSync('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', base], {
      cwd: 'packages/studio',
      encoding: 'utf8',
    }),
  )
  for (const path of [
    'dist/VoxScoreSymbols.woff2',
    'licenses/Bravura-OFL.txt',
    'licenses/chord-shapes-MIT.txt',
    'NOTICE',
    'LICENSE',
    'README.md',
    'dist/index.d.ts',
    'dist/index.js',
    'dist/style.css',
  ])
    assert(
      manifest.files.some((f) => f.path === path),
      path,
    )
  for (const { path } of manifest.files) {
    assert(
      /^(?:LICENSE|NOTICE|README\.md|package\.json|licenses\/[\w-]+\.txt|dist\/(?:VoxScoreSymbols\.woff2|[\w-]+(?:\.d\.ts|\.js|\.css)))$/.test(
        path,
      ),
      path,
    )
    const data = readFileSync('packages/studio/' + path)
    if (path.endsWith('.woff2')) {
      assert(data.equals(readFileSync('packages/studio/fonts/VoxScoreSymbols.woff2')))
    } else {
      assert(
        !/8pu|icomoon|\/Users\/|BEGIN PRIVATE KEY|\/sounds\/|localhost:|[\ue900-\uf8ff]/i.test(data.toString()),
        path,
      )
      if (path.endsWith('.css'))
        assert(!/url\s*\(|@import/i.test(data.toString().replace("url('./VoxScoreSymbols.woff2')", '')))
    }
  }
  for (const name of ['core', 'react', 'studio']) {
    const target = join(temp, 'node_modules/@voxsplit', 'score-' + name)
    mkdirSync(target, { recursive: true })
    const { version } = JSON.parse(readFileSync('packages/' + name + '/package.json'))
    execFileSync('tar', [
      '-xzf',
      join(base, 'voxsplit-score-' + name + '-' + version + '.tgz'),
      '--strip-components',
      '1',
      '-C',
      target,
    ])
  }
  const file = join(temp, 'consumer.js')
  writeFileSync(file, "export * from '@voxsplit/score-studio';import '@voxsplit/score-studio/style.css'")
  const out = await build({
    root: temp,
    configFile: false,
    publicDir: false,
    logLevel: 'error',
    build: {
      minify: true,
      write: false,
      rolldownOptions: {
        input: file,
        external: /^react($|\/)/,
        preserveEntrySignatures: 'strict',
        output: { format: 'es' },
      },
    },
  })
  const chunks = new Map(out.output.map((c) => [c.fileName, c]))
  const seen = new Set()
  function walk(c) {
    if (!c || seen.has(c.fileName)) return
    seen.add(c.fileName)
    for (const f of c.imports) walk(chunks.get(f))
  }
  walk(out.output.find((c) => c.isEntry))
  const size = { js: 0, css: 0, asyncJs: 0, font: 0 }
  for (const part of out.output) {
    if (part.type === 'chunk') {
      if (seen.has(part.fileName)) {
        assert(!Object.keys(part.modules).some((id) => /node_modules\/(?:tone|jspdf|@coderline)\//.test(id)))
        size.js += gzipSync(part.code).length
      } else size.asyncJs += gzipSync(part.code).length
    } else if (part.fileName.endsWith('.css')) size.css += gzipSync(part.source).length
    else if (part.fileName.endsWith('.woff2')) size.font += part.source.length
  }
  assert(size.font > 0 && size.font <= 150000)
  assert(size.js > 0 && size.js < 220000 && size.css > 0 && size.css < 25000)
  writeFileSync(join(base, 'studio-budget.json'), JSON.stringify(size, null, 2))
  console.log('Studio gzip and font bytes', size)
} finally {
  rmSync(temp, { recursive: true, force: true })
}
