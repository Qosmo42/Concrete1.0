import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { parseKabumProductHtml, parseKabumSearchHtml } from '../lib/adapters/kabum.js';
import { htmlToText, parseCardPrices, parseListingHtml } from '../lib/adapters/listing.js';

const here = dirname(fileURLToPath(import.meta.url));
const fixture = (name) => readFileSync(join(here, 'fixtures', name), 'utf8');

const PRIME = {
  id: 'asus-prime-b760m-a-d4',
  matchSequence: ['b760m', 'a'],
  includeAny: [['d4'], ['ddr4']],
  excludeTokens: ['ddr5'],
};
const TUF = {
  id: 'asus-tuf-b760m-plus-d4',
  matchSequence: ['b760m', 'plus'],
  includeAny: [['d4'], ['ddr4']],
  excludeTokens: ['ddr5'],
};
const AYW = {
  id: 'ayw-teste',
  matchSequence: ['b760m', 'ayw', 'wifi'],
  includeAny: [['d4']],
  excludeTokens: ['ddr5'],
};

test('cartão da Guerra Digital rende Pix escondendo o selo oculto de estoque', () => {
  const offers = parseListingHtml(fixture('guerra-busca.html'), PRIME, 'https://www.guerradigital.com.br/');
  assert.ok(offers.length >= 1);
  assert.equal(offers[0].pixCentavos, 85914);
  assert.equal(offers[0].cardCentavos, 99900);
  assert.match(offers[0].title, /B760M-A D4/i);
});

const B660_TUF = {
  id: 'asus-tuf-b660m-plus-d4',
  matchSequence: ['b660m', 'plus'],
  includeAny: [['d4'], ['ddr4']],
  excludeTokens: ['ddr5'],
};

test('cartão com selo visível de esgotado na Guerra não vira oferta', () => {
  const offers = parseListingHtml(fixture('guerra-b660-esgotado.html'), B660_TUF, 'https://www.guerradigital.com.br/');
  assert.deepEqual(offers, []);
});

test('htmlToText remove elemento com display none', () => {
  assert.equal(htmlToText('<div style="display:none;">Esgotado</div><span>Placa B760M</span>'), 'Placa B760M');
});

test('fatias da Pichau com modelo DDR5 não viram oferta da placa D4', () => {
  const offers = parseListingHtml(fixture('pichau-busca.html'), PRIME, 'https://www.pichau.com.br/');
  assert.deepEqual(offers, []);
});

test('fatias da Terabyte com AYW e K não viram oferta da Prime', () => {
  const offers = parseListingHtml(fixture('terabyte-busca.html'), PRIME, 'https://www.terabyteshop.com.br/');
  assert.deepEqual(offers, []);
});

test('anúncio indisponível da Terabyte não vira oferta da TUF', () => {
  const offers = parseListingHtml(fixture('terabyte-tuf-indisponivel.html'), TUF, 'https://www.terabyteshop.com.br/');
  assert.deepEqual(offers, []);
});

test('anúncio open box não vira oferta', () => {
  const offers = parseListingHtml(fixture('terabyte-busca.html'), AYW, 'https://www.terabyteshop.com.br/');
  assert.deepEqual(offers, []);
});

test('parseCardPrices entende o formato da Pichau', () => {
  const prices = parseCardPrices(
    'de R$ 1.647,05 por R$ 1.075,99 À vista 15% de desconto no PIX R$ 1.265,87 Em até 12x de R$ 105,49 Sem juros no cartão',
  );
  assert.equal(prices.pixCentavos, 107599);
  assert.equal(prices.cardCentavos, 126587);
});

test('parseCardPrices entende Pix da Terabyte sem total parcelado', () => {
  const prices = parseCardPrices('De: R$ 1.567,90 por: R$ 974,99 à vista no Pix 12x de R$ 95,59 sem juros');
  assert.equal(prices.pixCentavos, 97499);
  assert.equal(prices.cardCentavos, null);
});

test('parseCardPrices ignora parcela e valor zero', () => {
  const prices = parseCardPrices('R$0,00 R$859,14 Á vista no pix ou boleto R$999,00 Valor total parcelado 12 x de R$83,25 sem juros');
  assert.equal(prices.pixCentavos, 85914);
  assert.equal(prices.cardCentavos, 99900);
});

test('página de produto Kabum rende Pix e cartão dos campos reais', () => {
  const data = {
    props: {
      pageProps: {
        product: {
          name: 'Placa-Mãe ASUS Prime B760M-A, Intel LGA 1700, D4, mATX, DDR4',
          prices: { oldPrice: 1111.1, price: 888.88, priceWithDiscount: 799.99 },
          available: true,
        },
      },
    },
  };
  const html = '<html><head><title>x</title></head><body><script id="__NEXT_DATA__" type="application/json">' +
    JSON.stringify(data) + '</script></body></html>';
  const offer = parseKabumProductHtml(html, PRIME);
  assert.ok(offer);
  assert.equal(offer.pixCentavos, 79999);
  assert.equal(offer.cardCentavos, 88888);
});

test('busca Kabum casa só o produto da placa e ignora a gêmea DDR5', () => {
  const data = {
    props: { pageProps: { products: [
      { code: 952748, name: 'Placa-Mãe ASUS PRIME B760M-A WIFI II, Intel LGA 1700, mATX, DDR5', price: 1526.66, priceWithDiscount: 1373.99, available: true, sellerName: 'KaBuM!' },
      { code: 404816, name: 'Placa-Mãe ASUS Prime B760M-A, Intel LGA 1700, D4, mATX, DDR4', price: 1111.1, priceWithDiscount: 999.99, available: true, sellerName: 'KaBuM!' },
    ] } },
  };
  const html = '<script id="__NEXT_DATA__" type="application/json">' + JSON.stringify(data) + '</script>';
  const offers = parseKabumSearchHtml(html, PRIME);
  assert.equal(offers.length, 1);
  assert.equal(offers[0].pixCentavos, 99999);
  assert.equal(offers[0].cardCentavos, 111110);
  assert.equal(offers[0].sellerName, 'KaBuM!');
});
