// TTS Utilities: Smart Sentence Chunking, Real Silent PCM WAV Keep-Alive,
// Background Neural Audio Fetching, Persistence, and Optional Capacitor Native TTS Bridge.

export interface TtsPosition {
  page: number;
  sentenceIndex: number;
  updatedAt: string;
}

export interface NeuralVoiceInfo {
  id: string;
  name: string;
  lang: string;
  gender?: string;
}

export interface CapacitorTtsVoice {
  voiceURI: string;
  name: string;
  lang: string;
  localService?: boolean;
  default?: boolean;
}

export interface CapacitorTextToSpeechPlugin {
  speak(options: {
    text: string;
    lang?: string;
    rate?: number;
    pitch?: number;
    volume?: number;
    category?: string;
    voice?: number;
  }): Promise<void>;
  stop(): Promise<void>;
  getSupportedVoices?: () => Promise<{ voices: CapacitorTtsVoice[] }>;
}

const TTS_POS_PREFIX = 'yubooks_tts_pos_';
const TTS_LAST_POS_KEY = 'yubooks_tts_last_position';
export const TTS_SPEED_KEY = 'yubooks_speech_speed';
export const TTS_PITCH_KEY = 'yubooks_speech_pitch';
export const TTS_VOICE_URI_KEY = 'yubooks_speech_voice_uri';
export const TTS_STOP_LOG_KEY = 'yubooks_tts_stop_log';
const MAX_TTS_STOP_LOG_ENTRIES = 30;

export interface TtsStopLogEntry {
  time: string;
  event: 'pause' | 'stop' | 'unexpected_pause' | 'error' | 'stall' | 'timeout' | 'retry' | 'skip' | 'recover' | 'ended_missed';
  reason: string;
  bookId?: string;
  page?: number;
  sentenceIndex?: number;
  visibility?: string;
}

export function recordTtsStopLog(
  entry: Omit<TtsStopLogEntry, 'time' | 'visibility'>
): TtsStopLogEntry {
  const fullEntry: TtsStopLogEntry = {
    ...entry,
    time: new Date().toISOString(),
    visibility: typeof document !== 'undefined' ? document.visibilityState : 'unknown',
  };

  try {
    console.info(
      `[TTS Log] ${fullEntry.event}: ${fullEntry.reason}` +
        (fullEntry.page !== undefined ? ` (pág. ${fullEntry.page}, frase ${fullEntry.sentenceIndex ?? 0})` : '')
    );
  } catch {
    // Ignore console issues
  }

  if (typeof window !== 'undefined') {
    try {
      const win = window as unknown as { __yubooksTtsLog?: TtsStopLogEntry[] };
      const existingRaw = localStorage.getItem(TTS_STOP_LOG_KEY);
      const existing: TtsStopLogEntry[] = existingRaw ? JSON.parse(existingRaw) : [];
      const next = [...(Array.isArray(existing) ? existing : []), fullEntry].slice(-MAX_TTS_STOP_LOG_ENTRIES);
      localStorage.setItem(TTS_STOP_LOG_KEY, JSON.stringify(next));
      win.__yubooksTtsLog = next;
    } catch {
      // Ignore storage quota errors
    }
  }

  return fullEntry;
}

export const LOCAL_MALE_VOICE_URI = 'local:male';
export const LOCAL_FEMALE_VOICE_URI = 'local:female';
export const DEFAULT_NEURAL_VOICE_ID = 'pt-BR-AntonioNeural';
export const DEFAULT_BACKGROUND_VOICE_URI = `neural:${DEFAULT_NEURAL_VOICE_ID}`;
export const TTS_VOICE_MIGRATION_KEY = 'yubooks_tts_voice_migrated_antonio_v2';

export const FALLBACK_NEURAL_VOICES: NeuralVoiceInfo[] = [
  { id: 'pt-BR-AntonioNeural', name: 'Antonio', lang: 'pt-BR', gender: 'Male' },
  { id: 'pt-BR-FranciscaNeural', name: 'Francisca', lang: 'pt-BR', gender: 'Female' },
  { id: 'pt-BR-ThalitaMultilingualNeural', name: 'Thalita', lang: 'pt-BR', gender: 'Female' },
  { id: 'pt-PT-DuarteNeural', name: 'Duarte', lang: 'pt-PT', gender: 'Male' },
  { id: 'pt-PT-RaquelNeural', name: 'Raquel', lang: 'pt-PT', gender: 'Female' },
  { id: 'en-US-GuyNeural', name: 'Guy', lang: 'en-US', gender: 'Male' },
  { id: 'en-US-JennyNeural', name: 'Jenny', lang: 'en-US', gender: 'Female' },
  { id: 'es-ES-ElviraNeural', name: 'Elvira', lang: 'es-ES', gender: 'Female' },
];

