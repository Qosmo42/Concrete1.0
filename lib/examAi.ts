import type {
  ExamChoice,
  ExamChoicePart,
  ExamChoiceQuestion,
  ExamEssayPart,
  ExamEssaySentence,
  ExamSet,
} from "./examTypes";
import { PART_A, PART_B, PART_C, PART_D, PART_E } from "./examData";

const LETTERS: ExamChoice[] = ["a", "b", "c", "d"];
const PARTICLES = new Set([
  "は", "が", "を", "に", "で", "へ", "の", "も", "と", "か", "から", "まで",
]);

const BASE_PARTS: Record<"A" | "B" | "C" | "D", ExamChoicePart> = {
  A: PART_A,
  B: PART_B,
  C: PART_C,
  D: PART_D,
};

const KATAKANA = /[\u30a0-\u30ff\uff66-\uff9d]/;
const KANJI = /[\u4e00-\u9fff]/;
const LATIN = /[a-z]/i;
const HIRAGANA = /[\u3041-\u309f]/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function jpOk(value: string, allowedKanji = ""): boolean {
  if (!value || !HIRAGANA.test(value)) return false;
  let rest = value;
  for (const char of allowedKanji) rest = rest.split(char).join("");
  if (KATAKANA.test(rest) || KANJI.test(rest) || LATIN.test(rest)) {
    return false;
  }
  return true;
}

function readOptions(
  raw: Record<string, unknown>
): { pilihan: Record<ExamChoice, string>; jawaban: ExamChoice } | null {
  if (!isRecord(raw.pilihan)) return null;
  const pilihan = {} as Record<ExamChoice, string>;
  for (const letter of LETTERS) {
    const option = text(raw.pilihan[letter]);
    if (!jpOk(option)) return null;
    pilihan[letter] = option;
  }
  const unique = new Set(LETTERS.map((letter) => pilihan[letter]));
  if (unique.size !== 4) return null;
  const jawaban = text(raw.jawaban) as ExamChoice;
  if (!LETTERS.includes(jawaban)) return null;
  return { pilihan, jawaban };
}

function readCommon(raw: Record<string, unknown>) {
  const options = readOptions(raw);
  if (!options) return null;
  return {
    ...options,
    romaji: text(raw.romaji),
    arti: text(raw.arti),
    penjelasan: text(raw.penjelasan),
  };
}

function normalizeChoice(
  raw: unknown,
  partId: "A" | "B" | "C",
  index: number
): ExamChoiceQuestion | null {
  if (!isRecord(raw)) return null;
  const teks = text(raw.teks);
  if (!jpOk(teks, partId === "C" ? "日" : "")) return null;
  const common = readCommon(raw);
  if (!common) return null;
  if (partId === "B") {
    const kataDasar = text(raw.kataDasar);
    if (!jpOk(kataDasar)) return null;
    return {
      no: index + 1,
      teks,
      ...common,
      kataDasar,
      artiKataDasar: text(raw.artiKataDasar),
    };
  }
  return { no: index + 1, teks, ...common };
}

function normalizeD(raw: unknown): ExamChoiceQuestion[] | null {
  if (!isRecord(raw)) return null;
  const paragraphs = Array.isArray(raw.paragraf)
    ? raw.paragraf.map(text)
    : [];
  if (paragraphs.length < 1 || paragraphs.length > 2) return null;
  if (paragraphs.some((item) => !jpOk(item))) return null;
  const list = Array.isArray(raw.soal) ? raw.soal : [];
  const kept: ExamChoiceQuestion[] = [];
  const nos = new Set<number>();
  for (const item of list) {
    if (!isRecord(item)) return null;
    const no = typeof item.no === "number" ? Math.trunc(item.no) : NaN;
    const paragraf =
      typeof item.paragraf === "number" ? Math.trunc(item.paragraf) : NaN;
    if (!Number.isInteger(no) || no < 1) return null;
    if (!Number.isInteger(paragraf)) return null;
    if (paragraf < 1 || paragraf > paragraphs.length) return null;
    if (nos.has(no)) return null;
    const common = readCommon(item);
    if (!common) return null;
    const base = paragraphs[paragraf - 1] ?? "";
    if (!base.includes(`{${no}}`)) return null;
    nos.add(no);
    kept.push({ no, paragraf, teks: base, ...common });
  }
  if (kept.length < 10) return null;
  for (let index = 0; index < paragraphs.length; index++) {
    const markers = [...(paragraphs[index] ?? "").matchAll(/\{(\d+)\}/g)].map(
      (match) => Number(match[1])
    );
    const items = kept.filter((item) => item.paragraf === index + 1);
    if (markers.length !== items.length) return null;
    if (new Set(markers).size !== markers.length) return null;
    if (!items.every((item) => markers.includes(item.no))) return null;
  }
  return kept;
}

