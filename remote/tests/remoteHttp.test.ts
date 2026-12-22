import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { FitAuthError, type FitTokenVerifier } from '../src/auth.js';
import { CALLBACK_SIGNATURE_HEADER, verifyCallbackSignature } from '../src/callback.js';
import { LiteLLMClient } from '../src/litellm.js';
import { createApp } from '../src/server.js';
import type {
  RemoteJobStatus,
  RemoteRunCallbackPayload,
  RemoteRunRequest,
} from '../src/types.js';

const TEST_SECRET = 'test-hmac-secret-do-not-use-in-prod-987654321';
const TEST_MASTER_KEY = 'sk-litellm-super-secret-master-key';
const TEST_VIRTUAL_KEY = 'sk-litellm-virtual-run-key-001';
const VALID_FIT_TOKEN = 'valid-fit-jwt-token';

interface RecordedFetchCall {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string;
}

function makeStubVerifier(validToken = VALID_FIT_TOKEN): FitTokenVerifier {
  return {
    async verify(token: string) {
      if (token !== validToken) {
        throw new FitAuthError('Invalid token');
      }
      return {
        appId: 'ari:cloud:ecosystem::app/test-app',
        cloudId: 'cloud-123',
        sub: 'user-abc',
      };
    },
  };
}

function normalizeHeaders(headers?: HeadersInit): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headers) return out;
  const h = new Headers(headers);
  h.forEach((value, key) => {
    out[key.toLowerCase()] = value;
  });
  return out;
}

function makeBaseRunRequest(overrides: Partial<RemoteRunRequest> = {}): RemoteRunRequest {
  return {
    runId: 'run-001',
    cloudId: 'cloud-123',
    accountId: 'acc-42',
    actorName: 'Ada Lovelace',
    issue: {
      issueKey: 'ENG-101',
      projectKey: 'ENG',
      summary: 'Implement budget hold expiration',
      description: 'Expire stale RUNNING runs after 15 minutes so budgets unlock automatically.',
      comments: [
        {
          author: 'Grace Hopper',
          body: 'Make sure reconciliation stays idempotent.',
          created: '2026-12-19T00:00:00Z',
        },
      ],
      acceptanceCriteria: 'Runs older than 15 minutes transition to EXPIRED.',
    },
    agent: 'claude',
    backingModel: 'claude-agent-default',
    deliverableStyle: 'plan',
    instructions: 'Focus on minimal diff and unit tests.',
    executionMode: 'live',
    effectiveCeilingUsd: 1.25,
    workspacePath: '/workspace/slopwatcher',
    callbackUrl: 'https://forge.example/callback',
    ...overrides,
  };
}