export function isLocalPresetVoiceUri(uri: string | null | undefined): boolean {
  return uri === LOCAL_MALE_VOICE_URI || uri === LOCAL_FEMALE_VOICE_URI;
}

export function getLocalPresetGender(uri: string | null | undefined): 'male' | 'female' | null {
  if (uri === LOCAL_MALE_VOICE_URI) return 'male';
  if (uri === LOCAL_FEMALE_VOICE_URI) return 'female';
  return null;
}

/**
 * Returns true when using a background-capable neural MP3 voice served by /api/tts.
 * Empty/unset URI defaults to DEFAULT_BACKGROUND_VOICE_URI so background playback
 * works reliably on iOS Safari / standalone Web Apps.
 */
export function isNeuralVoiceUri(uri: string | null | undefined): boolean {
  return !uri || uri.startsWith('neural:');
}

export function extractNeuralVoiceId(uri: string | null | undefined): string {
  if (uri && uri.startsWith('neural:')) return uri.slice('neural:'.length) || DEFAULT_NEURAL_VOICE_ID;
  if (uri === LOCAL_MALE_VOICE_URI) return 'pt-BR-AntonioNeural';
  return DEFAULT_NEURAL_VOICE_ID;
}

const NOVELTY_VOICE_TOKENS = [
  'albert', 'bad news', 'bahh', 'bells', 'boing', 'bubbles', 'cellos', 'eddy',
  'flo', 'fred', 'good news', 'grandma', 'grandpa', 'jester', 'junior', 'organ',
  'ralph', 'reed', 'rocko', 'sandy', 'shelley', 'superstar', 'trinoids',
  'whisper', 'wobble', 'zarvox', 'eloquence', 'espeak', 'compact',
];

const MALE_VOICE_TOKENS = [
  'daniel', 'felipe', 'ricardo', 'antonio', 'antônio', 'henrique', 'thiago',
  'tiago', 'lucas', 'rafael', 'carlos', 'pedro', 'joao', 'joão', 'marcelo',
  'matheus', 'mateus', 'gustavo', 'eduardo', 'fernando', 'bruno', 'rodrigo',
  'gabriel', 'arthur', 'vitor', 'victor', 'duarte', 'diogo', 'diego', 'fabio',
  'fábio', 'paulo', 'andre', 'andré', 'alex', 'guy', 'jorge', 'david',
  'pt-br-x-ptd', 'pt-br-x-pte', 'male', 'masculin', 'homem', 'voice 2', 'voz 2',
];

const FEMALE_VOICE_TOKENS = [
  'luciana', 'maria', 'vitoria', 'vitória', 'fernanda', 'camila', 'isabela',
  'isabella', 'francisca', 'raquel', 'helena', 'beatriz', 'julia', 'júlia',
  'ana', 'thalita', 'leticia', 'letícia', 'mariana', 'larissa', 'patricia',
  'patrícia', 'sofia', 'clara', 'jenny', 'joana', 'ines', 'inês',
  'pt-br-x-afs', 'pt-br-x-ptc', 'female', 'feminin', 'mulher', 'voice 1', 'voz 1',
];

/**
 * Selects the most realistic local system voice for Portuguese (pt-BR preferred)
 * prioritizing Siri voices first.
 */
