/**
 * Mercado Livre pela API oficial.
 *
 * A busca pública sem credencial responde 403 e a listagem exige
 * login, então esta fonte entra com aplicativo de desenvolvedor
 * registrado pelo usuário no portal do Mercado Livre. O código de
 * autorização vira token uma vez; o token de renovação fica no cofre
 * de credenciais do DSH (`modifyRecord`, escrita serializada própria
 * para rotação de token) e nunca volta para a tela. A senha da conta
 * do usuário não é pedida nem guardada em nenhum momento.
 *
 * @module dsh-placas-preco/adapters/mercadolivre
 */

import { brlToCentavos, titleMatchesBoard } from '../modelo.js';

const TOKEN_URL = 'https://api.mercadolibre.com/oauth/token';
const SEARCH_URL = 'https://api.mercadolibre.com/sites/MLB/search';

/** Endereço de retorno exigido pelo portal: https público do repositório do plugin. */
export const REDIRECT_URI = 'https://github.com/markus-aiassistant-gustassou/dsh-placas-preco';

/** Motivo gravado no estado da fonte enquanto não há conexão. */
export const MERCADOLIVRE_REASON = 'api-v2';

/** Chave do registro no cofre de credenciais do DSH. */
export const ML_RECORD_KEY = 'placas-preco-mercadolivre-grant';

/** Erro devolvido pela API do Mercado Livre. */
export class MlApiError extends Error {
  /**
   * @param {string} message
   * @param {number} status
   */
  constructor(message, status) {
    super(message);
    this.name = 'MlApiError';
    this.status = status;
    this.code = 'ml-api-error';
  }
}

/**
 * @returns {Error} erro marcado como não conectado
 */
function notConnectedError() {
  const error = new Error('Mercado Livre não conectado');
  error.code = 'ml-not-connected';
  return error;
}

/**
 * @param {string} collectedAt
 * @returns {{ status: string, reason: string, collectedAt: string }}
 */
export function blockedStatus(collectedAt) {
  return { status: 'blocked', reason: MERCADOLIVRE_REASON, collectedAt };
}

/**
 * Chama o endpoint de token com o corpo em formato de formulário.
 * @param {Record<string, string>} params
 * @param {typeof fetch} fetchImpl
 * @returns {Promise<{ accessToken: string, refreshToken?: string, expiresIn: number, userId: unknown }>}
 */
async function postToken(params, fetchImpl) {
  const response = await fetchImpl(TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: new URLSearchParams(params).toString(),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new MlApiError(data?.message ?? `HTTP ${response.status}`, response.status);
  }
  if (!data?.access_token) {
    throw new MlApiError('Resposta da API sem token', response.status || 502);
  }
  return {
    accessToken: data.access_token,
    refreshToken: typeof data.refresh_token === 'string' ? data.refresh_token : undefined,
    expiresIn: Number(data.expires_in) || 21600,
    userId: data.user_id ?? null,
  };
}

/**
 * Troca o código de autorização por tokens.
 * @param {{ code: string, clientId: string, clientSecret: string, redirectUri?: string, fetchImpl?: typeof fetch }} options
 */
export async function exchangeCode(options) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  return postToken(
    {
      grant_type: 'authorization_code',
      client_id: options.clientId,
      client_secret: options.clientSecret,
      code: options.code,
      redirect_uri: options.redirectUri ?? REDIRECT_URI,
    },
    fetchImpl,
  );
}

/**
 * Renova o token de acesso. Aceita token de renovação rotacionado.
 * @param {{ refreshToken: string, clientId: string, clientSecret: string, fetchImpl?: typeof fetch }} options
 */
export async function refreshAccessToken(options) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const tokens = await postToken(
    {
      grant_type: 'refresh_token',
      client_id: options.clientId,
      client_secret: options.clientSecret,
      refresh_token: options.refreshToken,
    },
    fetchImpl,
  );
  return { ...tokens, refreshToken: tokens.refreshToken ?? options.refreshToken };
}

/**
 * Filtra os resultados da busca oficial para uma placa do catálogo.
 * Só anúncio novo, com título casado por tokens, sem envio
 * internacional e com vendedor no Brasil entra. O preço da API é
 * único, então entra como preço de cartão; Pix o Mercado Livre não
 * publica nesse campo.
 * @param {unknown} data resposta da API
 * @param {object} board
 * @returns {{ title: string, url: string, pixCentavos: number|null, cardCentavos: number|null, sellerName?: string }[]}
 */
export function parseSearchResults(data, board) {
  const results = Array.isArray(data?.results) ? data.results : [];
  const offers = [];
  for (const item of results) {
    if (item === null || typeof item !== 'object' || typeof item.title !== 'string') continue;
    if (item.condition && item.condition !== 'new') continue;
    if (!titleMatchesBoard(item.title, board)) continue;
    const shippingMode = item.shipping?.international_delivery_mode;
    if (shippingMode && shippingMode !== 'none') continue;
    const countryId = item.seller_address?.country?.id;
    if (countryId && countryId !== 'BR') continue;
    const cents = brlToCentavos(item.price);
    if (cents === null || cents === 0) continue;
    offers.push({
      title: item.title,
      url: typeof item.permalink === 'string' ? item.permalink : '',
      pixCentavos: null,
      cardCentavos: cents,
      sellerName: typeof item.seller?.nickname === 'string' ? item.seller.nickname : undefined,
    });
  }
  offers.sort((a, b) => (a.cardCentavos ?? 0) - (b.cardCentavos ?? 0));
  return offers;
}

