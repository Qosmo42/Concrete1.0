#!/usr/bin/env node
/**
 * Необязательный сервер аккаунтов для «Карточек».
 *
 * Хранит только имя пользователя, соль и хеш пароля (scrypt), дату создания и ничего больше.
 * Номера, названия и коды карт на сервер не отправляются: карты остаются зашифрованными
 * на устройстве. После успешного входа клиент может работать офлайн по PIN-коду.
 *
 * Запуск для локальной проверки:
 *   node tools/accounts-server.mjs --port 8790 --host 127.0.0.1 \
 *     --origin http://localhost:5173 --data ./accounts-data/accounts.json
 *
 * Для постоянных сессий задайте ACCOUNTS_SECRET (или --secret) и разместите сервер за HTTPS.
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createHash, createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';

const scrypt = promisify(scryptCallback);

export const ACCOUNTS_STORE_VERSION = 1;
export const MAX_BODY_BYTES = 4096;
export const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const PASSWORD_MIN = 8;
const PASSWORD_MAX = 128;
const USERNAME_MIN = 3;
const USERNAME_MAX = 32;
const USERNAME_RE = /^[\p{L}\p{N}._-]+$/u;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const DEFAULT_ORIGINS =
  'http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173,https://kraishkinaa.github.io';
const RATE_LIMIT = 10;
const SCRYPT_OPTIONS = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const DUMMY_SALT = randomBytes(16);

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeUsername(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function usernameKey(value) {
  return normalizeUsername(value).toLocaleLowerCase('ru-RU');
}

function validateUsername(value) {
  const name = normalizeUsername(value);
  if (name.length < USERNAME_MIN) return `Имя пользователя должно быть не короче ${USERNAME_MIN} символов.`;
  if (name.length > USERNAME_MAX) return `Имя пользователя должно быть не длиннее ${USERNAME_MAX} символов.`;
  if (!USERNAME_RE.test(name)) {
    return 'В имени пользователя можно использовать буквы, цифры, точку, дефис и подчёркивание.';
  }
  return null;
}

function validatePassword(value) {
  if (typeof value !== 'string') return 'Введите пароль.';
  if (value.length < PASSWORD_MIN) return `Пароль должен быть не короче ${PASSWORD_MIN} символов.`;
  if (value.length > PASSWORD_MAX) return `Пароль должен быть не длиннее ${PASSWORD_MAX} символов.`;
  return null;
}

function publicAccount(account) {
  return { id: account.id, username: account.username, createdAt: account.createdAt };
}

function baseHeaders() {
  return {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer'
  };
}

function corsFor(configuredOrigin, requestOrigin) {
  const allowed = String(configuredOrigin ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  if (!requestOrigin) return { ok: true, headers: {} };
  if (allowed.includes('*')) {
    return { ok: true, headers: { 'Access-Control-Allow-Origin': '*', Vary: 'Origin' } };
  }
  if (allowed.includes(requestOrigin)) {
    return { ok: true, headers: { 'Access-Control-Allow-Origin': requestOrigin, Vary: 'Origin' } };
  }
  return { ok: false, headers: { Vary: 'Origin' } };
}

function send(res, status, headers, body) {
  if (res.writableEnded) return;
  if (body === undefined) {
    res.writeHead(status, headers);
    res.end();
    return;
  }
  const withType = Object.keys(headers).some((key) => key.toLowerCase() === 'content-type')
    ? headers
    : { ...headers, 'Content-Type': 'text/plain; charset=utf-8' };
  res.writeHead(status, withType);
  res.end(body);
}

function sendJson(res, status, headers, payload) {
  send(res, status, { ...headers, 'Content-Type': 'application/json; charset=utf-8' }, JSON.stringify(payload));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('too_large'));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (size > MAX_BODY_BYTES) return;
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('bad_json'));
      }
    });
    req.on('error', () => reject(new Error('bad_request')));
  });
}

function sameSecret(a, b) {
  const left = createHash('sha256').update(String(a), 'utf8').digest();
  const right = createHash('sha256').update(String(b), 'utf8').digest();
  return timingSafeEqual(left, right);
}

function bearerToken(req) {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return '';
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : '';
}

function signToken(accountId, secret, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({ sub: accountId, exp: now + TOKEN_TTL_MS }), 'utf8').toString(
    'base64url'
  );
  const signature = createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function verifyToken(token, secret, now = Date.now()) {
  if (typeof token !== 'string' || token.length > 512) return null;
  const dot = token.indexOf('.');
  if (dot <= 0 || dot === token.length - 1) return null;
  const payload = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  const expected = createHmac('sha256', secret).update(payload).digest();
  let actual;
  try {
    actual = Buffer.from(signature, 'base64url');
  } catch {
    return null;
  }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!isRecord(data) || typeof data.sub !== 'string' || typeof data.exp !== 'number') return null;
    if (data.exp <= now) return null;
    return data;
  } catch {
    return null;
  }
}

function emptyStore() {
  return { version: ACCOUNTS_STORE_VERSION, accounts: [] };
}

function normalizeStore(raw) {
  if (!isRecord(raw) || raw.version !== ACCOUNTS_STORE_VERSION || !Array.isArray(raw.accounts)) {
    throw new Error('Повреждённый файл аккаунтов.');
  }
  const accounts = [];
  const ids = new Set();
  const names = new Set();
  for (const item of raw.accounts) {
    if (
      !isRecord(item) ||
      typeof item.id !== 'string' ||
      !/^[a-f0-9]{16,40}$/.test(item.id) ||
      typeof item.username !== 'string' ||
      validateUsername(item.username) !== null ||
      typeof item.usernameKey !== 'string' ||
      typeof item.salt !== 'string' ||
      typeof item.hash !== 'string' ||
      typeof item.createdAt !== 'number' ||
      !Number.isFinite(item.createdAt)
    ) {
      throw new Error('Повреждённый файл аккаунтов.');
    }
    if (ids.has(item.id) || names.has(item.usernameKey)) throw new Error('Повреждённый файл аккаунтов.');
    ids.add(item.id);
    names.add(item.usernameKey);
    accounts.push({
      id: item.id,
      username: item.username,
      usernameKey: item.usernameKey,
      salt: item.salt,
      hash: item.hash,
      createdAt: item.createdAt
    });
  }
  return { version: ACCOUNTS_STORE_VERSION, accounts };
}

function loadStoreSync(file) {
  let raw;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (e) {
    if (e && e.code === 'ENOENT') return emptyStore();
    throw e;
  }
  try {
    return normalizeStore(JSON.parse(raw));
  } catch {
    throw new Error('Файл аккаунтов повреждён. Исправьте его вручную или восстановите из резервной копии.');
  }
}

async function persistStore(file, store) {
  await fs.promises.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.promises.writeFile(tmp, JSON.stringify(store, null, 2), { encoding: 'utf8', mode: 0o600 });
  await fs.promises.rename(tmp, file);
  try {
    await fs.promises.chmod(file, 0o600);
  } catch {
    /* Windows или файловая система без POSIX-прав */
  }
}

