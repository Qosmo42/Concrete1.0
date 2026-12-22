import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import dotenv from "dotenv";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "2mb" }));

// Enable CORS for web, PWA, and Capacitor native apps (capacitor://, http://localhost)
app.use((_req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.header("Access-Control-Allow-Headers", "Content-Type, Authorization, Accept, Origin, X-Requested-With");
  if (_req.method === "OPTIONS") {
    return res.sendStatus(200);
  }
  next();
});

// Neural voices list for Background Web App Audio TTS
const CURATED_NEURAL_VOICES = [
  { id: "pt-BR-AntonioNeural", name: "Antonio", lang: "pt-BR", gender: "Male" },
  { id: "pt-BR-FranciscaNeural", name: "Francisca", lang: "pt-BR", gender: "Female" },
  { id: "pt-BR-ThalitaMultilingualNeural", name: "Thalita", lang: "pt-BR", gender: "Female" },
  { id: "pt-PT-DuarteNeural", name: "Duarte", lang: "pt-PT", gender: "Male" },
  { id: "pt-PT-RaquelNeural", name: "Raquel", lang: "pt-PT", gender: "Female" },
  { id: "en-US-GuyNeural", name: "Guy", lang: "en-US", gender: "Male" },
  { id: "en-US-JennyNeural", name: "Jenny", lang: "en-US", gender: "Female" },
  { id: "es-ES-ElviraNeural", name: "Elvira", lang: "es-ES", gender: "Female" },
];

// Fast in-memory cache for legal/open book search results (10 min TTL)
interface ServerBookResult {
  id: string;
  title: string;
  author: string;
  format: string;
  source: string;
  url: string;
  coverUrl?: string;
  year?: number;
  language?: string;
  directAccess?: boolean;
}

const bookSearchCache = new Map<string, { expiresAt: number; results: ServerBookResult[] }>();
const BOOK_SEARCH_CACHE_TTL_MS = 10 * 60 * 1000;

async function fetchJsonWithTimeout(url: string, timeoutMs: number): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "YuBooksReader/1.0" },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function scoreBookResult(item: ServerBookResult, normQuery: string): number {
  let score = 0;
  const normTitle = normalizeText(item.title);
  const normAuthor = normalizeText(item.author);

  if (normTitle === normQuery) score += 120;
  else if (normTitle.includes(normQuery)) score += 70;
  else {
    const tokens = normQuery.split(/\s+/).filter((t) => t.length >= 2);
    const hits = tokens.filter((t) => normTitle.includes(t) || normAuthor.includes(t)).length;
    score += hits * 15;
  }

  if (item.language && item.language.toLowerCase().startsWith("pt")) score += 30;
  if (item.directAccess) score += 25;
  if (item.coverUrl) score += 15;
  if (item.year) score += 5;
  return score;
}

// In-memory LRU cache & in-flight dedup for synthesized MP3 chunks
const ttsCache = new Map<string, Buffer>();
const ttsInFlight = new Map<string, Promise<Buffer>>();
const MAX_TTS_CACHE_ITEMS = 250;

function setTtsCache(key: string, buf: Buffer) {
  if (ttsCache.has(key)) {
    ttsCache.delete(key);
  } else if (ttsCache.size >= MAX_TTS_CACHE_ITEMS) {
    const oldestKey = ttsCache.keys().next().value;
    if (oldestKey) ttsCache.delete(oldestKey);
  }
  ttsCache.set(key, buf);
}

function escapeXmlForSsml(text: string): string {
  return text
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, " ")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

async function synthesizeWithEdgeTts(text: string, voice: string, pitchPct: number): Promise<Buffer> {
  const tts = new MsEdgeTTS({ connectionTimeoutMs: 8000, synthesisTimeoutMs: 12000 });
  const pitchStr = `${pitchPct >= 0 ? "+" : ""}${pitchPct}%`;
  const safeText = escapeXmlForSsml(text);

  try {
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(safeText, { pitch: pitchStr });

    return await new Promise<Buffer>((resolve, reject) => {
      const chunks: Buffer[] = [];
      const timeout = setTimeout(() => {
        reject(new Error("Edge TTS synthesis timeout"));
      }, 12000);

      audioStream.on("data", (chunk: Buffer) => {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      });
      audioStream.on("end", () => {
        clearTimeout(timeout);
        const result = Buffer.concat(chunks);
        if (result.length === 0) {
          reject(new Error("Edge TTS returned empty audio"));
        } else {
          resolve(result);
        }
      });
      audioStream.on("error", (err: Error) => {
        clearTimeout(timeout);
        reject(err);
      });
    });
  } finally {
    try {
      tts.close();
    } catch {
      // Ignore socket cleanup errors
    }
  }
}

