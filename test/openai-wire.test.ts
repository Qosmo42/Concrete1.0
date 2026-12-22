import { describe, expect, it } from 'vitest';
import {
  parseOpenAIRequest,
  toOpenAIResponse,
  type OpenAIWireRequest
} from '../src/server/openai-wire.js';
import type { ChatResponse } from '../src/types/common.js';

describe('parseOpenAIRequest', () => {
  it('extracts a system message and keeps the rest as messages', () => {
    const wire: OpenAIWireRequest = {
      model: 'gpt-4.1',
      messages: [
        { role: 'system', content: 'Be concise.' },
        { role: 'user', content: 'hi' }
      ]
    };
    const result = parseOpenAIRequest(wire);
    expect(result.system).toBe('Be concise.');
    expect(result.messages).toEqual([{ role: 'user', content: [{ type: 'text', text: 'hi' }] }]);
  });

  it('parses assistant tool_calls into tool_use parts', () => {
    const wire: OpenAIWireRequest = {
      model: 'gpt-4.1',
      messages: [
        {
          role: 'assistant',
          content: null,
          tool_calls: [{ id: 'call_1', function: { name: 'search', arguments: '{"q":"cats"}' } }]
        }
      ]
    };
    const result = parseOpenAIRequest(wire);
    expect(result.messages[0]?.content[0]).toEqual({
      type: 'tool_use',
      id: 'call_1',
      name: 'search',
      input: { q: 'cats' }
    });
  });

  it('parses a tool-result message', () => {
    const wire: OpenAIWireRequest = {
      model: 'gpt-4.1',
      messages: [{ role: 'tool', content: 'result text', tool_call_id: 'call_1' }]
    };
    const result = parseOpenAIRequest(wire);
    expect(result.messages[0]).toEqual({
      role: 'tool',
      content: [{ type: 'tool_result', toolUseId: 'call_1', content: 'result text' }]
    });
  });
});

describe('toOpenAIResponse', () => {
  it('converts a neutral response into OpenAI chat-completion shape', () => {
    const resp: ChatResponse = {
      id: 'resp_1',
      model: 'gpt-4.1',
      role: 'assistant',
      content: [{ type: 'text', text: 'hi!' }],
      stopReason: 'end_turn',
      usage: { inputTokens: 10, outputTokens: 5 }
    };
    const wire = toOpenAIResponse(resp);
    expect(wire.choices[0]?.message.content).toBe('hi!');
    expect(wire.choices[0]?.finish_reason).toBe('stop');
    expect(wire.usage).toEqual({ prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 });
  });

  it('maps tool_use parts to tool_calls and finish_reason tool_calls', () => {
    const resp: ChatResponse = {
      id: 'resp_2',
      model: 'gpt-4.1',
      role: 'assistant',
      content: [{ type: 'tool_use', id: 'call_1', name: 'search', input: { q: 'cats' } }],
      stopReason: 'tool_use',
      usage: { inputTokens: 1, outputTokens: 1 }
    };
    const wire = toOpenAIResponse(resp);
    expect(wire.choices[0]?.message.tool_calls).toEqual([
      { id: 'call_1', type: 'function', function: { name: 'search', arguments: '{"q":"cats"}' } }
    ]);
    expect(wire.choices[0]?.finish_reason).toBe('tool_calls');
  });
});
