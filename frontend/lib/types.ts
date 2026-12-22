// Shapes of the data exchanged with the FastAPI backend.

export type Settings = {
  temperature: number;
  top_k: number | null;
  max_new_tokens: number;
  use_tools: boolean;
  showTokens: boolean;
};

export type TokenInfo = { id: number; text: string; prob: number };

// Events streamed by POST /chat/stream (one JSON object per line).
export type AgentEvent =
  | { type: "phase_start"; phase: number; prompt_tokens: number }
  | ({ type: "token"; phase: number } & TokenInfo)
  | {
      type: "tool_call";
      raw: string;
      name: string | null;
      arguments: Record<string, unknown> | null;
      valid?: boolean;
      executed?: boolean;
    }
  | { type: "tool_result"; name: string; result: unknown }
  | { type: "error"; stage: string; message: string; errors?: string[] }
  | { type: "warning"; message: string }
  | { type: "final"; content: string }
  | { type: "done" };

export type TimelineItem =
  | { kind: "generation"; phase: number; promptTokens: number; tokens: TokenInfo[] }
  | { kind: "tool_call"; raw: string; name: string | null; arguments: Record<string, unknown> | null; valid?: boolean }
  | { kind: "tool_result"; name: string; result: unknown }
  | { kind: "error"; stage: string; message: string }
  | { kind: "warning"; message: string };

export type UserTurn = { role: "user"; content: string };
export type AssistantTurn = {
  role: "assistant";
  content: string;
  timeline: TimelineItem[];
  status: "streaming" | "done" | "error";
  seconds?: number;
};
export type Turn = UserTurn | AssistantTurn;

export type ToolSchema = {
  name: string;
  description: string;
  parameters: { properties: Record<string, { type: string; description: string }>; required: string[] };
};

export type ModelInfo = {
  loaded: boolean;
  reason?: string;
  architecture?: string;
  config?: Record<string, number | boolean>;
  num_parameters?: number;
  parameter_breakdown?: Record<string, number>;
  vocab_size?: number;
  num_merges?: number;
  special_tokens?: string[];
  device?: string;
  device_description?: string;
  checkpoint?: { step: number; val_loss: number; train_loss: number; created_at: string };
  pretrained_weights_used?: boolean;
  tools: ToolSchema[];
};

export type TrainingStatus = {
  state: "idle" | "preparing" | "training" | "completed" | "stopped" | "failed";
  stage: string | null;
  step: number;
  max_steps: number;
  train_loss: number | null;
  val_loss: number | null;
  best_val_loss: number | null;
  lr: number | null;
  tokens_per_sec: number | null;
  num_parameters: number | null;
  device: string | null;
  initial_loss: number | null;
  expected_initial_loss: number | null;
  history: { step: number; train_loss: number; lr: number }[];
  eval_history: { step: number; train_loss: number; val_loss: number }[];
  elapsed: number;
  error: string | null;
};