export function findBestLocalVoice(
  voices: SpeechSynthesisVoice[],
  preferredGender: 'male' | 'female'
): SpeechSynthesisVoice | null {
  if (!voices || voices.length === 0) return null;

  const targetTokens = preferredGender === 'male' ? MALE_VOICE_TOKENS : FEMALE_VOICE_TOKENS;
  const oppositeTokens = preferredGender === 'male' ? FEMALE_VOICE_TOKENS : MALE_VOICE_TOKENS;

  let bestVoice: SpeechSynthesisVoice | null = null;
  let bestScore = -Infinity;

  for (const voice of voices) {
    const lang = (voice.lang || '').toLowerCase().replace('_', '-');
    const name = (voice.name || '').toLowerCase();
    const uri = (voice.voiceURI || '').toLowerCase();
    const haystack = `${name} ${uri}`;

    let score = 0;

    // 1. Language priority: pt-BR > pt-* > other
    if (lang === 'pt-br') score += 100;
    else if (lang.startsWith('pt-br')) score += 95;
    else if (lang.startsWith('pt')) score += 60;
    else score -= 80;

    // 2. Prefer local/unlimited system voices
    if (voice.localService) score += 25;

    // 3. Realism / quality tiers (Siri highest!)
    if (haystack.includes('siri')) score += 80;
    if (haystack.includes('enhanced') || haystack.includes('aprimorada') || haystack.includes('melhorada')) score += 32;
    if (haystack.includes('premium') || haystack.includes('natural') || haystack.includes('neural')) score += 28;
    if (haystack.includes('online') && !voice.localService) score -= 18;

    // 4. Penalize novelty / robotic voices
    for (const bad of NOVELTY_VOICE_TOKENS) {
      if (haystack.includes(bad)) {
        score -= 70;
        break;
      }
    }

    // 5. Gender match (prioritize requested gender, fallback still picks best pt-BR if unavailable)
    let matchedTarget = false;
    for (const token of targetTokens) {
      if (haystack.includes(token)) {
        score += 45;
        matchedTarget = true;
        break;
      }
    }
    if (!matchedTarget) {
      for (const token of oppositeTokens) {
        if (haystack.includes(token)) {
          score -= 20;
          break;
        }
      }
    }

    // 6. Small tie-breaker for default voice
    if (voice.default) score += 5;

    if (score > bestScore) {
      bestScore = score;
      bestVoice = voice;
    }
  }

  return bestVoice;
}

export const BACKEND_API_BASE_URL = 'https://ais-pre-xsmosav7u4mgt6tudpfjzl-54786197415.us-east5.run.app';

export function getApiUrl(path: string): string {
  if (typeof window !== 'undefined' && isCapacitorNative()) {
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    return `${BACKEND_API_BASE_URL}${cleanPath}`;
  }
  return path;
}

export async function fetchTtsVoicesFromServer(): Promise<NeuralVoiceInfo[]> {
  try {
    const res = await fetch(getApiUrl('/api/tts/voices'));
    if (!res.ok) return FALLBACK_NEURAL_VOICES;
    const data = await res.json();
    if (Array.isArray(data?.voices) && data.voices.length > 0) {
      return data.voices;
    }
    return FALLBACK_NEURAL_VOICES;
  } catch {
    return FALLBACK_NEURAL_VOICES;
  }
}

export async function fetchTtsAudioBlob(
  text: string,
  voiceId: string,
  pitch: number,
  signal?: AbortSignal,
  timeoutMs = 14000
): Promise<Blob> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      clearTimeout(timeoutId);
      throw new Error('TTS request aborted');
    }
    signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  try {
    const res = await fetch(getApiUrl('/api/tts'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        voice: voiceId || DEFAULT_NEURAL_VOICE_ID,
        pitch,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      throw new Error(`TTS HTTP ${res.status}`);
    }

    const blob = await res.blob();
    if (!blob || blob.size === 0) {
      throw new Error('TTS returned empty audio blob');
    }
    return blob;
  } finally {
    clearTimeout(timeoutId);
    if (signal) {
      signal.removeEventListener('abort', onExternalAbort);
    }
  }
}

/**
 * Splits text into short speakable chunks (<= maxLength chars, default 200),
 * respecting sentence boundaries (. ! ?) and falling back to clauses/spaces
 * so mobile TTS engines do not cut off or stall.
 */
