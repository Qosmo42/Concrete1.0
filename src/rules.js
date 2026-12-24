// Pure judgement: given one job and the profile's filters, pass, skip or hand to a human.
// No I/O, so every rule is pinned by a unit test.

// Salary text as BOSS shows it, after the anti-scrape font is decoded.
// Returns { unit: 'month'|'day'|'hour'|'negotiable'|'unknown', minK, maxK, months }.
export function parseSalary(text) {
  const s = String(text ?? '').replace(/\s/g, '')
  if (!s) return { unit: 'unknown' }
  if (/面议/.test(s)) return { unit: 'negotiable' }
  const months = Number(s.match(/·(\d+)薪/)?.[1]) || 12
  const range = s.match(/(\d+(?:\.\d+)?)(?:-(\d+(?:\.\d+)?))?/)
  if (!range) return { unit: 'unknown' }
  const lo = Number(range[1])
  const hi = Number(range[2] ?? range[1])
  if (/元\/天|元\/日/.test(s)) return { unit: 'day', min: lo, max: hi }
  if (/元\/时|元\/小时/.test(s)) return { unit: 'hour', min: lo, max: hi }
  if (/万/.test(s) && !/K/i.test(s)) return { unit: 'month', minK: lo * 10, maxK: hi * 10, months }
  if (/K/i.test(s)) return { unit: 'month', minK: lo, maxK: hi, months }
  if (/元\/月/.test(s)) return { unit: 'month', minK: lo / 1000, maxK: hi / 1000, months }
  return { unit: 'unknown' }
}

const DEGREE_SOFT = /优先|加分|更佳|为佳|最好|可放宽/
const LANG_SOFT = /加分|优先|可选|了解|熟悉者|者优先|更佳|bonus|plus/i
const LANG_HARD = /精通|熟练|扎实|要求|必须|掌握|深入|主力|主要使用/

const REGEX_SPECIAL = new Set('\\^$.*+?()[]{}|/')
function escape(s) {
  return [...s].map((c) => (REGEX_SPECIAL.has(c) ? `\\${c}` : c)).join('')
}

// Split JD into clauses so a soft word only rescues the clause it sits in.
function clauses(text) {
  return String(text ?? '').split(/[。；;\n！!？?]|(?:\d+[、.)）])/).map((c) => c.trim()).filter(Boolean)
}

// "硕士" blocks; "硕士优先" / "硕士加分" within a few characters does not.
function degreeBlocked(job, banned) {
  const text = `${job.degree ?? ''}\n${job.banner ?? ''}\n${job.jd ?? ''}`
  for (const d of banned) {
    const re = new RegExp(`${escape(d)}(?![^\\n]{0,4}(?:优先|加分))`)
    if (re.test(text)) return d
  }
  return null
}

// A language word must stand alone: "Go" must not match "Google" or "Golang" counts as Go.
function langPattern(lang) {
  const alias = { go: '(?:go|golang)', 'c++': 'c\\+\\+', 'c#': 'c#' }
  const body = alias[lang.toLowerCase()] ?? escape(lang)
  return new RegExp(`(?<![A-Za-z])${body}(?![A-Za-z+#])`, 'i')
}

function languageBlocked(job, banned) {
  for (const lang of banned) {
    const re = langPattern(lang)
    if (re.test(job.title ?? '')) return `${lang}（标题）`
    for (const c of clauses(job.jd)) {
      if (re.test(c) && LANG_HARD.test(c) && !LANG_SOFT.test(c)) return `${lang}（JD 要求）`
    }
  }
  return null
}

// Latin keywords match whole words (Java ≠ JavaScript, AI ≠ email; a plural s is fine);
// Chinese matches as a substring.
export function mentions(text, keyword) {
  if (/^[\x00-\x7f]+$/.test(keyword)) {
    return new RegExp(`(?<![A-Za-z])${escape(keyword)}s?(?![A-Za-z])`, 'i').test(text)
  }
  return String(text).includes(keyword)
}

// verdict: 'pass' | 'skip' | 'review'. Reasons are short Chinese strings for the batch file.
export function judge(job, filters) {
  const f = filters
  const skip = (reason) => ({ verdict: 'skip', reason })

  const company = job.company ?? ''
  const hit = f.blockCompanies.find((c) => company.includes(c))
  if (hit) return skip(`不投公司：${hit}`)

  for (const r of f.rejectTitles) {
    if (new RegExp(r.pattern, 'i').test(job.title ?? '')) return skip(`岗位类型：${r.reason}`)
  }

  if (f.minSalaryK > 0) {
    const s = parseSalary(job.salary)
    if (s.unit !== 'month') return skip(`薪资不是月薪（${job.salary || '空'}）`)
    if (s.maxK < f.minSalaryK) return skip(`薪资够不着：${job.salary}`)
  }

  const deg = degreeBlocked(job, f.rejectDegrees)
  if (deg) return skip(`学历要求：${deg}`)

  const lang = languageBlocked(job, f.rejectLanguages)
  if (lang) return skip(`语言：${lang}`)

  if (f.mustHaveAny.length) {
    const hay = `${job.title ?? ''}\n${job.jd ?? ''}`
    if (!f.mustHaveAny.some((k) => mentions(hay, k))) return skip(`JD 没提到：${f.mustHaveAny.join('/')}`)
  }

  if (job.headhunter) {
    if (f.headhunter === 'skip') return skip('猎头岗')
    return { verdict: 'review', reason: '猎头岗，人看' }
  }
  if (job.outsourcing) {
    if (f.outsourcing === 'skip') return skip('外包岗')
    if (f.outsourcing === 'review') return { verdict: 'review', reason: '外包岗，人看' }
  }
  return { verdict: 'pass', reason: '' }
}

// Outsourcing is not flagged by BOSS itself; these are the phrases that give it away.
const OUTSOURCE = /外包|驻场|外派|派驻|人力资源服务|人才派遣|劳务派遣/

export function looksOutsourced(job) {
  return OUTSOURCE.test(`${job.title ?? ''}\n${job.company ?? ''}\n${job.jd ?? ''}`)
}

// Greeting checks before anything reaches the batch file.
// Under 50 characters the send step cannot tell a typed greeting from a failed fill.
export function greetingProblems(text, { minChars = 50, maxChars, banned }) {
  const errs = []
  const t = String(text ?? '').trim()
  if (!t) errs.push('空')
  else if ([...t].length < minChars) errs.push(`太短 ${[...t].length}/${minChars}`)
  if ([...t].length > maxChars) errs.push(`超长 ${[...t].length}/${maxChars}`)
  for (const w of banned) if (t.includes(w)) errs.push(`禁用词「${w}」`)
  return errs
}
