import { build } from 'vite'
import { execFileSync } from 'node:child_process'
import { gzipSync } from 'node:zlib'
import { readFileSync, mkdirSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import assert from 'node:assert/strict'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
mkdirSync('artifacts', { recursive: true })
const sizes = {}
const temp = mkdtempSync(join(tmpdir(), 'voxsplit-check-'))
const packs = []
try {
  for (const name of ['core', 'react']) {
    const dir = 'packages/' + name
    const [manifest] = JSON.parse(
      execFileSync('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', resolve('artifacts')], {
        cwd: dir,
        encoding: 'utf8',
      }),
    )
    const paths = manifest.files.map((f) => f.path)
    for (const required of ['dist/index.js', 'dist/index.d.ts', 'NOTICE', 'LICENSE', 'README.md'])
      assert(paths.includes(required), required)
    for (const path of paths) {
      assert(/^(?:LICENSE|NOTICE|README\.md|package\.json|dist\/[\w-]+(?:\.d\.ts|\.js|\.css))$/.test(path), path)
      const data = readFileSync(join(dir, path), 'utf8')
      assert(
        !/8pu|icomoon|(?:https?:)?\/\/localhost|\/Users\/|BEGIN PRIVATE KEY|[\ue000-\uf8ff]/i.test(data),
        path,
      )
      if (name === 'core' && path.startsWith('dist/'))
        assert(!/\bfetch\(|\bimport\(|from ['"][^.]/.test(data), path)
      if (path.endsWith('.css')) assert(!/url\s*\(|@import/i.test(data))
    }
    packs.push(resolve('artifacts', manifest.filename))
  }
  writeFileSync(join(temp, 'package.json'), '{"private":true,"type":"module"}')
  execFileSync(
    'npm',
    ['install', '--no-audit', '--no-fund', '--ignore-scripts', '--offline', '--legacy-peer-deps', ...packs],
    { cwd: temp },
  )
  execFileSync(
    'node',
    [
      '--input-type=module',
      '-e',
      `import {newScoreXml} from '@voxsplit/score-core';if(!newScoreXml('staff').includes('score-partwise'))throw Error()`,
    ],
    { cwd: temp },
  )
  for (const [name, entry, limit] of [
    ['basic', "export {ScoreDocument,History,newScoreXml} from '@voxsplit/score-core'", 50000],
    ['core', "export * from '@voxsplit/score-core'", 80000],
    ['layout', "export * from '@voxsplit/score-react/layout'", 20000],
    ['react', "export * from '@voxsplit/score-react';import '@voxsplit/score-react/style.css'", 220000],
  ]) {
    const file = join(temp, name + '.js')
    writeFileSync(file, entry)
    const out = await build({
      root: temp,
      configFile: false,
      logLevel: 'error',
      publicDir: false,
      build: {
        write: false,
        minify: true,
        rolldownOptions: {
          input: file,
          external: /^react($|\/)/,
          preserveEntrySignatures: 'strict',
          output: { format: 'es' },
        },
      },
    })
    let js = 0,
      css = 0
    for (const part of out.output) {
      if (part.type === 'chunk') js += gzipSync(part.code).length
      else if (part.fileName.endsWith('.css')) css += gzipSync(part.source).length
      else throw Error(part.fileName)
    }
    console.log(name, { js, css })
    assert(js > 0 && js <= limit && css <= 25000 && (name === 'react' ? css > 0 : css === 0))
    sizes[name] = { js, css }
  }
  writeFileSync('artifacts/budget.json', JSON.stringify(sizes, null, 2))
} finally {
  rmSync(temp, { recursive: true, force: true })
}
