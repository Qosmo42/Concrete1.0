export type MediaType = 'image' | 'video' | 'voice' | 'music';
export type MediaJobStatus = 'pending' | 'processing' | 'completed' | 'failed' | 'demo';

export interface MediaProviderCapability {
  id: 'gemini-image' | 'gemini-video' | 'gemini-tts' | 'gemini-lyria';
  mediaType: MediaType;
  label: string;
  provider: string;
  endpoint: string;
  models: Array<{
    id: string;
    label: string;
    paidRequired: boolean;
    notes: string;
  }>;
  apiConfigured: boolean;
  paidRequired: boolean;
  costEstimateNote: string;
  statusLabel: 'Siap (Perlu Konfirmasi Biaya)' | 'Siap (API Key Aktif)' | 'Belum Dikonfigurasi';
  honestyNote: string;
  limits: {
    maxPromptChars: number;
    maxFileBytes?: number;
    durations?: string[];
    aspectRatios?: string[];
    resolutions?: string[];
    voices?: string[];
    languages?: Array<{ code: string; label: string }>;
  };
}

export interface MediaJobMetadata {
  kind: 'media-job';
  mediaType: MediaType;
  provider: string;
  model: string;
  prompt: string;
  status: MediaJobStatus;
  isDemo: boolean;
  interactionId?: string;
  aspectRatio?: string;
  duration?: string;
  resolution?: string;
  style?: string;
  voice?: string;
  language?: string;
  videoMode?: 'text-to-video' | 'image-to-video';
  musicMode?: 'prompt-only' | 'lyria-clip' | 'lyria-full' | 'demo';
  costNote?: string;
  errorMessage?: string;
  externalUrl?: string;
  textOutput?: string;
}

export interface MediaJobRecord {
  id: string;
  ownerId: string;
  projectId: string | null;
  fileName: string;
  fileType: string;
  fileSizeBytes: number;
  externalUrl: string;
  mediaType: MediaType;
  provider: string;
  model: string;
  prompt: string;
  status: MediaJobStatus;
  isDemo: boolean;
  interactionId?: string;
  aspectRatio?: string;
  duration?: string;
  resolution?: string;
  style?: string;
  voice?: string;
  language?: string;
  videoMode?: 'text-to-video' | 'image-to-video';
  musicMode?: 'prompt-only' | 'lyria-clip' | 'lyria-full' | 'demo';
  costNote?: string;
  errorMessage?: string;
  textOutput?: string;
  createdAt: string;
  updatedAt: string;
}

export const GEMINI_IMAGE_MODELS = [
  {
    id: 'gemini-3.1-flash-lite-image',
    label: 'Gemini Flash Image (Default)',
    paidRequired: true,
    notes: 'Generasi gambar cepat untuk rasio 16:9, 9:16, dan 1:1.',
  },
  {
    id: 'gemini-nano-banana-3',
    label: 'Nano Banana 3 (Resolusi Tinggi)',
    paidRequired: true,
    notes: 'Kualitas tinggi dengan pilihan ukuran 1K, 2K, atau 4K.',
  },
] as const;

export const GEMINI_VIDEO_MODELS = [
  {
    id: 'gemini-omni-1.2-flash',
    label: 'Gemini Omni 1.2 Flash (Veo)',
    paidRequired: true,
    notes: 'Text-to-video & Image-to-video asynchronous (v1beta/interactions).',
  },
] as const;

export const GEMINI_TTS_MODELS = [
  {
    id: 'gemini-3.8-flash-lite-tts',
    label: 'Gemini 3.8 Flash Lite TTS',
    paidRequired: false,
    notes: 'Narasi satu pembicara cepat & hemat biaya, output WAV 24kHz mono.',
  },
] as const;

export const GEMINI_LYRIA_MODELS = [
  {
    id: 'lyria-3-clip-preview',
    label: 'Lyria 3 Clip (30 detik MP3)',
    paidRequired: true,
    notes: 'Klip musik pendek / loop ~30 detik dalam format MP3.',
  },
  {
    id: 'lyria-4',
    label: 'Lyria 4 (Full-Length MP3)',
    paidRequired: true,
    notes: 'Musik instrumental penuh (~45 detik sampai 5 menit).',
  },
] as const;

export const TTS_VOICES = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'] as const;

export const TTS_LANGUAGES = [
  { code: 'id-ID', label: 'Bahasa Indonesia (id-ID)' },
  { code: 'en-US', label: 'English USA (en-US)' },
] as const;

export const IMAGE_STYLES = [
  'Fotorealistis produk studio',
  'Sinematik atmosferik natural',
  'Minimalis editorial bersih',
  'Cozy aesthetic warm lighting',
  'Ilustrasi digital halus',
  'Macro close-up tekstur alam',
] as const;

