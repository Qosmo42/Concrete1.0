#!/usr/bin/env node
/**
 * Production bundler for Liuzhou Online (3D柳州O2O).
 *
 * Usage:
 *   npm run build                         # Production build: JS/JSON and media from same-origin (override CDN with --media-base=https://cdn.example.com)
 *   node scripts/build-prod.mjs --local   # Local bundle build (__LZ_ASSET_BASE__ = "", __LZ_MEDIA_BASE__ = "")
 *   node scripts/build-prod.mjs --asset-base=https://cdn.example.com --media-base=https://cdn.example.com
 */
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { runtimeDigest } from './lib/releaseFiles.mjs';

const gzipAsync = promisify(zlib.gzip);
const brotliAsync = promisify(zlib.brotliCompress);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(PROJECT_ROOT, 'dist');
const DEFAULT_CDN_BASE = '';
const DEFAULT_MEDIA_CDN_BASE = '';
const PRECOMPRESS_EXTS = new Set(['.js', '.css', '.html', '.json', '.svg']);
const DATA_FILES_TO_HASH = [
  '/public/data/geometry.json',
  '/public/data/urban-districts.json',
  '/public/data/fish-studio.json',
];

/**
 * esbuild 插件：把 src/ 下 ES2022 的数组下标便捷写法 `<identChain>.at(-1)` / `.at(0)`
 * 在编译阶段安全降级为 ES2020 标准索引访问，确保 iOS < 15.4 / 旧版安卓微信 WebView 零兼容报错。
 * （不触碰 node_modules/three 中的 Ray.prototype.at(t, target) 双参方法。）
 */
const es2020ArrayAtCompatPlugin = {
  name: 'es2020-array-at-compat',
  setup(build) {
    build.onLoad({ filter: /[\\/]src[\\/].*\.js$/ }, async (args) => {
      const src = await fs.readFile(args.path, 'utf8');
      if (!src.includes('.at(')) return null;
      const rewritten = src.replace(
        /(\b[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\.at\(\s*(-?\d+)\s*\)/g,
        (_match, expr, idxStr) => {
          const idx = Number(idxStr);
          if (idx < 0) return `(${expr}[${expr}.length - ${Math.abs(idx)}])`;
          return `(${expr}[${idx}])`;
        }
      );
      if (rewritten === src) return null;
      return { contents: rewritten, loader: 'js' };
    });
  },
};

const ES2020_DEFINES = Object.freeze({
  'Object.hasOwn': 'Object.prototype.hasOwnProperty.call',
});

/**
 * esbuild 插件：在生产构建时把 src/main.js 中带 `@lz-batch-start:<name>` 标记的并行启动批次
 * 合并为粗粒度虚拟异步 chunk，避免 100+ 零碎小文件请求同时保持开发态 100% 原生 ESM 直跑。
 */
function createBootBatchCoalescePlugin() {
  const virtualBatches = new Map();
  const batchBlockRe =
    /\/\*\s*@lz-batch-start:([a-z0-9_-]+)\s*\*\/([\s\S]*?)\/\*\s*@lz-batch-end:\1\s*\*\//gi;
  return {
    name: 'lz-boot-batch-coalesce',
    setup(build) {
      build.onResolve({ filter: /^lz-batch:/ }, (args) => ({
        path: args.path.slice('lz-batch:'.length),
        namespace: 'lz-batch',
      }));
      build.onLoad({ filter: /.*/, namespace: 'lz-batch' }, (args) => {
        const specs = virtualBatches.get(args.path);
        if (!specs) return null;
        const lines = specs.map((s, i) => `import * as _m${i} from ${JSON.stringify(s)};`);
        lines.push(`export default [${specs.map((_, i) => `_m${i}`).join(', ')}];`);
        return {
          contents: lines.join('\n'),
          loader: 'js',
          resolveDir: path.join(PROJECT_ROOT, 'src'),
        };
      });
      build.onLoad({ filter: /[\\/]src[\\/]main\.js$/ }, async (args) => {
        const src = await fs.readFile(args.path, 'utf8');
        if (!src.includes('@lz-batch-start:')) return null;
        const rewritten = src.replace(batchBlockRe, (_whole, name, body) => {
          const fnMatch = body.match(/const\s+([A-Za-z_$][\w$]*)\s*=\s*\(\)\s*=>\s*Promise\.all\(/);
          if (!fnMatch) return _whole;
          const specs = [...body.matchAll(/import\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1]);
          if (specs.length === 0) return _whole;
          virtualBatches.set(name, specs);
          return `const ${fnMatch[1]} = () => import(${JSON.stringify(`lz-batch:${name}`)}).then((m) => m.default);`;
        });
        if (rewritten === src) return null;
        return { contents: rewritten, loader: 'js' };
      });
    },
  };
}

async function computeDataFileHashes() {
  const hashes = {};
  // 车库静态图沿用车型 ID，线上会缓存 30 天。只让换过图的车型重新下载。
  const garageDir = '/public/textures/garage';
  const thumbnails = (await fs.readdir(path.join(PROJECT_ROOT, garageDir)))
    .filter((name) => /^[\w-]+\.webp$/.test(name))
    .sort()
    .map((name) => `${garageDir}/${name}`);
  for (const webPath of [...DATA_FILES_TO_HASH, ...thumbnails]) {
    const absPath = path.join(PROJECT_ROOT, webPath.replace(/^\/+/, ''));
    try {
      const buf = await fs.readFile(absPath);
      hashes[webPath] = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 8);
    } catch (err) {
      if (webPath.startsWith(garageDir + '/')) throw err;
      console.warn(`[build-prod] Warning: failed to hash ${webPath}:`, err.message || err);
    }
  }
  return hashes;
}

async function walkDistFiles(dirAbs, out = []) {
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
      await walkDistFiles(full, out);
    } else if (ent.isFile()) {
      out.push(full);
    }
  }
  return out;
}

