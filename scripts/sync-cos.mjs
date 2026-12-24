#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const gzipAsync = promisify(zlib.gzip);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
  '.bin': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
};

const GZIP_EXTS = new Set(['.js', '.mjs', '.css', '.json', '.svg']);

function loadEnvFileSync(text) {
  const out = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const k = line.slice(0, eq).trim();
    let v = line.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    out[k] = v;
  }
  return out;
}

async function resolveCosConfig() {
  let fileEnv = {};
  const envPath = path.join(PROJECT_ROOT, 'deploy', '.secrets', 'server.env');
  try {
    const txt = await fs.readFile(envPath, 'utf8');
    fileEnv = loadEnvFileSync(txt);
  } catch {
    // ignore if missing
  }
  const get = (k, fallback = '') => (process.env[k] || fileEnv[k] || fallback).trim();
  const bucket = get('COS_BUCKET');
  const region = get('COS_REGION', 'ap-hongkong');
  const cdnBase = get('COS_CDN_BASE').replace(/\/+$/, '');
  const secretId = get('COS_SECRET_ID');
  const secretKey = get('COS_SECRET_KEY');

  if (!bucket || !region || !secretId || !secretKey) {
    throw new Error('Missing COS_BUCKET / COS_REGION / COS_SECRET_ID / COS_SECRET_KEY in deploy/.secrets/server.env or env');
  }
  return {
    bucket,
    region,
    host: `${bucket}.cos.${region}.myqcloud.com`,
    cdnBase: cdnBase || `https://${bucket}.cos.${region}.myqcloud.com`,
    secretId,
    secretKey,
  };
}

function cosEncode(str) {
  return encodeURIComponent(str)
    .replace(/!/g, '%21')
    .replace(/'/g, '%27')
    .replace(/\(/g, '%28')
    .replace(/\)/g, '%29')
    .replace(/\*/g, '%2A');
}

function cosEncodePath(keyPath) {
  return keyPath
    .split('/')
    .map((seg) => cosEncode(seg))
    .join('/');
}

function hmacSha1Hex(key, msg) {
  return crypto.createHmac('sha1', key).update(msg).digest('hex');
}

function sha1Hex(msg) {
  return crypto.createHash('sha1').update(msg).digest('hex');
}

function buildCosAuthorization({ method, pathname, query = {}, headers = {}, secretId, secretKey, expireSec = 600 }) {
  const now = Math.floor(Date.now() / 1000);
  const keyTime = `${now - 60};${now + expireSec}`;
  const signKey = hmacSha1Hex(secretKey, keyTime);

  const lowerParams = {};
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null) continue;
    lowerParams[cosEncode(k).toLowerCase()] = cosEncode(String(v));
  }
  const paramKeys = Object.keys(lowerParams).sort();
  const urlParamList = paramKeys.join(';');
  const httpParameters = paramKeys.map((k) => `${k}=${lowerParams[k]}`).join('&');

  const lowerHeaders = {};
  for (const [k, v] of Object.entries(headers)) {
    if (v === undefined || v === null) continue;
    lowerHeaders[cosEncode(k).toLowerCase()] = cosEncode(String(v).trim());
  }
  const headerKeys = Object.keys(lowerHeaders).sort();
  const headerList = headerKeys.join(';');
  const httpHeaders = headerKeys.map((k) => `${k}=${lowerHeaders[k]}`).join('&');

  const httpString = `${method.toLowerCase()}\n${pathname}\n${httpParameters}\n${httpHeaders}\n`;
  const stringToSign = `sha1\n${keyTime}\n${sha1Hex(httpString)}\n`;
  const signature = hmacSha1Hex(signKey, stringToSign);

  return [
    'q-sign-algorithm=sha1',
    `q-ak=${secretId}`,
    `q-sign-time=${keyTime}`,
    `q-key-time=${keyTime}`,
    `q-header-list=${headerList}`,
    `q-url-param-list=${urlParamList}`,
    `q-signature=${signature}`,
  ].join('&');
}