export const VIDEO_DURATIONS = ['3s', '5s', '8s', '10s', '15s'] as const;
export const VIDEO_RESOLUTIONS = ['360p', '720p', '1080p'] as const;
export const IMAGE_RATIOS = ['16:9', '9:16', '1:1'] as const;
export const VIDEO_RATIOS = ['16:9', '9:16'] as const;

export const AMBIENCE_PRESETS = [
  { id: 'rain', label: 'Hujan Lembut', prompt: 'Calm gentle rainfall on wooden windowpane at night, soft distant thunder, cozy room ambience, seamless loopable stereo recording, no vocals, no sharp peaks' },
  { id: 'forest', label: 'Hutan Pagi', prompt: 'Peaceful morning forest ambience, light breeze through pine leaves, distant soft birdsong, organic stereo field recording texture, calm and restorative, no vocals' },
  { id: 'water', label: 'Aliran Air', prompt: 'Gentle woodland stream flowing steadily over smooth pebbles, clean natural water ASMR ambience, tranquil stereo space, no harsh frequencies, no vocals' },
  { id: 'campfire', label: 'Api Unggun', prompt: 'Warm crackling campfire wood logs in quiet night clearing, subtle embers popping softly, calm outdoor ambience, low gentle dynamic range, no vocals' },
  { id: 'nature', label: 'Alam Senja USA', prompt: 'Quiet twilight countryside meadow ambience, soft evening crickets, light wind across tall grass, warm nostalgic US nature atmosphere, loop-friendly, no vocals' },
] as const;

export const MEDIA_LIMITS = {
  maxPromptChars: 2000,
  maxTtsChars: 4000,
  maxInputImageBytes: 4 * 1024 * 1024, // 4 MB
  maxExternalUrlChars: 1000,
} as const;

export function buildMediaCapabilities(geminiConfigured: boolean): MediaProviderCapability[] {
  const endpoint = 'https://generativelanguage.googleapis.com/v1beta/interactions';
  return [
    {
      id: 'gemini-image',
      mediaType: 'image',
      label: 'Image Studio',
      provider: 'Google Gemini API',
      endpoint,
      models: GEMINI_IMAGE_MODELS.map((m) => ({ ...m })),
      apiConfigured: geminiConfigured,
      paidRequired: true,
      costEstimateNote:
        'Memerlukan API key berbayar (billing aktif). Biaya dihitung per gambar oleh Google sesuai model & resolusi. Konfirmasi manual wajib sebelum dijalankan.',
      statusLabel: geminiConfigured ? 'Siap (Perlu Konfirmasi Biaya)' : 'Belum Dikonfigurasi',
      honestyNote:
        'Preview & unduh langsung tersedia jika provider mengembalikan gambar. File besar tidak disimpan di Cloudflare D1 (hanya metadata & tautan eksternal).',
      limits: {
        maxPromptChars: MEDIA_LIMITS.maxPromptChars,
        aspectRatios: [...IMAGE_RATIOS],
        resolutions: ['1K', '2K', '4K'],
      },
    },
    {
      id: 'gemini-video',
      mediaType: 'video',
      label: 'Video Studio (Veo / Omni Flash)',
      provider: 'Google Gemini API',
      endpoint,
      models: GEMINI_VIDEO_MODELS.map((m) => ({ ...m })),
      apiConfigured: geminiConfigured,
      paidRequired: true,
      costEstimateNote:
        'Video generasi memerlukan API key berbayar (billing aktif). Biaya per detik/resolusi mengikuti tarif resmi Google. Gunakan durasi pendek (3s-5s) saat uji coba.',
      statusLabel: geminiConfigured ? 'Siap (Perlu Konfirmasi Biaya)' : 'Belum Dikonfigurasi',
      honestyNote:
        'Menggunakan proses asynchronous (pending -> processing -> completed / failed) dengan polling status melalui backend Workers.',
      limits: {
        maxPromptChars: MEDIA_LIMITS.maxPromptChars,
        maxFileBytes: MEDIA_LIMITS.maxInputImageBytes,
        durations: [...VIDEO_DURATIONS],
        aspectRatios: [...VIDEO_RATIOS],
        resolutions: [...VIDEO_RESOLUTIONS],
      },
    },
    {
      id: 'gemini-tts',
      mediaType: 'voice',
      label: 'Voice Studio (Gemini TTS)',
      provider: 'Google Gemini API',
      endpoint,
      models: GEMINI_TTS_MODELS.map((m) => ({ ...m })),
      apiConfigured: geminiConfigured,
      paidRequired: false,
      costEstimateNote:
        'Gemini 3.8 Flash Lite TTS mengikuti kuota/tarif API key Anda (tersedia di free tier bila kuota mencukupi, atau billing aktif untuk volume tinggi).',
      statusLabel: geminiConfigured ? 'Siap (API Key Aktif)' : 'Belum Dikonfigurasi',
      honestyNote:
        'Output berupa file WAV 24kHz mono 16-bit yang dapat langsung diputar dan diunduh di browser.',
      limits: {
        maxPromptChars: MEDIA_LIMITS.maxTtsChars,
        voices: [...TTS_VOICES],
        languages: TTS_LANGUAGES.map((l) => ({ ...l })),
      },
    },
    {
      id: 'gemini-lyria',
      mediaType: 'music',
      label: 'Music & ASMR (Lyria)',
      provider: 'Google Gemini API',
      endpoint,
      models: GEMINI_LYRIA_MODELS.map((m) => ({ ...m })),
      apiConfigured: geminiConfigured,
      paidRequired: true,
      costEstimateNote:
        'Generasi audio Lyria (lyria-3-clip-preview / lyria-4) memerlukan API key berbayar. Opsi "Buat Prompt Saja" gratis dan tidak memanggil Lyria.',
      statusLabel: geminiConfigured ? 'Siap (Perlu Konfirmasi Biaya)' : 'Belum Dikonfigurasi',
      honestyNote:
        'Model lama lyria-realtime-exp tidak dipakai. Jika memilih mode Prompt Saja, aplikasi menegaskan bahwa hasil berupa teks prompt, bukan file audio jadi.',
      limits: {
        maxPromptChars: MEDIA_LIMITS.maxPromptChars,
        durations: ['30s (lyria-3-clip-preview)', '45s-5m (lyria-4)'],
      },
    },
  ];
}

