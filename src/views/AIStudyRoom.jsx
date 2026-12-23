import { useCallback, useEffect, useRef, useState } from 'react';
import {
  FileText,
  Layers,
  ListChecks,
  BookOpen,
  Paperclip,
  Send,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Check,
  X,
  Copy,
  Lightbulb,
  RotateCw,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  Database,
  Image as ImageIcon,
  FileUp,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Printer,
  Download,
  Trash2,
  GitBranch,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import SaarthiLogo from '../components/SaarthiLogo';
import ConceptDiagram from '../components/ConceptDiagram';
import {
  PEC_STUDY_DATA,
  getStudyPack,
  generateExplanationForQuery,
  getDefaultSemesterForYear,
} from '../data/pecStudyData';
import {
  aiExplain,
  aiQuiz,
  aiFlashcards,
  aiCheatSheet,
  fetchDocuments,
} from '../api/client';

function ModeBadge({ mode }) {
  const isLive = mode === 'live';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-medium ${
        isLive
          ? 'border-[var(--success)]/35 bg-[var(--success)]/10 text-[var(--success)]'
          : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)]'
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          isLive ? 'bg-[var(--success)]' : 'bg-[var(--text-muted)]'
        }`}
      />
      {isLive ? 'Live • Gemini 3.1' : 'Local Preview'}
    </span>
  );
}

function normalizeCheatSheet(raw) {
  return {
    title: raw.title || 'High-Yield Cheat Sheet',
    formulas: (raw.formulas || []).map((f) => ({
      label: f.label || f.name || 'Formula',
      expr: f.expr || '',
      note: f.note || '',
    })),
    definitions: (raw.definitions || raw.keyDefinitions || []).map((d) =>
      typeof d === 'string' ? d : `${d.term}: ${d.def}`
    ),
    mistakes: (raw.mistakes || raw.commonMistakes || []).map((m) => String(m)),
  };
}

const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0.5 MB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function estimatePages(bytes) {
  if (!bytes || bytes <= 0) return 8;
  return Math.max(2, Math.min(120, Math.round(bytes / 95000)));
}

/* -------------------- Smooth Editorial Streaming Hook -------------------- */
function useStreamedText(text, enabled, onComplete) {
  const fullText = typeof text === 'string' ? text : '';
  const shouldStream = (() => {
    if (!enabled || !fullText) return false;
    if (typeof window === 'undefined') return false;
    return !window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  })();

  const [state, setState] = useState(() => ({
    displayed: shouldStream ? '' : fullText,
    streaming: shouldStream,
  }));
  const timerRef = useRef(null);
  const completedRef = useRef(!shouldStream);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const finishNow = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (!completedRef.current) {
      completedRef.current = true;
      setState({ displayed: fullText, streaming: false });
      onCompleteRef.current?.();
    }
  }, [fullText]);

  useEffect(() => {
    if (!shouldStream) {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setState({ displayed: fullText, streaming: false });
      if (!completedRef.current) {
        completedRef.current = true;
        onCompleteRef.current?.();
      }
      return undefined;
    }

    const tokens = fullText.match(/\S+\s*/g) || [fullText];
    let cursor = Math.min(tokens.length, 2);
    completedRef.current = false;
    setState({ displayed: tokens.slice(0, cursor).join(''), streaming: cursor < tokens.length });

    if (cursor >= tokens.length) {
      completedRef.current = true;
      onCompleteRef.current?.();
      return undefined;
    }

    timerRef.current = setInterval(() => {
      const step = cursor % 3 === 0 ? 2 : 1;
      cursor = Math.min(tokens.length, cursor + step);
      const done = cursor >= tokens.length;
      setState({ displayed: tokens.slice(0, cursor).join(''), streaming: !done });
      if (done) {
        if (timerRef.current) {
          clearInterval(timerRef.current);
          timerRef.current = null;
        }
        if (!completedRef.current) {
          completedRef.current = true;
          onCompleteRef.current?.();
        }
      }
    }, 22);

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [fullText, shouldStream]);

  return {
    displayedText: state.displayed,
    isStreaming: state.streaming,
    finishNow,
  };
}

function StreamCursor() {
  return (
    <span
      aria-hidden="true"
      className="ml-0.5 inline-block h-[1.05em] w-[2px] translate-y-[2px] animate-pulse bg-[var(--accent)]"
    />
  );
}

/* -------------------- Sub-Component: Copyable Formula Box -------------------- */
function FormulaBox({ formula }) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(formula);
    } catch {
      // Ignore clipboard restriction
    }
    setCopied(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setCopied(false), 1600);
  }

  return (
    <div className="group/formula mt-3 flex items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2.5">
      <div className="min-w-0 overflow-x-auto font-mono text-[13.5px] font-medium leading-[1.6] text-[var(--text-primary)]">
        {formula}
      </div>
      <button
        type="button"
        onClick={handleCopy}
        title={copied ? 'Copied formula' : 'Copy formula'}
        aria-label={copied ? 'Copied formula' : 'Copy formula'}
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] opacity-60 transition-all hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] hover:opacity-100"
      >
        {copied ? (
          <Check className="h-3.5 w-3.5 text-[var(--success)]" />
        ) : (
          <Copy className="h-3.5 w-3.5" />
        )}
      </button>
    </div>
  );
}

const SUBJECT_NAME_FALLBACKS = {
  'PH-101': 'Engineering Physics',
  'ES-2305': 'Basic Electrical & Electronics',
  'CS-101': 'Programming in C++ / Python',
  'MA-101': 'Calculus & Linear Algebra',
};

function SubjectSwitchBanner({ suggestedCode, subjectName, onSwitch }) {
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-3.5 py-2.5">
      <p className="text-[12.5px] leading-snug text-[var(--text-primary)]">
        This looks like <span className="font-mono font-medium">{suggestedCode}</span> ({subjectName}
        ). Switch subject for PEC syllabus &amp; PYQs?
      </p>
      <button
        type="button"
        onClick={onSwitch}
        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-[12px] font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
      >
        Switch to {suggestedCode} →
      </button>
    </div>
  );
}

/* -------------------- Browser-Native AI Read-Aloud (Web Speech Synthesis) -------------------- */
function stripMarkdownForSpeech(raw = '') {
  return String(raw || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*[-*•]\s+/gm, '')
    .replace(/(\*\*|__|\*|_)/g, '')
    .replace(/\[Source:[^\]]+\]/gi, '')
    .replace(/\s*\n+\s*/g, '. ')
    .replace(/\s{2,}/g, ' ')
    .replace(/\.{2,}/g, '.')
    .trim();
}

function buildExplanationSpeechText(data) {
  if (!data) return '';
  const parts = [data.title, data.summary];
  if (Array.isArray(data.sections)) {
    data.sections.forEach((sec) => {
      if (sec?.heading) parts.push(sec.heading);
      if (sec?.body) parts.push(sec.body);
    });
  }
  if (data.examTip) {
    parts.push(`Exam Tip: ${data.examTip}`);
  }
  return parts.filter(Boolean).join('. ');
}

function pickPreferredVoice(voices, preferHindi = false) {
  if (!Array.isArray(voices) || voices.length === 0) return null;
  const norm = (v) => (v?.lang || '').toLowerCase();
  const isNatural = (v) => /natural|neural|google|microsoft/i.test(v?.name || '');

  const matchByLang = (prefix) => {
    const matches = voices.filter((v) => norm(v).startsWith(prefix));
    if (matches.length === 0) return null;
    return matches.find(isNatural) || matches[0];
  };

  if (preferHindi) {
    return matchByLang('hi-in') || matchByLang('en-in') || voices.find((v) => v.default) || voices[0];
  }
  return matchByLang('en-in') || matchByLang('hi-in') || voices.find((v) => v.default) || voices[0];
}

function useSpeechOutput() {
  const supported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance !== 'undefined';

  const [speakingId, setSpeakingId] = useState(null);
  const [voices, setVoices] = useState([]);
  const activeUtteranceRef = useRef(null);

  useEffect(() => {
    if (!supported) return undefined;
    const synth = window.speechSynthesis;

    function syncVoices() {
      try {
        setVoices(synth.getVoices() || []);
      } catch {
        setVoices([]);
      }
    }

    syncVoices();
    synth.addEventListener?.('voiceschanged', syncVoices);
    return () => {
      synth.removeEventListener?.('voiceschanged', syncVoices);
      activeUtteranceRef.current = null;
      try {
        synth.cancel();
      } catch {
        // Ignore cancellation errors on unmount
      }
    };
  }, [supported]);

  const stopSpeaking = useCallback(() => {
    activeUtteranceRef.current = null;
    if (supported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cancellation errors
      }
    }
    setSpeakingId(null);
  }, [supported]);

  const toggleSpeak = useCallback(
    (id, rawText) => {
      if (!supported) return;
      if (speakingId === id) {
        stopSpeaking();
        return;
      }

      const cleaned = stripMarkdownForSpeech(rawText);
      if (!cleaned) return;

      const synth = window.speechSynthesis;
      activeUtteranceRef.current = null;
      try {
        synth.cancel();
      } catch {
        // Ignore cancellation errors
      }

      const hasDevanagari = /[\u0900-\u097F]/.test(cleaned);
      const availVoices = voices.length > 0 ? voices : synth.getVoices?.() || [];
      const chosenVoice = pickPreferredVoice(availVoices, hasDevanagari);

      const utterance = new window.SpeechSynthesisUtterance(cleaned);
      if (chosenVoice) {
        utterance.voice = chosenVoice;
        utterance.lang = hasDevanagari ? 'hi-IN' : chosenVoice.lang || 'en-IN';
      } else {
        utterance.lang = hasDevanagari ? 'hi-IN' : 'en-IN';
      }
      utterance.rate = 1.02;
      utterance.pitch = 1.0;

      utterance.onend = () => {
        if (activeUtteranceRef.current === utterance) {
          activeUtteranceRef.current = null;
          setSpeakingId(null);
        }
      };
      utterance.onerror = () => {
        if (activeUtteranceRef.current === utterance) {
          activeUtteranceRef.current = null;
          setSpeakingId(null);
        }
      };

      activeUtteranceRef.current = utterance;
      setSpeakingId(id);
      try {
        synth.speak(utterance);
      } catch {
        activeUtteranceRef.current = null;
        setSpeakingId(null);
      }
    },
    [supported, speakingId, stopSpeaking, voices]
  );

  return { supported, speakingId, toggleSpeak, stopSpeaking };
}

function SoundWaveBars({ className = '' }) {
  return (
    <span className={`saarthi-sound-wave ${className}`} aria-hidden="true">
      <span />
      <span />
      <span />
      <span />
      <span />
    </span>
  );
}

/* -------------------- Sub-Card: Borderless Conversational AI Flow -------------------- */
function ChatReplyBubble({
  text,
  mode = 'local',
  inUploadedSources = true,
  sources = [],
  switchPrompt = null,
  animate = false,
  onStreamComplete,
  speechSupported = false,
  isSpeaking = false,
  onToggleSpeak,
}) {
  const { displayedText, isStreaming, finishNow } = useStreamedText(text, animate, onStreamComplete);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text || '');
    } catch {
      // Ignore clipboard restriction
    }
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 1500);
  }

  return (
    <article className="animate-fade-up flex max-w-[74ch] items-start gap-3.5 py-1">
      <div className="mt-1 shrink-0">
        <SaarthiLogo size="xs" iconOnly />
      </div>

      <div className="min-w-0 flex-1">
        {inUploadedSources === false && (
          <div className="mb-2.5 inline-block rounded-lg border border-[var(--warning)]/30 bg-[var(--warning)]/10 px-3 py-1 text-[12px] text-[var(--warning)]">
            Not in your syllabus / uploaded files — answered via Gemini AI
          </div>
        )}

        <div
          onClick={isStreaming ? finishNow : undefined}
          title={isStreaming ? 'Click to show full reply' : undefined}
          className={`whitespace-pre-line font-sans text-[15.5px] leading-[1.72] tracking-[-0.01em] text-[var(--text-primary)] ${
            isStreaming ? 'cursor-pointer' : ''
          }`}
        >
          {displayedText}
          {isStreaming && <StreamCursor />}
        </div>

        {!isStreaming && (
          <div className="animate-fade-up mt-2.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopy}
              title={copied ? 'Copied' : 'Copy reply'}
              aria-label={copied ? 'Copied' : 'Copy reply'}
              className="inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-[11.5px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[var(--success)]" />
                  <span className="text-[var(--success)]">Copied</span>
                </>
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>

            {speechSupported && (
              <button
                type="button"
                onClick={onToggleSpeak}
                title={isSpeaking ? 'Stop reading aloud' : 'Listen aloud'}
                aria-label={isSpeaking ? 'Stop reading aloud' : 'Listen aloud'}
                aria-pressed={isSpeaking}
                className={`inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-[11.5px] transition-colors ${
                  isSpeaking
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
                }`}
              >
                {isSpeaking ? (
                  <>
                    <SoundWaveBars />
                    <span>Stop</span>
                  </>
                ) : (
                  <Volume2 className="h-3.5 w-3.5" />
                )}
              </button>
            )}

            {Array.isArray(sources) &&
              sources.map((src) => (
                <span
                  key={src}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/70 px-2 py-0.5 font-mono text-[10px] text-[var(--text-muted)]"
                >
                  <FileText className="h-2.5 w-2.5" />
                  {src}
                </span>
              ))}

            {mode !== 'live' && (
              <span className="text-[11px] text-[var(--text-muted)]">Offline preview</span>
            )}
          </div>
        )}

        {!isStreaming && switchPrompt && <SubjectSwitchBanner {...switchPrompt} />}
      </div>
    </article>
  );
}

/* -------------------- Sub-Card: Refined Editorial Explanation -------------------- */
function ExplanationCard({
  data,
  subjectCode,
  mode = 'local',
  switchPrompt = null,
  animate = false,
  onStreamComplete,
  speechSupported = false,
  isSpeaking = false,
  onToggleSpeak,
}) {
  const { displayedText: streamedSummary, isStreaming, finishNow } = useStreamedText(
    data.summary || '',
    animate,
    onStreamComplete
  );
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  async function handleCopyCard() {
    const text = [
      data.title,
      '',
      data.summary,
      '',
      ...(data.sections || []).flatMap((s) => [
        s.heading,
        s.body,
        s.formula ? `Formula: ${s.formula}` : '',
        s.citation ? `Source: ${s.citation}` : '',
        '',
      ]),
      data.examTip ? `Exam Tip: ${data.examTip}` : '',
    ]
      .filter((line, i, arr) => !(line === '' && arr[i - 1] === ''))
      .join('\n')
      .trim();

    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Ignore clipboard restriction
    }
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 1500);
  }

  return (
    <article className="animate-fade-up rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <SaarthiLogo size="xs" iconOnly />
          <span className="font-mono text-[11.5px] font-medium text-[var(--text-muted)]">
            {subjectCode}
          </span>
          {mode !== 'live' && (
            <span className="text-[11px] text-[var(--text-muted)]">• Offline preview</span>
          )}
        </div>
        <div className="flex items-center gap-1">
          {speechSupported && (
            <button
              type="button"
              onClick={onToggleSpeak}
              title={isSpeaking ? 'Stop reading aloud' : 'Listen aloud'}
              aria-label={isSpeaking ? 'Stop reading aloud' : 'Listen aloud'}
              aria-pressed={isSpeaking}
              className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11.5px] transition-colors ${
                isSpeaking
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isSpeaking ? (
                <>
                  <SoundWaveBars />
                  <span>Stop</span>
                </>
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={handleCopyCard}
            title={copied ? 'Copied' : 'Copy explanation'}
            aria-label={copied ? 'Copied' : 'Copy explanation'}
            className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11.5px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-[var(--success)]" />
                <span className="text-[var(--success)]">Copied</span>
              </>
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {data.inUploadedSources === false && (
        <div className="mt-3 inline-block rounded-lg border border-[var(--warning)]/30 bg-[var(--warning)]/10 px-3 py-1.5 text-[12px] text-[var(--warning)]">
          Not in your syllabus / uploaded files — answered via Gemini AI
        </div>
      )}

      <h2 className="mt-3 font-serif text-[21px] font-medium leading-[1.3] tracking-[-0.015em] text-[var(--text-primary)]">
        {data.title}
      </h2>

      <p
        onClick={isStreaming ? finishNow : undefined}
        title={isStreaming ? 'Click to show full explanation' : undefined}
        className={`mt-2 font-sans text-[15px] leading-[1.7] text-[var(--text-secondary)] ${
          isStreaming ? 'cursor-pointer' : ''
        }`}
      >
        {streamedSummary}
        {isStreaming && <StreamCursor />}
      </p>

      {!isStreaming && (
        <div className="animate-fade-up">
          {data.diagram && <ConceptDiagram diagram={data.diagram} />}

          <div className="mt-5 space-y-4">
            {data.sections.map((sec, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65 p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h3 className="font-serif text-[16.5px] font-medium text-[var(--text-primary)]">
                    {sec.heading}
                  </h3>
                  {sec.citation && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-0.5 font-mono text-[10.5px] text-[var(--text-secondary)]">
                      <FileText className="h-2.5 w-2.5 text-[var(--accent)]" />
                      {sec.citation}
                    </span>
                  )}
                </div>
                <p className="mt-1.5 whitespace-pre-line font-sans text-[15px] leading-[1.7] text-[var(--text-secondary)]">
                  {sec.body}
                </p>
                {sec.formula && <FormulaBox formula={sec.formula} />}
              </div>
            ))}
          </div>

          {data.examTip && (
            <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-[var(--warning)]/30 bg-[var(--warning)]/8 p-4">
              <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-[var(--warning)]" />
              <div className="font-sans text-[14px] leading-[1.65] text-[var(--text-primary)]">
                <span className="font-semibold text-[var(--warning)]">Exam Tip: </span>
                {data.examTip}
              </div>
            </div>
          )}

          {Array.isArray(data.sourcesUsed) && data.sourcesUsed.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-1.5">
              {data.sourcesUsed.map((src) => (
                <span
                  key={src}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/70 px-2 py-0.5 font-mono text-[10px] text-[var(--text-muted)]"
                >
                  <FileText className="h-2.5 w-2.5" />
                  {src}
                </span>
              ))}
            </div>
          )}

          {switchPrompt && <SubjectSwitchBanner {...switchPrompt} />}
        </div>
      )}
    </article>
  );
}

/* -------------------- Sub-Card: Interactive 5-Q Quiz -------------------- */
function QuizCard({ subjectCode, quiz, mode = 'local', onCompleteBoost }) {
  const [answers, setAnswers] = useState({});
  const [boosted, setBoosted] = useState(false);

  const answeredCount = Object.keys(answers).length;
  const score = quiz.reduce(
    (sum, q, idx) => sum + (answers[idx] === q.correctIndex ? 1 : 0),
    0
  );
  const finished = answeredCount === quiz.length;

  useEffect(() => {
    if (finished && score >= 3 && !boosted) {
      setBoosted(true);
      onCompleteBoost(subjectCode);
    }
  }, [finished, score, boosted, onCompleteBoost, subjectCode]);

  function selectOption(qIdx, optIdx) {
    if (answers[qIdx] !== undefined) return;
    setAnswers((prev) => ({ ...prev, [qIdx]: optIdx }));
  }

  return (
    <article className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ListChecks className="h-4 w-4 text-[var(--success)]" />
          <h2 className="font-serif text-[19px] font-medium text-[var(--text-primary)]">
            <span className="font-mono text-[14px]">{subjectCode}</span> Quick Diagnostic Quiz
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <ModeBadge mode={mode} />
          <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1 font-mono text-[11.5px] font-medium text-[var(--text-secondary)]">
            Score: <span className="text-[var(--success)]">{score}</span> / {quiz.length}
          </span>
        </div>
      </div>

      <div className="mt-4 space-y-4">
        {quiz.map((q, qIdx) => {
          const picked = answers[qIdx];
          const hasAnswered = picked !== undefined;
          return (
            <div
              key={qIdx}
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65 p-4"
            >
              <p className="text-[13.5px] font-medium text-[var(--text-primary)]">
                <span className="mr-1.5 font-mono text-[12px] text-[var(--text-muted)]">
                  {qIdx + 1}.
                </span>
                {q.question}
              </p>

              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {q.options.map((opt, optIdx) => {
                  const isPicked = picked === optIdx;
                  const isCorrect = optIdx === q.correctIndex;
                  let btnStyle =
                    'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:border-[var(--accent)]/50 hover:text-[var(--text-primary)]';

                  if (hasAnswered) {
                    if (isCorrect) {
                      btnStyle =
                        'border-[var(--success)]/50 bg-[var(--success)]/12 text-[var(--success)]';
                    } else if (isPicked && !isCorrect) {
                      btnStyle = 'border-red-500/50 bg-red-500/10 text-red-600 dark:text-red-400';
                    } else {
                      btnStyle =
                        'border-[var(--border-subtle)] bg-[var(--bg-card)]/50 text-[var(--text-muted)]';
                    }
                  }

                  return (
                    <button
                      key={optIdx}
                      type="button"
                      disabled={hasAnswered}
                      onClick={() => selectOption(qIdx, optIdx)}
                      className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-[12.5px] font-medium transition-colors ${btnStyle}`}
                    >
                      <span>{opt}</span>
                      {hasAnswered && isCorrect && (
                        <Check className="h-3.5 w-3.5 shrink-0 text-[var(--success)]" />
                      )}
                      {hasAnswered && isPicked && !isCorrect && (
                        <X className="h-3.5 w-3.5 shrink-0 text-red-500" />
                      )}
                    </button>
                  );
                })}
              </div>

              {hasAnswered && (
                <p className="mt-2.5 text-[12px] leading-relaxed text-[var(--text-secondary)]">
                  <span className="font-semibold text-[var(--text-primary)]">Why: </span>
                  {q.explanation}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {finished && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4">
          <div>
            <p className="font-serif text-[16px] font-semibold text-[var(--text-primary)]">
              Quiz Complete — {score} / {quiz.length} Correct
            </p>
            <p className="text-[12px] text-[var(--text-secondary)]">
              {score >= 3
                ? 'Solid mastery verified. Your live CGPA trajectory has been updated.'
                : 'Review the explanations above and retry to unlock a CGPA boost.'}
            </p>
          </div>
          {boosted && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--warning)]/35 bg-[var(--warning)]/12 px-3.5 py-1.5 font-mono text-[11.5px] font-medium text-[var(--warning)]">
              Live CGPA Boosted +0.15
            </span>
          )}
        </div>
      )}
    </article>
  );
}

