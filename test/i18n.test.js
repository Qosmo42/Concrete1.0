import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const load = async lang => {
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true, value: { getItem: key => key === 'roundtable.language' ? lang : null },
  })
  try { return await import('../public/i18n.js?test=' + lang) }
  finally { delete globalThis.localStorage }
}

test('UI labels have English translations and preserve the original Chinese', async () => {
  const en = await load('en'), zh = await load('zh')
  for (const file of ['app', 'attach', 'editor', 'voice']) {
    for (const [, key] of read('public/' + file + '.js').matchAll(/\btr\('([^']+)'\)/g)) {
      assert.equal(zh.tr(key), key)
      assert.doesNotMatch(en.tr(key), /\p{Script=Han}/u, key)
    }
  }
  assert.equal(en.statusText('正在用 Chrome'), 'Using Chrome')
  assert.equal(en.tr('自定义内容'), '自定义内容')
})

test('Only unedited bundled workflows are translated', async () => {
  const en = await load('en'), zh = await load('zh')
  const original = { ...JSON.parse(read('pipelines/image-to-design.json')), id: 'image-to-design', builtin: true }
  const edited = { ...original, edited: true }
  const [translated, custom] = en.localizeFlows([original, edited])
  assert.equal(translated.name, 'Mockup to Figma')
  assert.equal(translated.nodes[0].title, 'Create mockup')
  assert.equal(custom, edited)
  assert.equal(zh.localizeFlows([original])[0].name, '出图 → 设计稿')
})