export function isValidHttpsExternalUrl(urlStr: string): { ok: boolean; reason?: string } {
  const trimmed = urlStr.trim();
  if (!trimmed) return { ok: true };
  if (trimmed.length > MEDIA_LIMITS.maxExternalUrlChars) {
    return { ok: false, reason: 'URL terlalu panjang (maksimal 1000 karakter).' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return { ok: false, reason: 'URL file eksternal wajib menggunakan HTTPS.' };
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.endsWith('.local') ||
      host === '169.254.169.254'
    ) {
      return { ok: false, reason: 'Alamat host lokal/privat tidak diizinkan.' };
    }
    return { ok: true };
  } catch {
    return { ok: false, reason: 'Format URL tidak valid.' };
  }
}

export function buildDemoMediaNote(mediaType: MediaType): string {
  const map: Record<MediaType, string> = {
    image: 'Mode Demo aktif — tidak memanggil API berbayar dan tidak menghasilkan file gambar nyata.',
    video: 'Mode Demo aktif — tidak memanggil Veo/Omni Flash dan tidak menghasilkan file video nyata.',
    voice: 'Mode Demo aktif — tidak memanggil Gemini TTS dan tidak menghasilkan file suara WAV nyata.',
    music: 'Mode Demo aktif — tidak memanggil Lyria dan tidak menghasilkan file musik/audio nyata.',
  };
  return map[mediaType];
}

export function serializeMediaJobNotes(meta: MediaJobMetadata): string {
  return JSON.stringify(meta);
}

export function parseMediaJobFromAssetRow(row: {
  id: string;
  user_id: string;
  project_id: string | null;
  file_name: string;
  file_type: string;
  file_size_bytes: number;
  google_drive_url: string;
  notes: string;
  created_at: string;
  updated_at: string;
}): MediaJobRecord | null {
  try {
    const parsed = JSON.parse(row.notes || '{}') as Partial<MediaJobMetadata>;
    if (parsed.kind !== 'media-job') return null;
    return {
      id: row.id,
      ownerId: row.user_id,
      projectId: row.project_id || null,
      fileName: row.file_name,
      fileType: row.file_type,
      fileSizeBytes: Number(row.file_size_bytes || 0),
      externalUrl: row.google_drive_url || parsed.externalUrl || '',
      mediaType: parsed.mediaType || 'image',
      provider: parsed.provider || 'Google Gemini API',
      model: parsed.model || '-',
      prompt: parsed.prompt || '',
      status: parsed.status || 'completed',
      isDemo: Boolean(parsed.isDemo),
      interactionId: parsed.interactionId,
      aspectRatio: parsed.aspectRatio,
      duration: parsed.duration,
      resolution: parsed.resolution,
      style: parsed.style,
      voice: parsed.voice,
      language: parsed.language,
      videoMode: parsed.videoMode,
      musicMode: parsed.musicMode,
      costNote: parsed.costNote,
      errorMessage: parsed.errorMessage,
      textOutput: parsed.textOutput,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  } catch {
    return null;
  }
}
