import {
  GEMINI_IMAGE_MODELS,
  GEMINI_LYRIA_MODELS,
  GEMINI_TTS_MODELS,
  GEMINI_VIDEO_MODELS,
  IMAGE_RATIOS,
  MEDIA_LIMITS,
  TTS_LANGUAGES,
  TTS_VOICES,
  VIDEO_DURATIONS,
  VIDEO_RATIOS,
  VIDEO_RESOLUTIONS,
  type MediaJobStatus,
} from '../shared/mediaProviders.ts';

const INTERACTIONS_BASE = 'https://generativelanguage.googleapis.com/v1beta/interactions';

interface InteractionStep {
  type?: string;
  content?: Array<{
    type?: string;
    text?: string;
    data?: string;
    uri?: string;
    mime_type?: string;
  }>;
}

interface InteractionPayload {
  id?: string;
  status?: string;
  output_text?: string;
  output_image?: { data?: string; mime_type?: string };
  output_audio?: { data?: string; mime_type?: string };
  output_video?: { data?: string; uri?: string; mime_type?: string };
  steps?: InteractionStep[];
  error?: { message?: string; status?: string };
}

function estimateBase64Bytes(base64: string): number {
  const clean = base64.replace(/\s+/g, '');
  if (!clean) return 0;
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
}

function mapMediaApiError(status: number, rawMessage: string, model: string): string {
  const lower = rawMessage.toLowerCase();
  if (status === 403 || lower.includes('permission_denied') || lower.includes('api_key_invalid')) {
    return `Akses ditolak untuk model ${model}. Pastikan GEMINI_API_KEY valid dan akun Anda memiliki akses (beberapa model media memerlukan billing aktif).`;
  }
  if (status === 429 || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return `Kuota tercapai atau model ${model} memerlukan API key berbayar (billing aktif).`;
  }
  if (status === 404 || lower.includes('not_found')) {
    return `Model ${model} tidak ditemukan atau belum diaktifkan untuk akun API Anda pada endpoint v1beta.`;
  }
  if (status === 400) {
    return `Permintaan ke ${model} ditolak: ${rawMessage.slice(0, 240)}`;
  }
  return rawMessage.slice(0, 300) || `Gagal memanggil model ${model}.`;
}

function requireKey(apiKey: string | undefined): string {
  const key = (apiKey || '').trim();
  if (!key) {
    const err = new Error(
      'GEMINI_API_KEY belum terpasang sebagai Cloudflare Secret / env server.'
    ) as Error & { status?: number };
    err.status = 503;
    throw err;
  }
  return key;
}

async function postInteraction(apiKey: string, body: Record<string, unknown>, model: string): Promise<InteractionPayload> {
  const res = await fetch(INTERACTIONS_BASE, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
      'User-Agent': 'aistudio-build',
    },
    body: JSON.stringify(body),
  });

  const data = (await res.json().catch(() => ({}))) as InteractionPayload;
  if (!res.ok) {
    const rawMsg = data?.error?.message || `HTTP ${res.status}`;
    const err = new Error(mapMediaApiError(res.status, rawMsg, model)) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data;
}

async function getInteraction(apiKey: string, interactionId: string): Promise<InteractionPayload> {
  if (!/^[a-zA-Z0-9_.-]{4,160}$/.test(interactionId)) {
    const err = new Error('ID pekerjaan video tidak valid.') as Error & { status?: number };
    err.status = 400;
    throw err;
  }
  const res = await fetch(`${INTERACTIONS_BASE}/${encodeURIComponent(interactionId)}`, {
    method: 'GET',
    headers: {
      'x-goog-api-key': apiKey,
      'User-Agent': 'aistudio-build',
    },
  });
  const data = (await res.json().catch(() => ({}))) as InteractionPayload;
  if (!res.ok) {
    const rawMsg = data?.error?.message || `HTTP ${res.status}`;
    const err = new Error(mapMediaApiError(res.status, rawMsg, 'gemini-omni-1.2-flash')) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }
  return data;
}

function extractMediaPart(
  payload: InteractionPayload,
  kind: 'image' | 'audio' | 'video'
): { data?: string; uri?: string; mime_type?: string } | null {
  if (kind === 'image' && (payload.output_image?.data)) return payload.output_image;
  if (kind === 'audio' && (payload.output_audio?.data)) return payload.output_audio;
  if (kind === 'video' && (payload.output_video?.data || payload.output_video?.uri)) return payload.output_video;

  const steps = Array.isArray(payload.steps) ? payload.steps : [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i];
    if (step?.type !== 'model_output' || !Array.isArray(step.content)) continue;
    for (let j = step.content.length - 1; j >= 0; j--) {
      const part = step.content[j];
      if (part?.type === kind && (part.data || part.uri)) {
        return part;
      }
    }
  }
  return null;
}

function mapInteractionStatus(raw: string | undefined): MediaJobStatus {
  const s = (raw || '').toLowerCase();
  if (s === 'completed' || s === 'succeeded' || s === 'done') return 'completed';
  if (s === 'failed' || s === 'error' || s === 'cancelled' || s === 'canceled') return 'failed';
  if (s === 'in_progress' || s === 'processing' || s === 'running') return 'processing';
  return 'pending';
}

