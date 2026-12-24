"use client";

import { useCallback, useEffect, useState } from "react";
import AccessCodeForm from "@/components/AccessCodeForm";
import {
  ACCESS_ERROR_MESSAGE,
  accessHeaders,
  readStoredAccessCode,
  storeAccessCode,
} from "@/lib/accessClient";
import { FIXED_EXAM } from "@/lib/examData";
import { gradeEssay } from "@/lib/examGrading";
import type {
  ExamChoice,
  ExamChoicePart,
  ExamChoiceQuestion,
  ExamEssayPart,
  ExamPartId,
  ExamSet,
  EssayResult,
} from "@/lib/examTypes";

const LETTERS: ExamChoice[] = ["a", "b", "c", "d"];
const IS_STATIC_EXPORT = process.env.NEXT_PUBLIC_STATIC === "1";

type AiState = {
  state: "checking" | "ready" | "off" | "unreachable" | "locked";
  model: string | null;
};

const AI_STATUS_TEXT: Record<AiState["state"], string> = {
  checking: "Memeriksa AI…",
  ready: "AI siap",
  off: "AI belum dikonfigurasi — isi .env",
  unreachable: "Server AI tidak terjangkau",
  locked: "Perlu kode akses",
};

interface ExamAiResponse {
  ok?: unknown;
  error?: unknown;
  model?: unknown;
  set?: unknown;
}

const ALL_PARTS: Exclude<ExamPartId, "E">[] = ["A", "B", "C", "D"];

