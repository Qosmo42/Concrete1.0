// Multi-step page work on BOSS: scroll a list, read one job, send one greeting, read the
// inbox. Each returns a plain result; deciding what to do with it is pipeline.js's job.

import { sleep, waitFor } from '../drivers/driver.js'
import * as site from './site.js'

// Tests point this at a local fixture page.
export const where = { chat: site.CHAT_URL }

export class Halt extends Error {
  constructor(reason, detail = '') { super(`${reason}${detail ? `: ${detail}` : ''}`); this.reason = reason }
}

// Throws Halt('risk' | 'login') when the page says so; list pages are where login shows.
// The avatar renders a moment after load, so "signed out" is only believed after 10s.
export async function guard(driver, { needLogin = false } = {}) {
  const end = Date.now() + (needLogin ? 10000 : 0)
  for (;;) {
    const s = await driver.run(site.pageState)
    if (s.risk) throw new Halt('risk', await driver.url())
    if (!needLogin || s.loggedIn) return s
    if (Date.now() > end) throw new Halt('login')
    await sleep(500)
  }
}

// Infinite scroll: a real wheel event loads more; stop after 6 turns without growth.
export async function scanList(driver, url, { maxTurns = 30 } = {}) {
  await driver.goto(url)
  await waitFor(driver, site.countCards, null, { timeoutMs: 15000 })
  await guard(driver, { needLogin: true })
  let last = 0
  let still = 0
  for (let turn = 0; turn < maxTurns && still < 6; turn++) {
    await driver.wheel(900)
    await sleep(1200)
    const n = await driver.run(site.countCards)
    still = n > last ? 0 : still + 1
    last = n
  }
  return driver.run(site.readCards)
}

// { banner, jd, button } or Halt / null when the page never rendered.
export async function readJob(driver, url) {
  await driver.goto(url)
  const d = await waitFor(driver, site.readDetail, null, { timeoutMs: 12000 })
  if (!d) { await guard(driver, { needLogin: true }); return null }
  return d
}

// A short slice of our own greeting that identifies it in the thread. Skips the opening
// characters, which tend to be the same polite start in every message.
export function fingerprint(text) {
  const t = String(text).replace(/\s+/g, '')
  return t.length > 20 ? t.slice(4, 16) : t
}

function onTarget(thread, key) {
  return !!key && (thread.selected.includes(key) || thread.head.includes(key))
}

// Find the conversation with this company in the chat page's left list.
async function openConversation(driver, key, { trustSelected = false } = {}) {
  const ready = await waitFor(driver, () => document.querySelectorAll('.friend-content').length, null, { timeoutMs: 10000 })
  if (!ready) return false
  // Right after 立即沟通, BOSS usually lands on the new conversation already.
  const now = await waitFor(driver, (k) => {
    const sel = (document.querySelector('.friend-content.selected .name-box')?.textContent ?? '').replace(/\s+/g, '')
    const head = (document.querySelector('.chat-conversation .top-info-content')?.innerText ?? '').replace(/\s+/g, '')
    return (k.trust && sel) || sel.includes(k.key) || head.includes(k.key)
  }, { key, trust: trustSelected }, { timeoutMs: 3000 })
  if (now) return true
  if (await driver.run(site.markConversation, { key })) {
    await driver.click('[data-bja="conversation"]', 'open conversation')
    for (const end = Date.now() + 8000; Date.now() < end; await sleep(500)) {
      if (onTarget(await driver.run(site.readThread), key)) return true
    }
  }
  // Some recruiters show only their name in the list: open the newest few and check the header.
  for (let i = 0; i < 8; i++) {
    if (!(await driver.run(site.markConversation, { index: i }))) break
    await driver.click('[data-bja="conversation"]', 'check conversation')
    await sleep(1500)
    if (onTarget(await driver.run(site.readThread), key)) return true
  }
  return false
}

async function waitForThread(driver) {
  await sleep(1500)
  return driver.run(site.readThread)
}

function mineContains(thread, phrase) {
  return thread.messages.some((m) => m.mine && m.text.replace(/\s+/g, '').includes(phrase))
}

