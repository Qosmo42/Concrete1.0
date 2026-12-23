import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { collectAll } from '../lib/collect.js';

const here = dirname(fileURLToPath(import.meta.url));
const guerraHtml = readFileSync(join(here, 'fixtures', 'guerra-busca.html'), 'utf8');

const BOARD = {
  id: 'asus-prime-b760m-a-d4',
  nome: 'ASUS Prime B760M-A D4',
  searchTerm: 'B760M-A D4',
  matchSequence: ['b760m', 'a'],
  includeAny: [['d4'], ['ddr4']],
  excludeTokens: ['ddr5'],
};
const STORES = [
  { id: 'guerra', nome: 'Guerra Digital', tipo: 'listing', searchUrlTemplate: 'https://www.guerradigital.com.br/search/?q={q}' },
  { id: 'mercadolivre', nome: 'Mercado Livre', tipo: 'mercadolivre' },
  { id: 'falha', nome: 'Loja Falha', tipo: 'listing', searchUrlTemplate: 'https://falha.example/search?q={q}' },
];
const SETTINGS = {
  directTimeoutMs: 1000,
  browserTimeoutMs: 1000,
  chromiumPath: '',
  allowBrowser: true,
  concurrency: 2,
  activeStores: ['guerra', 'mercadolivre', 'falha'],
};

test('403 na leitura direta cai para o navegador e coleta o preço', async () => {
  let browserCalls = 0;
  const result = await collectAll({
    boards: [BOARD],
    stores: STORES,
    settings: SETTINGS,
    fetchDirect: async (url) => {
      if (url.includes('guerradigital')) {
        const error = new Error('forbidden');
        error.status = 403;
        throw error;
      }
      throw new Error('falha simulada');
    },
    fetchBrowser: async (url) => {
      browserCalls += 1;
      if (!String(url).includes('guerradigital')) throw new Error('navegador falhou');
      return guerraHtml;
    },
    now: () => '2026-12-20T15:00:00.000Z',
  });
  const guerra = result.offers.find((offer) => offer.storeId === 'guerra');
  assert.ok(guerra);
  assert.equal(guerra.pixCentavos, 85914);
  assert.equal(guerra.via, 'browser');
  assert.equal(result.storeStatus.mercadolivre.status, 'blocked');
  assert.equal(result.storeStatus.falha.status, 'error');
  assert.ok(browserCalls >= 2);
});

test('loja com preferBrowser vai direto ao navegador sem leitura direta', async () => {
  let directCalls = 0;
  const stores = [{ ...STORES[0], preferBrowser: true }];
  const result = await collectAll({
    boards: [BOARD],
    stores,
    settings: SETTINGS,
    fetchDirect: async () => {
      directCalls += 1;
      return guerraHtml;
    },
    fetchBrowser: async () => guerraHtml,
    now: () => '2026-12-20T15:00:00.000Z',
  });
  assert.equal(directCalls, 0);
  assert.equal(result.offers[0].via, 'browser');
  assert.equal(result.offers[0].pixCentavos, 85914);
});

test('modelo de busca VTEX preenche o termo nas duas ocorrências', async () => {
  let capturedUrl = '';
  const stores = [
    { id: 'vtexcheck', nome: 'VTEX', tipo: 'listing', searchUrlTemplate: 'https://loja.example/{q}?_q={q}&map=ft' },
  ];
  await collectAll({
    boards: [BOARD],
    stores,
    settings: { ...SETTINGS, activeStores: ['vtexcheck'] },
    fetchDirect: async (url) => {
      capturedUrl = url;
      return '';
    },
    fetchBrowser: async () => '',
    now: () => '2026-12-20T15:00:00.000Z',
  });
  assert.equal(capturedUrl.includes('{q}'), false);
  assert.match(capturedUrl, /B760M-A%20D4\?_q=B760M-A%20D4&map=ft/);
});

