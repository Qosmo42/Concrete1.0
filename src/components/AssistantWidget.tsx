import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  AudioLines,
  Loader2,
  MessageSquare,
  Mic,
  Phone,
  RotateCcw,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { PHONE_DISPLAY, PHONE_HREF, WHATSAPP_HREF } from '../data/siteData';
import { useI18n } from '../i18n';
import { getOfflineReply } from '../lib/offlineAssistant';

type AssistantMode = 'chat' | 'voice';
type VoiceState = 'idle' | 'listening' | 'thinking' | 'speaking';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  fromVoice?: boolean;
}

const STARTER_PROMPTS = [
  "My washer isn't draining",
  'How does pickup & payment work?',
  'Water is leaking from the bottom',
];

const MAX_RECORD_SECONDS = 55;

function AssistantGlyph({ size = 26 }: { size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="12" cy="12" r="2.1" fill="currentColor" stroke="none" />
      <path d="M12 3.2c2.2 0 4 1.8 4 4 0 1-.4 2-1 2.7l-3 3.2" />
      <path d="M19.6 7.6c1.1 1.9.4 4.4-1.5 5.5-.9.5-1.9.7-2.9.5l-4.2-1" />
      <path d="M19.6 16.4c-1.1 1.9-3.6 2.6-5.5 1.5-.9-.5-1.5-1.3-1.9-2.2l-1.3-4.1" />
      <path d="M12 20.8c-2.2 0-4-1.8-4-4 0-1 .4-2 1-2.7l3-3.2" />
      <path d="M4.4 16.4c-1.1-1.9-.4-4.4 1.5-5.5.9-.5 1.9-.7 2.9-.5l4.2 1" />
      <path d="M4.4 7.6C5.5 5.7 8 5 9.9 6.1c.9.5 1.5 1.3 1.9 2.2l1.3 4.1" />
    </svg>
  );
}

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function pickAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const candidate of candidates) {
    if (MediaRecorder.isTypeSupported(candidate)) {
      return candidate;
    }
  }
  return '';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('Could not read audio data'));
        return;
      }
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to encode audio'));
    reader.readAsDataURL(blob);
  });
}

