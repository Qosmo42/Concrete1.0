import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { markdown } from '../public/markdown.js'
import { tidy } from '../src/speech.js'

// 要在第一个 test 之前启动：顶层 await 会让收尾提前执行
const port = 20000 + Math.floor(Math.random() * 20000)
// 假的 osascript 和 open，测试时不真的弹窗
const bin = mkdtempSync(join(tmpdir(), 'roundtable-bin-')), log = join(bin, 'log')
writeFileSync(join(bin, 'osascript'), `#!/bin/sh\nprintf '%s|' "$@" > '${log}'\nsleep 0.3\n[ -f '${bin}/cancel' ] || echo '/tmp/新 项目/'\n`, { mode: 0o755 })
// 假的录音工具：录音内容是 quiet 就当没声音
writeFileSync(join(bin, 'ffmpeg'), `#!/bin/sh\ndirname "$4" > '${bin}/voice-dir'\ngrep -q quiet "$4" && echo 'max_volume: -91.0 dB' >&2 || echo 'max_volume: -6.0 dB' >&2\n`, { mode: 0o755 })
writeFileSync(join(bin, 'whisper-cli'), `#!/bin/sh\necho ' 你好,今天聊什么?'\necho ' [音乐]'\n`, { mode: 0o755 })
writeFileSync(join(bin, 'open'), `#!/bin/sh\nprintf '%s|' "$@" > '${log}'\n`, { mode: 0o755 })
const child = spawn(process.execPath, [join(import.meta.dirname, '../src/server.js')], {
  env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, PORT: port, ROUNDTABLE_WHISPER_MODEL: join(bin, 'model'), ROUNDTABLE_PROJECTS: join(bin, 'projects'), ROUNDTABLE_DATA: mkdtempSync(join(tmpdir(), 'roundtable-web-')) }, stdio: ['ignore', 'pipe', 'inherit'],
})
after(() => child.kill())
await new Promise(r => child.stdout.once('data', r))

