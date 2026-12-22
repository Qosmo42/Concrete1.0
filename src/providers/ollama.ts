import type { Provider } from './base.js';
import type { ChatMessage, ChatRequest, ChatResponse, StreamEvent } from '../types/common.js';
import { makeProviderError } from '../types/common.js';
import type { ProviderConfig } from '../types/config.js';

const DEFAULT_BASE_URL = 'http://localhost:11434';

/**
 * Local/self-hosted models served by Ollama. No API key required by
 * default; set apiKeyEnv if you've put Ollama behind an authenticating
 * reverse proxy and want a bearer token attached.
 */
export class OllamaProvider implements Provider {
  readonly id: string;
  readonly kind = 'ollama';
  private readonly baseUrl: string;
  private readonly apiKey?: string;
  private readonly headers: Record<string, string>;
  private readonly timeoutMs: number;

  constructor(cfg: ProviderConfig) {
    this.id = cfg.id;
    this.baseUrl = cfg.baseUrl ?? DEFAULT_BASE_URL;
    this.apiKey = cfg.apiKeyEnv ? process.env[cfg.apiKeyEnv] : undefined;
    this.headers = cfg.headers ?? {};
    this.timeoutMs = cfg.timeoutMs;
  }

  private buildBody(request: ChatRequest, targetModel: string, stream: boolean) {
    const messages: Array<{ role: string; content: string }> = [];
    if (request.system) messages.push({ role: 'system', content: request.system });
    for (const m of request.messages) {
      messages.push({ role: m.role, content: flattenToText(m) });
    }

    return {
      model: targetModel,
      messages,
      stream,
      options: {
        temperature: request.temperature,
        top_p: request.topP,
        stop: request.stopSequences,
        num_predict: request.maxTokens
      }
    };
  }

  private async send(body: unknown): Promise<Response> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(`${this.baseUrl}/api/chat`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(this.apiKey ? { authorization: `Bearer ${this.apiKey}` } : {}),
          ...this.headers
        },
        body: JSON.stringify(body),
        signal: controller.signal
      });

      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw makeProviderError(
          this.id,
          `Ollama API error ${res.status}: ${text.slice(0, 500)}`,
          res.status,
          res.status >= 500
        );
      }
      return res;
    } finally {
      clearTimeout(timeout);
    }
  }

  async chat(request: ChatRequest, targetModel: string): Promise<ChatResponse> {
    const res = await this.send(this.buildBody(request, targetModel, false));
    const json = (await res.json()) as OllamaChatResponse;
    return {
      id: `ollama-${Date.now()}`,
      model: json.model,
      role: 'assistant',
      content: [{ type: 'text', text: json.message?.content ?? '' }],
      stopReason: json.done ? 'end_turn' : 'max_tokens',
      usage: {
        inputTokens: json.prompt_eval_count ?? 0,
        outputTokens: json.eval_count ?? 0
      }
    };
  }

  async *chatStream(
    request: ChatRequest,
    targetModel: string
  ): AsyncGenerator<StreamEvent, void, unknown> {
    const res = await this.send(this.buildBody(request, targetModel, true));
    if (!res.body) {
      yield { type: 'error', message: 'Ollama stream returned no body' };
      return;
    }

    const id = `ollama-${Date.now()}`;
    yield { type: 'message_start', id, model: targetModel };

    // Ollama streams newline-delimited JSON, not SSE.
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let newlineIndex: number;
        while ((newlineIndex = buffer.indexOf('\n')) !== -1) {
          const line = buffer.slice(0, newlineIndex).trim();
          buffer = buffer.slice(newlineIndex + 1);
          if (!line) continue;

          const chunk = JSON.parse(line) as OllamaChatResponse;
          if (chunk.message?.content) {
            yield { type: 'text_delta', text: chunk.message.content };
          }
          if (chunk.done) {
            yield {
              type: 'message_stop',
              stopReason: 'end_turn',
              usage: {
                inputTokens: chunk.prompt_eval_count ?? 0,
                outputTokens: chunk.eval_count ?? 0
              }
            };
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  }
}

function flattenToText(m: ChatMessage): string {
  return m.content
    .map((p) => {
      if (p.type === 'text') return p.text;
      if (p.type === 'tool_result') return p.content;
      return `[tool_use:${p.name}] ${JSON.stringify(p.input)}`;
    })
    .join('\n');
}

interface OllamaChatResponse {
  model: string;
  message?: { role: string; content: string };
  done: boolean;
  prompt_eval_count?: number;
  eval_count?: number;
}
