// Read-only Hola, Sofia learning data through the gateway; reading never completes reviews.
import { z } from "zod";
const text = z.string().max(600).transform(s => s.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim());
const schema = z.object({
  level: z.string().max(40).nullish(),
  due_reviews: z.array(z.object({ prompt_en: text, answer_es: text })).max(50).default([]),
  notebook: z.array(z.object({ spanish: text, english: text, note: text.nullish() })).max(60).default([]),
  interests: z.array(z.object({ name: text })).max(60).default([]),
});
export type SofiaLearning = { level: string | null; reviews: { en: string; es: string }[]; words: { es: string; en: string }[]; interests: string[] };

const uniq = <T,>(items: T[], key: (t: T) => string) => { const seen = new Set<string>(); return items.filter(i => { const k = key(i).toLowerCase(); if (!k || seen.has(k)) return false; seen.add(k); return true; }); };

export async function fetchSofiaLearning(): Promise<SofiaLearning | null> {
  const lovable = process.env["LOVABLE_API_KEY"], key = process.env["UDC_HOLA_SOFIA_API_KEY"];
  if (!lovable || !key) return null;
  const res = await fetch("https://connector-gateway.lovable.dev/udc_hola_sofia/learning", { headers: { Authorization: `Bearer ${lovable}`, "X-Connection-Api-Key": key }, redirect: "manual" });
  if (!res.ok) { console.error("Hola, Sofia read failed", { status: res.status }); return null; }
  const parsed = schema.safeParse(await res.json());
  if (!parsed.success) { console.error("Hola, Sofia response invalid"); return null; }
  const d = parsed.data;
  return {
    level: d.level ?? null,
    reviews: uniq(d.due_reviews.map(r => ({ en: r.prompt_en, es: r.answer_es })), r => r.es).slice(0, 8),
    words: uniq(d.notebook.map(n => ({ es: n.spanish, en: n.english })), w => w.es).slice(0, 10),
    interests: uniq(d.interests.map(i => i.name), i => i).slice(0, 8),
  };
}

// Sofia's levels map onto MickeyRadio's; unknown values fall back to the Settings choice.
export function sofiaLevel(level: string | null) {
  const l = (level ?? "").toLowerCase().replace(/[\s-]+/g, "_");
  return ["beginner", "elementary", "intermediate", "upper_intermediate", "advanced"].includes(l) ? l : null;
}