async function synthesizeWithGoogleFallback(text: string, lang: string): Promise<Buffer> {
  const tl = lang.startsWith("pt") ? "pt-BR" : lang.split("-")[0] || "pt-BR";
  const url = `https://translate.google.com/translate_tts?ie=UTF-8&q=${encodeURIComponent(text.slice(0, 200))}&tl=${encodeURIComponent(tl)}&client=tw-ob`;
  const response = await fetch(url, {
    headers: {
      "User-Agent": "Mozilla/5.0",
    },
  });
  if (!response.ok) {
    throw new Error(`Fallback TTS HTTP ${response.status}`);
  }
  const arrayBuf = await response.arrayBuffer();
  return Buffer.from(arrayBuf);
}

// Initialize Gemini SDK with telemetry header
const apiKey = process.env.GEMINI_API_KEY;
let ai: GoogleGenAI | null = null;

if (apiKey) {
  ai = new GoogleGenAI({
    apiKey: apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      }
    }
  });
} else {
  console.warn("GEMINI_API_KEY environment variable is not defined. AI assistant features will be unavailable.");
}

// In-memory session store for native Capacitor Google Auth token exchange (5 min TTL)
const authSessionMap = new Map<string, { idToken: string; name?: string; email?: string; expiresAt: number }>();

app.post("/api/auth/complete", (req, res) => {
  const session = typeof req.body?.session === "string" ? req.body.session.trim() : "";
  const idToken = typeof req.body?.idToken === "string" ? req.body.idToken.trim() : "";
  if (!session || !idToken) {
    return res.status(400).json({ error: "Parâmetros inválidos para autenticação." });
  }
  authSessionMap.set(session, {
    idToken,
    name: typeof req.body?.name === "string" ? req.body.name : undefined,
    email: typeof req.body?.email === "string" ? req.body.email : undefined,
    expiresAt: Date.now() + 5 * 60 * 1000,
  });
  return res.json({ ok: true });
});

app.get("/api/auth/poll", (req, res) => {
  const session = typeof req.query?.session === "string" ? req.query.session.trim() : "";
  if (!session) {
    return res.status(400).json({ error: "Sessão não informada." });
  }
  const entry = authSessionMap.get(session);
  if (entry && entry.expiresAt > Date.now()) {
    authSessionMap.delete(session);
    return res.json({ ready: true, idToken: entry.idToken, name: entry.name, email: entry.email });
  }
  return res.json({ ready: false });
});

// API routes first
app.get("/api/tts/voices", (_req, res) => {
  res.json({ voices: CURATED_NEURAL_VOICES });
});

