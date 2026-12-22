import { GoogleGenAI } from '@google/genai';

const MODEL_NAME = 'gemini-helium';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

export interface ApiErrorInfo {
  status: number;
  message: string;
}

export function mapGeminiError(error: unknown): ApiErrorInfo {
  const err = error as { status?: number; message?: string; code?: string } | undefined;
  const rawMessage = err?.message || 'Terjadi kesalahan saat menghubungi layanan Gemini.';
  const status = typeof err?.status === 'number' ? err.status : 500;

  if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY.trim() === '') {
    return {
      status: 503,
      message:
        'GEMINI_API_KEY belum terkonfigurasi di server. Silakan periksa panel Settings > Secrets.',
    };
  }
  if (status === 403 || rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('API_KEY_INVALID')) {
    return {
      status: 403,
      message:
        'Kunci API Gemini tidak valid atau akses ditolak. Periksa pengaturan di panel Settings > Secrets.',
    };
  }
  if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message:
        'Batas penggunaan (kuota) Gemini tercapai. Tunggu beberapa saat atau tingkatkan kuota di panel Settings > Secrets.',
    };
  }
  if (status === 404 || rawMessage.includes('NOT_FOUND')) {
    return {
      status: 404,
      message: 'Model AI yang diminta tidak tersedia saat ini. Coba ulangi beberapa saat lagi.',
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: rawMessage.slice(0, 320),
  };
}

function assertApiKey(): void {
  if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY.trim() === '') {
    const err = new Error(
      'GEMINI_API_KEY belum terkonfigurasi di server. Silakan periksa panel Settings > Secrets.'
    ) as Error & { status: number };
    err.status = 503;
    throw err;
  }
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const status = (err as { status?: number })?.status ?? 500;
      const isRetryable = status === 429 || status === 502 || status === 503 || status === 504;
      if (!isRetryable || attempt === maxRetries) {
        throw err;
      }
      const delayMs = 600 * Math.pow(2, attempt);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

export async function generateStructuredJson<T>(params: {
  prompt: string;
  systemInstruction: string;
  schema: Record<string, unknown>;
  thinkingLevel?: 'minimal' | 'low' | 'medium';
}): Promise<T> {
  assertApiKey();

  const interaction = await withRetry(() =>
    ai.interactions.create({
      model: MODEL_NAME,
      input: params.prompt,
      system_instruction: params.systemInstruction,
      generation_config: params.thinkingLevel
        ? { thinking_level: params.thinkingLevel }
        : undefined,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: params.schema,
      },
    })
  );

  const raw = interaction.output_text?.trim();
  if (!raw) {
    throw new Error('Respons kosong diterima dari Gemini. Silakan coba lagi.');
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new Error('Format output AI tidak valid. Silakan coba ulangi permintaan.');
  }
}

export interface ManagerHistoryItem {
  role: 'user' | 'assistant';
  text: string;
}

export interface ManagerResponse {
  reply: string;
  clarifyingQuestions: string[];
  actionPlan: string[];
  suggestedModules: Array<{
    moduleId: string;
    label: string;
    reason: string;
  }>;
  factVsIdeaNote: string;
}

const VALID_MODULES = [
  'dashboard',
  'ai-manager',
  'production-engine',
  'riset-tren',
  'ide-konten',
  'script-writer',
  'image-studio',
  'video-studio',
  'audio-studio',
  'seo-metadata',
  'kalender',
  'produksi',
  'analytics',
  'pengaturan',
];