type EssayMeta = Pick<ExamEssaySentence, "kosakata" | "partikel" | "bentuk">;

function readGroupList(value: unknown): string[][] | null {
  if (!Array.isArray(value)) return null;
  const groups: string[][] = [];
  for (const raw of value) {
    const source = Array.isArray(raw) ? raw : [raw];
    const variants: string[] = [];
    for (const item of source) {
      const variant = text(item);
      if (jpOk(variant)) variants.push(variant);
    }
    if (variants.length > 0) {
      groups.push(Array.from(new Set(variants)).slice(0, 3));
    }
  }
  return groups.length > 0 ? groups : null;
}

function readParticles(value: unknown): string[][] | null {
  const groups = readGroupList(value);
  if (!groups) return null;
  const filtered = groups
    .map((group) => group.filter((item) => PARTICLES.has(item)).slice(0, 2))
    .filter((group) => group.length > 0);
  return filtered.length > 0 ? filtered : null;
}

function deriveMeta(model: string): EssayMeta {
  const tokens = model.split(/\s+/).filter(Boolean);
  const partikel: string[][] = [];
  const content: string[] = [];
  for (const token of tokens) {
    if (PARTICLES.has(token)) {
      partikel.push([token]);
      continue;
    }
    const last = token.slice(-1);
    if (token.length > 1 && PARTICLES.has(last)) {
      content.push(token.slice(0, -1));
      partikel.push([last]);
      continue;
    }
    content.push(token);
  }
  if (content.length === 0) return { kosakata: [[model]], partikel, bentuk: [] };
  if (content.length === 1) {
    return {
      kosakata: content.map((item) => [item]),
      partikel,
      bentuk: [[content[0] ?? ""]],
    };
  }
  const last = content[content.length - 1] ?? "";
  return {
    kosakata: content.slice(0, -1).map((item) => [item]),
    partikel,
    bentuk: [[last]],
  };
}

function normalizeEssay(raw: unknown): ExamEssayPart | null {
  if (!isRecord(raw)) return null;
  const teksIndonesia = text(raw.teksIndonesia);
  const instructionLike = (value: string) =>
    /^(terjemahkan|translate)\b/i.test(value.trim()) ||
    /kalimat berikut/i.test(value);
  const list = Array.isArray(raw.kalimat) ? raw.kalimat : [];
  const kalimat: ExamEssaySentence[] = [];
  for (const item of list) {
    if (!isRecord(item)) continue;
    const indonesia = text(item.indonesia);
    const model = text(item.model);
    if (!indonesia || !model || !jpOk(model)) continue;
    if (instructionLike(indonesia)) continue;
    const derived = deriveMeta(model);
    const kosakata = readGroupList(item.kosakata) ?? derived.kosakata;
    const partikel = readParticles(item.partikel) ?? derived.partikel;
    const bentuk = readGroupList(item.bentuk) ?? derived.bentuk;
    const additional = Array.isArray(item.kataTambahan)
      ? item.kataTambahan
          .map(text)
          .filter((value) => jpOk(value))
          .slice(0, 6)
      : [];
    kalimat.push({
      no: kalimat.length + 1,
      indonesia,
      model,
      kosakata,
      partikel,
      bentuk,
      kataTambahan: Array.from(new Set(additional)),
      skorMaks: 6,
    });
    if (kalimat.length >= 5) break;
  }
  if (kalimat.length < 3) return null;
  const paragraph =
    teksIndonesia && !instructionLike(teksIndonesia) && teksIndonesia.length >= 20
      ? teksIndonesia
      : kalimat.map((item) => item.indonesia).join(" ");
  return {
    id: "E",
    judul: PART_E.judul,
    instruksiJp: PART_E.instruksiJp,
    instruksiId: PART_E.instruksiId,
    teksIndonesia: paragraph,
    skorMaks: kalimat.length * 6,
    kalimat,
  };
}

