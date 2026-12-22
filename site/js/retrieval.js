// Retrieval over the knowledge base and the content library. Pure functions.
// Ranking is term overlap with a small domain synonym table and tag boosts. It is keyword search with synonyms,
// not an embedding model; the interface (query in, ranked items out) is what an embedding index would replace.

const STOP = new Set('a an and are as at be but by for from has have i if in into is it its of on or our so that the their them then there these they this to was we were what when which who will with you your not no do does can how why about more most than also just get got up out'.split(' '));

const SYN = [
  ['pm', 'property manager', 'property management', 'property managers', 'management company'],
  ['fm', 'facility', 'facilities', 'facility director', 'facility manager', 'plant', 'industrial'],
  ['owner', 'landlord', 'ownership', 'investor', 'asset manager'],
  ['homeowner', 'residential', 'home', 'house'],
  ['gc', 'general contractor', 'contractor'],
  ['tpo', 'single-ply', 'single ply', 'membrane', 'flat roof', 'low-slope', 'low slope'],
  ['epdm', 'rubber roof', 'rubber'], ['pvc', 'vinyl membrane'],
  ['metal', 'standing seam', 'metal panels'], ['mod-bit', 'modified bitumen', 'modbit'],
  ['coating', 'coatings', 'restoration', 'restore'], ['replacement', 'replace', 'reroof', 're-roof', 'tear-off'],
  ['maintenance', 'preventive', 'pm program', 'service agreement'],
  ['inspection', 'inspect', 'assessment', 'roof report', 'survey'],
  ['storm', 'hail', 'wind', 'weather'], ['insurance', 'claim', 'claims', 'adjuster', 'adjusting', 'carrier'],
  ['setter', 'appointment setter', 'cold call', 'outreach', 'phone', 'call', 'script'],
  ['objection', 'pushback', 'resistance', 'not interested'],
  ['dnc', 'do not contact', 'do not call', 'suppression', 'opt-out', 'unsubscribe'],
  ['capital', 'capex', 'budget', 'lifecycle', 'reserve'], ['continuity', 'downtime', 'disruption', 'shutdown', 'operations'],
  ['email', 'emails', 'follow-up', 'follow up'], ['presentation', 'deck', 'slides'],
  ['postcard', 'mailer', 'direct mail', 'print', 'door hanger'], ['social', 'instagram', 'tiktok', 'youtube'],
  ['warranty', 'guarantee'],
  ['aerial', 'drone', 'from above', 'overhead'], ['cutaway', 'cross-section', 'anatomy', 'layers', 'assembly'], ['drain', 'drainage', 'scupper', 'ponding'], ['detail', 'flashing', 'penetration', 'pipe boot'],
  ['vendor', 'contractor', 'roofer', 'roofing contractor'], ['geography', 'territory', 'service area', 'coverage area', 'location'],
];
const SYN_MAP = new Map();
for (const group of SYN) for (const term of group) SYN_MAP.set(term, group);

