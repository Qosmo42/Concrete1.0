/**
 * Estado do painel: preços alvo, última coleta e histórico.
 *
 * O arquivo fica em `$DSH_HOME/dsh-placas-preco/state.json` e é gravado
 * por troca atômica (temporário + fsync + rename). Documento corrompido
 * ou grande demais degrada para o estado vazio com aviso no log: o
 * painel abre, nunca cai.
 *
 * @module dsh-placas-preco/state
 */

import { mkdir, open, readFile, rename, unlink } from 'node:fs/promises';
import { join } from 'node:path';

const MAX_STATE_BYTES = 2 * 1024 * 1024;

/** Máximo de registros de histórico guardados. */
export const HISTORY_LIMIT = 2000;

const STORE_STATUSES = new Set(['ok', 'blocked', 'error', 'empty']);
const KNOWN_SETTINGS = [
  'timeoutDirectSegundos',
  'timeoutBrowserSegundos',
  'chromiumPath',
  'usarNavegador',
  'concorrencia',
  'lojasAtivas',
];

/** @returns {object} estado vazio */
export function emptyState() {
  return { version: 1, targets: {}, settings: {}, offers: [], storeStatus: {}, history: [] };
}

/** @param {unknown} value @returns {boolean} */
function isText(value) {
  return typeof value === 'string' && value.trim() !== '';
}

/** @param {unknown} value @returns {number|null} centavos inteiros positivos */
function positiveCents(value) {
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : null;
}

/** @param {unknown} value @returns {number|null} centavos inteiros ou zero */
function nonNegativeCents(value) {
  if (value === null || value === undefined) return null;
  return Number.isFinite(value) && value >= 0 ? Math.floor(value) : null;
}

/**
 * Normaliza as configurações mutáveis vindas do painel.
 * @param {unknown} raw
 * @returns {object}
 */
export function normalizeSettings(raw) {
  const settings = {};
  if (raw === null || typeof raw !== 'object') return settings;
  const bounded = (value, min, max) =>
    Number.isFinite(value) ? Math.min(max, Math.max(min, Math.floor(value))) : undefined;
  const direct = bounded(raw.timeoutDirectSegundos, 1, 120);
  if (direct !== undefined) settings.timeoutDirectSegundos = direct;
  const browser = bounded(raw.timeoutBrowserSegundos, 5, 300);
  if (browser !== undefined) settings.timeoutBrowserSegundos = browser;
  const concurrency = bounded(raw.concorrencia, 1, 8);
  if (concurrency !== undefined) settings.concorrencia = concurrency;
  if (typeof raw.chromiumPath === 'string') settings.chromiumPath = raw.chromiumPath.slice(0, 500);
  if (typeof raw.usarNavegador === 'boolean') settings.usarNavegador = raw.usarNavegador;
  if (Array.isArray(raw.lojasAtivas)) {
    settings.lojasAtivas = raw.lojasAtivas.filter(isText).map((id) => id.trim().slice(0, 80));
  }
  return settings;
}

/**
 * Normaliza qualquer documento para o formato conhecido.
 * @param {unknown} raw
 * @returns {object}
 */