async function precompressDistAssets(distDir) {
  const allFiles = await walkDistFiles(distDir);
  const targets = allFiles.filter((fp) => {
    if (fp.endsWith('.gz') || fp.endsWith('.br')) return false;
    return PRECOMPRESS_EXTS.has(path.extname(fp).toLowerCase());
  });
  let cursor = 0;
  let totalRaw = 0;
  let totalGz = 0;
  let totalBr = 0;
  const concurrency = 6;
  const brotliOpts = {
    params: {
      [zlib.constants.BROTLI_PARAM_QUALITY]: 11,
      [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_TEXT,
    },
  };
  async function worker() {
    while (cursor < targets.length) {
      const fp = targets[cursor++];
      const raw = await fs.readFile(fp);
      const [gzBuf, brBuf] = await Promise.all([
        gzipAsync(raw, { level: 9 }),
        brotliAsync(raw, brotliOpts),
      ]);
      await Promise.all([
        fs.writeFile(`${fp}.gz`, gzBuf),
        fs.writeFile(`${fp}.br`, brBuf),
      ]);
      totalRaw += raw.byteLength;
      totalGz += gzBuf.byteLength;
      totalBr += brBuf.byteLength;
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, targets.length)) }, () => worker()));
  return { count: targets.length, totalRaw, totalGz, totalBr };
}

