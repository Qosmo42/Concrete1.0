// The user's profile: who is applying, where, for what, and what to skip.
// Everything personal or industry-specific lives here; the code has no defaults that
// assume a city, a trade or a seniority.

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { dataHome, readJSON } from './store.js'

const ASSETS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets')

// BOSS's experience filter codes (URL param `experience`).
export const EXPERIENCE = {
  不限: '101', 应届生: '102', 在校生: '108', '1年以内': '103',
  '1-3年': '104', '3-5年': '105', '5-10年': '106', '10年以上': '107',
}

// Hard limits the profile cannot loosen. The gap floor exists because a fixed short
// rhythm is the clearest automation signal; the cap ceiling is BOSS's own daily quota.
export const LIMITS = { minGapFloorS: 15, dailyCapCeiling: 150 }

const DEFAULTS = {
  candidate: { links: [] },
  search: { experience: ['不限'] },
  filters: {
    minSalaryK: 0, blockCompanies: [], rejectTitles: [], rejectDegrees: [],
    rejectLanguages: [], mustHaveAny: [], headhunter: 'skip', outsourcing: 'review',
  },
  greeting: { minChars: 50, maxChars: 220, banned: [] },
  pacing: { minGapS: 60, maxGapS: 120, dailyCap: 50, roundCap: 20 },
  dedupe: 'company',
  browser: { driver: 'ego', egoProfileId: null, chromePort: 9222 },
}

let cityTable
function cities() {
  cityTable ??= readJSON(path.join(ASSETS, 'cities.json'))
  return cityTable
}

export function cityCode(name) {
  const s = String(name).trim()
  if (s.length === 9 && /^\d+$/.test(s)) return s
  const code = cities()[s] ?? cities()[s.replace(/市$/, '')]
  if (!code) throw new Error(`unknown city "${s}"`)
  return code
}

export function profilePath(home) {
  return path.join(dataHome(home), 'profile.json')
}

// Nested objects take the user's keys over the defaults; arrays and scalars replace whole.
function withDefaults(defaults, given = {}) {
  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
  const keys = new Set([...Object.keys(defaults), ...Object.keys(given)])
  return Object.fromEntries([...keys].map((k) =>
    [k, isObj(defaults[k]) && isObj(given[k]) ? withDefaults(defaults[k], given[k]) : given[k] ?? defaults[k]]))
}

// Returns a list of human-readable problems; empty means valid.
export function problems(p) {
  const errs = []
  const need = (cond, msg) => { if (!cond) errs.push(msg) }
  need(typeof p.candidate?.intro === 'string' && p.candidate.intro.trim().length >= 10,
    'candidate.intro: one or two sentences on who you are (at least 10 characters)')
  need(Array.isArray(p.search?.cities) && p.search.cities.length > 0, 'search.cities: at least one city')
  need(Array.isArray(p.search?.queries) && p.search.queries.length > 0, 'search.queries: at least one keyword')
  for (const c of p.search?.cities ?? []) {
    try { cityCode(c) } catch (e) { errs.push(`search.cities: ${e.message}`) }
  }
  for (const e of p.search?.experience ?? []) {
    need(EXPERIENCE[e] || Object.values(EXPERIENCE).includes(String(e)),
      `search.experience: "${e}" is not one of ${Object.keys(EXPERIENCE).join(' / ')}`)
  }
  for (const r of p.filters?.rejectTitles ?? []) {
    try { new RegExp(r.pattern) } catch { errs.push(`filters.rejectTitles: bad pattern "${r.pattern}"`) }
    need(r.reason, `filters.rejectTitles: pattern "${r.pattern}" needs a reason`)
  }
  need(['skip', 'review'].includes(p.filters?.headhunter), 'filters.headhunter: skip or review')
  need(['skip', 'review', 'allow'].includes(p.filters?.outsourcing), 'filters.outsourcing: skip, review or allow')
  need(['company', 'job'].includes(p.dedupe), 'dedupe: company or job')
  need(['ego', 'chrome'].includes(p.browser?.driver), 'browser.driver: ego or chrome')
  for (const l of p.candidate?.links ?? []) need(/^https?:\/\//.test(l.url ?? ''), `candidate.links: "${l.url}" is not a URL`)
  const g = p.pacing ?? {}
  need(g.minGapS <= g.maxGapS, 'pacing: minGapS must not exceed maxGapS')
  return errs
}

// Clamp rather than reject: a too-fast setting is silently raised to the floor, and the
// summary says so, so nobody can configure their way into a ban.
function clampPacing(pacing) {
  const out = { ...pacing }
  out.minGapS = Math.max(LIMITS.minGapFloorS, Number(out.minGapS) || 0)
  out.maxGapS = Math.max(out.minGapS, Number(out.maxGapS) || 0)
  out.dailyCap = Math.min(LIMITS.dailyCapCeiling, Math.max(1, Number(out.dailyCap) || 1))
  out.roundCap = Math.max(1, Number(out.roundCap) || 1)
  return out
}

export function normalize(raw) {
  const p = withDefaults(DEFAULTS, raw)
  p.pacing = clampPacing(p.pacing)
  p.search.cityCodes = p.search.cities.map(cityCode)
  p.search.experienceCodes = (p.search.experience ?? []).map((e) => EXPERIENCE[e] ?? String(e))
  return p
}

export function loadProfile(home, file = profilePath(home)) {
  if (!fs.existsSync(file)) throw new Error(`no profile at ${file}; create one first (see SKILL.md, "First run")`)
  const merged = withDefaults(DEFAULTS, JSON.parse(fs.readFileSync(file, 'utf8')))
  const errs = problems(merged)
  if (errs.length) throw new Error(`profile ${file} has problems:\n- ${errs.join('\n- ')}`)
  return normalize(merged)
}

export function summarize(p) {
  const f = p.filters
  const lines = [
    `自我介绍：${p.candidate.intro}`,
    `城市：${p.search.cities.join('、')}`,
    `关键词：${p.search.queries.join('、')}`,
    `经验：${p.search.experience.join('、')}`,
    `最低月薪：${f.minSalaryK ? `${f.minSalaryK}K（区间上限够得着就算过；面议、日薪、时薪会被拦）` : '不限'}`,
    `不投公司：${f.blockCompanies.join('、') || '无'}`,
    `不投岗位：${f.rejectTitles.map((r) => r.reason).join('、') || '无'}`,
    `学历硬要求拦：${f.rejectDegrees.join('、') || '无'}；语言拦：${f.rejectLanguages.join('、') || '无'}`,
    `JD 必须提到其一：${f.mustHaveAny.join('、') || '不限'}`,
    `猎头岗：${f.headhunter === 'skip' ? '跳过' : '交人看'}；外包岗：${{ skip: '跳过', review: '交人看', allow: '照常' }[f.outsourcing]}`,
    `节奏：每条间隔 ${p.pacing.minGapS}-${p.pacing.maxGapS} 秒，每轮最多 ${p.pacing.roundCap} 条，每天最多 ${p.pacing.dailyCap} 条`,
    `去重：同一家${p.dedupe === 'company' ? '公司' : '岗位'}只投一次`,
    `浏览器：${p.browser.driver}`,
  ]
  return lines.join('\n')
}
