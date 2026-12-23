/**
 * Tradutor da KaBuM!.
 *
 * A página do produto traz o bloco `__NEXT_DATA__` com
 * `product.prices`: `price` é o valor no cartão e
 * `priceWithDiscount`, o Pix. A busca traz a mesma estrutura por
 * produto, com `price`, `priceWithDiscount`, `code` e `sellerName`.
 * Os dois formatos são aceitos aqui. O preço da busca pode divergir
 * do da página do produto, por isso a página do produto tem
 * prioridade quando o código da placa é conhecido.
 *
 * @module dsh-placas-preco/adapters/kabum
 */

import { brlToCentavos, titleMatchesBoard } from '../modelo.js';
import { decodeEntities } from './listing.js';

/**
 * @param {string} html
 * @returns {unknown|null} JSON embutido da página, quando existe
 */
export function extractNextData(html) {
  if (typeof html !== 'string') return null;
  const match = html.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
  if (!match) return null;
  try {
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}

/**
 * @param {object} candidate
 * @returns {{ title: string, url: string, pixCentavos: number|null, cardCentavos: number|null, sellerName?: string, code?: unknown }}
 */
function toOffer(candidate) {
  const pixCentavos = brlToCentavos(candidate.priceWithDiscount ?? candidate.price);
  const cardCentavos = brlToCentavos(candidate.price);
  return {
    title: candidate.name,
    url: candidate.code !== undefined && candidate.code !== null
      ? `https://www.kabum.com.br/produto/${candidate.code}/placa-mae`
      : '',
    pixCentavos,
    cardCentavos,
    sellerName: typeof candidate.sellerName === 'string' ? candidate.sellerName : undefined,
    code: candidate.code,
  };
}

/**
 * Coleta os objetos de produto espalhados pelo JSON da página.
 * @param {unknown} data
 * @returns {object[]}
 */
function collectCandidates(data) {
  const out = [];
  const seen = new Set();
  const walk = (value, parentName) => {
    if (Array.isArray(value)) {
      for (const item of value) walk(item, parentName);
      return;
    }
    if (value === null || typeof value !== 'object') return;
    const ownName =
      typeof value.name === 'string' ? value.name : typeof value.title === 'string' ? value.title : parentName;
    let candidate = null;
    if (typeof value.price === 'number' && ownName) {
      candidate = {
        name: ownName,
        code: value.code ?? value.id,
        price: value.price,
        priceWithDiscount: typeof value.priceWithDiscount === 'number' ? value.priceWithDiscount : undefined,
        available: value.available !== false,
        sellerName: value.sellerName,
      };
    } else if (value.prices !== null && typeof value.prices === 'object' && typeof value.prices.price === 'number' && ownName) {
      candidate = {
        name: ownName,
        code: value.code ?? value.id,
        price: value.prices.price,
        priceWithDiscount:
          typeof value.prices.priceWithDiscount === 'number' ? value.prices.priceWithDiscount : undefined,
        available: value.available !== false,
        sellerName: value.sellerName,
      };
    }
    if (candidate) {
      const key = `${candidate.code ?? ''}|${candidate.name}|${candidate.price}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push(candidate);
      }
    }
    for (const nested of Object.values(value)) walk(nested, ownName);
  };
  walk(data, undefined);
  return out;
}

/**
 * @param {object} a
 * @param {object} b
 */
function byPrice(a, b) {
  const pa = a.pixCentavos ?? a.cardCentavos ?? Number.MAX_SAFE_INTEGER;
  const pb = b.pixCentavos ?? b.cardCentavos ?? Number.MAX_SAFE_INTEGER;
  return pa - pb;
}

/**
 * Ofertas da página de busca da KaBuM!.
 * @param {string} html
 * @param {object} board
 * @returns {object[]}
 */
export function parseKabumSearchHtml(html, board) {
  const data = extractNextData(html);
  if (!data) return [];
  return collectCandidates(data)
    .filter((candidate) => candidate.available && titleMatchesBoard(candidate.name, board))
    .map(toOffer)
    .filter((offer) => offer.pixCentavos !== null || offer.cardCentavos !== null)
    .sort(byPrice);
}

/**
 * Título vindo das meta tags, para o fallback por JSON-LD.
 * @param {string} html
 * @returns {string}
 */
function metaTitle(html) {
  const og = html.match(/property="og:title"\s+content="([^"]*)"/i);
  if (og) return decodeEntities(og[1]);
  const title = html.match(/<title[^>]*>([^<]*)<\/title>/i);
  return title ? decodeEntities(title[1]) : '';
}

/**
 * Oferta da página de produto da KaBuM!. Devolve null quando a
 * página não é da placa procurada.
 * @param {string} html
 * @param {object} board
 * @returns {object|null}
 */
export function parseKabumProductHtml(html, board) {
  if (typeof html !== 'string' || html === '') return null;
  const data = extractNextData(html);
  if (data) {
    const offers = collectCandidates(data)
      .filter((candidate) => candidate.available && titleMatchesBoard(candidate.name, board))
      .map(toOffer)
      .filter((offer) => offer.pixCentavos !== null || offer.cardCentavos !== null)
      .sort(byPrice);
    if (offers.length > 0) return offers[0];
  }
  for (const match of html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)) {
    let parsed;
    try {
      parsed = JSON.parse(match[1]);
    } catch {
      continue;
    }
    const items = Array.isArray(parsed) ? parsed : [parsed];
    for (const item of items) {
      const offers = item?.offers;
      const price = typeof offers?.price === 'number' ? offers.price : undefined;
      const title = typeof item?.name === 'string' ? item.name : metaTitle(html);
      if (price !== undefined && titleMatchesBoard(title, board)) {
        const cents = brlToCentavos(price);
        return { title, url: '', pixCentavos: cents, cardCentavos: cents, sellerName: undefined, code: undefined };
      }
    }
  }
  return null;
}

export default { parseKabumProductHtml, parseKabumSearchHtml, extractNextData };
