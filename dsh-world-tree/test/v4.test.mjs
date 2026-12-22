/** v4 单测：会话级状态读写。 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as core from '../lib/core.js'

let failures = 0
const ok = (label, cond) => { if (cond) console.log('  ok   ' + label); else { failures += 1; console.log('  FAIL ' + label) } }

const root = mkdtempSync(join(tmpdir(), 'world-tree-v4-'))
try {
  core.ensureRoot(root)
  ok('default state', JSON.stringify(core.readSessionState(root, 's1')) === JSON.stringify({ enabled: false, pending: false, citations: [], kbScope: [] }))
  let st = core.writeSessionState(root, 's1', { enabled: true })
  ok('enabled set', st.enabled === true && core.readSessionState(root, 's1').enabled === true)
  st = core.writeSessionState(root, 's1', { pending: true })
  ok('pending set', st.pending === true && st.enabled === true)
  st = core.writeSessionState(root, 's1', { citations: [{ kind: 'doc', kb: 'default', path: 'a.md' }] })
  ok('citations set', st.citations.length === 1)
  ok('other session unaffected', core.readSessionState(root, 's2').enabled === false)
  st = core.writeSessionState(root, 's1', { pending: false })
  ok('pending cleared keeps others', st.pending === false && st.enabled === true && st.citations.length === 1)
} finally { rmSync(root, { recursive: true, force: true }) }
console.log(failures === 0 ? '\n全部通过\n' : '\n' + failures + ' 项失败\n')
if (failures > 0) process.exitCode = 1
