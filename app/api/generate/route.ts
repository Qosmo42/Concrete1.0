import { NextResponse, type NextRequest } from "next/server";
import { containsKatakana, withRomaji } from "@/lib/japanese";
import {
  recordAccessSuccess,
  verifyAccess,
  type AccessDecision,
} from "@/lib/access";
import { accessGateEnabled } from "@/lib/accessConfig";
import {
  buildExamPartPrompt,
  examPartMeta,
  normalizeChoicePart,
  normalizeDPart,
  normalizeEssayPart,
} from "@/lib/examAi";
import type { ExamChoicePart } from "@/lib/examTypes";

export const runtime = "nodejs";

interface AiQuestion {
  text: string;
  prompt: string;
  options: string[];
  answer: string;
  explanation: string;
}

const PLACEHOLDER_KEYS = [
  "isi-secret-key-anda",
  "your-api-key",
  "your_api_key",
  "sk-xxx",
];

function normalizeApiUrl(raw: string): string {
  const url = raw.trim().replace(/\/+$/, "");
  if (url === "") return "";
  if (/\/chat\/completions$/.test(url)) return url;
  if (/\/v1$/.test(url)) return `${url}/chat/completions`;
  return url;
}

function readConfig() {
  const url = normalizeApiUrl(process.env.AI_API_URL ?? "");
  const key = (process.env.AI_API_KEY ?? "").trim();
  const model = (process.env.AI_MODEL ?? "").trim();
  const configured =
    url !== "" &&
    key !== "" &&
    model !== "" &&
    !PLACEHOLDER_KEYS.includes(key.toLowerCase());
  return { url, key, model, configured };
}

function json(
  payload: Record<string, unknown>,
  status = 200,
  extraHeaders: Record<string, string> = {}
) {
  return NextResponse.json(payload, {
    status,
    headers: { "Cache-Control": "no-store", ...extraHeaders },
  });
}

function clientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return request.headers.get("x-real-ip")?.trim() || "local";
}

type AccessFailure = Extract<AccessDecision, { ok: false }>;

function accessError(decision: AccessFailure) {
  const headers: Record<string, string> = {};
  if (decision.retryAfter) {
    headers["Retry-After"] = String(decision.retryAfter);
  }
  return json({ ok: false, error: decision.error }, decision.status, headers);
}

