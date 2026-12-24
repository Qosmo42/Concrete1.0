import { DEMO_FALLBACK_NOTE, runTurn } from "./agent.js";
import { groqConfigured } from "./groqCoach.js";
import { newId } from "./hash.js";
import { createSession, getSession } from "./sessions.js";
import type { EngineMode, TurnTrace } from "./types.js";

export const EXPERIMENT_TURNS = [
  "Grade my essay",
  "Regrade with the stricter AP rubric",
  "Compare Draft v1 vs v2",
] as const;

const EXPERIMENT_TTL_MS = 60 * 60 * 1000;

export interface ExperimentTurn {
  prompt: string;
  reply: string;
  trace: TurnTrace;
  scorecard: unknown;
}

export interface ExperimentSide {
  engine: EngineMode;
  conversationId: string;
  turns: ExperimentTurn[];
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

export interface ExperimentResult {
  experimentId: string;
  turns: string[];
  modelNote: string | null;
  buggy: ExperimentSide;
  fixed: ExperimentSide;
  comparison: {
    inputTokenDelta: number;
    costDeltaUsd: number;
    buggyRubricConsistent: boolean;
    fixedRubricConsistent: boolean;
    buggyConversationId: string;
    fixedConversationId: string;
  };
}

interface ExperimentRecord {
  id: string;
  allowPaidModel: boolean;
  buggySessionId: string;
  fixedSessionId: string;
  buggyTurns: ExperimentTurn[];
  fixedTurns: ExperimentTurn[];
  createdAt: number;
}

const experiments = new Map<string, ExperimentRecord>();

function pruneExperiments(): void {
  const cutoff = Date.now() - EXPERIMENT_TTL_MS;
  for (const [id, record] of experiments) {
    if (record.createdAt < cutoff) experiments.delete(id);
  }
}

function emptyTotals(): ExperimentSide["totals"] {
  return {
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    latencyMs: 0,
    estimatedCostUsd: 0,
    toolCalls: 0,
    toolErrors: 0,
    rubricConsistent: true,
  };
}

function summarize(engine: EngineMode, conversationId: string, turns: ExperimentTurn[]): ExperimentSide {
  if (turns.length === 0) {
    return { engine, conversationId, turns, totals: emptyTotals() };
  }
  const traces = turns.map((turn) => turn.trace);
  return {
    engine,
    conversationId,
    turns,
    totals: {
      inputTokens: traces.reduce((sum, trace) => sum + trace.inputTokens, 0),
      outputTokens: traces.reduce((sum, trace) => sum + trace.outputTokens, 0),
      totalTokens: traces.reduce((sum, trace) => sum + trace.totalTokens, 0),
      latencyMs: traces.reduce((sum, trace) => sum + trace.latencyMs, 0),
      estimatedCostUsd: Math.round(traces.reduce((sum, trace) => sum + trace.estimatedCostUsd, 0) * 1_000_000) / 1_000_000,
      toolCalls: traces.reduce((sum, trace) => sum + trace.toolCalls, 0),
      toolErrors: traces.reduce((sum, trace) => sum + trace.toolErrors, 0),
      rubricConsistent: traces.every((trace) => trace.rubricConsistent),
    },
  };
}

function assemble(record: ExperimentRecord): ExperimentResult {
  const buggy = summarize("v1-buggy", record.buggySessionId, record.buggyTurns);
  const fixed = summarize("v2-fixed", record.fixedSessionId, record.fixedTurns);
  return {
    experimentId: record.id,
    turns: [...EXPERIMENT_TURNS],
    modelNote: !record.allowPaidModel && groqConfigured() ? DEMO_FALLBACK_NOTE : null,
    buggy,
    fixed,
    comparison: {
      inputTokenDelta: buggy.totals.inputTokens - fixed.totals.inputTokens,
      costDeltaUsd: Math.round((buggy.totals.estimatedCostUsd - fixed.totals.estimatedCostUsd) * 1_000_000) / 1_000_000,
      buggyRubricConsistent: buggy.turns.length === EXPERIMENT_TURNS.length ? buggy.totals.rubricConsistent : false,
      fixedRubricConsistent: fixed.turns.length === EXPERIMENT_TURNS.length ? fixed.totals.rubricConsistent : false,
      buggyConversationId: buggy.conversationId,
      fixedConversationId: fixed.conversationId,
    },
  };
}

function sessionFor(record: ExperimentRecord, engine: EngineMode) {
  const sessionId = engine === "v1-buggy" ? record.buggySessionId : record.fixedSessionId;
  return getSession(sessionId);
}

export function startExperiment(options: { allowPaidModel?: boolean } = {}): ExperimentResult {
  pruneExperiments();
  const allowPaidModel = options.allowPaidModel !== false;
  const buggy = createSession("v1-buggy");
  const fixed = createSession("v2-fixed");
  buggy.requestedRubricId = "argumentative-standard";
  buggy.activeSubmissionId = "essay-later-start-v1";
  fixed.requestedRubricId = "argumentative-standard";
  fixed.activeSubmissionId = "essay-later-start-v1";
  const record: ExperimentRecord = {
    id: newId("exp"),
    allowPaidModel,
    buggySessionId: buggy.id,
    fixedSessionId: fixed.id,
    buggyTurns: [],
    fixedTurns: [],
    createdAt: Date.now(),
  };
  experiments.set(record.id, record);
  return assemble(record);
}

export function getExperiment(experimentId: string): ExperimentResult | null {
  pruneExperiments();
  const record = experiments.get(experimentId);
  return record ? assemble(record) : null;
}

export async function runExperimentTurn(
  experimentId: string,
  engine: EngineMode,
  turnIndex: number,
): Promise<{ prompt: string; reply: string; trace: TurnTrace; scorecard: unknown; result: ExperimentResult }> {
  pruneExperiments();
  const record = experiments.get(experimentId);
  if (!record) {
    throw Object.assign(new Error("That experiment is no longer available. Start it again."), { status: 404, code: "experiment_not_found" });
  }
  if (engine !== "v1-buggy" && engine !== "v2-fixed") {
    throw Object.assign(new Error("Choose the buggy engine or the fixed engine."), { status: 400, code: "invalid_engine" });
  }
  if (!Number.isInteger(turnIndex) || turnIndex < 0 || turnIndex >= EXPERIMENT_TURNS.length) {
    throw Object.assign(new Error("That experiment turn is out of range."), { status: 400, code: "invalid_turn" });
  }

  const turns = engine === "v1-buggy" ? record.buggyTurns : record.fixedTurns;
  if (turnIndex !== turns.length) {
    throw Object.assign(new Error("Run the experiment turns in order."), { status: 409, code: "turn_out_of_order" });
  }

  const session = sessionFor(record, engine);
  if (!session) {
    throw Object.assign(new Error("That experiment session expired. Start it again."), { status: 404, code: "experiment_not_found" });
  }

  const prompt = EXPERIMENT_TURNS[turnIndex];
  const outcome = await runTurn(session, prompt, {
    allowPaidModel: record.allowPaidModel,
    fallbackNote: DEMO_FALLBACK_NOTE,
  });
  const turn = {
    prompt,
    reply: outcome.reply,
    trace: outcome.trace,
    scorecard: outcome.scorecard,
  };
  turns.push(turn);
  return { ...turn, result: assemble(record) };
}

export async function runExperiment(options: { allowPaidModel?: boolean } = {}) {
  const started = startExperiment(options);
  for (const engine of ["v1-buggy", "v2-fixed"] as const) {
    for (let turnIndex = 0; turnIndex < EXPERIMENT_TURNS.length; turnIndex += 1) {
      await runExperimentTurn(started.experimentId, engine, turnIndex);
    }
  }
  const finished = getExperiment(started.experimentId);
  if (!finished) throw new Error("The experiment could not finish.");
  return finished;
}
