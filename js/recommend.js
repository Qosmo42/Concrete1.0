// Hybrid recommender: interest similarity (RIASEC vectors) + real-life constraints from the career graph.
// Every score comes with a breakdown so the student can see exactly why a career was suggested.
import { CAREERS, CAREER_BY_ID, RIASEC, STREAMS } from "./data.js";
import { bestPath, reachableCareers } from "./graph.js";

export const WEIGHTS = { interest: 0.45, budget: 0.18, exams: 0.12, time: 0.1, govt: 0.1, location: 0.05 };
export const FACTOR_LABELS = {
  interest: "Interest match", budget: "Fits budget", exams: "Exam comfort",
  time: "Study length", govt: "Job type", location: "Location",
};

export const QUIZ = {
  interests: [
    { q: "Fixing or building things with your hands", t: "R", icon: "🔧" },
    { q: "Working outdoors or with machines", t: "R", icon: "🚜" },
    { q: "Solving puzzles and figuring out how things work", t: "I", icon: "🧩" },
    { q: "Doing experiments or research", t: "I", icon: "🔬" },
    { q: "Drawing, designing or writing", t: "A", icon: "✏️" },
    { q: "Making videos, music or performing", t: "A", icon: "🎬" },
    { q: "Teaching or explaining things to friends", t: "S", icon: "🧑‍🏫" },
    { q: "Caring for people or animals", t: "S", icon: "🤲" },
    { q: "Leading a team or convincing people", t: "E", icon: "📢" },
    { q: "Starting a business or selling something", t: "E", icon: "🛒" },
    { q: "Organising numbers, lists and records", t: "C", icon: "🗂️" },
    { q: "Work with clear rules where accuracy matters", t: "C", icon: "✅" },
  ],
};

// Student's interest vector: the average answer per RIASEC letter (Yes = 1, Maybe = 0.5, No = 0).
export function interestVector(answers = []) {
  const sums = Object.fromEntries(RIASEC.map((t) => [t, [0, 0]]));
  QUIZ.interests.forEach((item, i) => {
    const a = answers[i];
    if (a === undefined || a === null) return;
    sums[item.t][0] += a;
    sums[item.t][1] += 1;
  });
  return RIASEC.map((t) => (sums[t][1] ? sums[t][0] / sums[t][1] : 0.5));
}

// Centred cosine similarity (Pearson correlation), mapped from [-1, 1] to [0, 1].
// Centring matters: it compares the SHAPE of interests ("more creative than organised"),
// not just whether both vectors are positive.
export function similarity(a, b) {
  const ma = a.reduce((s, x) => s + x, 0) / a.length;
  const mb = b.reduce((s, x) => s + x, 0) / b.length;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i] - ma, y = b[i] - mb;
    dot += x * y; na += x * x; nb += y * y;
  }
  if (!na || !nb) return 0.5;
  return (dot / Math.sqrt(na * nb) + 1) / 2;
}

const BUDGET = { low: 2, mid: 5, high: 15, any: Infinity };
const YEARS = { short: 4, medium: 6, long: 99 };

export function studentStreams(profile) {
  if (!profile.stream || profile.stage === "10") return Object.keys(STREAMS);
  return [profile.stream];
}

// A student's interest vector; feedback learning (feedback.js) can supply a tuned one as profile.vector.
export const studentVector = (profile) => profile.vector || interestVector(profile.interests);

export function factorScores(career, path, profile) {
  const vec = studentVector(profile);
  const budget = BUDGET[profile.budget] ?? Infinity;
  const willing = YEARS[profile.years] ?? 99;
  const comp = career.competition;
  const f = {};
  f.interest = similarity(vec, career.riasec);
  f.budget = path.cost[0] <= budget ? 1 : Math.max(0, budget / path.cost[0]);
  f.time = path.years <= willing ? 1 : Math.max(0, 1 - (path.years - willing) / 3);
  f.exams = profile.exams === "avoid" ? [1, 1, 0.5, 0.15, 0.05][comp - 1]
    : profile.exams === "some" ? [1, 1, 1, 0.6, 0.3][comp - 1] : 1;
  const g = career.govt;
  f.govt = profile.govt === "yes" ? (g === true ? 1 : g === "mixed" ? 0.7 : 0.2)
    : profile.govt === "private" ? (g === true ? 0.4 : g === "mixed" ? 0.8 : 1) : 1;
  const w = career.where;
  f.location = profile.location === "punjab" ? (w === "everywhere" ? 1 : w === "travel" ? 0.6 : 0.5)
    : profile.location === "india" ? (w === "travel" ? 0.9 : 1) : 1;
  return f;
}

export function scoreCareer(graph, career, profile) {
  const streams = studentStreams(profile);
  const path = bestPath(graph, streams, career.id, "cost");
  if (!path) return { career, eligible: false, score: 0 };
  const f = factorScores(career, path, profile);
  const breakdown = Object.entries(profile.weights || WEIGHTS).map(([k, w]) => ({ key: k, label: FACTOR_LABELS[k], fit: f[k], points: w * f[k], weight: w }));
  const score = breakdown.reduce((s, b) => s + b.points, 0);
  return { career, eligible: true, path, score, breakdown, reasons: reasons(career, path, f, profile) };
}

function reasons(career, path, f, profile) {
  const out = [];
  const vec = studentVector(profile);
  const top = RIASEC.map((t, i) => ({ t, s: vec[i] * career.riasec[i] })).sort((a, b) => b.s - a.s)[0];
  const names = { R: "hands-on work", I: "figuring things out", A: "creating things", S: "helping people", E: "leading and persuading", C: "order and accuracy" };
  if (f.interest >= 0.7) out.push(`Strong match with your love of ${names[top.t]}`);
  else if (f.interest >= 0.55) out.push(`Fits your interest in ${names[top.t]}`);
  if (f.budget === 1 && profile.budget && profile.budget !== "any") out.push("Cheapest route fits your budget");
  else if (f.budget < 1) out.push(`Costs more than your budget (from ₹${fmt(path.cost[0])} lakh)`);
  if (f.exams < 0.5) out.push("Needs a very tough entrance exam");
  if (f.time < 1) out.push(`Takes ${path.years} years, longer than you wanted`);
  return out;
}

export function recommend(graph, profile, limit = 8) {
  return CAREERS.map((c) => scoreCareer(graph, c, profile))
    .filter((r) => r.eligible)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

// Plan B: careers still reachable when an exam is off the table, ranked by how similar they are
// to the original career (and to the student's interests, if known).
export function planB(graph, profile, careerId, blockedExam, limit = 6) {
  const target = CAREER_BY_ID[careerId];
  const blocked = new Set([blockedExam]);
  const found = new Set();
  for (const s of studentStreams(profile)) for (const id of reachableCareers(graph, `stream:${s}`, blocked)) found.add(id);
  found.delete(careerId);
  const vec = profile.interests ? interestVector(profile.interests) : null;
  return [...found].map((id) => {
    const c = CAREER_BY_ID[id];
    const sim = similarity(target.riasec, c.riasec) * (vec ? 0.7 : 1) + (vec ? 0.3 * similarity(vec, c.riasec) : 0);
    const path = bestPath(graph, studentStreams(profile), id, "cost", blocked);
    return { career: c, similarity: sim, path };
  }).sort((a, b) => b.similarity - a.similarity).slice(0, limit);
}

export const fmt = (n) => (n >= 10 ? Math.round(n) : Math.round(n * 10) / 10).toString();