async function verifyEs2020OutputBundles(distDir) {
  const allFiles = await walkDistFiles(distDir);
  const jsFiles = allFiles.filter((fp) => fp.endsWith('.js'));
  const violations = [];
  const arrayAtRe = /\.at\(\s*-?\d+\s*\)/g;
  const lookbehindRe = /\(\?<[=!]/g;
  for (const fp of jsFiles) {
    const code = await fs.readFile(fp, 'utf8');
    const rel = path.relative(PROJECT_ROOT, fp).split(path.sep).join('/');
    const hasOwnMatches = code.match(/Object\.hasOwn\(/g);
    if (hasOwnMatches && hasOwnMatches.length > 0) {
      violations.push(`${rel}: ${hasOwnMatches.length}x Object.hasOwn(`);
    }
    const atMatches = code.match(arrayAtRe);
    if (atMatches && atMatches.length > 0) {
      violations.push(`${rel}: ${atMatches.length}x ${atMatches.slice(0, 3).join(', ')}`);
    }
    const lookbehindMatches = code.match(lookbehindRe);
    if (lookbehindMatches && lookbehindMatches.length > 0) {
      violations.push(`${rel}: ${lookbehindMatches.length}x RegExp lookbehind ${lookbehindMatches.slice(0, 3).join(', ')} (iOS <16.4 Safari)`);
    }
  }
  if (violations.length > 0) {
    throw new Error(`ES2020 compatibility check failed:\n  - ${violations.join('\n  - ')}`);
  }
  return jsFiles.length;
}

function parseEnvFile(text) {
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

async function readServerEnvSafe() {
  const envPath = path.join(PROJECT_ROOT, 'deploy', '.secrets', 'server.env');
  try {
    const txt = await fs.readFile(envPath, 'utf8');
    return parseEnvFile(txt);
  } catch {
    return {};
  }
}

async function resolveAssetBase(argv) {
  if (argv.includes('--local')) {
    return '';
  }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--asset-base=')) {
      return arg.slice('--asset-base='.length).trim().replace(/\/+$/, '');
    }
    if (arg === '--asset-base' && i + 1 < argv.length) {
      return argv[i + 1].trim().replace(/\/+$/, '');
    }
  }
  if (typeof process.env.ASSET_CDN_BASE === 'string') {
    return process.env.ASSET_CDN_BASE.trim().replace(/\/+$/, '');
  }
  if (process.env.USE_COS_CDN === '1') {
    if (typeof process.env.COS_CDN_BASE === 'string' && process.env.COS_CDN_BASE.trim()) {
      return process.env.COS_CDN_BASE.trim().replace(/\/+$/, '');
    }
    const parsed = await readServerEnvSafe();
    if (typeof parsed.COS_CDN_BASE === 'string' && parsed.COS_CDN_BASE.trim()) {
      return parsed.COS_CDN_BASE.trim().replace(/\/+$/, '');
    }
  }
  return DEFAULT_CDN_BASE;
}

async function resolveMediaBase(argv) {
  if (argv.includes('--local')) {
    return '';
  }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--media-base=')) {
      return arg.slice('--media-base='.length).trim().replace(/\/+$/, '');
    }
    if (arg === '--media-base' && i + 1 < argv.length) {
      return argv[i + 1].trim().replace(/\/+$/, '');
    }
  }
  if (typeof process.env.MEDIA_CDN_BASE === 'string') {
    return process.env.MEDIA_CDN_BASE.trim().replace(/\/+$/, '');
  }
  const parsed = await readServerEnvSafe();
  if (typeof parsed.MEDIA_CDN_BASE === 'string') {
    return parsed.MEDIA_CDN_BASE.trim().replace(/\/+$/, '');
  }
  return DEFAULT_MEDIA_CDN_BASE;
}

