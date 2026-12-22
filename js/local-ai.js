// On-device language model: all-MiniLM-L6-v2 (sentence embeddings, ~23 MB, quantised) run in the browser
// with Transformers.js. Downloaded once on first use, then cached by the browser. Free, private, works offline
// after the first download. If it can't load (old phone, no internet), the app falls back to keywords only.
import { DESCRIPTORS } from "./understand.js";
import { CAREERS, RIASEC } from "./data.js";

const LIB = "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1";
const MODEL = "Xenova/all-MiniLM-L6-v2";
let extractor = null;
let descriptorVecs = null;
let careerVecs = null;

export const modelReady = () => Boolean(extractor);

// One download shared by every caller (the page starts it early; the button may ask again while it's running).
let loading = null;
const listeners = new Set();
export function loadModel(onProgress) {
  if (onProgress) listeners.add(onProgress);
  loading ??= (async () => {
    const { pipeline, env } = await import(LIB);
    env.allowLocalModels = false;
    extractor = await pipeline("feature-extraction", MODEL, {
      dtype: "q8",
      progress_callback: (p) => { if (p.status === "progress" && p.file?.endsWith(".onnx")) listeners.forEach((f) => f(p.progress / 100)); },
    });
    return extractor;
  })().catch((e) => { loading = null; throw e; }); // allow a retry after a failed download
  return loading;
}

export async function embed(texts) {
  const ex = await loadModel();
  const out = await ex(texts, { pooling: "mean", normalize: true });
  return out.tolist();
}
const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0); // vectors are normalised, so this is cosine similarity

// For each RIASEC interest: the best similarity between any of the student's clauses and that interest's examples.
export async function interestSimilarity(clauseTexts) {
  if (!clauseTexts.length) return null;
  if (!descriptorVecs) {
    const flat = RIASEC.flatMap((t) => DESCRIPTORS[t].map((d) => [t, d]));
    const vecs = await embed(flat.map(([, d]) => d));
    descriptorVecs = flat.map(([t], i) => [t, vecs[i]]);
  }
  const qs = await embed(clauseTexts);
  const best = Object.fromEntries(RIASEC.map((t) => [t, -1]));
  for (const q of qs) for (const [t, v] of descriptorVecs) best[t] = Math.max(best[t], dot(q, v));
  return best;
}

// Careers whose description means something close to the question (used to boost chat retrieval).
export async function similarCareers(question, k = 2, minSim = 0.35) {
  if (!careerVecs) careerVecs = await embed(CAREERS.map((c) => `${c.name}. ${c.day}`));
  const [q] = await embed([question]);
  return careerVecs.map((v, i) => ({ id: CAREERS[i].id, s: dot(q, v) })).filter((x) => x.s >= minSim).sort((a, b) => b.s - a.s).slice(0, k).map((x) => x.id);
}