test('loja VTEX busca pela sequência do modelo e lê o JSON da API', async () => {
  let capturedUrl = '';
  const stores = [
    { id: 'vtex', nome: 'VTEX', tipo: 'vtex', searchUrlTemplate: 'https://loja.example/api?ft={q}' },
  ];
  const payload = JSON.stringify([
    {
      productName: 'Placa-Mãe ASUS Prime B760M-A, Intel LGA 1700, D4, mATX, DDR4',
      link: '/placa-mae-asus-prime-b760m-a/p',
      items: [{ sellers: [{ commertialOffer: { Price: 799.99, AvailableQuantity: 3, SellerName: 'LOJA' } }] }],
    },
  ]);
  const result = await collectAll({
    boards: [BOARD],
    stores,
    settings: { ...SETTINGS, activeStores: ['vtex'] },
    fetchDirect: async (url) => {
      capturedUrl = url;
      return payload;
    },
    fetchBrowser: async () => '',
    now: () => '2026-12-20T15:00:00.000Z',
  });
  assert.match(capturedUrl, /ft=b760m%20a/);
  assert.equal(result.offers.length, 1);
  assert.equal(result.offers[0].via, 'direct');
  assert.equal(result.offers[0].cardCentavos, 79999);
});

test('resposta direta com sucesso não chama o navegador', async () => {
  let browserCalls = 0;
  const result = await collectAll({
    boards: [BOARD],
    stores: [STORES[0]],
    settings: SETTINGS,
    fetchDirect: async () => guerraHtml,
    fetchBrowser: async () => {
      browserCalls += 1;
      return guerraHtml;
    },
    now: () => '2026-12-20T15:00:00.000Z',
  });
  assert.equal(result.offers[0].via, 'direct');
  assert.equal(browserCalls, 0);
});

test('Mercado Livre via API coleta oferta com via api', async () => {
  const result = await collectAll({
    boards: [BOARD],
    stores: [STORES[1]],
    settings: SETTINGS,
    fetchDirect: async () => {
      throw new Error('não deve chamar leitura direta');
    },
    fetchBrowser: async () => {
      throw new Error('não deve chamar navegador');
    },
    mlCollect: async () => [
      {
        title: 'Placa Mãe Asus Prime B760m-a D4',
        url: 'https://produto.mercadolivre.com.br/MLB1',
        pixCentavos: null,
        cardCentavos: 89999,
        sellerName: 'LOJAEXEMPLO',
      },
    ],
    now: () => '2026-12-20T15:00:00.000Z',
  });
  assert.equal(result.offers.length, 1);
  assert.equal(result.offers[0].via, 'api');
  assert.equal(result.offers[0].cardCentavos, 89999);
  assert.equal(result.storeStatus.mercadolivre.status, 'ok');
  assert.equal(result.storeStatus.mercadolivre.via, 'api');
});

test('Mercado Livre sem conexão fica bloqueada mesmo com coletor presente', async () => {
  const error = new Error('não conectado');
  error.code = 'ml-not-connected';
  const result = await collectAll({
    boards: [BOARD],
    stores: [STORES[1]],
    settings: SETTINGS,
    fetchDirect: async () => '',
    fetchBrowser: async () => '',
    mlCollect: async () => {
      throw error;
    },
    now: () => '2026-12-20T15:00:00.000Z',
  });
  assert.equal(result.offers.length, 0);
  assert.equal(result.storeStatus.mercadolivre.status, 'blocked');
});

test('oferta anterior é mantida quando a loja falha na coleta', async () => {
  const previous = [{
    boardId: BOARD.id,
    storeId: 'falha',
    title: 'Placa-Mãe ASUS Prime B760M-A D4',
    url: 'https://falha.example/produto/1',
    pixCentavos: 77777,
    cardCentavos: null,
    via: 'browser',
    collectedAt: '2026-12-20T14:00:00.000Z',
  }];
  const result = await collectAll({
    boards: [BOARD],
    stores: [STORES[2]],
    settings: { ...SETTINGS, activeStores: ['falha'] },
    previousOffers: previous,
    fetchDirect: async () => {
      throw new Error('direto falhou');
    },
    fetchBrowser: async () => {
      throw new Error('navegador falhou');
    },
    now: () => '2026-12-20T15:00:00.000Z',
  });
  assert.equal(result.storeStatus.falha.status, 'error');
  assert.equal(result.offers.length, 1);
  assert.equal(result.offers[0].pixCentavos, 77777);
  assert.equal(result.snapshots.length, 0);
});

