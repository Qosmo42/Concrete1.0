import type { Provider } from './base.js';
import type {
  ChatMessage,
  ChatRequest,
  ChatResponse,
  ContentPart,
  StopReason,
  StreamEvent
} from '../types/common.js';
import { makeProviderError } from '../types/common.js';
import type { ProviderConfig } from '../types/config.js';
import { parseSSE } from '../utils/sse.js';

const DEFAULT_BASE_URL = 'https://api.openai.com';

/**
 * Works with OpenAI itself and anything that speaks the same
 * /v1/chat/completions wire format with Bearer auth: Azure OpenAI
 * (with the right baseUrl), Groq, Together, Fireworks, OpenRouter, etc.
 * Point `baseUrl` at the provider and this adapter does the rest.
 */
export class OpenAICompatibleProvider implements Provider {
  readonly id: string;
  readonly kind = 'openai';
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly headers: Record<string, string>;
  private readonly timeoutMs: number;

  constructor(cfg: ProviderConfig) {
    this.id = cfg.id;
    this.baseUrl = cfg.baseUrl ?? DEFAULT_BASE_URL;
    this.apiKey = cfg.apiKeyEnv ? (process.env[cfg.apiKeyEnv] ?? '') : '';
    this.headers = cfg.headers ?? {};
    this.timeoutMs = cfg.timeoutMs;

    if (!this.apiKey) {
      throw new Error(
        `Provider "${cfg.id}": missing API key. Set the ${cfg.apiKeyEnv ?? '(apiKeyEnv not configured)'} environment variable.`
      );
    }
  }

  private buildBody(request: ChatRequest, targetModel: string, stream: boolean) {
    const messages = [];
    if (request.system) messages.push({ role: 'system', content: request.system });
    messages.push(...request.messages.map(toOpenAIMessage));

    return {
      model: targetModel,
      messages,
      max_tokens: request.maxTokens,
      temperature: request.temperature,
      top_p: request.topP,
      stop: request.stopSequences,
      stream,
      tools: request.tools?.map((t) => ({
        type: 'function',
        function: { name: t.name, description: t.description, parameters: t.inputSchema }
      }))
    };
  }

  private async send(body: unknown, stream: boolean): Promise<Response> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(`${this.baseUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${this.apiKey}`,
          ...(stream ? { accept: 'text/event-stream' } : {}),
          ...this.headers
        },
        body: JSON.stringify(body),
        signal: controller.signal
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw makeProviderError(
          this.id,
          `OpenAI-compatible API error ${res.status}: ${text.slice(0, 500)}`,
          res.status,
          res.status >= 500 || res.status === 429
        );
      }
      return res;
    } finally {
      clearTimeout(timeout);
    }
  }

  async chat(request: ChatRequest, targetModel: string): Promise<ChatResponse> {
    const res = await this.send(this.buildBody(request, targetModel, false), false);
    const json = (await res.json()) as OpenAIChatResponse;
    const choice = json.choices[0];
    const content: ContentPart[] = [];

    if (choice?.message?.content) {
      content.push({ type: 'text', text: choice.message.content });
    }
    for (const call of choice?.message?.tool_calls ?? []) {
      content.push({
        type: 'tool_use',
        id: call.id,
        name: call.function.name,
        input: safeParseJSON(call.function.arguments)
      });
    }

    return {
      id: json.id,
      model: json.model,
      role: 'assistant',
      content,
      stopReason: mapFinishReason(choice?.finish_reason),
      usage: {
        inputTokens: json.usage?.prompt_tokens ?? 0,
        outputTokens: json.usage?.completion_tokens ?? 0
      }
    };
  }

  async *chatStream(
    request: ChatRequest,
    targetModel: string
  ): AsyncGenerator<StreamEvent, void, unknown> {
    const res = await this.send(this.buildBody(request, targetModel, true), true);
    if (!res.body) {
      yield { type: 'error', message: 'OpenAI-compatible stream returned no body' };
      return;
    }

    let started = false;
    const toolNameById = new Map<number, string>();

    for await (const { data } of parseSSE(res.body)) {
      if (data === '[DONE]') break;
      let chunk: OpenAIStreamChunk;
      try {
        chunk = JSON.parse(data);
      } catch {
        continue;
      }

      if (!started) {
        started = true;
        yield { type: 'message_start', id: chunk.id, model: chunk.model };
      }

      const delta = chunk.choices[0]?.delta;
      if (delta?.content) {
        yield { type: 'text_delta', text: delta.content };
      }
      for (const call of delta?.tool_calls ?? []) {
        if (call.function?.name) {
          toolNameById.set(call.index, call.function.name);
          yield { type: 'tool_use_start', id: String(call.index), name: call.function.name };
        }
        if (call.function?.arguments) {
          yield {
            type: 'tool_use_delta',
            id: String(call.index),
            partialInput: call.function.arguments
          };
        }
      }

      const finishReason = chunk.choices[0]?.finish_reason;
      if (finishReason) {
        yield {
          type: 'message_stop',
          stopReason: mapFinishReason(finishReason),
          usage: {
            inputTokens: chunk.usage?.prompt_tokens ?? 0,
            outputTokens: chunk.usage?.completion_tokens ?? 0
          }
        };
      }
    }
  }
}

function toOpenAIMessage(m: ChatMessage) {
  const textParts = m.content.filter(
    (p): p is Extract<ContentPart, { type: 'text' }> => p.type === 'text'
  );
  const toolUseParts = m.content.filter(
    (p): p is Extract<ContentPart, { type: 'tool_use' }> => p.type === 'tool_use'
  );
  const toolResultParts = m.content.filter(
    (p): p is Extract<ContentPart, { type: 'tool_result' }> => p.type === 'tool_result'
  );

  if (toolResultParts.length > 0) {
    // OpenAI represents each tool result as its own "tool" message.
    return toolResultParts.map((p) => ({
      role: 'tool' as const,
      tool_call_id: p.toolUseId,
      content: p.content
    }));
  }

  return {
    role: m.role === 'tool' ? 'assistant' : m.role,
    content: textParts.map((p) => p.text).join('\n') || null,
    tool_calls:
      toolUseParts.length > 0
        ? toolUseParts.map((p) => ({
            id: p.id,
            type: 'function' as const,
            function: { name: p.name, arguments: JSON.stringify(p.input) }
          }))
        : undefined
  };
}

function mapFinishReason(reason: string | null | undefined): StopReason {
  switch (reason) {
    case 'stop':
      return 'end_turn';
    case 'length':
      return 'max_tokens';
    case 'tool_calls':
      return 'tool_use';
    default:
      return 'end_turn';
  }
}

function safeParseJSON(s: string): Record<string, unknown> {
  try {
    return JSON.parse(s);
  } catch {
    return {};
  }
}

// --- Minimal shapes for the subset of the OpenAI API we use ---

interface OpenAIChatResponse {
  id: string;
  model: string;
  choices: Array<{
    message: {
      content: string | null;
      tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }>;
    };
    finish_reason: string | null;
  }>;
  usage?: { prompt_tokens: number; completion_tokens: number };
}

interface OpenAIStreamChunk {
  id: string;
  model: string;
  choices: Array<{
    delta: {
      content?: string;
      tool_calls?: Array<{
        index: number;
        function?: { name?: string; arguments?: string };
      }>;
    };
    finish_reason: string | null;
  }>;
  usage?: { prompt_tokens: number; completion_tokens: number };
}