app.get("/api/books/search", async (req, res) => {
  const rawQuery = typeof req.query.q === "string" ? req.query.q.trim() : "";
  if (rawQuery.length < 2) {
    return res.json({ results: [] });
  }

  const normQuery = normalizeText(rawQuery);
  const cacheKey = normQuery;
  const cached = bookSearchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return res.json({ results: cached.results });
  }

  const encoded = encodeURIComponent(rawQuery);
  const iaQuery = encodeURIComponent(`(${rawQuery}) AND mediatype:texts`);

  const [openLibraryData, internetArchiveData, gutendexData] = await Promise.all([
    fetchJsonWithTimeout(
      `https://openlibrary.org/search.json?q=${encoded}&limit=18&fields=key,title,author_name,first_publish_year,cover_i,ia,language,ebook_access`,
      4500
    ),
    fetchJsonWithTimeout(
      `https://archive.org/advancedsearch.php?q=${iaQuery}&fl[]=identifier,title,creator,year,language,format&rows=18&page=1&output=json`,
      4500
    ),
    fetchJsonWithTimeout(
      `https://gutendex.com/books/?search=${encoded}`,
      3000
    ),
  ]);

  const combined: ServerBookResult[] = [];
  const seenKeys = new Set<string>();

  const pushUnique = (item: ServerBookResult) => {
    const key = `${normalizeText(item.title)}|${normalizeText(item.author)}|${item.source}`;
    if (seenKeys.has(key) || !item.title.trim()) return;
    seenKeys.add(key);
    combined.push(item);
  };

  if (Array.isArray(openLibraryData?.docs)) {
    for (let i = 0; i < openLibraryData.docs.length; i++) {
      const doc = openLibraryData.docs[i];
      if (!doc?.title) continue;
      const author =
        Array.isArray(doc.author_name) && doc.author_name.length > 0
          ? String(doc.author_name[0])
          : "Autor Desconhecido";
      const langs: string[] = Array.isArray(doc.language) ? doc.language : [];
      const lang = langs.includes("por")
        ? "PT"
        : langs[0]
          ? String(langs[0]).slice(0, 2).toUpperCase()
          : undefined;
      const hasArchiveId = Array.isArray(doc.ia) && doc.ia.length > 0;
      const isPublic = doc.ebook_access === "public" || doc.ebook_access === "borrowable";
      const url = isPublic && hasArchiveId
        ? `https://archive.org/details/${encodeURIComponent(String(doc.ia[0]))}`
        : doc.key
          ? `https://openlibrary.org${doc.key}`
          : `https://openlibrary.org/search?q=${encoded}`;
      const coverUrl =
        typeof doc.cover_i === "number"
          ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg`
          : undefined;
      const workId = doc.key ? String(doc.key).replace("/works/", "") : String(i);

      pushUnique({
        id: `ol-${workId}-${i}`,
        title: String(doc.title).trim(),
        author,
        format: isPublic ? "PDF, EPUB" : "Catálogo / Prévia",
        source: "Open Library",
        url,
        coverUrl,
        year: typeof doc.first_publish_year === "number" ? doc.first_publish_year : undefined,
        language: lang,
        directAccess: isPublic,
      });
    }
  }

  if (Array.isArray(internetArchiveData?.response?.docs)) {
    for (let i = 0; i < internetArchiveData.response.docs.length; i++) {
      const doc = internetArchiveData.response.docs[i];
      if (!doc?.identifier || !doc?.title) continue;
      const titleStr = Array.isArray(doc.title) ? String(doc.title[0]) : String(doc.title);
      const creatorStr = Array.isArray(doc.creator)
        ? String(doc.creator[0])
        : doc.creator
          ? String(doc.creator)
          : "Acervo Público";
      const formatsRaw: string[] = Array.isArray(doc.format) ? doc.format : [];
      const foundFormats: string[] = [];
      if (formatsRaw.some((f) => /pdf/i.test(f))) foundFormats.push("PDF");
      if (formatsRaw.some((f) => /epub/i.test(f))) foundFormats.push("EPUB");
      const rawLang = Array.isArray(doc.language) ? String(doc.language[0]) : doc.language ? String(doc.language) : "";
      const lang = /por|portug/i.test(rawLang)
        ? "PT"
        : rawLang
          ? rawLang.slice(0, 2).toUpperCase()
          : undefined;
      const yearNum = doc.year ? parseInt(String(doc.year), 10) : undefined;
      const identifier = encodeURIComponent(String(doc.identifier));

      pushUnique({
        id: `ia-${doc.identifier}`,
        title: titleStr.trim(),
        author: creatorStr.trim(),
        format: foundFormats.length > 0 ? foundFormats.join(", ") : "PDF / Leitura Online",
        source: "Internet Archive",
        url: `https://archive.org/details/${identifier}`,
        coverUrl: `https://archive.org/services/img/${identifier}`,
        year: Number.isFinite(yearNum) ? yearNum : undefined,
        language: lang,
        directAccess: foundFormats.length > 0,
      });
    }
  }

  if (Array.isArray(gutendexData?.results)) {
    for (let i = 0; i < Math.min(12, gutendexData.results.length); i++) {
      const book = gutendexData.results[i];
      if (!book?.title) continue;
      const availableFormats: string[] = [];
      if (book.formats?.["application/epub+zip"]) availableFormats.push("EPUB");
      if (book.formats?.["application/pdf"]) availableFormats.push("PDF");
      if (book.formats?.["text/plain; charset=utf-8"] || book.formats?.["text/plain"]) {
        availableFormats.push("TXT");
      }
      const author =
        Array.isArray(book.authors) && book.authors.length > 0
          ? String(book.authors[0].name)
          : "Domínio Público";
      const langs: string[] = Array.isArray(book.languages) ? book.languages : [];
      const lang = langs.includes("pt")
        ? "PT"
        : langs[0]
          ? String(langs[0]).slice(0, 2).toUpperCase()
          : undefined;

      pushUnique({
        id: `gx-${book.id}`,
        title: String(book.title).trim(),
        author,
        format: availableFormats.length > 0 ? availableFormats.join(", ") : "EPUB, HTML",
        source: "Project Gutenberg",
        url: `https://www.gutenberg.org/ebooks/${book.id}`,
        coverUrl: book.formats?.["image/jpeg"] || undefined,
        language: lang,
        directAccess: true,
      });
    }
  }

  combined.sort((a, b) => scoreBookResult(b, normQuery) - scoreBookResult(a, normQuery));

  if (bookSearchCache.size >= 80) {
    const oldestKey = bookSearchCache.keys().next().value;
    if (oldestKey) bookSearchCache.delete(oldestKey);
  }
  bookSearchCache.set(cacheKey, {
    expiresAt: Date.now() + BOOK_SEARCH_CACHE_TTL_MS,
    results: combined,
  });

  res.json({ results: combined });
});

