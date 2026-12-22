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

const DEFAULT_BASE_URL = 'https://api.anthropic.com';
const API_VERSION = '2023-06-01';

export class AnthropicProvider implements Provider {
  readonly id: string;
  readonly kind = 'anthropic';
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
    return {
      model: targetModel,
      max_tokens: request.maxTokens ?? 4096,
      temperature: request.temperature,
      top_p: request.topP,
      stop_sequences: request.stopSequences,
      system: request.system,
      stream,
      messages: request.messages.filter((m) => m.role !== 'system').map(toAnthropicMessage),
      tools: request.tools?.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.inputSchema
      }))
    };
  }

  private async send(body: unknown, stream: boolean): Promise<Response> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(`${this.baseUrl}/v1/messages`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': this.apiKey,
          'anthropic-version': API_VERSION,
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
          `Anthropic API error ${res.status}: ${text.slice(0, 500)}`,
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
    const json = (await res.json()) as AnthropicMessageResponse;
    return {
      id: json.id,
      model: json.model,
      role: 'assistant',
      content: json.content.map(fromAnthropicContentBlock),
      stopReason: mapStopReason(json.stop_reason),
      usage: {
        inputTokens: json.usage?.input_tokens ?? 0,
        outputTokens: json.usage?.output_tokens ?? 0
      }
    };
  }

  async *chatStream(
    request: ChatRequest,
    targetModel: string
  ): AsyncGenerator<StreamEvent, void, unknown> {
    const res = await this.send(this.buildBody(request, targetModel, true), true);
    if (!res.body) {
      yield { type: 'error', message: 'Anthropic stream returned no body' };
      return;
    }

    let messageId = '';
    let model = targetModel;
    const toolIdByIndex = new Map<number, string>();

    for await (const { data } of parseSSE(res.body)) {
      if (data === '[DONE]') break;
      let evt: AnthropicStreamEvent;
      try {
        evt = JSON.parse(data);
      } catch {
        continue;
      }

      switch (evt.type) {
        case 'message_start':
          messageId = evt.message.id;
          model = evt.message.model;
          yield { type: 'message_start', id: messageId, model };
          break;
        case 'content_block_start':
          if (evt.content_block.type === 'tool_use') {
            toolIdByIndex.set(evt.index, evt.content_block.id);
            yield {
              type: 'tool_use_start',
              id: evt.content_block.id,
              name: evt.content_block.name
            };
          }
          break;
        case 'content_block_delta':
          if (evt.delta.type === 'text_delta') {
            yield { type: 'text_delta', text: evt.delta.text };
          } else if (evt.delta.type === 'input_json_delta') {
            const toolId = toolIdByIndex.get(evt.index) ?? '';
            yield { type: 'tool_use_delta', id: toolId, partialInput: evt.delta.partial_json };
          }
          break;
        case 'message_delta':
          yield {
            type: 'message_stop',
            stopReason: mapStopReason(evt.delta.stop_reason),
            usage: {
              inputTokens: evt.usage?.input_tokens ?? 0,
              outputTokens: evt.usage?.output_tokens ?? 0
            }
          };
          break;
        default:
          break;
      }
    }
  }
}

function toAnthropicMessage(m: ChatMessage) {
  return {
    role: m.role === 'tool' ? 'user' : m.role,
    content: m.content.map((part) => {
      if (part.type === 'text') return { type: 'text', text: part.text };
      if (part.type === 'tool_use') {
        return { type: 'tool_use', id: part.id, name: part.name, input: part.input };
      }
      return {
        type: 'tool_result',
        tool_use_id: part.toolUseId,
        content: part.content,
        is_error: part.isError
      };
    })
  };
}

function fromAnthropicContentBlock(
  block: AnthropicMessageResponse['content'][number]
): ContentPart {
  if (block.type === 'text') return { type: 'text', text: block.text };
  return { type: 'tool_use', id: block.id, name: block.name, input: block.input };
}

function mapStopReason(reason: string | null | undefined): StopReason {
  switch (reason) {
    case 'end_turn':
      return 'end_turn';
    case 'max_tokens':
      return 'max_tokens';
    case 'stop_sequence':
      return 'stop_sequence';
    case 'tool_use':
      return 'tool_use';
    default:
      return 'end_turn';
  }
}

// --- Minimal shapes for the subset of the Anthropic API we use ---

interface AnthropicMessageResponse {
  id: string;
  model: string;
  content: Array<
    | { type: 'text'; text: string }
    | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  >;
  stop_reason: string | null;
  usage?: { input_tokens: number; output_tokens: number };
}

type AnthropicStreamEvent =
  | { type: 'message_start'; message: { id: string; model: string } }
  | {
      type: 'content_block_start';
      index: number;
      content_block:
        { type: 'text'; text: string } | { type: 'tool_use'; id: string; name: string };
    }
  | {
      type: 'content_block_delta';
      index: number;
      delta:
        { type: 'text_delta'; text: string } | { type: 'input_json_delta'; partial_json: string };
    }
  | { type: 'content_block_stop'; index: number }
  | {
      type: 'message_delta';
      delta: { stop_reason: string | null };
      usage?: { input_tokens: number; output_tokens: number };
    }
  | { type: 'message_stop' }
  | { type: 'ping' };
