// The human gate. A run goes: read JDs → agent writes greetings → batch.md for a person
// to read → `approve` records exactly what was read → send refuses anything else.
//
// Files in a run dir:
//   jobs.jsonl      list-page hits          reads.jsonl   one verdict per JD read
//   greetings.json  { jobId: text }         batch.md      what the person reviews
//   approved.json   { hash, jobIds, at }    sends.jsonl   one line per send attempt

import fs from 'node:fs'
import path from 'node:path'
import { readJSON, writeJSON, writeText, readLines, appendLine, latestBy, sha256, dataHome } from './store.js'
import { greetingProblems } from './rules.js'
import { normCompany, sameCompany } from './boss/site.js'

export const files = (dir) => ({
  jobs: path.join(dir, 'jobs.jsonl'),
  reads: path.join(dir, 'reads.jsonl'),
  greetings: path.join(dir, 'greetings.json'),
  jds: path.join(dir, 'jds.json'),
  batch: path.join(dir, 'batch.md'),
  approved: path.join(dir, 'approved.json'),
  sends: path.join(dir, 'sends.jsonl'),
  stop: path.join(dir, 'STOP'),
  risk: path.join(dir, 'RISK'),
})

// ---- ledger: every company/job ever decided, across all runs ----

export function ledgerPath(home) {
  return path.join(dataHome(home), 'ledger.jsonl')
}

// Is this company (or job) already decided? Company names match loosely (see sameCompany).
export function known(ledger, job, dedupe) {
  if (dedupe === 'job') return ledger.has(`job:${job.jobId}`)
  for (const e of ledger.values()) if (e.company && sameCompany(e.company, job.company)) return true
  return false
}

export function recordLedger(home, job, status, reason, dedupe, date) {
  appendLine(ledgerPath(home), {
    key: dedupe === 'job' ? `job:${job.jobId}` : `co:${normCompany(job.company)}`,
    company: job.company, title: job.title, jobId: job.jobId, url: job.url, status, reason, date,
  })
}

export function loadLedger(home) {
  return latestBy(readLines(ledgerPath(home)), 'key')
}

// ---- step 3: what the agent needs to write greetings ----

// Jobs read this run that passed (or need a human look) and were never decided before.
export function candidates(dir, ledger, dedupe) {
  const f = files(dir)
  const jobs = latestBy(readLines(f.jobs), 'jobId')
  const out = []
  for (const r of latestBy(readLines(f.reads), 'jobId').values()) {
    if (r.verdict !== 'pass' && r.verdict !== 'review') continue
    const job = { ...jobs.get(r.jobId), ...r }
    if (known(ledger, job, dedupe)) continue
    out.push(job)
  }
  return out
}

export function exportJDs(dir, ledger, dedupe) {
  const rows = candidates(dir, ledger, dedupe).map((j) => ({
    jobId: j.jobId, company: j.company, title: j.title, salary: j.salary, city: j.city,
    review: j.verdict === 'review' ? j.reason : undefined, jd: j.jd,
  }))
  writeJSON(files(dir).jds, rows)
  return rows
}

// ---- step 4: the review document ----

export function buildBatch(dir, ledger, profile) {
  const f = files(dir)
  const greetings = readJSON(f.greetings, {})
  const ready = []
  const rejected = []
  for (const j of candidates(dir, ledger, profile.dedupe)) {
    const text = greetings[j.jobId]
    if (text === undefined) continue
    const errs = greetingProblems(text, profile.greeting)
    if (errs.length) rejected.push({ ...j, errs })
    else ready.push({ ...j, text: text.trim() })
  }
  const skipped = [...latestBy(readLines(f.reads), 'jobId').values()].filter((r) => r.verdict === 'skip')
  const md = renderBatch(path.basename(dir), ready, rejected, skipped)
  writeText(f.batch, md)
  // A rebuilt batch invalidates any earlier approval.
  if (fs.existsSync(f.approved)) fs.rmSync(f.approved)
  return { ready: ready.length, rejected: rejected.length, file: f.batch }
}

function renderBatch(date, ready, rejected, skipped) {
  const L = [`# ${date} 投递批次`, '',
    `待发 ${ready.length} 条，话术不合格 ${rejected.length} 条（不会发），规则淘汰 ${skipped.length} 个岗位。`,
    '看完说「发」，agent 才会运行 approve；之后改动任何一条话术，都要重新出批次、重新确认。', '']
  ready.forEach((j, i) => {
    L.push(`## ${i + 1}. ${j.company} · ${j.title}`, '')
    L.push(`${j.salary || '薪资未知'} · ${j.city || ''} · ${j.url || ''}`.trim())
    if (j.verdict === 'review') L.push('', `**需要人看：${j.reason}**`)
    L.push('', ...j.text.split('\n').map((l) => `> ${l}`), '', `<!-- job:${j.jobId} -->`, '')
  })
  if (rejected.length) {
    L.push('## 话术不合格（不会发）', '')
    for (const j of rejected) L.push(`- ${j.company} · ${j.title}：${j.errs.join('；')}`)
    L.push('')
  }
  if (skipped.length) {
    L.push('## 规则淘汰', '', '| 公司 | 岗位 | 原因 |', '|---|---|---|')
    for (const r of skipped) L.push(`| ${r.company ?? ''} | ${r.title ?? ''} | ${r.reason} |`)
    L.push('')
  }
  return L.join('\n')
}

// ---- step 5: the approval the send loop checks ----

function readyIds(md) {
  return [...md.matchAll(/^<!-- job:(\S+) -->$/gm)].map((m) => m[1])
}

function fingerprint(md, greetings, ids) {
  return sha256(md + '\n' + ids.map((id) => `${id}\t${greetings[id]?.trim()}`).join('\n'))
}

// Run by the agent only after the person said to send, in their own words.
export function approve(dir, note) {
  if (!String(note ?? '').trim()) throw new Error('approve needs a note: what the person said, in their words')
  const f = files(dir)
  const md = fs.readFileSync(f.batch, 'utf8')
  const greetings = readJSON(f.greetings)
  const ids = readyIds(md)
  if (!ids.length) throw new Error('batch.md has nothing to send')
  writeJSON(f.approved, { hash: fingerprint(md, greetings, ids), jobIds: ids, at: new Date().toISOString(), note })
  return ids.length
}

// Returns { jobId: text } for exactly the approved jobs, or throws.
export function approvedGreetings(dir) {
  const f = files(dir)
  if (!fs.existsSync(f.approved)) throw new Error('no approval for this run: build the batch, have a person read it, then approve')
  const a = readJSON(f.approved)
  const md = fs.readFileSync(f.batch, 'utf8')
  const greetings = readJSON(f.greetings)
  if (fingerprint(md, greetings, a.jobIds) !== a.hash) {
    throw new Error('batch.md or greetings.json changed after approval: rebuild the batch and approve again')
  }
  return Object.fromEntries(a.jobIds.map((id) => [id, greetings[id].trim()]))
}