async function hashPassword(password, salt = randomBytes(16)) {
  const hash = await scrypt(password, salt, 64, SCRYPT_OPTIONS);
  return { salt: salt.toString('base64'), hash: Buffer.from(hash).toString('base64') };
}

async function verifyPassword(password, account) {
  let salt;
  let expected;
  try {
    salt = Buffer.from(account.salt, 'base64');
    expected = Buffer.from(account.hash, 'base64');
  } catch {
    return false;
  }
  if (!salt.length || expected.length !== 64) return false;
  const actual = await scrypt(password, salt, 64, SCRYPT_OPTIONS);
  return timingSafeEqual(actual, expected);
}

function adminHtml() {
  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Карточки — аккаунты</title>
<style>
  body { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; margin: 0; padding: 24px; background: #f2f2f7; color: #111114; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  p { color: #6b6b72; font-size: 14px; margin: 4px 0 16px; }
  .card { display: inline-block; min-width: 190px; background: #fff; border-radius: 14px; padding: 16px; box-shadow: 0 0 0 1px rgba(60,60,67,.12); }
  .card span { color: #6b6b72; font-size: 14px; }
  .card b { display: block; font-size: 34px; margin-top: 4px; }
</style>
</head>
<body>
<h1>Аккаунты «Карточек»</h1>
<p>Только количество зарегистрированных аккаунтов. Имена, пароли и данные карт не показываются.</p>
<div id="status">Загрузка…</div>
<div class="card" id="content" hidden><span>Создано аккаунтов</span><b id="count">0</b></div>
<script>
(function () {
  var token = new URLSearchParams(location.search).get('token') || '';
  var status = document.getElementById('status');
  fetch('/api/admin/accounts', { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store' })
    .then(function (res) { if (!res.ok) throw new Error(res.status === 401 ? 'Неверный или отсутствующий токен.' : 'Ошибка сервера: ' + res.status); return res.json(); })
    .then(function (data) {
      document.getElementById('count').textContent = String(data.accountsCreated || 0);
      status.hidden = true;
      document.getElementById('content').hidden = false;
    })
    .catch(function (err) { status.textContent = err && err.message ? err.message : 'Не удалось загрузить статистику.'; });
})();
</script>
</body>
</html>`;
}

export async function startAccountsServer(options = {}) {
  const port = options.port ?? 8790;
  const host = options.host ?? '127.0.0.1';
  const origin = options.origin ?? DEFAULT_ORIGINS;
  const dataFile = path.resolve(options.dataFile ?? './accounts-data/accounts.json');
  const configuredSecret = String(options.secret ?? '').trim();
  const secret = configuredSecret || randomBytes(32).toString('base64url');
  const adminToken = String(options.adminToken ?? '').trim();
  const store = loadStoreSync(dataFile);

  let writeChain = Promise.resolve();
  const persist = () => {
    const snapshot = JSON.parse(JSON.stringify(store));
    const run = writeChain.catch(() => undefined).then(() => persistStore(dataFile, snapshot));
    writeChain = run.catch(() => undefined);
    return run;
  };

  const attempts = new Map();
  const rateKey = (req, key) => `${req.socket.remoteAddress ?? ''}|${key}`;

  const recentFailures = (key, now) => {
    const list = (attempts.get(key) ?? []).filter((time) => now - time < RATE_WINDOW_MS);
    if (list.length) attempts.set(key, list);
    else attempts.delete(key);
    return list;
  };

  const rateLimitMs = (key, now) => {
    const list = recentFailures(key, now);
    if (list.length < RATE_LIMIT) return 0;
    return Math.max(0, RATE_WINDOW_MS - (now - list[0]));
  };

  const recordFailure = (key, now) => {
    const list = recentFailures(key, now);
    list.push(now);
    attempts.set(key, list.slice(-RATE_LIMIT * 2));
  };

  const accountFromRequest = (req, now = Date.now()) => {
    const payload = verifyToken(bearerToken(req), secret, now);
    if (!payload) return null;
    return store.accounts.find((item) => item.id === payload.sub) ?? null;
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
    const requestOrigin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
    const cors = corsFor(origin, requestOrigin);
    if (!cors.ok) {
      send(res, 403, { ...baseHeaders(), ...cors.headers }, 'Origin not allowed');
      return;
    }
    const headers = { ...baseHeaders(), ...cors.headers };

    if (req.method === 'OPTIONS') {
      send(res, 204, {
        ...headers,
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        'Access-Control-Max-Age': '86400'
      });
      return;
    }

    if (url.pathname === '/admin' || url.pathname === '/api/admin/accounts') {
      if (!adminToken) {
        send(res, 404, headers, 'Not found');
        return;
      }
      if (req.method !== 'GET') {
        send(res, 405, { ...headers, Allow: 'GET' }, 'Method not allowed');
        return;
      }
      const provided = bearerToken(req) || url.searchParams.get('token') || '';
      if (!provided || !sameSecret(provided, adminToken)) {
        send(res, 401, { ...headers, 'WWW-Authenticate': 'Bearer' }, 'Unauthorized');
        return;
      }
      if (url.pathname === '/api/admin/accounts') {
        sendJson(res, 200, headers, {
          version: 1,
          generatedAt: new Date().toISOString(),
          accountsCreated: store.accounts.length
        });
      } else {
        send(res, 200, {
          ...headers,
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Security-Policy':
            "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'"
        }, adminHtml());
      }
      return;
    }

    if (url.pathname === '/api/health') {
      if (req.method !== 'GET') {
        send(res, 405, { ...headers, Allow: 'GET' }, 'Method not allowed');
        return;
      }
      sendJson(res, 200, headers, { ok: true, service: 'accounts', version: 1 });
      return;
    }

    const accountPath = url.pathname.startsWith('/api/accounts/');
    if (!accountPath) {
      send(res, 404, headers, 'Not found');
      return;
    }

    const method = req.method ?? 'GET';
    const isPost =
      url.pathname === '/api/accounts/register' ||
      url.pathname === '/api/accounts/login' ||
      url.pathname === '/api/accounts/logout' ||
      url.pathname === '/api/accounts/delete';
    const isGet = url.pathname === '/api/accounts/me';
    if (!isPost && !isGet) {
      send(res, 404, headers, 'Not found');
      return;
    }
    if (isPost && method !== 'POST') {
      send(res, 405, { ...headers, Allow: 'POST' }, 'Method not allowed');
      return;
    }
    if (isGet && method !== 'GET') {
      send(res, 405, { ...headers, Allow: 'GET' }, 'Method not allowed');
      return;
    }

    let body = null;
    if (isPost) {
      const contentType = String(req.headers['content-type'] ?? '').toLowerCase();
      if (!contentType.startsWith('application/json')) {
        send(res, 415, headers, 'Unsupported media type');
        return;
      }
      try {
        body = await readJsonBody(req);
      } catch (e) {
        const code = e instanceof Error ? e.message : '';
        if (code === 'too_large') send(res, 413, { ...headers, Connection: 'close' }, 'Payload too large');
        else send(res, 400, headers, 'Bad request');
        return;
      }
      if (!isRecord(body)) {
        sendJson(res, 400, headers, { error: 'Некорректный запрос.' });
        return;
      }
    }

    const now = Date.now();

    if (url.pathname === '/api/accounts/register') {
      const username = normalizeUsername(body.username);
      const password = body.password;
      const usernameProblem = validateUsername(username);
      const passwordProblem = validatePassword(password);
      if (usernameProblem || passwordProblem) {
        sendJson(res, 400, headers, { error: usernameProblem || passwordProblem });
        return;
      }
      const key = usernameKey(username);
      if (store.accounts.some((item) => item.usernameKey === key)) {
        sendJson(res, 409, headers, { error: 'Такое имя уже занято.' });
        return;
      }
      const passwordHash = await hashPassword(password);
      // Повторная проверка после асинхронного хеширования: два одновременных запроса.
      if (store.accounts.some((item) => item.usernameKey === key)) {
        sendJson(res, 409, headers, { error: 'Такое имя уже занято.' });
        return;
      }
      const account = {
        id: randomBytes(16).toString('hex'),
        username,
        usernameKey: key,
        salt: passwordHash.salt,
        hash: passwordHash.hash,
        createdAt: now
      };
      store.accounts.push(account);
      try {
        await persist();
      } catch {
        store.accounts.pop();
        sendJson(res, 500, headers, { error: 'Не удалось сохранить аккаунт.' });
        return;
      }
      const token = signToken(account.id, secret, now);
      sendJson(res, 201, headers, {
        account: publicAccount(account),
        token,
        expiresAt: now + TOKEN_TTL_MS
      });
      return;
    }

    if (url.pathname === '/api/accounts/login') {
      const username = normalizeUsername(body.username);
      const password = body.password;
      if (!username || typeof password !== 'string' || !password) {
        sendJson(res, 400, headers, { error: 'Введите имя пользователя и пароль.' });
        return;
      }
      const key = rateKey(req, usernameKey(username));
      const waitMs = rateLimitMs(key, now);
      if (waitMs > 0) {
        sendJson(
          res,
          429,
          { ...headers, 'Retry-After': String(Math.ceil(waitMs / 1000)) },
          { error: 'Слишком много попыток. Попробуйте позже.' }
        );
        return;
      }
      const account = store.accounts.find((item) => item.usernameKey === usernameKey(username));
      if (!account) {
        await scrypt(password, DUMMY_SALT, 64, SCRYPT_OPTIONS).catch(() => undefined);
        recordFailure(key, now);
        sendJson(res, 401, headers, { error: 'Неверное имя пользователя или пароль.' });
        return;
      }
      const valid = await verifyPassword(password, account);
      if (!valid) {
        recordFailure(key, now);
        sendJson(res, 401, headers, { error: 'Неверное имя пользователя или пароль.' });
        return;
      }
      attempts.delete(key);
      const token = signToken(account.id, secret, now);
      sendJson(res, 200, headers, {
        account: publicAccount(account),
        token,
        expiresAt: now + TOKEN_TTL_MS
      });
      return;
    }

    if (url.pathname === '/api/accounts/me') {
      const account = accountFromRequest(req, now);
      if (!account) {
        sendJson(res, 401, headers, { error: 'Нужен вход в аккаунт.' });
        return;
      }
      sendJson(res, 200, headers, { account: publicAccount(account) });
      return;
    }

    if (url.pathname === '/api/accounts/logout') {
      const account = accountFromRequest(req, now);
      if (!account) {
        sendJson(res, 401, headers, { error: 'Нужен вход в аккаунт.' });
        return;
      }
      send(res, 204, headers);
      return;
    }

    if (url.pathname === '/api/accounts/delete') {
      const account = accountFromRequest(req, now);
      if (!account) {
        sendJson(res, 401, headers, { error: 'Нужен вход в аккаунт.' });
        return;
      }
      const password = body.password;
      if (typeof password !== 'string' || !password) {
        sendJson(res, 400, headers, { error: 'Введите пароль.' });
        return;
      }
      const valid = await verifyPassword(password, account);
      if (!valid) {
        sendJson(res, 401, headers, { error: 'Неверный пароль.' });
        return;
      }
      const index = store.accounts.findIndex((item) => item.id === account.id);
      if (index >= 0) store.accounts.splice(index, 1);
      try {
        await persist();
      } catch {
        if (index >= 0) store.accounts.splice(index, 0, account);
        sendJson(res, 500, headers, { error: 'Не удалось удалить аккаунт.' });
        return;
      }
      send(res, 204, headers);
      return;
    }

    send(res, 404, headers, 'Not found');
  });

  server.on('clientError', (_err, socket) => {
    if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      resolve();
    });
  });

  const address = server.address();
  const actualPort = typeof address === 'object' && address ? address.port : port;
  const displayHost = host === '0.0.0.0' || host === '::' ? '127.0.0.1' : host;
  const url = `http://${displayHost}:${actualPort}/api/health`;

  return {
    server,
    url,
    dataFile,
    secretGenerated: !configuredSecret,
    async close() {
      await new Promise((resolve) => server.close(() => resolve()));
      await writeChain.catch(() => undefined);
    }
  };
}

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const item = argv[i];
    if (!item.startsWith('--')) continue;
    const key = item.slice(2);
    const value = argv[i + 1];
    if (!value || value.startsWith('--')) continue;
    args[key] = value;
    i++;
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const port = Number(args.port ?? process.env.ACCOUNTS_PORT ?? 8790);
  const host = args.host ?? process.env.ACCOUNTS_HOST ?? '127.0.0.1';
  const origin = args.origin ?? process.env.ACCOUNTS_ORIGIN ?? DEFAULT_ORIGINS;
  const dataFile = args.data ?? process.env.ACCOUNTS_DATA_FILE ?? './accounts-data/accounts.json';
  const secret = args.secret ?? process.env.ACCOUNTS_SECRET ?? '';
  const adminToken = args['admin-token'] ?? process.env.ACCOUNTS_ADMIN_TOKEN ?? '';
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Некорректный порт');
  const app = await startAccountsServer({ port, host, origin, dataFile, secret, adminToken });
  console.log(`Сервер аккаунтов: ${app.url}`);
  console.log(`Файл аккаунтов: ${app.dataFile}. Пароли хранятся только в виде scrypt-хеша.`);
  if (app.secretGenerated) {
    console.log('ACCOUNTS_SECRET не задан: сессии сбросятся после перезапуска. Для постоянных сессий задайте секрет.');
  }
  if (String(adminToken).trim()) {
    console.log('Админ-панель аккаунтов: /admin?token=… (или GET /api/admin/accounts с Authorization: Bearer …).');
  } else {
    console.log('Админ-панель аккаунтов выключена: задайте ACCOUNTS_ADMIN_TOKEN или --admin-token.');
  }
  const stop = () => {
    app.close().then(
      () => process.exit(0),
      () => process.exit(1)
    );
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

const isEntry = process.argv[1] && pathToFileURL(fs.realpathSync(process.argv[1])).href === import.meta.url;
if (isEntry) {
  main().catch((err) => {
    console.error('Не удалось запустить сервер аккаунтов:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
