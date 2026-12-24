#!/usr/bin/env node
/**
 * 网上柳州 · 车库全量载具棚拍缩略图离线烘焙脚本（scripts/bake-garage-thumbs.mjs）
 *
 * 用法：
 *   node scripts/bake-garage-thumbs.mjs
 *   node scripts/bake-garage-thumbs.mjs --url=http://127.0.0.1:4173
 *
 * 功能：
 * - 启动本地静态服务器并用无头 Chromium 加载应用（?autostart=1&unlockall=1&quality=high）；
 * - 复用正式的 GarageThumbnailStudio 对 VEHICLE_CATALOG 全量载具（原厂未改装态）逐一离屏棚拍 640×360 高清图；
 * - 输出至 public/textures/garage/<id>.webp，供车库零延迟秒开及 COS CDN 分发。
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_DIR = path.resolve(__dirname, '..');
const OUT_DIR = path.join(PROJECT_DIR, 'public', 'textures', 'garage');

const EXTERNAL_URL =
  process.argv.find((a) => a.startsWith('--url='))?.slice('--url='.length) || '';
const QUALITY = Number(
  process.argv.find((a) => a.startsWith('--quality='))?.slice('--quality='.length) || 0.92
);

function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

function startLocalServer(port, dataDir) {
  return new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, [path.join(PROJECT_DIR, 'server.mjs')], {
      cwd: PROJECT_DIR,
      env: {
        PATH: process.env.PATH,
        DATA_DIR: dataDir,
        PORT: String(port),
        HOST: '127.0.0.1',
        NODE_ENV: 'development',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let started = false;
    const timeout = setTimeout(() => {
      if (!started) {
        proc.kill('SIGTERM');
        reject(new Error('Local server failed to start within 15s'));
      }
    }, 15000);

    const onChunk = (buf) => {
      const txt = buf.toString();
      if (!started && (txt.includes('http://') || txt.includes(String(port)) || txt.includes('listening'))) {
        started = true;
        clearTimeout(timeout);
        resolve(proc);
      }
    };
    proc.stdout.on('data', onChunk);
    proc.stderr.on('data', onChunk);
    proc.on('exit', (code) => {
      if (!started) {
        clearTimeout(timeout);
        reject(new Error(`Server exited early with code ${code}`));
      }
    });
  });
}

async function resolveChromePath() {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  for (const p of candidates) {
    try {
      await fs.access(p);
      return p;
    } catch {
      // continue
    }
  }
  return undefined;
}

async function main() {
  const { chromium } = require('playwright-core');
  let serverProc = null;
  let dataDir = null;
  let browser = null;

  await fs.mkdir(OUT_DIR, { recursive: true });

  try {
    let baseUrl = EXTERNAL_URL;
    if (!baseUrl) {
      const port = await findFreePort();
      dataDir = await fs.mkdtemp(path.join(tmpdir(), 'garage-thumbs-'));
      serverProc = await startLocalServer(port, dataDir);
      baseUrl = `http://127.0.0.1:${port}`;
    }

    const executablePath = await resolveChromePath();
    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: ['--ignore-gpu-blocklist', '--no-sandbox'],
    });

    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error' && /WebGL|shader/i.test(msg.text())) errors.push(msg.text());
    });

    const url = `${baseUrl.replace(/\/$/, '')}/?autostart=1&unlockall=1&quality=high`;
    console.log(`[bake-garage-thumbs] Loading ${url} ...`);
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });

    await page.waitForFunction(
      () => Boolean(window.__MAP_STUDIO__?.engine?.renderer && window.__MAP_STUDIO__?.player?.getVehiclePreviewSource),
      undefined,
      { timeout: 120000 }
    );

    // 等待引擎材质与贴图就绪
    await page.evaluate(async () => {
      if (typeof window.__MAP_STUDIO__?.whenTexturesReady === 'function') {
        await Promise.race([
          window.__MAP_STUDIO__.whenTexturesReady(),
          new Promise((r) => setTimeout(r, 4000)),
        ]);
      }
    });

    const results = await page.evaluate(async ({ quality }) => {
      const M = window.__MAP_STUDIO__;
      const { VEHICLE_CATALOG } = await import('/src/player/VehicleRegistry.js');
      const { createGarageThumbnailStudio } = await import('/src/ui/GarageThumbnailStudio.js');

      const studio = createGarageThumbnailStudio({
        renderer: M.engine.renderer,
        samples: 4,
        materials: M.engine.materials,
      });

      const defaultNinebotMods = {
        paint: 'cloud_white',
        underglow: 'none',
        windscreen: false,
        spoiler: false,
        speedUnlock: false,
      };

      const out = [];
      try {
        for (const v of VEHICLE_CATALOG) {
          const src = M.player.getVehiclePreviewSource(v.id) || null;
          const opts = {
            forceLive: true,
            mimeType: 'image/webp',
            quality,
            ...(v.id === 'ninebot' ? { mods: defaultNinebotMods } : {}),
          };
          const dataUrl = studio.renderThumbnail(v.id, src, opts);
          out.push({ id: v.id, name: v.name, dataUrl });
        }
      } finally {
        studio.dispose();
      }
      return out;
    }, { quality: QUALITY });

    if (errors.length) throw new Error(errors.join('\n'));
    let written = 0;
    let totalBytes = 0;
    const failed = [];

    for (const item of results) {
      if (!item.dataUrl || !item.dataUrl.startsWith('data:image/')) {
        failed.push(item.id);
        continue;
      }
      const commaIdx = item.dataUrl.indexOf(',');
      const header = item.dataUrl.slice(0, commaIdx);
      const b64 = item.dataUrl.slice(commaIdx + 1);
      const buf = Buffer.from(b64, 'base64');
      if (buf.length < 512) {
        failed.push(`${item.id}(tiny:${buf.length}B)`);
        continue;
      }
      if (!header.includes('image/webp')) {
        console.warn(`[bake-garage-thumbs] warning: ${item.id} encoded as ${header}`);
      }
      const outPath = path.join(OUT_DIR, `${item.id}.webp`);
      await fs.writeFile(outPath, buf);
      written += 1;
      totalBytes += buf.length;
      console.log(`  [OK] ${item.id.padEnd(16)} ${(buf.length / 1024).toFixed(1).padStart(6)} KB  (${item.name})`);
    }

    console.log(
      `\n[bake-garage-thumbs] Baked ${written}/${results.length} thumbnails (${(totalBytes / 1024).toFixed(1)} KB total) -> ${path.relative(PROJECT_DIR, OUT_DIR)}`
    );
    if (failed.length > 0) {
      console.error(`[bake-garage-thumbs] Failed (${failed.length}):`, failed.join(', '));
      process.exitCode = 1;
    }
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (serverProc && serverProc.exitCode === null && serverProc.signalCode === null) {
      const stopped = once(serverProc, 'exit');
      serverProc.kill('SIGTERM');
      await stopped;
    }
    if (dataDir) await fs.rm(dataDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('[bake-garage-thumbs] Fatal error:', err);
  process.exit(1);
});