async function waitForCallbackOrJob(
  app: ReturnType<typeof createApp>,
  remoteJobId: string,
  checkDone?: () => boolean,
  timeoutMs = 3000
): Promise<RemoteJobStatus> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const res = await request(app)
      .get(`/api/runs/${remoteJobId}`)
      .set('Authorization', `Bearer ${VALID_FIT_TOKEN}`);
    if (res.status === 200) {
      const status = res.body as RemoteJobStatus;
      if (status.status !== 'RUNNING' && (!checkDone || checkDone())) {
        return status;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  throw new Error(`Timed out waiting for remote job ${remoteJobId}`);
}

describe('Forge Remote HTTP API', () => {
  it('GET /health returns boolean flags with zero secret leakage', async () => {
    const litellmClient = new LiteLLMClient({
      baseUrl: 'http://litellm:4000',
      masterKey: TEST_MASTER_KEY,
      fetchFn: async () => new Response('{}', { status: 200 }),
    });

    const app = createApp({
      authVerifier: makeStubVerifier(),
      litellmClient,
      callbackSecret: TEST_SECRET,
      healthFlags: {
        litellmConfigured: true,
        geminiConfigured: true,
        anthropicConfigured: false,
        openaiConfigured: false,
      },
    });

    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: 'ok',
      litellmConfigured: true,
      geminiConfigured: true,
      anthropicConfigured: false,
      openaiConfigured: false,
    });
    const raw = JSON.stringify(res.body);
    expect(raw).not.toContain(TEST_MASTER_KEY);
    expect(raw).not.toContain(TEST_SECRET);
  });

  it('rejects missing or invalid FIT tokens with HTTP 401 on POST and GET', async () => {
    const litellmClient = new LiteLLMClient({
      baseUrl: 'http://litellm:4000',
      masterKey: TEST_MASTER_KEY,
      fetchFn: async () => new Response('{}', { status: 200 }),
    });

    const app = createApp({
      authVerifier: makeStubVerifier(),
      litellmClient,
      callbackSecret: TEST_SECRET,
      healthFlags: {
        litellmConfigured: true,
        geminiConfigured: true,
        anthropicConfigured: false,
        openaiConfigured: false,
      },
    });

    const missingPost = await request(app).post('/api/runs').send(makeBaseRunRequest());
    expect(missingPost.status).toBe(401);

    const invalidPost = await request(app)
      .post('/api/runs')
      .set('Authorization', 'Bearer bad-token-value')
      .send(makeBaseRunRequest());
    expect(invalidPost.status).toBe(401);
    expect(JSON.stringify(invalidPost.body)).not.toContain('bad-token-value');

    const missingGet = await request(app).get('/api/runs/some-job-id');
    expect(missingGet.status).toBe(401);

    const invalidGet = await request(app)
      .get('/api/runs/some-job-id')
      .set('Authorization', 'Bearer wrong-jwt');
    expect(invalidGet.status).toBe(401);
  });

  it('executes Claude runs via LiteLLM /v1/messages with virtual key max_budget, actual cost, and valid HMAC callback', async () => {
    const calls: RecordedFetchCall[] = [];
    let callbackCall: RecordedFetchCall | null = null;

    const fakeFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const recorded: RecordedFetchCall = {
        url,
        method: init?.method ?? 'GET',
        headers: normalizeHeaders(init?.headers),
        body: typeof init?.body === 'string' ? init.body : '',
      };
      calls.push(recorded);

      if (url.endsWith('/key/generate')) {
        return new Response(JSON.stringify({ key: TEST_VIRTUAL_KEY }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      if (url.endsWith('/v1/messages')) {
        return new Response(
          JSON.stringify({
            id: 'msg_123',
            model: 'gemini/gemini-2.5-flash',
            content: [{ type: 'text', text: '## Claude Plan\n1. Expire stale holds.' }],
            usage: {
              input_tokens: 1200,
              output_tokens: 450,
              cache_read_input_tokens: 300,
            },
          }),
          {
            status: 200,
            headers: {
              'Content-Type': 'application/json',
              'x-litellm-response-cost': '0.004321',
            },
          }
        );
      }

      if (url === 'https://forge.example/callback') {
        callbackCall = recorded;
        return new Response(JSON.stringify({ received: true }), { status: 200 });
      }

      return new Response('Not found', { status: 404 });
    };

    const litellmClient = new LiteLLMClient({
      baseUrl: 'http://litellm:4000',
      masterKey: TEST_MASTER_KEY,
      fetchFn: fakeFetch,
    });

    const app = createApp({
      authVerifier: makeStubVerifier(),
      litellmClient,
      callbackSecret: TEST_SECRET,
      fetchFn: fakeFetch,
      healthFlags: {
        litellmConfigured: true,
        geminiConfigured: true,
        anthropicConfigured: false,
        openaiConfigured: false,
      },
    });

    const startRes = await request(app)
      .post('/api/runs')
      .set('Authorization', `Bearer ${VALID_FIT_TOKEN}`)
      .send(makeBaseRunRequest({ agent: 'claude', effectiveCeilingUsd: 1.25 }));

    expect(startRes.status).toBe(202);
    expect(startRes.body.status).toBe('RUNNING');
    expect(typeof startRes.body.remoteJobId).toBe('string');

    const remoteJobId = startRes.body.remoteJobId as string;
    const job = await waitForCallbackOrJob(app, remoteJobId, () => callbackCall !== null);

    expect(job.status).toBe('COMPLETED');
    expect(job.deliverable).toContain('## Claude Plan');
    expect(job.usage).toEqual({
      inputTokens: 1200,
      outputTokens: 450,
      cachedTokens: 300,
      costUsd: 0.004321,
      costBasis: 'actual',
      backingModel: 'gemini/gemini-2.5-flash',
    });

    // Verify virtual key creation with max_budget and metadata
    const keyCall = calls.find((c) => c.url.endsWith('/key/generate'));
    expect(keyCall).toBeDefined();
    expect(keyCall?.headers.authorization).toBe(`Bearer ${TEST_MASTER_KEY}`);
    const keyBody = JSON.parse(keyCall!.body) as {
      max_budget: number;
      metadata: Record<string, unknown>;
    };
    expect(keyBody.max_budget).toBe(1.25);
    expect(keyBody.metadata).toMatchObject({
      user: 'acc-42',
      team_id: 'ENG',
      issueKey: 'ENG-101',
      agent: 'claude',
      runId: 'run-001',
    });

    // Verify /v1/messages call uses the scoped virtual key
    const messagesCall = calls.find((c) => c.url.endsWith('/v1/messages'));
    expect(messagesCall).toBeDefined();
    expect(messagesCall?.headers['x-api-key']).toBe(TEST_VIRTUAL_KEY);
    expect(messagesCall?.body).toContain('ENG-101');
    expect(messagesCall?.body).toContain('Implement budget hold expiration');

    // Verify HMAC-signed callback
    expect(callbackCall).not.toBeNull();
    const sigHeader = callbackCall!.headers[CALLBACK_SIGNATURE_HEADER.toLowerCase()];
    expect(sigHeader).toMatch(/^sha256=[0-9a-f]{64}$/);
    expect(verifyCallbackSignature(callbackCall!.body, sigHeader, TEST_SECRET)).toBe(true);
    expect(verifyCallbackSignature(callbackCall!.body, sigHeader, 'wrong-secret')).toBe(false);

    const callbackPayload = JSON.parse(callbackCall!.body) as RemoteRunCallbackPayload;
    expect(callbackPayload.runId).toBe('run-001');
    expect(callbackPayload.remoteJobId).toBe(remoteJobId);
    expect(callbackPayload.status).toBe('COMPLETED');
    expect(callbackPayload.usage.costBasis).toBe('actual');
    expect(callbackPayload.usage.costUsd).toBe(0.004321);
  });

  it('executes Codex runs via LiteLLM /v1/responses and falls back to estimated cost when header cost is missing', async () => {
    const calls: RecordedFetchCall[] = [];
    let callbackCall: RecordedFetchCall | null = null;

    const fakeFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const recorded: RecordedFetchCall = {
        url,
        method: init?.method ?? 'GET',
        headers: normalizeHeaders(init?.headers),
        body: typeof init?.body === 'string' ? init.body : '',
      };
      calls.push(recorded);

      // Simulate virtual key endpoint disabled -> should fall back to master key cleanly.
      if (url.endsWith('/key/generate')) {
        return new Response('Virtual keys disabled', { status: 404 });
      }

      if (url.endsWith('/v1/responses')) {
        return new Response(
          JSON.stringify({
            id: 'resp_456',
            model: 'gemini/gemini-2.5-pro',
            output: [
              {
                type: 'message',
                content: [{ type: 'output_text', text: '```diff\n+ expireStaleRuns()\n```' }],
              },
            ],
            usage: {
              input_tokens: 2000,
              output_tokens: 800,
              input_tokens_details: { cached_tokens: 500 },
            },
          }),
          {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }
        );
      }

      if (url === 'https://forge.example/callback') {
        callbackCall = recorded;
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }

      return new Response('Not found', { status: 404 });
    };

    const litellmClient = new LiteLLMClient({
      baseUrl: 'http://litellm:4000',
      masterKey: TEST_MASTER_KEY,
      fetchFn: fakeFetch,
    });

    const app = createApp({
      authVerifier: makeStubVerifier(),
      litellmClient,
      callbackSecret: TEST_SECRET,
      fetchFn: fakeFetch,
      healthFlags: {
        litellmConfigured: true,
        geminiConfigured: true,
        anthropicConfigured: false,
        openaiConfigured: false,
      },
    });

    const startRes = await request(app)
      .post('/api/runs')
      .set('Authorization', `Bearer ${VALID_FIT_TOKEN}`)
      .send(
        makeBaseRunRequest({
          runId: 'run-codex-1',
          agent: 'codex',
          backingModel: 'codex-agent-default',
          deliverableStyle: 'diff',
        })
      );

    expect(startRes.status).toBe(202);
    const job = await waitForCallbackOrJob(
      app,
      startRes.body.remoteJobId as string,
      () => callbackCall !== null
    );

    expect(job.status).toBe('COMPLETED');
    expect(job.deliverable).toContain('expireStaleRuns()');
    expect(job.usage).toEqual({
      inputTokens: 2000,
      outputTokens: 800,
      cachedTokens: 500,
      costUsd: null,
      costBasis: 'estimated',
      backingModel: 'gemini/gemini-2.5-pro',
    });

    const responsesCall = calls.find((c) => c.url.endsWith('/v1/responses'));
    expect(responsesCall).toBeDefined();
    expect(responsesCall?.headers.authorization).toBe(`Bearer ${TEST_MASTER_KEY}`);
    expect(callbackCall).not.toBeNull();
    expect(
      verifyCallbackSignature(
        callbackCall!.body,
        callbackCall!.headers[CALLBACK_SIGNATURE_HEADER.toLowerCase()],
        TEST_SECRET
      )
    ).toBe(true);
  });

  it('maps LiteLLM budget-exceeded errors to CAPPED status', async () => {
    let callbackPayload: RemoteRunCallbackPayload | null = null;

    const fakeFetch: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/key/generate')) {
        return new Response(JSON.stringify({ key: TEST_VIRTUAL_KEY }), { status: 200 });
      }
      if (url.endsWith('/v1/messages')) {
        return new Response(
          JSON.stringify({
            error: { message: 'Budget has been exceeded! Current cost: 1.30, max_budget: 1.25' },
          }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url === 'https://forge.example/callback') {
        callbackPayload = JSON.parse(String(init?.body)) as RemoteRunCallbackPayload;
        return new Response('ok', { status: 200 });
      }
      return new Response('not found', { status: 404 });
    };

    const litellmClient = new LiteLLMClient({
      baseUrl: 'http://litellm:4000',
      masterKey: TEST_MASTER_KEY,
      fetchFn: fakeFetch,
    });

    const app = createApp({
      authVerifier: makeStubVerifier(),
      litellmClient,
      callbackSecret: TEST_SECRET,
      fetchFn: fakeFetch,
      healthFlags: {
        litellmConfigured: true,
        geminiConfigured: true,
        anthropicConfigured: false,
        openaiConfigured: false,
      },
    });

    const startRes = await request(app)
      .post('/api/runs')
      .set('Authorization', `Bearer ${VALID_FIT_TOKEN}`)
      .send(makeBaseRunRequest({ runId: 'run-capped-1', agent: 'claude' }));

    expect(startRes.status).toBe(202);
    const job = await waitForCallbackOrJob(
      app,
      startRes.body.remoteJobId as string,
      () => callbackPayload !== null
    );

    expect(job.status).toBe('CAPPED');
    expect(job.deliverable).toBeNull();
    expect(job.errorMessage).toMatch(/budget/i);
    expect(callbackPayload?.status).toBe('CAPPED');
  });

  it('returns 404 for unknown remoteJobId on GET /api/runs/:remoteJobId', async () => {
    const litellmClient = new LiteLLMClient({
      baseUrl: 'http://litellm:4000',
      masterKey: TEST_MASTER_KEY,
      fetchFn: async () => new Response('{}', { status: 200 }),
    });

    const app = createApp({
      authVerifier: makeStubVerifier(),
      litellmClient,
      callbackSecret: TEST_SECRET,
      healthFlags: {
        litellmConfigured: true,
        geminiConfigured: true,
        anthropicConfigured: false,
        openaiConfigured: false,
      },
    });

    const res = await request(app)
      .get('/api/runs/does-not-exist')
      .set('Authorization', `Bearer ${VALID_FIT_TOKEN}`);
    expect(res.status).toBe(404);
  });

  it('executes simulated mode deterministically with costBasis simulated and zero LiteLLM calls', async () => {
    let litellmCalled = false;
    const fakeFetch: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.startsWith('http://litellm:4000')) {
        litellmCalled = true;
      }
      return new Response('ok', { status: 200 });
    };

    const litellmClient = new LiteLLMClient({
      baseUrl: 'http://litellm:4000',
      masterKey: TEST_MASTER_KEY,
      fetchFn: fakeFetch,
    });

    const app = createApp({
      authVerifier: makeStubVerifier(),
      litellmClient,
      callbackSecret: TEST_SECRET,
      fetchFn: fakeFetch,
      healthFlags: {
        litellmConfigured: false,
        geminiConfigured: false,
        anthropicConfigured: false,
        openaiConfigured: false,
      },
    });

    const payload = makeBaseRunRequest({
      runId: 'run-sim-1',
      executionMode: 'simulated',
      callbackUrl: null,
    });

    const start1 = await request(app)
      .post('/api/runs')
      .set('Authorization', `Bearer ${VALID_FIT_TOKEN}`)
      .send(payload);
    const start2 = await request(app)
      .post('/api/runs')
      .set('Authorization', `Bearer ${VALID_FIT_TOKEN}`)
      .send({ ...payload, runId: 'run-sim-2' });

    expect(start1.status).toBe(202);
    expect(start2.status).toBe(202);

    const job1 = await waitForCallbackOrJob(app, start1.body.remoteJobId as string);
    const job2 = await waitForCallbackOrJob(app, start2.body.remoteJobId as string);

    expect(litellmCalled).toBe(false);
    expect(job1.status).toBe('COMPLETED');
    expect(job1.usage?.costBasis).toBe('simulated');
    expect(job1.deliverable).toBe(job2.deliverable);
    expect(job1.usage).toEqual(job2.usage);
  });
});