function base64ToBlobUrl(base64: string, mimeType: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function AssistantWidget() {
  const { t } = useI18n();
  const [isOpen, setIsOpen] = useState(false);
  const [isFabVisible, setIsFabVisible] = useState(false);
  const [mode, setMode] = useState<AssistantMode>('chat');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [voiceState, setVoiceState] = useState<VoiceState>('idle');
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [playingMsgId, setPlayingMsgId] = useState<string | null>(null);
  const [loadingTtsId, setLoadingTtsId] = useState<string | null>(null);
  const [isInlineRecording, setIsInlineRecording] = useState(false);

  const messagesRef = useRef<ChatMessage[]>([]);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const cancelRecordingRef = useRef(false);
  const inlineRecordingRef = useRef(false);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const orbRef = useRef<HTMLDivElement | null>(null);
  const orbRingRef = useRef<HTMLDivElement | null>(null);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  // Keep the hero section clean: the assistant button only appears after the hero scrolls away.
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      setIsFabVisible(window.scrollY > window.innerHeight * 0.7);
    };
    const onScrollOrResize = () => {
      if (!raf) {
        raf = window.requestAnimationFrame(update);
      }
    };

    update();
    window.addEventListener('scroll', onScrollOrResize, { passive: true });
    window.addEventListener('resize', onScrollOrResize);

    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScrollOrResize);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, []);

  useEffect(() => {
    if (isOpen && mode === 'chat') {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages, isSending, isOpen, mode]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  const stopPlayback = useCallback(() => {
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.onended = null;
      audioElRef.current.onerror = null;
      audioElRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setPlayingMsgId(null);
    setVoiceState((prev) => (prev === 'speaking' ? 'idle' : prev));
  }, []);

  const stopMeter = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    if (orbRef.current) {
      orbRef.current.style.transform = '';
    }
    if (orbRingRef.current) {
      orbRingRef.current.style.transform = '';
      orbRingRef.current.style.opacity = '';
    }
  }, []);

  const cleanupRecordingResources = useCallback(() => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    stopMeter();
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
    setRecordSeconds(0);
    setIsInlineRecording(false);
    inlineRecordingRef.current = false;
  }, [stopMeter]);

  const cancelActiveRecording = useCallback(() => {
    cancelRecordingRef.current = true;
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    } else {
      cleanupRecordingResources();
    }
    setVoiceState((prev) => (prev === 'listening' ? 'idle' : prev));
  }, [cleanupRecordingResources]);

  useEffect(() => {
    return () => {
      cancelRecordingRef.current = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      cleanupRecordingResources();
      stopPlayback();
    };
  }, [cleanupRecordingResources, stopPlayback]);

  const playBase64Audio = useCallback(
    async (base64: string, mimeType: string, messageId: string | null, fromVoiceMode: boolean) => {
      stopPlayback();
      const url = base64ToBlobUrl(base64, mimeType || 'audio/wav');
      const audio = new Audio(url);
      audioElRef.current = audio;
      audioUrlRef.current = url;
      setPlayingMsgId(messageId);
      if (fromVoiceMode) {
        setVoiceState('speaking');
      }

      audio.onended = () => {
        if (audioUrlRef.current === url) {
          URL.revokeObjectURL(url);
          audioUrlRef.current = null;
        }
        audioElRef.current = null;
        setPlayingMsgId(null);
        if (fromVoiceMode) {
          setVoiceState('idle');
        }
      };

      audio.onerror = () => {
        if (audioUrlRef.current === url) {
          URL.revokeObjectURL(url);
          audioUrlRef.current = null;
        }
        audioElRef.current = null;
        setPlayingMsgId(null);
        if (fromVoiceMode) {
          setVoiceState('idle');
        }
      };

      try {
        await audio.play();
      } catch {
        setPlayingMsgId(null);
        if (fromVoiceMode) {
          setVoiceState('idle');
        }
      }
    },
    [stopPlayback]
  );

  const sendTextMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || isSending) return;

      stopPlayback();
      setErrorMsg(null);
      setInputValue('');

      const historyPayload = messagesRef.current.slice(-10).map((m) => ({
        role: m.role,
        text: m.text,
      }));

      const userMsg: ChatMessage = { id: makeId(), role: 'user', text };
      setMessages((prev) => [...prev, userMsg]);
      setIsSending(true);

      try {
        const res = await fetch('/api/assistant/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: text,
            history: historyPayload,
            includeAudio: autoSpeak,
          }),
        });
        const data = (await res.json()) as {
          reply?: string;
          audioBase64?: string | null;
          audioMimeType?: string | null;
          error?: string;
        };

        if (!res.ok || !data.reply) {
          throw new Error(data.error || 'Could not reach the assistant right now.');
        }

        const assistantMsg: ChatMessage = {
          id: makeId(),
          role: 'assistant',
          text: data.reply,
        };
        setMessages((prev) => [...prev, assistantMsg]);

        if (autoSpeak && data.audioBase64) {
          await playBase64Audio(
            data.audioBase64,
            data.audioMimeType || 'audio/wav',
            assistantMsg.id,
            false
          );
        }
      } catch {
        const fallbackMsg: ChatMessage = {
          id: makeId(),
          role: 'assistant',
          text: getOfflineReply(text),
        };
        setMessages((prev) => [...prev, fallbackMsg]);
      } finally {
        setIsSending(false);
      }
    },
    [autoSpeak, isSending, playBase64Audio, stopPlayback]
  );

  const sendVoiceBlob = useCallback(
    async (blob: Blob, fromVoiceMode: boolean) => {
      if (blob.size < 400) {
        setErrorMsg("Recording was too short. Tap the mic and speak a little longer.");
        setVoiceState('idle');
        return;
      }

      setErrorMsg(null);
      setVoiceState('thinking');
      setIsSending(true);

      try {
        const base64Audio = await blobToBase64(blob);
        const historyPayload = messagesRef.current.slice(-10).map((m) => ({
          role: m.role,
          text: m.text,
        }));

        const res = await fetch('/api/assistant/voice', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audio: base64Audio,
            mimeType: blob.type || 'audio/webm',
            history: historyPayload,
          }),
        });

        const data = (await res.json()) as {
          transcript?: string;
          reply?: string;
          audioBase64?: string | null;
          audioMimeType?: string | null;
          error?: string;
        };

        if (!res.ok || !data.transcript || !data.reply) {
          throw new Error(data.error || 'Could not process voice message.');
        }

        const userMsg: ChatMessage = {
          id: makeId(),
          role: 'user',
          text: data.transcript,
          fromVoice: true,
        };
        const assistantMsg: ChatMessage = {
          id: makeId(),
          role: 'assistant',
          text: data.reply,
        };
        setMessages((prev) => [...prev, userMsg, assistantMsg]);

        if (data.audioBase64 && (fromVoiceMode || autoSpeak)) {
          await playBase64Audio(
            data.audioBase64,
            data.audioMimeType || 'audio/wav',
            assistantMsg.id,
            fromVoiceMode
          );
        } else {
          setVoiceState('idle');
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Voice request failed. Please try again.');
        setVoiceState('idle');
      } finally {
        setIsSending(false);
      }
    },
    [autoSpeak, playBase64Audio]
  );

  const startRecording = useCallback(
    async (inlineFromChat: boolean) => {
      if (isSending || voiceState === 'thinking') return;
      stopPlayback();
      setErrorMsg(null);
      cancelRecordingRef.current = false;
      inlineRecordingRef.current = inlineFromChat;

      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        setErrorMsg('Voice recording is not supported in this browser. Please type your message instead.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = stream;

        const mimeType = pickAudioMimeType();
        const recorder = mimeType
          ? new MediaRecorder(stream, { mimeType })
          : new MediaRecorder(stream);

        audioChunksRef.current = [];
        mediaRecorderRef.current = recorder;

        // Live microphone amplitude visualizer for the Voice Mode orb
        if (!inlineFromChat && typeof AudioContext !== 'undefined') {
          try {
            const ctx = new AudioContext();
            const source = ctx.createMediaStreamSource(stream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 128;
            analyser.smoothingTimeConstant = 0.78;
            source.connect(analyser);
            audioCtxRef.current = ctx;
            analyserRef.current = analyser;

            const freqData = new Uint8Array(analyser.frequencyBinCount);
            const animateOrb = () => {
              const currentAnalyser = analyserRef.current;
              if (!currentAnalyser) return;
              currentAnalyser.getByteFrequencyData(freqData);
              let sum = 0;
              for (let i = 0; i < freqData.length; i += 1) {
                sum += freqData[i];
              }
              const avg = sum / freqData.length / 255;
              const scale = 1 + Math.min(avg * 0.65, 0.34);
              const ringScale = 1.06 + Math.min(avg * 1.15, 0.6);

              if (orbRef.current) {
                orbRef.current.style.transform = `scale(${scale.toFixed(3)})`;
              }
              if (orbRingRef.current) {
                orbRingRef.current.style.transform = `scale(${ringScale.toFixed(3)})`;
                orbRingRef.current.style.opacity = `${Math.min(0.28 + avg * 0.9, 0.85).toFixed(3)}`;
              }
              rafRef.current = requestAnimationFrame(animateOrb);
            };
            rafRef.current = requestAnimationFrame(animateOrb);
          } catch {
            // AudioContext meter is visual-only; recording still works without it
          }
        }

        recorder.ondataavailable = (event) => {
          if (event.data && event.data.size > 0) {
            audioChunksRef.current.push(event.data);
          }
        };

        recorder.onstop = () => {
          const wasCancelled = cancelRecordingRef.current;
          const wasInline = inlineRecordingRef.current;
          const recordedType = recorder.mimeType || mimeType || 'audio/webm';
          const blob = new Blob(audioChunksRef.current, { type: recordedType });
          audioChunksRef.current = [];
          cleanupRecordingResources();

          if (!wasCancelled) {
            void sendVoiceBlob(blob, !wasInline);
          }
        };

        recorder.start(250);
        setRecordSeconds(0);
        setIsInlineRecording(inlineFromChat);
        if (!inlineFromChat) {
          setVoiceState('listening');
        }

        recordTimerRef.current = window.setInterval(() => {
          setRecordSeconds((prev) => {
            if (prev + 1 >= MAX_RECORD_SECONDS) {
              if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
                mediaRecorderRef.current.stop();
              }
              return MAX_RECORD_SECONDS;
            }
            return prev + 1;
          });
        }, 1000);
      } catch (err) {
        cleanupRecordingResources();
        setVoiceState('idle');
        if (err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
          setErrorMsg('Microphone permission was blocked. Allow mic access in your browser to talk by voice.');
        } else {
          setErrorMsg('Could not access your microphone. Please check your device or type instead.');
        }
      }
    },
    [cleanupRecordingResources, isSending, sendVoiceBlob, stopPlayback, voiceState]
  );

  const finishRecordingAndSend = useCallback(() => {
    cancelRecordingRef.current = false;
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    }
  }, []);

  const handleListenToggle = useCallback(
    async (msg: ChatMessage) => {
      if (playingMsgId === msg.id) {
        stopPlayback();
        return;
      }

      stopPlayback();
      setErrorMsg(null);
      setLoadingTtsId(msg.id);

      try {
        const res = await fetch('/api/assistant/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: msg.text }),
        });
        const data = (await res.json()) as {
          audioBase64?: string;
          audioMimeType?: string;
          error?: string;
        };
        if (!res.ok || !data.audioBase64) {
          throw new Error(data.error || 'Could not play voice audio.');
        }
        await playBase64Audio(
          data.audioBase64,
          data.audioMimeType || 'audio/wav',
          msg.id,
          false
        );
      } catch (err) {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          window.speechSynthesis.cancel();
          const utterance = new SpeechSynthesisUtterance(msg.text);
          utterance.lang = 'en-US';
          utterance.onend = () => setPlayingMsgId((cur) => (cur === msg.id ? null : cur));
          utterance.onerror = () => setPlayingMsgId((cur) => (cur === msg.id ? null : cur));
          setPlayingMsgId(msg.id);
          window.speechSynthesis.speak(utterance);
        } else {
          setErrorMsg(err instanceof Error ? err.message : 'Could not play audio.');
        }
      } finally {
        setLoadingTtsId(null);
      }
    },
    [playBase64Audio, playingMsgId, stopPlayback]
  );

  const switchMode = useCallback(
    (nextMode: AssistantMode) => {
      if (nextMode === mode) return;
      cancelActiveRecording();
      stopPlayback();
      setErrorMsg(null);
      setMode(nextMode);
      if (nextMode === 'chat') {
        window.setTimeout(() => inputRef.current?.focus(), 60);
      }
    },
    [cancelActiveRecording, mode, stopPlayback]
  );

  const handleClose = useCallback(() => {
    cancelActiveRecording();
    stopPlayback();
    setIsOpen(false);
  }, [cancelActiveRecording, stopPlayback]);

  const handleReset = useCallback(() => {
    cancelActiveRecording();
    stopPlayback();
    setMessages([]);
    setInputValue('');
    setErrorMsg(null);
    setVoiceState('idle');
  }, [cancelActiveRecording, stopPlayback]);

  const handleVoicePrimaryAction = () => {
    if (voiceState === 'idle') {
      void startRecording(false);
    } else if (voiceState === 'listening') {
      finishRecordingAndSend();
    } else if (voiceState === 'speaking') {
      stopPlayback();
    }
  };

  const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
  const lastAssistantMsg = [...messages].reverse().find((m) => m.role === 'assistant');

  const voiceStatusLabel =
    voiceState === 'listening'
      ? t('Listening… {time}', { time: formatTimer(recordSeconds) })
      : voiceState === 'thinking'
        ? t('Thinking…')
        : voiceState === 'speaking'
          ? t('Speaking… tap to stop')
          : t('Tap mic to speak');

  return (
    <>
      {/* Floating Right-Side Assistant Button (appears after the hero scrolls away) */}
      {!isOpen && (
        <div
          inert={!isFabVisible}
          aria-hidden={!isFabVisible}
          className={`group/fab fixed right-4 bottom-4 z-[60] flex items-center gap-2.5 transition-[opacity,transform] duration-300 ease-out sm:right-6 sm:bottom-6 ${
            isFabVisible ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-4 opacity-0'
          }`}
        >
          <span
            aria-hidden="true"
            className="pointer-events-none hidden rounded-full border border-[#dce4ef] bg-white/95 px-3 py-1.5 text-xs font-medium text-[#0f172a] shadow-[0_8px_24px_rgba(15,23,42,0.12)] backdrop-blur-sm opacity-0 transition-opacity duration-200 sm:block group-hover/fab:opacity-100"
          >
            Chat &amp; Voice
          </span>
          <button
            type="button"
            onClick={() => setIsOpen(true)}
            aria-label="Open Fazal Assistant for text and voice chat"
            className="group relative grid size-14 place-items-center rounded-full bg-[#0f172a] text-white shadow-[0_14px_34px_rgba(15,23,42,0.3)] ring-2 ring-white transition-transform duration-200 hover:scale-105 hover:bg-[#17253e] active:scale-95 sm:size-[60px]"
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full border-2 border-[#0b57d0] animate-[assistant-pulse_2.8s_ease-out_infinite] motion-reduce:hidden"
            />
            <AssistantGlyph size={27} />
            <span
              aria-hidden="true"
              className="absolute -top-0.5 -right-0.5 grid size-5 place-items-center rounded-full bg-[#0b57d0] text-white ring-2 ring-white"
            >
              <Mic className="size-2.5" strokeWidth={2.4} />
            </span>
          </button>
        </div>
      )}

      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          aria-hidden="true"
          onClick={handleClose}
          className="fixed inset-0 z-[65] bg-[#0f172a]/25 backdrop-blur-[2px] sm:hidden"
        />
      )}

      {/* Floating Assistant Panel */}
      {isOpen && (
        <section
          role="dialog"
          aria-modal="true"
          aria-label="Fazal Assistant — text and voice support"
          className="fixed inset-x-2 bottom-2 top-[calc(var(--header-h,64px)+0.5rem)] z-[70] flex flex-col overflow-hidden rounded-[24px] border border-[#dce4ef] bg-white text-[#202124] shadow-[0_24px_64px_rgba(15,23,42,0.22)] sm:inset-auto sm:right-6 sm:bottom-6 sm:h-[min(640px,calc(100svh-3rem))] sm:w-[404px] sm:rounded-[28px]"
        >
          {/* Header */}
          <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[#e8edf3] px-3.5 py-3 sm:px-4">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#0f172a] text-white">
                <AssistantGlyph size={19} />
              </span>
              <div className="min-w-0">
                <h2 className="truncate text-[14px] font-semibold leading-tight text-[#0f172a]">
                  {t('Fazal Assistant')}
                </h2>
                <p className="truncate text-[11px] leading-tight text-[#5f6368]">
                  {t('Text & voice · Sharjah')}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1">
              <div
                role="tablist"
                aria-label="Assistant mode"
                className="inline-flex items-center rounded-full bg-[#f1f5f9] p-0.5"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'chat'}
                  onClick={() => switchMode('chat')}
                  className={`inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-[12px] font-medium transition-colors ${
                    mode === 'chat'
                      ? 'bg-white text-[#0f172a] shadow-sm'
                      : 'text-[#5f6368] hover:text-[#0f172a]'
                  }`}
                >
                  <MessageSquare className="size-3.5" />
                  <span>{t('Chat')}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === 'voice'}
                  onClick={() => switchMode('voice')}
                  className={`inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-[12px] font-medium transition-colors ${
                    mode === 'voice'
                      ? 'bg-white text-[#0b57d0] shadow-sm'
                      : 'text-[#5f6368] hover:text-[#0f172a]'
                  }`}
                >
                  <AudioLines className="size-3.5" />
                  <span>{t('Voice')}</span>
                </button>
              </div>

              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={handleReset}
                  title={t('New conversation')}
                  aria-label={t('New conversation')}
                  className="grid size-8 place-items-center rounded-full text-[#5f6368] transition-colors hover:bg-[#f1f5f9] hover:text-[#0f172a]"
                >
                  <RotateCcw className="size-4" />
                </button>
              )}

              <button
                type="button"
                onClick={handleClose}
                aria-label={t('Close assistant')}
                className="grid size-8 place-items-center rounded-full text-[#5f6368] transition-colors hover:bg-[#f1f5f9] hover:text-[#0f172a]"
              >
                <X className="size-4.5" />
              </button>
            </div>
          </header>

          {/* Error Banner */}
          {errorMsg && (
            <div
              role="alert"
              className="mx-3 mt-2.5 flex items-start justify-between gap-2 rounded-2xl border border-[#f2b8b5] bg-[#fce8e6] px-3.5 py-2.5 text-[12.5px] leading-snug text-[#8c1d18]"
            >
              <span>{errorMsg}</span>
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                aria-label={t('Dismiss error')}
                className="shrink-0 rounded-full p-0.5 hover:bg-[#f9dedc]"
              >
                <X className="size-3.5" />
              </button>
            </div>
          )}

          {/* CHAT MODE */}
          {mode === 'chat' ? (
            <>
              <div className="flex-1 overflow-y-auto px-3.5 py-4 sm:px-4">
                {messages.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center text-center">
                    <span className="grid size-14 place-items-center rounded-2xl bg-[#0f172a] text-white shadow-[0_10px_28px_rgba(15,23,42,0.16)]">
                      <AssistantGlyph size={28} />
                    </span>
                    <h3 className="mt-4 text-[19px] font-semibold tracking-[-0.015em] text-[#0f172a]">
                      {t('How can we help your washer?')}
                    </h3>
                    <p className="mt-1.5 max-w-[270px] text-[13px] leading-relaxed text-[#5f6368]">
                      {t('Ask by text or voice in English, Urdu, Hindi, or Arabic.')}
                    </p>

                    <div className="mt-5 grid w-full max-w-[320px] gap-2">
                      {STARTER_PROMPTS.map((prompt) => (
                        <button
                          key={prompt}
                          type="button"
                          onClick={() => void sendTextMessage(prompt)}
                          className="min-h-10 rounded-2xl border border-[#dce4ef] bg-[#f8fafc] px-3.5 py-2 text-left text-[13px] font-medium text-[#1f2937] transition-colors hover:border-[#b7caea] hover:bg-[#eef4fc]"
                        >
                          {t(prompt)}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => switchMode('voice')}
                      className="mt-4 inline-flex min-h-10 items-center gap-2 rounded-full bg-[#e8f0fe] px-4 text-[13px] font-medium text-[#0b57d0] transition-colors hover:bg-[#d3e3fd]"
                    >
                      <AudioLines className="size-4" />
                      <span>{t('Start voice talk')}</span>
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3.5">
                    {messages.map((msg) =>
                      msg.role === 'user' ? (
                        <div key={msg.id} className="flex flex-col items-end gap-1">
                          {msg.fromVoice && (
                            <span className="inline-flex items-center gap-1 pr-1 text-[10.5px] font-medium text-[#64748b]">
                              <Mic className="size-2.5" /> Voice
                            </span>
                          )}
                          <div className="max-w-[85%] rounded-2xl rounded-br-md bg-[#0f172a] px-3.5 py-2.5 text-[14px] leading-relaxed text-white">
                            {msg.text}
                          </div>
                        </div>
                      ) : (
                        <div key={msg.id} className="flex items-start gap-2.5">
                          <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-[#e8f0fe] text-[#0b57d0]">
                            <AssistantGlyph size={15} />
                          </span>
                          <div className="min-w-0 max-w-[86%]">
                            <div className="rounded-2xl rounded-bl-md bg-[#f4f7fb] px-3.5 py-2.5 text-[14px] leading-relaxed text-[#1f2937] whitespace-pre-wrap">
                              {msg.text}
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleListenToggle(msg)}
                              disabled={loadingTtsId === msg.id}
                              className="mt-1 inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11.5px] font-medium text-[#5f6368] transition-colors hover:bg-[#f1f5f9] hover:text-[#0b57d0] disabled:opacity-60"
                            >
                              {loadingTtsId === msg.id ? (
                                <>
                                  <Loader2 className="size-3 animate-spin" />
                                  <span>{t('Loading audio…')}</span>
                                </>
                              ) : playingMsgId === msg.id ? (
                                <>
                                  <Square className="size-2.5 fill-current text-[#0b57d0]" />
                                  <span className="text-[#0b57d0]">{t('Stop')}</span>
                                </>
                              ) : (
                                <>
                                  <Volume2 className="size-3.5" />
                                  <span>{t('Listen')}</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      )
                    )}

                    {isSending && (
                      <div className="flex items-center gap-2.5">
                        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#e8f0fe] text-[#0b57d0]">
                          <AssistantGlyph size={15} />
                        </span>
                        <div className="inline-flex items-center gap-1.5 rounded-2xl rounded-bl-md bg-[#f4f7fb] px-3.5 py-2.5 text-[13px] text-[#5f6368]">
                          <Loader2 className="size-3.5 animate-spin text-[#0b57d0]" />
                          <span>{t('Thinking…')}</span>
                        </div>
                      </div>
                    )}
                    <div ref={scrollEndRef} />
                  </div>
                )}
              </div>

              {/* Composer Area */}
              <div className="shrink-0 border-t border-[#e8edf3] bg-white px-3 pt-2.5 pb-3 sm:px-4">
                <div className="mb-2 flex items-center justify-between gap-2 px-1">
                  <div className="flex items-center gap-1.5">
                    <a
                      href={PHONE_HREF}
                      className="inline-flex items-center gap-1 rounded-full bg-[#f1f5f9] px-2.5 py-1 text-[11px] font-medium text-[#0f172a] transition-colors hover:bg-[#e2e8f0]"
                    >
                      <Phone className="size-3 text-[#0b57d0]" />
                      <span>{t('Call')}</span>
                    </a>
                    <a
                      href={WHATSAPP_HREF}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-full bg-[#e6f6ec] px-2.5 py-1 text-[11px] font-medium text-[#116b36] transition-colors hover:bg-[#d2efd9]"
                    >
                      <span>{t('WhatsApp')}</span>
                    </a>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (autoSpeak) stopPlayback();
                      setAutoSpeak((prev) => !prev);
                    }}
                    aria-pressed={autoSpeak}
                    className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-medium transition-colors ${
                      autoSpeak
                        ? 'bg-[#e8f0fe] text-[#0b57d0]'
                        : 'text-[#64748b] hover:bg-[#f1f5f9]'
                    }`}
                  >
                    {autoSpeak ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
                    <span>{autoSpeak ? t('Voice reply on') : t('Voice reply off')}</span>
                  </button>
                </div>

                {isInlineRecording ? (
                  <div className="flex h-12 items-center justify-between gap-2 rounded-full border border-[#f2b8b5] bg-[#fce8e6] px-2">
                    <button
                      type="button"
                      onClick={cancelActiveRecording}
                      aria-label={t('Cancel voice recording')}
                      className="grid size-8 place-items-center rounded-full text-[#8c1d18] transition-colors hover:bg-[#f9dedc]"
                    >
                      <X className="size-4" />
                    </button>
                    <div className="flex items-center gap-2 text-[13px] font-medium text-[#8c1d18]">
                      <span className="size-2.5 rounded-full bg-[#d93025] animate-pulse" />
                      <span>{t('Listening… {time}', { time: formatTimer(recordSeconds) })}</span>
                    </div>
                    <button
                      type="button"
                      onClick={finishRecordingAndSend}
                      aria-label={t('Send voice message')}
                      className="grid size-8 place-items-center rounded-full bg-[#0f172a] text-white transition-transform hover:scale-105 active:scale-95"
                    >
                      <ArrowUp className="size-4" />
                    </button>
                  </div>
                ) : (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      void sendTextMessage(inputValue);
                    }}
                    className="flex min-h-12 items-center gap-1.5 rounded-full border border-[#d6deea] bg-[#f8fafc] pr-1.5 pl-4 transition-colors focus-within:border-[#0b57d0] focus-within:bg-white"
                  >
                    <input
                      ref={inputRef}
                      type="text"
                      value={inputValue}
                      onChange={(event) => setInputValue(event.target.value)}
                      placeholder={t('Message Fazal Assistant…')}
                      disabled={isSending}
                      className="w-full min-w-0 bg-transparent text-[14px] text-[#0f172a] placeholder:text-[#64748b] focus:outline-none disabled:opacity-60"
                    />

                    <button
                      type="button"
                      onClick={() => void startRecording(true)}
                      disabled={isSending}
                      aria-label={t('Record a voice message')}
                      title={t('Record voice message')}
                      className="grid size-9 shrink-0 place-items-center rounded-full text-[#475569] transition-colors hover:bg-[#e8edf3] hover:text-[#0f172a] disabled:opacity-40"
                    >
                      <Mic className="size-4.5" />
                    </button>

                    {inputValue.trim() ? (
                      <button
                        type="submit"
                        disabled={isSending}
                        aria-label={t('Send message')}
                        className="grid size-9 shrink-0 place-items-center rounded-full bg-[#0f172a] text-white transition-transform hover:bg-[#1e293b] active:scale-95 disabled:opacity-40"
                      >
                        <ArrowUp className="size-4.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => switchMode('voice')}
                        aria-label={t('Open voice talk mode')}
                        title={t('Open voice talk mode')}
                        className="grid size-9 shrink-0 place-items-center rounded-full bg-[#0f172a] text-white transition-transform hover:bg-[#1e293b] active:scale-95"
                      >
                        <AudioLines className="size-4.5" />
                      </button>
                    )}
                  </form>
                )}
              </div>
            </>
          ) : (
            /* VOICE TALK MODE */
            <div className="flex flex-1 flex-col items-center justify-between overflow-hidden px-5 pt-6 pb-5">
              <div className="flex w-full flex-col items-center">
                <p
                  aria-live="polite"
                  className={`text-[14px] font-medium ${
                    voiceState === 'listening'
                      ? 'text-[#d93025]'
                      : voiceState === 'speaking' || voiceState === 'thinking'
                        ? 'text-[#0b57d0]'
                        : 'text-[#475569]'
                  }`}
                >
                  {voiceStatusLabel}
                </p>
                <p className="mt-1 text-[12px] text-[#64748b]">
                  {t('English, Urdu, Hindi & Arabic')}
                </p>
              </div>

              {/* Acoustic Orb */}
              <div className="relative my-4 grid size-52 place-items-center sm:size-56">
                {/* Outer reactive halo */}
                <div
                  ref={orbRingRef}
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-3 rounded-full transition-opacity duration-200 ${
                    voiceState === 'listening'
                      ? 'bg-[#60a5fa]/35 opacity-70'
                      : voiceState === 'speaking'
                        ? 'bg-[#0b57d0]/28 animate-[assistant-pulse_1.6s_ease-out_infinite]'
                        : voiceState === 'thinking'
                          ? 'bg-[#38bdf8]/25 animate-pulse'
                          : 'bg-[#dbeafe]/65 opacity-60'
                  }`}
                />

                {/* Rotating sheen ring while thinking */}
                {voiceState === 'thinking' && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-5 rounded-full border-2 border-transparent border-t-[#0b57d0] border-r-[#60a5fa] animate-[assistant-spin_1.1s_linear_infinite]"
                  />
                )}

                {/* Core Orb Button */}
                <button
                  type="button"
                  onClick={handleVoicePrimaryAction}
                  disabled={voiceState === 'thinking'}
                  aria-label={voiceStatusLabel}
                  className="relative grid size-36 place-items-center rounded-full focus-visible:outline-[#0b57d0] disabled:cursor-wait sm:size-40"
                >
                  <div
                    ref={orbRef}
                    className={`size-full rounded-full shadow-[0_18px_46px_rgba(11,87,208,0.34)] transition-transform duration-150 ${
                      voiceState === 'listening'
                        ? 'bg-[radial-gradient(circle_at_30%_28%,#93c5fd_0%,#1d4ed8_52%,#0f172a_100%)]'
                        : voiceState === 'speaking'
                          ? 'bg-[radial-gradient(circle_at_32%_30%,#bae6fd_0%,#0b57d0_50%,#0f172a_100%)] animate-pulse'
                          : voiceState === 'thinking'
                            ? 'bg-[radial-gradient(circle_at_35%_30%,#7dd3fc_0%,#1e40af_58%,#0f172a_100%)]'
                            : 'bg-[radial-gradient(circle_at_30%_28%,#60a5fa_0%,#0b57d0_54%,#0f172a_100%)]'
                    }`}
                  />
                  <span className="pointer-events-none absolute grid place-items-center text-white drop-shadow-sm">
                    {voiceState === 'thinking' ? (
                      <Loader2 className="size-10 animate-spin" />
                    ) : voiceState === 'speaking' ? (
                      <AudioLines className="size-10" />
                    ) : voiceState === 'listening' ? (
                      <Square className="size-8 fill-current" />
                    ) : (
                      <Mic className="size-10" />
                    )}
                  </span>
                </button>
              </div>

              {/* Latest Transcript Preview */}
              <div className="max-h-32 w-full overflow-y-auto rounded-2xl border border-[#e5ecf5] bg-[#f8fafc] px-3.5 py-2.5 text-center">
                {lastAssistantMsg || lastUserMsg ? (
                  <div className="space-y-1.5 text-[12.5px] leading-relaxed">
                    {lastUserMsg && (
                      <p className="text-[#475569]">
                        <span className="font-semibold text-[#0f172a]">{t('You:')}</span> {lastUserMsg.text}
                      </p>
                    )}
                    {lastAssistantMsg && (
                      <p className="text-[#1e293b]">
                        <span className="font-semibold text-[#0b57d0]">{t('Fazal:')}</span>{' '}
                        {lastAssistantMsg.text}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="text-[12.5px] leading-relaxed text-[#64748b]">
                    {t(
                      'Ask anything about your washing machine fault, pickup, or repair quote in Sharjah.'
                    )}
                  </p>
                )}
              </div>

              {/* Voice Controls */}
              <div className="mt-4 flex w-full flex-col items-center gap-3">
                <div className="flex items-center justify-center gap-5">
                  <button
                    type="button"
                    onClick={() => {
                      if (voiceState === 'listening') {
                        cancelActiveRecording();
                      } else if (voiceState === 'speaking') {
                        stopPlayback();
                      } else {
                        handleReset();
                      }
                    }}
                    aria-label={
                      voiceState === 'listening'
                        ? t('Cancel recording')
                        : voiceState === 'speaking'
                          ? t('Stop speaking')
                          : t('Reset conversation')
                    }
                    className="grid size-12 place-items-center rounded-full border border-[#dce4ef] bg-white text-[#475569] transition-colors hover:bg-[#f1f5f9] hover:text-[#0f172a]"
                  >
                    {voiceState === 'listening' || voiceState === 'speaking' ? (
                      <X className="size-5" />
                    ) : (
                      <RotateCcw className="size-5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleVoicePrimaryAction}
                    disabled={voiceState === 'thinking'}
                    aria-label={
                      voiceState === 'listening'
                        ? t('Stop recording and send')
                        : voiceState === 'speaking'
                          ? t('Stop assistant voice')
                          : t('Start speaking')
                    }
                    className={`grid size-16 place-items-center rounded-full text-white shadow-[0_12px_28px_rgba(15,23,42,0.22)] transition-transform active:scale-95 disabled:opacity-50 ${
                      voiceState === 'listening'
                        ? 'bg-[#d93025] hover:bg-[#b3261e]'
                        : voiceState === 'speaking'
                          ? 'bg-[#0b57d0] hover:bg-[#0842a0]'
                          : 'bg-[#0f172a] hover:bg-[#1e293b]'
                    }`}
                  >
                    {voiceState === 'listening' ? (
                      <ArrowUp className="size-7" />
                    ) : voiceState === 'thinking' ? (
                      <Loader2 className="size-7 animate-spin" />
                    ) : voiceState === 'speaking' ? (
                      <Square className="size-5 fill-current" />
                    ) : (
                      <Mic className="size-7" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => switchMode('chat')}
                    aria-label={t('Switch to text chat')}
                    className="grid size-12 place-items-center rounded-full border border-[#dce4ef] bg-white text-[#475569] transition-colors hover:bg-[#f1f5f9] hover:text-[#0f172a]"
                  >
                    <MessageSquare className="size-5" />
                  </button>
                </div>

                <div className="flex items-center gap-2 text-[11.5px]">
                  <a
                    href={PHONE_HREF}
                    className="inline-flex items-center gap-1 rounded-full bg-[#f1f5f9] px-3 py-1 font-medium text-[#0f172a] hover:bg-[#e2e8f0]"
                  >
                    <Phone className="size-3 text-[#0b57d0]" />
                    <span>{PHONE_DISPLAY}</span>
                  </a>
                  <a
                    href={WHATSAPP_HREF}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center rounded-full bg-[#e6f6ec] px-3 py-1 font-medium text-[#116b36] hover:bg-[#d2efd9]"
                  >
                    WhatsApp
                  </a>
                </div>
              </div>
            </div>
          )}
        </section>
      )}
    </>
  );
}
