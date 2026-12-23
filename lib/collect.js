/**
 * Coleta de preços por placa e loja.
 *
 * Fase direta: no máximo `concurrency` buscas ao mesmo tempo. Loja
 * que falhar na leitura direta entra na fila do navegador, que roda
 * uma por vez para não abrir vários Chromium juntos. Uma loja com
 * erro nunca impede as demais. Mercado Livre não dispara busca de
 * página nesta versão: só grava o estado bloqueada.
 *
 * @module dsh-placas-preco/collect
 */

import { parseKabumProductHtml, parseKabumSearchHtml } from './adapters/kabum.js';
import { parseListingHtml } from './adapters/listing.js';
import { parseVtexHtml } from './adapters/vtex.js';
import { blockedStatus } from './adapters/mercadolivre.js';

/**
 * @param {object} store
 * @param {object} board
 * @returns {string}
 */
function searchUrlFor(store, board) {
  let query = board.searchTerm;
  if (store.tipo === 'kabum') query = board.kabumSearchTerm ?? board.searchTerm;
  if (store.tipo === 'vtex') query = (board.matchSequence ?? []).join(' ');
  return String(store.searchUrlTemplate).replaceAll('{q}', encodeURIComponent(query ?? ''));
}

/**
 * @param {object} store
 * @param {object} board
 * @returns {string|null}
 */
function productUrlFor(store, board) {
  if (store.tipo !== 'kabum' || !board.kabumCode) return null;
  return String(store.productUrlTemplate).replace('{code}', String(board.kabumCode));
}

/**
 * @param {object} store
 * @param {object} board
 * @param {string} html
 * @param {string} url
 * @returns {object[]}
 */
function parseFor(store, board, html, url) {
  if (store.tipo === 'vtex') return parseVtexHtml(html, board, url);
  if (store.tipo === 'kabum') {
    if (board.kabumCode) {
      const offer = parseKabumProductHtml(html, board);
      return offer ? [offer] : [];
    }
    return parseKabumSearchHtml(html, board);
  }
  return parseListingHtml(html, board, url);
}

/**
 * @param {object[]} offers
 * @returns {object|null} menor preço entre os encontrados
 */
function bestOffer(offers) {
  const valid = offers.filter((offer) => offer.pixCentavos !== null || offer.cardCentavos !== null);
  if (valid.length === 0) return null;
  valid.sort((a, b) => {
    const pa = a.pixCentavos ?? a.cardCentavos;
    const pb = b.pixCentavos ?? b.cardCentavos;
    return pa - pb;
  });
  return valid[0];
}

/**
 * @param {unknown[]} items
 * @param {number} concurrency
 * @param {(item: unknown) => Promise<void>} worker
 */
async function pool(items, concurrency, worker) {
  let next = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(concurrency, items.length || 1)) }, async () => {
    while (next < items.length) {
      const item = items[next];
      next += 1;
      await worker(item);
    }
  });
  await Promise.all(workers);
}

/**
 * Classifica a falha de uma leitura em um rótulo curto para o painel.
 * @param {unknown} error
 * @returns {string}
 */
function failureReason(error) {
  if (error && Number.isFinite(error.status)) return `HTTP ${error.status}`;
  const code = error?.code;
  if (code === 'chromium-not-found') return 'Chromium não encontrado';
  if (code === 'browser-timeout' || code === 'ETIMEDOUT' || error?.name === 'TimeoutError') return 'Tempo limite';
  if (code === 'chromium-empty' || code === 'chromium-failed') return 'Chromium falhou';
  if (code === 'ml-api-error') return 'Mercado Livre recusou o pedido';
  const message = typeof error?.message === 'string' ? error.message : '';
  if (message.startsWith('Chromium falhou') || message.startsWith('Chromium devolveu')) return 'Chromium falhou';
  if (/timed out/i.test(message)) return 'Tempo limite';
  return 'Erro na leitura';
}

/**
 * Roda a coleta completa e devolve ofertas, estado por loja e
 * registros para o histórico. Não grava nada: quem chama persiste.
 * @param {object} options
 * @param {object[]} options.boards
 * @param {object[]} options.stores
 * @param {object} [options.settings]
 * @param {(url: string, opts?: object) => Promise<string>} options.fetchDirect
 * @param {(url: string, opts?: object) => Promise<string>} options.fetchBrowser
 * @param {object[]} [options.previousOffers] ofertas da coleta anterior: a de uma combinação que falhar volta ao resultado, sem entrar no histórico
 * @param {() => string} [options.now]
 */
