import { FormEvent, useEffect, useMemo, useState } from "react";
import { CoachMarkdown } from "./CoachMarkdown";
import { readJson } from "./readJson";

type EngineMode = "v1-buggy" | "v2-fixed";
type PaneTab = "coach" | "trace" | "diff";

interface RubricSummary {
  id: string;
  title: string;
  course: string;
  summary: string;
  maxScore: number;
  criteria: Array<{ id: string; name: string; weight: number }>;
}

interface EssaySample {
  id: string;
  draft: "v1" | "v2";
  title: string;
  student: string;
  assignment: string;
  text: string;
}

interface CriterionScore {
  criterionId: string;
  criterionName: string;
  score: number;
  max: number;
  rationale: string;
  quote?: string;
  startLine?: number;
  endLine?: number;
}

interface Scorecard {
  requestedRubricId: string;
  scoredRubricId: string;
  rubricTitle: string;
  submissionId: string;
  revisionHash: string;
  total: number;
  maxScore: number;
  criteria: CriterionScore[];
}

interface TraceSpan {
  id: string;
  parentId?: string;
  op: string;
  name: string;
  status: "ok" | "error";
  startedAt: number;
  durationMs: number;
  attributes: Record<string, string | number | boolean>;
}

interface TurnTrace {
  conversationId: string;
  engine: EngineMode;
  provider: string;
  model: string;
  tokenSource: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  latencyMs: number;
  estimatedCostUsd: number;
  toolCalls: number;
  toolErrors: number;
  requestedRubricId: string;
  scoredRubricId: string | null;
  rubricConsistent: boolean;
  spans: TraceSpan[];
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

interface SessionPayload {
  sessionId: string;
  engine: EngineMode;
  requestedRubricId: string;
  activeSubmissionId: string;
  messages: ChatMessage[];
  scorecard: Scorecard | null;
  traces: TurnTrace[];
}

interface ExperimentSide {
  engine: EngineMode;
  conversationId: string;
  turns: Array<{ prompt: string; reply: string; trace: TurnTrace; scorecard: Scorecard | null }>;
  totals: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    latencyMs: number;
    estimatedCostUsd: number;
    toolCalls: number;
    toolErrors: number;
    rubricConsistent: boolean;
  };
}

interface ExperimentResult {
  experimentId?: string;
  turns: string[];
  buggy: ExperimentSide;
  fixed: ExperimentSide;
  modelNote?: string | null;
  comparison: {
    inputTokenDelta: number;
    costDeltaUsd: number;
    buggyRubricConsistent: boolean;
    fixedRubricConsistent: boolean;
    buggyConversationId: string;
    fixedConversationId: string;
  };
}

const PROMPTS = [
  "Grade my essay",
  "Why did I lose points on Evidence?",
  "Regrade with the stricter AP rubric",
  "Compare Draft v1 vs v2",
];

function money(value: number): string {
  return `$${value.toFixed(6)}`;
}

function consistencyLabel(side: ExperimentSide): string {
  const passed = side.turns.filter((turn) => turn.trace.rubricConsistent).length;
  return `${passed}/${side.turns.length}`;
}

function spanRubric(span: TraceSpan): string {
  const value = span.attributes["rubric_room.result_rubric"] ?? span.attributes["rubric_room.result_rubricId"];
  return typeof value === "string" ? value : "";
}

