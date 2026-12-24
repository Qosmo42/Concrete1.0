import { test } from 'node:test'
import assert from 'node:assert/strict'
import { check, toHTML, frontmatter } from '../src/resume.js'

const JD = `---
keywords: [Python, Agent|智能体, RAG, Kubernetes]
---
岗位描述`
const RESUME = `---
version: v1
---
> 编辑备注，不进 PDF
# 张三
## 经历
- 用 Python 搭了 3 个 Agent，日调用 2 万次
- RAG 检索准确率从 61% 提到 84%
- 带 4 人小组
- 上线 12 个工具
- 成本降 30%
`

test('frontmatter lists in both styles', () => {
  assert.deepEqual(frontmatter('---\na: [x, y]\nb:\n  - p\n  - q\n---\nbody').data, { a: ['x', 'y'], b: ['p', 'q'] })
})

test('coverage, numbers and banned words', () => {
  const r = check(RESUME, JD)
  assert.equal(r.coverage, 0.75)
  assert.deepEqual(r.missing, ['Kubernetes'])
  assert.equal(r.numbered, 5)
  assert.equal(r.pass, false)
  assert.equal(check(RESUME, JD, { minCoverage: 0.75 }).pass, true)
  assert.deepEqual(check(RESUME, JD, { minCoverage: 0.7, banned: ['带'] }).bannedHits, ['带'])
})

test('HTML keeps content, drops editorial notes, escapes markup', () => {
  const h = toHTML(RESUME + '\n- <script>x</script>')
  assert.match(h, /<h1>张三<\/h1>/)
  assert.doesNotMatch(h, /编辑备注/)
  assert.match(h, /&lt;script&gt;/)
})
