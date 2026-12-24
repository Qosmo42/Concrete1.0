// npm run build 后运行 node scripts/measure-driving.mjs [--snow] [--mobile] [--short]。
// 隔离服生成居民，用真实按键在文惠桥反复行驶。默认覆盖启动后约两分钟的首轮大回收。
// 同时报告上车阶段和未剔除任何一帧的连续驾驶阶段，不用此脚本修改线上角色或天气。
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { withLocalServer } from './lib/localFixture.mjs';
import { routeLocalAssets } from './lib/routeLocalAssets.mjs';

const mobile = process.argv.includes('--mobile');
const snow = process.argv.includes('--snow');
const duration = process.argv.includes('--short') ? 15000 : 145000;
const out = process.env.VERIFY_ARTIFACTS;
const executablePath = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  chromium.executablePath(),
].find(p => p && existsSync(p));
assert.ok(executablePath, '需要 Chrome 或 CHROME_PATH');

function summary(frames) {
  assert.ok(frames.length, '没有采到驾驶帧');
  const times = frames.map(f => f.ms).sort((a, b) => a - b);
  const elapsed = times.reduce((sum, v) => sum + v, 0);
  return {
    frames: times.length,
    fps: +(1000 * times.length / elapsed).toFixed(1),
    p95: times[Math.floor(times.length * 0.95)],
    p99: times[Math.floor(times.length * 0.99)],
    max: times[times.length - 1],
    over100: times.filter(ms => ms >= 100).length,
  };
}

