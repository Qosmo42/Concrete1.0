import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as createTlsServer } from 'node:https';
import { ownerAuth } from '../public/crypto.js';
import { aiStatus } from './ai.js';
import { newVault, ownerView, safeEqual } from './engine.js';
import { draftStatements } from './press.js';
import { qrBundle } from './qr-bundle.js';

const file = (name) => readFileSync(new URL(`../public/${name}`, import.meta.url));
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', woff2: 'font/woff2', png: 'image/png' };
// Served by us, so the pages make no outside request. Covers Latin, Russian and Kazakh.
const font = (family, subset) => readFileSync(new URL(`../node_modules/@fontsource-variable/${family}/files/${family}-${subset}-wght-normal.woff2`, import.meta.url));
// The audited Shamir package, served as it is; only its one import path is rewritten for the browser.
const shamir = (name) => readFileSync(new URL(`../node_modules/shamir-secret-sharing/esm/${name}.js`, import.meta.url), 'utf8')
  .replace("'shamir-secret-sharing/csprng'", "'/shamir-csprng.js'");
const ASSETS = ['crypto.js', 'shares.js', 'ui.js', 'create.js', 'owner.js', 'recipient.js', 'style.css'];
function staticFile(pathname) {
  if (pathname === '/') return ['html', file('create.html')];
  if (/^\/o\/[0-9a-f]{16}$/.test(pathname)) return ['html', file('owner.html')];
  if (/^\/r\/[0-9a-f]{16}$/.test(pathname)) return ['html', file('recipient.html')];
  if (pathname === '/qrcode.js') return ['js', qrBundle()];
  if (pathname === '/shamir.js') return ['js', shamir('index')];
  if (pathname === '/shamir-csprng.js') return ['js', shamir('csprng')];
  const f = /^\/font-(inter|jetbrains-mono)-(latin|latin-ext|cyrillic|cyrillic-ext)\.woff2$/.exec(pathname);
  if (f) return ['woff2', font(f[1], f[2])];
  if (pathname === '/assets/envelope-sealed.png' || pathname === '/assets/seal.png') return ['png', file(pathname.slice(1))];
  const name = pathname.slice(1);
  return ASSETS.includes(name) ? [name.split('.').pop(), file(name)] : null;
}
const MAX_PRESS_CALLS = 10; // per vault: a card holder must not be able to spend all AI credits
const HEADERS = {
  'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
};

async function readJson(req, limit = 200_000) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw Object.assign(new Error('Too large'), { status: 413 });
    chunks.push(c);
  }
  try { return JSON.parse(Buffer.concat(chunks)) ?? {}; } catch { throw Object.assign(new Error('Invalid JSON'), { status: 400 }); }
}

// deps: { store, issueAddress, now, chain } ; chain() returns { ok, tipTime, height }
export function createApp({ store, issueAddress, now = Date.now, chain = () => ({ ok: false }), minIntervalMs, draft = draftStatements, tls }) {
  async function route(req) {
    const { pathname } = new URL(req.url, 'http://localhost');
    if (req.method === 'GET' && pathname === '/api/status') {
      return [200, { network: 'testnet', chain: chain(), ai: aiStatus.state }];
    }
    if (req.method === 'POST' && pathname === '/api/vaults') {
      const input = await readJson(req);
      const vault = newVault(input, { address: 'pending', now: now(), minIntervalMs });
      vault.address = await issueAddress();
      store.put(vault);
      return [201, { vaultId: vault.id, address: vault.address }];
    }
    const m = /^\/api\/vaults\/([0-9a-f]{16})\/(owner|open|press)$/.exec(pathname);
    if (m && req.method === 'POST') {
      const vault = store.get(m[1]);
      const { auth, consent, letter } = await readJson(req);
      if (m[2] === 'owner') {
        if (!vault || !safeEqual(auth, await ownerAuth(vault.ownerSecret))) return [403, { error: 'Not allowed' }];
        return [200, ownerView(vault, now())];
      }
      // A cancelled vault has no recipientAuth any more, so it answers like an unknown one.
      if (!vault?.recipientAuth || !safeEqual(auth, vault.recipientAuth)) return [403, { error: 'Not allowed' }];
      if (vault.state !== 'released') return [409, { error: 'Sealed', state: 'sealed' }];
      if (m[2] === 'press') {
        if (consent !== true) return [400, { error: 'Consent is required' }];
        if (typeof letter !== 'string' || !letter.trim() || letter.length > 8000) return [400, { error: 'The letter must be 1 to 8000 characters' }];
        if ((vault.pressCalls ?? 0) >= MAX_PRESS_CALLS) return [429, { error: 'The draft limit for this letter is reached' }];
        store.put({ ...vault, pressCalls: (vault.pressCalls ?? 0) + 1 });
        const { statements, costUsd } = await draft(letter); // in memory only
        const fresh = store.get(vault.id);
        store.put({ ...fresh, aiCostUsd: fresh.aiCostUsd + costUsd });
        return [200, { statements }];
      }
      return [200, { state: 'released', ciphertext: vault.ciphertext, halfB: vault.halfB }];
    }
    return [404, { error: 'Not found' }];
  }
  const handler = async (req, res) => {
    const page = req.method === 'GET' && staticFile(new URL(req.url, 'http://localhost').pathname);
    if (page) {
      res.writeHead(200, { ...HEADERS, 'Content-Type': TYPES[page[0]], ...(page[0] === 'woff2' ? { 'Cache-Control': 'max-age=86400' } : {}) });
      return res.end(page[1]);
    }
    let status, body;
    try { [status, body] = await route(req); } catch (error) {
      status = error.status ?? 500;
      body = { error: error.status ? error.message : 'Server error' };
      if (!error.status) console.error('request failed:', error.code ?? error.name); // no bodies in logs
    }
    res.writeHead(status, { ...HEADERS, 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  return tls ? createTlsServer(tls, handler) : createServer(handler);
}
