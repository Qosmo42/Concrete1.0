import { describe, expect, it, vi } from 'vitest';
import { Router, resolveTargets, RouterError } from '../src/core/router.js';
import type { Provider } from '../src/providers/base.js';
import type { ChatRequest, ChatResponse, StreamEvent } from '../src/types/common.js';
import { makeProviderError } from '../src/types/common.js';
import type { Config, RouteConfig } from '../src/types/config.js';
import { createLogger } from '../src/utils/logger.js';

const silentLogger = createLogger('silent');

function req(model: string): ChatRequest {
  return { model, messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }] };
}

function fakeResponse(id: string): ChatResponse {
  return {
    id,
    model: id,
    role: 'assistant',
    content: [{ type: 'text', text: 'ok' }],
    stopReason: 'end_turn',
    usage: { inputTokens: 1, outputTokens: 1 }
  };
}

describe('resolveTargets', () => {
  const routes: RouteConfig[] = [
    { match: 'claude-*', targets: [{ provider: 'anthropic', model: 'claude-sonnet-4-5' }] },
    { match: 'exact-model', targets: [{ provider: 'openai', model: 'gpt-4.1' }] },
    { match: '*', targets: [{ provider: 'local', model: 'qwen' }] }
  ];

  it('matches an exact pattern before falling through', () => {
    expect(resolveTargets(routes, 'exact-model')).toEqual([
      { providerId: 'openai', model: 'gpt-4.1' }
    ]);
  });

  it('matches a trailing-wildcard prefix pattern', () => {
    expect(resolveTargets(routes, 'claude-opus-4')).toEqual([
      { providerId: 'anthropic', model: 'claude-sonnet-4-5' }
    ]);
  });

  it('falls back to the catch-all "*" route', () => {
    expect(resolveTargets(routes, 'something-unrelated')).toEqual([
      { providerId: 'local', model: 'qwen' }
    ]);
  });

  it('throws when nothing matches and there is no catch-all', () => {
    const noCatchAll = routes.slice(0, 2);
    expect(() => resolveTargets(noCatchAll, 'nope')).toThrow(/No route matches/);
  });
});

function makeConfig(overrides: Partial<Config> = {}): Config {
  return {
    port: 8787,
    logLevel: 'info',
    providers: [],
    routes: [{ match: '*', targets: [{ provider: 'primary', model: 'm1' }] }],
    retry: { maxAttemptsPerTarget: 2, backoffMs: 0 },
    ...overrides
  };
}

describe('Router.chat', () => {
  it("returns the first successful target's response", async () => {
    const provider: Provider = {
      id: 'primary',
      kind: 'test',
      chat: vi.fn().mockResolvedValue(fakeResponse('primary-ok')),
      chatStream: vi.fn()
    };
    const router = new Router(new Map([['primary', provider]]), makeConfig(), silentLogger);

    const result = await router.chat(req('anything'));
    expect(result.id).toBe('primary-ok');
    expect(provider.chat).toHaveBeenCalledTimes(1);
  });

  it('retries a retryable failure up to maxAttemptsPerTarget before giving up on that target', async () => {
    const chat = vi
      .fn()
      .mockRejectedValueOnce(makeProviderError('primary', 'rate limited', 429, true))
      .mockResolvedValueOnce(fakeResponse('primary-ok'));
    const provider: Provider = { id: 'primary', kind: 'test', chat, chatStream: vi.fn() };
    const router = new Router(new Map([['primary', provider]]), makeConfig(), silentLogger);

    const result = await router.chat(req('anything'));
    expect(result.id).toBe('primary-ok');
    expect(chat).toHaveBeenCalledTimes(2);
  });

  it('falls through to the next target when the first is exhausted', async () => {
    const primary: Provider = {
      id: 'primary',
      kind: 'test',
      chat: vi.fn().mockRejectedValue(makeProviderError('primary', 'down', 500, true)),
      chatStream: vi.fn()
    };
    const backup: Provider = {
      id: 'backup',
      kind: 'test',
      chat: vi.fn().mockResolvedValue(fakeResponse('backup-ok')),
      chatStream: vi.fn()
    };
    const config = makeConfig({
      routes: [
        {
          match: '*',
          targets: [
            { provider: 'primary', model: 'm1' },
            { provider: 'backup', model: 'm2' }
          ]
        }
      ]
    });
    const router = new Router(
      new Map([
        ['primary', primary],
        ['backup', backup]
      ]),
      config,
      silentLogger
    );

    const result = await router.chat(req('anything'));
    expect(result.id).toBe('backup-ok');
    expect(primary.chat).toHaveBeenCalledTimes(2); // maxAttemptsPerTarget
    expect(backup.chat).toHaveBeenCalledTimes(1);
  });

  it('does not retry a non-retryable failure, and moves straight to the next target', async () => {
    const primary: Provider = {
      id: 'primary',
      kind: 'test',
      chat: vi.fn().mockRejectedValue(makeProviderError('primary', 'bad request', 400, false)),
      chatStream: vi.fn()
    };
    const backup: Provider = {
      id: 'backup',
      kind: 'test',
      chat: vi.fn().mockResolvedValue(fakeResponse('backup-ok')),
      chatStream: vi.fn()
    };
    const config = makeConfig({
      routes: [
        {
          match: '*',
          targets: [
            { provider: 'primary', model: 'm1' },
            { provider: 'backup', model: 'm2' }
          ]
        }
      ]
    });
    const router = new Router(
      new Map([
        ['primary', primary],
        ['backup', backup]
      ]),
      config,
      silentLogger
    );

    await router.chat(req('anything'));
    expect(primary.chat).toHaveBeenCalledTimes(1);
  });

  it('throws RouterError with per-target attempt details when every target fails', async () => {
    const provider: Provider = {
      id: 'primary',
      kind: 'test',
      chat: vi.fn().mockRejectedValue(makeProviderError('primary', 'nope', 500, false)),
      chatStream: vi.fn()
    };
    const router = new Router(new Map([['primary', provider]]), makeConfig(), silentLogger);

    await expect(router.chat(req('anything'))).rejects.toBeInstanceOf(RouterError);
    try {
      await router.chat(req('anything'));
      expect.fail('expected RouterError');
    } catch (err) {
      expect(err).toBeInstanceOf(RouterError);
      expect((err as RouterError).attempts).toHaveLength(1);
      expect((err as RouterError).attempts[0]?.providerId).toBe('primary');
    }
  });
});

describe('Router.chatStream', () => {
  it('yields events from the first working target', async () => {
    async function* events(): AsyncGenerator<StreamEvent, void, unknown> {
      yield { type: 'message_start', id: 'x', model: 'm' };
      yield { type: 'text_delta', text: 'hello' };
    }
    const provider: Provider = {
      id: 'primary',
      kind: 'test',
      chat: vi.fn(),
      chatStream: vi.fn().mockReturnValue(events())
    };
    const router = new Router(new Map([['primary', provider]]), makeConfig(), silentLogger);

    const collected: StreamEvent[] = [];
    for await (const evt of router.chatStream(req('anything'))) collected.push(evt);

    expect(collected).toHaveLength(2);
    expect(collected[0]).toEqual({ type: 'message_start', id: 'x', model: 'm' });
  });
});