// ===== 1. IMAGE ADAPTER =====
export async function generateImageAdapter(
  apiKey: string | undefined,
  params: {
    prompt: string;
    aspectRatio: string;
    style: string;
    model?: string;
    imageSize?: string;
  }
): Promise<{
  model: string;
  mimeType: string;
  base64Data: string;
  sizeBytes: number;
}> {
  const key = requireKey(apiKey);
  const allowedModelIds = GEMINI_IMAGE_MODELS.map((m) => m.id) as string[];
  const model = allowedModelIds.includes(params.model || '')
    ? String(params.model)
    : GEMINI_IMAGE_MODELS[0].id;
  const aspectRatio = (IMAGE_RATIOS as readonly string[]).includes(params.aspectRatio)
    ? params.aspectRatio
    : '1:1';
  const prompt = params.prompt.trim().slice(0, MEDIA_LIMITS.maxPromptChars);
  const fullPrompt = params.style ? `${prompt}. Visual style: ${params.style.trim()}` : prompt;

  const responseFormat: Record<string, unknown> = {
    type: 'image',
    aspect_ratio: aspectRatio,
  };
  if (model === 'gemini-nano-banana-3') {
    const allowedSizes = ['1K', '2K', '4K'];
    responseFormat.image_size = allowedSizes.includes(params.imageSize || '')
      ? params.imageSize
      : '1K';
  }

  const payload = await postInteraction(
    key,
    {
      model,
      input: fullPrompt,
      response_format: responseFormat,
      store: false,
    },
    model
  );

  const img = extractMediaPart(payload, 'image');
  if (!img?.data) {
    throw new Error(`Provider tidak mengembalikan data gambar (status: ${payload.status || 'unknown'}).`);
  }
  return {
    model,
    mimeType: img.mime_type || 'image/png',
    base64Data: img.data,
    sizeBytes: estimateBase64Bytes(img.data),
  };
}

// ===== 2. VIDEO ADAPTER (ASYNC WITH POLLING) =====
export async function startVideoJobAdapter(
  apiKey: string | undefined,
  params: {
    prompt: string;
    aspectRatio: string;
    duration: string;
    resolution: string;
    videoMode: 'text-to-video' | 'image-to-video';
    imageBase64?: string;
    imageMimeType?: string;
  }
): Promise<{
  model: string;
  interactionId: string;
  status: MediaJobStatus;
  mimeType?: string;
  base64Data?: string;
  sizeBytes?: number;
}> {
  const key = requireKey(apiKey);
  const model = GEMINI_VIDEO_MODELS[0].id;
  const aspectRatio = (VIDEO_RATIOS as readonly string[]).includes(params.aspectRatio)
    ? params.aspectRatio
    : '16:9';
  const duration = (VIDEO_DURATIONS as readonly string[]).includes(params.duration)
    ? params.duration
    : '5s';
  const resolution = (VIDEO_RESOLUTIONS as readonly string[]).includes(params.resolution)
    ? params.resolution
    : '720p';
  const prompt = params.prompt.trim().slice(0, MEDIA_LIMITS.maxPromptChars);

  let input: unknown = prompt;
  if (params.videoMode === 'image-to-video') {
    const cleanMime = (params.imageMimeType || '').toLowerCase();
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(cleanMime)) {
      const err = new Error('Format gambar referensi harus PNG, JPEG, atau WebP.') as Error & {
        status?: number;
      };
      err.status = 400;
      throw err;
    }
    const rawB64 = (params.imageBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
    if (!rawB64) {
      const err = new Error('Unggah gambar referensi untuk mode image-to-video.') as Error & {
        status?: number;
      };
      err.status = 400;
      throw err;
    }
    if (estimateBase64Bytes(rawB64) > MEDIA_LIMITS.maxInputImageBytes) {
      const err = new Error('Ukuran gambar referensi maksimal 4 MB.') as Error & {
        status?: number;
      };
      err.status = 400;
      throw err;
    }
    input = [
      { type: 'image', mime_type: cleanMime, data: rawB64 },
      { type: 'text', text: prompt },
    ];
  }

  const payload = await postInteraction(
    key,
    {
      model,
      input,
      background: true,
      store: true,
      stream: false,
      response_format: {
        type: 'video',
        aspect_ratio: aspectRatio,
        duration,
        resolution,
      },
    },
    model
  );

  const interactionId = payload.id || '';
  if (!interactionId) {
    throw new Error('Server video tidak mengembalikan ID pekerjaan (interaction.id).');
  }

  const status = mapInteractionStatus(payload.status);
  const video = extractMediaPart(payload, 'video');
  return {
    model,
    interactionId,
    status: video?.data || video?.uri ? 'completed' : status,
    mimeType: video?.mime_type || 'video/mp4',
    base64Data: video?.data,
    sizeBytes: video?.data ? estimateBase64Bytes(video.data) : undefined,
  };
}

