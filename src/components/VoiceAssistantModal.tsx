import { useState, useEffect, useRef } from 'react';
import { Mic, MicOff, Volume2, X, Send, ShieldAlert, ArrowRight, CheckCircle2 } from 'lucide-react';
import { apiFetch } from '../api';
import { LANGUAGES, getTranslations } from '../i18n/translations';
import { createSpeechRecognizer, isSpeechRecognitionSupported, speakText, stopSpeaking } from '../utils/speech';
import type { LanguageCode, ScreenId, SendDraft, VoiceIntentResponse } from '../types';

export function VoiceAssistantModal({
  open,
  onClose,
  language,
  captionsEnabled,
  autoRead,
  onLanguageChange,
  onNavigate,
  onStartSendDraft,
}: {
  open: boolean;
  onClose: () => void;
  language: LanguageCode;
  captionsEnabled: boolean;
  autoRead: boolean;
  onLanguageChange: (code: LanguageCode) => void;
  onNavigate: (screen: ScreenId) => void;
  onStartSendDraft: (draft: SendDraft) => void;
}) {
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [processing, setProcessing] = useState(false);
  const [result, setResult] = useState<VoiceIntentResponse | null>(null);
  const [error, setError] = useState('');
  const [speechSupported] = useState(() => isSpeechRecognitionSupported());
  const recRef = useRef<ReturnType<typeof createSpeechRecognizer>>(null);
  const t = getTranslations(language);

  useEffect(() => {
    if (!open) {
      try {
        recRef.current?.stop();
      } catch {
        // ignore
      }
      setListening(false);
      stopSpeaking();
    }
  }, [open]);

  if (!open) return null;

  function startListening() {
    setError('');
    setResult(null);
    if (!speechSupported) {
      setError('Browser speech recognition is unavailable here. You can type your command below.');
      return;
    }
    try {
      const rec = createSpeechRecognizer(language);
      if (!rec) {
        setError('Microphone speech input is not supported in this browser.');
        return;
      }
      recRef.current = rec;
      rec.onresult = (event) => {
        let combined = '';
        for (let i = 0; i < event.results.length; i++) {
          combined += event.results[i][0]?.transcript || '';
        }
        setTranscript(combined.trim());
      };
      rec.onerror = (event) => {
        setListening(false);
        if (event.error === 'not-allowed') {
          setError('Microphone permission denied. Allow microphone access or use the text input below.');
        } else {
          setError(`Speech capture stopped (${event.error}). You can edit or type your command below.`);
        }
      };
      rec.onend = () => {
        setListening(false);
      };
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      setError('Unable to access microphone. Use the text fallback below.');
    }
  }

  function stopListening() {
    try {
      recRef.current?.stop();
    } catch {
      // ignore
    }
    setListening(false);
  }

  async function processCommand(textOverride?: string) {
    const query = (textOverride ?? transcript).trim();
    if (!query) return;
    setProcessing(true);
    setError('');
    try {
      const resp = await apiFetch<VoiceIntentResponse>('/api/ai/voice-intent', {
        method: 'POST',
        body: JSON.stringify({ transcript: query, language }),
      });
      setResult(resp);
      if (autoRead) {
        speakText(resp.reply, resp.targetLanguage || language, true);
      }
      if (resp.intent === 'change_language' && resp.targetLanguage) {
        onLanguageChange(resp.targetLanguage);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not interpret voice command.');
    } finally {
      setProcessing(false);
    }
  }

  function applyVoiceAction() {
    if (!result) return;
    if (result.intent === 'send_money') {
      onStartSendDraft({
        mobile: result.recipientMobile || '',
        name: result.recipientName || '',
        amount: result.amount ? String(result.amount) : '',
        mode: 'voice',
      });
      onClose();
      return;
    }
    if (result.intent === 'change_language' && result.targetLanguage) {
      onLanguageChange(result.targetLanguage);
      onClose();
      return;
    }
    if (result.targetScreen) {
      onNavigate(result.targetScreen);
      onClose();
    }
  }

  const examples = [
    'Send 100 rupees to 9123456780',
    'Check my wallet balance',
    'Show my last five transactions',
    'Open my receive QR code',
    'Switch to Tamil',
    'Is 9000011111 safe?',
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="AI Voice Assistant"
    >
      <div className="w-full sm:max-w-lg bg-white dark:bg-[#0b192c] rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden animate-fade-up hc-surface">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">{t.voiceAssistant}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">Multilingual NLP · Tamil, English &amp; 10 Indian languages</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close voice assistant"
            className="w-10 h-10 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[80vh] overflow-y-auto">
          {/* Safety Guardrail */}
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800/70 text-xs text-sky-900 dark:text-sky-200">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-sky-600 dark:text-sky-400" />
            <span>{t.voiceNeverAutoPay}</span>
          </div>

          {/* Language Selector & Mic Button */}
          <div className="flex flex-col items-center gap-4 py-2">
            <select
              aria-label="Voice assistant language"
              value={language}
              onChange={(e) => onLanguageChange(e.target.value as LanguageCode)}
              className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer"
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.nativeName} · {l.name} ({l.speechLocale})
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={listening ? stopListening : startListening}
              aria-label={listening ? 'Stop listening' : 'Start voice command'}
              className={`w-20 h-20 rounded-full flex items-center justify-center transition-transform active:scale-95 shadow-lg cursor-pointer ${
                listening
                  ? 'bg-rose-600 text-white ring-8 ring-rose-500/20'
                  : 'bg-[#0b192c] dark:bg-sky-600 text-white hover:bg-[#102a43] dark:hover:bg-sky-500'
              }`}
            >
              {listening ? <MicOff className="w-8 h-8" /> : <Mic className="w-8 h-8" />}
            </button>

            <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {listening ? 'Listening… Tap to stop when finished' : 'Tap microphone to speak, or type below'}
            </p>
          </div>

          {/* Editable Recognized Transcript (Captions) */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              {captionsEnabled ? 'Live Caption / Recognized Speech (editable)' : 'Voice Command Text'}
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') processCommand();
                }}
                placeholder='e.g. "Send 100 rupees to 9123456780"'
                className="flex-1 px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
              />
              <button
                type="button"
                disabled={processing || !transcript.trim()}
                onClick={() => processCommand()}
                className="px-4 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-sm font-semibold disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                {processing ? '…' : 'Run'}
              </button>
            </div>
          </div>

          {error && (
            <div role="alert" className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200">
              {error}
            </div>
          )}

          {/* Interpreted Result */}
          {result && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Intent: {result.intent.replace(/_/g, ' ')}</span>
                  <span className="text-slate-400">·</span>
                  <span className="text-slate-500 dark:text-slate-400">
                    {result.usedGemini ? 'Gemini NLP' : 'Rule Parser'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => speakText(result.reply, result.targetLanguage || language, true)}
                  aria-label="Read reply aloud"
                  className="text-sky-600 hover:text-sky-500 p-1 cursor-pointer"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              </div>
              <p className="text-sm text-slate-900 dark:text-white leading-relaxed">{result.reply}</p>
              {(result.amount || result.recipientMobile) && (
                <div className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap gap-x-4 gap-y-1 font-mono tabular-nums pt-1 border-t border-slate-200 dark:border-slate-800">
                  {result.recipientMobile && <span>To: {result.recipientName || result.recipientMobile} ({result.recipientMobile})</span>}
                  {result.amount && <span>Amount: ₹{result.amount}</span>}
                </div>
              )}
              {(result.intent === 'send_money' || result.targetScreen || result.targetLanguage) && (
                <button
                  type="button"
                  onClick={applyVoiceAction}
                  className="w-full py-2.5 rounded-lg bg-[#0b192c] dark:bg-sky-600 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#102a43] dark:hover:bg-sky-500 cursor-pointer"
                >
                  {result.intent === 'send_money' ? 'Review & Run AI Risk Check' : 'Open Screen'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          )}

          {/* Quick Example Commands */}
          <div>
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">Try saying or tapping:</p>
            <div className="flex flex-wrap gap-2">
              {examples.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => {
                    setTranscript(ex);
                    processCommand(ex);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
