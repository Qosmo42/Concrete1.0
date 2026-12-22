#!/usr/bin/env node
/**
 * Необязательный сборщик обезличенной статистики для «Карточек».
 * Принимает только имя события из белого списка и хранит суммарные счётчики по дням (UTC).
 * Не записывает IP-адреса, User-Agent, cookie, идентификаторы, номера и названия карт.
 *
 * Запуск: node tools/stats-server.mjs --port 8788 --host 127.0.0.1 --origin https://example.ru --data ./stats-data/events.json
 * Размещайте сервер и файл статистики на территории РФ; это шаблон, а не юридическая консультация.
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const ALLOWED_EVENTS = new Set(['app_open', 'card_added', 'card_removed', 'pin_changed', 'profile_created']);
export const MAX_BODY_BYTES = 1024;
const COLLECT_PATHS = new Set(['/collect', '/api/stats']);
const ADMIN_STATS_PATH = '/api/admin/stats';
const ADMIN_PAGE_PATH = '/admin';

function sameSecret(a, b) {
  const left = createHash('sha256').update(a, 'utf8').digest();
  const right = createHash('sha256').update(b, 'utf8').digest();
  return timingSafeEqual(left, right);
}

function bearerToken(req, url) {
  const header = req.headers.authorization;
  if (typeof header === 'string') {
    const match = /^Bearer\s+(.+)$/i.exec(header.trim());
    if (match) return match[1].trim();
  }
  const queryToken = url.searchParams.get('token');
  return typeof queryToken === 'string' ? queryToken.trim() : '';
}

function totalsOf(store) {
  const totals = {};
  for (const event of ALLOWED_EVENTS) totals[event] = 0;
  for (const counts of Object.values(store.days)) {
    for (const [event, count] of Object.entries(counts)) {
      if (ALLOWED_EVENTS.has(event)) totals[event] = (totals[event] ?? 0) + count;
    }
  }
  return totals;
}

function adminHeaders(extra = {}) {
  return {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    ...extra
  };
}

function adminHtml() {
  return `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Карточки — статистика</title>
<style>
  body { font-family: system-ui, -apple-system, "Segoe UI", sans-serif; margin: 0; padding: 20px; background: #f2f2f7; color: #111114; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  p { color: #6b6b72; font-size: 14px; margin: 4px 0 16px; }
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; margin-bottom: 20px; }
  .card { background: #fff; border-radius: 14px; padding: 14px; box-shadow: 0 0 0 1px rgba(60,60,67,.12); }
  .card b { display: block; font-size: 26px; margin-top: 4px; }
  table { width: 100%; border-collapse: collapse; background: #fff; border-radius: 14px; overflow: hidden; font-size: 14px; }
  th, td { padding: 9px 12px; text-align: right; border-bottom: 1px solid rgba(60,60,67,.1); }
  th:first-child, td:first-child { text-align: left; }
  th { font-weight: 650; color: #6b6b72; }
</style>
</head>
<body>
<h1>Анонимная статистика «Карточек»</h1>
<p>Только суммарные счётчики событий по дням. Персональные данные и данные карт не хранятся.</p>
<div id="status">Загрузка…</div>
<div id="content" hidden>
  <div class="cards" id="totals"></div>
  <table>
    <thead><tr><th>День (UTC)</th><th>Открытий</th><th>Карт добавлено</th><th>Карт удалено</th><th>PIN изменён</th><th>Профилей создано</th></tr></thead>
    <tbody id="days"></tbody>
  </table>
</div>
<script>
(function () {
  var token = new URLSearchParams(location.search).get('token') || '';
  var status = document.getElementById('status');
  function cell(row, text) { var td = document.createElement('td'); td.textContent = String(text); row.appendChild(td); }
  fetch(${JSON.stringify(ADMIN_STATS_PATH)}, { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store' })
    .then(function (res) { if (!res.ok) throw new Error(res.status === 401 ? 'Неверный или отсутствующий токен.' : 'Ошибка сервера: ' + res.status); return res.json(); })
    .then(function (data) {
      var t = data.totals || {};
      var cards = [
        ['Профилей создано', data.accountsCreated || 0],
        ['Открытий приложения', t.app_open || 0],
        ['Карт добавлено', t.card_added || 0],
        ['Карт удалено', t.card_removed || 0],
        ['PIN изменён', t.pin_changed || 0]
      ];
      var box = document.getElementById('totals');
      cards.forEach(function (item) {
        var div = document.createElement('div'); div.className = 'card';
        div.appendChild(document.createTextNode(item[0]));
        var b = document.createElement('b'); b.textContent = String(item[1]); div.appendChild(b);
        box.appendChild(div);
      });
      var body = document.getElementById('days');
      Object.keys(data.days || {}).sort().reverse().forEach(function (day) {
        var counts = data.days[day] || {};
        var tr = document.createElement('tr');
        cell(tr, day); cell(tr, counts.app_open || 0); cell(tr, counts.card_added || 0);
        cell(tr, counts.card_removed || 0); cell(tr, counts.pin_changed || 0); cell(tr, counts.profile_created || 0);
        body.appendChild(tr);
      });
      status.hidden = true;
      document.getElementById('content').hidden = false;
    })
    .catch(function (err) { status.textContent = err && err.message ? err.message : 'Не удалось загрузить статистику.'; });
})();
</script>
</body>
</html>`;
}

function todayUtc(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

function emptyStore() {
  return { version: 1, days: {} };
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeStore(raw) {
  if (!isRecord(raw) || raw.version !== 1 || !isRecord(raw.days)) return emptyStore();
  const days = {};
  for (const [day, counts] of Object.entries(raw.days)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !isRecord(counts)) continue;
    const clean = {};
    for (const [event, count] of Object.entries(counts)) {
      if (ALLOWED_EVENTS.has(event) && typeof count === 'number' && Number.isInteger(count) && count >= 0) {
        clean[event] = count;
      }
    }
    if (Object.keys(clean).length) days[day] = clean;
  }
  return { version: 1, days };
}

function loadStoreSync(file) {
  try {
    return normalizeStore(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch {
    return emptyStore();
  }
}

async function persistStore(file, store) {
  await fs.promises.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.promises.writeFile(tmp, JSON.stringify(store, null, 2), 'utf8');
  await fs.promises.rename(tmp, file);
}

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    'Cache-Control': 'no-store',
    Vary: 'Origin'
  };
}

function send(res, status, headers, body) {
  if (res.writableEnded) return;
  if (body === undefined) {
    res.writeHead(status, headers);
    res.end();
    return;
  }
  const withType =
    Object.keys(headers).some((key) => key.toLowerCase() === 'content-type')
      ? headers
      : { ...headers, 'Content-Type': 'text/plain; charset=utf-8' };
  res.writeHead(status, withType);
  res.end(body);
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

export async function startStatsServer(options = {}) {
  const port = options.port ?? 8788;
  const host = options.host ?? '127.0.0.1';
  const origin = options.origin ?? '*';
  const dataFile = path.resolve(options.dataFile ?? './stats-data/events.json');
  const adminToken = String(options.adminToken ?? '').trim();
  const store = loadStoreSync(dataFile);

  let writeChain = Promise.resolve();
  const persist = () => {
    const snapshot = JSON.parse(JSON.stringify(store));
    const run = writeChain.catch(() => undefined).then(() => persistStore(dataFile, snapshot));
    writeChain = run.catch(() => undefined);
    return run;
  };

  const server = http.createServer(async (req, res) => {
    const headers = corsHeaders(origin);
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

    if (url.pathname === ADMIN_PAGE_PATH || url.pathname === ADMIN_STATS_PATH) {
      if (!adminToken) {
        send(res, 404, adminHeaders(), 'Not found');
        return;
      }
      if (req.method !== 'GET') {
        send(res, 405, adminHeaders({ Allow: 'GET' }), 'Method not allowed');
        return;
      }
      const provided = bearerToken(req, url);
      if (!provided || !sameSecret(provided, adminToken)) {
        send(res, 401, adminHeaders({ 'WWW-Authenticate': 'Bearer' }), 'Unauthorized');
        return;
      }
      if (url.pathname === ADMIN_STATS_PATH) {
        const totals = totalsOf(store);
        const payload = JSON.stringify({
          version: 1,
          generatedAt: new Date().toISOString(),
          totals,
          accountsCreated: totals.profile_created ?? 0,
          days: store.days
        });
        send(
          res,
          200,
          adminHeaders({ 'Content-Type': 'application/json; charset=utf-8' }),
          payload
        );
      } else {
        send(
          res,
          200,
          adminHeaders({
            'Content-Type': 'text/html; charset=utf-8',
            'Content-Security-Policy':
              "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'"
          }),
          adminHtml()
        );
      }
      return;
    }

    if (!COLLECT_PATHS.has(url.pathname)) {
      send(res, 404, headers, 'Not found');
      return;
    }
    if (req.method === 'OPTIONS') {
      send(res, 204, headers);
      return;
    }
    if (req.method !== 'POST') {
      send(res, 405, { ...headers, Allow: 'POST, OPTIONS' }, 'Method not allowed');
      return;
    }
    const contentType = String(req.headers['content-type'] ?? '').toLowerCase();
    if (!contentType.startsWith('application/json')) {
      send(res, 415, headers, 'Unsupported media type');
      return;
    }

    let body;
    try {
      body = await readJsonBody(req);
    } catch (e) {
      const code = e instanceof Error ? e.message : '';
      if (code === 'too_large') send(res, 413, { ...headers, Connection: 'close' }, 'Payload too large');
      else send(res, 400, headers, 'Bad request');
      return;
    }
    if (!isRecord(body) || typeof body.event !== 'string' || !ALLOWED_EVENTS.has(body.event)) {
      send(res, 400, headers, 'Unknown event');
      return;
    }

    const day = todayUtc();
    const counts = (store.days[day] ??= {});
    counts[body.event] = (counts[body.event] ?? 0) + 1;
    try {
      await persist();
    } catch {
      send(res, 500, headers, 'Storage error');
      return;
    }
    send(res, 204, headers);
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
  const url = `http://${displayHost}:${actualPort}/collect`;

  return {
    server,
    url,
    dataFile,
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
  const port = Number(args.port ?? process.env.STATS_PORT ?? 8788);
  const host = args.host ?? process.env.STATS_HOST ?? '127.0.0.1';
  const origin = args.origin ?? process.env.STATS_ALLOW_ORIGIN ?? '*';
  const dataFile = args.data ?? process.env.STATS_DATA_FILE ?? './stats-data/events.json';
  const adminToken = args['admin-token'] ?? process.env.STATS_ADMIN_TOKEN ?? '';
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Некорректный порт');
  const app = await startStatsServer({ port, host, origin, dataFile, adminToken });
  console.log(`Сервер анонимной статистики: ${app.url}`);
  console.log(`Файл счётчиков: ${app.dataFile}. IP-адреса, cookie и данные карт не сохраняются.`);
  if (String(adminToken).trim()) {
    console.log('Админ-панель включена: /admin?token=… (или GET /api/admin/stats с Authorization: Bearer …).');
  } else {
    console.log('Админ-панель выключена: задайте STATS_ADMIN_TOKEN или --admin-token.');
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
    console.error('Не удалось запустить сервер статистики:', err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