function formatShanghaiDateYYYYMMDD(date = new Date()) {
  const cst = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  const y = cst.getUTCFullYear();
  const m = String(cst.getUTCMonth() + 1).padStart(2, '0');
  const d = String(cst.getUTCDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

async function buildProd() {
  const t0 = performance.now();
  const argv = process.argv.slice(2);
  const isLocal = argv.includes('--local');
  const assetBase = await resolveAssetBase(argv);
  const mediaBase = await resolveMediaBase(argv);

  // Clean dist/ before building to prevent stale hashed assets
  await fs.rm(DIST_DIR, { recursive: true, force: true });
  await fs.mkdir(path.join(DIST_DIR, 'assets'), { recursive: true });
  await fs.mkdir(path.join(DIST_DIR, 'admin', 'assets'), { recursive: true });

  // 1. Bundle & minify JS (src/main.js + three + three/addons/*) with ESM splitting & ES2020 compat
  const result = await esbuild.build({
    entryPoints: [
      path.join(PROJECT_ROOT, 'src', 'main.js'),
      path.join(PROJECT_ROOT, 'src/map/layers/BuildingWorker.js'),
      path.join(PROJECT_ROOT, 'src/map/layers/RoadWorker.js'),
    ],
    bundle: true,
    splitting: true,
    format: 'esm',
    minify: true,
    target: 'es2020',
    define: ES2020_DEFINES,
    plugins: [createBootBatchCoalescePlugin(), es2020ArrayAtCompatPlugin],
    entryNames: 'assets/[name]-[hash]',
    chunkNames: 'assets/chunk-[hash]',
    outdir: DIST_DIR,
    metafile: true,
    legalComments: 'none',
    logLevel: 'warning',
  });

  // Locate hashed entry JS output
  let entryRelFromDist = '';
  let workerRelFromDist = '';
  let roadWorkerRelFromDist = '';
  let totalJsRawBytes = 0;
  let totalJsGzipBytes = 0;
  const jsFiles = [];

  for (const [outPath, info] of Object.entries(result.metafile.outputs)) {
    const absOut = path.resolve(PROJECT_ROOT, outPath);
    const relFromDist = path.relative(DIST_DIR, absOut).split(path.sep).join('/');
    if (outPath.endsWith('.js')) {
      const buf = await fs.readFile(absOut);
      const gz = await gzipAsync(buf, { level: 9 });
      totalJsRawBytes += buf.byteLength;
      totalJsGzipBytes += gz.byteLength;
      jsFiles.push({ rel: relFromDist, raw: buf.byteLength, gz: gz.byteLength });
      if (info.entryPoint && info.entryPoint.replace(/\\/g, '/').endsWith('src/main.js')) {
        entryRelFromDist = relFromDist;
      } else if (info.entryPoint && path.basename(info.entryPoint) === 'BuildingWorker.js') {
        workerRelFromDist = relFromDist;
      } else if (info.entryPoint && path.basename(info.entryPoint) === 'RoadWorker.js') {
        roadWorkerRelFromDist = relFromDist;
      }
    }
  }

  if (!entryRelFromDist) {
    throw new Error('Failed to locate main entry bundle in esbuild metafile');
  }

  // 2. Minify & hash src/ui/ui-tokens.css -> dist/assets/ui-tokens-<hash>.css
  const cssSrcPath = path.join(PROJECT_ROOT, 'src', 'ui', 'ui-tokens.css');
  const cssRaw = await fs.readFile(cssSrcPath, 'utf8');
  const cssMinRes = await esbuild.transform(cssRaw, {
    loader: 'css',
    minify: true,
    target: 'es2020',
    legalComments: 'none',
  });
  const cssBuf = Buffer.from(cssMinRes.code, 'utf8');
  const cssHash = crypto.createHash('sha256').update(cssBuf).digest('hex').slice(0, 8);
  const cssRelFromDist = `assets/ui-tokens-${cssHash}.css`;
  await fs.writeFile(path.join(DIST_DIR, cssRelFromDist), cssBuf);
  const cssGz = await gzipAsync(cssBuf, { level: 9 });

  // 2a-css. Minify & hash src/ui/touch-controls.css -> dist/assets/touch-controls-<hash>.css
  const touchCssSrcPath = path.join(PROJECT_ROOT, 'src', 'ui', 'touch-controls.css');
  const touchCssRaw = await fs.readFile(touchCssSrcPath, 'utf8');
  const touchCssMinRes = await esbuild.transform(touchCssRaw, {
    loader: 'css',
    minify: true,
    target: 'es2020',
    legalComments: 'none',
  });
  const touchCssBuf = Buffer.from(touchCssMinRes.code, 'utf8');
  const touchCssHash = crypto.createHash('sha256').update(touchCssBuf).digest('hex').slice(0, 8);
  const touchCssRelFromDist = `assets/touch-controls-${touchCssHash}.css`;
  await fs.writeFile(path.join(DIST_DIR, touchCssRelFromDist), touchCssBuf);
  const touchCssGz = await gzipAsync(touchCssBuf, { level: 9 });

  // 2a. Compute content short hashes for large JSON data files (?v=<hash> cache-busting)
  const dataHashes = await computeDataFileHashes();

  // 2b. Compute deterministic buildVersion (v<YYYYMMDD>-<8charHash>) & write dist/build-meta.json
  const versionHash = crypto.createHash('sha256');
  // 后端、管理端、依赖及静态资源变更也必须产生不同的发布号。
  const sourceHash = await runtimeDigest(PROJECT_ROOT);
  versionHash.update(sourceHash);
  versionHash.update(JSON.stringify([assetBase, mediaBase]));
  for (const f of [...jsFiles].sort((a, b) => a.rel.localeCompare(b.rel))) {
    versionHash.update(f.rel);
    versionHash.update(await fs.readFile(path.join(DIST_DIR, f.rel)));
  }
  versionHash.update(cssRelFromDist);
  versionHash.update(cssBuf);
  versionHash.update(touchCssRelFromDist);
  versionHash.update(touchCssBuf);
  versionHash.update(JSON.stringify(dataHashes));
  const buildShortHash = versionHash.digest('hex').slice(0, 8);
  const builtAtDate = new Date();
  const buildVersion = `v${formatShanghaiDateYYYYMMDD(builtAtDate)}-${buildShortHash}`;
  const buildMeta = { buildVersion, sourceHash, builtAt: builtAtDate.toISOString(), dataHashes };
  await fs.writeFile(path.join(DIST_DIR, 'build-meta.json'), `${JSON.stringify(buildMeta, null, 2)}\n`, 'utf8');

  // 3. Generate dist/index.html from root index.html
  const rootHtmlPath = path.join(PROJECT_ROOT, 'index.html');
  let html = await fs.readFile(rootHtmlPath, 'utf8');

  // Remove <script type="importmap">...</script>
  html = html.replace(/[ \t]*<script\s+type=["']importmap["'][^>]*>[\s\S]*?<\/script>\s*/gi, '');

  // Inject CDN preconnect / dns-prefetch for external asset or media CDN origins
  const preconnectOrigins = [];
  for (const candidateBase of [assetBase, mediaBase]) {
    if (!candidateBase) continue;
    try {
      const origin = new URL(candidateBase).origin;
      if (origin && !preconnectOrigins.includes(origin)) {
        preconnectOrigins.push(origin);
      }
    } catch {
      // ignore invalid URL
    }
  }
  if (preconnectOrigins.length > 0) {
    const preconnectTags = preconnectOrigins
      .map((origin) => `  <link rel="preconnect" href="${origin}" crossorigin />\n  <link rel="dns-prefetch" href="${origin}" />`)
      .join('\n');
    if (/<\/title>/i.test(html)) {
      html = html.replace(/<\/title>/i, `</title>\n${preconnectTags}`);
    } else {
      html = html.replace(/<head>/i, `<head>\n${preconnectTags}`);
    }
  }

  // Inject or replace window.__LZ_ASSET_BASE__ and window.__LZ_MEDIA_BASE__
  const assetBaseScript = `<script>window.__LZ_ASSET_BASE__ = ${JSON.stringify(assetBase)};window.__LZ_MEDIA_BASE__ = ${JSON.stringify(mediaBase)};</script>`;
  const existingAssetBaseRe = /<script>\s*window\.__LZ_ASSET_BASE__\s*=[\s\S]*?<\/script>/i;
  if (existingAssetBaseRe.test(html)) {
    html = html.replace(existingAssetBaseRe, assetBaseScript);
  } else if (/<\/title>/i.test(html)) {
    html = html.replace(/<\/title>/i, `</title>\n  ${assetBaseScript}`);
  } else {
    html = html.replace(/<head>/i, `<head>\n  ${assetBaseScript}`);
  }

  // Inject or replace window.__LZ_BUILD_VERSION__
  const buildVersionScript = `<script>window.__LZ_BUILD_VERSION__ = ${JSON.stringify(buildVersion)};</script>`;
  const existingBuildVerRe = /<script>\s*window\.__LZ_BUILD_VERSION__\s*=[\s\S]*?<\/script>/i;
  if (existingBuildVerRe.test(html)) {
    html = html.replace(existingBuildVerRe, buildVersionScript);
  } else if (html.includes(assetBaseScript)) {
    html = html.replace(assetBaseScript, `${assetBaseScript}\n  ${buildVersionScript}`);
  } else if (/<\/title>/i.test(html)) {
    html = html.replace(/<\/title>/i, `</title>\n  ${buildVersionScript}`);
  } else {
    html = html.replace(/<head>/i, `<head>\n  ${buildVersionScript}`);
  }

  // Inject or replace window.__LZ_DATA_HASHES__
  const dataHashesScript = `<script>window.__LZ_DATA_HASHES__ = ${JSON.stringify(dataHashes)};</script>`;
  const existingDataHashesRe = /<script>\s*window\.__LZ_DATA_HASHES__\s*=[\s\S]*?<\/script>/i;
  if (existingDataHashesRe.test(html)) {
    html = html.replace(existingDataHashesRe, dataHashesScript);
  } else if (html.includes(buildVersionScript)) {
    html = html.replace(buildVersionScript, `${buildVersionScript}\n  ${dataHashesScript}`);
  } else {
    html = html.replace(/<head>/i, `<head>\n  ${dataHashesScript}`);
  }

  const distAssetPrefix = assetBase ? `${assetBase}/dist` : '/dist';
  const cssOriginHref = `/dist/${cssRelFromDist}`;
  const touchCssOriginHref = `/dist/${touchCssRelFromDist}`;
  if (!workerRelFromDist || !roadWorkerRelFromDist) throw new Error('Missing map worker entry');
  // 模块 Worker 入口与页面同源，导入依赖使用相对地址。
  for (const [name, worker] of [['building', workerRelFromDist], ['road', roadWorkerRelFromDist]]) {
    const tag = new RegExp(`<meta name="lz-${name}-worker"[^>]*>`, 'i');
    if (!tag.test(html)) throw new Error(`Missing ${name} worker tag`);
    html = html.replace(tag, `<meta name="lz-${name}-worker" content="/dist/${worker}" />`);
  }
  const jsOriginSrc = `/dist/${entryRelFromDist}`;
  const cssHref = `${distAssetPrefix}/${cssRelFromDist}`;
  const touchCssHref = `${distAssetPrefix}/${touchCssRelFromDist}`;
  const jsSrc = `${distAssetPrefix}/${entryRelFromDist}`;

  // Rewrite stylesheet links & module entry script (with origin onerror fallback when loading via CDN)
  const cssLinkRe = /<link\s+[^>]*href=["']\/src\/ui\/ui-tokens\.css(?:\?[^"']*)?["'][^>]*>/i;
  if (!cssLinkRe.test(html)) {
    throw new Error('Could not find /src/ui/ui-tokens.css link in root index.html');
  }
  const cssLinkTag = assetBase
    ? `<link rel="stylesheet" href="${cssHref}" onerror="if(!this.dataset.fb){this.dataset.fb='1';this.href=${JSON.stringify(cssOriginHref).replace(/"/g, '&quot;')};}" />`
    : `<link rel="stylesheet" href="${cssHref}" />`;
  html = html.replace(cssLinkRe, cssLinkTag);

  const touchCssLinkRe = /<link\s+[^>]*href=["']\/src\/ui\/touch-controls\.css(?:\?[^"']*)?["'][^>]*>/i;
  if (!touchCssLinkRe.test(html)) {
    throw new Error('Could not find /src/ui/touch-controls.css link in root index.html');
  }
  const touchCssLinkTag = assetBase
    ? `<link rel="stylesheet" href="${touchCssHref}" onerror="if(!this.dataset.fb){this.dataset.fb='1';this.href=${JSON.stringify(touchCssOriginHref).replace(/"/g, '&quot;')};}" />`
    : `<link rel="stylesheet" href="${touchCssHref}" />`;
  html = html.replace(touchCssLinkRe, touchCssLinkTag);

  const mainScriptRe = /<script\s+[^>]*type=["']module["'][^>]*src=["']\/src\/main\.js(?:\?[^"']*)?["'][^>]*><\/script>/i;
  if (!mainScriptRe.test(html)) {
    throw new Error('Could not find /src/main.js module script in root index.html');
  }
  const mainScriptTag = assetBase
    ? `<script type="module" src="${jsSrc}" onerror="if(!window.__LZ_ENTRY_FB__){window.__LZ_ENTRY_FB__=1;window.__LZ_ASSET_BASE__='';var s=document.createElement('script');s.type='module';s.src=${JSON.stringify(jsOriginSrc).replace(/"/g, '&quot;')};document.body.appendChild(s);}"></script>`
    : `<script type="module" src="${jsSrc}"></script>`;
  html = html.replace(mainScriptRe, mainScriptTag);

  // Sanity assertions on generated dist/index.html
  if (/type=["']importmap["']/i.test(html)) {
    throw new Error('dist/index.html still contains an importmap!');
  }
  if (!html.includes(cssHref) || !html.includes(touchCssHref) || !html.includes(jsSrc)) {
    throw new Error('dist/index.html failed asset URL verification!');
  }
  if (!html.includes(buildVersionScript) || !html.includes(dataHashesScript)) {
    throw new Error('dist/index.html failed buildVersion/dataHashes script injection verification!');
  }
  for (const origin of preconnectOrigins) {
    if (!html.includes(`rel="preconnect" href="${origin}"`)) {
      throw new Error(`dist/index.html missing CDN preconnect link for ${origin}!`);
    }
  }

  await fs.writeFile(path.join(DIST_DIR, 'index.html'), html, 'utf8');

  // 4. Second esbuild pass: Admin SPA -> dist/admin/assets/* & dist/admin/index.html (origin-only, NEVER CDN_BASE)
  const adminOutDir = path.join(DIST_DIR, 'admin');
  const adminResult = await esbuild.build({
    entryPoints: [path.join(PROJECT_ROOT, 'src', 'admin', 'main.js')],
    bundle: true,
    splitting: true,
    format: 'esm',
    minify: true,
    target: 'es2020',
    define: ES2020_DEFINES,
    plugins: [createBootBatchCoalescePlugin(), es2020ArrayAtCompatPlugin],
    entryNames: 'assets/[name]-[hash]',
    chunkNames: 'assets/chunk-[hash]',
    outdir: adminOutDir,
    metafile: true,
    legalComments: 'none',
    logLevel: 'warning',
  });

  let adminEntryRel = '';
  const adminJsFiles = [];
  for (const [outPath, info] of Object.entries(adminResult.metafile.outputs)) {
    const absOut = path.resolve(PROJECT_ROOT, outPath);
    const relFromAdmin = path.relative(adminOutDir, absOut).split(path.sep).join('/');
    if (outPath.endsWith('.js')) {
      const buf = await fs.readFile(absOut);
      const gz = await gzipAsync(buf, { level: 9 });
      adminJsFiles.push({ rel: `admin/${relFromAdmin}`, raw: buf.byteLength, gz: gz.byteLength });
      if (info.entryPoint && info.entryPoint.replace(/\\/g, '/').endsWith('src/admin/main.js')) {
        adminEntryRel = relFromAdmin;
      }
    }
  }
  if (!adminEntryRel) {
    throw new Error('Failed to locate admin entry bundle in esbuild metafile');
  }

  const adminCssSrcPath = path.join(PROJECT_ROOT, 'src', 'admin', 'admin.css');
  const adminCssRaw = await fs.readFile(adminCssSrcPath, 'utf8');
  const adminCssMin = await esbuild.transform(adminCssRaw, {
    loader: 'css',
    minify: true,
    target: 'es2020',
    legalComments: 'none',
  });
  const adminCssBuf = Buffer.from(adminCssMin.code, 'utf8');
  const adminCssHash = crypto.createHash('sha256').update(adminCssBuf).digest('hex').slice(0, 8);
  const adminCssRel = `assets/admin-${adminCssHash}.css`;
  await fs.writeFile(path.join(adminOutDir, adminCssRel), adminCssBuf);
  const adminCssGz = await gzipAsync(adminCssBuf, { level: 9 });

  const adminHtmlSrcPath = path.join(PROJECT_ROOT, 'src', 'admin', 'index.html');
  let adminHtml = await fs.readFile(adminHtmlSrcPath, 'utf8');
  const adminCssHref = `/dist/admin/${adminCssRel}`;
  const adminJsSrc = `/dist/admin/${adminEntryRel}`;

  const adminCssLinkRe = /(<link\s+[^>]*href=["'])\/src\/admin\/admin\.css(["'][^>]*>)/i;
  if (!adminCssLinkRe.test(adminHtml)) {
    throw new Error('Could not find /src/admin/admin.css link in src/admin/index.html');
  }
  adminHtml = adminHtml.replace(adminCssLinkRe, `$1${adminCssHref}$2`);

  const adminScriptRe = /(<script\s+[^>]*type=["']module["'][^>]*src=["'])\/src\/admin\/main\.js(["'][^>]*>)/i;
  if (!adminScriptRe.test(adminHtml)) {
    throw new Error('Could not find /src/admin/main.js module script in src/admin/index.html');
  }
  adminHtml = adminHtml.replace(adminScriptRe, `$1${adminJsSrc}$2`);

  if (!adminHtml.includes(adminCssHref) || !adminHtml.includes(adminJsSrc)) {
    throw new Error('dist/admin/index.html failed asset URL verification!');
  }
  if ((assetBase && adminHtml.includes(assetBase)) || (mediaBase && adminHtml.includes(mediaBase))) {
    throw new Error('dist/admin/index.html must NEVER reference public CDN_BASE!');
  }
  await fs.writeFile(path.join(adminOutDir, 'index.html'), adminHtml, 'utf8');

  // 5. Verify ES2020 compatibility across all emitted JS bundles & chunks
  const checkedJsCount = await verifyEs2020OutputBundles(DIST_DIR);

  // 6. Generate precompressed .gz & .br sidecar files for Caddy `precompressed br zstd gzip`
  const precomp = await precompressDistAssets(DIST_DIR);

  const elapsedMs = Math.round(performance.now() - t0);
  const entryInfo = jsFiles.find((f) => f.rel === entryRelFromDist) || jsFiles[0];
  console.log(`[build-prod] Done in ${elapsedMs}ms (${isLocal ? 'local' : 'prod'})`);
  console.log(`[build-prod] __LZ_ASSET_BASE__ = ${JSON.stringify(assetBase)}`);
  console.log(`[build-prod] __LZ_MEDIA_BASE__ = ${JSON.stringify(mediaBase)}`);
  console.log(`[build-prod] __LZ_BUILD_VERSION__ = ${JSON.stringify(buildVersion)}`);
  console.log(`[build-prod] __LZ_DATA_HASHES__ = ${JSON.stringify(dataHashes)}`);
  console.log(
    `[build-prod]   Entry JS: dist/${entryRelFromDist}  ${(entryInfo.raw / 1024).toFixed(1)} KB (gzip ${(entryInfo.gz / 1024).toFixed(1)} KB)`
  );
  console.log(
    `[build-prod]   Game JS Chunks: ${jsFiles.length} files (1 entry + ${Math.max(0, jsFiles.length - 1)} chunks) | Total ${(totalJsRawBytes / 1024).toFixed(1)} KB raw / ${(totalJsGzipBytes / 1024).toFixed(1)} KB gzip`
  );
  console.log(
    `[build-prod]   dist/${cssRelFromDist}  ${(cssBuf.byteLength / 1024).toFixed(1)} KB (gzip ${(cssGz.byteLength / 1024).toFixed(1)} KB)`
  );
  console.log(
    `[build-prod]   dist/${touchCssRelFromDist}  ${(touchCssBuf.byteLength / 1024).toFixed(1)} KB (gzip ${(touchCssGz.byteLength / 1024).toFixed(1)} KB)`
  );
  console.log(`[build-prod]   Game HTML entry -> ${jsSrc}${assetBase ? ' (+origin fallback)' : ''}`);
  for (const f of adminJsFiles) {
    console.log(
      `[build-prod]   dist/${f.rel}  ${(f.raw / 1024).toFixed(1)} KB (gzip ${(f.gz / 1024).toFixed(1)} KB)`
    );
  }
  console.log(
    `[build-prod]   dist/admin/${adminCssRel}  ${(adminCssBuf.byteLength / 1024).toFixed(1)} KB (gzip ${(adminCssGz.byteLength / 1024).toFixed(1)} KB)`
  );
  console.log(`[build-prod]   Admin HTML entry -> ${adminJsSrc} (origin-only)`);
  console.log(`[build-prod]   ES2020 Compat Check: PASSED (${checkedJsCount} JS bundles, 0 Object.hasOwn, 0 array .at())`);
  console.log(
    `[build-prod]   Precompressed Sidecars: ${precomp.count}x .gz + ${precomp.count}x .br (${(precomp.totalRaw / 1024).toFixed(1)} KB raw -> ${(precomp.totalGz / 1024).toFixed(1)} KB gz / ${(precomp.totalBr / 1024).toFixed(1)} KB br)`
  );
}

buildProd().catch((err) => {
  console.error('[build-prod] Failed:', err.message || err);
  process.exit(1);
});
