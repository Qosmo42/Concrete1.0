#!/usr/bin/env node
/**
 * Локальный сервис подписи Apple Wallet .pkpass для приложения «Карточки».
 *
 * Запуск:  npm run pass:server
 * Адрес:   http://127.0.0.1:8787 (меняется через PASS_HOST / PASS_PORT)
 * Ручки:   GET /api/health, POST /api/pass
 *
 * Сервис не сохраняет карты и не ходит в интернет. Он берёт сертификаты из
 * переменных окружения (см. tools/pass-sign.mjs) и подписывает переданный
 * клиентом pass.json. Подробная инструкция — в README.md.
 */
import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildSignedPass,
  loadSignerConfig,
  PassSignError,
  REQUIRED_ENV
} from './pass-sign.mjs';

/** Загружает KEY=VALUE из .env.pass рядом с проектом, не переопределяя уже заданные переменные. */
function loadEnvFile() {
  const envPath = String(process.env.PASS_ENV_FILE || '').trim() || join(dirname(fileURLToPath(import.meta.url)), '..', '.env.pass');
  let text;
  try {
    text = readFileSync(envPath, 'utf8');
  } catch {
    return;
  }
  for (const rawLine of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (!/^[A-Z][A-Z0-9_]*$/.test(key) || process.env[key] !== undefined) continue;
    let value = line.slice(eq + 1).trim();
    if (
      value.length >= 2 &&
      ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

loadEnvFile();

const HOST = String(process.env.PASS_HOST || '127.0.0.1').trim() || '127.0.0.1';
const PORT = Number(process.env.PASS_PORT || 8787);
const PASS_TOKEN = String(process.env.PASS_TOKEN || '').trim();
const MAX_BODY_BYTES = 4 * 1024 * 1024;

function tokenMatches(provided) {
  if (!PASS_TOKEN || typeof provided !== 'string' || !provided) return false;
  // Сравниваем SHA-256 дайджесты постоянным временем, чтобы не раскрывать длину токена.
  const a = createHash('sha256').update(provided, 'utf8').digest();
  const b = createHash('sha256').update(PASS_TOKEN, 'utf8').digest();
  return timingSafeEqual(a, b);
}

function bearerToken(req) {
  const header = String(req.headers.authorization || '').trim();
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match ? match[1].trim() : '';
}

const extraOrigins = new Set(
  String(process.env.PASS_ALLOW_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
);

function isAllowedOrigin(origin) {
  if (!origin) return true;
  if (extraOrigins.has(origin)) return true;
  if (origin === 'capacitor://localhost' || origin === 'ionic://localhost' || origin === 'null') return true;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '[::1]';
    }
  } catch {
    return false;
  }
  return false;
}

function setCors(req, res) {
  const origin = req.headers.origin;
  if (origin && isAllowedOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Max-Age', '600');
  }
}

function sendJson(res, status, data) {
  const body = Buffer.from(JSON.stringify(data), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let finished = false;
    req.on('data', (chunk) => {
      if (finished) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        finished = true;
        reject(new PassSignError('Слишком большой запрос: pass.json и изображения не должны превышать 4 МБ.', 413));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!finished) resolve(Buffer.concat(chunks));
    });
    req.on('error', () => {
      if (finished) return;
      finished = true;
      reject(new PassSignError('Не удалось прочитать тело запроса.', 400));
    });
  });
}

let cached = null;

/** Успешную загрузку кэшируем, неудачную пробуем заново — чтобы можно было добавить сертификаты без перезапуска. */
function getConfig() {
  if (cached) return cached;
  try {
    const config = loadSignerConfig();
    if (config.configured) {
      cached = { config, warning: config.warning ?? null };
      return cached;
    }
    if (!cached) return { config, warning: null };
  } catch (e) {
    if (e instanceof PassSignError) {
      return { config: { configured: false, missing: REQUIRED_ENV }, error: e.message };
    }
    return { config: { configured: false, missing: REQUIRED_ENV }, error: 'Не удалось загрузить сертификаты.' };
  }
  return { config: { configured: false, missing: REQUIRED_ENV }, error: 'Не удалось загрузить сертификаты.' };
}

function healthPayload() {
  const { config, error, warning } = getConfig();
  if (!config.configured) {
    return {
      ok: true,
      service: 'kartochki-pass',
      authConfigured: true,
      configured: false,
      missing: config.missing ?? REQUIRED_ENV,
      error: error ?? null,
      hint: 'Укажите PASS_CERT, PASS_CERT_PASSWORD, WWDR_CERT, PASS_TYPE_ID и PASS_TEAM_ID. Инструкция — в README.md.'
    };
  }
  return {
    ok: true,
    service: 'kartochki-pass',
    authConfigured: true,
    configured: true,
    missing: [],
    error: null,
    warning: warning ?? null,
    passTypeIdentifier: config.passTypeIdentifier,
    teamIdentifier: config.teamIdentifier,
    expiresAt: config.expiresAt ? new Date(config.expiresAt).toISOString() : null
  };
}