test('Markdown：不执行 AI 输出里的 HTML 和危险链接', () => {
  assert.equal(markdown('<img src=x onerror=alert(1)>'), '<p>&lt;img src=x onerror=alert(1)&gt;</p>')
  assert.doesNotMatch(markdown('[x](javascript:alert(1))'), /href/)
  assert.doesNotMatch(markdown('https://a.com/"onmouseover="x'), /"onmouseover/)
})
test('Markdown：列表、代码、表格', () => {
  assert.equal(markdown('- a\n  - b\n- c'), '<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>')
  assert.equal(markdown('```js\n**x**\n```'), '<pre><code>**x**</code></pre>')
  assert.match(markdown('|a|b|\n|-|-|\n|1|2|'), /<th>a<\/th>.*<td>2<\/td>/)
  assert.equal(markdown('**粗** `c`'), '<p><strong>粗</strong> <code>c</code></p>')
})

const call = (method, path, headers = {}, body, to = port) => new Promise((resolve, reject) => {
  const req = request({ port: to, host: '127.0.0.1', agent: false, method, path, headers: { host: `localhost:${port}`, ...headers } }, res => {
    let s = ''; res.on('data', d => { s += d }); res.on('end', () => resolve({ code: res.statusCode, body: s, cookie: res.headers['set-cookie']?.[0] }))
  })
  req.on('error', reject); req.end(body)
})
const JSON_TYPE = { 'content-type': 'application/json' }

test('服务器：挡住其他网站的请求', async () => {
  assert.equal((await call('GET', '/')).code, 200)
  assert.equal((await call('GET', '/api/conversations', { host: 'evil.com' })).code, 403)
  assert.equal((await call('POST', '/api/conversations', { ...JSON_TYPE, origin: 'http://evil.com' }, '{}')).code, 403)
  assert.equal((await call('POST', '/api/conversations', { 'content-type': 'text/plain' }, '{}')).code, 403)
})
test('服务器：文件夹不存在、路径越界', async () => {
  const bad = await call('POST', '/api/conversations', JSON_TYPE, '{"cwd":"/no/such/dir"}')
  assert.equal(bad.code, 400); assert.match(bad.body, /找不到这个文件夹/)
  assert.equal((await call('GET', '/files/../../package.json')).code, 404)
  assert.equal((await call('GET', '/files/x/..%2f..%2fpackage.json')).code, 404)
  assert.equal((await call('POST', '/api/conversations', JSON_TYPE, '{}')).code, 200)
})

test('服务器：上传附件，别的网站传不了', async () => {
  const bin = { 'content-type': 'application/octet-stream' }
  const ok = await call('POST', `/api/uploads?name=${encodeURIComponent('../../笔记.txt')}`, bin, '你好')
  assert.equal(ok.code, 200); const info = JSON.parse(ok.body); assert.equal(info.name, '笔记.txt'); assert.equal(info.chars, 2)
  assert.equal((await call('POST', '/api/uploads?name=a.txt', { ...bin, origin: 'http://evil.com' }, 'x')).code, 403)
  assert.equal((await call('POST', '/api/uploads?name=a.txt', { 'content-type': 'text/plain' }, 'x')).code, 403)
  assert.equal((await call('GET', `/uploads/${info.id}/0`)).code, 404)
})

test('服务器：网页文件都拿得到，别的拿不到', async () => {
  for (const f of ['app.js', 'attach.js', 'editor.js', 'drag.js', 'markdown.js', 'motion.js', 'gsap.js', 'style.css', 'icons.css', 'voice.js', 'noto-sans-sc-400.woff2', 'noto-sans-sc-700.woff2', 'roboto-mono.woff2', 'hero.webp', 'host.webp', 'robot.webp', 'cat.webp']) assert.equal((await call('GET', `/${f}`)).code, 200, f)
  for (const f of ['/../package.json', '/package.json', '/..%2fsrc%2fserver.js']) assert.equal((await call('GET', f)).code, 404)
})

test('语音：转成文字，录音用完就删，没声音要说清楚', async () => {
  const bytes = { 'content-type': 'application/octet-stream' }
  assert.equal(JSON.parse((await call('GET', '/api/setup')).body).speech, true)
  assert.deepEqual(JSON.parse((await call('POST', '/api/transcribe?lang=zh', bytes, 'voice')).body), { text: '你好，今天聊什么？' })
  assert.equal(existsSync(readFileSync(join(bin, 'voice-dir'), 'utf8').trim()), false)
  const quiet = await call('POST', '/api/transcribe?lang=zh', bytes, 'quiet')
  assert.equal(quiet.code, 400); assert.match(quiet.body, /没有听到声音/)
  assert.equal(existsSync(readFileSync(join(bin, 'voice-dir'), 'utf8').trim()), false)
  assert.equal(tidy(['Version 2.5, ok?', 'next line']), 'Version 2.5, ok? next line')
})

test('服务器：弹窗选文件夹、在访达里打开', { skip: process.platform !== 'darwin' }, async () => {
  const pick = data => call('POST', '/api/folder', JSON_TYPE, JSON.stringify(data))
  const [first, second] = await Promise.all([pick({ start: tmpdir() }), new Promise(r => setTimeout(r, 100)).then(() => pick({}))])
  assert.equal(JSON.parse(first.body).path, '/tmp/新 项目'); assert.match(readFileSync(log, 'utf8'), new RegExp(`folder\\.jxa\\.js\\|.*新建\\|${tmpdir()}\\|`))
  assert.equal(second.code, 400); assert.match(second.body, /已经打开了/)
  writeFileSync(join(bin, 'cancel'), '')
  assert.equal(JSON.parse((await pick({ start: '/no/such/dir', english: true })).body).path, ''); assert.match(readFileSync(log, 'utf8'), /create a new one\|$/)
  assert.equal((await call('POST', '/api/folder', { ...JSON_TYPE, origin: 'http://evil.com' }, '{}')).code, 403)
  const conv = JSON.parse((await call('POST', '/api/conversations', JSON_TYPE, JSON.stringify({ cwd: bin }))).body)
  assert.equal((await call('POST', `/api/conversations/${conv.id}/folder`, JSON_TYPE, '{}')).code, 200); assert.equal(readFileSync(log, 'utf8'), `-a|Finder|${bin}|`)
})

test('流程画布：新建立即分配对话和目录，不允许用旧对话跨画布发送', async () => {
  const post = (path, data = {}) => call('POST', path, JSON_TYPE, JSON.stringify(data))
  const make = async () => JSON.parse((await post('/api/flows', { name: '同名' })).body).id
  const [a, b] = await Promise.all([make(), make()])
  const chats = JSON.parse((await call('GET', '/api/conversations')).body)
  const first = chats.find(c => c.flowId === a), second = chats.find(c => c.flowId === b)
  assert.notEqual(first.id, second.id)
  assert.notEqual(first.cwd, second.cwd)
  const open = async (id, data) => JSON.parse((await post('/api/flows/' + id + '/workspace', data)).body).conversation
  assert.equal((await open(a, { conversationId: second.id })).id, first.id)
  const msg = '/api/conversations/' + first.id + '/messages'
  assert.equal((await post(msg, { mode: 'pipeline', pipeline: b })).code, 400)
  assert.equal((await post(msg, { mode: 'single', provider: 'codex', text: 'x' })).code, 400)
  const next = await open(a, { fresh: true })
  assert.notEqual(next.id, first.id)
  assert.notEqual(next.cwd, first.cwd)
  assert.equal((await open(a)).id, next.id)
  assert.equal((await open(a, { conversationId: first.id })).id, first.id)
  assert.equal((await post('/api/conversations/' + next.id + '/cwd', { cwd: second.cwd })).code, 400)
})
