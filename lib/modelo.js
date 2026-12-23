/**
 * Nome de placa e preço em texto brasileiro.
 *
 * Os títulos das lojas variam em caixa, acento e hífen: "B760M-A",
 * "B760m A" e "B760M-A WIFI II" precisam ser comparados por tokens
 * inteiros, nunca por substring. É isso que separa a Prime B760M-A D4
 * do modelo AYW de 2 slots ("b760m" seguido de "ayw", não de "a") e da
 * gêmea DDR5, que carrega o token "ddr5" no título.
 *
 * @module dsh-placas-preco/modelo
 */

/**
 * Converte um valor em reais para centavos inteiros.
 * Aceita o formato brasileiro com ponto de milhar e vírgula decimal,
 * com ou sem o símbolo R$. Valor decimal vindo de API numérica também
 * é aceito. Texto sem número devolve null.
 * @param {unknown} value
 * @returns {number|null}
 */
export function brlToCentavos(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? Math.round(value * 100) : null;
  }
  if (typeof value !== 'string') return null;
  const match = value.replace(/ /g, ' ').match(/(\d{1,3}(?:\.\d{3})+|\d+),(\d{2})/);
  if (!match) return null;
  const reais = Number(match[1].replace(/\./g, ''));
  const centavos = Number(match[2]);
  if (!Number.isFinite(reais) || !Number.isFinite(centavos)) return null;
  return reais * 100 + centavos;
}

/**
 * Texto normalizado para comparação: sem acento, minúsculas e a
 * grafia "wi-fi" junto como "wifi".
 * @param {unknown} value
 * @returns {string}
 */
export function normalizeText(value) {
  if (typeof value !== 'string') return '';
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/wi\s*-\s*fi/g, 'wifi')
    .replace(/\bwi\s+fi\b/g, 'wifi');
}

/**
 * Tokens alfanuméricos do título, na ordem em que aparecem.
 * @param {unknown} value
 * @returns {string[]}
 */
export function tokensOf(value) {
  return normalizeText(value).match(/[a-z0-9]+/g) ?? [];
}

/**
 * @param {string[]} tokens
 * @param {string[]} sequence
 */
function hasSequence(tokens, sequence) {
  if (sequence.length === 0 || sequence.length > tokens.length) return false;
  for (let i = 0; i + sequence.length <= tokens.length; i += 1) {
    let ok = true;
    for (let j = 0; j < sequence.length; j += 1) {
      if (tokens[i + j] !== sequence[j]) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  return false;
}

/**
 * O título pertence à placa do catálogo? Exige a sequência de tokens
 * do modelo, um dos grupos obrigatórios e nenhum token excluído.
 * @param {unknown} title
 * @param {{ matchSequence: string[], includeAny?: string[][], excludeTokens?: string[] }} board
 * @returns {boolean}
 */
export function titleMatchesBoard(title, board) {
  if (typeof title !== 'string' || title.trim() === '' || !board) return false;
  const tokens = tokensOf(title);
  if (!hasSequence(tokens, board.matchSequence ?? [])) return false;
  const exclude = board.excludeTokens ?? [];
  if (exclude.some((token) => tokens.includes(token))) return false;
  const groups = board.includeAny ?? [];
  if (groups.length === 0) return true;
  return groups.some((group) => group.every((token) => tokens.includes(token)));
}