app.post("/api/tts", async (req, res) => {
  try {
    const rawText = typeof req.body?.text === "string" ? req.body.text.trim() : "";
    if (!rawText) {
      return res.status(400).json({ error: "Texto vazio para síntese de voz." });
    }

    const text = rawText.slice(0, 1000);
    const requestedVoice = typeof req.body?.voice === "string" && req.body.voice.trim()
      ? req.body.voice.trim()
      : "pt-BR-AntonioNeural";
    const safeVoice = /^[a-zA-Z0-9-]+$/.test(requestedVoice)
      ? requestedVoice
      : "pt-BR-AntonioNeural";

    const pitchNum = typeof req.body?.pitch === "number" && Number.isFinite(req.body.pitch)
      ? Math.min(2.0, Math.max(0.5, req.body.pitch))
      : 1.0;
    const pitchPct = Math.round((pitchNum - 1.0) * 50);

    const cacheKey = `${safeVoice}|${pitchPct}|${text}`;
    const cached = ttsCache.get(cacheKey);
    if (cached) {
      res.setHeader("Content-Type", "audio/mpeg");
      res.setHeader("Content-Length", cached.length.toString());
      res.setHeader("Cache-Control", "public, max-age=3600");
      return res.send(cached);
    }

    let pendingPromise = ttsInFlight.get(cacheKey);
    if (!pendingPromise) {
      pendingPromise = (async () => {
        try {
          return await synthesizeWithEdgeTts(text, safeVoice, pitchPct);
        } catch (edgeErr) {
          console.warn("[/api/tts] Edge TTS failed, using fallback:", (edgeErr as Error)?.message || edgeErr);
          return await synthesizeWithGoogleFallback(text, safeVoice.slice(0, 5));
        }
      })();
      ttsInFlight.set(cacheKey, pendingPromise);
    }

    let audioBuffer: Buffer;
    try {
      audioBuffer = await pendingPromise;
    } finally {
      ttsInFlight.delete(cacheKey);
    }

    setTtsCache(cacheKey, audioBuffer);
    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Content-Length", audioBuffer.length.toString());
    res.setHeader("Cache-Control", "public, max-age=3600");
    return res.send(audioBuffer);
  } catch (err: any) {
    console.error("[/api/tts] Synthesis error:", err);
    return res.status(500).json({ error: "Falha ao sintetizar áudio para leitura." });
  }
});

const LANGUAGE_CODE_MAP: Record<string, string> = {
  pt: "pt",
  "pt-br": "pt",
  "portugues": "pt",
  "portuguese": "pt",
  en: "en",
  "en-us": "en",
  "english": "en",
  "ingles": "en",
  es: "es",
  "espanol": "es",
  "espanhol": "es",
  "spanish": "es",
  fr: "fr",
  "francais": "fr",
  "frances": "fr",
  "french": "fr",
  it: "it",
  "italiano": "it",
  "italian": "it",
  de: "de",
  "deutsch": "de",
  "alemao": "de",
  "german": "de",
};

function resolveTargetLangCode(raw: string): string {
  const norm = normalizeText(raw || "pt");
  return LANGUAGE_CODE_MAP[norm] || (norm.length >= 2 ? norm.slice(0, 2) : "pt");
}

function splitTextIntoTranslateChunks(text: string, maxLen = 3600): string[] {
  if (text.length <= maxLen) return [text];
  const chunks: string[] = [];
  const paragraphs = text.split(/(\n{2,})/);
  let current = "";

  const pushCurrent = () => {
    if (current) {
      chunks.push(current);
      current = "";
    }
  };

  for (const part of paragraphs) {
    if (!part) continue;
    if (current.length + part.length <= maxLen) {
      current += part;
      continue;
    }
    pushCurrent();
    if (part.length <= maxLen) {
      current = part;
      continue;
    }
    // Split oversized paragraph by sentence boundaries
    const sentences = part.split(/(?<=[.!?…])\s+/);
    let sentBuf = "";
    for (const s of sentences) {
      if ((sentBuf ? sentBuf.length + 1 : 0) + s.length <= maxLen) {
        sentBuf = sentBuf ? `${sentBuf} ${s}` : s;
      } else {
        if (sentBuf) chunks.push(sentBuf);
        if (s.length <= maxLen) {
          sentBuf = s;
        } else {
          // Hard split very long unbroken string
          for (let i = 0; i < s.length; i += maxLen) {
            chunks.push(s.slice(i, i + maxLen));
          }
          sentBuf = "";
        }
      }
    }
    if (sentBuf) current = sentBuf;
  }
  pushCurrent();
  return chunks.length > 0 ? chunks : [text];
}

const translateCache = new Map<string, string>();
const MAX_TRANSLATE_CACHE = 400;

