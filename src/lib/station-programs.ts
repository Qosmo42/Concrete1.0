// Client-safe helpers for the daily Brain Gym and Curiosity Radio editions.
import { recallAudioEligible } from "./ripple-recall";
export const programStations = ["brain", "curiosity", "spanish", "people", "technology"] as const;
export type ProgramStation = (typeof programStations)[number];
export const programStation = (id: string | null | undefined) => programStations.find(s => s === id);

export const spanishLevels = [
  { id: "beginner", label: "Beginner (A1)", guide: "A1: very short present-tense sentences, the 500 most common words, speak slowly, translate everything into English." },
  { id: "elementary", label: "Elementary (A2)", guide: "A2: simple present, past (pretérito) and ir a + infinitive, everyday topics, translate key sentences into English." },
  { id: "intermediate", label: "Intermediate (B1)", guide: "B1: mixed past tenses, common subjunctive triggers, connected sentences, mostly Spanish with brief English glosses for new words." },
  { id: "upper_intermediate", label: "Upper intermediate (B2)", guide: "B2: natural speed, full range of tenses and idioms, nearly all Spanish, English only for tricky words." },
  { id: "advanced", label: "Advanced (C1)", guide: "C1: native pace, nuanced vocabulary, regional expressions, Spanish only." },
] as const;
export type SpanishLevel = (typeof spanishLevels)[number]["id"];
export const spanishLevelGuide = (level: string) => (spanishLevels.find(l => l.id === level) ?? spanishLevels[0]).guide;

export async function stationEpisodeId(userId: string, day: string, station: ProgramStation) {
  const version = station === "brain" ? "v2" : "v1";
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`station-program:${version}:${station}:${userId}:${day}`));
  const hex = Array.from(new Uint8Array(hash)).map(n => n.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const clean = (v: string, max: number) => v.replace(/<[^>]*>/g, " ").replace(/https?:\/\/\S+/g, "").replace(/\[\[|\]\]/g, "").replace(/\s+/g, " ").trim().slice(0, max);

// Due prompts are read aloud with a pause before the answer; listening never grades them.
export function recallSegment(items: { prompt: string | null; answer: string | null; deck_name: string }[]) {
  const usable = items.filter(recallAudioEligible).map(i => ({ prompt: clean(i.prompt ?? "", 400), answer: clean(i.answer ?? "", 400), deck: clean(i.deck_name, 80) })).filter(i => i.prompt && i.answer).slice(0, 8);
  if (!usable.length) return "";
  return [
    `First, ${usable.length === 1 ? "one prompt" : `${usable.length} prompts`} due in Ripple Recall. Try to answer each before I do.`,
    ...usable.map((i, n) => `Number ${n + 1}, from ${i.deck}. ${i.prompt} ... Take a moment. ... ... The answer: ${i.answer}.`),
    "Remember to mark these off in Ripple Recall; listening here doesn't count as a review.",
  ].join("\n\n");
}

// Owner questions: recent messages that end in a question mark.
export function pickQuestions(texts: string[], limit = 2) {
  const seen = new Set<string>();
  return texts.map(t => clean(t, 300)).filter(t => t.length >= 8 && t.endsWith("?")).filter(t => { const k = t.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, limit);
}

export function interestTopics(interests: string) {
  return interests.split(/[,\n;]+/).map(t => clean(t, 80)).filter(Boolean).slice(0, 20);
}
