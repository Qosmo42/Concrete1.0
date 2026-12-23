import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { authenticationPath, createExample, createLetterExample, fingerprint, reconstruct } from '../src/merkle.ts'
import { spanOf } from '../src/notation.ts'

const { tree, proofs, root } = await createExample()
const sha = (value: string | Buffer) => createHash('sha256').update(value).digest()
const expectedRoot = '6ab1c9154d12e52bb63fc6fabb078ee6ba8a0d94e65b1d6c01922501bf57335c'

test('changing F to f changes only its ancestors and the displayed bits match the proof', async () => {
  const original = await createLetterExample()
  const edited = await createLetterExample('ABCDEfGH')
  assert.equal(edited.proofs[5].leaf.digest, sha('f').toString('hex'))
  for (const [level, nodes] of edited.tree.entries()) {
    const changed = nodes.filter(node => node.digest !== original.tree[level][node.index].digest)
    assert.deepEqual(changed.map(node => node.index), [5 >> level])
  }
  const proofRoot = edited.proofs[5].steps.at(-1)!.parent.digest
  assert.equal(proofRoot, '6162281fb818f43b7aba71a895a2615c182373ad2441a53216a97b7982a5ebd3')
  const bits = fingerprint(edited.root.digest)
  assert.equal(bits, BigInt('0x' + proofRoot).toString(2).padStart(256, '0'))
  const initial = fingerprint(original.root.digest)
  assert.equal(Array.from(bits).filter((bit, i) => bit !== initial[i]).length, 131)
})

test('the displayed digests match independent UTF-8 and raw-byte SHA-256 calculations', () => {
  assert.deepEqual(tree.map(row => row.length), [8, 4, 2, 1])
  let row = Array.from({ length: 8 }, (_, i) => sha(`Leaf ${i}`))
  tree.forEach((level, height) => {
    assert.deepEqual(level, row.map((bytes, index) => ({
      level: height, index, digest: bytes.toString('hex'),
    })))
    row = Array.from({ length: Math.floor(row.length / 2) }, (_, i) =>
      sha(Buffer.concat(row.slice(2 * i, 2 * i + 2))))
  })
  assert.equal(root.digest, expectedRoot)
})

test('every proof supplies the exact three disjoint sibling subtrees from bottom to top', () => {
  const paths = [
    ['1', '2–3', '4–7'], ['0', '2–3', '4–7'],
    ['3', '0–1', '4–7'], ['2', '0–1', '4–7'],
    ['5', '6–7', '0–3'], ['4', '6–7', '0–3'],
    ['7', '4–5', '0–3'], ['6', '4–5', '0–3'],
  ]
  for (const [index, expected] of paths.entries()) {
    const siblings = authenticationPath(tree, index)
    assert.deepEqual(siblings.map(spanOf), expected)
    assert.deepEqual(siblings.map(node => node.level), [0, 1, 2])
    siblings.forEach(s => assert.equal(s, tree[s.level][s.index]))
  }
})

test('all eight paths reconstruct the expected parents in left-to-right order', () => {
  const positions = ['LLL', 'RLL', 'LRL', 'RRL', 'LLR', 'RLR', 'LRR', 'RRR']
  assert.equal(proofs.length, 8)
  for (const [i, { steps, matches, leaf, siblings }] of proofs.entries()) {
    assert.equal(matches, true)
    let current = leaf
    assert.equal(steps.length, 3)
    for (const [level, { left, right, parent }] of steps.entries()) {
      const ordered = positions[i][level] === 'L' ? [current, siblings[level]] : [siblings[level], current]
      assert.deepEqual([left, right], ordered)
      assert.deepEqual(parent, tree[level + 1][Math.floor(i / 2 ** (level + 1))])
      current = parent
    }
    assert.equal(current.digest, expectedRoot)
  }
})

test('a changed leaf, position, sibling, or proof order fails to reproduce the root', async () => {
  for (const { leaf, siblings } of proofs) {
    const path = siblings.map(s => s.digest)
    const check = async (index: number, start: string, other: string[]) => {
      const trace = await reconstruct(index, start, other)
      assert.notEqual(trace.at(-1)!.parent.digest, expectedRoot)
    }
    await check(leaf.index, '00'.repeat(32), path)
    await check(leaf.index, leaf.digest, path.toReversed())
    for (let level = 0; level < 3; level++) {
      await check(leaf.index ^ (1 << level), leaf.digest, path)
      await check(leaf.index, leaf.digest, path.with(level, '00'.repeat(32)))
    }
  }
})

test('rejects invalid positions, malformed digests and wrong proof lengths', async () => {
  const { leaf, siblings } = proofs[5]
  const path = siblings.map(node => node.digest)
  for (const i of [-1, 8, 1.1, NaN]) {
    assert.throws(() => authenticationPath(tree, i), RangeError)
    await assert.rejects(reconstruct(i, leaf.digest, path), RangeError)
  }
  for (const invalid of [path.slice(1), [...path, path[1]], path.with(1, 'zz'.repeat(32))]) {
    await assert.rejects(reconstruct(5, leaf.digest, invalid), TypeError)
  }
  await assert.rejects(reconstruct(5, leaf.digest.slice(0, 5), path), TypeError)
})
