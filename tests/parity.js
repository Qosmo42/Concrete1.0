const { readFileSync } = require('node:fs');
const rhythm = require('../docs/assets/rhythm.js');
const input = readFileSync(0, 'utf8');

if (process.argv[2] === '--train') {
  const [phrase, samples] = JSON.parse(input);
  console.log(JSON.stringify(rhythm.train(samples, rhythm.exclusions(phrase))));
} else {
  for (const line of input.split('\n')) {
    const [model, sample] = JSON.parse(line);
    const { reason, score, pace } = rhythm.analyze(model, sample);
    console.log(JSON.stringify([reason, score, pace]));
  }
}
