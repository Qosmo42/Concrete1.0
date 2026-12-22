/**
 * Provider-neutral request/response shapes.
 *
 * Every adapter (Anthropic, OpenAI-compatible, Ollama, ...) converts to and
 * from this shape. The HTTP layer converts between this shape and whatever
 * wire format the calling tool speaks (Anthropic Messages API, OpenAI
 * Chat Completions, ...). This keeps N providers x M wire formats from
 * turning into N*M bespoke converters -- it's N + M.
 */

export type Role = 'system' | 'user' | 'assistant' | 'tool';

export interface TextPart {
  type: 'text';
  text: string;
}

export interface ToolUsePart {
  type: 'tool_use';
  id: string;
  name: string;
  input: Record<string, unknown>;
}

export interface ToolResultPart {
  type: 'tool_result';
  toolUseId: string;
  content: string;
  isError?: boolean;
}

export type ContentPart = TextPart | ToolUsePart | ToolResultPart;

export interface ChatMessage {
  role: Role;
  content: ContentPart[];
}

export interface ToolDefinition {
  name: string;
  description?: string;
  inputSchema: Record<string, unknown>;
}

export interface ChatRequest {
  /** The model name as requested by the caller, before routing rewrites it. */
  model: string;
  messages: ChatMessage[];
  system?: string;
  maxTokens?: number;
  temperature?: number;
  topP?: number;
  stopSequences?: string[];
  tools?: ToolDefinition[];
  stream?: boolean;
  /** Arbitrary passthrough for provider-specific knobs set in config. */
  extra?: Record<string, unknown>;
}

export type StopReason = 'end_turn' | 'max_tokens' | 'stop_sequence' | 'tool_use' | 'error';

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

export interface ChatResponse {
  id: string;
  model: string;
  role: 'assistant';
  content: ContentPart[];
  stopReason: StopReason;
  usage: Usage;
}

/** A single incremental event in a streamed response. */
export type StreamEvent =
  | { type: 'message_start'; id: string; model: string }
  | { type: 'text_delta'; text: string }
  | { type: 'tool_use_start'; id: string; name: string }
  | { type: 'tool_use_delta'; id: string; partialInput: string }
  | { type: 'message_stop'; stopReason: StopReason; usage: Usage }
  | { type: 'error'; message: string };

export interface ProviderError extends Error {
  providerId: string;
  statusCode?: number;
  retryable: boolean;
}

export function isProviderError(err: unknown): err is ProviderError {
  return typeof err === 'object' && err !== null && 'providerId' in err && 'retryable' in err;
}

export function makeProviderError(
  providerId: string,
  message: string,
  statusCode?: number,
  retryable = true
): ProviderError {
  const err = new Error(message) as ProviderError;
  err.providerId = providerId;
  err.statusCode = statusCode;
  err.retryable = retryable;
  return err;
}
