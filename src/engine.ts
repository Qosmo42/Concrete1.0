// The desk's logic. Runs in the browser, no model and no server.
// 1. search: BM25 over the guide passages this desk reads.
// 2. budget check: does a Budget 2026 item on pages 8-12 use this passage's words?
// 3. cite or decline: cite the best sentence only when enough of the question's
//    weight is found in the passage; otherwise decline and show the closest one.

export type Sentence = { text: string; rects: number[][] };
export type Passage = {
  id: string; page: number; kind: string; text: string; chapter: string; section: string;
  box: number[]; sentences: Sentence[];
};
export type Corpus = {
  source: { title: string; publisher: string; url: string; pages_total: number; up_to_date: string;
    chapter_pages_mentioning_budget_2026: number[] };
  scale: number; pages: Record<string, { w: number; h: number; chapter: string }>; passages: Passage[];
};
export type Pin = { passage: string; page: number; sentences: number[]; quote: string };
export type Item = {
  id: string; title: string; icon: string; from: number | null; fromLabel: string;
  pointsTo: string | null; covered?: boolean; feature: Pin[]; chapter: Pin[]; terms: string[];
};
export type Question = {
  id: string; chip: string; item: string | null; q: string; chapterQuote?: number;
  answer: { before: string; after: string } | null;
};
export type Desk = { items: Item[]; questions: Question[] };

const STOP = new Set(("a an and are as at be but by can do does for from has have how i if in is it its " +
  "my of on or so that the their them then there this to was what when where which who will with you your " +
  "i'll i'm me we our not no any about also would could should may much many get got").split(" "));

export function tokens(s: string): string[] {
  return s.toLowerCase().replace(/[’']/g, "'").replace(/'s\b/g, "")
    .split(/[^a-z0-9$'.,-]+/).map((t) => t.replace(/^[^a-z0-9$]+|[^a-z0-9]+$/g, ""))
    .filter((t) => t && !STOP.has(t)).map(stem);
}

function stem(t: string): string {
  if (/^\$?[\d,.]+$/.test(t)) return t.replace(/[$,]/g, "");
  if (t.length > 4 && t.endsWith("ies")) return t.slice(0, -3) + "y";
  if (t.length > 4 && t.endsWith("es") && /(ss|sh|ch|x)es$/.test(t)) return t.slice(0, -2);
  if (t.length > 3 && t.endsWith("s") && !t.endsWith("ss")) return t.slice(0, -1);
  return t;
}

export type Index = {
  corpus: Corpus; docs: { p: Passage; tf: Map<string, number>; len: number }[];
  df: Map<string, number>; avg: number; byId: Map<string, Passage>;
};

export function buildIndex(corpus: Corpus): Index {
  // Footnotes span the whole page width and mostly hold citations, so search skips them.
  const docs = corpus.passages.filter((p) => p.kind !== "footnote").map((p) => {
    const tf = new Map<string, number>();
    const ts = tokens(p.section + " " + p.text);
    for (const t of ts) tf.set(t, (tf.get(t) ?? 0) + 1);
    return { p, tf, len: ts.length };
  });
  const df = new Map<string, number>();
  for (const d of docs) for (const t of d.tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const avg = docs.reduce((s, d) => s + d.len, 0) / docs.length;
  return { corpus, docs, df, avg, byId: new Map(corpus.passages.map((p) => [p.id, p])) };
}

export function idf(ix: Index, t: string): number {
  const n = ix.docs.length, df = ix.df.get(t) ?? 0;
  return Math.log(1 + (n - df + 0.5) / (df + 0.5));
}

export type Hit = { p: Passage; score: number; strength: number; matched: string[] };

/** BM25 ranking. strength = share of the question's idf weight found in the passage (0-1). */
export function search(ix: Index, query: string, k = 3): Hit[] {
  const q = [...new Set(tokens(query))];
  const total = q.reduce((s, t) => s + idf(ix, t), 0) || 1;
  const k1 = 1.2, b = 0.75;
  const hits = ix.docs.map((d) => {
    let score = 0, got = 0;
    const matched: string[] = [];
    for (const t of q) {
      const f = d.tf.get(t);
      if (!f) continue;
      const w = idf(ix, t);
      score += w * (f * (k1 + 1)) / (f + k1 * (1 - b + b * d.len / ix.avg));
      got += w;
      matched.push(t);
    }
    return { p: d.p, score, strength: got / total, matched };
  });
  return hits.filter((h) => h.score > 0 && h.p.kind !== "heading")
    .sort((a, b) => b.score - a.score || a.p.id.localeCompare(b.p.id)).slice(0, k);
}

/** Index of the sentence in a passage that shares the most question weight. */
export function bestSentence(ix: Index, p: Passage, query: string): number {
  const q = new Set(tokens(query));
  let best = 0, bestW = -1;
  p.sentences.forEach((s, i) => {
    const w = [...new Set(tokens(s.text))].filter((t) => q.has(t)).reduce((a, t) => a + idf(ix, t), 0);
    if (w > bestW) { best = i; bestW = w; }
  });
  return best;
}

export const isFeature = (p: Passage) => p.page >= 8 && p.page <= 12;

/** Budget 2026 items whose words appear in this passage (or its section title). */
export function budgetCheck(desk: Desk, p: Passage): { item: Item; term: string }[] {
  const text = " " + (p.section + " " + p.text).toLowerCase().replace(/[’]/g, "'") + " ";
  const out: { item: Item; term: string }[] = [];
  for (const item of desk.items) {
    const term = item.terms.find((t) => new RegExp(`[^a-z0-9]${t.replace(/[$.]/g, "\\$&")}[^a-z0-9]`).test(text));
    if (term) out.push({ item, term });
  }
  return out;
}

export type Verdict =
  | { kind: "cite"; hit: Hit; sentence: number; budget: { item: Item; term: string }[] }
  | { kind: "decline"; closest: Hit | null };

/** Cite the top passage only when its strength clears the bar. */
export function decide(ix: Index, desk: Desk, query: string, bar: number, chosen?: Passage): Verdict {
  const hits = search(ix, query, 8);
  const hit = chosen ? hits.find((h) => h.p.id === chosen.id) ?? null : hits[0] ?? null;
  if (!hit || hit.strength < bar) return { kind: "decline", closest: hit };
  return { kind: "cite", hit, sentence: bestSentence(ix, hit.p, query), budget: budgetCheck(desk, hit.p) };
}

/** What a "paste the top k passages" step would hand a model for this question. */
export function pasted(ix: Index, desk: Desk, q: Question, k: number) {
  const top = search(ix, q.q, k);
  const item = desk.items.find((i) => i.id === q.item);
  const ids = new Set(top.map((h) => h.p.id));
  const chapterIn = !!item && item.chapter.some((c) => ids.has(c.passage));
  const budgetIn = !!item && item.feature.some((c) => ids.has(c.passage));
  return { top, chapterIn, budgetIn };
}

/** Which rule holds for a tax year: the chapter's, or the budget proposal's. */
export function ruleFor(item: Item, year: number): "chapter" | "budget" | "unknown" {
  if (item.from === null) return "unknown";
  return year >= item.from ? "budget" : "chapter";
}