function setTranslateCache(key: string, val: string) {
  if (translateCache.has(key)) {
    translateCache.delete(key);
  } else if (translateCache.size >= MAX_TRANSLATE_CACHE) {
    const oldest = translateCache.keys().next().value;
    if (oldest) translateCache.delete(oldest);
  }
  translateCache.set(key, val);
}

async function callGoogleTranslateGtx(chunk: string, tl: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(tl)}&dt=t`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
        "User-Agent": "Mozilla/5.0",
      },
      body: new URLSearchParams({ q: chunk }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`GTX HTTP ${res.status}`);
    }
    const data = await res.json();
    if (!Array.isArray(data?.[0])) {
      throw new Error("GTX invalid response");
    }
    return data[0]
      .map((seg: any) => (Array.isArray(seg) && typeof seg[0] === "string" ? seg[0] : ""))
      .join("");
  } finally {
    clearTimeout(timer);
  }
}

async function callGoogleTranslateClients5(chunk: string, tl: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const url = `https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=${encodeURIComponent(tl)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
        "User-Agent": "Mozilla/5.0",
      },
      body: new URLSearchParams({ q: chunk }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Clients5 HTTP ${res.status}`);
    }
    const data = await res.json();
    if (Array.isArray(data) && Array.isArray(data[0]) && typeof data[0][0] === "string") {
      return data[0][0];
    }
    if (Array.isArray(data) && typeof data[0] === "string") {
      return data[0];
    }
    throw new Error("Clients5 invalid response");
  } finally {
    clearTimeout(timer);
  }
}

async function translateChunkFree(chunk: string, tl: string): Promise<string> {
  if (!chunk.trim()) return chunk;
  const cacheKey = `${tl}|${chunk}`;
  const cached = translateCache.get(cacheKey);
  if (cached !== undefined) return cached;

  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const translated = await callGoogleTranslateGtx(chunk, tl);
      if (translated) {
        setTranslateCache(cacheKey, translated);
        return translated;
      }
    } catch (err) {
      lastErr = err;
    }
    try {
      const translated = await callGoogleTranslateClients5(chunk, tl);
      if (translated) {
        setTranslateCache(cacheKey, translated);
        return translated;
      }
    } catch (err) {
      lastErr = err;
    }
    if (attempt === 0) {
      await new Promise((r) => setTimeout(r, 350));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Falha ao traduzir texto.");
}

async function translateTextFree(text: string, tl: string): Promise<string> {
  if (!text || !text.trim()) return text;
  const chunks = splitTextIntoTranslateChunks(text, 3600);
  const out: string[] = [];
  for (const chunk of chunks) {
    out.push(await translateChunkFree(chunk, tl));
  }
  return out.join("");
}

function cleanSynopsisText(raw: string, maxChars = 420): string {
  let s = raw
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[*_`#>]+/g, "")
    .replace(/\(\s*ouça[^)]*\)/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  // Drop trailing "Contains:" / "----------" / source notes from Open Library
  const cutIdx = s.search(/\b(Contains:|Preceded by:|Followed by:|Source:|From Wikipedia)\b/i);
  if (cutIdx > 80) {
    s = s.slice(0, cutIdx).trim();
  }

  if (s.length <= maxChars) return s;
  const clipped = s.slice(0, maxChars);
  const lastPeriod = Math.max(clipped.lastIndexOf(". "), clipped.lastIndexOf("! "), clipped.lastIndexOf("? "));
  if (lastPeriod > 140) {
    return clipped.slice(0, lastPeriod + 1).trim();
  }
  const lastSpace = clipped.lastIndexOf(" ");
  return `${(lastSpace > 100 ? clipped.slice(0, lastSpace) : clipped).trim()}…`;
}

function matchesBookQuery(title: string, query: string): boolean {
  const normT = normalizeText(title);
  const tokens = normalizeText(query).split(/\s+/).filter((t) => t.length >= 3);
  if (tokens.length === 0) return true;
  const hits = tokens.filter((t) => normT.includes(t)).length;
  return hits >= Math.max(1, Math.ceil(tokens.length * 0.5));
}

function isLikelyBookSummary(text: string): boolean {
  return /(livro|romance|obra|novela|série|trilogia|saga|conto|biografia|publicad[oa]|escrit[oa]|autor|autora|protagonista|história|book|novel|series|written by|published|fantasy|memoir|story|follows)/i.test(
    text
  );
}

interface BookSummaryCacheEntry {
  expiresAt: number;
  payload: {
    summary: string | null;
    title?: string;
    subtitle?: string;
    source?: string;
  };
}

const bookSummaryCache = new Map<string, BookSummaryCacheEntry>();
const BOOK_SUMMARY_TTL_MS = 30 * 60 * 1000;

