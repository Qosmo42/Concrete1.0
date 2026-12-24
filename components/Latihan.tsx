"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import AccessCodeForm from "@/components/AccessCodeForm";
import {
  ACCESS_ERROR_MESSAGE,
  accessHeaders,
  readStoredAccessCode,
  storeAccessCode,
} from "@/lib/accessClient";
import { containsKatakana, withRomaji } from "@/lib/japanese";
import { makeKanaQuestions, makeVocabQuestions } from "@/lib/quizData";
import type { Question, QuizMode } from "@/lib/quizTypes";

type Phase = "idle" | "loading" | "error" | "playing" | "result";

type AiState = {
  state: "checking" | "ready" | "off" | "unreachable" | "locked";
  model: string | null;
};

const IS_STATIC_EXPORT = process.env.NEXT_PUBLIC_STATIC === "1";

const MODES = (
  [
    { value: "hiragana", label: "Huruf" },
    { value: "vocab", label: "Kosakata" },
    { value: "ai", label: "Soal AI" },
  ] as const
).filter((item) => !IS_STATIC_EXPORT || item.value !== "ai");

const START_TEXT: Record<QuizMode, string> = {
  hiragana: "Mode huruf: tebak cara membaca huruf hiragana yang muncul.",
  vocab: "Mode kosakata: tebak arti kata N5 yang muncul.",
  ai: "Mode soal AI: masukkan kode akses harian, lalu AI membuat 10 soal campuran (huruf & kosakata).",
};

const AI_STATUS_TEXT: Record<AiState["state"], string> = {
  checking: "Memeriksa AI…",
  ready: "AI siap",
  off: "AI belum dikonfigurasi — isi .env",
  unreachable: "Server AI tidak terjangkau",
  locked: "Perlu kode akses",
};

interface AiQuestionRaw {
  text?: unknown;
  prompt?: unknown;
  options?: unknown;
  answer?: unknown;
  explanation?: unknown;
}

interface AiResponse {
  ok?: unknown;
  configured?: unknown;
  model?: unknown;
  questions?: unknown;
  accessRequired?: unknown;
  error?: unknown;
}

