export type MicStatus = 'unsupported' | 'off' | 'standby' | 'listening' | 'error';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechCtor(): SpeechRecognitionCtor | null {
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export interface VoiceCallbacks {
  onCommand: (text: string) => void;
  onInterim: (text: string) => void;
  onMicStatus: (status: MicStatus, detail?: string) => void;
  onAwakeChange: (awake: boolean) => void;
  onAudioLevel: (level: number) => void;
}

export class VoiceEngine {
  private recognition: SpeechRecognitionLike | null = null;
  private active = false;
  private pushToTalkMode = false;
  private awakeUntil = 0;
  private lang: 'ur-PK' | 'en-US' = 'ur-PK';
  private fallbackTried = false;
  private restartTimer: number | null = null;
  private callbacks: VoiceCallbacks;

  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private micStream: MediaStream | null = null;
  private rafId: number | null = null;

  constructor(callbacks: VoiceCallbacks) {
    this.callbacks = callbacks;
  }

  isSupported(): boolean {
    return Boolean(getSpeechCtor());
  }

  getLanguage(): 'ur-PK' | 'en-US' {
    return this.lang;
  }

  setLanguage(lang: 'ur-PK' | 'en-US'): void {
    this.lang = lang;
    this.fallbackTried = false;
    if (this.active && this.recognition) {
      try {
        this.recognition.stop();
      } catch {
        // ignore
      }
    }
  }

  async startWakeWord(): Promise<void> {
    if (!this.isSupported()) {
      this.callbacks.onMicStatus('unsupported', 'SpeechRecognition requires Chrome or Edge.');
      return;
    }
    this.pushToTalkMode = false;
    this.active = true;
    await this.startAudioMeter();
    this.startRecognition();
  }

  async startPushToTalk(): Promise<void> {
    if (!this.isSupported()) {
      this.callbacks.onMicStatus('unsupported', 'SpeechRecognition requires Chrome or Edge.');
      return;
    }
    this.pushToTalkMode = true;
    this.awakeUntil = Date.now() + 25_000;
    this.callbacks.onAwakeChange(true);
    this.active = true;
    await this.startAudioMeter();
    this.startRecognition();
  }

  stop(): void {
    this.active = false;
    this.pushToTalkMode = false;
    this.awakeUntil = 0;
    this.callbacks.onAwakeChange(false);
    this.callbacks.onInterim('');
    if (this.restartTimer !== null) {
      window.clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    if (this.recognition) {
      try {
        this.recognition.onend = null;
        this.recognition.stop();
      } catch {
        // ignore
      }
      this.recognition = null;
    }
    this.stopAudioMeter();
    this.callbacks.onMicStatus(this.isSupported() ? 'off' : 'unsupported');
  }

  private async startAudioMeter(): Promise<void> {
    if (this.micStream) return;
    try {
      this.micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.audioCtx = new AudioContext();
      const source = this.audioCtx.createMediaStreamSource(this.micStream);
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 128;
      source.connect(this.analyser);

      const data = new Uint8Array(this.analyser.frequencyBinCount);
      const tick = () => {
        if (!this.analyser) return;
        this.analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = sum / data.length / 255;
        this.callbacks.onAudioLevel(Math.min(1, avg * 2.4));
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    } catch {
      // Mic level meter is optional if permission denied
    }
  }

  private stopAudioMeter(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.micStream) {
      for (const track of this.micStream.getTracks()) track.stop();
      this.micStream = null;
    }
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
    this.analyser = null;
    this.callbacks.onAudioLevel(0);
  }

  private startRecognition(): void {
    const Ctor = getSpeechCtor();
    if (!Ctor) return;

    if (this.recognition) {
      try {
        this.recognition.onend = null;
        this.recognition.abort();
      } catch {
        // ignore
      }
    }

    const rec = new Ctor();
    rec.continuous = !this.pushToTalkMode;
    rec.interimResults = true;
    rec.lang = this.lang;

    rec.onresult = (event) => {
      let interim = '';
      let finalChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const piece = res[0]?.transcript || '';
        if (res.isFinal) {
          finalChunk += `${piece} `;
        } else {
          interim += piece;
        }
      }

      const trimmedInterim = interim.trim();
      if (trimmedInterim) {
        this.callbacks.onInterim(trimmedInterim);
      }

      const trimmedFinal = finalChunk.trim();
      if (!trimmedFinal) return;

      this.callbacks.onInterim('');

      if (this.pushToTalkMode) {
        this.callbacks.onCommand(trimmedFinal);
        this.stop();
        return;
      }

      const wakeRegex = /\b(jarvis|جاروس|जार्विस)\b[,:\s]*/i;
      const now = Date.now();
      if (wakeRegex.test(trimmedFinal)) {
        const stripped = trimmedFinal.replace(wakeRegex, '').trim();
        this.awakeUntil = now + 12_000;
        this.callbacks.onAwakeChange(true);
        if (stripped.length > 0) {
          this.callbacks.onCommand(stripped);
          this.awakeUntil = 0;
          this.callbacks.onAwakeChange(false);
        }
        return;
      }

      if (now < this.awakeUntil) {
        this.awakeUntil = 0;
        this.callbacks.onAwakeChange(false);
        this.callbacks.onCommand(trimmedFinal);
      }
    };

    rec.onerror = (ev) => {
      if (ev.error === 'language-not-supported' && this.lang === 'ur-PK' && !this.fallbackTried) {
        this.fallbackTried = true;
        this.lang = 'en-US';
        this.callbacks.onMicStatus('standby', 'Fallback to en-US active');
        return;
      }
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        this.callbacks.onMicStatus('error', 'Microphone permission denied.');
        this.active = false;
        this.stopAudioMeter();
        return;
      }
      if (ev.error !== 'no-speech' && ev.error !== 'aborted') {
        this.callbacks.onMicStatus('error', `Mic error: ${ev.error}`);
      }
    };

    rec.onend = () => {
      if (!this.active || this.pushToTalkMode) {
        if (this.pushToTalkMode) this.stop();
        return;
      }
      this.callbacks.onMicStatus(Date.now() < this.awakeUntil ? 'listening' : 'standby');
      this.restartTimer = window.setTimeout(() => {
        if (this.active) this.startRecognition();
      }, 300);
    };

    this.recognition = rec;
    try {
      rec.start();
      this.callbacks.onMicStatus(
        this.pushToTalkMode || Date.now() < this.awakeUntil ? 'listening' : 'standby',
        `Listening (${this.lang})`
      );
    } catch {
      this.callbacks.onMicStatus('error', 'Could not start speech recognition.');
    }
  }
}