async function fetchWikipediaSummary(lang: "pt" | "en", query: string): Promise<{ title: string; extract: string } | null> {
  const searchTerm = lang === "pt" ? `${query} livro` : `${query} book novel`;
  const searchUrl = `https://${lang}.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
    searchTerm
  )}&format=json&srlimit=4`;

  const searchData = await fetchJsonWithTimeout(searchUrl, 3800);
  const candidates: Array<{ title?: string; snippet?: string }> = Array.isArray(searchData?.query?.search)
    ? searchData.query.search
    : [];

  for (const cand of candidates) {
    const title = cand?.title ? String(cand.title) : "";
    if (!title || !matchesBookQuery(title, query)) continue;
    const summaryUrl = `https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
    const sum = await fetchJsonWithTimeout(summaryUrl, 3800);
    if (!sum || sum.type === "disambiguation" || typeof sum.extract !== "string") continue;
    const extract = sum.extract.trim();
    if (extract.length < 60) continue;
    if (!isLikelyBookSummary(extract) && !isLikelyBookSummary(String(sum.description || ""))) {
      continue;
    }
    return {
      title: String(sum.title || title),
      extract,
    };
  }
  return null;
}

async function fetchOpenLibrarySummary(query: string): Promise<{ title: string; author?: string; extract: string } | null> {
  const searchData = await fetchJsonWithTimeout(
    `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=4&fields=key,title,author_name,first_publish_year`,
    3800
  );
  const docs: any[] = Array.isArray(searchData?.docs) ? searchData.docs : [];
  for (const doc of docs) {
    if (!doc?.key || !doc?.title || !matchesBookQuery(String(doc.title), query)) continue;
    const workData = await fetchJsonWithTimeout(`https://openlibrary.org${doc.key}.json`, 3500);
    const rawDesc =
      typeof workData?.description === "string"
        ? workData.description
        : typeof workData?.description?.value === "string"
          ? workData.description.value
          : "";
    if (rawDesc && rawDesc.trim().length >= 50) {
      return {
        title: String(doc.title).trim(),
        author: Array.isArray(doc.author_name) && doc.author_name[0] ? String(doc.author_name[0]) : undefined,
        extract: rawDesc.trim(),
      };
    }
  }
  return null;
}

app.get("/api/books/summary", async (req, res) => {
  const rawQuery = typeof req.query.q === "string" ? req.query.q.trim() : "";
  if (rawQuery.length < 2) {
    return res.json({ summary: null });
  }

  const cacheKey = normalizeText(rawQuery);
  const cached = bookSummaryCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return res.json(cached.payload);
  }

  try {
    const [wikiPt, openLib] = await Promise.all([
      fetchWikipediaSummary("pt", rawQuery),
      fetchOpenLibrarySummary(rawQuery),
    ]);

    let payload: BookSummaryCacheEntry["payload"] = { summary: null };

    if (wikiPt) {
      payload = {
        summary: cleanSynopsisText(wikiPt.extract, 420),
        title: wikiPt.title,
        source: "Google & Wikipedia",
      };
    } else if (openLib) {
      let text = cleanSynopsisText(openLib.extract, 460);
      try {
        // Translate English/foreign synopsis to Portuguese for free
        const isAlreadyPt = /\b(é um|é uma|foi|livro|história|romance|autor|publicado|mundo|vida|após|sobre|quando)\b/i.test(text);
        if (!isAlreadyPt) {
          text = await translateTextFree(text, "pt");
        }
      } catch {
        // Keep original text if translation fails
      }
      payload = {
        summary: cleanSynopsisText(text, 420),
        title: openLib.title,
        subtitle: openLib.author,
        source: "Open Library",
      };
    } else {
      const wikiEn = await fetchWikipediaSummary("en", rawQuery);
      if (wikiEn) {
        let text = cleanSynopsisText(wikiEn.extract, 460);
        try {
          text = await translateTextFree(text, "pt");
        } catch {
          // Keep original text
        }
        payload = {
          summary: cleanSynopsisText(text, 420),
          title: wikiEn.title,
          source: "Google & Wikipedia",
        };
      } else if (apiKey && ai) {
        try {
          const interaction = await ai.interactions.create({
            model: "gemini-helium",
            input: `Escreva uma sinopse curta sem spoilers (2 a 3 frases, máximo 380 caracteres) em português para o livro ou autor pesquisado: "${rawQuery}". Se não for um livro ou autor real conhecido, responda apenas "NENHUM".`,
            system_instruction: "Retorne apenas o texto da sinopse sem spoilers, sem títulos, sem markdown e sem comentários.",
            generation_config: { thinking_level: "minimal" },
            store: false,
          });
          const out = interaction.output_text?.trim() || "";
          if (out && out.toUpperCase() !== "NENHUM" && out.length >= 25) {
            payload = {
              summary: cleanSynopsisText(out, 420),
              title: rawQuery,
              source: "Google Gemini",
            };
          }
        } catch {
          // Silently skip Gemini fallback when rate limited
        }
      }
    }

    if (bookSummaryCache.size >= 120) {
      const oldest = bookSummaryCache.keys().next().value;
      if (oldest) bookSummaryCache.delete(oldest);
    }
    bookSummaryCache.set(cacheKey, {
      expiresAt: Date.now() + BOOK_SUMMARY_TTL_MS,
      payload,
    });

    return res.json(payload);
  } catch (err) {
    console.warn("[/api/books/summary] Error:", (err as Error)?.message || err);
    return res.json({ summary: null });
  }
});