function keyOf(partId: ExamPartId, no: number): string {
  return `${partId}-${no}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isExamSet(value: unknown): value is ExamSet {
  return (
    isRecord(value) &&
    Array.isArray(value.parts) &&
    isRecord(value.essay) &&
    Array.isArray(value.essay.kalimat) &&
    typeof value.essay.skorMaks === "number"
  );
}

function maxOf(pack: ExamSet, id: ExamPartId): number {
  if (id === "E") return pack.essay.skorMaks;
  return pack.parts.find((part) => part.id === id)?.soal.length ?? 0;
}

function partScore(
  part: ExamChoicePart,
  answers: Record<string, ExamChoice | undefined>
): number {
  return part.soal.filter((q) => answers[keyOf(part.id, q.no)] === q.jawaban)
    .length;
}

function DParagraph({
  items,
  answers,
  checked,
  onPick,
}: {
  items: ExamChoiceQuestion[];
  answers: Record<string, ExamChoice | undefined>;
  checked: boolean;
  onPick: (no: number, value: ExamChoice) => void;
}) {
  const passage = items[0]?.teks ?? "";
  const nodes = passage.split(/(\{\d+\})/g).map((chunk, index) => {
    const match = /^\{(\d+)\}$/.exec(chunk);
    if (!match) return <span key={index}>{chunk}</span>;
    return (
      <sup key={index} className="exam-blank-mark">
        ({match[1]})
      </sup>
    );
  });

  return (
    <>
      <p className="exam-passage" lang="ja">
        {nodes}
      </p>
      <p className="exam-reading" lang="ja">
        {items[0]?.romaji}
        <small>{items[0]?.arti}</small>
      </p>
      <div className="exam-blanks" role="group" aria-label="Kosong bagian D">
        {items.map((item) => {
          const value = answers[keyOf("D", item.no)];
          const isRight = value === item.jawaban;
          return (
            <div className="blank-row" key={item.no}>
              <span className="blank-no">({item.no})</span>
              <div className="blank-opts">
                {LETTERS.map((letter) => {
                  const option = item.pilihan[letter];
                  const classes = [
                    "opt",
                    checked && letter === item.jawaban ? "correct" : "",
                    checked && value === letter && !isRight ? "wrong" : "",
                  ]
                    .filter(Boolean)
                    .join(" ");
                  return (
                    <button
                      key={letter}
                      type="button"
                      className={classes}
                      aria-pressed={value === letter}
                      aria-label={`Kosong ${item.no} pilihan ${letter}: ${option}`}
                      disabled={checked}
                      onClick={() => onPick(item.no, letter)}
                    >
                      {option}
                    </button>
                  );
                })}
              </div>
              {checked && (
                <small className={isRight ? "blank-note ok" : "blank-note err"}>
                  {isRight ? "Benar. " : `Jawaban: ${item.pilihan[item.jawaban]}. `}
                  {item.penjelasan}
                </small>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

export default function ContohUjian() {
  const [pack, setPack] = useState<ExamSet>(FIXED_EXAM);
  const [source, setSource] = useState<"fixed" | "ai">("fixed");
  const [active, setActive] = useState<ExamPartId>("A");
  const [answers, setAnswers] = useState<
    Record<string, ExamChoice | undefined>
  >({});
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [essayAnswers, setEssayAnswers] = useState<string[]>(() =>
    FIXED_EXAM.essay.kalimat.map(() => "")
  );
  const [essayResult, setEssayResult] = useState<EssayResult | null>(null);
  const [aiState, setAiState] = useState<AiState>({
    state: IS_STATIC_EXPORT ? "off" : "checking",
    model: null,
  });
  const [generating, setGenerating] = useState(false);
  const [aiError, setAiError] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [accessError, setAccessError] = useState("");
  const [accessRequired, setAccessRequired] = useState<boolean | null>(null);
  const [checkingAccess, setCheckingAccess] = useState(false);

  const checkStatus = useCallback(async (code: string) => {
    setCheckingAccess(true);
    setAiState({ state: "checking", model: null });
    try {
      const res = await fetch("/api/generate?action=status", {
        headers: { Accept: "application/json", ...accessHeaders(code) },
      });
      let data: {
        configured?: unknown;
        model?: unknown;
        accessRequired?: unknown;
        error?: unknown;
      } | null = null;
      try {
        data = (await res.json()) as {
          configured?: unknown;
          model?: unknown;
          accessRequired?: unknown;
          error?: unknown;
        };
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
      setAiState(
        data?.configured === true
          ? {
              state: "ready",
              model: typeof data.model === "string" ? data.model : null,
            }
          : { state: "off", model: null }
      );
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

  const pick = (partId: ExamPartId, no: number, value: ExamChoice) => {
    setAnswers((prev) => ({ ...prev, [keyOf(partId, no)]: value }));
  };

  const checkPart = (partId: ExamPartId) => {
    setChecked((prev) => ({ ...prev, [partId]: true }));
  };

  const retryPart = (partId: ExamPartId) => {
    setChecked((prev) => ({ ...prev, [partId]: false }));
    setAnswers((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(next)) {
        if (key.startsWith(`${partId}-`)) delete next[key];
      }
      return next;
    });
  };

  const resetAnswers = (essay: ExamEssayPart) => {
    setAnswers({});
    setChecked({});
    setEssayAnswers(essay.kalimat.map(() => ""));
    setEssayResult(null);
    setActive("A");
  };

  const resetAll = () => {
    resetAnswers(pack.essay);
  };

  const useFixed = () => {
    setPack(FIXED_EXAM);
    setSource("fixed");
    setAiError("");
    resetAnswers(FIXED_EXAM.essay);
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

  const generate = async () => {
    if (IS_STATIC_EXPORT || generating) return;
    const code = accessCode.trim();
    if (accessRequired !== false && !code) {
      setAccessError("Masukkan kode akses untuk memakai Soal AI.");
      return;
    }
    setGenerating(true);
    setAiError("");
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...accessHeaders(code),
        },
        body: JSON.stringify({ mode: "exam" }),
      });
      let data: ExamAiResponse | null = null;
      try {
        data = (await res.json()) as ExamAiResponse;
      } catch {
        data = null;
      }
      if (res.status === 401) {
        storeAccessCode("");
        setAccessCode("");
        setAccessError(ACCESS_ERROR_MESSAGE);
        setAccessRequired(true);
        return;
      }
      if (!res.ok || !data || data.ok !== true || !isExamSet(data.set)) {
        const message =
          data && typeof data.error === "string"
            ? data.error
            : `Permintaan gagal (status ${res.status}).`;
        throw new Error(message);
      }
      const set = data.set;
      setPack(set);
      setSource("ai");
      setAccessError("");
      setAiState({
        state: "ready",
        model: typeof data.model === "string" ? data.model : null,
      });
      resetAnswers(set.essay);
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : "Terjadi kesalahan saat membuat paket AI."
      );
    } finally {
      setGenerating(false);
    }
  };

  const grade = () => {
    setEssayResult(gradeEssay(essayAnswers, pack.essay.kalimat));
  };

  const parts = pack.parts;
  const essay = pack.essay;
  const mcChecked = parts.filter((part) => checked[part.id]);
  const mcScore = mcChecked.reduce(
    (sum, part) => sum + partScore(part, answers),
    0
  );
  const mcMaxChecked = mcChecked.reduce(
    (sum, part) => sum + part.soal.length,
    0
  );
  const essayScore = essayResult?.skorTotal ?? 0;
  const allChecked = ALL_PARTS.every((id) => checked[id]);
  const isDone = (id: ExamPartId) =>
    id === "E" ? essayResult !== null : Boolean(checked[id]);
  const totalMax =
    parts.reduce((sum, part) => sum + part.soal.length, 0) + essay.skorMaks;
  const totalScore = mcScore + essayScore;
  const activePart = parts.find((part) => part.id === active);
  const activeMax = maxOf(pack, active);
  const aiStatusText =
    aiState.state === "ready" && aiState.model
      ? `AI siap (${aiState.model})`
      : AI_STATUS_TEXT[aiState.state];

  return (
    <section id="ujian">
      <h2>Contoh Ujian N5</h2>
      <p className="lead">
        Latihan ujian bertahap A–E mengikuti pola ujian dasar: bentuk kamus,
        perubahan bentuk, hiragana, partikel, lalu terjemahan. Pakai paket tetap
        dari materi halaman ini, atau buat paket baru dengan AI.
      </p>
      <div className="exam">
        <div className="exam-top">
          <div className="exam-nav" role="group" aria-label="Bagian ujian">
            {(["A", "B", "C", "D", "E"] as ExamPartId[]).map((id) => (
              <button
                key={id}
                type="button"
                className="btn mode-btn"
                aria-pressed={active === id}
                onClick={() => setActive(id)}
              >
                {id}
                <small>{isDone(id) ? " ✓" : ""}</small>
              </button>
            ))}
          </div>
          <span className="exam-progress">
            Nilai maksimal bagian ini:{" "}
            <strong>{activeMax}</strong>
          </span>
        </div>

        {!IS_STATIC_EXPORT && (
          <div className="exam-source">
            <div className="exam-nav" role="group" aria-label="Sumber paket soal">
              <button
                type="button"
                className="btn mode-btn"
                aria-pressed={source === "fixed"}
                disabled={generating}
                onClick={useFixed}
              >
                Paket tetap
              </button>
              <button
                type="button"
                className="btn mode-btn"
                aria-pressed={source === "ai"}
                disabled={generating}
                onClick={() => void generate()}
              >
                {generating
                  ? "Membuat…"
                  : source === "ai"
                    ? "Buat ulang (AI)"
                    : "Soal AI"}
              </button>
            </div>
            <span className="exam-progress">{aiStatusText}</span>
          </div>
        )}

        {accessRequired === true && !IS_STATIC_EXPORT && (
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

        {generating && (
          <div className="quiz-loading">
            <span className="spinner" aria-hidden="true" />
            <span>AI sedang membuat paket A–E…</span>
          </div>
        )}

        {aiError && !generating && (
          <div className="quiz-error" role="alert">
            <p>{aiError}</p>
            <button type="button" className="btn" onClick={() => void generate()}>
              Coba lagi
            </button>
            <button type="button" className="btn" onClick={useFixed}>
              Pakai paket tetap
            </button>
          </div>
        )}

        {source === "ai" && !generating && (
          <p className="exam-source-note">
            Paket AI{aiState.model ? ` (${aiState.model})` : ""} — format sudah
            divalidasi; periksa kembali kebenaran bahasanya sebelum dipakai.
          </p>
        )}

        <div className="exam-head">
          <p className="exam-source-badge">
            Sumber:{" "}
            <strong>{source === "ai" ? "Soal AI" : "Paket tetap"}</strong>
            {source === "ai" && aiState.model ? ` — ${aiState.model}` : ""}
            {" • "}
            {parts.map((part) => `${part.id} ${part.soal.length}`).join(" / ")}{" "}
            / E {essay.kalimat.length}
          </p>
          <h3>
            {active === "E" ? essay.judul : activePart?.judul}
          </h3>
          <p className="exam-instr-jp" lang="ja">
            {active === "E" ? essay.instruksiJp : activePart?.instruksiJp}
          </p>
          <p className="exam-instr-id">
            {active === "E" ? essay.instruksiId : activePart?.instruksiId}
          </p>
        </div>

        {activePart && active !== "E" && (
          <>
            {active === "D" ? (
              [1, 2].map((paragraf) => {
                const items = activePart.soal.filter(
                  (q) => q.paragraf === paragraf
                );
                if (items.length === 0) return null;
                return (
                  <div className="exam-block" key={paragraf}>
                    <h4>Paragraf {paragraf}</h4>
                    <DParagraph
                      items={items}
                      answers={answers}
                      checked={Boolean(checked[activePart.id])}
                      onPick={(no, value) => pick(activePart.id, no, value)}
                    />
                  </div>
                );
              })
            ) : (
              <ol className="exam-list">
                {activePart.soal.map((q) => {
                  const value = answers[keyOf(activePart.id, q.no)];
                  const isRight = value === q.jawaban;
                  return (
                    <li className="exam-q" key={q.no}>
                      <div className="exam-q-head">
                        <span className="exam-no">{q.no}</span>
                        <div>
                          {active === "A" ? (
                            <p className="exam-word" lang="ja">
                              {q.teks}
                            </p>
                          ) : (
                            <p className="exam-sentence" lang="ja">
                              {q.teks}
                            </p>
                          )}
                          {q.kataDasar && (
                            <p className="exam-base">
                              Kata dasar:{" "}
                              <strong lang="ja">{q.kataDasar}</strong> (
                              {q.artiKataDasar})
                            </p>
                          )}
                          <p className="exam-reading" lang="ja">
                            {q.romaji}
                            <small>{q.arti}</small>
                          </p>
                        </div>
                      </div>
                      <div
                        className="exam-opts"
                        role="group"
                        aria-label={`Pilihan soal ${q.no}`}
                      >
                        {LETTERS.map((letter) => {
                          const classes = [
                            "opt",
                            checked[activePart.id] && letter === q.jawaban
                              ? "correct"
                              : "",
                            checked[activePart.id] &&
                            value === letter &&
                            !isRight
                              ? "wrong"
                              : "",
                          ]
                            .filter(Boolean)
                            .join(" ");
                          return (
                            <button
                              key={letter}
                              type="button"
                              className={classes}
                              aria-pressed={value === letter}
                              disabled={Boolean(checked[activePart.id])}
                              onClick={() => pick(activePart.id, q.no, letter)}
                            >
                              <span className="opt-letter">{letter}</span>
                              <span lang="ja">{q.pilihan[letter]}</span>
                            </button>
                          );
                        })}
                      </div>
                      {checked[activePart.id] && (
                        <p
                          className={
                            isRight ? "exam-feedback ok" : "exam-feedback err"
                          }
                        >
                          <strong>{isRight ? "Benar" : "Belum tepat"}</strong>{" "}
                          Jawaban: {q.pilihan[q.jawaban]} ({q.jawaban}).{" "}
                          {q.penjelasan}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
            <div className="exam-actions">
              <span className="exam-progress">
                {
                  activePart.soal.filter(
                    (q) => answers[keyOf(activePart.id, q.no)] !== undefined
                  ).length
                }{" "}
                / {activePart.soal.length} terjawab
              </span>
              {checked[activePart.id] ? (
                <>
                  <strong className="exam-score-inline">
                    Benar {partScore(activePart, answers)} dari{" "}
                    {activePart.soal.length}
                  </strong>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => retryPart(activePart.id)}
                  >
                    Ulangi bagian ini
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => checkPart(activePart.id)}
                >
                  Periksa bagian ini
                </button>
              )}
            </div>
          </>
        )}

        {active === "E" && (
          <div className="exam-essay">
            <p className="exam-passage exam-passage-id" lang="id">
              {essay.teksIndonesia}
            </p>
            <ol className="exam-list">
              {essay.kalimat.map((sentence, index) => {
                const result = essayResult?.perKalimat.find(
                  (item) => item.no === sentence.no
                );
                return (
                  <li className="exam-q" key={sentence.no}>
                    <div className="exam-q-head">
                      <span className="exam-no">{sentence.no}</span>
                      <p className="exam-sentence" lang="id">
                        {sentence.indonesia}
                      </p>
                    </div>
                    <label
                      className="exam-label"
                      htmlFor={`essay-${sentence.no}`}
                    >
                      Terjemahan Jepang (hiragana atau romaji)
                    </label>
                    <textarea
                      id={`essay-${sentence.no}`}
                      className="exam-textarea"
                      rows={2}
                      lang="ja"
                      value={essayAnswers[index] ?? ""}
                      placeholder="contoh: maiasa rokuji ni okimasu"
                      onChange={(event) =>
                        setEssayAnswers((prev) =>
                          prev.map((value, idx) =>
                            idx === index ? event.target.value : value
                          )
                        )
                      }
                    />
                    {result && (
                      <div className="essay-result">
                        <p className="essay-trans" lang="ja">
                          Transkripsi hiragana:{" "}
                          <strong>{result.transkripsi || "(kosong)"}</strong>
                          {result.romajiSiswa && (
                            <small>{result.romajiSiswa}</small>
                          )}
                        </p>
                        <p className="essay-score">
                          Skor {result.skor} / {result.skorMaks}
                        </p>
                        {result.benar.length > 0 && (
                          <p className="essay-good">
                            Sudah benar: {result.benar.join(", ")}.
                          </p>
                        )}
                        {result.perbaikan.length > 0 && (
                          <ul className="essay-fix">
                            {result.perbaikan.map((item, idx) => (
                              <li key={idx}>
                                <strong>{item.salah}</strong> →{" "}
                                <span lang="ja">{item.benar}</span>:{" "}
                                {item.alasan}
                              </li>
                            ))}
                          </ul>
                        )}
                        <p className="essay-model">
                          Versi benar:{" "}
                          <span lang="ja">{result.benarHiragana}</span>
                          <small>{result.benarRomaji}</small>
                        </p>
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
            <div className="exam-actions">
              <span className="exam-progress">
                {
                  essayAnswers.filter((value) => value.trim().length > 0)
                    .length
                }{" "}
                / {essay.kalimat.length} terjawab
              </span>
              {essayResult && (
                <strong className="exam-score-inline">
                  Total esai: {essayResult.skorTotal} / {essayResult.skorMaks}
                </strong>
              )}
              <button type="button" className="btn primary" onClick={grade}>
                Nilai terjemahan
              </button>
            </div>
            {essayResult && (
              <p className="essay-general">{essayResult.catatanUmum}</p>
            )}
          </div>
        )}

        <div className="exam-summary">
          <h4>Rekap nilai</h4>
          <ul className="exam-summary-list">
            {parts.map((part) => (
              <li key={part.id}>
                <span>
                  Bagian {part.id} <small>{part.judul}</small>
                </span>
                <strong>
                  {checked[part.id]
                    ? `${partScore(part, answers)} / ${part.soal.length}`
                    : "belum diperiksa"}
                </strong>
              </li>
            ))}
            <li>
              <span>
                Bagian E <small>{essay.judul}</small>
              </span>
              <strong>
                {essayResult
                  ? `${essayResult.skorTotal} / ${essay.skorMaks}`
                  : "belum dinilai"}
              </strong>
            </li>
          </ul>
          <p className="exam-total">
            Total sementara:{" "}
            <strong>
              {totalScore} / {totalMax}
            </strong>
            {allChecked && essayResult
              ? " — semua bagian sudah dikerjakan."
              : " — hanya bagian yang sudah diperiksa/dinilai yang dihitung."}
          </p>
          <p className="exam-progress">
            Pilihan ganda diperiksa: {mcScore} / {mcMaxChecked} poin.
          </p>
          <button type="button" className="btn" onClick={resetAll}>
            Mulai ulang ujian
          </button>
        </div>
      </div>
      <p className="note">
        Bagian E dinilai lokal dengan rubrik: kosakata 2, partikel 2, bentuk
        kata kerja/sifat 2 per kalimat. Jawaban dengan sinonim atau urutan
        berbeda yang setara maknanya mungkin belum dikenali — bandingkan dengan
        versi benar yang ditampilkan.
      </p>
    </section>
  );
}