export type ExamNormalizeResult =
  | { ok: true; set: ExamSet }
  | { ok: false; error: string };

function compact<T>(items: (T | null)[]): T[] {
  return items.filter((item): item is T => item !== null);
}

function trimD(items: ExamChoiceQuestion[]): ExamChoiceQuestion[] {
  if (items.length <= 20) return items;
  const kept = items.slice(0, 20);
  const keep = new Set(kept.map((item) => item.no));
  const paragraphs = new Map<number, string>();
  for (const item of kept) {
    const paragraf = item.paragraf ?? 0;
    if (paragraphs.has(paragraf)) continue;
    const base = item.teks.replace(/\{(\d+)\}/g, (marker, raw) =>
      keep.has(Number(raw)) ? marker : ""
    );
    paragraphs.set(paragraf, base);
  }
  return kept.map((item) => ({
    ...item,
    teks: paragraphs.get(item.paragraf ?? 0) ?? item.teks,
  }));
}

export function normalizeExamResponse(value: unknown): ExamNormalizeResult {
  if (!isRecord(value)) {
    return { ok: false, error: "Respons AI bukan objek JSON yang valid." };
  }

  const a = compact(
    (Array.isArray(value.A) ? value.A : []).map((item, index) =>
      normalizeChoice(item, "A", index)
    )
  ).slice(0, 20);
  if (a.length < 10) {
    return { ok: false, error: "Bagian A dari AI kurang dari 10 soal valid." };
  }

  const b = compact(
    (Array.isArray(value.B) ? value.B : []).map((item, index) =>
      normalizeChoice(item, "B", index)
    )
  ).slice(0, 13);
  if (b.length < 5) {
    return { ok: false, error: "Bagian B dari AI kurang dari 5 soal valid." };
  }

  const c = compact(
    (Array.isArray(value.C) ? value.C : []).map((item, index) =>
      normalizeChoice(item, "C", index)
    )
  ).slice(0, 5);
  if (c.length < 3) {
    return { ok: false, error: "Bagian C dari AI kurang dari 3 soal valid." };
  }

  const dRaw = normalizeD(value.D);
  if (!dRaw) {
    return {
      ok: false,
      error:
        "Bagian D dari AI tidak valid (paragraf, penanda {n}, atau opsi tidak lengkap).",
    };
  }
  const d = trimD(dRaw);
  if (d.length < 10) {
    return { ok: false, error: "Bagian D dari AI kurang dari 10 kosong valid." };
  }

  const essay = normalizeEssay(value.E);
  if (!essay) {
    return {
      ok: false,
      error:
        "Bagian E dari AI tidak valid (minimal 3 kalimat dengan model hiragana).",
    };
  }

  const parts: ExamChoicePart[] = [
    { ...BASE_PARTS.A, soal: a },
    { ...BASE_PARTS.B, soal: b },
    { ...BASE_PARTS.C, soal: c },
    { ...BASE_PARTS.D, soal: d },
  ];

  return { ok: true, set: { parts, essay } };
}

