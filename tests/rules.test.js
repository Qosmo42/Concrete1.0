import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseSalary, judge, looksOutsourced, greetingProblems, mentions } from '../src/rules.js'

const F = {
  minSalaryK: 0, blockCompanies: [], rejectTitles: [], rejectDegrees: [], rejectLanguages: [],
  mustHaveAny: [], headhunter: 'skip', outsourcing: 'review',
}
const job = (over) => ({ title: 'AI 应用开发', company: '示例科技', salary: '20-35K', jd: '', ...over })

test('salary formats', () => {
  assert.deepEqual(parseSalary('30-60K·15薪'), { unit: 'month', minK: 30, maxK: 60, months: 15 })
  assert.deepEqual(parseSalary('2-3万'), { unit: 'month', minK: 20, maxK: 30, months: 12 })
  assert.equal(parseSalary('面议').unit, 'negotiable')
  assert.equal(parseSalary('150-200元/天').unit, 'day')
  assert.equal(parseSalary('40元/时').unit, 'hour')
  assert.equal(parseSalary('').unit, 'unknown')
})

test('salary: the range has to reach the minimum', () => {
  const f = { ...F, minSalaryK: 30 }
  assert.equal(judge(job({ salary: '25-35K' }), f).verdict, 'pass')
  assert.equal(judge(job({ salary: '20-28K' }), f).verdict, 'skip')
  assert.equal(judge(job({ salary: '面议' }), f).verdict, 'skip')
  assert.equal(judge(job({ salary: '200-300元/天' }), f).verdict, 'skip')
  assert.equal(judge(job({ salary: '200-300元/天' }), F).verdict, 'pass', 'no minimum lets day rates through')
})

test('blocked company and title patterns', () => {
  assert.equal(judge(job({ company: '北京示例科技有限公司' }), { ...F, blockCompanies: ['示例'] }).verdict, 'skip')
  const f = { ...F, rejectTitles: [{ pattern: '销售|电销', reason: '销售岗' }] }
  assert.deepEqual(judge(job({ title: '大客户销售' }), f), { verdict: 'skip', reason: '岗位类型：销售岗' })
})

test('degree: hard requirement blocks, 优先/加分 does not', () => {
  const f = { ...F, rejectDegrees: ['硕士'] }
  assert.equal(judge(job({ jd: '硕士及以上学历' }), f).verdict, 'skip')
  assert.equal(judge(job({ jd: '本科及以上，硕士优先' }), f).verdict, 'pass')
  assert.equal(judge(job({ jd: '有硕士学历者优先' }), f).verdict, 'pass')
})

test('language: title or required in JD blocks; bonus in the same sentence does not', () => {
  const f = { ...F, rejectLanguages: ['Java', 'Go', 'PHP'] }
  assert.equal(judge(job({ title: 'Java 开发' }), f).verdict, 'skip')
  assert.equal(judge(job({ jd: '精通 Golang 并发编程' }), f).verdict, 'skip')
  assert.equal(judge(job({ jd: '有 Go 经验加分' }), f).verdict, 'pass')
  assert.equal(judge(job({ jd: '熟悉 Google 生态' }), f).verdict, 'pass', 'Go must not match Google')
  assert.equal(judge(job({ jd: '熟练使用 JavaScript' }), f).verdict, 'pass', 'Java must not match JavaScript')
  assert.equal(judge(job({ jd: '精通PHP，负责核心开发。有 AI 经验优先' }), f).verdict, 'skip', 'a 优先 elsewhere does not rescue')
})

test('must mention: whole words for Latin, substring for Chinese', () => {
  assert.ok(mentions('build AI agents', 'Agent'))
  assert.ok(!mentions('send an email', 'AI'))
  assert.ok(!mentions('encoding', 'coding'))
  assert.ok(mentions('大模型应用', '大模型'))
  assert.equal(judge(job({ title: '运维工程师', jd: '维护邮件系统 email' }), { ...F, mustHaveAny: ['AI', '大模型'] }).verdict, 'skip')
})

test('headhunter and outsourcing', () => {
  assert.equal(judge(job({ headhunter: true }), F).verdict, 'skip')
  assert.equal(judge(job({ headhunter: true }), { ...F, headhunter: 'review' }).verdict, 'review')
  assert.ok(looksOutsourced(job({ jd: '项目驻场开发' })))
  assert.equal(judge(job({ outsourcing: true }), F).verdict, 'review')
  assert.equal(judge(job({ outsourcing: true }), { ...F, outsourcing: 'allow' }).verdict, 'pass')
})

test('greeting checks', () => {
  const ok = '您好'.repeat(30)
  assert.deepEqual(greetingProblems(ok, { maxChars: 150, banned: [] }), [])
  assert.deepEqual(greetingProblems('你好', { maxChars: 150, banned: [] }), ['太短 2/50'])
  assert.deepEqual(greetingProblems('x'.repeat(151), { maxChars: 150, banned: [] }), ['超长 151/150'])
  assert.deepEqual(greetingProblems(ok + '资深', { maxChars: 150, banned: ['资深'] }), ['禁用词「资深」'])
  assert.deepEqual(greetingProblems(' ', { maxChars: 150, banned: [] }), ['空'])
})
