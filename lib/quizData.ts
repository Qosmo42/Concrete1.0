import { KANA_GRIDS } from "./content";
import { containsKatakana } from "./japanese";
import { WORDS } from "./words";
import type { KanaItem, Question } from "./quizTypes";

function parseKanaGrid(raw: string): KanaItem[] {
  const out: KanaItem[] = [];
  raw.trim().split("\n").forEach((line) => {
    line.split(" ").forEach((cell) => {
      if (!cell || cell === "-") return;
      const [kana, rom] = cell.split(":");
      if (kana && rom && !containsKatakana(kana)) out.push({ kana, rom });
    });
  });
  return out;
}

export const KANA_POOL: KanaItem[] = ["k1", "k2", "k3"].flatMap((id) =>
  parseKanaGrid(KANA_GRIDS[id] || "")
);

export function shuffle<T>(list: readonly T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = a[i];
    a[i] = a[j];
    a[j] = temp;
  }
  return a;
}

export function pickUnique<T>(list: readonly T[], count: number): T[] {
  return shuffle(list).slice(0, count);
}

export function buildOptions(correct: string, candidates: readonly string[]): string[] {
  const opts: string[] = [correct];
  for (const c of shuffle(candidates)) {
    if (opts.length >= 4) break;
    if (c && !opts.includes(c)) opts.push(c);
  }
  return shuffle(opts);
}

export function makeKanaQuestions(count: number): Question[] {
  return pickUnique(KANA_POOL, count).map((item) => ({
    text: item.kana,
    prompt: "Huruf hiragana ini dibaca apa?",
    options: buildOptions(
      item.rom,
      KANA_POOL.filter((k) => k.kana !== item.kana).map((k) => k.rom)
    ),
    answer: item.rom,
    explanation: `${item.kana} dibaca ${item.rom}.`,
  }));
}

const HIRAGANA_WORDS = WORDS.filter((word) => !containsKatakana(word.jp));

export function makeVocabQuestions(count: number): Question[] {
  return pickUnique(HIRAGANA_WORDS, count).map((word) => ({
    text: word.jp,
    prompt: "Apa arti kata ini?",
    options: buildOptions(
      word.id,
      HIRAGANA_WORDS.filter((w) => w.id !== word.id).map((w) => w.id)
    ),
    answer: word.id,
    explanation: `Kata ${word.jp} (${word.rom}) berarti ${word.id}.`,
  }));
}

export { WORDS };
