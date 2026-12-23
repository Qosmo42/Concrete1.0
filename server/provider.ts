import { line, type Lang, type Story } from "../shared/stories";
export type Prompt = { story: Story; lang: Lang; text: string; turn: number };
export interface Provider {
  stream(prompt: Prompt, signal: AbortSignal): AsyncIterable<string>;
}
export function answer({ story, lang, text, turn }: Prompt) {
  const exact = story.choices.findIndex(
    (c) => c[lang].toLowerCase() === text.trim().toLowerCase(),
  );
  if (exact >= 0) return story.branches[exact]![lang];
  const words = text
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter((w) => w.length >= 4);
  const choice = story.choices.findIndex((c) =>
    Object.values(c).some(
      (s) =>
        s.toLowerCase() === text.trim().toLowerCase() ||
        words.some((w) => s.toLowerCase().includes(w)),
    ),
  );
  if (choice >= 0) return story.branches[choice]![lang];
  if (turn % 2) return story.end[lang];
  const intro = /^(hi|hello|привет|hallo|hey|привіт|hola)[.! ,]?$/i.test(
    text.trim(),
  )
    ? line(
        "Hey! Come closer.",
        "Hey! Komm näher.",
        "Привет! Подойди поближе.",
        "Привіт! Підійди ближче.",
        "¡Hola! Acércate.",
      )
    : text.includes("?")
      ? line(
          "Let’s find out.",
          "Finden wir es heraus.",
          "Давай проверим.",
          "Перевіримо.",
          "Vamos a averiguarlo.",
        )
      : line(
          "Wait, something changed.",
          "Warte, etwas ist anders.",
          "Подожди, что-то изменилось.",
          "Зачекай, щось змінилося.",
          "Espera, algo ha cambiado.",
        );
  return (
    intro[lang] +
    " " +
    story.branches[(Math.floor(turn / 2) + Number(text.includes("?"))) % 2]![
      lang
    ]
  );
}
export const script: Provider = {
  async *stream(prompt, signal) {
    for (const part of answer(prompt).match(/\S+\s*/gu) ?? []) {
      if (signal.aborted) return;
      await new Promise((resolve) => setTimeout(resolve, 115));
      if (!signal.aborted) yield part;
    }
  },
};
