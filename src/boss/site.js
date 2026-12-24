// Everything that is a fact about zhipin.com: URLs, selectors, on-page text, and the
// in-page functions that read it. When BOSS changes its pages, this is the file to fix.
// In-page functions run inside the browser: they must not reference anything outside.

export const ORIGIN = 'https://www.zhipin.com'
export const CHAT_URL = `${ORIGIN}/web/geek/chat`

// Salary filter bands (URL param `salary`), upper bound in K/month.
const SALARY_BANDS = [['402', 3], ['403', 5], ['404', 10], ['405', 20], ['406', 50], ['407', Infinity]]

// Every band whose top reaches the wanted minimum; none when there is no minimum.
export function salaryCodes(minK) {
  return minK > 0 ? SALARY_BANDS.filter(([, top]) => top >= minK).map(([c]) => c) : []
}

export function listURL(cityCode, query, { experienceCodes = [], minSalaryK = 0 } = {}) {
  // BOSS wants bare commas in multi-value params, so build the string by hand.
  let u = `${ORIGIN}/web/geek/jobs?city=${cityCode}&query=${encodeURIComponent(query)}`
  const exp = experienceCodes.filter((c) => c !== '101')
  if (exp.length) u += `&experience=${exp.join(',')}`
  const sal = salaryCodes(minSalaryK)
  if (sal.length) u += `&salary=${sal.join(',')}`
  return u
}

