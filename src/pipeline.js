// The day's work in four resumable stages, each safe to stop and run again:
//   scan   list pages → jobs.jsonl            (cheap card-level filters on the way)
//   read   each job's detail page → reads.jsonl (rules decide pass / skip / review)
//   send   approved greetings only → sends.jsonl, one at a time, paced
//   inbox  conversations where the recruiter spoke last
// Every stage takes a time budget and returns { stop, ...counts }.

import fs from 'node:fs'
import { appendLine, readLines, latestBy, today } from './store.js'
import { files, known, recordLedger, loadLedger, approvedGreetings } from './batch.js'
import { judge, looksOutsourced, parseSalary } from './rules.js'
import * as site from './boss/site.js'
import { scanList, readJob, sendGreeting, Halt, guard } from './boss/flows.js'
import { sleep } from './drivers/driver.js'

const now = () => new Date().toISOString()
const rand = (lo, hi) => lo + Math.random() * (hi - lo)

function record(home, job, status, reason, dedupe) {
  recordLedger(home, job, status, reason, dedupe, today())
}

// Card-level checks that need no detail page. Salary is checked only when the private-use
// digits decoded to a range; anything unclear waits for the detail page.
function cardVerdict(card, f) {
  const job = { ...card, jd: '', degree: card.tags.join(' ') }
  const salary = parseSalary(card.salary)
  const g = judge(job, { ...f, minSalaryK: salary.unit === 'month' ? f.minSalaryK : 0, mustHaveAny: [] })
  return g.verdict === 'skip' ? g : null
}

export async function scan(driver, profile, dir, home, { budgetS = 480 } = {}) {
  const f = files(dir)
  const ledger = loadLedger(home)
  const done = new Set(readLines(f.jobs).filter((r) => r.type === 'query-done').map((r) => r.pair))
  const seen = latestBy(readLines(f.jobs).filter((r) => r.jobId), 'jobId')
  const companies = [...seen.values()].map((j) => j.company)
  const end = Date.now() + budgetS * 1000
  let added = 0

  for (const [i, cityCode] of profile.search.cityCodes.entries()) {
    for (const query of profile.search.queries) {
      const pair = `${cityCode}|${query}`
      if (done.has(pair)) continue
      if (Date.now() > end) return { stop: 'time-budget', added }
      const url = site.listURL(cityCode, query, { experienceCodes: profile.search.experienceCodes, minSalaryK: profile.filters.minSalaryK })
      let cards
      try { cards = await scanList(driver, url) } catch (e) { if (e instanceof Halt) return { stop: e.reason, added }; throw e }
      for (const c of cards) {
        const jobId = site.jobIdOf(c.url)
        if (!jobId || seen.has(jobId)) continue
        const card = { ...c, jobId, salary: site.decodeDigits(c.salary), city: profile.search.cities[i], query }
        card.headhunter = site.looksHeadhunter(card.company)
        seen.set(jobId, card)
        if (known(ledger, card, profile.dedupe)) continue
        if (profile.dedupe === 'company' && companies.some((co) => site.sameCompany(co, card.company))) continue
        const v = cardVerdict(card, profile.filters)
        appendLine(f.jobs, card)
        if (v) appendLine(f.reads, { jobId, company: card.company, title: card.title, verdict: 'skip', reason: v.reason, stage: 'card', at: now() })
        else { companies.push(card.company); added++ }
      }
      appendLine(f.jobs, { type: 'query-done', pair, cards: cards.length, at: now() })
    }
  }
  return { stop: 'done', added }
}

// Reasons that belong to this posting only: the company may be worth another look later.
const TRANSIENT = /薪资不是月薪|已关闭/

export async function read(driver, profile, dir, home, { budgetS = 480, max = Infinity } = {}) {
  const f = files(dir)
  const reads = latestBy(readLines(f.reads), 'jobId')
  const todo = readLines(f.jobs).filter((j) => j.jobId && (!reads.has(j.jobId) || reads.get(j.jobId).verdict === 'failed'))
  const end = Date.now() + budgetS * 1000
  const counts = { pass: 0, skip: 0, review: 0, failed: 0 }
  let fontMismatch = 0
  let failedRow = 0

  for (const job of todo.slice(0, max)) {
    if (Date.now() > end) return { stop: 'time-budget', ...counts, left: todo.length - sum(counts) }
    if (fs.existsSync(f.stop)) return { stop: 'stop-file', ...counts }
    let d
    try { d = await readJob(driver, job.url) } catch (e) { if (e instanceof Halt) return { stop: e.reason, ...counts }; throw e }
    let row
    if (!d) {
      row = { verdict: 'failed', reason: '详情页未加载' }
      failedRow++
    } else {
      failedRow = 0
      // Card salaries were decoded from BOSS's digit font; the page shows them plain.
      const plain = salaryFromBanner(d.banner)
      if (plain && /\d/.test(job.salary ?? '') && !plain.startsWith(job.salary.split('·')[0])) fontMismatch++
      row = verdictFor(job, d, profile)
      if (row.verdict === 'skip' && !TRANSIENT.test(row.reason)) record(home, job, row.contacted ? 'contacted' : 'skipped', row.reason, profile.dedupe)
    }
    append(f, job, row, d)
    counts[row.verdict]++
    if (failedRow >= 3) return { stop: 'consecutive-failures', ...counts, fontMismatch }
    await sleep(rand(1200, 2500))
  }
  return { stop: 'done', ...counts, fontMismatch }
}

