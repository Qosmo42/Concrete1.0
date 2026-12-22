/* Same rules as dynamics.py. This file runs in a browser and in node:test. */
const Rhythm = (() => {
  'use strict';

  const samplesRequired = 8;
  const keyboard = ['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
  const minPace = 0.72;
  const maxPace = 1.45;

  function median(values) {
    const sorted = [...values].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }

  function exclusions(phrase) {
    const keys = Array.from(phrase, key => key.toLowerCase());
    return keys.slice(1).map((key, i) =>
      keyboard.some(row => {
        const a = row.indexOf(keys[i]);
        const b = row.indexOf(key);
        return a >= 0 && b >= 0 && Math.abs(a - b) <= 1;
      })
    );
  }

  function valid(times, width) {
    return (
      Array.isArray(times) &&
      times.length === width &&
      times.every(t => Number.isFinite(t) && t > 0 && t <= 3000)
    );
  }

  const complete = (sample, width) => valid(sample.gaps, width) && valid(sample.holds, width + 1);

  function column(values, weak) {
    const center = median(values);
    const mad = median(values.map(t => Math.abs(t - center)));
    const spread = Math.max(6, Math.min(0.4 * center, Math.max(0.12 * center, mad)));
    return { center, spread, weak };
  }

  function train(samples, weak) {
    if (
      samples.length !== samplesRequired ||
      weak.length < 7 ||
      weak.length > 63 ||
      weak.filter(x => !x).length < 3 ||
      !samples.every(s => complete(s, weak.length))
    ) {
      throw new RangeError('Invalid enrollment samples');
    }
    return {
      pairs: weak.map((flag, i) =>
        column(
          samples.map(s => s.gaps[i]),
          flag
        )
      ),
      holds: samples[0].holds.map((_, i) =>
        column(
          samples.map(s => s.holds[i]),
          false
        )
      ),
    };
  }

  const limit = 1.4;
  const cap = 4.0;
  const gapWeight = 0.4;
  const average = rows => rows.reduce((sum, r) => sum + r.similarity, 0) / rows.length;

  function evidence({ center, spread, weak }, observed, scale) {
    const adjusted = observed / scale;
    const distance = Math.abs(adjusted - center) / spread;
    const similarity = 100 * (1 - Math.min(cap, distance) / cap);
    const tolerance = limit * spread;
    return {
      baseline: center,
      observed,
      adjusted,
      tolerance,
      weak,
      error: distance / limit,
      similarity,
    };
  }

  function analyze(template, sample, adjust = true) {
    if (!complete(sample, template.pairs.length)) throw new RangeError('Incomplete trace');
    const ratios = template.pairs.flatMap((p, i) => (p.weak ? [] : [sample.gaps[i] / p.center]));
    if (ratios.length < 3) throw new RangeError('Too few informative pairs');
    const pace = adjust && ratios.length >= 5 ? median(ratios) : 1;
    const scale = Math.min(maxPace, Math.max(minPace, pace));
    const rows = template.pairs.map((c, i) => evidence(c, sample.gaps[i], scale));
    // Holding a key longer and pausing before the next key are different signals.
    const holds = template.holds.map((c, i) => evidence(c, sample.holds[i], 1));
    const used = rows.filter(r => !r.weak);
    const outside = used.filter(r => r.error > 1).length;
    const gapScore = average(used);
    const holdScore = average(holds);
    const score = gapWeight * gapScore + (1 - gapWeight) * holdScore;
    const interrupted = r => Math.abs(r.adjusted - r.baseline) > Math.max(200, 1.25 * r.baseline);
    let reason = 'match';
    if (pace < minPace || pace > maxPace) reason = 'pace';
    else if (used.some(interrupted) || holds.some(interrupted)) reason = 'spike';
    else if (score < 100 * (1 - limit / cap)) reason = 'pattern';
    return { match: reason === 'match', score, pace, outside, reason, rows, holds, gapScore, holdScore };
  }

  return { samplesRequired, exclusions, train, analyze, complete };
})();

if (typeof module !== 'undefined') module.exports = Rhythm;