export const EXAM_MATERIAL = `Kata kerja N5: かく よむ のむ きく はなす まつ あう かう いく かえる あそぶ およぐ はたらく あるく はしる はいる のる とる つくる つかう あらう ならう いう しる わかる すむ かかる おわる もつ ある たべる みる ねる おきる でる あける しめる おしえる かりる いる あげる おぼえる あびる きる おりる つける できる する くる べんきょうする さんぽする.
Kata sifat い: おおきい ちいさい たかい ひくい やすい あたらしい ふるい いい わるい あつい さむい つめたい あたたかい すずしい むずかしい やさしい おいしい たのしい おもしろい つまらない ながい みじかい はやい おそい いそがしい ひろい せまい あかるい くらい おもい かるい ちかい とおい おおい すくない ほしい かわいい あかい あおい しろい くろい きいろい.
Kata sifat な: きれい しずか にぎやか ゆうめい げんき しんせつ べんり ひま すき きらい じょうず へた たいへん だいじょうぶ すてき いろいろ.
Kosakata: がっこう きょうしつ せんせい がくせい ともだち じゅぎょう しゅくだい しけん しつもん もんだい つくえ いす こくばん えんぴつ じしょ かばん にほんご えいご ことば なまえ やすみ だいがく いえ うち へや だいどころ おふろ おてあらい げんかん にわ まど かぎ でんき れいぞうこ でんわ こうえん き はな くさ いけ やま かわ うみ そら あめ ゆき かぜ てんき いぬ ねこ とり まち みち えき みせ ぎんこう ゆうびんきょく びょういん くうこう きっさてん しょくどう えいがかん としょかん でんしゃ ちかてつ くるま じてんしゃ ひこうき ふね ごはん あさごはん ひるごはん ばんごはん おべんとう たまご にく さかな やさい くだもの りんご みかん すし みず おちゃ ぎゅうにゅう たべもの のみもの かぞく りょうしん ちち はは あに あね おとうと いもうと こども おとこのこ おんなのこ からだ あたま かお め みみ はな くち て あし おなか さいふ くつ ぼうし とけい めがね しんぶん ざっし てがみ しゃしん おかね ふく くすり.
Partikel: は が を に で へ の も と か から まで.
Tanggal: ついたち ふつか みっか よっか いつか むいか なのか ようか ここのか とおか はつか. Hari: げつようび かようび すいようび もくようび きんようび どようび にちようび.`;

export function buildExamPrompt(): string {
  return `Buat satu paket contoh ujian bahasa Jepang N5 untuk pelajar Indonesia.
Balas HANYA dengan JSON valid tanpa markdown dan tanpa teks lain.

JUMLAH WAJIB
- A: 20 soal. Tampilkan satu bentuk kata (ます/ません/ました/ない/た/なかった), siswa memilih bentuk kamus. Pilihan a-d berisi bentuk kamus.
- B: 13 soal. Kalimat dengan （　）, di bawahnya kata dasar. Pilihan a-d berisi bentuk yang tepat.
- C: 5 soal. Tanggal, anggota keluarga, kata sifat, atau kosakata sehari-hari. Angka dan kanji 日 boleh muncul di teks C.
- D: 20 kosong dalam 2 paragraf pendek. paragraf[0] memuat penanda {1} sampai {10}, paragraf[1] memuat {11} sampai {20}. Tiap kosong memilih satu partikel.
- E: 5 kalimat Indonesia untuk diterjemahkan. Sertakan kunci dan metadata penilaian.

ATURAN TEKS
- Semua field Jepang hanya hiragana; tanpa katakana, kanji, dan tanpa huruf latin di dalamnya. Angka boleh memakai angka biasa.
- field "romaji" memakai romanisasi Hepburn; field "arti" bahasa Indonesia.
- Tepat satu jawaban benar di antara 4 opsi unik. Pengecoh harus kesalahan yang wajar (salah kelompok kata kerja, salah bunyi, partikel mirip).
- Pakai hanya kosakata dan tata bahasa N5 dari daftar materi di bawah. Variasikan tema sekolah, rumah, taman, kota, makanan, keluarga.
- Kalimat B harus mencakup: bentuk ます tanpa ます sebelum 、, bentuk ない, ましょう, negatif いい (よくなかった), bentuk くて, dan く + しました.
- Paragraf D memakai partikel は が を に で へ の も と か から まで; tiap kosong hanya satu partikel yang benar.
- Model jawaban E ditulis dengan spasi antar kata, contoh: "まいあさ ろくじに おきます".
- Metadata E: "kosakata", "partikel", "bentuk" berupa array grup; tiap grup array varian hiragana yang diterima. "kataTambahan" berisi kata netral yang boleh muncul (mis. わたし, は).

MATERI
${EXAM_MATERIAL}

FORMAT JSON
{"A":[{"teks":"のみます","romaji":"nomimasu","arti":"minum (sopan)","pilihan":{"a":"のむ","b":"のる","c":"よむ","d":"すむ"},"jawaban":"a","penjelasan":"singkat"}],
"B":[{"teks":"しょくどうに （　）、ごはんを たべます。","kataDasar":"いく","artiKataDasar":"pergi","romaji":"shokudou ni iki, gohan o tabemasu","arti":"Pergi ke kantin, lalu makan.","pilihan":{"a":"いき","b":"いく","c":"いって","d":"いかない"},"jawaban":"a","penjelasan":"singkat"}],
"C":[{"teks":"「８日」の よみかたは どれですか。","romaji":"youka","arti":"tanggal 8","pilihan":{"a":"ようか","b":"ようび","c":"はちか","d":"ようにち"},"jawaban":"a","penjelasan":"singkat"}],
"D":{"paragraf":["わたし{1}まいにち あさ ろくじ{2}おきます。","これは なん{11}ほん ですか。"],"soal":[{"no":1,"paragraf":1,"romaji":"watashi wa mainichi asa rokuji ni okimasu","arti":"Saya bangun jam enam setiap pagi.","pilihan":{"a":"は","b":"を","c":"の","d":"で"},"jawaban":"a","penjelasan":"singkat"},{"no":11,"paragraf":2,"romaji":"kore wa nan no hon desu ka","arti":"Buku apa ini?","pilihan":{"a":"の","b":"が","c":"を","d":"に"},"jawaban":"a","penjelasan":"singkat"}]},
"E":{"teksIndonesia":"Setiap pagi saya bangun jam enam. ...","kalimat":[{"indonesia":"Setiap pagi saya bangun jam enam.","model":"まいあさ ろくじに おきます","kosakata":[["まいあさ"],["ろくじ"]],"partikel":[["に"]],"bentuk":[["おきます","おきる"]],"kataTambahan":["わたし","は"]}]}}

Nilai "jawaban" harus sama persis dengan salah satu kunci di "pilihan". Isi semua bagian A-E lengkap.`;
}

