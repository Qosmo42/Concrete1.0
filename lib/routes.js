/**
 * Superfície HTTP do painel.
 *
 * Todas as rotas ficam sob `/placas-preco` e passam pela barreira de
 * loopback: socket local, Host local e marcadores de mesma origem do
 * navegador. Requisição de outra origem recebe 403 antes de qualquer
 * leitura ou escrita.
 *
 * @module dsh-placas-preco/routes
 */

/** Prefixo registrado no servidor web do host. */
export const PREFIX = '/placas-preco';

/** Erro com status HTTP próprio. */
export class RouteError extends Error {
  /**
   * @param {number} statusCode
   * @param {string} code
   * @param {string} message
   */
  constructor(statusCode, code, message) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

/** @param {string|undefined} address */
function isLoopbackAddress(address) {
  if (typeof address !== 'string' || address === '') return false;
  const normalized = address.toLowerCase();
  if (normalized === '::1') return true;
  if (normalized.startsWith('::ffff:')) return isLoopbackAddress(normalized.slice(7));
  const parts = normalized.split('.');
  return parts.length === 4 && parts[0] === '127' && parts.every((part) => /^\d{1,3}$/.test(part) && Number(part) <= 255);
}

/** @param {string|undefined} hostname */
function isLoopbackHostname(hostname) {
  if (typeof hostname !== 'string' || hostname === '') return false;
  if (hostname === 'localhost' || hostname === '[::1]') return true;
  return isLoopbackAddress(hostname);
}

/**
 * Se a requisição pode entrar em qualquer rota do painel.
 * @param {{ headers: Record<string, unknown>, socket?: { remoteAddress?: string } }} req
 * @returns {boolean}
 */
export function trusted(req) {
  const headers = req.headers ?? {};
  if (headers['sec-fetch-site'] === 'cross-site') return false;
  const remote = req.socket?.remoteAddress;
  if (typeof remote === 'string' && remote !== '' && !isLoopbackAddress(remote)) return false;
  const host = headers.host;
  if (typeof host === 'string' && host !== '') {
    try {
      if (!isLoopbackHostname(new URL(`http://${host}`).hostname)) return false;
    } catch {
      return false;
    }
  }
  const origin = headers.origin;
  if (typeof origin === 'string' && origin !== '') {
    let parsed;
    try {
      parsed = new URL(origin);
    } catch {
      return false;
    }
    if (!isLoopbackHostname(parsed.hostname)) return false;
    if (typeof host === 'string' && host !== '' && parsed.host !== host) return false;
  }
  return true;
}

/**
 * Responde JSON sem cache.
 * @param {object} res
 * @param {number} status
 * @param {unknown} payload
 */
export function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

/**
 * @param {object} res
 * @param {number} status
 * @param {string} code
 * @param {string} message
 */
export function fail(res, status, code, message) {
  return send(res, status, { error: { code, message } });
}

/**
 * Confere o método e responde 405 quando não bate.
 * @param {object} req
 * @param {object} res
 * @param {string} method
 * @returns {boolean}
 */
export function requireMethod(req, res, method) {
  if (req.method === method) return true;
  res.setHeader('Allow', method);
  fail(res, 405, 'method-not-allowed', `use ${method}`);
  return false;
}

/**
 * Lê um corpo JSON com limite.
 * @param {object} req
 * @param {number} [limit]
 * @returns {Promise<object>}
 */
async function readJson(req, limit = 65536) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new RouteError(413, 'too-large', 'corpo grande demais');
    chunks.push(chunk);
  }
  if (size === 0) return {};
  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return parsed !== null && typeof parsed === 'object' ? parsed : {};
  } catch {
    throw new RouteError(400, 'bad-request', 'JSON inválido');
  }
}

/**
 * @param {object} res
 * @param {unknown} error
 * @param {object} deps
 */
function failFromError(res, error, deps) {
  if (error instanceof RouteError) return fail(res, error.statusCode, error.code, error.message);
  deps.logger?.warn?.(`rota falhou: ${error?.message ?? error}`);
  return fail(res, 500, 'internal', 'falha interna do painel');
}

/**
 * Monta o handler HTTP.
 * @param {object} deps
 * @param {string} deps.version
 * @param {string} [deps.loadedAt]
 * @param {() => Promise<object>} deps.getState
 * @param {() => Promise<object>} deps.getSettings
 * @param {(patch: object) => Promise<object>} deps.applySettings
 * @param {(boardId: string, centavos: number|null) => Promise<object>} deps.applyTarget
 * @param {() => Promise<object>} deps.refresh
 * @param {(boardId: string) => Promise<object>} [deps.refreshBoard]
 * @param {() => Promise<object>} [deps.mlStatus]
 * @param {(input: { clientId: string, clientSecret: string }) => Promise<object>} [deps.mlSaveCredentials]
 * @param {(code: string, redirectUri?: string) => Promise<object>} [deps.mlExchange]
 * @param {object} [deps.logger]
 * @returns {(req: object, res: object) => Promise<void>}
 */