/* -------------------- Sub-Card: Flip Flashcards -------------------- */
function FlashcardsCard({ subjectCode, topicCards, chapterCards, mode = 'local' }) {
  const [deckMode, setDeckMode] = useState('topic');
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [mastered, setMastered] = useState({ topic: new Set(), chapter: new Set() });

  const cards = deckMode === 'topic' ? topicCards : chapterCards;
  const safeIndex = index < cards.length ? index : 0;
  const currentCard = cards[safeIndex];
  const masteredSet = mastered[deckMode];
  const isCurrentMastered = masteredSet.has(safeIndex);

  function switchDeck(mode) {
    setDeckMode(mode);
    setIndex(0);
    setFlipped(false);
  }

  function handlePrev() {
    setFlipped(false);
    setIndex((i) => (i - 1 + cards.length) % cards.length);
  }

  function handleNext() {
    setFlipped(false);
    setIndex((i) => (i + 1) % cards.length);
  }

  function toggleMastered() {
    setMastered((prev) => {
      const next = new Set(prev[deckMode]);
      if (next.has(safeIndex)) next.delete(safeIndex);
      else next.add(safeIndex);
      return { ...prev, [deckMode]: next };
    });
  }

  return (
    <article className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-[var(--accent)]" />
          <h2 className="font-serif text-[19px] font-medium text-[var(--text-primary)]">
            <span className="font-mono text-[14px]">{subjectCode}</span> Active Recall Flashcards
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ModeBadge mode={mode} />
          <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5">
          <button
            type="button"
            onClick={() => switchDeck('topic')}
            className={`rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
              deckMode === 'topic'
                ? 'bg-[var(--accent)] text-white'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            5 Topic Cards
          </button>
          <button
            type="button"
            onClick={() => switchDeck('chapter')}
            className={`rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
              deckMode === 'chapter'
                ? 'bg-[var(--accent)] text-white'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            20 Chapter Cards
          </button>
          </div>
        </div>
      </div>

      {/* 3D Flip Card */}
      <div className="mt-4" style={{ perspective: '1200px' }}>
        <button
          type="button"
          onClick={() => setFlipped((f) => !f)}
          className="relative block h-[210px] w-full text-left focus:outline-none"
          style={{
            transformStyle: 'preserve-3d',
            transition: 'transform 0.5s cubic-bezier(0.22, 1, 0.36, 1)',
            transform: flipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
          }}
        >
          {/* Front Face */}
          <div
            className="absolute inset-0 flex flex-col justify-between rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-5"
            style={{ backfaceVisibility: 'hidden' }}
          >
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[10.5px] font-medium uppercase tracking-wider text-[var(--accent)]">
                Prompt
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                <RotateCw className="h-3 w-3" /> Click to flip
              </span>
            </div>
            <p className="text-center font-serif text-[21px] font-medium leading-snug text-[var(--text-primary)]">
              {currentCard?.front}
            </p>
            <div className="flex items-center justify-between font-mono text-[11px] text-[var(--text-muted)]">
              <span>{currentCard?.source}</span>
              <span>
                {safeIndex + 1} / {cards.length}
              </span>
            </div>
          </div>

          {/* Back Face */}
          <div
            className="absolute inset-0 flex flex-col justify-between rounded-xl border border-[var(--success)]/45 bg-[var(--bg-card)] p-5"
            style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}
          >
            <div className="flex items-center justify-between">
              <span className="rounded-full bg-[var(--success)]/12 px-2.5 py-0.5 text-[10.5px] font-medium uppercase tracking-wider text-[var(--success)]">
                Answer / Formula
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                <RotateCw className="h-3 w-3" /> Click to flip back
              </span>
            </div>
            <p className="text-center font-mono text-[13.5px] font-medium leading-relaxed text-[var(--text-primary)]">
              {currentCard?.back}
            </p>
            <div className="flex items-center justify-between font-mono text-[11px] text-[var(--text-muted)]">
              <span>{currentCard?.source}</span>
              <span>
                {safeIndex + 1} / {cards.length}
              </span>
            </div>
          </div>
        </button>
      </div>

      {/* Controls */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePrev}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Prev
          </button>
          <span className="min-w-[54px] text-center font-mono text-[12px] font-medium text-[var(--text-secondary)]">
            {safeIndex + 1} / {cards.length}
          </span>
          <button
            type="button"
            onClick={handleNext}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="font-mono text-[11.5px] text-[var(--text-muted)]">
            Mastered: <span className="font-medium text-[var(--success)]">{masteredSet.size}</span>{' '}
            / {cards.length}
          </span>
          <button
            type="button"
            onClick={toggleMastered}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[12px] font-medium transition-colors ${
              isCurrentMastered
                ? 'border-[var(--success)]/45 bg-[var(--success)]/12 text-[var(--success)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--success)]/40 hover:text-[var(--success)]'
            }`}
          >
            <Check className="h-3.5 w-3.5" />
            {isCurrentMastered ? 'Mastered ✓' : 'Mark Mastered'}
          </button>
        </div>
      </div>
    </article>
  );
}

/* -------------------- Sub-Card: Exam Cheat Sheet -------------------- */
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeFilename(title) {
  const slug = String(title || 'exam')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return slug || 'exam';
}

function buildCheatSheetMarkdown(sheet) {
  const formulas = (sheet.formulas || []).map((f) => {
    const notePart = f.note ? ` — *${f.note}*` : '';
    return `- **${f.label}:** \`${f.expr}\`${notePart}`;
  });
  const definitions = (sheet.definitions || []).map((d) => `- ${d}`);
  const mistakes = (sheet.mistakes || []).map((m) => `- ${m}`);

  return [
    `# ${sheet.title}`,
    '',
    '## Key Formulas',
    ...(formulas.length ? formulas : ['- No formulas listed.']),
    '',
    '## Key Definitions',
    ...(definitions.length ? definitions : ['- No definitions listed.']),
    '',
    '## Common Exam Mistakes',
    ...(mistakes.length ? mistakes : ['- No common mistakes listed.']),
    '',
    '---',
    '',
    'Generated by PEC-SAARTHI',
    '',
  ].join('\n');
}

