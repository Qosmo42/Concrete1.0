import { spawnSync } from 'node:child_process'
import { expect, test } from '@playwright/test'

for (const { args, message } of [
  { args: [''], message: 'Usage' },
  { args: ['../outside'], message: 'Usage' },
  { args: ['--setup'], message: 'Usage' },
  { args: ['orbit', 'other'], message: 'Usage' },
]) {
  test(`rejects invalid standalone arguments before compiling: ${args.join(' ')}`, () => {
    const result = spawnSync(process.execPath, ['scripts/build-wasm.mjs', '--itch', ...args], {
      encoding: 'utf8',
    })
    expect(result.status).toBe(1)
    expect(result.stderr).toContain(message)
  })
}