export function tokenize(s) {
  return (String(s || '').toLowerCase().match(/[a-z0-9][a-z0-9'+-]*/g) || []).map((t) => t.replace(/'s$/, '')).filter((t) => t.length > 1 && !STOP.has(t));
}

export function expand(query) {
  const q = String(query || '').toLowerCase();
  const terms = new Set(tokenize(q));
  for (const [term, group] of SYN_MAP) if (q.includes(term)) for (const g of group) for (const t of tokenize(g)) terms.add(t);
  return terms;
}

const textOf = (it) => [it.title, it.body, (it.tags || []).join(' '), it.id].join(' ');

function scoreText(terms, text, title = '') {
  const toks = tokenize(text);
  if (!toks.length) return 0;
  const tf = new Map();
  for (const t of toks) tf.set(t, (tf.get(t) || 0) + 1);
  const titleToks = new Set(tokenize(title));
  let s = 0;
  for (const t of terms) {
    const f = tf.get(t);
    if (f) s += (1 + Math.log(f)) / (1 + Math.log(1 + toks.length / 120));
    if (titleToks.has(t)) s += 2.5;
  }
  return s;
}

// What each material type always needs, whatever the wording of the request.
const KIND_WEIGHTS = {
  script: { voice: 3, objection: 3, process: 4, boundary: 5, psychology: 3, persona: 4, fact: 2, service: 2, rule: 5 },
  objection: { objection: 5, boundary: 5, persona: 4, psychology: 3, process: 3, rule: 5, voice: 2 },
  email: { voice: 3, persona: 4, boundary: 4, process: 3, service: 3, fact: 2, rule: 5 },
  onepager: { service: 4, process: 4, fact: 3, persona: 3, proof: 4, brand: 3, boundary: 4, rule: 5, industry: 2 },
  presentation: { persona: 4, service: 3, industry: 4, process: 4, fact: 3, boundary: 4, rule: 5, proof: 3 },
  campaign: { persona: 5, fact: 3, service: 3, industry: 3, psychology: 3, boundary: 5, rule: 5, proof: 3, decision: 2 },
  visual: { visualref: 6, psychology: 3, persona: 4, brand: 4, industry: 3, rule: 5, boundary: 3, fact: 2, service: 2 },
  default: { persona: 3, service: 3, fact: 3, boundary: 4, rule: 5, voice: 2, industry: 2, process: 2, proof: 2 },
};
const ALWAYS = ['KB-ID-01', 'KB-BND-01', 'KB-BND-02', 'KB-RULE-01'];
const ALWAYS_VISUAL = ['KB-VBR-01', 'KB-VBR-02', 'KB-VBR-03'];

// brief: {type, audience, service, channel, request}
export function retrieve(kb, brief, { limit = 16 } = {}) {
  const terms = expand([brief.request, brief.audience, brief.service, brief.channel, brief.variant].filter(Boolean).join(' '));
  const weights = KIND_WEIGHTS[brief.type] || KIND_WEIGHTS.default;
  const scored = [];
  for (const it of kb) {
    if (it.kind === 'source' || it.retired) continue;
    if (it.onlyFor && !it.onlyFor.includes(brief.type)) continue; // knowledge written for visual work stays out of scripts and emails
    let s = scoreText(terms, textOf(it), it.title);
    const why = [];
    if (s > 0) why.push('terms');
    if (brief.audience && (it.audiences || []).includes(brief.audience)) { s += 6; why.push('audience'); }
    if (brief.service && (it.services || []).includes(brief.service)) { s += 5; why.push('service'); }
    if (brief.channel && (it.channels || []).includes(brief.channel)) { s += 3; why.push('channel'); }
    const kw = weights[it.kind] || 0;
    if (kw && s > 0) s += kw;
    if (ALWAYS.includes(it.id)) { s += 100; why.push('always'); }
    if (brief.type === 'visual' && ALWAYS_VISUAL.includes(it.id)) { s += 90; why.push('always'); }
    if (it.kind === 'voice' && it.forTypes && it.forTypes.includes(brief.type) && (!it.audiences || !brief.audience || it.audiences.includes(brief.audience))) { s += 8; why.push('voice'); }
    if (s > 0) scored.push({ item: it, score: +s.toFixed(2), why });
  }
  scored.sort((a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id));
  // cap any one kind so a single category cannot crowd out the rest
  const perKind = {}, items = [];
  for (const r of scored) {
    const k = r.item.kind; perKind[k] = (perKind[k] || 0) + 1;
    if (perKind[k] > (k === 'objection' ? 5 : 4) && !r.why.includes('always')) continue;
    items.push(r);
    if (items.length >= limit) break;
  }
  const context = items.map(({ item: it }) => `[${it.id}] (${it.kind}; evidence: ${it.evidence || 'n/a'}) ${it.title}\n${it.body}`).join('\n\n');
  return { items, context, ids: items.map((r) => r.item.id) };
}

export function search(records, query, fields = (r) => [r.title, r.text || '', (r.tags || []).join(' '), r.id].join(' ')) {
  const terms = expand(query);
  if (!terms.size) return records.map((r) => ({ record: r, score: 0 }));
  return records.map((r) => ({ record: r, score: scoreText(terms, fields(r), r.title) })).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
}

// Near-duplicate detection: Jaccard similarity of word trigrams.
export function shingles(text, n = 3) {
  const t = tokenize(text); const s = new Set();
  for (let i = 0; i + n <= t.length; i++) s.add(t.slice(i, i + n).join(' '));
  return s;
}
export function similarity(a, b) {
  const A = shingles(a), B = shingles(b);
  if (!A.size || !B.size) return 0;
  let inter = 0; for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}

// Line diff for version comparison (longest common subsequence over lines).
export function diffLines(a, b) {
  const A = String(a || '').split('\n'), B = String(b || '').split('\n');
  const n = A.length, m = B.length;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = []; let i = 0, j = 0;
  while (i < n && j < m) {
    if (A[i] === B[j]) { out.push({ t: '=', s: A[i] }); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) out.push({ t: '-', s: A[i++] });
    else out.push({ t: '+', s: B[j++] });
  }
  while (i < n) out.push({ t: '-', s: A[i++] });
  while (j < m) out.push({ t: '+', s: B[j++] });
  return out;
}

// Two-proportion z-test for an A/B record. Returns a verdict only when both arms reach the minimum sample.
export function abVerdict(a, b, { minN = 100, minEvents = 10, z95 = 1.96 } = {}) {
  const pa = a.n ? a.x / a.n : 0, pb = b.n ? b.x / b.n : 0;
  const enough = a.n >= minN && b.n >= minN && a.x + b.x >= minEvents;
  if (!enough) return { verdict: 'insufficient', pa, pb, z: null, note: `Needs at least ${minN} per variant and ${minEvents} responses in total before a winner can be named.` };
  const p = (a.x + b.x) / (a.n + b.n);
  const se = Math.sqrt(p * (1 - p) * (1 / a.n + 1 / b.n));
  const z = se ? (pa - pb) / se : 0;
  if (Math.abs(z) < z95) return { verdict: 'no_difference', pa, pb, z, note: 'The difference is within what chance alone produces at this sample size.' };
  return { verdict: z > 0 ? 'a' : 'b', pa, pb, z, note: 'Difference is unlikely to be chance (two-proportion z-test, 95% level). It is one test; rerun before making it a rule.' };
}
