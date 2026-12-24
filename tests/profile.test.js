import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { loadProfile, problems, normalize, cityCode, summarize } from '../src/profile.js'

const home = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bja-'))
const write = (h, p) => fs.writeFileSync(path.join(h, 'profile.json'), JSON.stringify(p))
const MIN = { candidate: { intro: '三年后端开发，做过支付系统' }, search: { cities: ['上海'], queries: ['后端'] } }

test('the three required fields', () => {
  const h = home()
  write(h, {})
  assert.throws(() => loadProfile(h), /candidate\.intro[\s\S]*search\.cities[\s\S]*search\.queries/)
})

test('minimal profile loads with defaults', () => {
  const h = home()
  write(h, MIN)
  const p = loadProfile(h)
  assert.deepEqual(p.search.cityCodes, ['101020100'])
  assert.equal(p.filters.headhunter, 'skip')
  assert.equal(p.pacing.dailyCap, 50)
  assert.match(summarize(p), /上海/)
})

test('pacing cannot go below the floor or above the daily quota', () => {
  const p = normalize({ ...MIN, pacing: { minGapS: 3, maxGapS: 5, dailyCap: 999, roundCap: 0 } })
  assert.equal(p.pacing.minGapS, 15)
  assert.equal(p.pacing.maxGapS, 15)
  assert.equal(p.pacing.dailyCap, 150)
  assert.equal(p.pacing.roundCap, 1)
})

test('cities by name, 市 suffix, or code; unknown is an error', () => {
  assert.equal(cityCode('北京市'), '101010100')
  assert.equal(cityCode('101280600'), '101280600')
  assert.equal(cityCode('全国'), '100010000')
  assert.throws(() => cityCode('不存在'), /unknown city/)
})

test('bad patterns and enums are reported', () => {
  const errs = problems(normalize({ ...MIN, filters: { rejectTitles: [{ pattern: '(' }], outsourcing: 'maybe' } }))
  assert.ok(errs.some((e) => e.includes('bad pattern')))
  assert.ok(errs.some((e) => e.includes('needs a reason')))
  assert.ok(errs.some((e) => e.includes('outsourcing')))
})