function sum(c) { return Object.values(c).reduce((a, b) => a + b, 0) }

function append(f, job, row, d) {
  appendLine(f.reads, {
    jobId: job.jobId, company: job.company, title: job.title, ...row,
    salary: d ? salaryFromBanner(d.banner) || job.salary : job.salary,
    banner: d?.banner, jd: d?.jd, at: now(),
  })
}

// The banner shows the plain salary next to the title; pick the first salary-shaped token.
export function salaryFromBanner(banner) {
  return String(banner ?? '').match(/\d+(?:\.\d+)?(?:-\d+(?:\.\d+)?)?(?:K|万|元\/(?:天|日|时|小时|月))(?:·\d+薪)?|面议/i)?.[0] ?? ''
}

export function verdictFor(job, d, profile) {
  if (/职位已关闭|已停止招聘/.test(d.banner)) return { verdict: 'skip', reason: '岗位已关闭' }
  if (site.BUTTON.contacted.test(d.button)) return { verdict: 'skip', reason: '之前沟通过', contacted: true }
  const full = {
    ...job, jd: d.jd, banner: d.banner, degree: (job.tags ?? []).join(' '),
    salary: salaryFromBanner(d.banner) || job.salary,
  }
  full.outsourcing = looksOutsourced({ ...full, jd: `${d.banner}\n${d.jd}` })
  return judge(full, profile.filters)
}

// ---- send ----

function sentToday(dir) {
  return readLines(files(dir).sends).filter((s) => s.status === 'sent').length
}

export async function send(driver, profile, dir, home, { budgetS = 480 } = {}) {
  const f = files(dir)
  const greetings = approvedGreetings(dir) // throws without a valid approval
  const jobs = latestBy(readLines(f.jobs).filter((j) => j.jobId), 'jobId')
  const reads = latestBy(readLines(f.reads), 'jobId')
  const sends = latestBy(readLines(f.sends), 'jobId')
  const links = (profile.candidate.links ?? []).map((l) => l.url)
  const { minGapS, maxGapS, dailyCap, roundCap } = profile.pacing
  const end = Date.now() + budgetS * 1000
  let sent = 0
  let failedRow = 0

  for (const [jobId, text] of Object.entries(greetings)) {
    const prior = sends.get(jobId)
    if (prior && prior.status !== 'failed') continue
    if (fs.existsSync(f.stop)) return { stop: 'stop-file', sent }
    if (sentToday(dir) >= dailyCap) return { stop: 'daily-cap', sent }
    if (sent >= roundCap) return { stop: 'round-cap', sent }
    if (Date.now() > end) return { stop: 'time-budget', sent }

    const job = { ...jobs.get(jobId), ...reads.get(jobId) }
    let r
    try {
      r = await sendGreeting(driver, job, text, { links, retry: !!prior })
    } catch (e) {
      if (e instanceof Halt) return { stop: e.reason, sent }
      r = { status: 'failed', detail: String(e.message).slice(0, 200) }
    }
    appendLine(f.sends, { jobId, company: job.company, title: job.title, ...r, at: now() })
    if (r.status === 'daily-limit') return { stop: 'daily-limit', sent }
    if (r.status === 'sent' || r.status === 'contacted') record(home, job, r.status, '', profile.dedupe)
    if (r.status === 'failed') {
      if (++failedRow >= 3) return { stop: 'consecutive-failures', sent }
      continue
    }
    failedRow = 0
    if (r.status === 'sent') {
      sent++
      await sleep(rand(minGapS, maxGapS) * 1000)
    }
  }
  return { stop: 'done', sent }
}

// Quick read-only check before a run: signed in, no verification page.
export async function preflight(driver) {
  await driver.goto(site.listURL('100010000', '产品'))
  try { await guard(driver, { needLogin: true }); return { ok: true } } catch (e) {
    if (e instanceof Halt) return { ok: false, stop: e.reason }
    throw e
  }
}