export function normalizeState(raw) {
  const state = emptyState();
  if (raw === null || typeof raw !== 'object') return state;

  if (raw.targets !== null && typeof raw.targets === 'object') {
    for (const [boardId, value] of Object.entries(raw.targets)) {
      const cents = positiveCents(value);
      if (isText(boardId) && cents !== null) state.targets[boardId.trim()] = cents;
    }
  }

  state.settings = normalizeSettings(raw.settings);

  if (Array.isArray(raw.offers)) {
    for (const offer of raw.offers) {
      if (offer === null || typeof offer !== 'object') continue;
      if (!isText(offer.boardId) || !isText(offer.storeId)) continue;
      const pix = nonNegativeCents(offer.pixCentavos);
      const card = nonNegativeCents(offer.cardCentavos);
      if (pix === null && card === null) continue;
      state.offers.push({
        boardId: offer.boardId.trim(),
        storeId: offer.storeId.trim(),
        title: typeof offer.title === 'string' ? offer.title.slice(0, 300) : '',
        url: typeof offer.url === 'string' ? offer.url.slice(0, 1000) : '',
        pixCentavos: pix,
        cardCentavos: card,
        sellerName: typeof offer.sellerName === 'string' ? offer.sellerName.slice(0, 120) : undefined,
        via: offer.via === 'browser' ? 'browser' : offer.via === 'api' ? 'api' : 'direct',
        collectedAt: typeof offer.collectedAt === 'string' ? offer.collectedAt : '',
      });
    }
  }

  if (raw.storeStatus !== null && typeof raw.storeStatus === 'object') {
    for (const [storeId, entry] of Object.entries(raw.storeStatus)) {
      if (!isText(storeId) || entry === null || typeof entry !== 'object') continue;
      if (!STORE_STATUSES.has(entry.status)) continue;
      state.storeStatus[storeId.trim()] = {
        status: entry.status,
        reason: typeof entry.reason === 'string' ? entry.reason.slice(0, 120) : undefined,
        via: entry.via === 'browser' ? 'browser' : entry.via === 'api' ? 'api' : entry.via === 'direct' ? 'direct' : undefined,
        collectedAt: typeof entry.collectedAt === 'string' ? entry.collectedAt : '',
      };
    }
  }

  if (Array.isArray(raw.history)) {
    const kept = [];
    for (const item of raw.history) {
      if (item === null || typeof item !== 'object') continue;
      if (!isText(item.boardId) || !isText(item.storeId)) continue;
      const cents = nonNegativeCents(item.pixCentavos);
      if (cents === null) continue;
      kept.push({ ...item, boardId: item.boardId.trim(), storeId: item.storeId.trim(), pixCentavos: cents });
    }
    state.history = kept.slice(-HISTORY_LIMIT);
  }

  return state;
}

/**
 * Abre o store do estado.
 * @param {{ dir: string, logger?: object, now?: () => number }} options
 */
export function openStateStore(options) {
  const dir = options.dir;
  const now = options.now ?? Date.now;
  const logger = options.logger;
  const file = join(dir, 'state.json');

  async function read() {
    let raw;
    try {
      raw = await readFile(file, 'utf8');
    } catch (error) {
      if (error?.code === 'ENOENT') return emptyState();
      logger?.warn?.(`estado ilegível (${file}): ${error?.message ?? error}`);
      return emptyState();
    }
    if (raw.length > MAX_STATE_BYTES) {
      logger?.warn?.(`estado grande demais (${raw.length} bytes); usando estado vazio`);
      return emptyState();
    }
    try {
      return normalizeState(JSON.parse(raw));
    } catch (error) {
      logger?.warn?.(`estado corrompido (${file}): ${error?.message ?? error}`);
      return emptyState();
    }
  }

  async function write(state) {
    await mkdir(dir, { recursive: true });
    const normalized = normalizeState(state);
    const temp = join(dir, `.state.${process.pid}.${now()}.tmp`);
    const handle = await open(temp, 'w', 0o600);
    try {
      await handle.writeFile(`${JSON.stringify(normalized, null, 2)}\n`, 'utf8');
      await handle.sync();
    } finally {
      await handle.close();
    }
    try {
      await rename(temp, file);
    } catch (error) {
      await unlink(temp).catch(() => undefined);
      throw error;
    }
    return normalized;
  }

  let chain = Promise.resolve();

  /**
   * Aplica uma mudança sobre uma cópia do estado atual e grava.
   * @param {(draft: object) => object|Promise<object>} mutator
   */
  function update(mutator) {
    const run = chain.then(async () => {
      const current = await read();
      const draft = structuredClone(current);
      const next = (await mutator(draft)) ?? draft;
      return write(next);
    });
    chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  return { dir, file, read, write, update, normalizeSettings, KNOWN_SETTINGS };
}

export default { openStateStore, normalizeState, normalizeSettings, emptyState };
