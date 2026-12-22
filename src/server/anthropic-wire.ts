/**
 * Translates between the Anthropic Messages API wire format and our
 * neutral ChatRequest/ChatResponse/StreamEvent types. This is what lets a
 * tool built for the real Claude API (Claude Code, most coding agents)
 * point its base URL at ai-router and keep working unmodified.
 */
import type { Request, Response } from 'express';
import type {
  ChatMessage,
  ChatRequest,
  ChatResponse,
  ContentPart,
  StreamEvent
} from '../types/common.js';

export function parseAnthropicRequest(body: AnthropicWireRequest): ChatRequest {
  return {
    model: body.model,
    system: typeof body.system === 'string' ? body.system : undefined,
    maxTokens: body.max_tokens,
    temperature: body.temperature,
    topP: body.top_p,
    stopSequences: body.stop_sequences,
    stream: body.stream,
    messages: body.messages.map(parseMessage),
    tools: body.tools?.map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.input_schema
    }))
  };
}

function parseMessage(m: AnthropicWireMessage): ChatMessage {
  const content: ContentPart[] =
    typeof m.content === 'string'
      ? [{ type: 'text', text: m.content }]
      : m.content.map((block) => {
          if (block.type === 'text') return { type: 'text', text: block.text };
          if (block.type === 'tool_use') {
            return { type: 'tool_use', id: block.id, name: block.name, input: block.input };
          }
          return {
            type: 'tool_result',
            toolUseId: block.tool_use_id,
            content:
              typeof block.content === 'string' ? block.content : JSON.stringify(block.content),
            isError: block.is_error
          };
        });
  return { role: m.role, content };
}

export function toAnthropicResponse(resp: ChatResponse): AnthropicWireResponse {
  return {
    id: resp.id,
    type: 'message',
    role: 'assistant',
    model: resp.model,
    content: resp.content.map((part) => {
      if (part.type === 'text') return { type: 'text', text: part.text };
      if (part.type === 'tool_use') {
        return { type: 'tool_use', id: part.id, name: part.name, input: part.input };
      }
      return { type: 'text', text: part.content };
    }),
    stop_reason: resp.stopReason,
    usage: { input_tokens: resp.usage.inputTokens, output_tokens: resp.usage.outputTokens }
  };
}

/** Writes a neutral stream of events back out as real Anthropic SSE. */
export async function pipeAsAnthropicSSE(
  res: Response,
  events: AsyncGenerator<StreamEvent, void, unknown>
): Promise<void> {
  res.setHeader('content-type', 'text/event-stream');
  res.setHeader('cache-control', 'no-cache');
  res.setHeader('connection', 'keep-alive');

  const send = (event: string, data: unknown) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  let textBlockOpen = false;

  for await (const event of events) {
    switch (event.type) {
      case 'message_start':
        send('message_start', {
          type: 'message_start',
          message: {
            id: event.id,
            type: 'message',
            role: 'assistant',
            model: event.model,
            content: [],
            stop_reason: null,
            usage: { input_tokens: 0, output_tokens: 0 }
          }
        });
        break;
      case 'text_delta':
        if (!textBlockOpen) {
          send('content_block_start', {
            type: 'content_block_start',
            index: 0,
            content_block: { type: 'text', text: '' }
          });
          textBlockOpen = true;
        }
        send('content_block_delta', {
          type: 'content_block_delta',
          index: 0,
          delta: { type: 'text_delta', text: event.text }
        });
        break;
      case 'tool_use_start':
        send('content_block_start', {
          type: 'content_block_start',
          index: 0,
          content_block: { type: 'tool_use', id: event.id, name: event.name, input: {} }
        });
        break;
      case 'tool_use_delta':
        send('content_block_delta', {
          type: 'content_block_delta',
          index: 0,
          delta: { type: 'input_json_delta', partial_json: event.partialInput }
        });
        break;
      case 'message_stop':
        if (textBlockOpen) {
          send('content_block_stop', { type: 'content_block_stop', index: 0 });
        }
        send('message_delta', {
          type: 'message_delta',
          delta: { stop_reason: event.stopReason },
          usage: { input_tokens: event.usage.inputTokens, output_tokens: event.usage.outputTokens }
        });
        send('message_stop', { type: 'message_stop' });
        break;
      case 'error':
        send('error', { type: 'error', error: { type: 'api_error', message: event.message } });
        break;
    }
  }

  res.end();
}

export function sendAnthropicError(res: Response, status: number, message: string): void {
  res.status(status).json({ type: 'error', error: { type: 'api_error', message } });
}

// --- Wire shapes (subset of the real Anthropic API we accept/emit) ---

type AnthropicWireContentBlock =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  | { type: 'tool_result'; tool_use_id: string; content: string | unknown; is_error?: boolean };

interface AnthropicWireMessage {
  role: 'user' | 'assistant';
  content: string | AnthropicWireContentBlock[];
}

export interface AnthropicWireRequest {
  model: string;
  messages: AnthropicWireMessage[];
  system?: string;
  max_tokens?: number;
  temperature?: number;
  top_p?: number;
  stop_sequences?: string[];
  stream?: boolean;
  tools?: Array<{ name: string; description?: string; input_schema: Record<string, unknown> }>;
}

interface AnthropicWireResponse {
  id: string;
  type: 'message';
  role: 'assistant';
  model: string;
  content: Array<
    | { type: 'text'; text: string }
    | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
  >;
  stop_reason: string;
  usage: { input_tokens: number; output_tokens: number };
}

export type { Request };