export async function pollVideoJobAdapter(
  apiKey: string | undefined,
  interactionId: string
): Promise<{
  status: MediaJobStatus;
  hasVideo: boolean;
  mimeType: string;
  sizeBytes: number;
  errorMessage?: string;
}> {
  const key = requireKey(apiKey);
  const payload = await getInteraction(key, interactionId);
  const video = extractMediaPart(payload, 'video');
  let status = mapInteractionStatus(payload.status);
  if (video?.data || video?.uri) status = 'completed';

  return {
    status,
    hasVideo: Boolean(video?.data || video?.uri),
    mimeType: video?.mime_type || 'video/mp4',
    sizeBytes: video?.data ? estimateBase64Bytes(video.data) : 0,
    errorMessage: payload.error?.message,
  };
}

export async function fetchVideoBytesAdapter(
  apiKey: string | undefined,
  interactionId: string
): Promise<{ bytes: ArrayBuffer; mimeType: string }> {
  const key = requireKey(apiKey);
  const payload = await getInteraction(key, interactionId);
  const video = extractMediaPart(payload, 'video');
  if (!video) {
    const err = new Error('Video belum tersedia atau proses belum selesai.') as Error & {
      status?: number;
    };
    err.status = 404;
    throw err;
  }
  if (video.data) {
    const binary = atob(video.data);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return { bytes: out.buffer, mimeType: video.mime_type || 'video/mp4' };
  }
  if (video.uri) {
    const parsed = new URL(video.uri);
    if (
      parsed.protocol !== 'https:' ||
      parsed.hostname !== 'generativelanguage.googleapis.com'
    ) {
      throw new Error('Host keluaran video tidak diizinkan.');
    }
    const upstream = await fetch(parsed.toString(), {
      headers: {
        'x-goog-api-key': key,
        'User-Agent': 'aistudio-build',
      },
    });
    if (!upstream.ok) {
      throw new Error(`Gagal mengunduh hasil video (HTTP ${upstream.status}).`);
    }
    return {
      bytes: await upstream.arrayBuffer(),
      mimeType: video.mime_type || upstream.headers.get('content-type') || 'video/mp4',
    };
  }
  throw new Error('Output video kosong.');
}

// ===== 3. VOICE / TTS ADAPTER =====
export async function generateVoiceAdapter(
  apiKey: string | undefined,
  params: {
    text: string;
    language: string;
    voice: string;
    style?: string;
  }
): Promise<{
  model: string;
  mimeType: string;
  base64Data: string;
  sizeBytes: number;
  language: string;
  voice: string;
}> {
  const key = requireKey(apiKey);
  const model = GEMINI_TTS_MODELS[0].id;
  const language = TTS_LANGUAGES.some((l) => l.code === params.language)
    ? params.language
    : 'id-ID';
  const voice = (TTS_VOICES as readonly string[]).includes(params.voice)
    ? params.voice
    : 'Kore';
  const text = params.text.trim().slice(0, MEDIA_LIMITS.maxTtsChars);
  const style = (params.style || 'Clear, natural, steady narrator voice').trim().slice(0, 200);

  const payload = await postInteraction(
    key,
    {
      model,
      input: [
        {
          type: 'text',
          text,
          annotations: [
            {
              type: 'speech_metadata',
              style,
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language,
            voice,
          },
        ],
      },
      store: false,
    },
    model
  );

  const audio = extractMediaPart(payload, 'audio');
  if (!audio?.data) {
    throw new Error(`Provider TTS tidak mengembalikan data suara (status: ${payload.status || 'unknown'}).`);
  }
  return {
    model,
    mimeType: audio.mime_type || 'audio/wav',
    base64Data: audio.data,
    sizeBytes: estimateBase64Bytes(audio.data),
    language,
    voice,
  };
}

// ===== 4. MUSIC & ASMR ADAPTER (LYRIA) =====
export async function generateMusicAdapter(
  apiKey: string | undefined,
  params: {
    prompt: string;
    mode: 'lyria-clip' | 'lyria-full';
  }
): Promise<{
  model: string;
  mimeType: string;
  base64Data: string;
  sizeBytes: number;
  lyrics?: string;
}> {
  const key = requireKey(apiKey);
  const model =
    params.mode === 'lyria-full' ? GEMINI_LYRIA_MODELS[1].id : GEMINI_LYRIA_MODELS[0].id;
  const prompt = params.prompt.trim().slice(0, MEDIA_LIMITS.maxPromptChars);

  const payload = await postInteraction(
    key,
    {
      model,
      input: prompt,
      store: false,
    },
    model
  );

  const audio = extractMediaPart(payload, 'audio');
  if (!audio?.data) {
    throw new Error(`Provider musik (${model}) tidak mengembalikan file audio (status: ${payload.status || 'unknown'}).`);
  }
  return {
    model,
    mimeType: audio.mime_type || 'audio/mpeg',
    base64Data: audio.data,
    sizeBytes: estimateBase64Bytes(audio.data),
    lyrics: payload.output_text || undefined,
  };
}
