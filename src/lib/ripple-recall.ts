import { z } from "zod";
import { spokenText } from "./content-sources";

const id = z.string().uuid();
const text = z.string().max(4000).nullable();
// Check raw content before stripping markup; reject capped card text because
// the sharing API may have truncated an image beyond its 4,000-character cap.
export function recallAudioEligible(item: { kind?: string; prompt: string | null; answer: string | null; title?: string | null; context?: string | null }) {
  const fields = [item.prompt, item.answer, item.title, item.context];
  return !fields.some(value => value && (
    /<\s*img\b|!\[[^\]]*\]\s*(?:\(|\[)/i.test(value) ||
    ((item.kind === "card" || !item.kind) && value.length >= 4000)
  ));
}
export const recallRequest = z.object({
  kind: z.enum(["decks", "due"]),
  deckId: id.optional(),
  cursor: z.string().max(2048).optional(),
});
export const recallDeckPage = z.object({
  decks: z.array(z.object({ id, name: z.string().max(300), description: z.string().max(2000).nullable(), deck_type: z.enum(["standard", "faces", "palace", "sequential"]), due_count: z.number().int().nonnegative() })).max(50),
  next_cursor: z.string().max(2048).nullable(),
});
export const recallDuePage = z.object({
  as_of: z.string(),
  items: z.array(z.object({ kind: z.enum(["card", "passage", "palace_location"]), id, cloze_ord: z.number().int().nullable(), item_type: z.string(), deck_id: id, deck_name: z.string().max(300), due: z.string(), title: text, context: text, position: z.number().int().nullable(), prompt: text, answer: text })).max(50),
  next_cursor: z.string().max(2048).nullable(),
}).transform(page => ({ ...page, items: page.items.filter(recallAudioEligible) }));
// Source HTML is text only: never render provider markup or fetch embedded images.
export function recallText(value: string | null) {
  return value ? spokenText(value) : "";
}