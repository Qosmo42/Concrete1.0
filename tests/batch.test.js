import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { appendLine, writeJSON, readJSON } from '../src/store.js'
import { files, exportJDs, buildBatch, approve, approvedGreetings, loadLedger, recordLedger, known } from '../src/batch.js'
import { normalize } from '../src/profile.js'
import { send } from '../src/pipeline.js'

const G = '您好，看到贵司在招后端开发。我做了三年支付系统的后端，日订单 50 万，对账差错从千分之三降到万分之一，和这个岗位要做的事很接近，方便的话发您简历。'
const profile = normalize({ candidate: { intro: '三年后端开发，做过支付系统' }, search: { cities: ['上海'], queries: ['后端'] } })

function setup() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'bja-'))
  const dir = path.join(home, 'runs', '20261221')
  const f = files(dir)
  for (const [id, co, verdict] of [['a', '甲科技', 'pass'], ['b', '乙科技', 'review'], ['c', '丙科技', 'skip'], ['d', '丁科技', 'failed'], ['e', '戊网络', 'pass']]) {
    appendLine(f.jobs, { jobId: id, company: co, title: '后端开发', url: `https://www.zhipin.com/job_detail/${id}.html` })
    appendLine(f.reads, { jobId: id, company: co, title: '后端开发', verdict, reason: verdict === 'skip' ? '薪资够不着' : '', jd: `JD ${id}` })
  }
  recordLedger(home, { company: '北京戊网络科技', jobId: 'old' }, 'sent', '', 'company', '20261201')
  return { home, dir, f }
}

test('ledger: a company sent to before is known under a longer display name', () => {
  const { home } = setup()
  assert.ok(known(loadLedger(home), { company: '戊网络' }, 'company'))
  assert.ok(!known(loadLedger(home), { company: '甲科技' }, 'company'))
})

test('JD export: pass and review only, minus companies already in the ledger', () => {
  const { home, dir } = setup()
  const rows = exportJDs(dir, loadLedger(home), 'company')
  assert.deepEqual(rows.map((r) => r.jobId), ['a', 'b'])
  assert.equal(rows[1].review !== undefined, true)
})

test('batch: bad greetings are listed but not sendable; approval pins the text', () => {
  const { home, dir, f } = setup()
  writeJSON(f.greetings, { a: G, b: 'x'.repeat(300) })
  const r = buildBatch(dir, loadLedger(home), profile)
  assert.deepEqual([r.ready, r.rejected], [1, 1])
  const md = fs.readFileSync(f.batch, 'utf8')
  assert.match(md, /甲科技/)
  assert.match(md, /话术不合格/)
  assert.match(md, /薪资够不着/)

  assert.throws(() => approvedGreetings(dir), /no approval/)
  assert.throws(() => approve(dir), /needs a note/)
  approve(dir, '发')
  assert.deepEqual(Object.keys(approvedGreetings(dir)), ['a'])

  const g = readJSON(f.greetings)
  g.a += '（改了一句）'
  writeJSON(f.greetings, g)
  assert.throws(() => approvedGreetings(dir), /changed after approval/)

  buildBatch(dir, loadLedger(home), profile)
  assert.ok(!fs.existsSync(f.approved), 'a rebuilt batch needs a fresh approval')
})

test('send refuses without approval and honours STOP and the daily cap before touching the browser', async () => {
  const { home, dir, f } = setup()
  const noBrowser = new Proxy({}, { get: () => { throw new Error('browser touched') } })
  await assert.rejects(send(noBrowser, profile, dir, home), /no approval/)

  writeJSON(f.greetings, { a: G })
  buildBatch(dir, loadLedger(home), profile)
  approve(dir, '发')

  fs.writeFileSync(f.stop, '')
  assert.equal((await send(noBrowser, profile, dir, home)).stop, 'stop-file')
  fs.rmSync(f.stop)

  const capped = { ...profile, pacing: { ...profile.pacing, dailyCap: 1 } }
  appendLine(f.sends, { jobId: 'zz', status: 'sent' })
  assert.equal((await send(noBrowser, capped, dir, home)).stop, 'daily-cap')
})