function guard(
  request: NextRequest,
  checkSuccessQuota: boolean,
  countMissing = true
) {
  return verifyAccess({
    headers: request.headers,
    ip: clientIp(request),
    checkSuccessQuota,
    countMissing,
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function extractContent(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    let out = "";
    for (const part of value) {
      if (isRecord(part) && typeof part.text === "string") {
        out += part.text;
      }
    }
    return out;
  }
  return "";
}

function extractJson(text: string): Record<string, unknown> | null {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  try {
    const parsed: unknown = JSON.parse(cleaned);
    if (isRecord(parsed)) return parsed;
  } catch {
    // lanjut ke fallback di bawah
  }
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    const parsed: unknown = JSON.parse(cleaned.slice(start, end + 1));
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function shuffleOptions(options: string[]): string[] {
  const result = [...options];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const temp = result[i];
    result[i] = result[j];
    result[j] = temp;
  }
  return result;
}

function normalizeQuestions(
  decoded: Record<string, unknown>,
  max: number
): AiQuestion[] {
  const list = decoded.questions;
  if (!Array.isArray(list)) return [];
  const out: AiQuestion[] = [];
  const seen = new Set<string>();
  for (const raw of list) {
    if (!isRecord(raw)) continue;
    const text = typeof raw.text === "string" ? raw.text.trim() : "";
    const answer = typeof raw.answer === "string" ? raw.answer.trim() : "";
    if (!text || !answer || !Array.isArray(raw.options)) continue;
    if (containsKatakana(text) || seen.has(text)) continue;

    let options: string[] = [];
    for (const opt of raw.options) {
      if (typeof opt !== "string") continue;
      const value = opt.trim();
      if (value && !options.includes(value)) options.push(value);
    }
    if (options.length < 2 || !options.includes(answer)) continue;
    if (options.length > 4) {
      const others = options.filter((opt) => opt !== answer).slice(0, 3);
      options = [answer, ...others];
    }

    const prompt = typeof raw.prompt === "string" ? raw.prompt.trim() : "";
    const explanation =
      typeof raw.explanation === "string"
        ? withRomaji(raw.explanation.trim())
        : "";
    out.push({
      text,
      prompt: prompt || "Apa bacaan / arti dari teks berikut?",
      options: shuffleOptions(options),
      answer,
      explanation,
    });
    seen.add(text);
    if (out.length >= max) break;
  }
  return out;
}

function errorDetail(error: unknown): string {
  if (!(error instanceof Error)) return "tidak diketahui";
  const cause = (error as { cause?: unknown }).cause;
  const causeMessage =
    cause instanceof Error && cause.message ? ` (${cause.message})` : "";
  return `${error.message}${causeMessage}`;
}

async function requestAiCompletion(
  config: { url: string; key: string; model: string },
  payload: Record<string, unknown>,
  timeoutMs: number
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let upstream: Response | null = null;
  let fetchError: unknown = null;
  try {
    upstream = await fetch(config.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.key}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (error) {
    fetchError = error;
  } finally {
    clearTimeout(timer);
  }
  if (!upstream) {
    throw new Error(`Gagal menghubungi API AI: ${errorDetail(fetchError)}`);
  }
  const responseText = await upstream.text();
  if (!upstream.ok) {
    if (upstream.status === 404) {
      throw new Error(
        "Model AI tidak tersedia di provider (404). Periksa nilai AI_MODEL di .env terhadap daftar model provider."
      );
    }
    if (upstream.status === 429) {
      throw new Error(
        "Batas permintaan AI tercapai (429). Tunggu beberapa detik lalu coba lagi."
      );
    }
    let message = "";
    try {
      const parsed: unknown = JSON.parse(responseText);
      if (isRecord(parsed)) {
        const err = parsed.error;
        if (isRecord(err) && typeof err.message === "string") message = err.message;
        else if (typeof parsed.message === "string") message = parsed.message;
      }
    } catch {
      // abaikan respons error non-JSON
    }
    throw new Error(
      `API AI mengembalikan status ${upstream.status}${message ? `: ${message}` : "."}`
    );
  }
  let data: unknown = null;
  try {
    data = JSON.parse(responseText);
  } catch {
    data = null;
  }
  let content = "";
  let reasoning = "";
  let finishReason = "";
  if (isRecord(data) && Array.isArray(data.choices)) {
    const first = data.choices[0];
    if (isRecord(first)) {
      if (typeof first.finish_reason === "string") finishReason = first.finish_reason;
      if (isRecord(first.message)) {
        content = extractContent(first.message.content);
        reasoning = extractContent(first.message.reasoning_content);
      }
    }
  }
  if (finishReason === "length") {
    throw new Error(
      "Respons AI terpotong sebelum selesai (finish_reason: length). Gunakan model non-reasoning seperti gpt-6.1-terra, atau minta jumlah soal lebih sedikit."
    );
  }
  if (!content.trim()) {
    throw new Error(
      reasoning.trim()
        ? "Model AI hanya mengirim proses reasoning tanpa jawaban final. Gunakan model non-reasoning seperti gpt-6.1-terra."
        : "Respons API AI tidak berisi teks."
    );
  }
  return content;
}

async function askExamPart(
  config: { url: string; key: string; model: string },
  part: "A" | "B" | "C" | "D" | "E"
): Promise<unknown> {
  const payload = {
    model: config.model,
    messages: [
      {
        role: "system",
        content:
          "Kamu adalah guru bahasa Jepang N5 untuk pelajar Indonesia. Jawab langsung tanpa proses berpikir. Selalu membalas HANYA dengan JSON valid tanpa markdown.",
      },
      { role: "user", content: buildExamPartPrompt(part, Math.random().toString(36).slice(2, 8)) },
    ],
    temperature: 0.7,
    max_tokens: 4096,
    // Matikan reasoning agar token tidak habis sebelum JSON selesai.
    reasoning_effort: "none",
  };
  const content = await requestAiCompletion(config, payload, 120000);
  const decoded = extractJson(content);
  if (!decoded) {
    throw new Error(`Bagian ${part}: respons AI bukan JSON valid.`);
  }
  return decoded;
}

async function withRetry<T>(
  part: string,
  run: () => Promise<T>
): Promise<T> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await run();
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error(`Bagian ${part}: gagal dibuat.`);
}

async function generateExam(config: {
  url: string;
  key: string;
  model: string;
}) {
  try {
    const makeChoices = (id: "A" | "B" | "C", max: number, min: number) =>
      withRetry(id, async () => {
        const list = normalizeChoicePart(
          id,
          await askExamPart(config, id),
          max
        );
        if (!list || list.length < min) {
          throw new Error(`Bagian ${id}: soal valid kurang dari ${min}.`);
        }
        return list;
      });
    const makeD = () =>
      withRetry("D", async () => {
        const list = normalizeDPart(await askExamPart(config, "D"));
        if (!list || list.length < 10) {
          throw new Error("Bagian D: kosong valid kurang dari 10.");
        }
        return list;
      });
    const makeEssay = () =>
      withRetry("E", async () => {
        const part = normalizeEssayPart(await askExamPart(config, "E"));
        if (!part) {
          throw new Error("Bagian E: minimal 3 kalimat valid.");
        }
        return part;
      });

    // Workspace AI membatasi 3 permintaan bersamaan; pakai 2 agar aman.
    const [a, b] = await Promise.all([
      makeChoices("A", 20, 10),
      makeChoices("B", 13, 5),
    ]);
    const [c, d] = await Promise.all([
      makeChoices("C", 5, 3),
      makeD(),
    ]);
    const essay = await makeEssay();

    const parts: ExamChoicePart[] = [
      { ...examPartMeta("A"), soal: a },
      { ...examPartMeta("B"), soal: b },
      { ...examPartMeta("C"), soal: c },
      { ...examPartMeta("D"), soal: d },
    ];
    return json({ ok: true, model: config.model, set: { parts, essay } });
  } catch (error) {
    return json(
      {
        ok: false,
        error:
          error instanceof Error
            ? error.message
            : "Gagal membuat paket ujian.",
      },
      502
    );
  }
}

export async function GET(request: NextRequest) {
  const access = guard(request, false, false);
  if (!access.ok) return accessError(access);

  if (request.nextUrl.searchParams.get("action") === "status") {
    const { configured, model } = readConfig();
    return json({
      ok: true,
      configured,
      model: configured ? model : null,
      accessRequired: accessGateEnabled(),
    });
  }
  return json(
    {
      ok: false,
      error: "Gunakan GET ?action=status atau POST untuk membuat soal.",
    },
    405
  );
}

export async function POST(request: NextRequest) {
  const access = guard(request, true);
  if (!access.ok) return accessError(access);

  const config = readConfig();
  if (!config.configured) {
    return json(
      {
        ok: false,
        error:
          "AI belum dikonfigurasi. Isi AI_API_URL, AI_API_KEY, dan AI_MODEL di file .env.",
      },
      503
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Body request harus berupa JSON yang valid." }, 400);
  }
  if (!isRecord(body)) {
    return json({ ok: false, error: "Body request harus berupa objek JSON." }, 400);
  }

  const mode = typeof body.mode === "string" ? body.mode : "mixed";
  if (!["hiragana", "vocab", "mixed", "exam"].includes(mode)) {
    return json(
      {
        ok: false,
        error:
          "Mode tidak valid. Gunakan hiragana, vocab, mixed, atau exam.",
      },
      400
    );
  }
  const rawCount =
    typeof body.count === "number" && Number.isFinite(body.count)
      ? Math.trunc(body.count)
      : 10;
  const count = Math.min(20, Math.max(1, rawCount));

  if (mode === "exam") {
    const response = await generateExam(config);
    if (response.status === 200) recordAccessSuccess(access.codeKey);
    return response;
  }

  const modeRule =
    mode === "hiragana"
      ? "Semua soal menampilkan satu huruf/suku kata hiragana dan menanyakan cara bacanya dalam romaji. Hiragana saja, tanpa katakana atau kanji."
      : mode === "vocab"
        ? "Semua soal menampilkan satu kata N5 dalam hiragana dan menanyakan artinya dalam bahasa Indonesia. Hiragana saja, tanpa katakana atau kanji."
        : "Campur soal hiragana (tanya romaji) dan soal kosakata N5 (tanya arti bahasa Indonesia). Hiragana saja, tanpa katakana atau kanji.";

  const variant = Math.random().toString(36).slice(2, 8);
  const userPrompt = `Buat ${count} soal pilihan ganda latihan bahasa Jepang N5 untuk pelajar Indonesia.

Aturan:
- ${modeRule}
- Setiap soal punya 4 pilihan jawaban unik berupa string, tepat 1 jawaban benar, dan penjelasan singkat dalam bahasa Indonesia.
- Dalam penjelasan, tuliskan romaji untuk kata Jepang di dalam tanda kurung, contoh: "Kata ともだち (tomodachi) berarti teman."
- Gunakan romanisasi Hepburn untuk jawaban romaji.
- Tampilkan teks Jepang tanpa romaji pada field "text".
- Jangan memakai katakana atau kanji; tulis semua kata Jepang dalam hiragana. Lewati kata serapan yang biasanya ditulis katakana.
- Field "prompt" berisi instruksi singkat dalam bahasa Indonesia, misalnya "Huruf hiragana ini dibaca apa?" atau "Apa arti kata ini?".
- Acak posisi jawaban benar. Jangan mengulang soal yang sama.
- JANGAN menyalin atau meniru soal contoh dari mode lokal/template (mis. huruf あ/きゃ/ぽ atau kata がっこう/たべる). Buat pilihan kata/huruf yang berbeda dan acak.
- Kode variasi sesi: ${variant}. Gunakan kombinasi soal yang berbeda dari permintaan lain.

Balas HANYA dengan JSON valid berikut (tanpa teks lain):
{"questions":[{"text":"...","prompt":"...","options":["...","...","...","..."],"answer":"...","explanation":"..."}]}

Nilai "answer" harus sama persis dengan salah satu string di "options".`;

  const payload = {
    model: config.model,
    messages: [
      {
        role: "system",
        content:
          "Kamu adalah guru bahasa Jepang N5 untuk pelajar Indonesia. Selalu membalas HANYA dengan JSON valid tanpa markdown.",
      },
      { role: "user", content: userPrompt },
    ],
    temperature: 0.8,
    // Model reasoning memakai token untuk reasoning_content sebelum final content.
    max_tokens: 4096,
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60000);
  let upstream: Response | null = null;
  let fetchError: unknown = null;
  try {
    upstream = await fetch(config.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.key}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (error) {
    fetchError = error;
  } finally {
    clearTimeout(timer);
  }

  if (!upstream) {
    const detail = fetchError instanceof Error ? fetchError.message : "tidak diketahui";
    return json({ ok: false, error: `Gagal menghubungi API AI: ${detail}` }, 502);
  }

  const responseText = await upstream.text();
  if (!upstream.ok) {
    let message = "";
    try {
      const parsed: unknown = JSON.parse(responseText);
      if (isRecord(parsed)) {
        const err = parsed.error;
        if (isRecord(err) && typeof err.message === "string") message = err.message;
        else if (typeof parsed.message === "string") message = parsed.message;
      }
    } catch {
      // abaikan respons error non-JSON
    }
    return json(
      {
        ok: false,
        error: `API AI mengembalikan status ${upstream.status}${message ? `: ${message}` : "."}`,
      },
      502
    );
  }

  let data: unknown;
  try {
    data = JSON.parse(responseText);
  } catch {
    data = null;
  }

  let content = "";
  let finishReason = "";
  if (isRecord(data) && Array.isArray(data.choices)) {
    const first = data.choices[0];
    if (isRecord(first)) {
      if (typeof first.finish_reason === "string") finishReason = first.finish_reason;
      if (isRecord(first.message)) content = extractContent(first.message.content);
    }
  }
  if (!content.trim()) {
    const error =
      finishReason === "length"
        ? "Model kehabisan token sebelum menghasilkan soal (reasoning). Coba model non-reasoning atau naikkan batas token."
        : "Respons API AI tidak berisi soal.";
    return json({ ok: false, error }, 502);
  }

  const decoded = extractJson(content);
  if (!decoded) {
    return json({ ok: false, error: "Respons API AI bukan JSON yang valid." }, 502);
  }

  const questions = normalizeQuestions(decoded, count);
  if (questions.length === 0) {
    return json(
      { ok: false, error: "Soal dari API AI tidak valid atau kosong. Coba lagi." },
      502
    );
  }

  recordAccessSuccess(access.codeKey);
  return json({ ok: true, model: config.model, questions });
}