export function splitTextIntoChunks(text: string, maxLength = 200): string[] {
  if (!text || !text.trim()) return [];

  const paragraphs = text
    .split(/\n+/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);

  const rawSentences: string[] = [];

  for (const paragraph of paragraphs) {
    const sentenceRegex = /[^.!?…]+(?:[.!?…]+["'”’)\]]*)?/g;
    const matches = paragraph.match(sentenceRegex);
    if (matches && matches.length > 0) {
      for (const m of matches) {
        const trimmed = m.trim();
        if (trimmed.length > 0) {
          rawSentences.push(trimmed);
        }
      }
    } else if (paragraph.trim().length > 0) {
      rawSentences.push(paragraph.trim());
    }
  }

  const chunks: string[] = [];

  for (const sentence of rawSentences) {
    if (sentence.length <= maxLength) {
      if (hasSpeakableContent(sentence)) {
        chunks.push(sentence);
      }
      continue;
    }

    const clauseRegex = /[^,;:—–-]+(?:[,;:—–-]+)?/g;
    const clauses = sentence.match(clauseRegex) || [sentence];

    let currentBuffer = '';
    for (const rawClause of clauses) {
      const clause = rawClause.trim();
      if (!clause) continue;

      if (currentBuffer.length === 0) {
        if (clause.length <= maxLength) {
          currentBuffer = clause;
        } else {
          const wordChunks = splitByWordBoundary(clause, maxLength);
          for (let i = 0; i < wordChunks.length - 1; i++) {
            if (hasSpeakableContent(wordChunks[i])) chunks.push(wordChunks[i]);
          }
          currentBuffer = wordChunks[wordChunks.length - 1] || '';
        }
      } else if (currentBuffer.length + 1 + clause.length <= maxLength) {
        currentBuffer = `${currentBuffer} ${clause}`;
      } else {
        if (hasSpeakableContent(currentBuffer)) {
          chunks.push(currentBuffer);
        }
        if (clause.length <= maxLength) {
          currentBuffer = clause;
        } else {
          const wordChunks = splitByWordBoundary(clause, maxLength);
          for (let i = 0; i < wordChunks.length - 1; i++) {
            if (hasSpeakableContent(wordChunks[i])) chunks.push(wordChunks[i]);
          }
          currentBuffer = wordChunks[wordChunks.length - 1] || '';
        }
      }
    }

    if (currentBuffer && hasSpeakableContent(currentBuffer)) {
      chunks.push(currentBuffer);
    }
  }

  return chunks;
}

function hasSpeakableContent(str: string): boolean {
  return /[a-zA-Z0-9\u00C0-\u024F]/.test(str);
}

function splitByWordBoundary(text: string, maxLength: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const result: string[] = [];
  let line = '';

  for (const word of words) {
    if (word.length > maxLength) {
      if (line) {
        result.push(line);
        line = '';
      }
      for (let i = 0; i < word.length; i += maxLength) {
        result.push(word.slice(i, i + maxLength));
      }
      continue;
    }

    if (!line) {
      line = word;
    } else if (line.length + 1 + word.length <= maxLength) {
      line = `${line} ${word}`;
    } else {
      result.push(line);
      line = word;
    }
  }

  if (line) {
    result.push(line);
  }
  return result;
}

/**
 * Dynamically generates a valid 16-bit mono PCM WAV file (default 2 seconds)
 * containing real silent PCM samples (never 0 bytes) and returns an Object URL.
 */
export function createSilentWavBlobUrl(durationSeconds = 2): string {
  const sampleRate = 8000;
  const numChannels = 1;
  const bitsPerSample = 16;
  const numSamples = Math.max(1, Math.floor(sampleRate * durationSeconds));
  const dataSize = numSamples * numChannels * (bitsPerSample / 8);
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeAsciiString(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAsciiString(view, 8, 'WAVE');

  writeAsciiString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * (bitsPerSample / 8), true);
  view.setUint16(32, numChannels * (bitsPerSample / 8), true);
  view.setUint16(34, bitsPerSample, true);

  writeAsciiString(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  const blob = new Blob([buffer], { type: 'audio/wav' });
  return URL.createObjectURL(blob);
}

function writeAsciiString(view: DataView, offset: number, str: string): void {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

export function revokeSilentWavUrl(url: string | null | undefined): void {
  if (url && typeof URL !== 'undefined') {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // Ignore cleanup errors
    }
  }
}

export function saveTtsPosition(bookId: string, page: number, sentenceIndex: number): void {
  if (typeof window === 'undefined' || !bookId) return;
  try {
    const payload: TtsPosition = {
      page,
      sentenceIndex,
      updatedAt: new Date().toISOString(),
    };
    localStorage.setItem(`${TTS_POS_PREFIX}${bookId}`, JSON.stringify(payload));
    localStorage.setItem(
      TTS_LAST_POS_KEY,
      JSON.stringify({ bookId, ...payload })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function loadTtsPosition(bookId: string): TtsPosition | null {
  if (typeof window === 'undefined' || !bookId) return null;
  try {
    const raw = localStorage.getItem(`${TTS_POS_PREFIX}${bookId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TtsPosition;
    if (
      typeof parsed.page === 'number' &&
      parsed.page >= 1 &&
      typeof parsed.sentenceIndex === 'number' &&
      parsed.sentenceIndex >= 0
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function isCapacitorNative(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  try {
    return Boolean(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
  } catch {
    return false;
  }
}

export function getCapacitorTTSPlugin(): CapacitorTextToSpeechPlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (
    window as unknown as {
      Capacitor?: { Plugins?: { TextToSpeech?: CapacitorTextToSpeechPlugin } };
    }
  ).Capacitor;
  const plugin = cap?.Plugins?.TextToSpeech;
  if (plugin && typeof plugin.speak === 'function' && typeof plugin.stop === 'function') {
    return plugin;
  }
  return null;
}