test('loja vazia sem erro descarta a oferta anterior', async () => {
  const previous = [{
    boardId: BOARD.id,
    storeId: 'falha',
    title: 'Placa-Mãe ASUS Prime B760M-A D4',
    url: 'https://falha.example/produto/1',
    pixCentavos: 77777,
    cardCentavos: null,
    via: 'direct',
    collectedAt: '2026-12-20T14:00:00.000Z',
  }];
  const result = await collectAll({
    boards: [BOARD],
    stores: [STORES[2]],
    settings: { ...SETTINGS, activeStores: ['falha'] },
    previousOffers: previous,
    fetchDirect: async () => '',
    fetchBrowser: async () => {
      throw new Error('não deve chamar navegador');
    },
    now: () => '2026-12-20T15:00:00.000Z',
  });
  assert.equal(result.storeStatus.falha.status, 'empty');
  assert.equal(result.offers.length, 0);
});

test('Mercado Livre não dispara nenhuma busca de página', async () => {
  let calls = 0;
  const result = await collectAll({
    boards: [BOARD],
    stores: [STORES[1]],
    settings: SETTINGS,
    fetchDirect: async () => {
      calls += 1;
      return '';
    },
    fetchBrowser: async () => {
      calls += 1;
      return '';
    },
    now: () => '2026-12-20T15:00:00.000Z',
  });
  assert.equal(calls, 0);
  assert.equal(result.offers.length, 0);
  assert.equal(result.storeStatus.mercadolivre.status, 'blocked');
  assert.equal(result.storeStatus.mercadolivre.reason, 'api-v2');
});

test('falha HTTP direta sem navegador registra o motivo na loja', async () => {
  const result = await collectAll({
    boards: [BOARD],
    stores: [STORES[2]],
    settings: { ...SETTINGS, activeStores: ['falha'], allowBrowser: false },
    fetchDirect: async () => {
      const error = new Error('HTTP 403 em https://falha.example/search');
      error.status = 403;
      throw error;
    },
    fetchBrowser: async () => {
      throw new Error('não deve chamar navegador');
    },
    now: () => '2026-12-20T15:00:00.000Z',
  });
  assert.equal(result.storeStatus.falha.status, 'error');
  assert.equal(result.storeStatus.falha.reason, 'HTTP 403');
});

test('tempo limite direto sem navegador registra o motivo na loja', async () => {
  const result = await collectAll({
    boards: [BOARD],
    stores: [STORES[2]],
    settings: { ...SETTINGS, activeStores: ['falha'], allowBrowser: false },
    fetchDirect: async () => {
      throw Object.assign(new Error('The operation timed out'), { name: 'TimeoutError' });
    },
    fetchBrowser: async () => {
      throw new Error('não deve chamar navegador');
    },
    now: () => '2026-12-20T15:00:00.000Z',
  });
  assert.equal(result.storeStatus.falha.status, 'error');
  assert.equal(result.storeStatus.falha.reason, 'Tempo limite');
});

test('falha do navegador registra o motivo e mantém a oferta anterior', async () => {
  const previous = [{
    boardId: BOARD.id,
    storeId: 'falha',
    title: 'Placa-Mãe ASUS Prime B760M-A D4',
    url: 'https://falha.example/produto/1',
    pixCentavos: 77777,
    cardCentavos: null,
    via: 'browser',
    collectedAt: '2026-12-20T14:00:00.000Z',
  }];
  const result = await collectAll({
    boards: [BOARD],
    stores: [STORES[2]],
    settings: { ...SETTINGS, activeStores: ['falha'] },
    previousOffers: previous,
    fetchDirect: async () => {
      const error = new Error('HTTP 403');
      error.status = 403;
      throw error;
    },
    fetchBrowser: async () => {
      throw Object.assign(new Error('Chromium falhou em https://falha.example/search'), { code: 'chromium-failed' });
    },
    now: () => '2026-12-20T15:00:00.000Z',
  });
  assert.equal(result.storeStatus.falha.status, 'error');
  assert.equal(result.storeStatus.falha.reason, 'Chromium falhou');
  assert.equal(result.offers.length, 1);
  assert.equal(result.offers[0].pixCentavos, 77777);
  assert.equal(result.snapshots.length, 0);
});
