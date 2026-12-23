import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';

import { createRoutes } from '../lib/routes.js';

async function withServer(deps, fn) {
  const handler = createRoutes(deps);
  const server = createServer((req, res) => {
    void handler(req, res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const silentLogger = { warn() {}, info() {}, error() {} };

function fakeDeps(overrides = {}) {
  const state = {
    version: 1,
    targets: {},
    settings: {},
    offers: [],
    storeStatus: {},
    history: [],
  };
  return {
    version: '0.1.0',
    loadedAt: '2026-12-20T15:00:00.000Z',
    logger: silentLogger,
    getState: async () => state,
    applyTarget: async (boardId, centavos) => {
      if (centavos === null) delete state.targets[boardId];
      else state.targets[boardId] = centavos;
      return state;
    },
    refresh: async () => ({ offers: 0, stores: {} }),
    refreshBoard: async (boardId) => ({ offers: 2, boardId, stores: {} }),
    getSettings: async () => ({ timeoutDirectSegundos: 15 }),
    applySettings: async (patch) => ({ timeoutDirectSegundos: 15, ...patch }),
    mlStatus: async () => ({ hasAppCredentials: false, connected: false, userId: null }),
    mlSaveCredentials: async () => ({ hasAppCredentials: true, connected: false, userId: null }),
    mlExchange: async (code) => ({ connected: true, userId: 9, echo: code }),
    ...overrides,
  };
}

test('health devolve versão e loadedAt', async () => {
  await withServer(fakeDeps(), async (base) => {
    const res = await fetch(`${base}/placas-preco/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.version, '0.1.0');
    assert.equal(body.loadedAt, '2026-12-20T15:00:00.000Z');
  });
});

test('requisição cross-site recebe 403', async () => {
  await withServer(fakeDeps(), async (base) => {
    const res = await fetch(`${base}/placas-preco/state`, {
      headers: { 'sec-fetch-site': 'cross-site' },
    });
    assert.equal(res.status, 403);
  });
});

test('alvo inválido recebe 400 e alvo válido grava', async () => {
  await withServer(fakeDeps(), async (base) => {
    const bad = await fetch(`${base}/placas-preco/target`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ boardId: 'b1', centavos: -10 }),
    });
    assert.equal(bad.status, 400);
    const good = await fetch(`${base}/placas-preco/target`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ boardId: 'b1', centavos: 90000 }),
    });
    assert.equal(good.status, 200);
    const body = await good.json();
    assert.equal(body.targets.b1, 90000);
  });
});

test('status do Mercado Livre devolve só conexão, sem segredos', async () => {
  await withServer(fakeDeps(), async (base) => {
    const res = await fetch(`${base}/placas-preco/mercadolivre/status`);
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.equal(text.includes('secret'), false);
    const body = JSON.parse(text);
    assert.equal(body.connected, false);
    assert.equal(body.hasAppCredentials, false);
  });
});

test('credenciais vazias do aplicativo recebem 400', async () => {
  await withServer(fakeDeps(), async (base) => {
    const res = await fetch(`${base}/placas-preco/mercadolivre/credentials`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ clientId: '', clientSecret: 'x' }),
    });
    assert.equal(res.status, 400);
  });
});

test('troca de código chama o adaptador e devolve conexão', async () => {
  await withServer(fakeDeps(), async (base) => {
    const res = await fetch(`${base}/placas-preco/mercadolivre/exchange`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: 'abc' }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.connected, true);
    assert.equal(body.echo, 'abc');
  });
});

test('atualizar placa recebe boardId e devolve o resumo da coleta', async () => {
  await withServer(fakeDeps(), async (base) => {
    const res = await fetch(`${base}/placas-preco/refresh-board`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ boardId: 'b1' }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.boardId, 'b1');
    assert.equal(body.offers, 2);
  });
});

test('atualizar placa sem boardId recebe 400', async () => {
  await withServer(fakeDeps(), async (base) => {
    const res = await fetch(`${base}/placas-preco/refresh-board`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(res.status, 400);
  });
});

test('rota desconhecida recebe 404', async () => {
  await withServer(fakeDeps(), async (base) => {
    const res = await fetch(`${base}/placas-preco/inexistente`);
    assert.equal(res.status, 404);
  });
});
