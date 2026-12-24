import { romaji } from "./romaji";
import {
  canonicalKana,
  looseRomaji,
  particleKey,
  toHiragana,
} from "./kanaInput";
import type {
  ExamEssaySentence,
  EssayPerbaikan,
  EssayResult,
  EssaySentenceResult,
} from "./examTypes";

interface Token {
  word?: string;
  char?: string;
}

function lexiconOf(sentence: ExamEssaySentence): string[] {
  const all = [
    ...sentence.kosakata.flat(),
    ...sentence.bentuk.flat(),
    ...sentence.kataTambahan,
  ].map(canonicalKana);
  return Array.from(new Set(all.filter(Boolean))).sort(
    (a, b) => b.length - a.length
  );
}

function tokenize(text: string, lexicon: string[]): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < text.length) {
    const word = lexicon.find((item) => text.startsWith(item, i));
    if (word) {
      tokens.push({ word });
      i += word.length;
      continue;
    }
    const char = text[i];
    if (char !== undefined) tokens.push({ char });
    i += 1;
  }
  return tokens;
}

function groupMatched(
  group: string[],
  words: Set<string>,
  loose: string
): string | null {
  for (const variant of group) {
    const key = canonicalKana(variant);
    if (words.has(key)) return variant;
    if (key.length >= 2 && loose.includes(looseRomaji(key))) return variant;
  }
  return null;
}

function categoryScore(matched: number, total: number): number {
  if (total === 0) return 0;
  if (matched === total) return 2;
  if (matched * 2 >= total) return 1;
  return 0;
}

export function gradeEssaySentence(
  answer: string,
  sentence: ExamEssaySentence
): EssaySentenceResult {
  const transkripsi = toHiragana(answer);
  const base: EssaySentenceResult = {
    no: sentence.no,
    indonesia: sentence.indonesia,
    transkripsi,
    romajiSiswa: romaji(transkripsi),
    skor: 0,
    skorMaks: sentence.skorMaks,
    benar: [],
    kurang: [],
    perbaikan: [],
    benarHiragana: sentence.model,
    benarRomaji: romaji(sentence.model),
  };

  if (!transkripsi) {
    const perbaikan: EssayPerbaikan[] = sentence.kosakata.map((group) => ({
      salah: "(kosong)",
      benar: group[0] ?? "",
      alasan: "Jawaban belum diisi.",
    }));
    return { ...base, perbaikan };
  }

  const text = canonicalKana(transkripsi);
  const tokens = tokenize(text, lexiconOf(sentence));
  const words = new Set(
    tokens.filter((t) => t.word).map((t) => t.word as string)
  );
  const leftovers = tokens
    .filter((t) => t.char)
    .map((t) => particleKey(t.char as string));
  const loose = looseRomaji(transkripsi);

  const benar: string[] = [];
  const kurang: string[] = [];
  const perbaikan: EssayPerbaikan[] = [];
  let matchedKosakata = 0;
  let matchedPartikel = 0;
  let matchedBentuk = 0;

  for (const group of sentence.kosakata) {
    const hit = groupMatched(group, words, loose);
    if (hit) {
      matchedKosakata += 1;
      benar.push(`kosakata ${hit}`);
    } else {
      const target = group[0] ?? "";
      kurang.push(`kosakata ${target}`);
      perbaikan.push({
        salah: "belum muncul",
        benar: target,
        alasan: `Kosakata ${target} belum ada di jawaban.`,
      });
    }
  }

  const usedLeft = new Set<number>();
  for (const group of sentence.partikel) {
    const hit = group.find((variant) =>
      leftovers.some((key, idx) => {
        if (usedLeft.has(idx) || key !== particleKey(variant)) return false;
        usedLeft.add(idx);
        return true;
      })
    );
    if (hit) {
      matchedPartikel += 1;
      benar.push(`partikel ${hit}`);
    } else {
      const target = group[0] ?? "";
      kurang.push(`partikel ${target}`);
      perbaikan.push({
        salah: "belum tepat",
        benar: target,
        alasan: `Partikel ${target} belum dipakai di posisi itu.`,
      });
    }
  }

  for (const group of sentence.bentuk) {
    const hit = groupMatched(group, words, loose);
    if (hit) {
      matchedBentuk += 1;
      benar.push(`bentuk ${hit}`);
    } else {
      const target = group[0] ?? "";
      kurang.push(`bentuk ${target}`);
      perbaikan.push({
        salah: "bentuk belum tepat",
        benar: target,
        alasan: "Periksa perubahan bentuk kata kerja/sifat dan kalanya.",
      });
    }
  }

  const skor =
    categoryScore(matchedKosakata, sentence.kosakata.length) +
    categoryScore(matchedPartikel, sentence.partikel.length) +
    categoryScore(matchedBentuk, sentence.bentuk.length);

  return {
    ...base,
    skor: Math.min(skor, sentence.skorMaks),
    benar,
    kurang,
    perbaikan,
  };
}

export function gradeEssay(
  answers: string[],
  sentences: ExamEssaySentence[]
): EssayResult {
  const perKalimat = sentences.map((sentence, index) =>
    gradeEssaySentence(answers[index] ?? "", sentence)
  );
  const skorMaks = sentences.reduce((sum, item) => sum + item.skorMaks, 0);
  const skorTotal = perKalimat.reduce((sum, item) => sum + item.skor, 0);

  const stats = [
    { label: "kosakata", total: 0, missing: 0 },
    { label: "partikel", total: 0, missing: 0 },
    { label: "bentuk", total: 0, missing: 0 },
  ];
  for (const sentence of sentences) {
    stats[0].total += sentence.kosakata.length;
    stats[1].total += sentence.partikel.length;
    stats[2].total += sentence.bentuk.length;
  }
  for (const result of perKalimat) {
    for (const item of result.kurang) {
      const stat = stats.find((s) => item.startsWith(s.label));
      if (stat) stat.missing += 1;
    }
  }

  const sorted = [...stats].sort((a, b) => {
    const ra = a.total ? a.missing / a.total : 1;
    const rb = b.total ? b.missing / b.total : 1;
    return ra - rb;
  });
  const best = sorted.find((s) => s.total > 0) ?? stats[0];
  const weakest =
    [...stats]
      .filter((s) => s.missing > 0)
      .sort((a, b) => b.missing / b.total - a.missing / a.total)[0] ?? null;
  const persen =
    skorMaks === 0 ? 0 : Math.round((skorTotal / skorMaks) * 100);
  const missingTotal = stats.reduce((sum, item) => sum + item.missing, 0);

  const catatanUmum =
    missingTotal === 0
      ? `Skor terjemahanmu ${skorTotal} dari ${skorMaks} (${persen}%). Semua unsur kosakata, partikel, dan bentuk sudah tepat. Coba ulangi tanpa melihat versi benar, lalu susun kalimat baru dengan pola yang sama.`
      : `Skor terjemahanmu ${skorTotal} dari ${skorMaks} (${persen}%). ` +
        `Yang paling kuat: ${best.label}. ` +
        `Yang perlu dilatih: ${weakest?.label ?? best.label} (${missingTotal} unsur belum tepat) — ulangi pola kalimatnya pelan-pelan.`;

  return { perKalimat, skorTotal, skorMaks, catatanUmum };
}
