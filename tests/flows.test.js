import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { startChrome, fixture } from './helpers/chrome.js'
import { chromeDriver } from '../src/drivers/chrome.js'
import { scanList, sendGreeting, inbox, where } from '../src/boss/flows.js'

let chrome, driver
const GREETING = '您好，我做了三年大模型应用开发，最近用 Python 搭了一套客服 Agent，上线后人工转接率降了 40%，和贵司这个岗位要做的事很接近，想聊聊。'

before(async () => {
  chrome = await startChrome()
  if (chrome) driver = await chromeDriver({ port: chrome.port })
})
after(async () => { driver?.close(); await chrome?.stop() })

const job = (params, company = '示例科技') =>
  ({ company, url: fixture(`job_detail/demo.html?company=${encodeURIComponent(company)}&${params}`) })

const chatHas = async (text) => driver.run((t) =>
  [...document.querySelectorAll('.chat-record li.item-myself')].some((li) => li.innerText.includes(t)), text)

test('list: scrolls until no growth, reads all cards', { timeout: 60000 }, async (t) => {
  if (!driver) return t.skip('no Chrome installed')
  const cards = await scanList(driver, fixture('web/geek/jobs/index.html'))
  assert.equal(cards.length, 15)
  assert.equal(cards[0].company, '公司A科技')
  assert.match(cards[0].url, /job_detail\/j0\.html$/)
  assert.match(cards[0].salary, /^[\uE031-\uE03A]+-[\uE031-\uE03A]+K$/)
})

test('send: chat opens on the new conversation', { timeout: 60000 }, async (t) => {
  if (!driver) return t.skip('no Chrome installed')
  where.chat = fixture('web/geek/chat/index.html')
  const r = await sendGreeting(driver, job(''), GREETING)
  assert.deepEqual(r, { status: 'sent' })
  assert.ok(await chatHas('转接率降了'))
})

test('send: quota dialog must be confirmed first', { timeout: 60000 }, async (t) => {
  if (!driver) return t.skip('no Chrome installed')
  const r = await sendGreeting(driver, job('quota=1'), GREETING)
  assert.equal(r.status, 'sent')
})

test('send: daily limit stops instead of failing', { timeout: 60000 }, async (t) => {
  if (!driver) return t.skip('no Chrome installed')
  const r = await sendGreeting(driver, job('limit=1'), GREETING)
  assert.equal(r.status, 'daily-limit')
})

test('send: no jump, notice closed, conversation found in the list', { timeout: 60000 }, async (t) => {
  if (!driver) return t.skip('no Chrome installed')
  where.chat = fixture('web/geek/chat/index.html?new=' + encodeURIComponent('示例科技') + '&select=0')
  const r = await sendGreeting(driver, job('stay=1'), GREETING)
  assert.equal(r.status, 'sent')
})

test('send: list shows no company, found by opening and checking the header', { timeout: 60000 }, async (t) => {
  if (!driver) return t.skip('no Chrome installed')
  const r = await sendGreeting(driver, job('select=0&anon=1', '匿名科技'), GREETING)
  assert.equal(r.status, 'sent')
  assert.ok(await chatHas('转接率降了'))
})

test('send: already contacted is reported, not resent', { timeout: 60000 }, async (t) => {
  if (!driver) return t.skip('no Chrome installed')
  const r = await sendGreeting(driver, job('btn=继续沟通'), GREETING)
  assert.equal(r.status, 'contacted')
})

test('send: retry after a failed attempt checks the thread, then sends', { timeout: 60000 }, async (t) => {
  if (!driver) return t.skip('no Chrome installed')
  where.chat = fixture('web/geek/chat/index.html?new=' + encodeURIComponent('示例科技') + '&select=0')
  const r = await sendGreeting(driver, job('btn=继续沟通'), GREETING, { retry: true })
  assert.equal(r.status, 'sent')
})

test('inbox: only conversations where the recruiter spoke last', { timeout: 60000 }, async (t) => {
  if (!driver) return t.skip('no Chrome installed')
  where.chat = fixture('web/geek/chat/index.html')
  const rows = await inbox(driver)
  assert.deepEqual(rows.map((r) => r.company), ['甲乙丙网络'])
  assert.equal(rows[0].last, '方便发一份简历吗？')
})
