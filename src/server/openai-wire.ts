/**
 * Translates between the OpenAI Chat Completions wire format and our
 * neutral types, so tools built against OpenAI's API (or any tool that
 * lets you set a custom "OpenAI base URL") can point at ai-router too.
 */
import type { Response } from 'express';
import type { ChatMessage, ChatRequest, ChatResponse, StreamEvent } from '../types/common.js';

export function parseOpenAIRequest(body: OpenAIWireRequest): ChatRequest {
  const systemMessage = body.messages.find((m) => m.role === 'system');
  const rest = body.messages.filter((m) => m.role !== 'system');

  return {
    model: body.model,
    system: systemMessage ? contentToText(systemMessage.content) : undefined,
    maxTokens: body.max_tokens,
    temperature: body.temperature,
    topP: body.top_p,
    stopSequences: typeof body.stop === 'string' ? [body.stop] : body.stop,
    stream: body.stream,
    messages: rest.map(parseMessage),
    tools: body.tools?.map((t) => ({
      name: t.function.name,
      description: t.function.description,
      inputSchema: t.function.parameters
    }))
  };
}

function parseMessage(m: OpenAIWireMessage): ChatMessage {
  if (m.role === 'tool') {
    return {
      role: 'tool',
      content: [
        { type: 'tool_result', toolUseId: m.tool_call_id ?? '', content: contentToText(m.content) }
      ]
    };
  }

  const content: ChatMessage['content'] = [];
  const text = contentToText(m.content);
  if (text) content.push({ type: 'text', text });
  for (const call of m.tool_calls ?? []) {
    content.push({
      type: 'tool_use',
      id: call.id,
      name: call.function.name,
      input: safeParseJSON(call.function.arguments)
    });
  }
  return { role: m.role === 'assistant' ? 'assistant' : 'user', content };
}

function contentToText(content: string | null | undefined): string {
  return content ?? '';
}

function safeParseJSON(s: string): Record<string, unknown> {
  try {
    return JSON.parse(s);
  } catch {
    return {};
  }
}

export function toOpenAIResponse(resp: ChatResponse): OpenAIWireResponse {
  const textParts = resp.content.filter(
    (p): p is Extract<typeof p, { type: 'text' }> => p.type === 'text'
  );
  const toolParts = resp.content.filter(
    (p): p is Extract<typeof p, { type: 'tool_use' }> => p.type === 'tool_use'
  );

  return {
    id: resp.id,
    object: 'chat.completion',
    model: resp.model,
    choices: [
      {
        index: 0,
        message: {
          role: 'assistant',
          content: textParts.map((p) => p.text).join('\n') || null,
          tool_calls:
            toolParts.length > 0
              ? toolParts.map((p) => ({
                  id: p.id,
                  type: 'function',
                  function: { name: p.name, arguments: JSON.stringify(p.input) }
                }))
              : undefined
        },
        finish_reason: mapStopReason(resp.stopReason)
      }
    ],
    usage: {
      prompt_tokens: resp.usage.inputTokens,
      completion_tokens: resp.usage.outputTokens,
      total_tokens: resp.usage.inputTokens + resp.usage.outputTokens
    }
  };
}

function mapStopReason(reason: ChatResponse['stopReason']): string {
  switch (reason) {
    case 'max_tokens':
      return 'length';
    case 'tool_use':
      return 'tool_calls';
    default:
      return 'stop';
  }
}

/** Writes a neutral stream of events back out as real OpenAI-style SSE chunks. */
export async function pipeAsOpenAISSE(
  res: Response,
  events: AsyncGenerator<StreamEvent, void, unknown>
): Promise<void> {
  res.setHeader('content-type', 'text/event-stream');
  res.setHeader('cache-control', 'no-cache');
  res.setHeader('connection', 'keep-alive');

  let id = '';
  let model = '';

  const send = (chunk: unknown) => {
    res.write(`data: ${JSON.stringify(chunk)}\n\n`);
  };

  for await (const event of events) {
    switch (event.type) {
      case 'message_start':
        id = event.id;
        model = event.model;
        break;
      case 'text_delta':
        send({
          id,
          object: 'chat.completion.chunk',
          model,
          choices: [{ index: 0, delta: { content: event.text }, finish_reason: null }]
        });
        break;
      case 'tool_use_start':
        send({
          id,
          object: 'chat.completion.chunk',
          model,
          choices: [
            {
              index: 0,
              delta: {
                tool_calls: [
                  { index: 0, id: event.id, function: { name: event.name, arguments: '' } }
                ]
              },
              finish_reason: null
            }
          ]
        });
        break;
      case 'tool_use_delta':
        send({
          id,
          object: 'chat.completion.chunk',
          model,
          choices: [
            {
              index: 0,
              delta: { tool_calls: [{ index: 0, function: { arguments: event.partialInput } }] },
              finish_reason: null
            }
          ]
        });
        break;
      case 'message_stop':
        send({
          id,
          object: 'chat.completion.chunk',
          model,
          choices: [{ index: 0, delta: {}, finish_reason: mapStopReason(event.stopReason) }]
        });
        res.write('data: [DONE]\n\n');
        break;
      case 'error':
        send({ error: { message: event.message } });
        break;
    }
  }

  res.end();
}

export function sendOpenAIError(res: Response, status: number, message: string): void {
  res.status(status).json({ error: { message, type: 'api_error' } });
}

// --- Wire shapes (subset of the real OpenAI API we accept/emit) ---

interface OpenAIWireMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_call_id?: string;
  tool_calls?: Array<{ id: string; function: { name: string; arguments: string } }>;
}

export interface OpenAIWireRequest {
  model: string;
  messages: OpenAIWireMessage[];
  max_tokens?: number;
  temperature?: number;
  top_p?: number;
  stop?: string | string[];
  stream?: boolean;
  tools?: Array<{
    type: 'function';
    function: { name: string; description?: string; parameters: Record<string, unknown> };
  }>;
}

interface OpenAIWireResponse {
  id: string;
  object: 'chat.completion';
  model: string;
  choices: Array<{
    index: number;
    message: {
      role: 'assistant';
      content: string | null;
      tool_calls?: Array<{
        id: string;
        type: 'function';
        function: { name: string; arguments: string };
      }>;
    };
    finish_reason: string;
  }>;
  usage: { prompt_tokens: number; completion_tokens: number; total_tokens: number };
}