await withLocalServer(async ({ url, api, credential, invite, buildVersion }) => {
  const actor = await api('/api/auth/register', null, { username: 'riverdrive', password: credential, inviteCode: invite });
  assert.ok(actor.token && actor.user?.id);
  const saved = await api('/api/profile/save', actor, {
    baseRevision: actor.saveRevision,
    profile: { ...actor.profile, name: '柳江兜风', initialized: true, hasExitedApartment: true },
  });
  assert.ok(saved.ok && !saved.clamped);
  const browser = await chromium.launch({
    executablePath, headless: true, args: ['--ignore-gpu-blocklist', '--enable-precise-memory-info'],
  });
  const report = { buildVersion, chrome: browser.version(), mobile, snow, duration, errors: [] };
  try {
    const page = await browser.newPage(mobile
      ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true }
      : { viewport: { width: 1366, height: 800 } });
    page.on('pageerror', e => report.errors.push(e.message));
    page.on('console', m => {
      if (m.type() === 'error' || /GL_INVALID|CONTEXT_LOST|Shader Error/i.test(m.text())) {
        report.errors.push(m.text().slice(0, 300));
      }
    });
    await routeLocalAssets(page, url);
    await page.addInitScript(({ url, token }) => {
      if (location.origin === url) localStorage.setItem('lz_auth_token_v1', token);
    }, { url, token: actor.token });
    await page.goto(url + '/?autostart=1&quality=' + (mobile ? 'low' : 'high'), { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(id => {
      const m = window.__MAP_STUDIO__;
      return m?.ready && !document.getElementById('loading') && m.multiplayer?.getSelf()?.userId === id;
    }, actor.user.id, { timeout: 100000 });
    report.start = await page.evaluate(({ snow }) => {
      const m = window.__MAP_STUDIO__, p = m.player;
      const setupAt = performance.now();
      const log = window.__driveCapture = { frames: [], positions: [], begin: 0, distance: 0 };
      let prev = 0, lastPos = 0, prevX, prevZ;
      const tick = t => {
        if (!prev) log.firstCallbackAt = performance.now();
        const { x, z } = p.position;
        if (prev) {
          const ms = +(t - prev).toFixed(1);
          const frame = { at: Math.round(prev), ms };
          if (ms >= 66) {
            frame.work = Math.round(m.engine._lastTotalWorkMs);
            frame.heapMiB = Math.round((performance.memory?.usedJSHeapSize || 0) / 1048576);
            frame.pending = m.worldHydrator.getStats().pending;
          }
          log.frames.push(frame);
          if (prev >= log.begin && log.begin) log.distance += Math.hypot(x - prevX, z - prevZ);
        }
        if (t - lastPos >= 500) {
          log.positions.push([Math.round(t), +x.toFixed(1), +z.toFixed(1), p.activeVehicle,
            m.worldClock.getWeather().id, m.perfManager.getTier()]);
          lastPos = t;
        }
        prev = t;
        prevX = x;
        prevZ = z;
        if (!log.done) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      const x = 171.5, z = 517, y = m.collision.sampleWalkableY(x, z, 5.7).y;
      const yaw = Math.atan2(-104.07, -446.33);
      m.setWeather(snow ? 'snowstorm' : 'clear', { immediate: true, lock: true, elapsedSec: 420 });
      const beforeTeleport = performance.now();
      const pendingBefore = m.worldHydrator.getStats().pendingKeys;
      p.teleport(x, z, y, { yaw, exact: true, silent: true });
      // 仅在这个一次性本机角色上试驾。车辆碰撞、地面采样与游戏更新循环照常运行。
      const at = performance.now();
      if (!p.enterVehicle('r34', { silent: true, bypassUnlock: true })) throw new Error('未能上车');
      const mountMs = +(performance.now() - at).toFixed(1);
      Object.assign(p.carState, { x, y, z, heading: yaw, speed: 0 });
      return {
        setupAt, at, mountMs,
        beforeTeleportMs: +(beforeTeleport - setupAt).toFixed(1),
        teleportMs: +(at - beforeTeleport).toFixed(1),
        pendingBefore, pendingAfter: m.worldHydrator.getStats().pendingKeys,
        version: window.__LZ_BUILD_VERSION__, quality: m.perfManager.getTier(),
      };
    }, { snow });
    assert.equal(report.start.version, buildVersion);
    const tip = page.locator('.fpt-cta:visible').first();
    if (await tip.waitFor({ state: 'visible', timeout: 3200 }).then(() => true, () => false)) await tip.click();
    await page.waitForTimeout(650);
    await page.evaluate(() => { window.__driveCapture.begin = performance.now(); });
    const start = Date.now();
    for (let reverse = false; Date.now() - start < duration; reverse = !reverse) {
      const key = reverse ? 'KeyS' : 'KeyW';
      await page.keyboard.down(key);
      try {
        await page.waitForFunction(reverse => {
          const z = window.__MAP_STUDIO__.player.position.z;
          return reverse ? z > 485 : z < 362;
        }, reverse, { timeout: Math.max(1, Math.min(duration - (Date.now() - start), reverse ? 23800 : 13000)) })
          .catch(err => { if (err.name !== 'TimeoutError') throw err; });
      } finally {
        await page.keyboard.up(key);
      }
    }
    const log = await page.evaluate(() => {
      const log = window.__driveCapture;
      log.done = true;
      return log;
    });
    report.start.setupToCallbackMs = +(log.firstCallbackAt - report.start.setupAt).toFixed(1);
    console.log('起点布置至首个帧回调', report.start.setupToCallbackMs, 'ms，其中传送', report.start.teleportMs,
      'ms，上车', report.start.mountMs, 'ms');
    report.metres = Math.round(log.distance);
    report.mount = summary(log.frames.filter(f => f.at < log.begin));
    report.drive = summary(log.frames.filter(f => f.at >= log.begin));
    report.stalls = log.frames.filter(f => f.ms >= 100);
    report.positions = log.positions;
    console.table({ mount: report.mount, drive: report.drive });
    console.log('路程', report.metres, '米，100ms 以上间隔', report.stalls.length);
    if (out) {
      await mkdir(out, { recursive: true });
      await page.screenshot({ path: join(out, 'drive.png'), scale: 'css' });
    }
    assert.deepEqual(report.errors, []);
    assert.ok(report.metres > duration / 250, '车辆未持续移动');
    const driving = log.positions.filter(row => row[0] >= log.begin);
    assert.ok(driving.length && driving.every(row => row[3] === 'r34'), '行驶中丢失车辆');
    assert.ok(driving.every(row => row[4] === (snow ? 'snowstorm' : 'clear')), '测试期间天气变化');
  } finally {
    await browser.close();
    if (out) {
      await mkdir(out, { recursive: true });
      await writeFile(join(out, 'driving.json'), JSON.stringify(report, null, 2));
    }
  }
});
