import { test } from 'node:test'
import assert from 'node:assert/strict'
import { egoDriver } from '../src/drivers/ego.js'
import { parse } from '../src/cli.js'

test('ego driver maps the interface onto an ego Page', async () => {
  const calls = []
  const page = {
    goto: async (u) => calls.push(['goto', u]),
    url: async () => 'https://x',
    evaluate: async (fn, arg) => (arg === '#missing' ? null : { x: 10, y: 20 }),
    mouse: { click: async (x, y, o) => calls.push(['click', x, y, o.label]), move: async () => {}, wheel: async (dx, dy) => calls.push(['wheel', dy]) },
    keyboard: { insertText: async (t) => calls.push(['text', t]), press: async (k) => calls.push(['press', k]) },
  }
  const d = egoDriver({}, page)
  await d.goto('https://a')
  assert.equal(await d.click('#btn', 'send'), true)
  assert.equal(await d.click('#missing'), false)
  await d.insertText('你好')
  await d.wheel(900)
  assert.deepEqual(calls, [['goto', 'https://a'], ['click', 10, 20, 'send'], ['text', '你好'], ['wheel', 900]])
})

test('cli flags', () => {
  assert.deepEqual(parse(['send', '--date', '20261221', '--budget', '3300']), { cmd: 'send', o: { date: '20261221', budget: '3300' } })
  assert.deepEqual(parse(['approve', '--note', '发']), { cmd: 'approve', o: { note: '发' } })
  assert.throws(() => parse(['scan', 'oops']), /unexpected argument/)
})
