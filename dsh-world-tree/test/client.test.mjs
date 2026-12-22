/**
 * client.js 冒烟测试：模块能注册、factory 能物化、apply 能挂上两个插槽；文案 key 在 zh/en 两本词典里都齐。
 * 运行：node test/client.test.mjs
 * 不需要浏览器：用一个假的 window.__ModuleLoader__ 接住注册，再给一个只有 createElement 的假 React。
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

let failures = 0
function ok(label, cond, detail) {
  if (cond) console.log('  ok   ' + label)
  else { failures += 1; console.log('  FAIL ' + label + (detail === undefined ? '' : ' — ' + detail)) }
}

const source = readFileSync(fileURLToPath(new URL('../client.js', import.meta.url)), 'utf8')

console.log('\n[client-1] 模块注册 + 物化 + apply')
let definition
globalThis.window = { __ModuleLoader__: { load(def) { definition = def } } }
await import('../client.js')
ok('registered id', definition !== undefined && definition.id === 'dsh-world-tree')
const fakeReact = { createElement(type, props) { return { type, props } } }
let mod
try {
  mod = definition.factory((id) => {
    if (id === 'react') return fakeReact
    throw new Error('unexpected require: ' + id)
  })
  ok('factory materializes', mod !== undefined && typeof mod.apply === 'function')
} catch (error) {
  ok('factory materializes', false, String(error))
}

const slots = []
const ctx = {
  get() { return undefined },
  effect() {},
  slots: {
    inject(_name, cb) { cb() },
    register(meta, comp) { slots.push([meta.name, comp && comp.name]); return () => {} },
  },
}
try {
  mod.apply(ctx)
  ok('slots registered', slots.length === 2, JSON.stringify(slots))
  ok('settings.section → WorldTreeSettings', slots.some(([n, c]) => n === 'settings.section' && c === 'WorldTreeSettings'), JSON.stringify(slots))
  ok('conversation.input.left → KnowledgeDock', slots.some(([n, c]) => n === 'conversation.input.left' && c === 'KnowledgeDock'), JSON.stringify(slots))
} catch (error) {
  ok('apply runs', false, String(error))
}

console.log('\n[client-2] 词典：zh / en 键一致，字面量 tr() key 都在')
const dictStart = source.indexOf('const DICTS = {')
const dictEnd = source.indexOf('let localeRef', dictStart)
const dictBlock = source.slice(dictStart, dictEnd)
const enAt = dictBlock.indexOf('\n      en: {')
const zhBlock = dictBlock.slice(0, enAt)
const enBlock = dictBlock.slice(enAt)
const keysOf = (block) => [...block.matchAll(/^\s*'([^']+)':/gm)].map((m) => m[1])
const zhKeys = new Set(keysOf(zhBlock))
const enKeys = new Set(keysOf(enBlock))
ok('zh keys > 50', zhKeys.size > 50, String(zhKeys.size))
ok('zh / en same keys', zhKeys.size === enKeys.size && [...zhKeys].every((k) => enKeys.has(k)),
  JSON.stringify([...zhKeys].filter((k) => !enKeys.has(k)).slice(0, 5)) + ' / ' + JSON.stringify([...enKeys].filter((k) => !zhKeys.has(k)).slice(0, 5)))
const used = new Set([...source.matchAll(/\btr\('([^']+)'\)/g)].map((m) => m[1]))
const missing = [...used].filter((k) => !zhKeys.has(k))
ok('literal tr() keys all exist', missing.length === 0, JSON.stringify(missing))

console.log(failures === 0 ? '\n全部通过\n' : `\n${failures} 项失败\n`)
if (failures > 0) process.exitCode = 1
