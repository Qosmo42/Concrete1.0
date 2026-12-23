import assert from 'node:assert/strict'
import { dnaResult, yeastRun, myogram, agglutinates, ouchterlony } from '../src/lib/manips.js'

const S = (...ids) => ids.map((x) => (typeof x === 'string' ? { id: x, amount: 'bon' } : x))
const good = dnaResult(S('ecraser', 'sel', 'detergent', 'filtrer', 'alcool_froid'))
assert.ok(good.yield >= 90 && good.visible && good.purity === 'bonne')
assert.equal(dnaResult(S('ecraser', 'sel', 'detergent', 'filtrer')).yield, 0)
assert.ok(dnaResult(S('ecraser', 'sel', 'filtrer', 'alcool_froid')).yield < 15)          // no detergent
assert.ok(dnaResult(S('ecraser', 'detergent', 'filtrer', 'alcool_froid')).yield < 45)    // no salt
assert.equal(dnaResult(S('ecraser', 'sel', 'detergent', 'alcool_froid')).purity, 'mauvaise')
assert.equal(dnaResult(S('ecraser', 'sel', 'detergent', 'filtrer', 'alcool_froid', 'agiter')).filaments, 'courts et cassés')
assert.ok(dnaResult(S('ecraser', 'sel', 'detergent', 'filtrer', 'alcool_tiede')).yield < good.yield)
assert.equal(dnaResult(S('ecraser', 'sel', 'detergent', 'ananas', 'filtrer', 'alcool_froid')).purity, 'très bonne')
// detergent added after alcohol does not count
assert.ok(dnaResult(S('ecraser', 'sel', 'filtrer', 'alcool_froid', 'detergent')).yield < 15)

const aer = yeastRun({ air: true, glucose: 'debut', temp: 35 })
assert.ok(aer.O2.at(-1)[1] < 1 && aer.respired && aer.limewater)
const ana = yeastRun({ air: false, glucose: 'debut', temp: 35 })
assert.ok(ana.ethanol && ana.limewater && ana.O2.every(([, v]) => v === 0))
const hot = yeastRun({ air: true, glucose: 'debut', temp: 60 })
assert.ok(hot.dead && !hot.limewater && hot.O2.at(-1)[1] === 8)
const late = yeastRun({ air: true, glucose: 't5', temp: 35 })
const at = (arr, t) => arr.find(([x]) => x >= t)[1]
assert.ok(8 - at(late.O2, 5) < 0.4 && at(late.O2, 5) - at(late.O2, 10) > 2)   // slope changes when glucose is injected
const noSugar = yeastRun({ air: false, glucose: 'aucun', temp: 35 })
assert.ok(!noSugar.ethanol)

assert.match(myogram({ volts: 1, hz: 1 }).kind, /aucune/)
assert.match(myogram({ volts: 5, hz: 2 }).kind, /isolées/)
assert.match(myogram({ volts: 5, hz: 12 }).kind, /imparfait/)
assert.match(myogram({ volts: 5, hz: 50 }).kind, /parfait/)
const peak = (r) => Math.max(...r.pts.map(([, y]) => y))
assert.ok(peak(myogram({ volts: 5, hz: 50 })) > 2.5 * peak(myogram({ volts: 5, hz: 1 })))     // tetanus > twitch
assert.ok(peak(myogram({ volts: 6, hz: 1 })) > peak(myogram({ volts: 2.5, hz: 1 })))           // recruitment

assert.ok(agglutinates('AB+', 'anti-A') && agglutinates('AB+', 'anti-B') && agglutinates('AB+', 'anti-D'))
assert.ok(!agglutinates('O-', 'anti-A') && !agglutinates('O-', 'anti-B') && !agglutinates('O-', 'anti-D'))
assert.ok(agglutinates('B-', 'anti-B') && !agglutinates('B-', 'anti-A'))

const o = ouchterlony('mix', ['albH', 'albH', 'ova', 'eau', 'hb', null])
assert.equal(o.arcs.length, 3)
assert.deepEqual(o.pairs.map((p) => p.relation), ['identité (arcs fusionnés)', 'non-identité (arcs croisés)'])
assert.equal(ouchterlony('temoin', ['albH', 'ova', 'hb', 'albH', 'ova', 'hb']).arcs.length, 0)
console.log('manips OK')
import { meselsonBands, hbBands, benioffFoci, fitAngle } from '../src/lib/manips.js'
assert.deepEqual(meselsonBands('semi', 1), [{ density: 0.5, fraction: 1 }])
assert.deepEqual(meselsonBands('semi', 2), [{ density: 0.5, fraction: 0.5 }, { density: 0, fraction: 0.5 }])
assert.deepEqual(meselsonBands('conservatif', 1), [{ density: 1, fraction: 0.5 }, { density: 0, fraction: 0.5 }])
assert.deepEqual(meselsonBands('dispersif', 2), [{ density: 0.25, fraction: 1 }])
assert.deepEqual(hbBands('AS').map((b) => b.hb), ['A', 'S'])
assert.ok(hbBands('A')[0].x > hbBands('S')[0].x)
for (const ang of [30, 45, 60]) {
  const f = benioffFoci(7, ang)
  assert.ok(f.length >= 8 && Math.abs(fitAngle(f) - ang) < 4, `benioff ${ang}: ${fitAngle(f)}`)
}
console.log('manips (2) OK')
