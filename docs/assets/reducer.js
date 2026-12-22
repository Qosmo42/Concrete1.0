// Mirrors the deterministic date example in bolidiff.engine and bolidiff.adapters.
// This browser demo has no network calls and never stores entered phrases.
(function (root) {
  function day(chunks, fixed = false) {
    const text = chunks.map(c => c.text).join(' ').replace(/[०-९]/g, s => String(s.charCodeAt(0) - 2406));
    const days = (text.match(/[0-9]+/g) || []).filter(n => n.length <= 2 && +n >= 1 && +n <= 31);
    if (!days.length) return null;
    return Number(fixed ? days[days.length - 1] : days[0]);
  }

  function reduce(example) {
    let remaining = example.chunks.map((c, index) => ({...c, index}));
    const actual = day(remaining);
    const trials = [];
    const failed = actual !== example.expected.day;
    let cursor = 0;
    while (failed && cursor < remaining.length) {
      const tested = remaining[cursor];
      if (tested.pin) { cursor++; continue; }
      const candidate = remaining.filter(c => c !== tested);
      const observed = day(candidate);
      const dropped = observed === actual;
      if (dropped) {
        remaining = candidate;
        cursor = 0;
      } else {
        cursor++;
      }
      trials.push({tested, dropped, observed, remaining});
    }
    const chunks = remaining.map(c => ({text:c.text, pin:!!c.pin}));
    return {actual, failed, trials, remaining, fixed:day(chunks,true), regression:{...example,chunks}};
  }
  root.BoliDiff = {day, reduce};
})(globalThis);
