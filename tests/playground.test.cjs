const { test } = require('node:test');
const assert = require('node:assert/strict');

global.window = {};
require('../docs/assets/examples.js');
require('../docs/assets/reducer.js');

for (const language of ['en', 'hinglish', 'hi']) {
  test(language + ' reproduces the booking mistake with only two phrases', () => {
    const sample = window.examples[language];
    assert.deepEqual(sample, require('../src/bolidiff/cases/' + language + '.json'));
    const result = BoliDiff.reduce(sample);
    assert.equal(result.actual, 15);
    assert.equal(result.fixed, 16);
    assert.equal(result.trials.length, 5);
    assert.deepEqual(result.remaining.map(c => c.index), [2, 3]);
    assert.equal(result.regression.chunks[1].pin, true);
  });
}

test('passing examples are never reduced', () => {
  const result = BoliDiff.reduce({...window.examples.en, expected:{day:15}});
  assert.equal(result.failed, false);
  assert.equal(result.trials.length, 0);
});

test('the audio player has a bundled clip for the two retained English phrases', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const assets = path.join(__dirname, '..', 'docs', 'assets');
  const page = fs.readFileSync(path.join(assets, '..', 'index.html'), 'utf8');
  assert.ok(page.includes('src="assets/appointment.mp3"'));
  assert.ok(fs.statSync(path.join(assets, 'appointment.mp3')).size > 0);
  const example = window.examples.en;
  assert.deepEqual(BoliDiff.reduce(example).regression.chunks.map(c => c.text),
    ['Book the 15th.', 'Sorry, make that the 16th.']);
});

test('a different wrong answer is not the original failure', () => {
  const result = BoliDiff.reduce({
    chunks:[{text:'day 13'}, {text:'day 12',pin:true}],
    expected:{day:16}
  });
  assert.equal(result.remaining.length, 2);
  assert.equal(result.trials[0].observed, 12);
});