function buildPrintableCheatSheetHtml(sheet) {
  const formulaCards = (sheet.formulas || [])
    .map(
      (f) => `
        <div class="formula-card">
          <div class="formula-head">
            <span class="formula-label">${escapeHtml(f.label)}</span>
            ${f.note ? `<span class="formula-note">${escapeHtml(f.note)}</span>` : ''}
          </div>
          <div class="formula-expr">${escapeHtml(f.expr)}</div>
        </div>`
    )
    .join('');

  const defItems = (sheet.definitions || [])
    .map((d) => `<li>${escapeHtml(d)}</li>`)
    .join('');

  const mistakeItems = (sheet.mistakes || [])
    .map((m) => `<li>${escapeHtml(m)}</li>`)
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(sheet.title)} — PEC-SAARTHI</title>
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #FFFFFF;
      color: #191918;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .sheet { max-width: 100%; }
    .header {
      border-bottom: 2px solid #C2410C;
      padding-bottom: 10px;
      margin-bottom: 18px;
    }
    .kicker {
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: #C2410C;
      margin: 0 0 6px;
    }
    h1 {
      font-family: Georgia, "Times New Roman", serif;
      font-size: 24px;
      font-weight: 600;
      line-height: 1.2;
      margin: 0;
      color: #191918;
    }
    h2 {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: #C2410C;
      margin: 18px 0 10px;
      padding-bottom: 4px;
      border-bottom: 1px solid #E5E2D9;
    }
    .formula-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
    }
    .formula-card {
      border: 1px solid #D6D2C7;
      border-radius: 8px;
      padding: 10px 12px;
      background: #FAF9F6;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .formula-head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 8px;
      margin-bottom: 5px;
    }
    .formula-label {
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: #C2410C;
    }
    .formula-note {
      font-size: 9.5px;
      color: #57554F;
      text-align: right;
    }
    .formula-expr {
      font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 12px;
      font-weight: 600;
      line-height: 1.45;
      color: #191918;
      word-break: break-word;
    }
    .two-col {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 14px;
      margin-top: 6px;
    }
    .panel {
      border: 1px solid #D6D2C7;
      border-radius: 8px;
      padding: 12px 14px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .panel.warn {
      border-color: #E7C9B8;
      background: #FDF8F5;
    }
    .panel-title {
      font-size: 10.5px;
      font-weight: 700;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      margin: 0 0 8px;
      color: #15803D;
    }
    .panel.warn .panel-title {
      color: #C2410C;
    }
    ul {
      margin: 0;
      padding-left: 16px;
      font-size: 11.5px;
      line-height: 1.55;
      color: #191918;
    }
    li + li { margin-top: 5px; }
    .footer {
      margin-top: 22px;
      padding-top: 8px;
      border-top: 1px solid #E5E2D9;
      font-size: 10px;
      color: #57554F;
      display: flex;
      justify-content: space-between;
    }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <p class="kicker">PEC-SAARTHI &bull; EXAM CHEAT SHEET</p>
      <h1>${escapeHtml(sheet.title)}</h1>
    </div>

    <h2>Key Formulas</h2>
    <div class="formula-grid">${formulaCards}</div>

    <div class="two-col">
      <div class="panel">
        <p class="panel-title">Key Definitions</p>
        <ul>${defItems}</ul>
      </div>
      <div class="panel warn">
        <p class="panel-title">Common Exam Mistakes</p>
        <ul>${mistakeItems}</ul>
      </div>
    </div>

    <div class="footer">
      <span>Generated by PEC-SAARTHI</span>
      <span>Punjab Engineering College &bull; Exam Revision Sheet</span>
    </div>
  </div>
</body>
</html>`;
}

function CheatSheetCard({ sheet, mode = 'local' }) {
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef(null);
  const printCleanupRef = useRef(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      if (printCleanupRef.current) {
        printCleanupRef.current();
        printCleanupRef.current = null;
      }
    };
  }, []);

  async function handleCopy() {
    const text = [
      sheet.title,
      '',
      'FORMULAS:',
      ...sheet.formulas.map((f) => `- ${f.label}: ${f.expr} (${f.note})`),
      '',
      'KEY DEFINITIONS:',
      ...sheet.definitions.map((d) => `- ${d}`),
      '',
      'COMMON MISTAKES:',
      ...sheet.mistakes.map((m) => `- ${m}`),
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Ignore clipboard restriction
    }
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 1800);
  }

  function handleDownloadMd() {
    const markdown = buildCheatSheetMarkdown(sheet);
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${sanitizeFilename(sheet.title)}-cheat-sheet.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function handlePrintPdf() {
    if (printCleanupRef.current) {
      printCleanupRef.current();
      printCleanupRef.current = null;
    }

    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    let removed = false;
    let fallbackTimer = null;

    const cleanup = () => {
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      if (!removed) {
        removed = true;
        iframe.remove();
      }
      if (printCleanupRef.current === cleanup) {
        printCleanupRef.current = null;
      }
    };
    printCleanupRef.current = cleanup;

    const win = iframe.contentWindow;
    const doc = iframe.contentDocument || win?.document;
    if (!win || !doc) {
      cleanup();
      return;
    }

    doc.open();
    doc.write(buildPrintableCheatSheetHtml(sheet));
    doc.close();

    win.addEventListener('afterprint', cleanup, { once: true });
    fallbackTimer = setTimeout(cleanup, 60000);

    requestAnimationFrame(() => {
      setTimeout(() => {
        try {
          win.focus();
          win.print();
        } catch {
          cleanup();
        }
      }, 60);
    });
  }

  return (
    <article className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-[var(--warning)]" />
          <h2 className="font-serif text-[19px] font-medium text-[var(--text-primary)]">
            {sheet.title}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ModeBadge mode={mode} />
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-[var(--success)]" />
                Copied!
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleDownloadMd}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <Download className="h-3.5 w-3.5" />
            Download .md
          </button>
          <button
            type="button"
            onClick={handlePrintPdf}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--accent)] transition-colors hover:border-[var(--accent)]/60"
          >
            <Printer className="h-3.5 w-3.5" />
            Print / PDF
          </button>
        </div>
      </div>

      {/* Formula Grid */}
      <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {sheet.formulas.map((f, i) => (
          <div
            key={i}
            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/70 p-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                {f.label}
              </span>
              <span className="text-[10.5px] text-[var(--text-muted)]">{f.note}</span>
            </div>
            <p className="mt-1.5 font-mono text-[12.5px] font-medium text-[var(--text-primary)]">
              {f.expr}
            </p>
          </div>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/55 p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--success)]">
            Key Definitions
          </p>
          <ul className="mt-2 space-y-1.5 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
            {sheet.definitions.map((d, i) => (
              <li key={i} className="flex items-start gap-1.5">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--success)]" />
                <span>{d}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-xl border border-[var(--warning)]/25 bg-[var(--warning)]/6 p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--warning)]">
            Common Exam Mistakes
          </p>
          <ul className="mt-2 space-y-1.5 text-[12.5px] leading-relaxed text-[var(--text-primary)]">
            {sheet.mistakes.map((m, i) => (
              <li key={i} className="flex items-start gap-1.5">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--warning)]" />
                <span>{m}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </article>
  );
}

const MAX_PERSISTED_STREAM = 24;
const HANDLED_REQ_KEY = 'pec_saarthi_handled_study_req';

const SUBJECT_STARTERS = {
  'ES-2305': [
    '2024 End-Term flip-flop & full adder PYQs',
    'Compare BJT vs MOSFET',
    'Derive Op-Amp integrator',
    '8086 memory segmentation',
  ],
  'PH-101': [
    'Derive displacement current',
    '2024 End-Term Compton scattering PYQ',
    '1D infinite potential well',
    'Optical fiber acceptance angle & NA',
  ],
  'MA-101': [
    '2024 End-Term Taylor & power series PYQs',
    'Lagrange multipliers steps',
    'Polar double integrals',
    'Cayley-Hamilton inverse method',
  ],
  'CS-101': [
    '2024 End-Term binary search PYQ',
    'Python shallow copy vs .copy()',
    'Tkinter pack vs grid vs place',
    'Recursion & file handling in Python',
  ],
};

function getChatStorageKey(code) {
  return `pec_saarthi_chat_${(code || 'PH-101').trim().toUpperCase()}`;
}

function sanitizeStreamForStorage(items) {
  return (Array.isArray(items) ? items : [])
    .filter((item) => item && item.id !== 'init-explanation')
    .slice(-MAX_PERSISTED_STREAM)
    .map((item) => {
      const { isNew: _dropNew, ...rest } = item;
      if (!rest.photo) return rest;
      const { previewUrl: _strip, ...photoMeta } = rest.photo;
      return { ...rest, photo: photoMeta };
    });
}

function loadPersistedStream(code) {
  try {
    const raw = window.localStorage.getItem(getChatStorageKey(code));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed
          .filter((item) => item && item.id !== 'init-explanation')
          .slice(-MAX_PERSISTED_STREAM);
      }
    }
  } catch {
    // Fall back cleanly if localStorage is unavailable or corrupt
  }
  return [];
}

function savePersistedStream(code, items) {
  try {
    const cleaned = sanitizeStreamForStorage(items);
    if (cleaned.length === 0) {
      window.localStorage.removeItem(getChatStorageKey(code));
      return;
    }
    window.localStorage.setItem(getChatStorageKey(code), JSON.stringify(cleaned));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

function getLastHandledRequestId() {
  try {
    return window.sessionStorage.getItem(HANDLED_REQ_KEY) || '';
  } catch {
    return '';
  }
}

function markHandledRequestId(reqId) {
  try {
    window.sessionStorage.setItem(HANDLED_REQ_KEY, String(reqId));
  } catch {
    // Ignore sessionStorage errors
  }
}

/* ==================== Main AIStudyRoom View ==================== */
export default function AIStudyRoom() {
  const {
    profile,
    subjects,
    personalFiles,
    activeStudyContext,
    openStudyTopic,
    setExamRadarOpen,
    setActiveView,
    addPersonalFile,
    boostCgpa,
  } = useApp();

  const activeSubjectCode = (activeStudyContext.subjectCode || 'PH-101').trim().toUpperCase();
  const activeSubjectObj = subjects.find((s) => s.code.toUpperCase() === activeSubjectCode);
  const enrolledSubjectCodes = subjects.map((s) => s.code);
  const [prompt, setPrompt] = useState('');
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [attachedPhoto, setAttachedPhoto] = useState(null);
  const [attachedFile, setAttachedFile] = useState(null);
  const [composerHint, setComposerHint] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [voiceLang, setVoiceLang] = useState('en-IN'); // 'en-IN' (Hinglish) | 'hi-IN' (Hindi)
  const [interimTranscript, setInterimTranscript] = useState('');
  const [thinking, setThinking] = useState(false);
  const {
    supported: speechSupported,
    speakingId,
    toggleSpeak,
    stopSpeaking,
  } = useSpeechOutput();
  const [backendDocs, setBackendDocs] = useState(null);
  const [stream, setStream] = useState(() => loadPersistedStream(activeSubjectCode));

  const streamRef = useRef(stream);
  streamRef.current = stream;
  const animatedIdsRef = useRef(new Set());
  const streamSubjectRef = useRef(activeSubjectCode);
  const handledReqRef = useRef(getLastHandledRequestId());
  const sourcesRef = useRef(null);
  const attachMenuRef = useRef(null);
  const photoInputRef = useRef(null);
  const studyFileInputRef = useRef(null);
  const recognitionRef = useRef(null);
  const voiceBaseTextRef = useRef('');
  const hintTimerRef = useRef(null);
  const endRef = useRef(null);

  const pack = getStudyPack(activeSubjectCode);
  const activePacks = subjects.filter((s) => s.pecPackActive);
  const activeFiles = personalFiles.filter((f) => f.active);
  const activeBackendOfficialDocs = Array.isArray(backendDocs)
    ? backendDocs.filter((d) => d.sourceType === 'pec_official' && d.active)
    : [];
  const starterPrompts =
    SUBJECT_STARTERS[activeSubjectCode] || [
      `Key concepts & overview of ${activeSubjectObj?.name || activeSubjectCode}`,
      `Most important exam questions in ${activeSubjectCode}`,
      `Explain core formulas for ${activeSubjectObj?.name || activeSubjectCode}`,
      `Give me a quick 5-minute revision summary`,
    ];
  const sourcePillLabel = Array.isArray(backendDocs)
    ? `${activeBackendOfficialDocs.length} PEC Official + ${activeFiles.length} upload${activeFiles.length === 1 ? '' : 's'}`
    : `PEC Official Corpus + ${activeFiles.length} upload${activeFiles.length === 1 ? '' : 's'}`;

  useEffect(() => {
    let active = true;
    fetchDocuments()
      .then((docs) => {
        if (active && Array.isArray(docs)) {
          setBackendDocs(docs);
        }
      })
      .catch(() => {
        if (active) setBackendDocs(null);
      });
    return () => {
      active = false;
    };
  }, [personalFiles.length, activeFiles.length]);

  useEffect(() => {
    if (!sourcesOpen) return;
    function onDocClick(e) {
      if (sourcesRef.current && !sourcesRef.current.contains(e.target)) {
        setSourcesOpen(false);
      }
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [sourcesOpen]);

  useEffect(() => {
    if (!attachMenuOpen) return;
    function onDocClick(e) {
      if (attachMenuRef.current && !attachMenuRef.current.contains(e.target)) {
        setAttachMenuOpen(false);
      }
    }
    function onKeyDown(e) {
      if (e.key === 'Escape') setAttachMenuOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [attachMenuOpen]);

  useEffect(() => {
    return () => {
      if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
      if (recognitionRef.current) {
        try {
          recognitionRef.current.onresult = null;
          recognitionRef.current.onerror = null;
          recognitionRef.current.onend = null;
          recognitionRef.current.stop();
        } catch {
          // Ignore stop errors during unmount
        }
        recognitionRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    savePersistedStream(streamSubjectRef.current, stream);
  }, [stream]);

  useEffect(() => {
    if (stream.length > 0 || thinking) {
      endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [stream.length, thinking]);

  function handleSubjectChange(e) {
    stopSpeaking();
    const nextCode = e.target.value;
    const nextSubject = subjects.find((s) => s.code === nextCode);
    const nextHasPack = Object.prototype.hasOwnProperty.call(PEC_STUDY_DATA, nextCode);
    const nextTopic =
      nextSubject?.name ||
      (nextHasPack ? PEC_STUDY_DATA[nextCode].explanation.title : nextCode);
    openStudyTopic(nextCode, nextTopic, { autoSend: false });
  }

  function handleClearChat() {
    stopSpeaking();
    try {
      window.localStorage.removeItem(getChatStorageKey(activeSubjectCode));
    } catch {
      // Ignore storage removal errors
    }
    setThinking(false);
    streamRef.current = [];
    setStream([]);
  }

  function showComposerHint(msg) {
    setComposerHint(msg);
    if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    hintTimerRef.current = setTimeout(() => setComposerHint(''), 3500);
  }

  function stopVoiceListening() {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore if already stopped
      }
    }
    setIsListening(false);
    setInterimTranscript('');
  }

  function handleToggleVoiceLang() {
    if (isListening) {
      stopVoiceListening();
    }
    setVoiceLang((prev) => (prev === 'en-IN' ? 'hi-IN' : 'en-IN'));
  }

  function handleToggleVoice() {
    if (isListening) {
      stopVoiceListening();
      return;
    }

    const SpeechRec =
      typeof window !== 'undefined' &&
      (window.SpeechRecognition || window.webkitSpeechRecognition);

    if (!SpeechRec) {
      showComposerHint('Voice typing works in Chrome / Edge');
      return;
    }

    try {
      stopSpeaking();
      const recognition = new SpeechRec();
      recognition.lang = voiceLang;
      recognition.interimResults = true;
      recognition.continuous = false;

      voiceBaseTextRef.current = prompt.trim() ? `${prompt.trim()} ` : '';
      setInterimTranscript('');

      recognition.onresult = (event) => {
        let finalText = '';
        let interimText = '';
        for (let i = 0; i < event.results.length; i += 1) {
          const piece = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            finalText += piece;
          } else {
            interimText += piece;
          }
        }
        setInterimTranscript(interimText.trim());
        setPrompt(`${voiceBaseTextRef.current}${finalText}${interimText}`);
      };

      recognition.onerror = (event) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          showComposerHint('Microphone permission denied');
        }
        setIsListening(false);
        setInterimTranscript('');
      };

      recognition.onend = () => {
        setIsListening(false);
        setInterimTranscript('');
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      recognition.start();
      setComposerHint('');
      setIsListening(true);
    } catch {
      setIsListening(false);
      setInterimTranscript('');
      showComposerHint('Voice typing works in Chrome / Edge');
    }
  }

  function handlePhotoSelected(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.size > MAX_PHOTO_BYTES) {
      showComposerHint('Photo must be 5 MB or smaller.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setAttachedPhoto({
        file, // Raw File object ready for FastAPI + Gemini multimodal FormData POST
        name: file.name,
        size: formatBytes(file.size),
        previewUrl: typeof reader.result === 'string' ? reader.result : '',
      });
      setAttachMenuOpen(false);
      setComposerHint('');
    };
    reader.readAsDataURL(file);
  }

  function handleStudyFileSelected(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const savedFile = addPersonalFile(
      {
        id: `file-${Date.now()}`,
        name: file.name,
        pages: estimatePages(file.size),
        subjectCode: activeStudyContext.subjectCode || 'PH-101',
        size: formatBytes(file.size),
      },
      file
    );

    setAttachedFile(savedFile);
    setAttachMenuOpen(false);
    setComposerHint('');
  }

  const appendExplanation = useCallback(
    async (text, options = {}) => {
      const {
        photo = null,
        file = null,
        subjectCodeOverride = null,
        baseStream = null,
      } = options;
      const trimmed =
        (text || '').trim() ||
        (photo ? 'Solve this uploaded question step-by-step' : '') ||
        (file ? `Summarize key exam points from ${file.name}` : '');
      if (!trimmed) return;

      const code = (subjectCodeOverride || activeSubjectCode || 'PH-101').trim().toUpperCase();
      const activeNames = [
        ...(file ? [file.name] : []),
        ...activeFiles.map((f) => f.name).filter((n) => n !== file?.name),
      ];

      // Include only real user turns and live Gemini replies in conversation memory
      const historySource = Array.isArray(baseStream) ? baseStream : streamRef.current;
      const recentHistory = historySource
        .filter(
          (item) =>
            item &&
            item.id !== 'init-explanation' &&
            (item.kind === 'user' ||
              ((item.kind === 'chat' || item.kind === 'explanation') && item.mode === 'live'))
        )
        .slice(-12)
        .map((item) => {
          if (item.kind === 'user') return { role: 'user', content: item.text || '' };
          if (item.kind === 'chat') return { role: 'assistant', content: item.text || '' };
          const headings = Array.isArray(item.data?.sections)
            ? item.data.sections.map((s) => s?.heading).filter(Boolean).join(', ')
            : '';
          return {
            role: 'assistant',
            content: [
              item.data?.title ? `${item.data.title}:` : '',
              item.data?.summary || '',
              headings ? `Sections: ${headings}` : '',
            ]
              .filter(Boolean)
              .join(' ')
              .trim(),
          };
        });

      const userItem = {
        id: `u-${Date.now()}`,
        kind: 'user',
        text: trimmed,
        photo: photo
          ? { name: photo.name, size: photo.size, previewUrl: photo.previewUrl }
          : null,
        file: file ? { name: file.name, subjectCode: file.subjectCode, size: file.size } : null,
      };

      const nextBase = Array.isArray(baseStream) ? [...baseStream, userItem] : [...streamRef.current, userItem];
      streamRef.current = nextBase;
      setStream(nextBase);
      setPrompt('');
      setAttachedPhoto(null);
      setAttachedFile(null);
      if (isListening) stopVoiceListening();
      setThinking(true);

      try {
        const res = await aiExplain({
          subjectCode: code,
          topic: trimmed,
          query: trimmed,
          imageFile: photo?.file || null,
          history: recentHistory,
          studentYear: `${profile.year || '1st Year'} (${profile.semester || getDefaultSemesterForYear(profile.year || '1st Year')})`,
          studentBranch: profile.branch || 'CSE',
          enrolledSubjects: enrolledSubjectCodes,
        });

        if (
          res &&
          !photo &&
          (res.responseType === 'chat' || (res.replyText && (!Array.isArray(res.sections) || res.sections.length === 0)))
        ) {
          const isLive = res.mode === 'live';
          const replyItem = {
            id: `chat-${Date.now()}`,
            kind: 'chat',
            text: res.replyText || res.summary || 'How can I help with your study session?',
            inUploadedSources: res.inUploadedSources !== false,
            sourcesUsed: Array.isArray(res.sourcesUsed) ? res.sourcesUsed : [],
            suggestedSubjectCode: res.suggestedSubjectCode || '',
            originQuery: trimmed,
            mode: isLive ? 'live' : 'local',
            isNew: isLive,
          };
          setStream((prev) => {
            const next = [...prev, replyItem];
            streamRef.current = next;
            return next;
          });
          setThinking(false);
          return;
        }

        if (res && Array.isArray(res.sections) && res.sections.length > 0) {
          const isLive = res.mode === 'live';
          const expItem = {
            id: `e-${Date.now()}`,
            kind: 'explanation',
            subjectCode: code,
            data: res,
            suggestedSubjectCode: res.suggestedSubjectCode || '',
            originQuery: trimmed,
            mode: isLive ? 'live' : 'local',
            isNew: isLive,
          };
          setStream((prev) => {
            const next = [...prev, expItem];
            streamRef.current = next;
            return next;
          });
          setThinking(false);
          return;
        }
        throw new Error('Empty AI explanation');
      } catch {
        // Seamless local fallback if backend is offline or unreachable
        const isGreeting =
          !photo &&
          /^\s*(hi+|hello+|hey+|helo+|hola|namaste|sup|yo+|thanks?|thank you|ok+|cool|nice|who are you|what should i study|help me plan)\s*[!?.]*\s*$/i.test(
            trimmed
          );

        if (isGreeting) {
          const greetItem = {
            id: `chat-${Date.now()}`,
            kind: 'chat',
            text: `Hey! I'm ready to help with ${code}. Ask me to explain any topic, derive an equation, solve a numerical, or drop a photo of a question — or use the quick buttons below for PYQs, a 5-Q quiz, flashcards, or a cheat sheet.`,
            mode: 'local',
          };
          setStream((prev) => {
            const next = [...prev, greetItem];
            streamRef.current = next;
            return next;
          });
          setThinking(false);
          return;
        }

        const hasCodePack = Object.prototype.hasOwnProperty.call(PEC_STUDY_DATA, code);
        if (!hasCodePack) {
          const offlineItem = {
            id: `chat-${Date.now()}`,
            kind: 'chat',
            text: `Backend is offline — start the FastAPI server for live Gemini answers${
              photo ? ' and photo doubt solving' : ''
            } in ${code}, or upload your notes in Sources & Files.`,
            mode: 'local',
          };
          setStream((prev) => {
            const next = [...prev, offlineItem];
            streamRef.current = next;
            return next;
          });
          setThinking(false);
          return;
        }

        const baseExplanation = generateExplanationForQuery(code, trimmed, activeNames);
        const responseData = photo
          ? {
              ...baseExplanation,
              title: `Photo Doubt Solution: ${photo.name}`,
              summary: `Analyzed uploaded image "${photo.name}" (${photo.size}) against your ${code} PEC syllabus pack. ${baseExplanation.summary}`,
              sections: [
                {
                  heading: '1. Uploaded Image Received',
                  body: `Question prompt: "${trimmed}". Start the FastAPI backend with GEMINI_API_KEY for live Gemini Vision solving.`,
                  citation: `${photo.name} • Image`,
                },
                ...baseExplanation.sections.map((sec, idx) => ({
                  ...sec,
                  heading: sec.heading.replace(/^\d+\.\s*/, `${idx + 2}. `),
                })),
              ],
            }
          : baseExplanation;

        const fallbackItem = {
          id: `e-${Date.now()}`,
          kind: 'explanation',
          subjectCode: code,
          data: responseData,
          mode: 'local',
        };
        setStream((prev) => {
          const next = [...prev, fallbackItem];
          streamRef.current = next;
          return next;
        });
        setThinking(false);
      }
    },
    [activeSubjectCode, activeFiles, isListening, profile.year, profile.semester, profile.branch, subjects]
  );

  // Sync subject changes cleanly and auto-send live when launched with a fresh requestId
  // (e.g., Dashboard Quick Ask, PYQ Bank "Solve with AI", Exam Radar "Solve in AI Room")
  useEffect(() => {
    let workingStream = streamRef.current;

    if (activeSubjectCode !== streamSubjectRef.current) {
      streamSubjectRef.current = activeSubjectCode;
      workingStream = loadPersistedStream(activeSubjectCode);
      streamRef.current = workingStream;
      setThinking(false);
      setStream(workingStream);
    }

    const reqId = activeStudyContext.requestId;
    if (
      reqId &&
      activeStudyContext.autoSend &&
      activeStudyContext.topic &&
      String(reqId) !== handledReqRef.current
    ) {
      handledReqRef.current = String(reqId);
      markHandledRequestId(reqId);
      appendExplanation(activeStudyContext.topic, {
        subjectCodeOverride: activeSubjectCode,
        baseStream: workingStream,
      });
    }
  }, [activeSubjectCode, activeStudyContext.topic, activeStudyContext.requestId, activeStudyContext.autoSend, appendExplanation]);

  function handleSubmit(e) {
    e.preventDefault();
    if (thinking) return;
    appendExplanation(prompt, { photo: attachedPhoto, file: attachedFile });
  }

  function handleShowPyqs() {
    setExamRadarOpen(true);
    window.dispatchEvent(new CustomEvent('saarthi:radar-tab', { detail: 'pyqs' }));
  }

  async function handleSpawnQuiz() {
    if (thinking) return;
    setThinking(true);
    const hasStudyPack = Object.prototype.hasOwnProperty.call(PEC_STUDY_DATA, activeSubjectCode);
    const activeName = activeSubjectObj?.name || (hasStudyPack ? pack.name : activeSubjectCode);
    try {
      const res = await aiQuiz({
        subjectCode: activeSubjectCode,
        topic: activeStudyContext.topic || activeName,
        count: 5,
        studentYear: `${profile.year || '1st Year'} (${profile.semester || getDefaultSemesterForYear(profile.year || '1st Year')})`,
        studentBranch: profile.branch || 'CSE',
      });
      if (res && Array.isArray(res.questions) && res.questions.length > 0) {
        setStream((prev) => [
          ...prev,
          {
            id: `q-${Date.now()}`,
            kind: 'quiz',
            subjectCode: activeSubjectCode,
            quiz: res.questions,
            mode: res.mode === 'live' ? 'live' : 'local',
          },
        ]);
        return;
      }
      throw new Error('Fallback');
    } catch {
      if (!hasStudyPack) {
        setStream((prev) => [
          ...prev,
          {
            id: `chat-${Date.now()}`,
            kind: 'chat',
            text: `Backend is offline — start the FastAPI server to generate a live ${activeSubjectCode} quiz, or upload PDFs in Sources & Files.`,
            mode: 'local',
          },
        ]);
      } else {
        setStream((prev) => [
          ...prev,
          {
            id: `q-${Date.now()}`,
            kind: 'quiz',
            subjectCode: activeSubjectCode,
            quiz: pack.quiz,
            mode: 'local',
          },
        ]);
      }
    } finally {
      setThinking(false);
    }
  }

  async function handleSpawnFlashcards() {
    if (thinking) return;
    setThinking(true);
    const hasStudyPack = Object.prototype.hasOwnProperty.call(PEC_STUDY_DATA, activeSubjectCode);
    const activeName = activeSubjectObj?.name || (hasStudyPack ? pack.name : activeSubjectCode);
    try {
      const topic = activeStudyContext.topic || activeName;
      const [topicRes, chapterRes] = await Promise.all([
        aiFlashcards({
          subjectCode: activeSubjectCode,
          topic,
          count: 5,
          studentYear: `${profile.year || '1st Year'} (${profile.semester || getDefaultSemesterForYear(profile.year || '1st Year')})`,
          studentBranch: profile.branch || 'CSE',
        }),
        aiFlashcards({
          subjectCode: activeSubjectCode,
          topic: `${activeName} full chapter`,
          count: 20,
          studentYear: `${profile.year || '1st Year'} (${profile.semester || getDefaultSemesterForYear(profile.year || '1st Year')})`,
          studentBranch: profile.branch || 'CSE',
        }),
      ]);
      const isLive = topicRes?.mode === 'live' || chapterRes?.mode === 'live';
      const hasTopicCards = Array.isArray(topicRes?.cards) && topicRes.cards.length > 0;
      const hasChapterCards = Array.isArray(chapterRes?.cards) && chapterRes.cards.length > 0;
      if (!hasStudyPack && !hasTopicCards && !hasChapterCards) {
        throw new Error('No flashcards returned');
      }
      const resolvedTopicCards = hasTopicCards
        ? topicRes.cards
        : hasStudyPack
          ? pack.topicFlashcards
          : chapterRes.cards;
      const resolvedChapterCards = hasChapterCards
        ? chapterRes.cards
        : hasStudyPack
          ? pack.chapterFlashcards
          : topicRes.cards;
      setStream((prev) => [
        ...prev,
        {
          id: `f-${Date.now()}`,
          kind: 'flashcards',
          subjectCode: activeSubjectCode,
          topicCards: resolvedTopicCards,
          chapterCards: resolvedChapterCards,
          mode: isLive ? 'live' : 'local',
        },
      ]);
    } catch {
      if (!hasStudyPack) {
        setStream((prev) => [
          ...prev,
          {
            id: `chat-${Date.now()}`,
            kind: 'chat',
            text: `Backend is offline — start the FastAPI server to generate live ${activeSubjectCode} flashcards, or upload PDFs in Sources & Files.`,
            mode: 'local',
          },
        ]);
      } else {
        setStream((prev) => [
          ...prev,
          {
            id: `f-${Date.now()}`,
            kind: 'flashcards',
            subjectCode: activeSubjectCode,
            topicCards: pack.topicFlashcards,
            chapterCards: pack.chapterFlashcards,
            mode: 'local',
          },
        ]);
      }
    } finally {
      setThinking(false);
    }
  }

  async function handleSpawnCheatSheet() {
    if (thinking) return;
    setThinking(true);
    const hasStudyPack = Object.prototype.hasOwnProperty.call(PEC_STUDY_DATA, activeSubjectCode);
    const activeName = activeSubjectObj?.name || (hasStudyPack ? pack.name : activeSubjectCode);
    try {
      const res = await aiCheatSheet({
        subjectCode: activeSubjectCode,
        topic: activeStudyContext.topic || activeName,
        studentYear: `${profile.year || '1st Year'} (${profile.semester || getDefaultSemesterForYear(profile.year || '1st Year')})`,
        studentBranch: profile.branch || 'CSE',
      });
      if (res && Array.isArray(res.formulas) && res.formulas.length > 0) {
        setStream((prev) => [
          ...prev,
          {
            id: `c-${Date.now()}`,
            kind: 'cheatsheet',
            sheet: normalizeCheatSheet(res),
            mode: res.mode === 'live' ? 'live' : 'local',
          },
        ]);
        return;
      }
      throw new Error('Fallback');
    } catch {
      if (!hasStudyPack) {
        setStream((prev) => [
          ...prev,
          {
            id: `chat-${Date.now()}`,
            kind: 'chat',
            text: `Backend is offline — start the FastAPI server to generate a live ${activeSubjectCode} cheat sheet, or upload PDFs in Sources & Files.`,
            mode: 'local',
          },
        ]);
      } else {
        setStream((prev) => [
          ...prev,
          {
            id: `c-${Date.now()}`,
            kind: 'cheatsheet',
            sheet: pack.cheatSheet,
            mode: 'local',
          },
        ]);
      }
    } finally {
      setThinking(false);
    }
  }

  function handleSpawnDiagram() {
    if (thinking) return;
    const topicLabel = activeStudyContext.topic || activeSubjectObj?.name || activeSubjectCode;
    appendExplanation(
      `Explain ${topicLabel} with a clear visual concept diagram (flowchart/cycle/hierarchy) and concise exam steps.`
    );
  }

  const handleQuizBoost = useCallback(
    (subjectCode) => {
      boostCgpa(0.15, `${subjectCode} Quiz Completed`, subjectCode);
    },
    [boostCgpa]
  );

  return (
    <div className="mx-auto flex min-h-[calc(100vh-104px)] w-full max-w-3xl flex-col">
      {/* Top Context Strip */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <div className="relative">
            <select
              value={activeStudyContext.subjectCode}
              onChange={handleSubjectChange}
              aria-label="Switch active subject"
              className="appearance-none rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] py-1.5 pl-3 pr-8 font-mono text-[12px] font-medium text-[var(--text-primary)] outline-none transition-colors hover:border-[var(--border-strong)] focus:border-[var(--accent)]"
            >
              {subjects.map((sub) => (
                <option key={sub.code} value={sub.code}>
                  {sub.code}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
          </div>

          <h1 className="truncate font-serif text-[19px] font-medium text-[var(--text-primary)]">
            {activeStudyContext.topic}
          </h1>
        </div>

        {/* Right Controls: Clear Chat + Source Transparency Pill */}
        <div className="flex flex-wrap items-center gap-2">
          {stream.length > 0 && (
            <button
              type="button"
              onClick={handleClearChat}
              title="Clear chat history for this subject"
              className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1.5 text-[11.5px] font-medium text-[var(--text-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              <Trash2 className="h-3 w-3" />
              <span>Clear Chat</span>
            </button>
          )}

          {/* Source Transparency Pill + Popover */}
          <div className="relative" ref={sourcesRef}>
          <button
            type="button"
            onClick={() => setSourcesOpen((o) => !o)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11.5px] font-medium transition-colors ${
              sourcesOpen
                ? 'border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Database className="h-3 w-3 text-[var(--accent)]" />
            <span>{sourcePillLabel}</span>
            <ChevronDown
              className={`h-3 w-3 text-[var(--text-muted)] transition-transform ${
                sourcesOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {sourcesOpen && (
            <div className="absolute right-0 z-30 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] shadow-[0_12px_32px_-8px_rgba(25,25,24,0.16)]">
              <div className="border-b border-[var(--border-subtle)] px-3.5 py-2.5">
                <p className="font-serif text-[14.5px] font-medium text-[var(--text-primary)]">
                  Active Grounding Sources
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Responses cite only enabled PEC corpus docs &amp; uploads.
                </p>
              </div>
              <div className="max-h-60 space-y-2 overflow-y-auto p-3">
                <div>
                  <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--warning)]">
                    PEC Official Corpus (
                    {Array.isArray(backendDocs) ? activeBackendOfficialDocs.length : activePacks.length}
                    )
                  </p>
                  <div className="space-y-1">
                    {Array.isArray(backendDocs)
                      ? activeBackendOfficialDocs.map((d) => (
                          <div
                            key={d.id}
                            className="flex items-center justify-between gap-2 rounded-lg bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[11.5px]"
                          >
                            <span className="truncate text-[var(--text-primary)]">
                              <span className="font-mono font-medium">{d.subjectCode}</span> •{' '}
                              {d.name}
                            </span>
                            <span className="shrink-0 font-mono text-[var(--text-muted)]">
                              {d.pages}p
                            </span>
                          </div>
                        ))
                      : activePacks.map((s) => (
                          <div
                            key={s.code}
                            className="flex items-center justify-between rounded-lg bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[11.5px]"
                          >
                            <span className="truncate text-[var(--text-primary)]">
                              <span className="font-mono font-medium">{s.code}</span> • {s.name}
                            </span>
                            <span className="shrink-0 font-mono text-[var(--success)]">
                              Active
                            </span>
                          </div>
                        ))}
                  </div>
                </div>

                <div>
                  <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                    Your Uploaded Notes ({activeFiles.length})
                  </p>
                  {activeFiles.length === 0 ? (
                    <p className="text-[11.5px] text-[var(--text-muted)]">
                      No personal files enabled.
                    </p>
                  ) : (
                    <div className="space-y-1">
                      {activeFiles.map((f) => (
                        <div
                          key={f.id}
                          className="flex items-center justify-between rounded-lg bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[11.5px]"
                        >
                          <span className="truncate font-mono text-[var(--text-primary)]">
                            {f.name}
                          </span>
                          <span className="shrink-0 font-mono text-[var(--success)]">
                            {f.pages}p
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-2">
                <button
                  type="button"
                  onClick={() => {
                    setSourcesOpen(false);
                    setActiveView('sources');
                  }}
                  className="flex w-full items-center justify-center gap-1 rounded-lg py-1.5 text-[12px] font-medium text-[var(--accent)] transition-colors hover:bg-[var(--bg-elevated)]"
                >
                  Manage Sources <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
          </div>
        </div>
      </div>

      {/* Main Scrollable Study Stream */}
      <div className="flex-1 space-y-5 pb-6">
        {stream.length === 0 && !thinking && (
          <div className="flex min-h-[340px] flex-col items-center justify-center px-4 py-12 text-center">
            <span className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1 font-mono text-[10.5px] font-medium uppercase tracking-wider text-[var(--accent)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
              {activeSubjectCode} • Live Gemini Tutor
            </span>
            <h2 className="font-serif text-[26px] font-medium leading-snug tracking-tight text-[var(--text-primary)] sm:text-[32px]">
              What are we mastering in{' '}
              <span className="font-mono text-[22px] sm:text-[26px]">{activeSubjectCode}</span> today?
            </h2>
            <p className="mt-2 max-w-md text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
              Grounded in your PEC Chandigarh syllabus, 2024–25 PYQs, and uploaded notes.
            </p>
            <div className="mt-6 flex max-w-xl flex-wrap items-center justify-center gap-2">
              {starterPrompts.map((starter) => (
                <button
                  key={starter}
                  type="button"
                  onClick={() => appendExplanation(starter)}
                  className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3.5 py-2 text-[12.5px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)]/45 hover:bg-[var(--accent-soft)] hover:text-[var(--text-primary)]"
                >
                  {starter}
                </button>
              ))}
            </div>
          </div>
        )}

        {stream.map((item) => {
          if (item.kind === 'user') {
            return (
              <div key={item.id} className="animate-fade-up flex justify-end">
                <div className="max-w-[85%] space-y-2 rounded-2xl rounded-br-sm border border-[var(--border-subtle)]/70 bg-[var(--bg-elevated)] px-4 py-2.5 text-[15px] leading-[1.55] text-[var(--text-primary)]">
                  {item.photo && (
                    <div className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)]">
                      {item.photo.previewUrl && (
                        <img
                          src={item.photo.previewUrl}
                          alt={item.photo.name}
                          className="max-h-56 w-full object-contain bg-[var(--bg-app)]"
                        />
                      )}
                      <div className="flex items-center gap-1.5 border-t border-[var(--border-subtle)] px-2.5 py-1.5 font-mono text-[11px] font-normal text-[var(--text-secondary)]">
                        <ImageIcon className="h-3 w-3 shrink-0 text-[var(--accent)]" />
                        <span className="truncate">{item.photo.name}</span>
                        <span className="text-[var(--text-muted)]">• {item.photo.size}</span>
                      </div>
                    </div>
                  )}
                  {item.file && (
                    <div className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 font-mono text-[11px] font-normal text-[var(--text-secondary)]">
                      <FileText className="h-3 w-3 shrink-0 text-[var(--accent)]" />
                      <span className="truncate">{item.file.name}</span>
                      <span className="text-[var(--text-muted)]">• {item.file.size}</span>
                    </div>
                  )}
                  <p>{item.text}</p>
                </div>
              </div>
            );
          }

          if (item.kind === 'chat') {
            const suggested = (item.suggestedSubjectCode || '').trim().toUpperCase();
            const showSwitch = Boolean(suggested && suggested !== activeSubjectCode);
            const switchPrompt = showSwitch
              ? {
                  suggestedCode: suggested,
                  subjectName:
                    subjects.find((s) => s.code === suggested)?.name ||
                    SUBJECT_NAME_FALLBACKS[suggested] ||
                    suggested,
                  onSwitch: () =>
                    openStudyTopic(suggested, item.originQuery || '', { autoSend: true }),
                }
              : null;
            const shouldAnimate = Boolean(item.isNew && !animatedIdsRef.current.has(item.id));
            return (
              <ChatReplyBubble
                key={item.id}
                text={item.text}
                inUploadedSources={item.inUploadedSources !== false}
                sources={item.sourcesUsed || []}
                mode={item.mode || 'local'}
                switchPrompt={switchPrompt}
                animate={shouldAnimate}
                onStreamComplete={() => animatedIdsRef.current.add(item.id)}
                speechSupported={speechSupported}
                isSpeaking={speakingId === item.id}
                onToggleSpeak={() => toggleSpeak(item.id, item.text)}
              />
            );
          }

          if (item.kind === 'explanation') {
            const suggested = (item.suggestedSubjectCode || '').trim().toUpperCase();
            const showSwitch = Boolean(suggested && suggested !== activeSubjectCode);
            const switchPrompt = showSwitch
              ? {
                  suggestedCode: suggested,
                  subjectName:
                    subjects.find((s) => s.code === suggested)?.name ||
                    SUBJECT_NAME_FALLBACKS[suggested] ||
                    suggested,
                  onSwitch: () =>
                    openStudyTopic(suggested, item.originQuery || '', { autoSend: true }),
                }
              : null;
            const shouldAnimate = Boolean(item.isNew && !animatedIdsRef.current.has(item.id));
            return (
              <ExplanationCard
                key={item.id}
                data={item.data}
                subjectCode={item.subjectCode}
                mode={item.mode || 'local'}
                switchPrompt={switchPrompt}
                animate={shouldAnimate}
                onStreamComplete={() => animatedIdsRef.current.add(item.id)}
                speechSupported={speechSupported}
                isSpeaking={speakingId === item.id}
                onToggleSpeak={() =>
                  toggleSpeak(item.id, buildExplanationSpeechText(item.data))
                }
              />
            );
          }

          if (item.kind === 'quiz') {
            return (
              <QuizCard
                key={item.id}
                subjectCode={item.subjectCode}
                quiz={item.quiz}
                mode={item.mode || 'local'}
                onCompleteBoost={handleQuizBoost}
              />
            );
          }

          if (item.kind === 'flashcards') {
            return (
              <FlashcardsCard
                key={item.id}
                subjectCode={item.subjectCode}
                topicCards={item.topicCards}
                chapterCards={item.chapterCards}
                mode={item.mode || 'local'}
              />
            );
          }

          if (item.kind === 'cheatsheet') {
            return (
              <CheatSheetCard
                key={item.id}
                sheet={item.sheet}
                mode={item.mode || 'local'}
              />
            );
          }

          return null;
        })}

        {/* Borderless Editorial Thinking State */}
        {thinking && (
          <div className="animate-fade-up flex max-w-[74ch] items-start gap-3.5 py-1">
            <div className="mt-0.5 shrink-0 animate-pulse">
              <SaarthiLogo size="xs" iconOnly />
            </div>
            <div className="min-w-0 flex-1 space-y-2.5 pt-0.5">
              <p className="text-[13px] font-medium text-[var(--text-muted)]">Thinking...</p>
              <div className="animate-shimmer h-3 w-2/3 rounded-md" />
              <div className="animate-shimmer h-2.5 w-11/12 rounded-md" />
              <div className="animate-shimmer h-2.5 w-3/4 rounded-md" />
            </div>
          </div>
        )}

        <div ref={endRef} />
      </div>

      {/* Bottom Sticky Action Bar & Prompt Input */}
      <div className="sticky bottom-0 -mx-2 bg-gradient-to-t from-[var(--bg-app)] via-[var(--bg-app)]/95 to-transparent px-2 pb-1 pt-4">
        <div className="mb-2.5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleShowPyqs}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--warning)]/35 bg-[var(--warning)]/10 px-3 py-1.5 text-[12px] font-medium text-[var(--warning)] transition-colors hover:bg-[var(--warning)]/18"
          >
            <FileText className="h-3.5 w-3.5" />
            Show PYQs
          </button>

          <button
            type="button"
            onClick={handleSpawnQuiz}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <ListChecks className="h-3.5 w-3.5 text-[var(--success)]" />
            5-Q Quiz
          </button>

          <button
            type="button"
            onClick={handleSpawnFlashcards}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <Layers className="h-3.5 w-3.5 text-[var(--accent)]" />
            Flashcards (5/20)
          </button>

          <button
            type="button"
            onClick={handleSpawnCheatSheet}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <BookOpen className="h-3.5 w-3.5 text-[var(--warning)]" />
            Cheat Sheet
          </button>

          <button
            type="button"
            onClick={handleSpawnDiagram}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-3 py-1.5 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <GitBranch className="h-3.5 w-3.5 text-[var(--accent)]" />
            Visual Diagram
          </button>
        </div>

        {/* Attachment Previews & Live Status Pills above Prompt Bar */}
        {(attachedPhoto || attachedFile || isListening || composerHint) && (
          <div className="mb-2 flex flex-wrap items-center gap-2">
            {attachedPhoto && (
              <div className="inline-flex max-w-full items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1.5 pr-2.5">
                {attachedPhoto.previewUrl && (
                  <img
                    src={attachedPhoto.previewUrl}
                    alt={attachedPhoto.name}
                    className="h-9 w-9 shrink-0 rounded-lg border border-[var(--border-subtle)] object-cover"
                  />
                )}
                <div className="min-w-0">
                  <p className="max-w-[180px] truncate font-mono text-[11.5px] font-medium text-[var(--text-primary)]">
                    {attachedPhoto.name}
                  </p>
                  <p className="font-mono text-[10px] text-[var(--text-muted)]">
                    Photo • {attachedPhoto.size}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAttachedPhoto(null)}
                  aria-label="Remove attached photo"
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {attachedFile && (
              <div className="inline-flex max-w-full items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-2">
                <FileText className="h-4 w-4 shrink-0 text-[var(--accent)]" />
                <div className="min-w-0">
                  <p className="max-w-[200px] truncate font-mono text-[11.5px] font-medium text-[var(--text-primary)]">
                    {attachedFile.name}
                  </p>
                  <p className="font-mono text-[10px] text-[var(--success)]">
                    Added to Sources • {attachedFile.size}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAttachedFile(null)}
                  aria-label="Dismiss attached file chip"
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {isListening && (
              <>
                <span className="inline-flex items-center gap-2 rounded-full border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-3 py-1 text-[11.5px] font-medium text-[var(--accent)]">
                  <SoundWaveBars />
                  Listening...
                </span>
                <button
                  type="button"
                  onClick={handleToggleVoiceLang}
                  title="Switch speech recognition language"
                  className="inline-flex items-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-card)] px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)]/40 hover:text-[var(--accent)]"
                >
                  {voiceLang === 'hi-IN' ? 'hi-IN (Hindi)' : 'en-IN (Hinglish)'}
                </button>
                {interimTranscript && (
                  <span className="max-w-[260px] truncate rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11.5px] italic text-[var(--text-secondary)]">
                    “{interimTranscript}”
                  </span>
                )}
              </>
            )}

            {composerHint && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1 text-[11.5px] font-medium text-[var(--text-secondary)]">
                <AlertCircle className="h-3 w-3 text-[var(--warning)]" />
                {composerHint}
              </span>
            )}
          </div>
        )}

        {/* Hidden File Inputs */}
        <input
          ref={photoInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={handlePhotoSelected}
        />
        <input
          ref={studyFileInputRef}
          type="file"
          accept=".pdf,.txt,.md,.pptx"
          className="hidden"
          onChange={handleStudyFileSelected}
        />

        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-1.5 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-card)] p-2 shadow-[0_2px_12px_-4px_rgba(25,25,24,0.08)] transition-colors focus-within:border-[var(--accent)]"
        >
          {/* Paperclip Popover Menu */}
          <div className="relative" ref={attachMenuRef}>
            <button
              type="button"
              onClick={() => setAttachMenuOpen((o) => !o)}
              aria-expanded={attachMenuOpen}
              title="Upload photo or study file"
              aria-label="Upload photo or study file"
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
                attachMenuOpen
                  ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Paperclip className="h-4 w-4" />
            </button>

            {attachMenuOpen && (
              <div className="absolute bottom-full left-0 z-40 mb-2 w-64 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-card)] p-1.5 shadow-[0_12px_32px_-8px_rgba(25,25,24,0.16)]">
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  className="flex w-full items-start gap-2.5 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-[var(--bg-elevated)]"
                >
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--accent)]">
                    <ImageIcon className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-[var(--text-primary)]">
                      Upload Photo
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Doubt, circuit, or numerical • JPG/PNG
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => studyFileInputRef.current?.click()}
                  className="flex w-full items-start gap-2.5 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-[var(--bg-elevated)]"
                >
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--accent)]">
                    <FileUp className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium text-[var(--text-primary)]">
                      Upload Study File
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      PDF, notes, or slides
                    </p>
                  </div>
                </button>
              </div>
            )}
          </div>

          {/* Live Voice Typing Button + Compact Language Pill (Web Speech API) */}
          <button
            type="button"
            onClick={handleToggleVoice}
            title={
              isListening
                ? 'Stop voice typing'
                : `Voice typing (${voiceLang === 'hi-IN' ? 'hi-IN Hindi' : 'en-IN Hinglish'})`
            }
            aria-label={isListening ? 'Stop voice typing' : 'Start voice typing'}
            aria-pressed={isListening}
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors ${
              isListening
                ? 'border border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent)]'
                : 'text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]'
            }`}
          >
            {isListening ? <SoundWaveBars /> : <Mic className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={handleToggleVoiceLang}
            title={
              voiceLang === 'hi-IN'
                ? 'Voice language: hi-IN (Hindi) — click for en-IN (Hinglish)'
                : 'Voice language: en-IN (Hinglish) — click for hi-IN (Hindi)'
            }
            aria-label={`Switch voice language (current: ${
              voiceLang === 'hi-IN' ? 'hi-IN Hindi' : 'en-IN Hinglish'
            })`}
            className="hidden shrink-0 items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/80 px-2 py-1 font-mono text-[10.5px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)]/40 hover:text-[var(--accent)] sm:inline-flex"
          >
            {voiceLang === 'hi-IN' ? 'hi-IN (Hindi)' : 'en-IN (Hinglish)'}
          </button>

          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder={
              attachedPhoto
                ? "Add a hint or press Ask AI to solve step-by-step..."
                : "Ask PEC-SAARTHI... e.g., 'Explain displacement current derivation'"
            }
            className="min-w-0 flex-1 bg-transparent px-1 text-[13.5px] text-[var(--text-primary)] placeholder-[var(--text-muted)] outline-none"
          />

          <button
            type="submit"
            disabled={(!prompt.trim() && !attachedPhoto && !attachedFile) || thinking}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 text-[13px] font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <Send className="h-3.5 w-3.5" />
            Ask AI
          </button>
        </form>
      </div>
    </div>
  );
}
