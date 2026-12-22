// Learns from a student's 👍 / 👎 on their matches — all on their own device (saved in localStorage).
// Two classic, explainable learning rules:
//   1. Rocchio relevance feedback (from information retrieval): move the student's interest vector
//      towards careers they liked and away from ones they didn't.
//         v' = v + β·(mean of liked − v) − γ·(mean of disliked − v)
//   2. Least-mean-squares (Widrow–Hoff) online update of the factor weights: if a 👍 career scored low,
//      raise the weights of the factors it did well on (and the reverse for 👎).
//         w_k ← w_k + η·(y − score)·fit_k, then clipped and re-normalised so the weights sum to 1.
// Replaying the ratings in order makes the result deterministic and easy to reset.
import { CAREER_BY_ID, RIASEC } from "./data.js";
import { WEIGHTS, interestVector, scoreCareer } from "./recommend.js";

export const BETA = 0.35, GAMMA = 0.2, ETA = 0.3, MIN_WEIGHT = 0.03;

export function rocchio(vec, liked, disliked) {
  const mean = (ids) => RIASEC.map((_, j) => ids.reduce((s, id) => s + CAREER_BY_ID[id].riasec[j], 0) / ids.length);
  let v = [...vec];
  if (liked.length) { const m = mean(liked); v = v.map((x, j) => x + BETA * (m[j] - vec[j])); }
  if (disliked.length) { const m = mean(disliked); v = v.map((x, j) => x - GAMMA * (m[j] - vec[j])); }
  return v.map((x) => Math.min(1, Math.max(0, x)));
}

export function lmsStep(weights, fits, y, score) {
  const w = Object.fromEntries(Object.entries(weights).map(([k, x]) => [k, Math.max(MIN_WEIGHT, x + ETA * (y - score) * fits[k])]));
  const sum = Object.values(w).reduce((s, x) => s + x, 0);
  return Object.fromEntries(Object.entries(w).map(([k, x]) => [k, x / sum]));
}

// ratings: [{ id, like: true|false }] in the order given. Returns a profile the recommender understands.
export function tune(graph, profile, ratings = []) {
  if (!ratings.length) return profile;
  const liked = ratings.filter((r) => r.like && CAREER_BY_ID[r.id]).map((r) => r.id);
  const disliked = ratings.filter((r) => !r.like && CAREER_BY_ID[r.id]).map((r) => r.id);
  let weights = { ...WEIGHTS };
  for (const r of ratings) {
    const c = CAREER_BY_ID[r.id];
    if (!c) continue;
    const s = scoreCareer(graph, c, { ...profile, weights });
    if (!s.eligible) continue;
    weights = lmsStep(weights, Object.fromEntries(s.breakdown.map((b) => [b.key, b.fit])), r.like ? 1 : 0, s.score);
  }
  return { ...profile, weights, vector: rocchio(interestVector(profile.interests), liked, disliked) };
}

export const ratingsStore = {
  get() { try { return JSON.parse(localStorage.getItem("pathwise-ratings")) || []; } catch { return []; } },
  set(r) { try { localStorage.setItem("pathwise-ratings", JSON.stringify(r)); } catch {} },
};