async function cosRequest(cfg, { method, keyPath = '/', query = {}, headers = {}, body = null }) {
  const rawPathname = keyPath.startsWith('/') ? keyPath : `/${keyPath}`;
  const encodedPathname = cosEncodePath(rawPathname);
  const qs = Object.entries(query)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  const url = `https://${cfg.host}${encodedPathname}${qs ? `?${qs}` : ''}`;

  const signHeaders = { host: cfg.host };
  for (const [k, v] of Object.entries(headers)) {
    if (v !== undefined && v !== null) signHeaders[k.toLowerCase()] = String(v);
  }
  const auth = buildCosAuthorization({
    method,
    pathname: rawPathname,
    query,
    headers: signHeaders,
    secretId: cfg.secretId,
    secretKey: cfg.secretKey,
  });

  const reqHeaders = { ...headers, Authorization: auth };
  const res = await fetch(url, {
    method,
    headers: reqHeaders,
    body,
  });
  return res;
}

async function listRemoteObjects(cfg, prefix = '') {
  const remoteMap = new Map();
  let continuationToken = null;
  while (true) {
    const query = { 'list-type': '2', 'max-keys': '1000' };
    if (prefix) query.prefix = prefix;
    if (continuationToken) query['continuation-token'] = continuationToken;
    const res = await cosRequest(cfg, { method: 'GET', keyPath: '/', query });
    if (!res.ok) {
      const errTxt = await res.text();
      throw new Error(`COS list failed (${res.status}): ${errTxt.slice(0, 300)}`);
    }
    const xml = await res.text();
    const contentsRe = /<Contents>([\s\S]*?)<\/Contents>/g;
    let m;
    while ((m = contentsRe.exec(xml)) !== null) {
      const block = m[1];
      const keyMatch = block.match(/<Key>([\s\S]*?)<\/Key>/);
      const etagMatch = block.match(/<ETag>([\s\S]*?)<\/ETag>/);
      if (keyMatch) {
        const key = keyMatch[1]
          .replace(/&amp;/g, '&')
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'");
        const etag = etagMatch ? etagMatch[1].replace(/&quot;|"/g, '').trim().toLowerCase() : '';
        remoteMap.set(key, etag);
      }
    }
    const truncated = /<IsTruncated>true<\/IsTruncated>/i.test(xml);
    const nextMatch = xml.match(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/);
    if (!truncated || !nextMatch) break;
    continuationToken = nextMatch[1];
  }
  return remoteMap;
}

async function walkFiles(dirAbs, baseAbs, out = []) {
  let entries;
  try {
    entries = await fs.readdir(dirAbs, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const ent of entries) {
    if (ent.name.startsWith('.')) continue;
    const full = path.join(dirAbs, ent.name);
    if (ent.isDirectory()) {
      await walkFiles(full, baseAbs, out);
    } else if (ent.isFile()) {
      const rel = path.relative(baseAbs, full).split(path.sep).join('/');
      out.push({ full, rel });
    }
  }
  return out;
}

async function runHealthCheck(cfg) {
  const testKey = '_cos_health_check.json';
  const rawBuf = Buffer.from(JSON.stringify({ ok: true, ts: Date.now(), bucket: cfg.bucket }), 'utf8');
  const gzBuf = await gzipAsync(rawBuf, { level: 9 });

  console.log(`[COS] Testing upload to ${cfg.bucket} (${cfg.region}) ...`);
  const putRes = await cosRequest(cfg, {
    method: 'PUT',
    keyPath: `/${testKey}`,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Encoding': 'gzip',
      'Vary': 'Accept-Encoding',
      'Content-Disposition': 'inline',
      'Cache-Control': 'no-cache',
      'Content-Length': String(gzBuf.byteLength),
    },
    body: gzBuf,
  });
  if (!putRes.ok) {
    const errTxt = await putRes.text();
    throw new Error(`Upload failed (${putRes.status}): ${errTxt.slice(0, 300)}`);
  }
  console.log(`[COS] Upload OK (HTTP ${putRes.status})`);

  const cdnUrl = `${cfg.cdnBase}/${testKey}`;
  console.log(`[COS] Testing HTTPS + CORS download via ${cdnUrl} ...`);
  const getRes = await fetch(cdnUrl, {
    headers: {
      Origin: 'https://your-domain.example.com',
      Referer: 'https://your-domain.example.com/',
    },
  });
  const acao = getRes.headers.get('access-control-allow-origin');
  const ctype = getRes.headers.get('content-type');
  const cdisp = getRes.headers.get('content-disposition');
  const bodyJson = await getRes.json().catch(() => null);
  console.log(`[COS] Download HTTP ${getRes.status} | CORS=${acao} | Content-Type=${ctype} | Disposition=${cdisp} | ok=${bodyJson?.ok}`);

  await cosRequest(cfg, { method: 'DELETE', keyPath: `/${testKey}` });
  if (!getRes.ok || !bodyJson?.ok) {
    throw new Error(`CDN verification failed: HTTP ${getRes.status}`);
  }
  if (!acao) {
    console.warn('[COS] WARNING: Access-Control-Allow-Origin header missing! Check CORS rules in COS console.');
  }
  console.log('[COS] Health check PASSED!');
}

function getCacheControlForKey(key) {
  // Content-hashed build bundles & content-hashed JSON/CSS assets are strictly immutable
  if (key.startsWith('dist/assets/') || /-[A-Za-z0-9_-]{8}\.(?:js|css|json)$/.test(key)) {
    return 'public, max-age=31536000, immutable';
  }
  if (key.startsWith('public/audio/') || key.startsWith('public/video/') || key.startsWith('public/textures/')) {
    return 'public, max-age=2592000';
  }
  // Unhashed public/data/*.json are requested with `?v=<sha256_8>` from build-prod.mjs:
  // short max-age + stale-while-revalidate avoids 24h stale collision mismatch on query-ignoring edges
  if (key.startsWith('public/data/')) {
    return 'public, max-age=600, stale-while-revalidate=86400';
  }
  return 'public, max-age=3600';
}

async function collectSyncCandidates() {
  const candidates = [];

  // 1. Built production frontend bundles (dist/assets/*; dist/index.html, dist/build-meta.json, dist/admin/*, and origin-only .gz/.br sidecars are NEVER uploaded to public COS CDN)
  const distDir = path.join(PROJECT_ROOT, 'dist');
  const distFiles = await walkFiles(distDir, PROJECT_ROOT);
  for (const f of distFiles) {
    if (
      f.rel.endsWith('.map')
      || f.rel.endsWith('.gz')
      || f.rel.endsWith('.br')
      || f.rel === 'dist/index.html'
      || f.rel === 'dist/build-meta.json'
      || f.rel === 'dist/admin'
      || f.rel.startsWith('dist/admin/')
    ) {
      continue;
    }
    candidates.push({ ...f, key: f.rel });
  }

  // 2. Public static assets (public/data, public/audio, public/video, public/textures, public/baked/**/*.lzg.gz)
  const publicDir = path.join(PROJECT_ROOT, 'public');
  const publicFiles = await walkFiles(publicDir, PROJECT_ROOT);
  for (const f of publicFiles) {
    // 保留预烘焙 .lzg.gz 地图分块上传至 CDN，仅跳过 .br 与非 .lzg.gz 的预压缩侧车文件
    if (f.rel.endsWith('.br')) continue;
    if (f.rel.endsWith('.gz') && !f.rel.endsWith('.lzg.gz')) continue;
    candidates.push({ ...f, key: f.rel });
  }

  // 3. UI tokens stylesheet
  const uiCss = path.join(PROJECT_ROOT, 'src', 'ui', 'ui-tokens.css');
  try {
    await fs.access(uiCss);
    candidates.push({ full: uiCss, rel: 'src/ui/ui-tokens.css', key: 'src/ui/ui-tokens.css' });
  } catch {}

  return candidates;
}

async function syncStaticAssets(cfg, { force = false } = {}) {
  const candidates = await collectSyncCandidates();

  console.log(`[COS] Scanning remote bucket ${cfg.bucket} ...`);
  const remoteMap = await listRemoteObjects(cfg);
  console.log(`[COS] Local candidates: ${candidates.length}, Remote existing: ${remoteMap.size}`);

  let uploaded = 0;
  let skipped = 0;
  let totalUploadBytes = 0;

  // Upload with concurrency = 6
  let cursor = 0;
  const concurrency = 6;
  const errors = [];

  async function worker() {
    while (cursor < candidates.length) {
      const idx = cursor++;
      const item = candidates[idx];
      const ext = path.extname(item.key).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const shouldGzip = GZIP_EXTS.has(ext);
      try {
        const raw = await fs.readFile(item.full);
        const body = shouldGzip && raw.byteLength >= 512 ? await gzipAsync(raw, { level: 9 }) : raw;
        const isGzipped = body !== raw;
        const md5 = crypto.createHash('md5').update(body).digest('hex').toLowerCase();

        if (!force && remoteMap.get(item.key) === md5) {
          skipped++;
          continue;
        }

        const headers = {
          'Content-Type': contentType,
          'Content-Disposition': 'inline',
          'Cache-Control': getCacheControlForKey(item.key),
          'Content-Length': String(body.byteLength),
        };
        if (shouldGzip) {
          headers['Vary'] = 'Accept-Encoding';
        }
        if (isGzipped) {
          headers['Content-Encoding'] = 'gzip';
        }

        const res = await cosRequest(cfg, {
          method: 'PUT',
          keyPath: `/${item.key}`,
          headers,
          body,
        });
        if (!res.ok) {
          const errTxt = await res.text();
          throw new Error(`HTTP ${res.status}: ${errTxt.slice(0, 200)}`);
        }
        uploaded++;
        totalUploadBytes += body.byteLength;
        console.log(
          `[COS] UP  ${item.key} (${(body.byteLength / 1024).toFixed(1)} KB${isGzipped ? ' gzip' : ''})`
        );
      } catch (err) {
        errors.push({ key: item.key, error: err.message || String(err) });
      }
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  console.log(
    `[COS] Sync complete: uploaded=${uploaded} (${(totalUploadBytes / (1024 * 1024)).toFixed(2)} MB), skipped=${skipped}, errors=${errors.length}`
  );
  if (errors.length > 0) {
    for (const e of errors) console.error(`[COS] ERR ${e.key}: ${e.error}`);
    process.exitCode = 1;
  }
}

async function main() {
  const args = new Set(process.argv.slice(2));
  if (args.has('--dry-run')) {
    const candidates = await collectSyncCandidates();
    const leakedAdmin = candidates.filter((c) => c.key.startsWith('dist/admin') || c.key === 'dist/build-meta.json');
    const leakedSidecars = candidates.filter((c) => c.key.endsWith('.gz') || c.key.endsWith('.br'));
    console.log(`[COS] Dry-run candidates: ${candidates.length}`);
    for (const c of candidates.filter((x) => x.key.startsWith('dist/'))) {
      console.log(`[COS]   dist candidate: ${c.key}`);
    }
    if (leakedAdmin.length > 0) {
      throw new Error(`Private admin/meta files leaked into COS candidates: ${leakedAdmin.map((x) => x.key).join(', ')}`);
    }
    if (leakedSidecars.length > 0) {
      throw new Error(`Precompressed sidecars leaked into COS candidates: ${leakedSidecars.map((x) => x.key).join(', ')}`);
    }
    console.log('[COS] Dry-run PASSED: dist/admin/*, dist/build-meta.json, and .gz/.br sidecars are excluded.');
    return;
  }
  const cfg = await resolveCosConfig();
  if (args.has('--check')) {
    await runHealthCheck(cfg);
    return;
  }
  await syncStaticAssets(cfg, { force: args.has('--force') });
}

main().catch((err) => {
  console.error('[COS] Fatal:', err.message || err);
  process.exit(1);
});
