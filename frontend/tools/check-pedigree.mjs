// node tools/check-pedigree.mjs : the generated pedigrees always have exactly one compatible mode.
import assert from 'node:assert/strict'
import { compatible, makePedigree, MODES, affected } from '../src/lib/pedigree.js'

// Classic cases
const P = (id, sex, a, mother = null, father = null) => ({ id, sex, affected: a, mother, father })
// two healthy parents, affected daughter -> AR only (XR impossible: father healthy)
const fam1 = [P('f', 'M', false), P('m', 'F', false), P('d', 'F', true, 'm', 'f')]
assert.deepEqual(Object.keys(MODES).filter((m) => compatible(m, fam1)), ['AR'])
// affected father, all daughters affected, sons healthy, healthy mother -> XD (and AD, AR possible)
const fam2 = [P('f', 'M', true), P('m', 'F', false), P('d1', 'F', true, 'm', 'f'), P('d2', 'F', true, 'm', 'f'), P('s1', 'M', false, 'm', 'f')]
assert.ok(compatible('XD', fam2) && compatible('AD', fam2))
// affected father with healthy daughter -> not XD
const fam3 = [P('f', 'M', true), P('m', 'F', false), P('d', 'F', false, 'm', 'f')]
assert.ok(!compatible('XD', fam3))
assert.equal(affected('XR', 'M', 1), true)

const counts = {}
for (let s = 1; s <= 400; s++) {
  const p = makePedigree(s)
  assert.ok(p, `seed ${s} gave no pedigree`)
  const ok = Object.keys(MODES).filter((m) => compatible(m, p.people))
  assert.deepEqual(ok, [p.mode])
  counts[p.mode] = (counts[p.mode] || 0) + 1
}
console.log('pedigree OK', counts)
