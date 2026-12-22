/**
 * v6 回归：会话级搜索范围 kbScope（状态 / 提示词 / 工具层硬约束）+ 路由准入清单。
 * 用一个假 ctx 把 apply() 跑起来，拿到真实注册的 4 个工具，再带 exec.agent.id 调它们。
 * 运行：node test/v6.test.mjs
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as core from '../lib/core.js'
import { apply } from '../index.js'

let failures = 0
function ok(label, cond, detail) {
  if (cond) console.log('  ok   ' + label)
  else { failures += 1; console.log('  FAIL ' + label + (detail === undefined ? '' : ' — ' + detail)) }
}

const home = mkdtempSync(join(tmpdir(), 'world-tree-v6-'))
const root = join(home, 'knowledge')
try {
  core.ensureRoot(root)
  const lit = core.addKb(root, '文学', '')
  core.writeDoc(root, 'default', { path: '人物/默认角色.md', title: '默认角色', content: '只在默认库里的独特人物。' })
  core.writeDoc(root, lit.id, { path: '人物/文学角色.md', title: '文学角色', content: '只在文学库里的独特人物。' })

  console.log('\n[v6-1] kbScope 状态读写 / 空状态')
  ok('默认 kbScope 空', Array.isArray(core.readSessionState(root, 's0').kbScope) && core.readSessionState(root, 's0').kbScope.length === 0)
  core.writeSessionState(root, 's-state', { kbScope: [lit.id] })
  ok('kbScope 落盘', JSON.stringify(core.readSessionState(root, 's-state').kbScope) === JSON.stringify([lit.id]))
  ok('只有 kbScope 也会留记录', Object.prototype.hasOwnProperty.call(core.readSessionStates(root), 's-state'))
  core.writeSessionState(root, 's-state', { kbScope: [] })
  ok('kbScope 清空后空状态被删', !Object.prototype.hasOwnProperty.call(core.readSessionStates(root), 's-state'))

  console.log('\n[v6-2] 假 ctx 里 apply() → 四个工具 + prompt section')
  const tools = new Map()
  let promptSection = null
  let onEvent = null
  const ctx = {
    get(name) { return name === 'dshHomePath' ? home : undefined },
    effect(fn) { try { const d = fn(); return typeof d === 'function' ? d : () => {} } catch { return () => {} } },
    tools: { register(def) { tools.set(def.name, def); return () => {} } },
    systemPrompt: { section(def) { promptSection = def; return () => {} } },
    on(_name, handler) { onEvent = handler; return () => {} },
    inject() {},
  }
  apply(ctx)
  ok('4 tools registered', ['kb_search', 'kb_read', 'kb_outline', 'kb_write'].every((n) => tools.has(n)), [...tools.keys()].join(','))
  ok('prompt section captured', promptSection !== null && typeof promptSection.text === 'function')

  core.writeSessionState(root, 's-scope', { enabled: true, kbScope: [lit.id] })
  core.writeSessionState(root, 'other-session', { enabled: true })
  const exec = { agent: { id: 's-scope' } }
  const search = (args, ex = exec) => tools.get('kb_search').execute(args, ex)

  console.log('\n[v6-3] kb_search 只在范围内搜')
  const all = await search({ query: '独特人物', limit: 10 }, { agent: { id: 'other-session' } })
  ok('没设范围：两库都出现', all.includes('默认角色') && all.includes('文学角色'))
  const scoped = await search({ query: '独特人物', limit: 10 })
  ok('设了范围：只出现范围内的', scoped.includes('文学角色') && !scoped.includes('默认角色'), scoped.slice(0, 160))
  const outOfScope = await search({ query: '独特人物', kb: 'default' })
  ok('显式 kb 指向范围外 → 拒绝', outOfScope.includes('搜索范围') && outOfScope.includes('不含'), outOfScope.slice(0, 120))
  const inScope = await search({ query: '独特人物', kb: lit.id })
  ok('显式 kb 在范围内 → 可以', inScope.includes('文学角色') && !inScope.includes('默认角色'))

  console.log('\n[v6-4] kb_read / kb_outline 同样受限')
  const rd = await tools.get('kb_read').execute({ id: '人物/默认角色.md#0' }, exec)
  ok('kb_read(id) 范围外找不到', !rd.includes('只在默认库里的独特人物'))
  const rdKb = await tools.get('kb_read').execute({ doc: '人物/默认角色.md', kb: 'default' }, exec)
  ok('kb_read(kb=范围外) 被拒', rdKb.includes('搜索范围') && rdKb.includes('不含'))
  const rdDoc = await tools.get('kb_read').execute({ doc: '人物/默认角色.md' }, exec)
  ok('kb_read(doc) 不带 kb 只查范围内 → 找不到', rdDoc.includes('找不到文档'))
  const outline = await tools.get('kb_outline').execute({}, exec)
  ok('kb_outline 不传 kb → 只列范围内', outline.includes('文学') && outline.includes('搜索范围只包括上面这些库') && !outline.includes('知识库（default）'), outline.slice(0, 200))
  const outlineDoc = await tools.get('kb_outline').execute({ doc: '人物/默认角色.md' }, exec)
  ok('kb_outline(doc) 范围外找不到', outlineDoc.includes('找不到文档'))
  const outlineOut = await tools.get('kb_outline').execute({ kb: 'default' }, exec)
  ok('kb_outline(kb=范围外) 被拒', outlineOut.includes('搜索范围') && outlineOut.includes('不含'))

  console.log('\n[v6-5] world-tree:index 提示词跟着范围走')
  const textIn = promptSection.text({ session: { id: 's-scope' } })
  ok('提示词写明只能搜这些库', textIn.includes('只允许在这些库里查') && textIn.includes('文学') && textIn.includes(lit.id), textIn.slice(0, 200))
  ok('提示词不再列 default 库', !textIn.includes('知识库（default）'))
  const textOut = promptSection.text({ session: { id: 'other-session' } })
  ok('没设范围时仍列所有库', textOut.includes('可用库：') && textOut.includes('知识库（default）') && textOut.includes('文学'))

  console.log('\n[v6-6] 清掉范围 → 恢复全库可搜')
  core.writeSessionState(root, 's-scope', { kbScope: [] })
  const after = await search({ query: '独特人物', limit: 10 })
  ok('清空后两库都回来', after.includes('默认角色') && after.includes('文学角色'))

  console.log('\n[v6-7] 路由准入清单（给市场看的）')
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  ok('engines.dsh 有声明且 >=0.3.0-rc.1', pkg.engines?.dsh === '>=0.3.0-rc.1', String(pkg.engines?.dsh))
  const src = readFileSync(new URL('../index.js', import.meta.url), 'utf8')
  ok("webServer.register 带 auth: 'required'", src.includes("auth: 'required'") && src.includes('host.webServer.register('))
} finally {
  rmSync(home, { recursive: true, force: true })
}

console.log(failures === 0 ? '\n全部通过\n' : `\n${failures} 项失败\n`)
if (failures > 0) process.exitCode = 1
