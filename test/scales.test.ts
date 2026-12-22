// Scale library: data sanity + the interval sets corrected from the original
// (wrong) generation. Run with: npm test

import assert from 'node:assert/strict'
import { SCALES, getScale } from '../src/lib/theory/scales'

{
  // Ids must be unique and every scale must be a sorted set of pitch classes
  // starting on the root.
  const ids = new Set<string>()
  for (const scale of SCALES) {
    assert.ok(!ids.has(scale.id), `${scale.id}: duplicate id`)
    ids.add(scale.id)
    assert.ok(scale.intervals.length > 0, `${scale.id}: empty scale`)
    assert.equal(scale.intervals[0], 0, `${scale.id}: starts on the root`)
    for (let i = 1; i < scale.intervals.length; i++) {
      assert.ok(
        scale.intervals[i] > scale.intervals[i - 1],
        `${scale.id}: intervals strictly ascending`,
      )
      assert.ok(scale.intervals[i] <= 11, `${scale.id}: intervals within the octave`)
    }
  }
}

{
  // Modes of harmonic minor [0,2,3,5,7,8,11], degrees 2-7.
  assert.deepEqual(getScale('locrian-nat6').intervals, [0, 1, 3, 5, 6, 9, 10])
  assert.deepEqual(getScale('dorian-sharp4').intervals, [0, 2, 3, 6, 7, 9, 10])
  assert.deepEqual(getScale('phrygian-dominant').intervals, [0, 1, 4, 5, 7, 8, 10])
  assert.deepEqual(getScale('ultralocrian').intervals, [0, 1, 3, 4, 6, 8, 9])
}

{
  // Modes of melodic minor [0,2,3,5,7,9,11], degrees 2-7.
  assert.deepEqual(getScale('dorian-b2').intervals, [0, 1, 3, 5, 7, 9, 10])
  assert.deepEqual(getScale('lydian-augmented').intervals, [0, 2, 4, 6, 8, 9, 11])
  assert.deepEqual(getScale('lydian-dominant').intervals, [0, 2, 4, 6, 7, 9, 10])
  assert.deepEqual(getScale('mixolydian-b6').intervals, [0, 2, 4, 5, 7, 8, 10])
  assert.deepEqual(getScale('locrian-sharp2').intervals, [0, 2, 3, 5, 6, 8, 10])
  assert.deepEqual(getScale('altered').intervals, [0, 1, 3, 4, 6, 8, 10])
}

{
  // Named alterations spelled from their base mode.
  assert.deepEqual(getScale('aeolian-b5').intervals, [0, 2, 3, 5, 6, 8, 10])
  assert.deepEqual(getScale('ionian-b5').intervals, [0, 2, 4, 5, 6, 9, 11])
  assert.deepEqual(getScale('hungarian-minor').intervals, [0, 2, 3, 6, 7, 8, 11])
  assert.deepEqual(getScale('major-blues').intervals, [0, 2, 3, 4, 7, 9])
}

{
  // Unknown ids fall back to the first scale rather than throwing.
  assert.equal(getScale('does-not-exist').id, SCALES[0].id)
}

console.log('  ok  scale library')