export function jobIdOf(url) {
  return String(url).match(/\/job_detail\/([^/?#]+)\.html/)?.[1] ?? null
}

// List-page salaries draw digits from a private-use font: U+E031..U+E03A are 0..9.
// Detail pages show plain digits, which is how a mapping change would be noticed.
export function decodeDigits(s) {
  return String(s ?? '').replace(/[\uE031-\uE03A]/g, (c) => String(c.charCodeAt(0) - 0xe031))
}

// Card text may be cut with an ellipsis; display names vary by prefix/suffix
// ("万联易达" vs "北京万联易达互联科技"), so long names match as substrings.
export function normCompany(name) {
  return String(name ?? '').replace(/\s+/g, '').replace(/(\.\.\.|…)+$/, '')
}

export function sameCompany(a, b) {
  const x = normCompany(a)
  const y = normCompany(b)
  if (!x || !y) return false
  if (x === y) return true
  return x.length >= 3 && y.length >= 3 && (x.includes(y) || y.includes(x))
}

// Headhunter postings hide the employer; their chat opens under the agency's name, so
// the conversation cannot be found by the company on the card.
const HH_NAMED = /人力|猎头|人才服务|锐仕方达|科锐国际|万宝盛华/
const HH_VAGUE = /^(?:知名|头部|大型|上市)[^某]{0,6}(?:公司|企业|互联网|大厂)$/
const HH_MOU = /公司|企业|央企|集团|独角兽|获.*融资|融资.*亿|^某.{2,6}(?:知名|大型|中型|小型|上市)/

export function looksHeadhunter(company) {
  const c = normCompany(company)
  return HH_NAMED.test(c) || HH_VAGUE.test(c) || (c.includes('某') && HH_MOU.test(c))
}

export const DAILY_LIMIT = /今日[^。\n]{0,12}上限|已达[^。\n]{0,6}上限/
export const RISK = /安全验证|请完成验证|访问异常|操作频繁|账号异常|异常访问/

// ---- in-page readers ----

// { risk, loggedIn, limit } for whatever page is open.
export function pageState() {
  const text = (document.body?.innerText ?? '').slice(0, 3000)
  const risk = /安全验证|请完成验证|访问异常|操作频繁|账号异常|异常访问/.test(text) ||
    /security|verify|captcha/i.test(location.pathname)
  const loginURL = /\/web\/user\/|\/login/.test(location.pathname + location.search)
  const header = document.querySelector('.user-nav, .nav-header, header')
  const avatar = document.querySelector('.nav-figure, .user-info')
  const loggedIn = !loginURL && !!avatar && !/登录|注册/.test(header?.innerText ?? '')
  const limit = /今日[^。\n]{0,12}上限|已达[^。\n]{0,6}上限/.test(document.body?.innerText ?? '')
  return { risk, loggedIn, limit }
}

export function countCards() {
  return document.querySelectorAll('li.job-card-box').length
}

// `.boss-name` on a list card holds the company, not the recruiter.
export function readCards() {
  return [...document.querySelectorAll('li.job-card-box')].map((li) => ({
    title: li.querySelector('.job-name')?.textContent.trim() ?? '',
    company: li.querySelector('.boss-name')?.textContent.trim() ?? '',
    salary: li.querySelector('.job-salary')?.textContent.trim() ?? '',
    tags: [...li.querySelectorAll('.tag-list li')].map((t) => t.textContent.trim()),
    area: li.querySelector('.company-location')?.textContent.trim() ?? '',
    url: li.querySelector('a[href*="job_detail"]')?.href ?? '',
  })).filter((c) => c.url)
}

// null until the banner renders: a missing banner is "not loaded", never "rejected".
export function readDetail() {
  const banner = document.querySelector('.job-banner') ?? document.querySelector('.job-title')
  if (!banner) return null
  const btn = document.querySelector('a.btn-startchat') ?? document.querySelector('.btn-startchat')
  return {
    banner: banner.innerText.trim(),
    jd: (document.querySelector('.job-sec-text')?.innerText ?? '').trim().slice(0, 4000),
    button: btn?.textContent.trim() ?? '',
  }
}

export function buttonText() {
  const btn = document.querySelector('a.btn-startchat') ?? document.querySelector('.btn-startchat')
  return btn?.textContent.trim() ?? ''
}

export const BUTTON = { fresh: '立即沟通', contacted: /继续沟通|已沟通/ }

// After 120 chats a day, every 立即沟通 first asks "还剩N次沟通机会"; nothing happens
// until 好 is clicked. Marks that button for a real click; returns whether it exists.
export function markQuotaOk() {
  const dialog = [...document.querySelectorAll('[class*="dialog"]')]
    .find((d) => d.offsetParent !== null && /还剩\d+次沟通机会/.test(d.innerText))
  const ok = dialog && [...dialog.querySelectorAll('a, button, span')].find((b) => b.textContent.trim() === '好')
  document.querySelectorAll('[data-bja]').forEach((e) => e.removeAttribute('data-bja'))
  if (!ok) return false
  ok.setAttribute('data-bja', 'quota-ok')
  return true
}

// The anti-fraud notice ("求职防骗提醒") is closed with a button reading 我知道了.
export function markNoticeClose() {
  const b = [...document.querySelectorAll('span.gray, .dialog-footer button, button')]
    .find((e) => e.offsetParent !== null && e.textContent.includes('知道'))
  if (!b) return false
  b.setAttribute('data-bja', 'notice-close')
  return true
}

// ---- chat page ----

// The left list: one entry per conversation. The name box holds recruiter name, company
// and recruiter title, in that order. A status icon on the last line means the last
// message is ours (delivered or read); no icon means the other side spoke last.
export function readConversations() {
  return [...document.querySelectorAll('.friend-content')].map((item, index) => {
    const parts = [...item.querySelectorAll('.name-box > span')].map((s) => s.textContent.trim())
    const status = item.querySelector('.last-msg i.message-status')?.className ?? ''
    return {
      index,
      recruiter: parts[0] ?? '',
      company: parts[1] ?? '',
      recruiterTitle: parts[2] ?? '',
      time: item.querySelector('.time')?.textContent.trim() ?? '',
      last: item.querySelector('.last-msg-text')?.textContent.trim() ?? '',
      lastFromMe: !!status,
      theyRead: /status-read/.test(status),
      selected: item.classList.contains('selected'),
    }
  })
}

// Marks the conversation whose company matches, for a real click.
export function markConversation(arg) {
  const items = [...document.querySelectorAll('.friend-content')]
  document.querySelectorAll('[data-bja]').forEach((e) => e.removeAttribute('data-bja'))
  const el = arg.index !== undefined ? items[arg.index]
    : items.find((i) => (i.querySelector('.name-box')?.textContent ?? '').replace(/\s+/g, '').includes(arg.key))
  if (!el) return false
  el.setAttribute('data-bja', 'conversation')
  return true
}

// The open conversation: who it is with, and the text of our own messages in it.
export function readThread() {
  const head = document.querySelector('.chat-conversation .top-info-content') ?? document.querySelector('.chat-conversation .base-info')
  const editor = document.querySelector('.chat-conversation [contenteditable="true"]')
  const send = document.querySelector('.chat-conversation .btn-send')
  const msgs = [...document.querySelectorAll('.chat-record li.message-item')].map((li) => ({
    mine: li.classList.contains('item-myself'),
    text: (li.querySelector('.text-content') ?? li).innerText.trim(),
  }))
  return {
    head: (head?.innerText ?? '').replace(/\s+/g, ''),
    selected: (document.querySelector('.friend-content.selected .name-box')?.textContent ?? '').replace(/\s+/g, ''),
    editorLen: editor ? editor.innerText.trim().length : -1,
    sendReady: !!send && !send.classList.contains('disabled') && !send.disabled,
    messages: msgs,
  }
}

export function clearEditor() {
  const editor = document.querySelector('.chat-conversation [contenteditable="true"]')
  if (!editor) return false
  editor.focus()
  document.execCommand('selectAll')
  document.execCommand('delete')
  editor.dispatchEvent(new Event('input', { bubbles: true }))
  return true
}
