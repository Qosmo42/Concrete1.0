import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';

import { dailyLowestSeries, inputToCents, offersForBoard } from '../src/client/api.js';

const here = dirname(fileURLToPath(import.meta.url));

const distPath = join(here, '..', 'dist', 'client.js');
const localesPath = join(here, '..', 'src', 'client', 'locales.js');

test('bundle registra painel na barra lateral e página principal', () => {
  const code = readFileSync(distPath, 'utf8');
  assert.match(code, /sidebar\.panellist/);
  assert.match(code, /['"]main['"]/);
  assert.match(code, /placas-preco/);
});

test('cliente não busca preço direto em loja nem no Mercado Livre', () => {
  const code = readFileSync(distPath, 'utf8');
  assert.doesNotMatch(code, /api\.mercadolivre\.com/);
  assert.doesNotMatch(code, /kabum\.com\.br\/busca/);
});

test('cliente declara inject de slots e locale', () => {
  const code = readFileSync(distPath, 'utf8');
  assert.match(code, /inject\s*=\s*\[\s*['"]slots['"]\s*,\s*['"]locale['"]\s*\]/);
});

test('configurações usam abas e seletor de lojas com busca', () => {
  const code = readFileSync(distPath, 'utf8');
  assert.match(code, /SegmentedTabs/);
  assert.match(code, /placas-settings-tab-coleta/);
  assert.match(code, /data-searchable-multi-select/);
});

test('raiz do painel rola por dentro quando o conteúdo passa da altura', () => {
  const code = readFileSync(distPath, 'utf8');
  assert.match(code, /overflowY:\s*['"]auto['"]/);
  assert.match(code, /height:\s*['"]100%['"]/);
});

test('interface fica só em português', () => {
  const locales = readFileSync(localesPath, 'utf8');
  assert.match(locales, /Preços de placas/);
  assert.doesNotMatch(locales, /Motherboard prices/);
  const code = readFileSync(distPath, 'utf8');
  assert.doesNotMatch(code, /Motherboard prices/);
});

test('bundle tem sintaxe válida para o ModuleLoader', () => {
  const code = readFileSync(distPath, 'utf8');
  assert.doesNotThrow(() => new Script(code));
});

test('preço alvo aceita ponto como separador decimal', () => {
  assert.equal(inputToCents('900.00'), 90000);
  assert.equal(inputToCents('900.5'), 90050);
  assert.equal(inputToCents('1299.95'), 129995);
});

test('preço alvo mantém os formatos brasileiros existentes', () => {
  assert.equal(inputToCents('900,00'), 90000);
  assert.equal(inputToCents('1.299,95'), 129995);
  assert.equal(inputToCents('1.299'), 129900);
  assert.equal(inputToCents('900'), 90000);
  assert.equal(inputToCents(''), null);
  assert.equal(inputToCents('abc'), undefined);
});

test('salvar preço alvo não fica desativado durante a coleta', () => {
  const code = readFileSync(distPath, 'utf8');
  assert.doesNotMatch(code, /onClick:\s*\(\)\s*=>\s*actions\.onSave\(board\.id\),\s*disabled:\s*actions\.busy/);
  assert.match(code, /disabled:\s*actions\.saving/);
});

test('ofertas da placa ordenam pelo preço efetivo e isolam a placa', () => {
  const offers = [
    { boardId: 'outra', pixCentavos: 10000, cardCentavos: null },
    { boardId: 'placa', pixCentavos: null, cardCentavos: 90000 },
    { boardId: 'placa', pixCentavos: 80000, cardCentavos: 95000 },
    { boardId: 'placa', pixCentavos: null, cardCentavos: null },
    { boardId: 'placa', pixCentavos: 85000, cardCentavos: null },
  ];
  const sorted = offersForBoard(offers, 'placa');
  assert.deepEqual(sorted.map((offer) => offer.pixCentavos ?? offer.cardCentavos), [80000, 85000, 90000, null]);
});

test('série diária fica com o menor preço do dia e calcula a variação', () => {
  const history = [
    { boardId: 'placa', pixCentavos: 100000, at: '2026-12-20T15:00:00.000Z' },
    { boardId: 'placa', pixCentavos: 95000, at: '2026-12-20T18:00:00.000Z' },
    { boardId: 'outra', pixCentavos: 50000, at: '2026-12-20T19:00:00.000Z' },
    { boardId: 'placa', pixCentavos: 90000, at: '2026-12-21T15:00:00.000Z' },
    { boardId: 'placa', pixCentavos: 99000, at: '2026-12-21T16:00:00.000Z' },
  ];
  const series = dailyLowestSeries(history, 'placa', 30);
  assert.equal(series.length, 2);
  assert.equal(series[0].cents, 95000);
  assert.equal(series[0].deltaCents, null);
  assert.equal(series[1].cents, 90000);
  assert.equal(series[1].deltaCents, -5000);
  assert.ok(Math.abs(series[1].deltaPercent - (-5.263157894736842)) < 1e-9);
});

test('série diária respeita o limite de dias e devolve vazio sem histórico', () => {
  const history = Array.from({ length: 40 }, (_item, index) => ({
    boardId: 'placa',
    pixCentavos: 90000 + index,
    at: new Date(Date.UTC(2026, 0, index + 1, 15)).toISOString(),
  }));
  const series = dailyLowestSeries(history, 'placa');
  assert.equal(series.length, 30);
  assert.equal(series[0].cents, 90010);
  assert.deepEqual(dailyLowestSeries([], 'placa'), []);
  assert.deepEqual(dailyLowestSeries(null, 'placa'), []);
});

test('cartão tem botão de atualizar a placa no bundle', () => {
  const code = readFileSync(distPath, 'utf8');
  assert.match(code, /refreshBoard/);
  assert.match(code, /Atualizar placa/);
});

test('cartão tem menu de ofertas e gráfico de histórico no bundle', () => {
  const code = readFileSync(distPath, 'utf8');
  assert.match(code, /aria-expanded/);
  assert.match(code, /polyline/);
  assert.match(code, /allOffers/);
  assert.match(code, /showOffers/);
});
