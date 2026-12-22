import { describe, expect, it } from 'vitest';
import {
  parseAnthropicRequest,
  toAnthropicResponse,
  type AnthropicWireRequest
} from '../src/server/anthropic-wire.js';
import type { ChatResponse } from '../src/types/common.js';

describe('parseAnthropicRequest', () => {
  it('parses a simple text request', () => {
    const wire: AnthropicWireRequest = {
      model: 'claude-sonnet-4-5',
      system: 'You are helpful.',
      max_tokens: 1024,
      messages: [{ role: 'user', content: 'hello there' }]
    };
    const result = parseAnthropicRequest(wire);
    expect(result.model).toBe('claude-sonnet-4-5');
    expect(result.system).toBe('You are helpful.');
    expect(result.maxTokens).toBe(1024);
    expect(result.messages).toEqual([
      { role: 'user', content: [{ type: 'text', text: 'hello there' }] }
    ]);
  });

  it('parses content-block messages including tool_use and tool_result', () => {
    const wire: AnthropicWireRequest = {
      model: 'claude-sonnet-4-5',
      messages: [
        {
          role: 'assistant',
          content: [{ type: 'tool_use', id: 't1', name: 'search', input: { q: 'cats' } }]
        },
        {
          role: 'user',
          content: [{ type: 'tool_result', tool_use_id: 't1', content: 'results here' }]
        }
      ]
    };
    const result = parseAnthropicRequest(wire);
    expect(result.messages[0]?.content[0]).toEqual({
      type: 'tool_use',
      id: 't1',
      name: 'search',
      input: { q: 'cats' }
    });
    expect(result.messages[1]?.content[0]).toEqual({
      type: 'tool_result',
      toolUseId: 't1',
      content: 'results here',
      isError: undefined
    });
  });

  it('carries tool definitions through', () => {
    const wire: AnthropicWireRequest = {
      model: 'claude-sonnet-4-5',
      messages: [],
      tools: [{ name: 'search', description: 'web search', input_schema: { type: 'object' } }]
    };
    const result = parseAnthropicRequest(wire);
    expect(result.tools).toEqual([
      { name: 'search', description: 'web search', inputSchema: { type: 'object' } }
    ]);
  });
});

describe('toAnthropicResponse', () => {
  it('converts a neutral response into Anthropic wire shape', () => {
    const resp: ChatResponse = {
      id: 'msg_1',
      model: 'claude-sonnet-4-5',
      role: 'assistant',
      content: [{ type: 'text', text: 'hi!' }],
      stopReason: 'end_turn',
      usage: { inputTokens: 10, outputTokens: 5 }
    };
    const wire = toAnthropicResponse(resp);
    expect(wire).toEqual({
      id: 'msg_1',
      type: 'message',
      role: 'assistant',
      model: 'claude-sonnet-4-5',
      content: [{ type: 'text', text: 'hi!' }],
      stop_reason: 'end_turn',
      usage: { input_tokens: 10, output_tokens: 5 }
    });
  });
});
