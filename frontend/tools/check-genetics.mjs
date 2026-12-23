// Quick self-check of the genetics helpers: node tools/check-genetics.mjs
import assert from 'node:assert/strict'
import { cross, chiSquare, transcribe, translate, compareMutation, gametes } from '../src/lib/genetics.js'
import { CALC_KINDS, checkAnswer } from '../src/lib/calcs.js'

const A = { up: 'A', low: 'a' }; const B = { up: 'B', low: 'b' }
// monohybrid F1 x F1: 3:1
assert.equal(cross(['A', 'a'], ['A', 'a'], [A]).ratio, '3 : 1')
// codominance 1:2:1
assert.equal(cross(['A', 'a'], ['A', 'a'], [{ ...A, codominant: true }]).ratio, '2 : 1 : 1')  // sorted by frequency: [Aa] then [A] [a]
// dihybrid independent F1 x F1: 9:3:3:1
assert.equal(cross(['AB', 'ab'], ['AB', 'ab'], [A, B]).ratio, '9 : 3 : 3 : 1')
// test-cross independent 1:1:1:1, linked (r = 0.2): 40/40/10/10
assert.equal(cross(['AB', 'ab'], ['ab', 'ab'], [A, B]).ratio, '1 : 1 : 1 : 1')
const linked = cross(['AB', 'ab'], ['ab', 'ab'], [A, B], { linked: true, r: 0.2 })
assert.deepEqual(linked.phenotypes.map((p) => Math.round(p.f * 100)), [40, 40, 10, 10])
// trans heterozygote gives recombinants AB / ab
assert.deepEqual(gametes(['Ab', 'aB'], { linked: true, r: 0.1 }).map((g) => [g.g, Math.round(g.f * 100)]), [['Ab', 45], ['aB', 45], ['AB', 5], ['ab', 5]])
// sex-linked: XA Xa x Xa Y -> 1/4 each
const x = cross(['A', 'a'], ['a', 'Y'], [A], { sexLinked: true })
assert.equal(x.phenotypes.length, 4)
assert.ok(x.cells.flat().some((c) => c.genotype === 'XA//Y'))
// chi2
assert.equal(Math.round(chiSquare([30, 10], [0.75, 0.25]).chi2 * 100) / 100, 0)
// genetic code
assert.equal(transcribe('TACAAACCG'), 'AUGUUUGGC')
assert.deepEqual(translate('AUGUUUGGCUAA').protein, ['Met', 'Phe', 'Gly'])
assert.match(compareMutation('TACAAACCGATT', 'TACAATCCGATT').type, /faux-sens/)
assert.match(compareMutation('TACAAACCGATT', 'TACATTCCGATT').type, /non-sens/)
assert.match(compareMutation('TACAAACCGATT', 'TACAAGCCGATT').type, /silencieuse/)
assert.match(compareMutation('TACAAACCGATT', 'TACAACCGATT').type, /décalage/)
// generated exercises are self-consistent
for (const k of CALC_KINDS) for (let s = 1; s < 200; s++) {
  const ex = k.make(s)
  for (const a of ex.answers) assert.equal(checkAnswer(String(a.value), a), true, `${k.id} seed ${s}`)
  assert.ok(ex.statement && ex.correction.length > 2)
}
console.log('genetics: all checks passed')