async function handlePass(req, res) {
  const { config, error } = getConfig();
  if (!config.configured) {
    const missing = (config.missing ?? REQUIRED_ENV).join(', ');
    throw new PassSignError(
      `Сервис подписи не настроен${error ? `: ${error}` : ''}. Не хватает: ${missing}. Инструкция — в README.md.`,
      503
    );
  }
  const contentType = String(req.headers['content-type'] || '');
  if (!contentType.toLowerCase().startsWith('application/json')) {
    throw new PassSignError('Ожидается Content-Type: application/json.', 415);
  }
  const raw = await readBody(req);
  if (!raw.length) throw new PassSignError('Пустое тело запроса.', 400);
  let payload;
  try {
    payload = JSON.parse(raw.toString('utf8'));
  } catch {
    throw new PassSignError('Тело запроса не является корректным JSON.', 400);
  }
  const zip = buildSignedPass(payload, config);
  const filename = 'kartochki.pkpass';
  res.writeHead(200, {
    'Content-Type': 'application/vnd.apple.pkpass',
    'Content-Length': zip.length,
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(Buffer.from(zip));
}

const server = createServer(async (req, res) => {
  const method = req.method || 'GET';
  let pathname = '/';
  try {
    pathname = new URL(req.url || '/', 'http://localhost').pathname;
  } catch {
    sendJson(res, 400, { error: 'Некорректный адрес запроса.' });
    return;
  }
  setCors(req, res);

  if (req.headers.origin && !isAllowedOrigin(req.headers.origin)) {
    sendJson(res, 403, { error: 'Запрос с этого сайта не разрешён.' });
    return;
  }
  if (method === 'OPTIONS') {
    res.writeHead(204, { 'Content-Length': '0' });
    res.end();
    return;
  }

  try {
    if (pathname === '/api/health') {
      if (method !== 'GET' && method !== 'HEAD') {
        res.setHeader('Allow', 'GET, HEAD');
        sendJson(res, 405, { error: 'Метод не поддерживается.' });
        return;
      }
      if (!PASS_TOKEN) {
        const payload = {
          ok: true,
          service: 'kartochki-pass',
          authConfigured: false,
          configured: false,
          error: 'Не задан PASS_TOKEN — сервис не принимает запросы на подпись.',
          hint: 'Добавьте PASS_TOKEN в .env.pass и перезапустите сервис (npm run pass:server).'
        };
        if (method === 'HEAD') {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end();
        } else {
          sendJson(res, 200, payload);
        }
        return;
      }
      if (!tokenMatches(bearerToken(req))) {
        const message = 'Требуется токен доступа. Укажите PASS_TOKEN в настройках приложения.';
        if (method === 'HEAD') {
          res.writeHead(401, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            'WWW-Authenticate': 'Bearer realm="kartochki-pass"'
          });
          res.end();
        } else {
          res.setHeader('WWW-Authenticate', 'Bearer realm="kartochki-pass"');
          sendJson(res, 401, { error: message });
        }
        return;
      }
      if (method === 'HEAD') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end();
      } else {
        sendJson(res, 200, healthPayload());
      }
      return;
    }
    if (pathname === '/api/pass') {
      if (method !== 'POST') {
        res.setHeader('Allow', 'POST');
        sendJson(res, 405, { error: 'Метод не поддерживается.' });
        return;
      }
      if (!PASS_TOKEN) {
        throw new PassSignError(
          'Сервис подписи не защищён: не задан PASS_TOKEN. Добавьте токен в .env.pass и перезапустите сервис.',
          503
        );
      }
      if (!tokenMatches(bearerToken(req))) {
        res.setHeader('WWW-Authenticate', 'Bearer realm="kartochki-pass"');
        throw new PassSignError(
          'Неверный или отсутствующий токен доступа. Проверьте PASS_TOKEN и поле «Токен доступа» в настройках приложения.',
          401
        );
      }
      await handlePass(req, res);
      return;
    }
    sendJson(res, 404, { error: 'Не найдено. Доступны GET /api/health и POST /api/pass.' });
  } catch (e) {
    if (res.headersSent) {
      res.end();
      return;
    }
    if (e instanceof PassSignError) {
      if (e.status === 413) {
        res.setHeader('Connection', 'close');
        req.resume();
      }
      sendJson(res, e.status, { error: e.message });
    } else {
      console.error('Внутренняя ошибка сервиса подписи:', e instanceof Error ? e.message : e);
      sendJson(res, 500, { error: 'Внутренняя ошибка сервиса подписи.' });
    }
  }
});

server.on('clientError', (_err, socket) => {
  try {
    socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
  } catch {
    /* сокет уже закрыт */
  }
});

server.listen(PORT, HOST, () => {
  const { config, error, warning } = getConfig();
  console.log(`Сервис подписи «Карточек»: http://${HOST}:${PORT}`);
  if (!PASS_TOKEN) {
    console.warn('PASS_TOKEN не задан — запросы на подпись и проверка сервиса отклоняются.');
    console.warn('Добавьте PASS_TOKEN в .env.pass (см. .env.pass.example) и перезапустите сервис.');
  }
  if (config.configured) {
    console.log(`Сертификаты загружены. Pass Type ID: ${config.passTypeIdentifier}`);
    if (warning) console.warn(`Предупреждение: ${warning}`);
  } else {
    console.warn('Сервис ещё не настроен — .pkpass не подписать.');
    if (error) console.warn(error);
    console.warn(`Задайте переменные окружения: ${REQUIRED_ENV.join(', ')}.`);
    console.warn('Инструкция — в README.md, раздел «Apple Wallet».');
  }
});

server.on('error', (e) => {
  if (e && typeof e === 'object' && 'code' in e && e.code === 'EADDRINUSE') {
    console.error(`Порт ${PORT} уже занят. Закройте другой сервис или задайте PASS_PORT.`);
  } else {
    console.error('Сервис подписи не запустился:', e instanceof Error ? e.message : e);
  }
  process.exitCode = 1;
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1500).unref();
  });
}
