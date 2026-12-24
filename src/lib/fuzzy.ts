// Forgiving answer matching for fill-in-the-blank questions.

export function normalize(s: string): string {
  return s
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’'`".,!?()#@]/g, '')
    .replace(/[-–—/]/g, ' ')
    .replace(/\b(jr|sr|ii|iii|the)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

export function similarity(a: string, b: string): number {
  const max = Math.max(a.length, b.length);
  return max === 0 ? 1 : 1 - levenshtein(a, b) / max;
}

/** Candidate strings derived from an answer: the whole thing, list parts, and text before "(" or "—". */
function candidates(answer: string, accept: string[] = []): string[] {
  const out = new Set<string>();
  const add = (s: string) => { const n = normalize(s); if (n) out.add(n); };
  for (const a of [answer, ...accept]) {
    add(a);
    for (const part of a.split(/;|\|/)) {
      add(part);
      add(part.split(/[(—]/)[0]);
      add(part.split(',')[0]); // "Phoenix, AZ" → "phoenix"
    }
  }
  return [...out];
}

export function isFuzzyMatch(given: string, answer: string, accept: string[] = []): boolean {
  const g = normalize(given);
  if (!g) return false;
  const num = Number(g.replace(/%$/, ''));
  const ansNum = Number(normalize(answer).replace(/%$/, ''));
  if (!Number.isNaN(num) && !Number.isNaN(ansNum) && normalize(answer) !== '') {
    return Math.abs(num - ansNum) < 0.051;
  }
  for (const c of candidates(answer, accept)) {
    if (c === g) return true;
    const sim = similarity(g, c);
    if (sim >= 0.8) return true;
    if (c.length >= 4 && g.length >= 4) {
      // e.g. "ngongba" vs "patrick ngongba"
      if (c.split(' ').includes(g) && g.length >= 4) return true;
      if (g.includes(c) && c.length / g.length > 0.5) return true;
    }
    // token overlap for longer answers
    const ct = c.split(' ').filter((t) => t.length > 2);
    const gt = new Set(g.split(' '));
    if (ct.length >= 3) {
      const hit = ct.filter((t) => gt.has(t) || [...gt].some((x) => similarity(x, t) > 0.8)).length;
      if (hit / ct.length >= 0.6) return true;
    }
  }
  return false;
}
