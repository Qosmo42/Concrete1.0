/**
 * Tradutor genérico das listagens de loja.
 *
 * As lojas de busca têm o mesmo formato de cartão: link com o nome do
 * produto e, logo depois no texto, os preços. O Pix é o preço seguido
 * da expressão "à vista no Pix" ou "desconto no PIX"; o total no
 * cartão é o preço seguido de "Em até" ou "valor total parcelado".
 * Valor de parcela ("12x de R$ ...") e preço zero nunca contam.
 *
 * @module dsh-placas-preco/adapters/listing
 */

import { brlToCentavos, normalizeText, titleMatchesBoard } from '../modelo.js';

/**
 * Decodifica as entidades HTML mais comuns nos títulos e preços.
 * @param {string} value
 * @returns {string}
 */
export function decodeEntities(value) {
  return value
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_all, code) => {
      const n = Number(code);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCharCode(n) : ' ';
    });
}

/**
 * Remove elementos escondidos com display none inline. Lojas com
 * selo de estoque controlado por JavaScript, como a Guerra Digital,
 * escondem o selo de esgotado quando há estoque; sem essa remoção,
 * o texto cru acusa esgotado em todos os cartões.
 * @param {string} html
 * @returns {string}
 */
export function removeHiddenElements(html) {
  let out = html;
  for (let pass = 0; pass < 3; pass += 1) {
    const next = out.replace(
      /<(div|span|li|section|article|p|a)\b[^>]*style="[^"]*display\s*:\s*none[^"]*"[^>]*>[\s\S]*?<\/\1>/gi,
      ' ',
    );
    if (next === out) break;
    out = next;
  }
  return out;
}

/**
 * Remove scripts e estilos e transforma o HTML em texto corrido.
 * @param {string} html
 * @returns {string}
 */
export function htmlToText(html) {
  if (typeof html !== 'string') return '';
  const noBlocks = removeHiddenElements(html)
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ');
  return decodeEntities(noBlocks.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

/**
 * Classifica os preços de um cartão em Pix e cartão.
 * @param {string} text texto corrido do cartão
 * @returns {{ pixCentavos: number|null, cardCentavos: number|null }}
 */
export function parseCardPrices(text) {
  const priceRe = /R\$\s?(\d{1,3}(?:\.\d{3})*,\d{2}|\d+,\d{2})/g;
  const entries = [];
  for (const match of text.matchAll(priceRe)) {
    const cents = brlToCentavos(match[0]);
    if (cents === null || cents === 0) continue;
    entries.push({ cents, start: match.index, end: match.index + match[0].length });
  }
  let pixCentavos = null;
  let cardCentavos = null;
  const usable = [];
  for (const entry of entries) {
    const before = text.slice(Math.max(0, entry.start - 40), entry.start).toLowerCase();
    if (/\d+\s*x\s*de\s*$/.test(before)) continue;
    const after = text.slice(entry.end, entry.end + 80).toLowerCase();
    usable.push(entry);
    const afterTrim = after.trimStart();
    const nearAfter = after.slice(0, 60);
    if (pixCentavos === null && !/^por\b/.test(afterTrim) && /pix/.test(nearAfter) && /vista|desconto/.test(nearAfter)) {
      pixCentavos = entry.cents;
    } else if (cardCentavos === null && /^(em até|valor total|total parcelado)/.test(afterTrim)) {
      cardCentavos = entry.cents;
    }
  }
  if (pixCentavos === null && cardCentavos === null && usable.length > 0) {
    cardCentavos = usable[0].cents;
  }
  return { pixCentavos, cardCentavos };
}

/**
 * @param {string} text
 * @param {number} from
 * @returns {string} texto até o título do próximo cartão
 */
function truncateBeforeNextCard(text, from) {
  const rest = text.slice(from);
  const match = rest.slice(80).search(/placa[- ]?m[ãa]e/i);
  if (match < 0) return text;
  return text.slice(0, from + 80 + match);
}

/**
 * Extrai ofertas de uma página de busca renderizada.
 * @param {string} html
 * @param {object} board placa do catálogo, com a regra de título
 * @param {string} baseUrl endereço da página, para resolver os links
 * @returns {{ title: string, url: string, pixCentavos: number|null, cardCentavos: number|null }[]}
 */
export function parseListingHtml(html, board, baseUrl) {
  if (typeof html !== 'string' || html === '') return [];
  const clean = html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ');
  const anchorRe = /<a\b([^>]*)>([\s\S]*?)<\/a>/gi;
  const offers = [];
  const seenUrls = new Set();
  for (const match of clean.matchAll(anchorRe)) {
    const attrs = match[1] ?? '';
    const hrefMatch = attrs.match(/href\s*=\s*"([^"]*)"/i) ?? attrs.match(/href\s*=\s*'([^']*)'/i);
    if (!hrefMatch) continue;
    const href = decodeEntities(hrefMatch[1]).trim();
    if (href === '' || href.startsWith('#') || /^javascript:/i.test(href)) continue;
    const titleAttr = attrs.match(/title\s*=\s*"([^"]*)"/i)?.[1];
    const altAttr = match[2].match(/alt\s*=\s*"([^"]*)"/i)?.[1];
    const candidates = [htmlToText(match[2]), titleAttr ? decodeEntities(titleAttr) : '', altAttr ? decodeEntities(altAttr) : ''];
    const title = candidates.find((candidate) => titleMatchesBoard(candidate, board));
    if (title === undefined) continue;
    let url;
    try {
      url = new URL(href, baseUrl).href;
    } catch {
      continue;
    }
    if (seenUrls.has(url)) continue;
    const windowText = htmlToText(clean.slice(match.index, match.index + 7000));
    const cardText = truncateBeforeNextCard(windowText, 0);
    const head = cardText.slice(0, 1600);
    if (/open\s*box/i.test(`${title} ${cardText.slice(0, 300)}`)) continue;
    const prices = parseCardPrices(head);
    const unavailableRe = /indispon[ií]vel|esgotado|fora de estoque|sem estoque|avise-me/i;
    const titleAt = head.toLowerCase().indexOf('b760m');
    const beforeTitle = titleAt > 0 ? head.slice(Math.max(0, titleAt - 40), titleAt) : '';
    if (unavailableRe.test(beforeTitle)) {
      seenUrls.add(url);
      continue;
    }
    const fromTitle = titleAt >= 0 ? head.slice(titleAt) : head;
    const unavailableAt = fromTitle.search(unavailableRe);
    if (unavailableAt >= 0) {
      const firstPriceAt = fromTitle.search(/R\$\s?[\d\.]+\,\d{2}/);
      if (firstPriceAt < 0 || unavailableAt < firstPriceAt) {
        seenUrls.add(url);
        continue;
      }
    }
    if (prices.pixCentavos === null && prices.cardCentavos === null) continue;
    seenUrls.add(url);
    offers.push({
      title: normalizeText(title).slice(0, 240) === title ? title.slice(0, 240) : title.slice(0, 240),
      url,
      pixCentavos: prices.pixCentavos,
      cardCentavos: prices.cardCentavos,
    });
  }
  return offers;
}

export default { parseListingHtml, parseCardPrices, htmlToText, decodeEntities };