let currentAudio: HTMLAudioElement | null = null;
let currentSpeakRequestId = 0;

export async function speakReply(
  text: string,
  language: string | undefined,
  onStart: () => void,
  onEnd: () => void,
  authToken?: string | null
): Promise<void> {
  if (!text.trim()) {
    onEnd();
    return;
  }

  stopSpeaking();
  const reqId = ++currentSpeakRequestId;

  // Prefer natural human-like Gemini 3.8 TTS when authenticated
  if (authToken) {
    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ text, language }),
      });
      if (reqId !== currentSpeakRequestId) return;
      if (res.ok) {
        const data = (await res.json()) as {
          ok?: boolean;
          audioBase64?: string;
          mimeType?: string;
        };
        if (data.ok && data.audioBase64) {
          const mime = data.mimeType || 'audio/wav';
          const audio = new Audio(`data:${mime};base64,${data.audioBase64}`);
          currentAudio = audio;
          audio.onplay = onStart;
          audio.onended = () => {
            if (currentAudio === audio) currentAudio = null;
            onEnd();
          };
          audio.onerror = () => {
            if (currentAudio === audio) currentAudio = null;
            onEnd();
          };
          await audio.play();
          return;
        }
      }
    } catch {
      // Fall back to browser speechSynthesis
    }
  }

  if (reqId !== currentSpeakRequestId) return;

  if (!('speechSynthesis' in window)) {
    onEnd();
    return;
  }

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const targetLang =
      language ||
      (/[\u0600-\u06FF]/.test(text)
        ? 'ur-PK'
        : /[\u0900-\u097F]/.test(text)
        ? 'hi-IN'
        : 'en-US');
    utterance.lang = targetLang;
    utterance.rate = 1.02;
    utterance.pitch = 0.96;

    const voices = window.speechSynthesis.getVoices();
    const match =
      voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase()) ||
      voices.find((v) =>
        v.lang.toLowerCase().startsWith(targetLang.split('-')[0].toLowerCase())
      ) ||
      voices.find((v) => v.lang.toLowerCase().startsWith('en'));
    if (match) utterance.voice = match;

    utterance.onstart = onStart;
    utterance.onend = onEnd;
    utterance.onerror = onEnd;
    window.speechSynthesis.speak(utterance);
  } catch {
    onEnd();
  }
}

export function stopSpeaking(): void {
  currentSpeakRequestId += 1;
  if (currentAudio) {
    try {
      currentAudio.pause();
      currentAudio.currentTime = 0;
    } catch {
      // ignore
    }
    currentAudio = null;
  }
  if ('speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
}
