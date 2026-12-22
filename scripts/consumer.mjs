import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { build } from 'vite'
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: 'inherit' })
for (const name of ['core', 'react', 'studio']) {
  const cwd = mkdtempSync(join(tmpdir(), 'voxsplit-consumer-'))
  try {
    const packs = (
      name === 'core' ? ['core'] : ['core', 'react', 'studio'].slice(0, name === 'react' ? 2 : 3)
    ).map((p) => {
      const pkg = JSON.parse(readFileSync('packages/' + p + '/package.json'))
      return resolve('artifacts/voxsplit-score-' + p + '-' + pkg.version + '.tgz')
    })
    const peers =
      name === 'core' ? [] : ['react@19.3.1', 'react-dom@19.3.1', '@types/react@19.3.0', '@types/react-dom@19.3.0']
    writeFileSync(
      join(cwd, 'package.json'),
      JSON.stringify({ name: 'example-' + name, private: true, type: 'module' }),
    )
    run(
      'npm',
      ['install', '--prefer-offline', '--no-audit', '--no-fund', '--ignore-scripts', ...packs, ...peers],
      cwd,
    )
    const snippets = [
      ...readFileSync('packages/' + name + '/README.md', 'utf8').matchAll(/```tsx?\n([\s\S]*?)```/g),
    ]
    if (!snippets.length) throw Error('Missing package README example')
    const example = snippets.map((match) => match[1]).join('\n')
    writeFileSync(join(cwd, 'main.tsx'), example)
    run(
      resolve('node_modules/.bin/tsc'),
      [
        '--noEmit',
        '--strict',
        '--module',
        'NodeNext',
        '--target',
        'ES2022',
        '--jsx',
        'react-jsx',
        '--noUncheckedSideEffectImports',
        'false',
        'main.tsx',
      ],
      cwd,
    )
    await build({
      root: cwd,
      configFile: false,
      logLevel: 'error',
      build: { write: false, lib: { entry: join(cwd, 'main.tsx'), formats: ['es'] } },
    })
    console.log(name, 'standalone consumer passed')
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}