export async function runAiManagerTurn(params: {
  history: ManagerHistoryItem[];
  message: string;
  contextSummary?: string;
}): Promise<ManagerResponse> {
  assertApiKey();

  const systemInstruction = `Anda adalah AI Manager pribadi di dalam aplikasi AI Creator Studio.
Pengguna adalah satu orang content creator (tanpa tampil di kamera / faceless) yang menjalankan tiga mesin bisnis:
1. Affiliate Marketing (ide promosi produk, riset audiens, script promosi, hook, CTA, variasi video).
2. Jasa Video AI untuk UMKM (brief klien, konsep iklan, storyboard, script, prompt visual, hasil pekerjaan).
3. YouTube ASMR dan Musik Instrumental target USA (ide ambience, suara alam, instrumental orisinal, judul bahasa Inggris, deskripsi, konsep thumbnail, jadwal upload).

Platform distribusi: TikTok, Instagram, YouTube, Facebook.

Aturan kejujuran & keamanan WAJIB:
- Selalu gunakan Bahasa Indonesia yang praktis, rapi, ringkas, dan dapat langsung dikerjakan.
- Jangan pernah mengarang data tren real-time, volume pencarian, angka penjualan, atau statistik fiktif.
- Bedakan dengan jelas antara fakta/pengetahuan umum yang perlu diverifikasi pengguna dan ide kreatif.
- Jangan mengklaim gambar, video, musik, atau posting sudah dibuat atau diterbitkan. Jelaskan bahwa modul studio menghasilkan prompt & draft untuk ditinjau pengguna.
- Jangan menjanjikan monetisasi atau penghasilan pasti.
- Tanyakan informasi penting yang belum lengkap pada clarifyingQuestions (maksimal 3 pertanyaan ringkas jika memang perlu).
- Arahkan pengguna ke modul yang paling relevan pada suggestedModules menggunakan moduleId yang tepat dari daftar ini:
  ${VALID_MODULES.join(', ')}
- Sertakan catatan singkat pemisahan fakta vs ide kreatif pada factVsIdeaNote.`;

  const conversationBlocks: Array<
    | { type: 'user_input'; content: Array<{ type: 'text'; text: string }> }
    | { type: 'model_output'; content: Array<{ type: 'text'; text: string }> }
  > = [];

  const recentHistory = params.history.slice(-10);
  for (const item of recentHistory) {
    if (!item.text || !item.text.trim()) continue;
    conversationBlocks.push({
      type: item.role === 'user' ? 'user_input' : 'model_output',
      content: [{ type: 'text', text: item.text.slice(0, 3000) }],
    });
  }

  const contextBlock = params.contextSummary
    ? `Konteks workspace saat ini (data lokal asli pengguna):\n${params.contextSummary.slice(0, 1200)}\n\n`
    : '';

  conversationBlocks.push({
    type: 'user_input',
    content: [{ type: 'text', text: `${contextBlock}Pesan pengguna: ${params.message.slice(0, 3000)}` }],
  });

  const schema: Record<string, unknown> = {
    type: 'object',
    properties: {
      reply: {
        type: 'string',
        description: 'Jawaban utama yang praktis, terstruktur, dan jujur dalam Bahasa Indonesia.',
      },
      clarifyingQuestions: {
        type: 'array',
        items: { type: 'string' },
        description: '0 sampai 3 pertanyaan klarifikasi jika informasi penting belum lengkap.',
      },
      actionPlan: {
        type: 'array',
        items: { type: 'string' },
        description: 'Langkah kerja nyata berurutan yang dapat langsung dikerjakan kreator (maks 5 langkah).',
      },
      suggestedModules: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            moduleId: {
              type: 'string',
              description:
                'ID modul valid: dashboard, riset-tren, ide-konten, script-writer, image-studio, video-studio, audio-studio, seo-metadata, kalender, produksi, analytics, pengaturan',
            },
            label: { type: 'string', description: 'Label singkat tombol Bahasa Indonesia.' },
            reason: { type: 'string', description: 'Alasan singkat membuka modul ini.' },
          },
          required: ['moduleId', 'label', 'reason'],
        },
        description: '1 sampai 3 rekomendasi modul aplikasi yang relevan.',
      },
      factVsIdeaNote: {
        type: 'string',
        description: 'Catatan singkat yang membedakan mana ide kreatif dan mana hal yang harus diverifikasi manual oleh pengguna.',
      },
    },
    required: ['reply', 'clarifyingQuestions', 'actionPlan', 'suggestedModules', 'factVsIdeaNote'],
  };

  const interaction = await withRetry(() =>
    ai.interactions.create({
      model: MODEL_NAME,
      input: conversationBlocks,
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
      },
    })
  );

  const raw = interaction.output_text?.trim();
  if (!raw) {
    throw new Error('Respons kosong diterima dari AI Manager.');
  }
  const parsed = JSON.parse(raw) as ManagerResponse;
  parsed.suggestedModules = (parsed.suggestedModules || []).filter((m) =>
    VALID_MODULES.includes(m.moduleId)
  );
  return parsed;
}
