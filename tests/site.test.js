import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decodeDigits, listURL, salaryCodes, sameCompany, looksHeadhunter, jobIdOf } from '../src/boss/site.js'
import { salaryFromBanner } from '../src/pipeline.js'

test('private-use digits decode; other characters stay', () => {
  // Captured from a live list page.
  const raw = '\ue032\ue033-\ue033\ue035K·\ue032\ue035薪'
  assert.equal(decodeDigits(raw), '12-24K·14薪')
})

test('list URL: bare commas, no filter params when unset', () => {
  assert.equal(listURL('101210100', 'AI Agent'), 'https://www.zhipin.com/web/geek/jobs?city=101210100&query=AI%20Agent')
  assert.equal(listURL('101210100', 'x', { experienceCodes: ['104', '105'], minSalaryK: 30 }),
    'https://www.zhipin.com/web/geek/jobs?city=101210100&query=x&experience=104,105&salary=406,407')
  assert.deepEqual(salaryCodes(15), ['405', '406', '407'])
  assert.deepEqual(salaryCodes(0), [])
})

test('company names: loose match only for names of 3+ characters', () => {
  assert.ok(sameCompany('万联易达', '北京万联易达互联科技'))
  assert.ok(sameCompany('示例科技...', '示例科技'))
  assert.ok(!sameCompany('京喜', '北京喜马拉雅科技'))
})

test('headhunter postings', () => {
  for (const c of ['某大型互联网公司', '北京某中型实时云渲染软件服务公司', '北京锐仕方达铂鸿人力', '神舟人力', '知名公司']) {
    assert.ok(looksHeadhunter(c), c)
  }
  for (const c of ['德勤', '轻舟智航', '某某']) assert.ok(!looksHeadhunter(c), c)
})

test('job id and banner salary', () => {
  assert.equal(jobIdOf('https://www.zhipin.com/job_detail/abc123~~.html?ka=x'), 'abc123~~')
  assert.equal(salaryFromBanner('AI 工程师\n20-35K·14薪\n上海 3-5年 本科'), '20-35K·14薪')
  assert.equal(salaryFromBanner('实习生\n150-200元/天'), '150-200元/天')
  assert.equal(salaryFromBanner('顾问 面议'), '面议')
})
