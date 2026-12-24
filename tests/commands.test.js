import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { run } from '../src/commands.js'

// A page that is always a verification page; counts how often BOSS was loaded.
function riskPage() {
  const d = { loads: 0 }
  d.goto = async () => { d.loads++ }
  d.run = async () => ({ risk: true, loggedIn: true })
  d.url = async () => 'https://www.zhipin.com/verify'
  return d
}

test('a verification page locks every BOSS command for the rest of that day only', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'bja-'))
  const page = riskPage()
  assert.equal((await run('preflight', { home, date: '20261221' }, page)).stop, 'risk')
  for (const cmd of ['preflight', 'scan', 'read', 'send', 'inbox']) {
    assert.equal((await run(cmd, { home, date: '20261221' }, page)).stop, 'risk-today', cmd)
  }
  assert.equal(page.loads, 1)
  assert.equal((await run('resume', { home, date: '20261221' })).resumed, true)
  assert.equal((await run('scan', { home, date: '20261221' }, page)).stop, 'risk-today')
  assert.equal((await run('status', { home, date: '20261221' })).riskToday, true)
  assert.equal((await run('preflight', { home, date: '20261222' }, page)).stop, 'risk')
  assert.equal(page.loads, 2)
  fs.rmSync(home, { recursive: true, force: true })
})