// Type and send into the open conversation, then prove it landed.
async function typeAndSend(driver, text, { key, links, trustSelected }) {
  const phrase = fingerprint(text)
  await driver.click('.chat-conversation [contenteditable="true"]', 'focus message box')
  await driver.run(site.clearEditor)
  await driver.insertText(text)
  const filled = await driver.run(site.readThread)
  if (filled.editorLen < Math.min(50, [...text].length * 0.8)) return { ok: false, detail: '填充失败' }

  // A synthetic el.click() does not send; only a trusted click does. Retry a few times
  // and take an empty box as the sign it went.
  for (let attempt = 0; attempt < 3; attempt++) {
    const ready = await waitFor(driver, () => {
      const b = document.querySelector('.chat-conversation .btn-send')
      return b && !b.classList.contains('disabled') && !b.disabled
    }, null, { timeoutMs: 6000 })
    if (!ready) {
      if ((await driver.run(site.readThread)).editorLen === 0) break
      return { ok: false, detail: '发送键未激活' }
    }
    await driver.click('.chat-conversation .btn-send', 'send greeting')
    const cleared = await waitFor(driver, () => {
      const e = document.querySelector('.chat-conversation [contenteditable="true"]')
      return e && e.innerText.trim().length === 0
    }, null, { timeoutMs: 3000 })
    if (cleared) break
  }

  for (let check = 0; check < 3; check++) {
    const t = await driver.run(site.readThread)
    const allLinks = (links ?? []).every((l) => t.messages.some((m) => m.mine && m.text.includes(l.replace(/^https?:\/\//, ''))))
    if ((trustSelected || onTarget(t, key)) && t.editorLen === 0 && mineContains(t, phrase) && allLinks) {
      return { ok: true }
    }
    await sleep(1200)
  }
  return { ok: false, detail: '发送后核对不过' }
}

// One job, start to finish. Result status:
//   sent | contacted (BOSS says we talked before) | daily-limit | failed (retry next round)
export async function sendGreeting(driver, job, text, { links = [], retry = false } = {}) {
  const d = await readJob(driver, job.url)
  if (!d) return { status: 'failed', detail: '详情页未加载' }
  const key = site.normCompany(job.company)
  const trustSelected = !!job.headhunter

  if (site.BUTTON.contacted.test(d.button)) {
    if (!retry) return { status: 'contacted' }
    // An earlier attempt opened the chat but may not have sent: look before resending.
    await driver.goto(where.chat)
    if (!(await openConversation(driver, key))) return { status: 'failed', detail: '会话未找到' }
    if (mineContains(await waitForThread(driver), fingerprint(text))) return { status: 'sent', detail: '之前已发出' }
  } else if (d.button === site.BUTTON.fresh) {
    await driver.click('a.btn-startchat, .btn-startchat', 'start chat')
    let moved = false
    const end = Date.now() + 12000
    while (Date.now() < end) {
      if (await driver.run(site.markQuotaOk)) await driver.click('[data-bja="quota-ok"]', 'confirm chat quota')
      const url = await driver.url()
      if (url.includes('/web/geek/chat')) { moved = true; break }
      if (site.BUTTON.contacted.test(await driver.run(site.buttonText))) { moved = true; break }
      await sleep(600)
    }
    if (!moved) {
      const s = await guard(driver)
      return s.limit ? { status: 'daily-limit' } : { status: 'failed', detail: '点击后按钮未变' }
    }
    if (!(await driver.url()).includes('/web/geek/chat')) {
      if (await driver.run(site.markNoticeClose)) { await driver.click('[data-bja="notice-close"]', 'close notice'); await sleep(2000) }
      await driver.goto(where.chat)
    }
    if (!(await openConversation(driver, key, { trustSelected }))) return { status: 'failed', detail: '会话未找到' }
  } else {
    return { status: 'failed', detail: `按钮异常「${d.button}」` }
  }

  const r = await typeAndSend(driver, text, { key, links, trustSelected })
  return r.ok ? { status: 'sent' } : { status: 'failed', detail: r.detail }
}

// Conversations where the other side spoke last, newest first as BOSS lists them.
export async function inbox(driver) {
  await driver.goto(where.chat)
  await waitFor(driver, () => document.querySelectorAll('.friend-content').length, null, { timeoutMs: 15000 })
  await guard(driver)
  return (await driver.run(site.readConversations)).filter((c) => !c.lastFromMe)
}

// Open one conversation and return its messages. Opening marks it read for the recruiter.
export async function readConversation(driver, company) {
  await driver.goto(where.chat)
  if (!(await openConversation(driver, site.normCompany(company)))) return null
  const t = await waitForThread(driver)
  return t.messages
}

// Send a reply the person approved into an existing conversation.
export async function sendReply(driver, company, text) {
  const key = site.normCompany(company)
  await driver.goto(where.chat)
  if (!(await openConversation(driver, key))) return { status: 'failed', detail: '会话未找到' }
  const r = await typeAndSend(driver, text, { key })
  return r.ok ? { status: 'sent' } : { status: 'failed', detail: r.detail }
}