function Waterfall({ trace }: { trace: TurnTrace }) {
  const ordered = [...trace.spans].sort((left, right) => left.startedAt - right.startedAt);
  const longest = Math.max(...ordered.map((span) => span.durationMs), 0.1);
  return (
    <ol className="waterfall">
      {ordered.map((span) => {
        const resultRubric = spanRubric(span);
        const mismatch =
          trace.engine === "v1-buggy" &&
          Boolean(resultRubric) &&
          resultRubric !== trace.requestedRubricId &&
          span.name !== "execute_tool compare_revisions";
        const width = Math.max(4, Math.round((span.durationMs / longest) * 100));
        return (
          <li key={span.id} className={mismatch || span.status === "error" ? "span bad" : "span good"}>
            <div className="span-top">
              <strong>{span.name}</strong>
              <span className="mono">{span.durationMs.toFixed(1)} ms</span>
            </div>
            <div className="track" aria-hidden="true">
              <span style={{ width: `${width}%` }} />
            </div>
            <span className="op">{span.op}</span>
            {span.attributes["gen_ai.usage.input_tokens"] != null ? (
              <span className="mono">
                {String(span.attributes["gen_ai.usage.input_tokens"])} in /{" "}
                {String(span.attributes["gen_ai.usage.output_tokens"] ?? 0)} out
              </span>
            ) : null}
            {resultRubric ? (
              <span className="verdict">
                result rubric {resultRubric}
                {mismatch ? " · requested rubric was not used" : ""}
              </span>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

export function App() {
  const [rubrics, setRubrics] = useState<RubricSummary[]>([]);
  const [essays, setEssays] = useState<EssaySample[]>([]);
  const [session, setSession] = useState<SessionPayload | null>(null);
  const [engine, setEngine] = useState<EngineMode>("v2-fixed");
  const [rubricId, setRubricId] = useState("argumentative-standard");
  const [submissionId, setSubmissionId] = useState("essay-later-start-v1");
  const [essayText, setEssayText] = useState("");
  const [custom, setCustom] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [health, setHealth] = useState<{ groq: boolean; sentry: boolean; model: string } | null>(null);
  const [experiment, setExperiment] = useState<ExperimentResult | null>(null);
  const [tab, setTab] = useState<PaneTab>("coach");
  const [activeCriterion, setActiveCriterion] = useState<string | null>(null);

  const selectedEssay = essays.find((essay) => essay.id === submissionId);
  const latestTrace = session?.traces.at(-1) ?? null;
  const selectedRubric = rubrics.find((rubric) => rubric.id === rubricId);
  const activeQuote = session?.scorecard?.criteria.find((criterion) => criterion.criterionId === activeCriterion)?.quote;

  useEffect(() => {
    let cancelled = false;
    async function boot() {
      try {
        const [catalog, healthBody, created] = await Promise.all([
          readJson<{ rubrics: RubricSummary[]; essays: EssaySample[] }>(await fetch("/api/catalog")),
          readJson<{ groq: boolean; sentry: boolean; model: string }>(await fetch("/api/health")),
          readJson<SessionPayload>(
            await fetch("/api/session", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ engine: "v2-fixed" }),
            }),
          ),
        ]);
        if (cancelled) return;
        setRubrics(catalog.rubrics);
        setEssays(catalog.essays);
        setHealth(healthBody);
        setSession(created);
        const first = catalog.essays.find((essay) => essay.id === "essay-later-start-v1");
        setEssayText(first?.text ?? "");
      } catch (bootError) {
        if (!cancelled) setError(bootError instanceof Error ? bootError.message : "Could not open the desk.");
      }
    }
    void boot();
    return () => {
      cancelled = true;
    };
  }, []);

  const essayLines = useMemo(() => essayText.split("\n"), [essayText]);

  async function send(message: string) {
    if (!session || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId: session.sessionId,
          message,
          engine,
          rubricId,
          submissionId: custom ? "essay-custom" : submissionId,
          essayText: custom ? essayText : undefined,
          essayTitle: custom ? "Pasted draft" : undefined,
        }),
      });
      const body = await readJson<{ session: SessionPayload; reply: string; modelNote?: string | null }>(response);
      setSession(body.session);
      setActiveCriterion(null);
      if (body.modelNote) setNotice(body.modelNote);
      setDraft("");
      if (message.toLowerCase().includes("ap rubric")) setRubricId("ap-literature-strict");
      setTab("coach");
    } catch (sendError) {
      setError(sendError instanceof Error ? sendError.message : "The coach did not answer.");
    } finally {
      setBusy(false);
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!draft.trim()) return;
    await send(draft.trim());
  }

  async function runExperiment() {
    setBusy(true);
    setError(null);
    setNotice(null);
    setTab("diff");
    try {
      const started = await readJson<ExperimentResult>(
        await fetch("/api/experiment", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }),
      );
      if (!started.experimentId) {
        throw new Error("The experiment did not start. Reload the page and try again.");
      }
      setExperiment(started);
      if (started.modelNote) setNotice(started.modelNote);

      for (const engine of ["v1-buggy", "v2-fixed"] as const) {
        for (let turnIndex = 0; turnIndex < started.turns.length; turnIndex += 1) {
          const label = engine === "v1-buggy" ? "v1 Buggy" : "v2 Fixed";
          setNotice(`Running ${label}, turn ${turnIndex + 1} of ${started.turns.length}: ${started.turns[turnIndex]}`);
          const turn = await readJson<{ result: ExperimentResult }>(
            await fetch("/api/experiment/turn", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ experimentId: started.experimentId, engine, turnIndex }),
            }),
          );
          setExperiment(turn.result);
        }
      }

      const finished = await readJson<ExperimentResult>(await fetch(`/api/experiment/${started.experimentId}`));
      setExperiment(finished);
      setNotice(finished.modelNote ?? null);
    } catch (experimentError) {
      setError(experimentError instanceof Error ? experimentError.message : "The experiment did not finish.");
    } finally {
      setBusy(false);
    }
  }

  function chooseEssay(id: string) {
    const essay = essays.find((item) => item.id === id);
    setCustom(false);
    setSubmissionId(id);
    setEssayText(essay?.text ?? "");
    setActiveCriterion(null);
  }

  return (
    <div className="desk">
      <header className="topbar">
        <h1 className="wordmark">Rubric Room</h1>
        <div className="top-actions">
          <div className="segmented" role="group" aria-label="Engine mode">
            <button type="button" aria-pressed={engine === "v2-fixed"} onClick={() => setEngine("v2-fixed")}>
              v2 Fixed
            </button>
            <button type="button" aria-pressed={engine === "v1-buggy"} onClick={() => setEngine("v1-buggy")}>
              v1 Buggy
            </button>
          </div>
          <button type="button" className="cta" onClick={() => void runExperiment()} disabled={busy}>
            Run Before / After Experiment
          </button>
        </div>
      </header>

      <p className="status-line">
        {health?.groq ? `Live model: ${health.model}.` : "Studio coach is on. Sample essays stay interactive without a model key."}{" "}
        {health?.sentry ? "Sentry is receiving traces." : "Sentry DSN is not set, so traces stay in this inspector."}
      </p>

      {error ? (
        <p className="banner alert" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="banner" role="status">
          {notice}
        </p>
      ) : null}

      <main className="workspace">
        <section className="pane" aria-labelledby="manuscript-heading">
          <div className="pane-head">
            <h2 id="manuscript-heading">Essay and rubric</h2>
          </div>
          <div className="pane-body">
            <div className="switcher">
              {essays.map((essay) => (
                <button
                  key={essay.id}
                  type="button"
                  className="chip"
                  aria-pressed={!custom && submissionId === essay.id}
                  onClick={() => chooseEssay(essay.id)}
                >
                  Draft {essay.draft}
                </button>
              ))}
              <button
                type="button"
                className="chip"
                aria-pressed={custom}
                onClick={() => {
                  setCustom(true);
                  setEssayText("");
                  setActiveCriterion(null);
                }}
              >
                Custom paste
              </button>
            </div>
            <p className="meta">
              {custom ? "Custom draft" : `${selectedEssay?.student ?? "Student"} · ${selectedEssay?.assignment ?? ""}`}
            </p>
            {custom ? (
              <textarea
                className="essay-input"
                value={essayText}
                onChange={(event) => setEssayText(event.target.value)}
                placeholder="Paste the student essay here."
              />
            ) : (
              <article className="essay">
                {essayLines.map((line, index) => {
                  const trimmed = line.trim();
                  const marked = Boolean(activeQuote && trimmed && (trimmed.includes(activeQuote) || activeQuote.includes(trimmed)));
                  return (
                    <p key={`${index}-${line.slice(0, 12)}`} className={marked ? "quoted" : undefined}>
                      <span className="lineno">{index + 1}</span>
                      <span>{line || "\u00a0"}</span>
                    </p>
                  );
                })}
              </article>
            )}
            <label className="field">
              Rubric
              <select value={rubricId} onChange={(event) => setRubricId(event.target.value)} aria-label="Rubric">
                {rubrics.map((rubric) => (
                  <option key={rubric.id} value={rubric.id}>
                    {rubric.title}
                  </option>
                ))}
              </select>
            </label>
            <p className="meta">{selectedRubric?.summary}</p>
          </div>
        </section>

        <section className="pane" aria-label="Review">
          <div className="tabs" role="tablist" aria-label="Review panes">
            <button type="button" className="tab" role="tab" aria-selected={tab === "coach"} onClick={() => setTab("coach")}>
              Coach and scorecard
            </button>
            <button type="button" className="tab" role="tab" aria-selected={tab === "trace"} onClick={() => setTab("trace")}>
              Trace inspector
            </button>
            <button type="button" className="tab" role="tab" aria-selected={tab === "diff"} onClick={() => setTab("diff")}>
              Before vs after
            </button>
          </div>

          {tab === "coach" ? (
            <div className="pane-body">
              <h2>Coach and scorecard</h2>
              {session?.scorecard ? (
                <>
                  <p className="score-total">
                    {session.scorecard.total}
                    <span>/{session.scorecard.maxScore}</span>
                  </p>
                  <p className="meta">Marked with {session.scorecard.rubricTitle}. Click a criterion to highlight its evidence.</p>
                  <ul className="criteria">
                    {session.scorecard.criteria.map((criterion) => (
                      <li key={criterion.criterionId}>
                        <button
                          type="button"
                          className="criterion"
                          aria-pressed={activeCriterion === criterion.criterionId}
                          onClick={() =>
                            setActiveCriterion((current) => (current === criterion.criterionId ? null : criterion.criterionId))
                          }
                        >
                          <div className="criterion-head">
                            <strong>{criterion.criterionName}</strong>
                            <span>
                              {criterion.score}/{criterion.max}
                            </span>
                          </div>
                          <div className="bar" aria-hidden="true">
                            <span style={{ width: `${Math.round((criterion.score / criterion.max) * 100)}%` }} />
                          </div>
                          {criterion.quote ? (
                            <blockquote>
                              Lines {criterion.startLine}–{criterion.endLine}: {criterion.quote}
                            </blockquote>
                          ) : null}
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="empty">No marks yet. Grade the draft to fill this card.</p>
              )}

              <div className="prompts" style={{ marginTop: 16 }}>
                {PROMPTS.map((prompt) => (
                  <button key={prompt} type="button" className="prompt" disabled={busy || !session} onClick={() => void send(prompt)}>
                    {prompt}
                  </button>
                ))}
              </div>
              <div className="thread" aria-live="polite">
                {(session?.messages ?? []).length === 0 ? (
                  <p className="empty">Ask for a grade. The coach loads the rubric, quotes the draft, and fills the scorecard.</p>
                ) : (
                  session?.messages.map((message, index) => (
                    <div key={`${message.role}-${index}`} className={message.role === "user" ? "bubble user" : "bubble"}>
                      <span>{message.role === "user" ? "Student" : "Coach"}</span>
                      {message.role === "assistant" ? <CoachMarkdown text={message.content} /> : <p>{message.content}</p>}
                    </div>
                  ))
                )}
                {busy ? <p className="empty">The coach is marking the draft…</p> : null}
              </div>
              <form className="composer" onSubmit={(event) => void onSubmit(event)}>
                <label className="sr-only" htmlFor="composer">
                  Message the coach
                </label>
                <textarea
                  id="composer"
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  rows={3}
                  placeholder="Ask about a criterion, a quote, or a revision."
                />
                <button type="submit" className="send" disabled={busy || !draft.trim()}>
                  Send
                </button>
              </form>
            </div>
          ) : null}

          {tab === "trace" ? (
            <div className="pane-body">
              <div className="inspector-title">
                <h2>Trace inspector</h2>
                <span className={health?.sentry ? "pill live" : "pill local"}>
                  {health?.sentry ? "Live Sentry ingestion" : "Local traces only"}
                </span>
              </div>
              {latestTrace ? (
                <>
                  {latestTrace.engine === "v1-buggy" && !latestTrace.rubricConsistent ? (
                    <p className="mismatch">
                      The tool spans stayed successful, but the scored rubric was {latestTrace.scoredRubricId ?? "unknown"} while
                      this turn asked for {latestTrace.requestedRubricId}. A green span is not proof the right rubric was used.
                    </p>
                  ) : null}
                  <dl className="metrics">
                    <div>
                      <dt>conversation_id</dt>
                      <dd>{latestTrace.conversationId}</dd>
                    </div>
                    <div>
                      <dt>submissionId</dt>
                      <dd>{session?.scorecard?.submissionId ?? session?.activeSubmissionId ?? "—"}</dd>
                    </div>
                    <div>
                      <dt>rubricId</dt>
                      <dd>
                        asked {latestTrace.requestedRubricId}
                        {latestTrace.scoredRubricId ? ` · scored ${latestTrace.scoredRubricId}` : ""}
                      </dd>
                    </div>
                    <div>
                      <dt>revisionHash</dt>
                      <dd>{session?.scorecard?.revisionHash ?? "—"}</dd>
                    </div>
                    <div>
                      <dt>Tokens</dt>
                      <dd>
                        {latestTrace.inputTokens} in / {latestTrace.outputTokens} out / {latestTrace.totalTokens} total
                        {latestTrace.tokenSource === "estimated" ? " · estimated" : " · provider"}
                      </dd>
                    </div>
                    <div>
                      <dt>Latency and cost</dt>
                      <dd>
                        {latestTrace.latencyMs.toFixed(1)} ms · {money(latestTrace.estimatedCostUsd)}
                      </dd>
                    </div>
                  </dl>
                  <Waterfall trace={latestTrace} />
                </>
              ) : (
                <p className="empty">The inspector fills after the first coaching turn.</p>
              )}
            </div>
          ) : null}

          {tab === "diff" ? (
            <div className="pane-body">
              <h2>Before vs after</h2>
              {experiment ? (
                <>
                  <p className="meta">
                    Same three turns on both engines. Input-token difference: {experiment.comparison.inputTokenDelta}. Estimated
                    cost difference: {money(experiment.comparison.costDeltaUsd)}.
                  </p>
                  <div className="compare-grid">
                    {[experiment.buggy, experiment.fixed].map((side) => (
                      <article key={side.engine} className={side.engine === "v1-buggy" ? "compare-card bad" : "compare-card good"}>
                        <h3>{side.engine === "v1-buggy" ? "v1 Buggy" : "v2 Fixed"}</h3>
                        <dl className="metrics">
                          <div>
                            <dt>conversation_id</dt>
                            <dd>{side.conversationId}</dd>
                          </div>
                          <div>
                            <dt>Input tokens</dt>
                            <dd>{side.totals.inputTokens}</dd>
                          </div>
                          <div>
                            <dt>Output tokens</dt>
                            <dd>{side.totals.outputTokens}</dd>
                          </div>
                          <div>
                            <dt>Total tokens</dt>
                            <dd>{side.totals.totalTokens}</dd>
                          </div>
                          <div>
                            <dt>Latency</dt>
                            <dd>{side.totals.latencyMs.toFixed(1)} ms</dd>
                          </div>
                          <div>
                            <dt>Cost</dt>
                            <dd>{money(side.totals.estimatedCostUsd)}</dd>
                          </div>
                          <div>
                            <dt>Rubric consistency</dt>
                            <dd>{consistencyLabel(side)}</dd>
                          </div>
                        </dl>
                        <ol className="turn-list">
                          {side.turns.map((turn) => (
                            <li key={turn.prompt}>
                              <strong>{turn.prompt}</strong>
                              <div className="mono">
                                {turn.trace.inputTokens} in · {turn.trace.outputTokens} out · {turn.trace.latencyMs.toFixed(1)} ms ·{" "}
                                {turn.trace.rubricConsistent ? "rubric ok" : "rubric mismatch"}
                              </div>
                              <Waterfall trace={turn.trace} />
                            </li>
                          ))}
                        </ol>
                      </article>
                    ))}
                  </div>
                </>
              ) : (
                <p className="empty">Run the before/after experiment to compare both engines on the same three turns.</p>
              )}
            </div>
          ) : null}
        </section>
      </main>
    </div>
  );
}