export default function Latihan() {
  const [mode, setMode] = useState<QuizMode>("hiragana");
  const [phase, setPhase] = useState<Phase>("idle");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [aiState, setAiState] = useState<AiState>({ state: "checking", model: null });
  const [accessCode, setAccessCode] = useState("");
  const [accessError, setAccessError] = useState("");
  const [accessRequired, setAccessRequired] = useState<boolean | null>(null);
  const [checkingAccess, setCheckingAccess] = useState(false);

  const requestIdRef = useRef(0);
  const optionsRef = useRef<HTMLDivElement>(null);
  const nextBtnRef = useRef<HTMLButtonElement>(null);
  const restartBtnRef = useRef<HTMLButtonElement>(null);

  const checkStatus = useCallback(async (code: string) => {
    setCheckingAccess(true);
    setAiState({ state: "checking", model: null });
    try {
      const res = await fetch("/api/generate?action=status", {
        headers: { Accept: "application/json", ...accessHeaders(code) },
      });
      let data: AiResponse | null = null;
      try {
        data = (await res.json()) as AiResponse;
      } catch {
        data = null;
      }
      if (res.status === 401) {
        setAccessRequired(true);
        if (code) {
          storeAccessCode("");
          setAccessCode("");
          setAccessError(ACCESS_ERROR_MESSAGE);
        }
        setAiState({ state: "locked", model: null });
        return;
      }
      if (!res.ok) {
        const message =
          data && typeof data.error === "string"
            ? data.error
            : `Status AI gagal (${res.status}).`;
        setAccessError(message);
        setAiState({ state: "unreachable", model: null });
        return;
      }
      setAccessError("");
      setAccessRequired(data?.accessRequired === true);
      if (data?.configured === true) {
        setAiState({
          state: "ready",
          model: typeof data.model === "string" ? data.model : null,
        });
      } else {
        setAiState({ state: "off", model: null });
      }
    } catch {
      setAiState({ state: "unreachable", model: null });
    } finally {
      setCheckingAccess(false);
    }
  }, []);

  useEffect(() => {
    if (IS_STATIC_EXPORT) return;
    const stored = readStoredAccessCode();
    if (stored) setAccessCode(stored);
    void checkStatus(stored);
  }, [checkStatus]);

  useEffect(() => {
    return () => {
      requestIdRef.current += 1;
    };
  }, []);

  useEffect(() => {
    if (phase === "playing" && selected !== null) {
      nextBtnRef.current?.focus();
    }
  }, [phase, selected]);

  useEffect(() => {
    if (phase === "playing" && selected === null) {
      const first = optionsRef.current?.querySelector<HTMLButtonElement>(".opt");
      first?.focus();
    }
  }, [phase, index, questions, selected]);

  useEffect(() => {
    if (phase === "result") restartBtnRef.current?.focus();
  }, [phase]);

  const selectMode = (next: QuizMode) => {
    requestIdRef.current += 1;
    setMode(next);
    setPhase("idle");
    setQuestions([]);
    setIndex(0);
    setScore(0);
    setSelected(null);
    setError("");
  };

  const submitAccessCode = () => {
    const code = accessCode.trim();
    if (!code) {
      setAccessError("Masukkan kode akses.");
      return;
    }
    storeAccessCode(code);
    setAccessCode(code);
    void checkStatus(code);
  };

  const startLocal = useCallback((localMode: "hiragana" | "vocab") => {
    const list =
      localMode === "vocab" ? makeVocabQuestions(10) : makeKanaQuestions(10);
    if (list.length === 0) {
      setError("Soal lokal tidak tersedia.");
      setPhase("error");
      return;
    }
    requestIdRef.current += 1;
    setQuestions(list);
    setIndex(0);
    setScore(0);
    setSelected(null);
    setPhase("playing");
  }, []);

  const startAi = async () => {
    if (IS_STATIC_EXPORT) return;
    const code = accessCode.trim();
    if (accessRequired !== false && !code) {
      setAccessError("Masukkan kode akses untuk memakai Soal AI.");
      return;
    }

    const requestId = ++requestIdRef.current;
    setPhase("loading");
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...accessHeaders(code),
        },
        body: JSON.stringify({ mode: "mixed", count: 10 }),
      });
      let data: AiResponse | null = null;
      try {
        data = (await res.json()) as AiResponse;
      } catch {
        data = null;
      }
      if (requestId !== requestIdRef.current) return;
      if (res.status === 401) {
        storeAccessCode("");
        setAccessCode("");
        setAccessError(ACCESS_ERROR_MESSAGE);
        setAccessRequired(true);
        setPhase("idle");
        return;
      }
      if (
        !res.ok ||
        !data ||
        data.ok !== true ||
        !Array.isArray(data.questions) ||
        data.questions.length === 0
      ) {
        const message =
          data && typeof data.error === "string"
            ? data.error
            : `Permintaan gagal (status ${res.status}).`;
        throw new Error(message);
      }

      const list: Question[] = [];
      for (const item of data.questions as AiQuestionRaw[]) {
        if (!item || typeof item !== "object") continue;
        const text = typeof item.text === "string" ? item.text : "";
        const prompt =
          typeof item.prompt === "string" && item.prompt
            ? item.prompt
            : "Apa bacaan / arti dari teks berikut?";
        const options = Array.isArray(item.options)
          ? Array.from(
              new Set(
                item.options.filter(
                  (opt): opt is string =>
                    typeof opt === "string" && opt.length > 0
                )
              )
            )
          : [];
        const answer = typeof item.answer === "string" ? item.answer : "";
        const explanation =
          typeof item.explanation === "string"
            ? withRomaji(item.explanation)
            : "";
        if (
          text &&
          !containsKatakana(text) &&
          options.length >= 2 &&
          options.includes(answer)
        ) {
          list.push({ text, prompt, options, answer, explanation });
        }
      }
      if (list.length === 0) {
        throw new Error("Soal dari AI tidak valid. Coba lagi.");
      }

      setAiState({
        state: "ready",
        model: typeof data.model === "string" ? data.model : null,
      });
      setAccessError("");
      setQuestions(list);
      setIndex(0);
      setScore(0);
      setSelected(null);
      setPhase("playing");
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      setError(
        err instanceof Error
          ? err.message
          : "Terjadi kesalahan saat menghubungi AI."
      );
      setPhase("error");
    }
  };
  const start = () => {
    if (mode === "ai") {
      if (IS_STATIC_EXPORT) {
        startLocal("hiragana");
        return;
      }
      void startAi();
      return;
    }
    startLocal(mode);
  };

  const useFallback = () => {
    requestIdRef.current += 1;
    setMode("hiragana");
    setError("");
    startLocal("hiragana");
  };

  const question = phase === "playing" ? questions[index] : undefined;
  const total = questions.length;
  const answered = selected !== null;
  const isCorrect = question ? selected === question.answer : false;

  const answerQuestion = (option: string) => {
    if (!question || selected !== null) return;
    setSelected(option);
    if (option === question.answer) setScore((prev) => prev + 1);
  };

  const nextQuestion = () => {
    if (selected === null) return;
    if (index + 1 >= questions.length) {
      setPhase("result");
      return;
    }
    setIndex((prev) => prev + 1);
    setSelected(null);
  };

  const progress =
    total === 0
      ? 0
      : phase === "result"
        ? 100
        : ((index + (answered ? 1 : 0)) / total) * 100;

  const resultPercent = total === 0 ? 0 : Math.round((score / total) * 100);
  const resultNote =
    resultPercent >= 80
      ? "Bagus sekali!"
      : resultPercent >= 60
        ? "Sudah baik, terus berlatih."
        : "Ayo coba lagi dan pelajari huruf dasarnya dulu.";
  const resultText = `Skor kamu ${score} dari ${total} (${resultPercent}%). ${resultNote}`;

  const aiStatusText =
    aiState.state === "ready"
      ? aiState.model
        ? `AI siap (${aiState.model})`
        : AI_STATUS_TEXT.ready
      : AI_STATUS_TEXT[aiState.state];

  return (
    <section id="latihan">
      <h2>Latihan</h2>
      <p className="lead">
        Pilih mode, lalu jawab 10 soal pilihan ganda. Skor dan pembahasan
        langsung muncul setelah menjawab.
      </p>
      <div className="quiz" id="quiz">
        <div className="quiz-top">
          <div className="modes" role="group" aria-label="Mode latihan">
            {MODES.map((item) => (
              <button
                key={item.value}
                type="button"
                className="btn mode-btn"
                aria-pressed={mode === item.value}
                onClick={() => selectMode(item.value)}
              >
                {item.label}
              </button>
            ))}
          </div>
          {!IS_STATIC_EXPORT && (
            <span id="ai-status" aria-live="polite">
              {aiStatusText}
            </span>
          )}
        </div>

        {accessRequired === true && mode === "ai" && !IS_STATIC_EXPORT && (
          <AccessCodeForm
            value={accessCode}
            error={accessError}
            busy={checkingAccess}
            onChange={(value) => {
              setAccessCode(value);
              setAccessError("");
            }}
            onSubmit={submitAccessCode}
            note="Kode akses harian dari guru/admin, berlaku sampai tengah malam WIB."
          />
        )}

        {phase === "idle" && (
          <div className="quiz-start">
            <p>{START_TEXT[mode]}</p>
            <button type="button" className="btn primary" onClick={start}>
              Mulai latihan
            </button>
          </div>
        )}

        {phase === "loading" && (
          <div className="quiz-loading">
            <span className="spinner" aria-hidden="true" />
            <span>Membuat soal dengan AI…</span>
          </div>
        )}

        {phase === "error" && (
          <div className="quiz-error" role="alert">
            <p>{error}</p>
            <button type="button" className="btn" onClick={start}>
              Coba lagi
            </button>
            {mode === "ai" && (
              <button type="button" className="btn" onClick={useFallback}>
                Pakai kuis lokal
              </button>
            )}
          </div>
        )}

        {phase === "playing" && question && (
          <div className="quiz-play">
            <div className="progress">
              <div
                className="progress-track"
                role="progressbar"
                aria-label="Kemajuan latihan"
                aria-valuemin={1}
                aria-valuemax={total}
                aria-valuenow={index + 1}
              >
                <div id="progress-fill" style={{ width: `${progress}%` }} />
              </div>
              <span>
                {index + 1} / {total}
              </span>
              <span>Skor {score}</span>
            </div>
            <p className="quiz-prompt">{question.prompt}</p>
            <div className="quiz-card" lang="ja">
              {question.text}
            </div>
            <div
              className="quiz-options"
              role="group"
              aria-label="Pilihan jawaban"
              ref={optionsRef}
            >
              {question.options.map((option) => {
                const classes = [
                  "opt",
                  answered && option === question.answer ? "correct" : "",
                  answered && option === selected && option !== question.answer
                    ? "wrong"
                    : "",
                ]
                  .filter(Boolean)
                  .join(" ");
                return (
                  <button
                    key={option}
                    type="button"
                    className={classes}
                    disabled={answered}
                    onClick={() => answerQuestion(option)}
                  >
                    {option}
                  </button>
                );
              })}
            </div>
            {answered && (
              <div
                className={`quiz-feedback ${isCorrect ? "ok" : "err"}`}
                aria-live="polite"
              >
                <strong>{isCorrect ? "Benar!" : "Belum tepat"}</strong>
                <span>
                  {isCorrect
                    ? question.explanation ||
                      `Jawaban benar: ${question.answer}.`
                    : question.explanation
                      ? `${question.explanation} Jawaban benar: ${question.answer}.`
                      : `Jawaban benar: ${question.answer}.`}
                </span>
              </div>
            )}
            <div className="quiz-actions">
              {answered && (
                <button
                  ref={nextBtnRef}
                  type="button"
                  className="btn primary"
                  onClick={nextQuestion}
                >
                  {index + 1 >= total ? "Lihat hasil" : "Soal berikutnya"}
                </button>
              )}
            </div>
          </div>
        )}

        {phase === "result" && (
          <div className="quiz-result">
            <h3>Latihan selesai</h3>
            <p>{resultText}</p>
            <button
              ref={restartBtnRef}
              type="button"
              className="btn primary"
              onClick={start}
            >
              {mode === "ai" ? "Buat soal baru" : "Ulangi"}
            </button>
          </div>
        )}
      </div>
      {!IS_STATIC_EXPORT && (
        <p className="note">
          Mode <strong>Soal AI</strong> memakai konfigurasi di file{" "}
          <code>.env</code> (link API, secret key, model) melalui route{" "}
          <code>/api/generate</code>. Jika AI belum dikonfigurasi atau gagal,
          kamu tetap bisa memakai kuis lokal.
        </p>
      )}
    </section>
  );
}
