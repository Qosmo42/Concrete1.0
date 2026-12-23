import assert from 'node:assert/strict'
import { respirationBalance, yieldPercent, FERMENTATION_ATP, qr, qrSubstrate, fragments, cutPositions, migration,
  divisionTable, aluminosilicate, facies, solidusT, gradient } from '../src/lib/svtcalc.js'

const b = respirationBalance()
assert.equal(b.nadh, 10); assert.equal(b.fadh2, 2); assert.equal(b.chain, 34); assert.equal(b.total, 38)
assert.equal(Math.round(yieldPercent(38)), 41); assert.equal(Math.round(yieldPercent(FERMENTATION_ATP) * 10) / 10, 2.1)
assert.equal(qr(6, 6), 1); assert.match(qrSubstrate(0.71), /lipides/); assert.match(qrSubstrate(1), /glucides/); assert.match(qrSubstrate(0.8), /protides/)

const seq = 'AAAA' + 'GAATTC' + 'TTTTTTTTTT' + 'GGATCC' + 'CCCC'   // 30 pb
assert.deepEqual(cutPositions(seq, ['EcoRI']), [5])
assert.deepEqual(fragments(seq, ['EcoRI']), [5, 25])
assert.deepEqual(fragments(seq, ['EcoRI', 'BamHI']), [5, 16, 9])
assert.deepEqual(fragments(seq, ['HindIII']), [30])
assert.ok(migration(100) > migration(1000))

const mit = divisionTable('mitose', 4)
assert.equal(mit.find((r) => r.phase === 'Anaphase').chromosomes, 8)
const mei = divisionTable('meiose', 4)
assert.equal(mei.at(-1).q, 0.5); assert.equal(mei.at(-1).chromosomes, 2)
assert.equal(mei.find((r) => r.phase === 'Anaphase II').chromosomes, 4)

assert.equal(aluminosilicate(400, 0.1), 'andalousite')
assert.equal(aluminosilicate(400, 0.6), 'disthène')
assert.equal(aluminosilicate(700, 0.4), 'sillimanite')
assert.equal(aluminosilicate(650, 0.05), 'andalousite')
assert.equal(aluminosilicate(600, 1.0), 'disthène')
assert.match(facies(350, 0.9), /schistes bleus/)
assert.match(facies(550, 1.5), /éclogite/)
assert.match(facies(600, 0.5), /amphibolite/)
assert.match(facies(800, 0.6), /fusion/)
assert.ok(solidusT(0.5) === 660)
assert.match(gradient(400, 1.0).kind, /subduction/)
assert.match(gradient(600, 0.6).kind, /collision/)
assert.match(gradient(600, 0.1).kind, /contact/)
console.log('svtcalc OK')