export async function collectAll(options) {
  const boards = options.boards ?? [];
  const stores = options.stores ?? [];
  const settings = options.settings ?? {};
  const directTimeoutMs = settings.directTimeoutMs ?? 15000;
  const browserTimeoutMs = settings.browserTimeoutMs ?? 60000;
  const allowBrowser = settings.allowBrowser !== false;
  const concurrency = settings.concurrency ?? 3;
  const now = options.now ?? (() => new Date().toISOString());
  const wanted = Array.isArray(settings.activeStores) && settings.activeStores.length > 0
    ? new Set(settings.activeStores)
    : null;
  const activeStores = stores.filter((store) => wanted === null || wanted.has(store.id));

  const offers = [];
  const snapshots = [];
  const perStore = new Map();
  const reasonsByStore = new Map();
  const directReasons = new Map();
  const note = (storeId, status, reason) => {
    if (!perStore.has(storeId)) perStore.set(storeId, new Set());
    perStore.get(storeId).add(status);
    if (reason) reasonsByStore.set(storeId, reason);
  };

  const browserQueue = [];
  const failedCombos = new Set();
  const combos = [];
  const mlCombos = [];
  for (const board of boards) {
    for (const store of activeStores) {
      if (store.tipo === 'mercadolivre') {
        if (typeof options.mlCollect === 'function') mlCombos.push({ board, store });
        else note(store.id, 'blocked');
        continue;
      }
      const productUrl = productUrlFor(store, board);
      const combo = { board, store, url: productUrl ?? searchUrlFor(store, board) };
      if (store.preferBrowser && allowBrowser) browserQueue.push(combo);
      else combos.push(combo);
    }
  }

  const recordOffer = (combo, offer, via) => {
    const collectedAt = now();
    offers.push({
      boardId: combo.board.id,
      storeId: combo.store.id,
      title: offer.title ?? '',
      url: offer.url && offer.url !== '' ? offer.url : combo.url,
      pixCentavos: offer.pixCentavos ?? null,
      cardCentavos: offer.cardCentavos ?? null,
      sellerName: offer.sellerName,
      via,
      collectedAt,
    });
    snapshots.push({
      at: collectedAt,
      boardId: combo.board.id,
      storeId: combo.store.id,
      pixCentavos: offer.pixCentavos ?? offer.cardCentavos,
    });
    note(combo.store.id, 'ok');
  };

  await pool(combos, concurrency, async (combo) => {
    try {
      const html = await options.fetchDirect(combo.url, { timeoutMs: directTimeoutMs });
      const best = bestOffer(parseFor(combo.store, combo.board, html, combo.url));
      if (best) recordOffer(combo, best, 'direct');
      else note(combo.store.id, 'empty');
    } catch (error) {
      if (allowBrowser) {
        directReasons.set(`${combo.store.id}|${combo.board.id}`, failureReason(error));
        browserQueue.push(combo);
      } else {
        note(combo.store.id, 'error', failureReason(error));
        failedCombos.add(`${combo.store.id}|${combo.board.id}`);
      }
    }
  });

  for (const combo of browserQueue) {
    try {
      const html = await options.fetchBrowser(combo.url, { timeoutMs: browserTimeoutMs });
      const best = bestOffer(parseFor(combo.store, combo.board, html, combo.url));
      if (best) recordOffer(combo, best, 'browser');
      else note(combo.store.id, 'empty');
    } catch (error) {
      const reason = failureReason(error);
      const fallback = directReasons.get(`${combo.store.id}|${combo.board.id}`);
      note(combo.store.id, 'error', reason === 'Erro na leitura' && fallback ? fallback : reason);
      failedCombos.add(`${combo.store.id}|${combo.board.id}`);
    }
  }

  for (const combo of mlCombos) {
    try {
      const found = await options.mlCollect(combo.board);
      const best = bestOffer(found ?? []);
      if (best) recordOffer(combo, best, 'api');
      else note(combo.store.id, 'empty');
    } catch (error) {
      if (error?.code === 'ml-not-connected') note(combo.store.id, 'blocked');
      else {
        note(combo.store.id, 'error', failureReason(error));
        failedCombos.add(`${combo.store.id}|${combo.board.id}`);
      }
    }
  }

  const collectedAt = now();
  const storeStatus = {};
  for (const store of activeStores) {
    if (store.tipo === 'mercadolivre' && typeof options.mlCollect !== 'function') {
      storeStatus[store.id] = blockedStatus(collectedAt);
      continue;
    }
    const seen = perStore.get(store.id) ?? new Set();
    const status = seen.has('ok') ? 'ok' : seen.has('error') ? 'error' : seen.has('blocked') ? 'blocked' : 'empty';
    const via = offers.some((offer) => offer.storeId === store.id && offer.via === 'api')
      ? 'api'
      : offers.some((offer) => offer.storeId === store.id && offer.via === 'browser')
        ? 'browser'
        : offers.some((offer) => offer.storeId === store.id)
          ? 'direct'
          : undefined;
    storeStatus[store.id] = {
      status,
      via,
      collectedAt,
      reason: status === 'error' ? reasonsByStore.get(store.id) : undefined,
    };
  }

  if (Array.isArray(options.previousOffers)) {
    for (const previous of options.previousOffers) {
      const key = `${previous?.storeId}|${previous?.boardId}`;
      if (!failedCombos.has(key)) continue;
      if (offers.some((offer) => offer.storeId === previous.storeId && offer.boardId === previous.boardId)) continue;
      offers.push(previous);
    }
  }

  return { offers, snapshots, storeStatus, collectedAt };
}

export default { collectAll };
