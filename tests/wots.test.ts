import assert from 'node:assert/strict'
import test from 'node:test'
import { createChains, createStatefulExample } from '../src/wots.ts'

test('the public WOTS+C example completes 32 chains and compresses their tips in order', async () => {
  const { rows, publicKey, sum } = await createChains()
  assert.equal(sum, 240)
  assert.equal(rows.length, 32)
  assert.equal(rows.reduce((n, row) => n + row.values.length - 1, 0), 240)
  for (const row of rows) assert.equal(row.start + row.values.length - 1, 15)
  // Independently computed using Node createHash and a big-endian address buffer.
  assert.equal(publicKey, '9171ca8d7f2413a2ff13320dbc4c6fef')
})

test('all eight chain examples lead to the same addressed stateful root', async () => {
  const { chains, example } = await createStatefulExample()
  assert.equal(example.root.digest, '598d5c683766b6c209faaf5ca6f6fc96')
  assert.equal(example.proofs.length, 8)
  for (const { leaf, matches } of example.proofs) {
    assert.equal(leaf.digest, chains[leaf.index].publicKey)
    assert.ok(matches)
  }
})
