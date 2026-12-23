/**
 * Chamadas às rotas do host e formatação de valores da tela.
 * O navegador só fala com o servidor do plugin em `/placas-preco`.
 * @module dsh-placas-preco/client/api
 */

/** @param {string} path @returns {string} */
export function endpoint(path) {
  return new URL(`placas-preco${path}`, document.baseURI).toString();
}

/**
 * @param {string} path
 * @param {{ method?: string, body?: object }} [options]
 * @returns {Promise<unknown>}
 */
export async function api(path, options = {}) {
  const init = {
    method: options.method ?? 'GET',
    headers: { accept: 'application/json' },
    credentials: 'same-origin',
  };
  if (options.body !== undefined) {
    init.headers['content-type'] = 'application/json';
    init.body = JSON.stringify(options.body);
  }
  const response = await fetch(endpoint(path), init);
  let payload;
  try {
    payload = await response.json();
  } catch {
    payload = undefined;
  }
  if (!response.ok) {
    throw new Error(payload?.error?.message ?? `HTTP ${response.status}`);
  }
  return payload;
}

/** @param {number|null|undefined} cents @returns {string} */
export function formatBRL(cents) {
  if (cents === null || cents === undefined) return '';
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
}

/** @param {number} cents @returns {string} */
export function centsToInput(cents) {
  return new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cents / 100);
}

/** Formata a data e a hora da coleta em pt-BR, ou vazio quando inválida. @param {unknown} iso @returns {string} */
export function formatCollectedAt(iso) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/**
 * Converte o texto digitado em centavos. Vazio limpa o alvo.
 * @param {string} value
 * @returns {number|null|undefined} undefined quando o texto é inválido
 */
export function inputToCents(value) {
  const clean = String(value).replace(/R\$\s?/g, '').replace(/ /g, ' ').trim();
  if (clean === '') return null;
  const match = clean.match(/^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/);
  if (match) {
    const reais = Number(match[1].replace(/\./g, ''));
    const cents = Number((match[2] ?? '00').padEnd(2, '0'));
    return reais * 100 + cents;
  }
  const dotDecimal = clean.match(/^(\d+)\.(\d{1,2})$/);
  if (dotDecimal) {
    return Number(dotDecimal[1]) * 100 + Number(dotDecimal[2].padEnd(2, '0'));
  }
  return undefined;
}

/** Preço efetivo em centavos de uma oferta, Pix com reserva no cartão. @param {unknown} offer @returns {number|null} */
function effectivePrice(offer) {
  if (!offer || typeof offer !== 'object') return null;
  if (Number.isFinite(offer.pixCentavos)) return offer.pixCentavos;
  if (Number.isFinite(offer.cardCentavos)) return offer.cardCentavos;
  return null;
}

/**
 * Ofertas de uma placa ordenadas do menor para o maior preço efetivo.
 * Empate mantém a ordem gravada na coleta; oferta sem preço vai ao fim.
 * @param {unknown} offers
 * @param {string} boardId
 * @returns {object[]}
 */
export function offersForBoard(offers, boardId) {
  if (!Array.isArray(offers)) return [];
  return offers
    .filter((offer) => offer && offer.boardId === boardId)
    .sort((a, b) => {
      const priceA = effectivePrice(a);
      const priceB = effectivePrice(b);
      if (priceA !== null && priceB !== null) return priceA - priceB;
      if (priceA !== null) return -1;
      if (priceB !== null) return 1;
      return 0;
    });
}

/**
 * Menor preço da placa por dia, no fuso de São Paulo, dos dias mais
 * recentes para trás até o limite pedido. Cada ponto traz a variação
 * em centavos e em percentual contra o dia anterior da série.
 * @param {unknown} history
 * @param {string} boardId
 * @param {number} [days]
 * @returns {{ day: string, cents: number, deltaCents: number|null, deltaPercent: number|null }[]}
 */
export function dailyLowestSeries(history, boardId, days = 30) {
  if (!Array.isArray(history)) return [];
  const limit = Number.isFinite(days) && days > 0 ? Math.floor(days) : 30;
  const dayFormat = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const byDay = new Map();
  for (const item of history) {
    if (!item || item.boardId !== boardId) continue;
    if (!Number.isFinite(item.pixCentavos) || item.pixCentavos <= 0) continue;
    const date = new Date(item.at);
    if (Number.isNaN(date.getTime())) continue;
    const day = dayFormat.format(date);
    const current = byDay.get(day);
    if (current === undefined || item.pixCentavos < current) byDay.set(day, item.pixCentavos);
  }
  const entries = [...byDay.entries()]
    .sort(([dayA], [dayB]) => (dayA < dayB ? -1 : dayA > dayB ? 1 : 0))
    .slice(-limit);
  return entries.map(([day, cents], index) => {
    if (index === 0) return { day, cents, deltaCents: null, deltaPercent: null };
    const previous = entries[index - 1][1];
    return {
      day,
      cents,
      deltaCents: cents - previous,
      deltaPercent: ((cents - previous) / previous) * 100,
    };
  });
}

/**
 * @param {unknown} event
 * @returns {string}
 */
export function inputValue(event) {
  if (typeof event === 'string') return event;
  return event?.target?.value ?? '';
}
