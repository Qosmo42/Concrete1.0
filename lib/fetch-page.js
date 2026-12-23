/**
 * Busca de página nos dois caminhos: HTTP direto e navegador real.
 *
 * O caminho direto usa o fetch do Node. Quando a loja responde 403, o
 * caminho navegador abre o mesmo endereço no Chromium em modo sem
 * tela e devolve o DOM já renderizado. Nenhum dos dois faz login,
 * envia credencial ou resolve tela de verificação: página de conta
 * volta como página comum e quem chama decide pelo conteúdo.
 *
 * @module dsh-placas-preco/fetch-page
 */

import { execFile } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

/** Erro de leitura direta com o status HTTP da loja. */
export class PageFetchError extends Error {
  /**
   * @param {string} message
   * @param {number} status
   */
  constructor(message, status) {
    super(message);
    this.name = 'PageFetchError';
    this.status = status;
  }
}

/** @returns {string} diretório padrão do cache do Playwright */
export function defaultChromiumCacheDir() {
  return join(homedir(), '.cache', 'ms-playwright');
}

/**
 * Localiza o binário do Chromium. Caminho configurado tem prioridade;
 * sem ele, vale o Chromium completo mais novo do cache e, na falta
 * dele, o shell headless mais novo. Sem nada, devolve null.
 * @param {{ configuredPath?: string, cacheDir?: string }} options
 * @returns {string|null}
 */
export function findChromium(options = {}) {
  const configured = typeof options.configuredPath === 'string' ? options.configuredPath.trim() : '';
  if (configured !== '') return configured;
  const cacheDir = options.cacheDir ?? defaultChromiumCacheDir();
  let entries;
  try {
    entries = readdirSync(cacheDir);
  } catch {
    return null;
  }
  const versionsOf = (prefix) =>
    entries
      .map((entry) => {
        const match = entry.match(new RegExp(`^${prefix}-(\\d+)$`));
        return match ? { entry, version: Number(match[1]) } : null;
      })
      .filter((item) => item !== null)
      .sort((a, b) => b.version - a.version);
  for (const { entry } of versionsOf('chromium')) {
    const candidate = join(cacheDir, entry, 'chrome-linux64', 'chrome');
    if (existsSync(candidate)) return candidate;
  }
  for (const { entry } of versionsOf('chromium_headless_shell')) {
    const candidate = join(cacheDir, entry, 'chrome-headless-shell-linux64', 'chrome-headless-shell');
    if (existsSync(candidate)) return candidate;
  }
  return null;
}

/**
 * Leitura direta por HTTP.
 * @param {string} url
 * @param {{ timeoutMs?: number, fetchImpl?: typeof fetch }} [options]
 * @returns {Promise<string>} corpo da página
 */
export async function fetchDirect(url, options = {}) {
  const timeoutMs = options.timeoutMs ?? 15000;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const response = await fetchImpl(url, {
    headers: {
      'user-agent': USER_AGENT,
      'accept-language': 'pt-BR,pt;q=0.9',
      accept: 'text/html,application/xhtml+xml',
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    throw new PageFetchError(`HTTP ${response.status} em ${url}`, response.status);
  }
  return response.text();
}

/**
 * Leitura pelo Chromium em modo sem tela, com despejo do DOM final.
 * @param {string} url
 * @param {{ timeoutMs?: number, chromiumPath?: string }} [options]
 * @returns {Promise<string>} HTML já renderizado
 */
export async function fetchBrowser(url, options = {}) {
  const timeoutMs = options.timeoutMs ?? 60000;
  const binary = findChromium({ configuredPath: options.chromiumPath ?? '' });
  if (binary === null) {
    const error = new Error('Chromium não encontrado neste ambiente');
    error.code = 'chromium-not-found';
    throw error;
  }
  const args = [
    '--headless=new',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--hide-scrollbars',
    '--mute-audio',
    '--virtual-time-budget=20000',
    `--user-agent=${USER_AGENT}`,
    '--dump-dom',
    url,
  ];
  const stdout = await new Promise((resolve, reject) => {
    execFile(
      binary,
      args,
      { timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024, encoding: 'utf8' },
      (error, out, err) => {
        if (error) {
          const wrapped = new Error(`Chromium falhou em ${url}: ${error.message}`);
          wrapped.code = error.killed ? 'browser-timeout' : 'chromium-failed';
          reject(wrapped);
          return;
        }
        if (typeof out !== 'string' || out.length < 200) {
          const empty = new Error(`Chromium devolveu página vazia em ${url}: ${(err ?? '').slice(0, 200)}`);
          empty.code = 'chromium-empty';
          reject(empty);
          return;
        }
        resolve(out);
      },
    );
  });
  return stdout;
}

export default { fetchDirect, fetchBrowser, findChromium, PageFetchError };