export function examPartMeta(
  part: "A" | "B" | "C" | "D"
): ExamChoicePart {
  return { ...BASE_PARTS[part], soal: [] };
}

export function normalizeChoicePart(
  partId: "A" | "B" | "C",
  value: unknown,
  max: number
): ExamChoiceQuestion[] | null {
  const list = Array.isArray(value)
    ? value
    : isRecord(value) && Array.isArray(value[partId])
      ? (value[partId] as unknown[])
      : null;
  if (!list) return null;
  return compact(list.map((item, index) => normalizeChoice(item, partId, index)))
    .slice(0, max);
}

export function normalizeDPart(value: unknown): ExamChoiceQuestion[] | null {
  const raw = isRecord(value) && isRecord(value.D) ? value.D : value;
  const items = normalizeD(raw);
  return items ? trimD(items) : null;
}

export function normalizeEssayPart(value: unknown): ExamEssayPart | null {
  const raw = isRecord(value) && isRecord(value.E) ? value.E : value;
  return normalizeEssay(raw);
}

const PART_SPEC: Record<"A" | "B" | "C" | "D" | "E", string> = {
  A: `BAGIAN A (20 soal)
Tampilkan satu bentuk kata (ます/ません/ました/ない/た/なかった) di field "teks"; siswa memilih bentuk kamus.
Pilihan a-d berisi bentuk kamus. Pengecoh: salah kelompok, salah bunyi, atau kata lain yang mirip.
FORMAT: {"A":[{"teks":"のみます","romaji":"nomimasu","arti":"minum (sopan)","pilihan":{"a":"のむ","b":"のる","c":"よむ","d":"すむ"},"jawaban":"a","penjelasan":"singkat"}]} (20 item)`,
  B: `BAGIAN B (13 soal)
Kalimat dengan （　） di field "teks", kata dasar di "kataDasar", artinya "artiKataDasar"; siswa memilih bentuk yang tepat.
Wajib mencakup: bentuk ます tanpa ます sebelum 、, bentuk ない, ましょう, negatif いい (よくなかった), bentuk くて, dan く + しました.
FORMAT: {"B":[{"teks":"しょくどうに （　）、ごはんを たべます。","kataDasar":"いく","artiKataDasar":"pergi","romaji":"shokudou ni iki, gohan o tabemasu","arti":"Pergi ke kantin, lalu makan.","pilihan":{"a":"いき","b":"いく","c":"いって","d":"いかない"},"jawaban":"a","penjelasan":"singkat"}]} (13 item)`,
  C: `BAGIAN C (5 soal)
Tanggal, anggota keluarga, kata sifat, atau kosakata sehari-hari. Angka dan kanji 日 boleh muncul di teks C.
FORMAT: {"C":[{"teks":"「８日」の よみかたは どれですか。","romaji":"youka","arti":"tanggal 8","pilihan":{"a":"ようか","b":"ようび","c":"はちか","d":"ようにち"},"jawaban":"a","penjelasan":"singkat"}]} (5 item)`,
  D: `BAGIAN D (20 kosong dalam 2 paragraf)
paragraf[0] memuat penanda {1} sampai {10}; paragraf[1] memuat {11} sampai {20}. Tiap kosong memilih satu partikel.
Setiap soal wajib punya "no" dan "paragraf"; nomor harus sama dengan penanda di paragrafnya.
FORMAT: {"D":{"paragraf":["わたし{1}まいにち あさ ろくじ{2}おきます。","これは なん{11}ほん ですか。"],"soal":[{"no":1,"paragraf":1,"romaji":"watashi wa mainichi asa rokuji ni okimasu","arti":"Saya bangun jam enam setiap pagi.","pilihan":{"a":"は","b":"を","c":"の","d":"で"},"jawaban":"a","penjelasan":"singkat"},{"no":11,"paragraf":2,"romaji":"kore wa nan no hon desu ka","arti":"Buku apa ini?","pilihan":{"a":"の","b":"が","c":"を","d":"に"},"jawaban":"a","penjelasan":"singkat"}]}}
Isi 20 soal: no 1-10 untuk paragraf 1, no 11-20 untuk paragraf 2.`,
  E: `BAGIAN E (5 kalimat terjemahan)
Model jawaban ditulis dengan spasi antar kata, contoh "まいあさ ろくじに おきます".
Metadata: "kosakata", "partikel", "bentuk" berupa array grup; tiap grup array varian hiragana yang diterima. "kataTambahan" kata netral yang boleh muncul.
FORMAT: {"E":{"teksIndonesia":"...","kalimat":[{"indonesia":"Setiap pagi saya bangun jam enam.","model":"まいあさ ろくじに おきます","kosakata":[["まいあさ"],["ろくじ"]],"partikel":[["に"]],"bentuk":[["おきます","おきる"]],"kataTambahan":["わたし","は"]}]}} (5 kalimat)`,
};