app.post("/api/translate", async (req, res) => {
  try {
    const targetLanguage =
      typeof req.body?.targetLanguage === "string" && req.body.targetLanguage.trim()
        ? req.body.targetLanguage.trim()
        : "Português";
    const tl = resolveTargetLangCode(targetLanguage);

    const incomingGlossary: Array<{ name: string; gender: string; notes?: string }> = Array.isArray(req.body?.glossary)
      ? req.body.glossary
          .filter((g: any) => g && typeof g.name === "string" && typeof g.gender === "string")
          .slice(-60)
      : [];

    const isBatch = Array.isArray(req.body?.pages);
    const pagesInput: string[] = isBatch
      ? req.body.pages.slice(0, 8).map((p: any) => (typeof p === "string" ? p.slice(0, 12000) : ""))
      : [typeof req.body?.text === "string" ? req.body.text.slice(0, 18000) : ""];

    if (pagesInput.every((p) => !p.trim())) {
      return res.json(
        isBatch
          ? { translatedPages: pagesInput.map(() => ""), glossary: incomingGlossary }
          : { translatedText: "", glossary: incomingGlossary }
      );
    }

    const translatedPages = await Promise.all(
      pagesInput.map((pageText) => (pageText.trim() ? translateTextFree(pageText, tl) : Promise.resolve(pageText)))
    );

    return res.json(
      isBatch
        ? { translatedPages, glossary: incomingGlossary }
        : { translatedText: translatedPages[0] || "", glossary: incomingGlossary }
    );
  } catch (err: any) {
    console.error("[/api/translate] Error:", err?.message || err);
    return res.status(502).json({
      error: "Não foi possível conectar ao Google Tradutor agora. Tente novamente em instantes.",
    });
  }
});

const feedbackRateMap = new Map<string, number[]>();
const FEEDBACK_RATE_WINDOW_MS = 10 * 60 * 1000;
const FEEDBACK_RATE_MAX = 5;

function isFeedbackRateLimited(ip: string): boolean {
  const now = Date.now();
  const prev = (feedbackRateMap.get(ip) || []).filter((ts) => now - ts < FEEDBACK_RATE_WINDOW_MS);
  if (prev.length >= FEEDBACK_RATE_MAX) {
    feedbackRateMap.set(ip, prev);
    return true;
  }
  prev.push(now);
  feedbackRateMap.set(ip, prev);
  return false;
}

