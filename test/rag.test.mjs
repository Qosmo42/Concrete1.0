import test from 'node:test'
import assert from 'node:assert/strict'
import { chunkText, ftsQuery, rrf, splitSubqueries } from '../src/chunk.mjs'

test('chunkText returns nothing for empty input', () => {
  assert.deepEqual(chunkText('   \n\n '), [])
})

test('chunkText keeps short text as one chunk', () => {
  assert.deepEqual(chunkText('企业版支持私有化部署。'), ['企业版支持私有化部署。'])
})

test('chunkText splits long text into overlapping chunks', () => {
  const text = Array.from({ length: 30 }, (_, i) => `第${i + 1}句话介绍企业版的一个功能。`).join('')
  const chunks = chunkText(text, { size: 80, overlap: 20 })
  assert.ok(chunks.length > 2)
  for (const chunk of chunks) assert.ok(chunk.length <= 120)
  assert.ok(chunks[0].slice(-10) && chunks[1].includes(chunks[0].slice(-10)))
})

test('ftsQuery builds trigram OR expressions for Chinese', () => {
  const query = ftsQuery('企业版多少钱？支持私有化部署吗')
  assert.ok(query.includes('企业版'))
  assert.ok(query.includes('私有化'))
  assert.ok(query.includes(' OR '))
})

test('ftsQuery returns null when every term is shorter than a trigram', () => {
  assert.equal(ftsQuery('价格？'), null)
})

test('rrf favours items that appear in both lists', () => {
  const fused = rrf([[1, 2, 3], [3, 1, 4]])
  assert.equal(fused[0][0], 1)
  assert.ok(fused.find(([id]) => id === 3)[1] > fused.find(([id]) => id === 2)[1])
})

test('splitSubqueries decomposes a two-part question', () => {
  assert.deepEqual(splitSubqueries('企业版多少钱？支持私有化部署吗？'), ['企业版多少钱', '支持私有化部署吗'])
})

test('splitSubqueries leaves a single question alone', () => {
  assert.deepEqual(splitSubqueries('审计日志保存多久？'), ['审计日志保存多久？'])
})
