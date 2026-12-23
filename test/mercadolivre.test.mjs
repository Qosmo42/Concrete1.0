import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  createMlAuth,
  exchangeCode,
  parseSearchResults,
  REDIRECT_URI,
  refreshAccessToken,
  searchBoard,
} from '../lib/adapters/mercadolivre.js';

test('endereço de retorno do Mercado Livre usa https', () => {
  assert.match(REDIRECT_URI, /^https:\/\//);
});

const PRIME = {
  id: 'asus-prime-b760m-a-d4',
  nome: 'ASUS Prime B760M-A D4',
  searchTerm: 'B760M-A D4',
  matchSequence: ['b760m', 'a'],
  includeAny: [['d4'], ['ddr4']],
  excludeTokens: ['ddr5'],
};

function item(overrides = {}) {
  return {
    id: 'MLB1',
    title: 'Placa Mãe Asus Prime B760m-a D4 LGA 1700',
    price: 899.99,
    permalink: 'https://produto.mercadolivre.com.br/MLB1',
    condition: 'new',
    seller: { nickname: 'LOJAEXEMPLO' },
    shipping: { international_delivery_mode: 'none' },
    seller_address: { country: { id: 'BR' } },
    ...overrides,
  };
}

test('parseSearchResults aceita anúncio novo nacional da placa certa', () => {
  const offers = parseSearchResults({ results: [item()] }, PRIME);
  assert.equal(offers.length, 1);
  assert.equal(offers[0].pixCentavos, null);
  assert.equal(offers[0].cardCentavos, 89999);
  assert.equal(offers[0].sellerName, 'LOJAEXEMPLO');
});

test('parseSearchResults rejeita DDR5, usado, internacional e seller fora do Brasil', () => {
  const data = {
    results: [
      item({ id: 'MLB2', title: 'Placa Mãe Asus Prime B760m-a Wifi Ii DDR5' }),
      item({ id: 'MLB3', condition: 'used' }),
      item({ id: 'MLB4', shipping: { international_delivery_mode: 'international' } }),
      item({ id: 'MLB5', seller_address: { country: { id: 'AR' } } }),
    ],
  };
  assert.deepEqual(parseSearchResults(data, PRIME), []);
});

test('exchangeCode troca o código pelos tokens no endpoint oficial', async () => {
  let captured;
  const fetchImpl = async (url, init) => {
    captured = { url, body: String(init.body) };
    return {
      ok: true,
      status: 200,
      json: async () => ({ access_token: 'tok1', refresh_token: 'ref1', expires_in: 21600, user_id: 123 }),
    };
  };
  const tokens = await exchangeCode({
    code: 'CODIGO',
    clientId: 'cid',
    clientSecret: 'secret',
    redirectUri: 'http://127.0.0.1:9999/callback',
    fetchImpl,
  });
  assert.equal(tokens.accessToken, 'tok1');
  assert.equal(tokens.refreshToken, 'ref1');
  assert.equal(tokens.userId, 123);
  assert.match(captured.url, /api\.mercadolibre\.com\/oauth\/token/);
  assert.match(captured.body, /grant_type=authorization_code/);
  assert.match(captured.body, /code=CODIGO/);
});

test('refreshAccessToken renova e aceita refresh token rotacionado', async () => {
  const fetchImpl = async () => ({
    ok: true,
    status: 200,
    json: async () => ({ access_token: 'tok2', refresh_token: 'ref2', expires_in: 21600 }),
  });
  const tokens = await refreshAccessToken({
    refreshToken: 'ref1',
    clientId: 'cid',
    clientSecret: 'secret',
    fetchImpl,
  });
  assert.equal(tokens.accessToken, 'tok2');
  assert.equal(tokens.refreshToken, 'ref2');
});

function fakeCredentials() {
  const records = new Map();
  return {
    readRecord: async (key) => records.get(key),
    describeRecord: async (key) => ({ configured: records.has(key), kind: records.get(key)?.kind }),
    modifyRecord: async (key, mutate) => {
      const next = await mutate(records.get(key));
      if (next !== undefined) records.set(key, next);
      return records.get(key);
    },
  };
}

test('cofre guarda credenciais do app e token sem expor valores no status', async () => {
  const credentials = fakeCredentials();
  const auth = createMlAuth({ credentials, fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({}) }) });
  assert.deepEqual(await auth.status(), { hasAppCredentials: false, connected: false, userId: null });
  await auth.saveAppCredentials({ clientId: 'cid', clientSecret: 'secret' });
  const status = await auth.status();
  assert.equal(status.hasAppCredentials, true);
  assert.equal(status.connected, false);
  assert.equal(JSON.stringify(status).includes('secret'), false);
});

test('sem conexão, getAccessToken sinaliza ml-not-connected', async () => {
  const auth = createMlAuth({ credentials: fakeCredentials(), fetchImpl: async () => ({}) });
  await assert.rejects(() => auth.getAccessToken(), (error) => error.code === 'ml-not-connected');
});

test('searchBoard chama a busca oficial com o token e devolve ofertas filtradas', async () => {
  let capturedUrl;
  let capturedInit;
  const fetchImpl = async (url, init) => {
    capturedUrl = url;
    capturedInit = init;
    return { ok: true, status: 200, json: async () => ({ results: [item()] }) };
  };
  const offers = await searchBoard({ board: PRIME, accessToken: 'tok1', fetchImpl });
  assert.equal(offers.length, 1);
  assert.match(capturedUrl, /sites\/MLB\/search/);
  assert.match(capturedUrl, /B760M-A%20D4/);
  assert.equal(capturedInit.headers.Authorization, 'Bearer tok1');
});
