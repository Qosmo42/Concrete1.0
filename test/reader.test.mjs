import test from 'node:test'
import assert from 'node:assert/strict'
import {
  geometry,
  pageAt,
  viewportPages,
  trimCache,
  historyStack,
  fold,
  matches,
  offsets,
} from '../media/reader.mjs'

test('Virtual pages handle mixed dimensions, gaps and very long documents', () => {
  const pages = Array.from({ length: 10000 }, (_, i) => ({ w: 600, h: i % 2 ? 500 : 800 }))
  const size = geometry(pages, 624, 824, 'width')
  assert.equal(size.height, 6620012)
  assert.equal(pageAt(pages, -20), 0)
  assert.equal(pageAt(pages, 823), 0)
  assert.equal(pageAt(pages, 824), 1)
  assert.equal(pageAt(pages, Infinity), 9999)
  const { visible, nearby } = viewportPages(pages, pages[9801].top, 820)
  assert.deepEqual(visible, [pages[9801], pages[9802]])
  assert.deepEqual(nearby, [pages[9800]])
  geometry(pages, 624, 424, 'page')
  assert.equal(pages[0].scale, 0.5)
  assert.equal(pages[1].scale, 0.8)
  assert.equal(geometry(pages, 624, 424, 2).width, 1224)
})
test('Cache eviction preserves the viewport and obeys both page and byte limits', () => {
  const pages = [3, 2, 1, 2].map((bytes) => ({ bytes }))
  const cache = new Set(pages)
  const removed = []
  const trim = (limit, bytes) =>
    trimCache(cache, new Set([pages[0]]), (p) => removed.push(p), limit, bytes)
  assert.equal(trim(3, 8), 2)
  assert.deepEqual(removed, [pages[1]])
  assert.equal(trim(3, 5), 0)
  assert.deepEqual([...cache], [pages[0], pages[3]])
  assert.equal(trim(3, 2), -1)
  assert.deepEqual([...cache], [pages[0]])
})
test('Back and forward preserve both offsets and discard an obsolete forward branch', () => {
  const history = historyStack()
  const a = { page: 20, x: 15, y: 440 },
    b = { page: 2, x: 0, y: 60 }
  history.push(a)
  history.push(a)
  assert.deepEqual(history.move(true, b), a)
  assert(!history.canBack)
  assert.deepEqual(history.move(false, a), b)
  history.move(true, b)
  history.push(a)
  assert(!history.canForward)
})
test('Cross-run matches preserve ligatures, CJK and UTF-16 text offsets', () => {
  const items = ['中 文', '\n𝛼 ', 'ﬁnA', 'l']
  const query = fold('文 α fiNAL')
  const text = items.map(fold).join('')
  assert.deepEqual(matches(text, query, 100), [1])
  const map = offsets(items)
  assert.equal(map.length, text.length)
  assert.deepEqual(map[1], { i: 0, start: 2, end: 3 })
  assert.deepEqual(map[2], { i: 1, start: 1, end: 3 })
  assert.deepEqual(map[3], map[4])
  assert.deepEqual(map.at(-1), { i: 3, start: 0, end: 1 })
  assert.deepEqual(matches('aaaaa', 'a', 2), [0, 1])
  assert.deepEqual(matches('abc', '', 100), [])
})