export function buildExamPartPrompt(
  part: "A" | "B" | "C" | "D" | "E",
  variant = ""
): string {
  return `Buat BAGIAN ${part} saja dari contoh ujian bahasa Jepang N5 untuk pelajar Indonesia.
Balas HANYA dengan JSON valid tanpa markdown dan tanpa teks lain.

ATURAN TEKS
- Semua field Jepang hanya hiragana; tanpa katakana, kanji, dan tanpa huruf latin. Pengecualian hanya teks bagian C (angka dan kanji 日).
- field "romaji" romanisasi Hepburn; field "arti" bahasa Indonesia.
- Tepat satu jawaban benar di antara 4 opsi unik. Pengecoh harus kesalahan yang wajar.
- Pakai hanya kosakata dan tata bahasa N5 dari daftar materi. Variasikan tema sekolah, rumah, taman, kota, makanan, keluarga.
- JANGAN menyalin soal contoh format (のみます, しょくどうに..., 「８日」, わたし{1}..., kalimat E contoh). Contoh hanya menunjukkan struktur JSON.
- Acak urutan soal, kata, dan posisi jawaban. Soal pertama tiap bagian harus berbeda dari contoh dan tidak mengikuti urutan daftar materi.
- Bagian E: "teksIndonesia" wajib berupa paragraf 5 kalimat bahasa Indonesia yang utuh, BUKAN instruksi seperti "Terjemahkan kalimat berikut".
${variant ? `- Kode variasi sesi: ${variant}. Gunakan pilihan kata dan urutan yang berbeda dari sesi lain.` : ""}

${PART_SPEC[part]}

MATERI
${EXAM_MATERIAL}

Pastikan jumlah item sesuai dan JSON dapat di-parse.`;
}




