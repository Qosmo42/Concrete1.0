import assert from 'node:assert/strict';
import { test } from 'node:test';

import { parseVtexHtml, parseVtexSearch } from '../lib/adapters/vtex.js';

const DS3H = {
  id: 'gigabyte-b760m-ds3h-ddr4',
  matchSequence: ['b760m', 'ds3h'],
  includeAny: [['d4'], ['ddr4']],
  excludeTokens: ['ddr5'],
};

function vtProduct(overrides = {}) {
  return {
    productName: 'Placa Mãe Gigabyte B760M DS3H DDR4 LGA 1700',
    link: '/placa-mae-gigabyte-b760m-ds3h-ddr4/p',
    items: [
      {
        sellers: [
          {
            commertialOffer: { Price: 1028.9, AvailableQuantity: 5, SellerName: 'LOJAEXEMPLO' },
          },
        ],
      },
    ],
    ...overrides,
  };
}

test('parseVtexSearch aceita produto disponível e converte o preço', () => {
  const offers = parseVtexSearch([vtProduct()], DS3H, 'https://www.fastshop.com.br');
  assert.equal(offers.length, 1);
  assert.equal(offers[0].cardCentavos, 102890);
  assert.equal(offers[0].pixCentavos, null);
  assert.equal(offers[0].sellerName, 'LOJAEXEMPLO');
  assert.equal(offers[0].url, 'https://www.fastshop.com.br/placa-mae-gigabyte-b760m-ds3h-ddr4/p');
});

test('parseVtexSearch rejeita sem estoque e título DDR5', () => {
  const semEstoque = vtProduct({
    items: [{ sellers: [{ commertialOffer: { Price: 900, AvailableQuantity: 0 } }] }],
  });
  const ddr5 = vtProduct({ productName: 'Placa Mãe Gigabyte B760M DS3H DDR5' });
  assert.deepEqual(parseVtexSearch([semEstoque, ddr5], DS3H, 'https://x.example'), []);
});

test('parseVtexHtml aceita JSON embrulhado em página do navegador', () => {
  const json = JSON.stringify([vtProduct()]);
  const html = `<html><body><pre>${json.replaceAll('"', '&quot;')}</pre></body></html>`;
  const offers = parseVtexHtml(html, DS3H, 'https://www.fastshop.com.br');
  assert.equal(offers.length, 1);
  assert.equal(offers[0].cardCentavos, 102890);
});