/**
 * Busca uma placa na API oficial com o token do aplicativo.
 * @param {{ board: object, accessToken: string, fetchImpl?: typeof fetch, limit?: number }} options
 */
export async function searchBoard(options) {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const limit = options.limit ?? 50;
  const query = options.board.searchTerm ?? options.board.nome ?? '';
  const url = `${SEARCH_URL}?q=${encodeURIComponent(query)}&limit=${limit}`;
  const response = await fetchImpl(url, {
    headers: {
      Authorization: `Bearer ${options.accessToken}`,
      Accept: 'application/json',
    },
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new MlApiError(data?.message ?? `HTTP ${response.status}`, response.status);
  }
  return parseSearchResults(data, options.board);
}

/**
 * Guarda e renova as credenciais do aplicativo no cofre do DSH.
 * O token de acesso fica só em memória, com margem de 60 segundos
 * antes de vencer; o de renovação fica no registro do cofre.
 * @param {{ credentials: object|undefined, fetchImpl?: typeof fetch, now?: () => number, recordKey?: string }} options
 */
export function createMlAuth(options = {}) {
  const credentials = options.credentials;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const now = options.now ?? (() => Date.now());
  const recordKey = options.recordKey ?? ML_RECORD_KEY;
  let cache = null;

  async function readPayload() {
    if (!credentials) return undefined;
    const record = await credentials.readRecord(recordKey);
    return record?.kind === 'grant' ? record.payload : undefined;
  }

  async function writePayload(payload) {
    await credentials.modifyRecord(recordKey, () => ({ kind: 'grant', payload }));
  }

  return {
    /**
     * Estado para a tela mostra só presença e conexão, nunca valores.
     * @returns {Promise<{ hasAppCredentials: boolean, connected: boolean, userId: unknown }>}
     */
    async status() {
      let payload;
      try {
        payload = await readPayload();
      } catch {
        payload = undefined;
      }
      return {
        hasAppCredentials: Boolean(payload?.clientId && payload?.clientSecret),
        connected: Boolean(payload?.refreshToken),
        userId: payload?.userId ?? null,
      };
    },

    /**
     * @param {{ clientId: string, clientSecret: string }} input
     */
    async saveAppCredentials(input) {
      if (!credentials) throw notConnectedError();
      const previous = await readPayload().catch(() => undefined);
      const sameApp = previous?.clientId === input.clientId;
      await writePayload({
        clientId: input.clientId,
        clientSecret: input.clientSecret,
        refreshToken: sameApp ? previous?.refreshToken : undefined,
        userId: sameApp ? previous?.userId ?? null : null,
      });
      cache = null;
    },

    /**
     * @param {string} code código de autorização da tela do Mercado Livre
     * @param {string} [redirectUri]
     * @returns {Promise<{ connected: boolean, userId: unknown }>}
     */
    async exchange(code, redirectUri = REDIRECT_URI) {
      if (!credentials) throw notConnectedError();
      const payload = await readPayload();
      if (!payload?.clientId || !payload?.clientSecret) {
        const error = new Error('Salve primeiro o código e o segredo do aplicativo');
        error.code = 'ml-app-not-configured';
        throw error;
      }
      const tokens = await exchangeCode({
        code,
        clientId: payload.clientId,
        clientSecret: payload.clientSecret,
        redirectUri,
        fetchImpl,
      });
      await writePayload({ ...payload, refreshToken: tokens.refreshToken, userId: tokens.userId });
      cache = { accessToken: tokens.accessToken, expiresAt: now() + tokens.expiresIn * 1000 - 60000 };
      return { connected: true, userId: tokens.userId };
    },

    /**
     * @returns {Promise<string>} token de acesso válido
     */
    async getAccessToken() {
      if (cache && cache.expiresAt > now()) return cache.accessToken;
      if (!credentials) throw notConnectedError();
      const payload = await readPayload();
      if (!payload?.refreshToken || !payload?.clientId || !payload?.clientSecret) {
        throw notConnectedError();
      }
      const tokens = await refreshAccessToken({
        refreshToken: payload.refreshToken,
        clientId: payload.clientId,
        clientSecret: payload.clientSecret,
        fetchImpl,
      });
      if (tokens.refreshToken && tokens.refreshToken !== payload.refreshToken) {
        await writePayload({ ...payload, refreshToken: tokens.refreshToken, userId: tokens.userId ?? payload.userId });
      }
      cache = { accessToken: tokens.accessToken, expiresAt: now() + tokens.expiresIn * 1000 - 60000 };
      return cache.accessToken;
    },
  };
}

export default {
  blockedStatus,
  createMlAuth,
  exchangeCode,
  parseSearchResults,
  refreshAccessToken,
  searchBoard,
  MlApiError,
};
