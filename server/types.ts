export type EngineMode = "v1-buggy" | "v2-fixed";
export type TokenSource = "provider" | "estimated";
export type ModelProvider = "studio" | "groq";

export interface RubricBand {
  label: string;
  min: number;
  max: number;
  descriptor: string;
}

export interface RubricCriterion {
  id: string;
  name: string;
  weight: number;
  prompt: string;
  bands: RubricBand[];
}

export interface Rubric {
  id: string;
  title: string;
  course: string;
  summary: string;
  maxScore: number;
  criteria: RubricCriterion[];
}

export interface SampleEssay {
  id: string;
  draft: "v1" | "v2";
  title: string;
  student: string;
  assignment: string;
  text: string;
}

export interface Submission {
  id: string;
  title: string;
  text: string;
  revisionHash: string;
  source: "sample" | "custom";
  draft?: "v1" | "v2";
}

export interface QuoteHit {
  quote: string;
  startLine: number;
  endLine: number;
  matched: boolean;
}

export interface CriterionScore {
  criterionId: string;
  criterionName: string;
  score: number;
  max: number;
  rationale: string;
  quote?: string;
  startLine?: number;
  endLine?: number;
}

export interface Scorecard {
  requestedRubricId: string;
  scoredRubricId: string;
  rubricTitle: string;
  submissionId: string;
  revisionHash: string;
  total: number;
  maxScore: number;
  criteria: CriterionScore[];
}

export interface ToolError {
  ok: false;
  error: string;
  detail: string;
}

export interface ToolSuccess {
  ok: true;
  [key: string]: unknown;
}

export type ToolResult = ToolSuccess | ToolError;

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface TraceSpan {
  id: string;
  parentId?: string;
  op: string;
  name: string;
  status: "ok" | "error";
  startedAt: number;
  endedAt: number;
  durationMs: number;
  attributes: Record<string, string | number | boolean>;
}

export interface TurnTrace {
  conversationId: string;
  engine: EngineMode;
  provider: ModelProvider;
  model: string;
  tokenSource: TokenSource;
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

export interface SessionRecord {
  id: string;
  engine: EngineMode;
  createdAt: number;
  updatedAt: number;
  requestedRubricId: string;
  activeSubmissionId: string;
  submissions: Record<string, Submission>;
  messages: ChatMessage[];
  scorecard: Scorecard | null;
  scores: CriterionScore[];
  cache: {
    rubricId?: string;
    submissionId?: string;
    criterionId?: string;
  };
  traces: TurnTrace[];
}

export interface ModelToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface ModelCompletion {
  text: string;
  toolCalls: ModelToolCall[];
  inputTokens: number;
  outputTokens: number;
  tokenSource: TokenSource;
  model: string;
  responseId?: string;
  finishReason: string;
}