app.post("/api/feedback", async (req, res) => {
  try {
    const clientIp = (req.headers["x-forwarded-for"]?.toString().split(",")[0] || req.socket.remoteAddress || "unknown").trim();
    if (isFeedbackRateLimited(clientIp)) {
      return res.status(429).json({ error: "Muitos envios seguidos. Aguarde alguns minutos." });
    }

    const rawMessage = typeof req.body?.message === "string" ? req.body.message.trim() : "";
    if (rawMessage.length < 3) {
      return res.status(400).json({ error: "Escreva uma mensagem um pouco maior antes de enviar." });
    }
    const cleanMessage = rawMessage.slice(0, 2000);

    const rawName = typeof req.body?.firstName === "string" ? req.body.firstName.trim() : "";
    const firstToken = rawName.split(/\s+/)[0] || "";
    const cleanFirstName = firstToken.replace(/[^\p{L}\p{N}'-]/gu, "").slice(0, 40) || "Leitor";

    const recipient = (process.env.FEEDBACK_EMAIL || "melainevictor10@gmail.com").trim();
    if (!recipient || !recipient.includes("@")) {
      return res.status(500).json({ error: "Destino de feedback não configurado." });
    }

    const appOrigin = (
      process.env.APP_URL ||
      (typeof req.headers.origin === "string" && /^https?:\/\//.test(req.headers.origin) ? req.headers.origin : "") ||
      "https://ais-pre-xsmosav7u4mgt6tudpfjzl-54786197415.us-east5.run.app"
    ).replace(/\/$/, "");

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    let upstreamRes: Response;
    let rawResp = "";
    try {
      upstreamRes = await fetch(`https://formsubmit.co/ajax/${encodeURIComponent(recipient)}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json",
          "Origin": appOrigin,
          "Referer": `${appOrigin}/`,
        },
        body: JSON.stringify({
          _subject: "Novo feedback - YuBooks",
          _template: "box",
          _captcha: "false",
          _url: `${appOrigin}/`,
          Nome: cleanFirstName,
          Mensagem: cleanMessage,
        }),
        signal: controller.signal,
      });
      rawResp = await upstreamRes.text();
    } finally {
      clearTimeout(timer);
    }

    let parsed: any = null;
    try {
      parsed = rawResp ? JSON.parse(rawResp) : null;
    } catch {
      parsed = null;
    }

    if (!upstreamRes.ok) {
      const msg = typeof parsed?.message === "string" ? parsed.message : "Não foi possível enviar o feedback agora.";
      return res.status(502).json({ error: msg });
    }

    const needsActivation =
      typeof parsed?.message === "string" && /activat|confirm/i.test(parsed.message);

    return res.json({
      ok: true,
      needsActivation,
    });
  } catch (err: any) {
    console.error("[/api/feedback] Error:", err?.message || err);
    return res.status(502).json({
      error: "Não foi possível enviar o feedback agora. Tente novamente em instantes.",
    });
  }
});

app.post("/api/assistant/chat", async (req, res) => {
  try {
    const { messages, bookContext } = req.body;
    if (!apiKey || !ai) {
      return res.status(500).json({ error: "O Assistente de IA requer uma chave de API (GEMINI_API_KEY) configurada." });
    }

    const latestMessage = messages[messages.length - 1]?.content || "";
    const conversationHistory = messages.slice(0, -1).map((m: any) => ({
      role: m.role === "user" ? "user" : "model",
      parts: [{ text: m.content }]
    }));

    // Add context from the current book if available
    let systemInstruction = `Você é o Assistente de IA integrado ao YuBooks Reader, um aplicativo de leitura de PDFs e eBooks extremamente sofisticado, moderno e minimalista, inspirado no design do iOS 27 e utilizando o conceito de Liquid Glass na interface.
Sua missão é responder perguntas sobre livros, resumir capítulos, explicar personagens, interpretar histórias, traduzir trechos, explicar palavras difíceis, sanar dúvidas acadêmicas, criar resumos estruturados, mapas mentais textuais, listas de revisão, flashcards e debater temas literários.
Mantenha suas respostas muito bem estruturadas usando markdown elegante, limpo e direto, em português do Brasil. Seja atencioso, inteligente e evite jargões técnicos desnecessários de infraestrutura de TI.`;

    if (bookContext) {
      systemInstruction += `\n\n[CONTEXTO DO LIVRO ATUAL]
Título: ${bookContext.title}
Autor: ${bookContext.author || 'Desconhecido'}
Progresso de Leitura: Página ${bookContext.currentPage} de ${bookContext.totalPages}
${bookContext.textSelection ? `Texto selecionado pelo leitor para análise direta: "${bookContext.textSelection}"` : ""}`;
    }

    // Robust fallback model selection
    const modelsToTry = [
      "gemini-2.0-flash",
      "gemini-1.5-flash",
      "gemini-2.5-flash",
      "gemini-2.5-pro"
    ];

    let lastError: any = null;
    let reply = "";

    for (const modelName of modelsToTry) {
      try {
        console.log(`[Assistant Chat] Attempting to generate content with model: ${modelName}`);
        const response = await ai.models.generateContent({
          model: modelName,
          contents: [
            ...conversationHistory,
            { role: "user", parts: [{ text: latestMessage }] }
          ],
          config: {
            systemInstruction: systemInstruction,
            temperature: 0.7,
          }
        });

        if (response && response.text) {
          reply = response.text;
          console.log(`[Assistant Chat] Successfully generated content with model: ${modelName}`);
          break;
        }
      } catch (err: any) {
        console.warn(`[Assistant Chat] Error generating content with model ${modelName}:`, err.message || err);
        lastError = err;
      }
    }

    if (!reply) {
      return res.status(500).json({ 
        error: "Não foi possível obter uma resposta de nenhum modelo Gemini do assistente.",
        details: lastError?.message || String(lastError)
      });
    }

    res.json({ reply });
  } catch (err: any) {
    console.error("Erro no chat do assistente:", err);
    res.status(500).json({ error: err.message || "Erro interno ao processar a requisição com Gemini AI." });
  }
});

// Serve Vite in development, static files in production
async function start() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on port ${PORT}`);
  });
}

start();