export function createRoutes(deps) {
  return async function handler(req, res) {
    try {
      let url;
      try {
        url = new URL(req.url ?? '/', 'http://localhost');
      } catch {
        return fail(res, 400, 'bad-request', 'endereço inválido');
      }
      if (!url.pathname.startsWith(PREFIX)) return fail(res, 404, 'not-found', 'rota desconhecida');
      if (!trusted(req)) return fail(res, 403, 'forbidden', 'somente loopback');

      const route = url.pathname.slice(PREFIX.length) || '/';

      if (route === '/health') {
        if (!requireMethod(req, res, 'GET')) return;
        return send(res, 200, { ok: true, version: deps.version, loadedAt: deps.loadedAt ?? null });
      }

      if (route === '/state') {
        if (!requireMethod(req, res, 'GET')) return;
        return send(res, 200, await deps.getState());
      }

      if (route === '/config') {
        if (req.method === 'GET') return send(res, 200, await deps.getSettings());
        if (req.method === 'POST') {
          const body = await readJson(req);
          return send(res, 200, await deps.applySettings(body));
        }
        res.setHeader('Allow', 'GET, POST');
        return fail(res, 405, 'method-not-allowed', 'use GET ou POST');
      }

      if (route === '/target') {
        if (!requireMethod(req, res, 'POST')) return;
        const body = await readJson(req);
        if (typeof body.boardId !== 'string' || body.boardId.trim() === '' || body.boardId.length > 120) {
          throw new RouteError(400, 'bad-request', 'informe a placa');
        }
        const centavos = body.centavos;
        if (!(centavos === null || (Number.isFinite(centavos) && Number.isInteger(centavos) && centavos > 0))) {
          throw new RouteError(400, 'bad-request', 'alvo deve ser valor positivo em centavos ou null');
        }
        return send(res, 200, await deps.applyTarget(body.boardId.trim(), centavos));
      }

      if (route === '/refresh') {
        if (!requireMethod(req, res, 'POST')) return;
        return send(res, 200, await deps.refresh());
      }

      if (route === '/refresh-board') {
        if (!requireMethod(req, res, 'POST')) return;
        if (typeof deps.refreshBoard !== 'function') return fail(res, 501, 'unavailable', 'atualizar placa indisponível');
        const body = await readJson(req);
        if (typeof body.boardId !== 'string' || body.boardId.trim() === '' || body.boardId.length > 120) {
          throw new RouteError(400, 'bad-request', 'informe a placa');
        }
        return send(res, 200, await deps.refreshBoard(body.boardId.trim()));
      }

      if (route === '/mercadolivre/status') {
        if (!requireMethod(req, res, 'GET')) return;
        if (typeof deps.mlStatus !== 'function') return fail(res, 501, 'unavailable', 'Mercado Livre indisponível');
        return send(res, 200, await deps.mlStatus());
      }

      if (route === '/mercadolivre/credentials') {
        if (!requireMethod(req, res, 'POST')) return;
        if (typeof deps.mlSaveCredentials !== 'function') return fail(res, 501, 'unavailable', 'Mercado Livre indisponível');
        const body = await readJson(req);
        if (
          typeof body.clientId !== 'string' || body.clientId.trim() === '' || body.clientId.length > 200 ||
          typeof body.clientSecret !== 'string' || body.clientSecret.trim() === '' || body.clientSecret.length > 200
        ) {
          throw new RouteError(400, 'bad-request', 'informe código e segredo do aplicativo');
        }
        return send(res, 200, await deps.mlSaveCredentials({ clientId: body.clientId.trim(), clientSecret: body.clientSecret.trim() }));
      }

      if (route === '/mercadolivre/exchange') {
        if (!requireMethod(req, res, 'POST')) return;
        if (typeof deps.mlExchange !== 'function') return fail(res, 501, 'unavailable', 'Mercado Livre indisponível');
        const body = await readJson(req);
        if (typeof body.code !== 'string' || body.code.trim() === '' || body.code.length > 500) {
          throw new RouteError(400, 'bad-request', 'informe o código de autorização');
        }
        const redirectUri = typeof body.redirectUri === 'string' && body.redirectUri.trim() !== ''
          ? body.redirectUri.trim().slice(0, 500)
          : undefined;
        return send(res, 200, await deps.mlExchange(body.code.trim(), redirectUri));
      }

      return fail(res, 404, 'not-found', 'rota desconhecida');
    } catch (error) {
      return failFromError(res, error, deps);
    }
  };
}

export default createRoutes;
