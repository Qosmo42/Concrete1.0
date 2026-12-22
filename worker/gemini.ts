import type { Env } from './types.ts';

const DEFAULT_MODEL = 'gemini-helium';
const INTERACTIONS_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/interactions';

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
  'clients',
  'assets',
  'analytics',
  'pengaturan',
];

function extractOutputText(payload: Record<string, unknown>): string {
  if (typeof payload.output_text === 'string' && payload.output_text.trim()) {
    return payload.output_text.trim();
  }
  const steps = Array.isArray(payload.steps) ? payload.steps : [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i] as { type?: string; content?: Array<{ type?: string; text?: string }> };
    if (step?.type === 'model_output' && Array.isArray(step.content)) {
      const joined = step.content
        .filter((c) => c?.type === 'text' && typeof c.text === 'string')
        .map((c) => c.text)
        .join('')
        .trim();
      if (joined) return joined;
    }
  }
  return '';
}

function mapStatusToIndonesian(status: number, rawMessage: string): string {
  if (status === 403 || rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('API_KEY_INVALID')) {
    return 'Kunci API Gemini pada Cloudflare Secret tidak valid atau akses ditolak.';
  }
  if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return 'Batas kuota Gemini tercapai. Tunggu beberapa saat lalu coba kembali.';
  }
  if (status === 404 || rawMessage.includes('NOT_FOUND')) {
    return 'Model Gemini yang dikonfigurasi tidak ditemukan.';
  }
  return rawMessage.slice(0, 320) || 'Gagal menghubungi layanan Gemini.';
}

async function callGeminiInteractions(
  env: Env,
  body: Record<string, unknown>,
  maxRetries = 2
): Promise<Record<string, unknown>> {
  const apiKey = (env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    const err = new Error(
      'GEMINI_API_KEY belum dipasang sebagai Cloudflare Secret. Jalankan: npx wrangler secret put GEMINI_API_KEY'
    ) as Error & { status?: number };
    err.status = 503;
    throw err;
  }

  let lastErr: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(INTERACTIONS_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
          'User-Agent': 'aistudio-build',
        },
        body: JSON.stringify(body),
      });

      const data = (await res.json().catch(() => ({}))) as Record<string, unknown> & {
        error?: { message?: string };
      };

      if (!res.ok) {
        const rawMsg = data?.error?.message || `HTTP ${res.status}`;
        const retryable = res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504;
        const err = new Error(mapStatusToIndonesian(res.status, rawMsg)) as Error & { status?: number };
        err.status = res.status;
        if (retryable && attempt < maxRetries) {
          lastErr = err;
          await new Promise((r) => setTimeout(r, 600 * Math.pow(2, attempt)));
          continue;
        }
        throw err;
      }

      return data;
    } catch (err) {
      lastErr = err;
      const status = (err as { status?: number })?.status ?? 500;
      const retryable = status === 429 || status === 502 || status === 503 || status === 504;
      if (!retryable || attempt === maxRetries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 600 * Math.pow(2, attempt)));
    }
  }
  throw lastErr;
}

export async function generateStructuredJsonWorker<T>(
  env: Env,
  params: {
    prompt: string;
    systemInstruction: string;
    schema: Record<string, unknown>;
    thinkingLevel?: 'minimal' | 'low' | 'medium';
  }
): Promise<T> {
  const model = (env.GEMINI_MODEL || DEFAULT_MODEL).trim();
  const payload = await callGeminiInteractions(env, {
    model,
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
  });

  const raw = extractOutputText(payload);
  if (!raw) {
    throw new Error('Respons kosong diterima dari Gemini.');
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new Error('Format JSON dari Gemini tidak valid. Silakan coba lagi.');
  }
}

export async function runAiManagerTurnWorker(
  env: Env,
  params: {
    history: ManagerHistoryItem[];
    message: string;
    contextSummary?: string;
  }
): Promise<ManagerResponse> {
  const model = (env.GEMINI_MODEL || DEFAULT_MODEL).trim();

  const systemInstruction = `Anda adalah AI Manager pribadi di dalam aplikasi AI Creator Studio (berjalan di Cloudflare Workers + D1).
Pengguna adalah satu orang content creator (tanpa tampil di kamera / faceless) yang menjalankan tiga mesin bisnis:
1. Affiliate Marketing (ide promosi produk, riset audiens, script promosi, hook, CTA, variasi video).
2. Jasa Video AI untuk UMKM (brief klien, konsep iklan, storyboard, script, prompt visual, hasil pekerjaan).
3. YouTube ASMR dan Musik Instrumental target USA (ide ambience, suara alam, instrumental orisinal, judul bahasa Inggris, deskripsi, konsep thumbnail, jadwal upload).

Platform distribusi: TikTok, Instagram, YouTube, Facebook.
Penyimpanan file gambar/video/audio dilakukan di Google Drive (hanya metadata & tautan Google Drive disimpan di database D1).

Aturan kejujuran & keamanan WAJIB:
- Gunakan Bahasa Indonesia yang praktis, rapi, ringkas, dan dapat langsung dikerjakan.
- Jangan pernah mengarang data tren real-time, volume pencarian, atau statistik fiktif.
- Bedakan dengan jelas antara fakta/pola umum yang perlu diverifikasi pengguna dan ide kreatif.
- Jangan mengklaim gambar, video, musik, atau posting sudah dibuat atau diterbitkan.
- Jangan menjanjikan monetisasi pasti.
- Tanyakan informasi penting yang belum lengkap pada clarifyingQuestions (maksimal 3).
- Arahkan pengguna ke modul yang paling relevan pada suggestedModules dari daftar ini:
  ${VALID_MODULES.join(', ')}`;

  const blocks: Array<Record<string, unknown>> = [];
  for (const item of params.history.slice(-10)) {
    if (!item.text?.trim()) continue;
    blocks.push({
      type: item.role === 'user' ? 'user_input' : 'model_output',
      content: [{ type: 'text', text: item.text.slice(0, 3000) }],
    });
  }

  const contextBlock = params.contextSummary
    ? `Konteks workspace pengguna saat ini (data D1 asli):\n${params.contextSummary.slice(0, 1200)}\n\n`
    : '';
  blocks.push({
    type: 'user_input',
    content: [{ type: 'text', text: `${contextBlock}Pesan pengguna: ${params.message.slice(0, 3000)}` }],
  });

  const payload = await callGeminiInteractions(env, {
    model,
    input: blocks,
    system_instruction: systemInstruction,
    generation_config: { thinking_level: 'low' },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          reply: { type: 'string' },
          clarifyingQuestions: { type: 'array', items: { type: 'string' } },
          actionPlan: { type: 'array', items: { type: 'string' } },
          suggestedModules: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                moduleId: { type: 'string' },
                label: { type: 'string' },
                reason: { type: 'string' },
              },
              required: ['moduleId', 'label', 'reason'],
            },
          },
          factVsIdeaNote: { type: 'string' },
        },
        required: ['reply', 'clarifyingQuestions', 'actionPlan', 'suggestedModules', 'factVsIdeaNote'],
      },
    },
  });

  const raw = extractOutputText(payload);
  if (!raw) throw new Error('Respons kosong dari AI Manager.');
  const parsed = JSON.parse(raw) as ManagerResponse;
  parsed.suggestedModules = (parsed.suggestedModules || []).filter((m) =>
    VALID_MODULES.includes(m.moduleId)
  );
  return parsed;
}
