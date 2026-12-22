// Model Radar v4 — endpoint/security tests (no AI assistant in v4).
// Starts server.mjs on a temporary port in production mode, then checks headers, allowlists,
// traversal, Host/Origin guards, refresh rate limiting + cooldown, and that /api/ai is gone.
// Run: node security-test.mjs

import { spawn } from 'node:child_process';
import net from 'node:net';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const serverPath = path.join(root, 'server.mjs');

function freePort() {
  return new Promise(resolve => {
    const srv = net.createServer();
    srv.unref();
    srv.once('error', () => resolve(freePort()));
    srv.once('listening', () => {
      const p = srv.address().port;
      srv.close(() => resolve(p));
    });
    srv.listen(0, '127.0.0.1');
  });
}

const results = [];
function test(name, fn) {
  return Promise.resolve()
    .then(fn)
    .then(detail => {
      results.push({ name, ok: true });
      console.log('PASS  ' + name + (detail ? ' - ' + detail : ''));
    })
    .catch(err => {
      results.push({ name, ok: false });
      console.log('FAIL  ' + name + ' - ' + err.message);
    });
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const port = await freePort();
const base = 'http://127.0.0.1:' + port;
const child = spawn(process.execPath, [serverPath], {
  env: {
    ...process.env,
    PORT: String(port),
    HOST: '127.0.0.1',
    NODE_ENV: 'production',
    TRUST_PROXY: '1',
    ALLOWED_HOSTS: '127.0.0.1:' + port + ',localhost:' + port,
    REFRESH_RATE_MAX: '3',
    REFRESH_COOLDOWN_MS: '10000',
    MODEL_RADAR_NO_OPEN: '1',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let serverLogs = '';
child.stdout.on('data', d => { serverLogs += d.toString(); });
child.stderr.on('data', d => { serverLogs += d.toString(); });

async function req(method, p, body, headers) {
  const opts = { method, headers: headers || {} };
  if (body !== undefined) {
    opts.body = typeof body === 'string' ? body : JSON.stringify(body);
    opts.headers['Content-Type'] = 'application/json';
  }
  const r = await fetch(base + p, opts);
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* ignore */ }
  return { status: r.status, headers: r.headers, text, json };
}

async function waitHealth() {
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(base + '/api/health');
      if (r.ok) return;
    } catch { /* not up yet */ }
    await new Promise(r => setTimeout(r, 250));
  }
  throw new Error('server did not become healthy in 25s');
}

try {
  await waitHealth();

  await test('GET / serves the UI with security headers', async () => {
    const r = await req('GET', '/');
    assert(r.status === 200, 'expected 200, got ' + r.status);
    assert((r.headers.get('content-type') || '').includes('text/html'), 'missing HTML content-type');
    const csp = r.headers.get('content-security-policy') || '';
    assert(csp.includes("default-src 'self'"), 'missing CSP default-src');
    assert(csp.includes("frame-ancestors 'none'"), 'missing frame-ancestors');
    assert(csp.includes("object-src 'none'"), 'missing object-src');
    assert(r.headers.get('x-content-type-options') === 'nosniff', 'missing nosniff');
    assert(r.headers.get('x-frame-options') === 'DENY', 'missing frame deny');
    assert(r.headers.get('referrer-policy') === 'no-referrer', 'missing referrer policy');
    assert(r.headers.get('cross-origin-opener-policy') === 'same-origin', 'missing COOP');
    assert((r.headers.get('strict-transport-security') || '').length > 0, 'missing HSTS in production');
    assert(r.headers.get('access-control-allow-origin') !== '*', 'wildcard CORS present');
    return 'CSP + headers OK';
  });

  await test('GET /api/health works', async () => {
    const r = await req('GET', '/api/health');
    assert(r.status === 200, 'expected 200, got ' + r.status);
    assert(r.json && r.json.ok === true, 'health not ok');
    return 'models=' + r.json.models;
  });

  await test('GET /api/models serves the catalogue (340 models, platforms, labs)', async () => {
    const r = await req('GET', '/api/models');
    assert(r.status === 200, 'expected 200, got ' + r.status);
    assert(r.json && Array.isArray(r.json.models) && r.json.models.length > 100, 'catalogue missing');
    assert(Array.isArray(r.json.platforms) && r.json.platforms.length > 100, 'platforms missing');
    return r.json.models.length + ' models, ' + r.json.platforms.length + ' platforms';
  });

  await test('path traversal cannot read server files', async () => {
    for (const p of ['/../server.mjs', '/..%2fserver.mjs', '/%2e%2e/server.mjs', '/server.mjs', '/CNAME', '/.env', '/openrouter.key']) {
      const r = await req('GET', p);
      assert(r.status === 404, p + ' returned ' + r.status);
    }
    return 'all blocked (404)';
  });

  await test('AI assistant endpoint is removed (/api/ai returns 404)', async () => {
    const r = await req('POST', '/api/ai', { messages: [{ role: 'user', content: 'ping' }] });
    assert(r.status === 404, 'expected 404, got ' + r.status);
    const g = await req('GET', '/api/ai');
    assert(g.status === 404, 'GET /api/ai expected 404, got ' + g.status);
    const js = await req('GET', '/ai.js');
    assert(js.status === 404, '/ai.js expected 404, got ' + js.status);
    return '404 for /api/ai and /ai.js';
  });

  await test('POST /api/refresh is same-origin only (cross-origin 403)', async () => {
    const r = await req('POST', '/api/refresh', {}, { Origin: 'https://evil.example' });
    assert(r.status === 403, 'expected 403 for cross-origin refresh, got ' + r.status);
    return 'Origin guard enforced';
  });

  await test('POST /api/refresh is rate-limited / cooldown protected (429 + Retry-After)', async () => {
    let saw429 = false;
    let sawRetry = false;
    for (let i = 0; i < 5; i++) {
      const r = await req('POST', '/api/refresh', {}, { Origin: base });
      if (r.status === 429) {
        saw429 = true;
        sawRetry = Boolean(r.headers.get('retry-after'));
        break;
      }
    }
    assert(saw429, 'expected a 429 after the refresh limit/cooldown');
    assert(sawRetry, 'missing Retry-After header');
    return '429 + Retry-After';
  });

  await test('unknown Host header is rejected (DNS-rebinding guard)', async () => {
    const status = await new Promise((resolve, reject) => {
      const r = http.request({ host: '127.0.0.1', port, path: '/', method: 'GET', headers: { Host: 'evil.example' } }, res => { res.resume(); resolve(res.statusCode); });
      r.on('error', reject);
      r.end();
    });
    assert(status === 403, 'expected 403 for foreign Host, got ' + status);
    return '403 for evil.example';
  });

  await test('404 responses carry security headers', async () => {
    const r = await req('GET', '/does-not-exist');
    assert(r.status === 404, 'expected 404, got ' + r.status);
    assert((r.headers.get('content-security-policy') || '').length > 0, 'missing CSP on 404');
    assert(r.headers.get('x-content-type-options') === 'nosniff', 'missing nosniff on 404');
    return 'headers OK';
  });

  await test('client assets are served from the allowlist', async () => {
    for (const p of ['/app.js', '/charts.js', '/styles.css', '/config.js', '/favicon.svg']) {
      const r = await req('GET', p);
      assert(r.status === 200, p + ' returned ' + r.status);
    }
    const html = await req('GET', '/');
    assert(!/ai\.js|\/api\/ai|GPT-6\.3/.test(html.text), 'AI assistant references found in served HTML');
    return 'all assets 200, no AI references';
  });
} catch (err) {
  results.push({ name: 'fatal', ok: false });
  console.log('FAIL  fatal - ' + err.message);
  if (serverLogs) console.log('\nServer log:\n' + serverLogs.slice(-3000));
} finally {
  child.kill();
}

const failed = results.filter(r => !r.ok).length;
console.log('\n' + (results.length - failed) + '/' + results.length + ' security tests passed.');
process.exit(failed ? 1 : 0);
