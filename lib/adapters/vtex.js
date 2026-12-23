/**
 * Tradutor das lojas VTEX pela busca pública de catálogo.
 *
 * Lojas VTEX como InfoStore e Fast Shop expõem
 * `/api/catalog_system/pub/products/search?ft=<termo>` com nome,
 * preço, quantidade disponível e vendedor de cada produto. O preço
 * da API já é o valor de venda; o Pix não vem no campo, então a
 * oferta entra como preço de cartão.
 *
 * @module dsh-placas-preco/adapters/vtex
 */

import { brlToCentavos, titleMatchesBoard } from '../modelo.js';
import { decodeEntities } from './listing.js';

/**
 * @param {unknown} offer bloco commertialOffer do primeiro vendedor
 * @returns {{ cents: number|null, available: boolean, sellerName?: string }}
 */
function readOffer(offer) {
  if (offer === null || typeof offer !== 'object') return { cents: null, available: false };
  const cents = brlToCentavos(offer.Price);
  const quantity = offer.AvailableQuantity;
  return {
    cents,
    available: typeof quantity !== 'number' || quantity > 0,
    sellerName: typeof offer.SellerName === 'string' ? offer.SellerName : typeof offer.sellerName === 'string' ? offer.sellerName : undefined,
  };
}

/**
 * Converte a resposta da busca VTEX em ofertas da placa.
 * @param {unknown} data JSON da API
 * @param {object} board
 * @param {string} baseUrl endereço base da loja, para resolver o link
 * @returns {{ title: string, url: string, pixCentavos: number|null, cardCentavos: number|null, sellerName?: string }[]}
 */
export function parseVtexSearch(data, board, baseUrl) {
  if (!Array.isArray(data)) return [];
  const offers = [];
  for (const product of data) {
    if (product === null || typeof product !== 'object') continue;
    const name = product.productName;
    if (typeof name !== 'string' || !titleMatchesBoard(name, board)) continue;
    const item = Array.isArray(product.items) ? product.items[0] : undefined;
    const seller = Array.isArray(item?.sellers) ? item.sellers[0] : undefined;
    const info = readOffer(seller?.commertialOffer);
    if (info.cents === null || info.cents === 0 || !info.available) continue;
    let url = '';
    if (typeof product.link === 'string' && product.link !== '') {
      try {
        url = new URL(product.link, baseUrl).href;
      } catch {
        url = product.link;
      }
    }
    offers.push({
      title: name,
      url,
      pixCentavos: null,
      cardCentavos: info.cents,
      sellerName: info.sellerName,
    });
  }
  offers.sort((a, b) => (a.cardCentavos ?? 0) - (b.cardCentavos ?? 0));
  return offers;
}

/**
 * Aceita o JSON cru da API e também o JSON embrulhado em página do
 * navegador, onde o corpo vem dentro de um elemento pre escapado.
 * @param {string} html
 * @param {object} board
 * @param {string} baseUrl
 * @returns {object[]}
 */
export function parseVtexHtml(html, board, baseUrl) {
  if (typeof html !== 'string' || html.trim() === '') return [];
  const trimmed = html.trim();
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      return parseVtexSearch(JSON.parse(trimmed), board, baseUrl);
    } catch {
      return [];
    }
  }
  const text = decodeEntities(html.replace(/<[^>]+>/g, ' ')).trim();
  try {
    return parseVtexSearch(JSON.parse(text), board, baseUrl);
  } catch {
    return [];
  }
}

export default { parseVtexSearch, parseVtexHtml };
