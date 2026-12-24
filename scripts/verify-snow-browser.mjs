// Optional real-browser exercise, in addition to the fast npm run verify:snow suite.
// Run after a local production build. Two isolated residents and one isolated operator.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { withLocalServer } from './lib/localFixture.mjs';
import { routeLocalAssets } from './lib/routeLocalAssets.mjs';
import { sampleWeather } from '../src/engine/weather/WeatherTimeline.js';
const path = process.env.VERIFY_ARTIFACTS;
if (path) await mkdir(path, { recursive: true });
const executablePath = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  chromium.executablePath(),
].find((p) => p && existsSync(p));
const timeout = 145000;
await withLocalServer(
  async ({ url, credential, invite, api }) => {
    const report = { samples: [], errors: [] };
    const browser = await chromium.launch({
      executablePath,
      headless: true,
      args: [
        '--ignore-gpu-blocklist',
        '--disable-background-timer-throttling',
        '--disable-renderer-backgrounding',
        '--disable-backgrounding-occluded-windows',
      ],
    });
    async function page(width, height) {
      const p = await browser.newPage({ viewport: { width, height } });
      await routeLocalAssets(p, url);
      p.on('pageerror', (e) => report.errors.push(e.message));
      p.on('console', (e) => {
        if (e.type() === 'error' || /GL_INVALID|Shader Error/.test(e.text()))
          report.errors.push(e.text().slice(0, 480));
      });
      return p;
    }
    async function joinGame(tier, name) {
      const auth = await api('/api/auth/register', null, {
        username: 'snow_' + tier,
        password: credential,
        inviteCode: invite,
      });
      assert.ok(auth.token);
      const saved = await api('/api/profile/save', auth, {
        baseRevision: auth.saveRevision,
        profile: {
          ...auth.profile,
          name,
          initialized: true,
          hasExitedApartment: true,
          gender: 'female',
        },
      });
      assert.ok(saved.ok);
      const p = await page(1080, 650);
      await p.addInitScript((token) => localStorage.setItem('lz_auth_token_v1', token), auth.token);
      await p.goto(url + '/?autostart=1&quality=' + tier, { waitUntil: 'domcontentloaded' });
      await p.waitForFunction(() => window.__MAP_STUDIO__?.ready && window.__LZ_MP__?.connected, null, {
        timeout,
      });
      await p.evaluate(() => {
        window.M = window.__MAP_STUDIO__;
        window.mp = window.__LZ_MP__;
        window.packets = [];
        mp.onWorldEnv((e) =>
          window.packets.push({ rev: e.weatherLine?.rev, at: e.serverTimeMs, source: e.changedBy || 'heartbeat' })
        );
      });
      console.log('joined', tier);
      return p;
    }
    async function measure(pages, label, env) {
      const sample = await Promise.all(
        pages.map((p) =>
          p.evaluate(() => {
            const s = M.worldClock.getConditions(),
              stat = M.snowSystem.stats;
            return {
              tier: stat.tier,
              id: s.id,
              age: s.age,
              time: s.time * 1000,
              rev: M.worldClock.getWeatherRevision(),
              cover: [...s.snowCover],
              wind: [s.windX, s.windZ],
              intensity: s.snowIntensity,
              lock: M.worldClock.isWeatherLocked(),
              instances: stat.flakes,
              draws: stat.draws,
              grip: M.worldClock.getWeather().gripMultiplier,
            };
          })
        )
      );
      let maxError = 0;
      for (const s of sample) {
        assert.equal(s.rev, env.weatherLine.rev);
        assert.equal(s.id, env.weatherId);
        assert.equal(s.lock, env.weatherLocked);
        assert.equal(s.grip, 1);
        const ref = sampleWeather(env.weatherLine, s.time);
        maxError = Math.max(maxError, ...s.cover.map((x, i) => Math.abs(x - ref.snowCover[i])));
        assert.ok(Math.abs(ref.windX - s.wind[0]) < 0.001 && Math.abs(ref.windZ - s.wind[1]) < 0.001);
      }
      const diff = Math.max(...sample[0].cover.map((x, i) => Math.abs(x - sample[1].cover[i])));
      const skewMs = Math.abs(sample[0].time - sample[1].time);
      report.samples.push({ label, sample, maxError, diff, skewMs });
      console.log(
        label,
        'cover delta',
        diff,
        'time skew',
        skewMs,
        'ms',
        sample.map((s) => [s.tier, s.instances, s.draws])
      );
      assert.ok(maxError < 0.0001 && diff < 0.01);
      return sample;
    }
    const admin = await page(1440, 1050);
    async function take(el, name) {
      if (path) await el.screenshot({ path: join(path, name + '.png') });
    }
    async function send(selector) {
      const pending = admin.waitForResponse(
        (r) => r.url().endsWith('/api/admin/world/env') && r.request().method() === 'PUT'
      );
      await admin.click(selector);
      const response = await pending;
      const result = await response.json();
      assert.equal(response.status(), 200, JSON.stringify(result));
      assert.ok(result.worldEnv.weatherLine);
      return result.worldEnv;
    }
    try {
      await admin.goto(url + '/admin');
      await admin.fill('[data-login-form] input[name="username"]', 'qa_flags');
      await admin.fill('[data-login-form] input[name="password"]', credential);
      await admin.click('[data-login-btn]');
      await admin.click('[data-sidebar-nav] [data-nav="world"]');
      await admin.waitForSelector('[data-weather-panel] [data-weather]');
      assert.equal(await admin.locator('[data-weather-panel] [data-weather]').count(), 9);
      const A = await joinGame('balanced', '雪桥甲');
      await admin.click('[data-weather="heavy_snow"]');
      await admin.locator('[data-wd-wlock] + span').click();
      await admin.click('[data-advanced] summary');
      await admin.fill('[data-speed]', '2.25');
      await admin.fill('[data-deg]', '115');
      const heavy = await send('[data-weather-apply]');
      assert.ok(heavy.weatherLocked);
      assert.equal(heavy.weatherLine.deg, 115);
      await A.waitForFunction(() => M.snowSystem.stats.flakes > 0, null, { timeout: 20000 });
      const B = await joinGame('mobile', '雪桥乙');
      const pages = [A, B];
      await B.waitForFunction(() => M.snowSystem.stats.flakes > 0, null, { timeout: 20000 });
      const joining = await measure(pages, 'late join', heavy);
      assert.equal(joining[0].tier, 'balanced');
      assert.equal(joining[1].tier, 'mobile');
      assert.ok(joining.every((x) => x.draws === 1));
      await A.waitForFunction(
        (rev) => packets.some((p) => p.rev === rev && p.source === 'heartbeat'),
        heavy.weatherLine.rev,
        { timeout: 40000 }
      );
      await admin.waitForTimeout(1300);
      await measure(pages, 'heartbeat', heavy);
      await take(admin.locator('[data-weather-panel]'), 'director');
      await admin.setViewportSize({ width: 390, height: 844 });
      await admin.waitForTimeout(320);
      await take(admin.locator('[data-weather-panel]'), 'director-mobile');
      await admin.setViewportSize({ width: 1440, height: 1050 });
      await B.evaluate(() => mp.disconnect());
      await admin.click('[data-weather="snowstorm"]');
      await admin.locator('[data-wd-wlock] + span').click();
      await admin.fill('[data-mins]', '2');
      const storm = await send('[data-weather-apply]');
      assert.equal(storm.weatherDurationMin, 2);
      await A.waitForFunction(() => M.worldClock.getConditions().id === 'snowstorm');
      await B.evaluate(() => mp.reconnect());
      await B.waitForFunction(() => mp.connected && M.worldClock.getConditions().id === 'snowstorm', null, {
        timeout: 40000,
      });
      await admin.waitForTimeout(6400);
      await measure(pages, 'reconnected', storm);
      const stop = await send('[data-stop]');
      await admin.waitForTimeout(6400);
      const thaw = await measure(pages, 'melt', stop);
      assert.ok(thaw.every((x) => !x.instances && x.cover[1] > 0));
      await admin.click('[data-clear]');
      await admin.click('[data-cancel]');
      assert.equal(await A.evaluate(() => M.worldClock.getWeatherRevision()), stop.weatherLine.rev);
      await admin.click('[data-clear]');
      const clear = await send('[data-ok]');
      await admin.waitForTimeout(6300);
      const dry = await measure(pages, 'cleared', clear);
      assert.ok(dry.every((x) => x.cover.every((c) => c === 0) && !x.draws));

      // The local developer's preview must survive identical periodic snapshots, never
      // propagate to the other resident, and give way to a real instruction or reconnect.
      const readWeather = (p) =>
        p.evaluate(() => [M.worldClock.getWeather().id, M.worldClock.getWeatherRevision()]);
      const globalDry = [clear.weatherId, clear.weatherLine.rev];
      await A.evaluate(async () => {
        await M.openDevMode('world');
      });
      await A.click('[data-weather-btns] [data-weather="light_snow"]');
      assert.deepEqual(await readWeather(A), ['light_snow', null]);
      const cursor = await A.evaluate(() => packets.length);
      await A.waitForFunction(
        ([n, rev]) => packets.slice(n).some((x) => x.rev === rev && x.source === 'heartbeat'),
        [cursor, clear.weatherLine.rev],
        { timeout: 40000 }
      );
      const preview = (report.preview = { local: await readWeather(A), peer: await readWeather(B) });
      assert.deepEqual(preview.local, ['light_snow', null]);
      assert.deepEqual(preview.peer, globalDry);
      await A.click('[data-act="world-unlock-env"]');
      preview.unlocked = await readWeather(A);
      assert.deepEqual(preview.unlocked, globalDry);
      await A.click('[data-weather-btns] [data-weather="heavy_snow"]');
      await A.evaluate(() => M.closeDevMode());
      assert.deepEqual(await readWeather(A), ['heavy_snow', null]);
      await B.evaluate(() => {
        M.setWeather('heavy_rain', { lock: true, immediate: true });
        mp.disconnect();
      });
      await B.evaluate(() => mp.reconnect());
      await B.waitForFunction((rev) => mp.connected && M.worldClock.getWeatherRevision() === rev, globalDry[1], {
        timeout: 40000,
      });
      preview.reconnected = await readWeather(B);
      assert.deepEqual(preview.reconnected, globalDry);
      await admin.click('[data-weather="light_snow"]');
      const next = await send('[data-weather-apply]');
      assert.ok(next.weatherLine.rev > globalDry[1]);
      await Promise.all(
        pages.map((p) =>
          p.waitForFunction((rev) => M.worldClock.getWeatherRevision() === rev, next.weatherLine.rev)
        )
      );
      preview.overridden = await Promise.all(pages.map(readWeather));
      for (const w of preview.overridden) assert.deepEqual(w, ['light_snow', next.weatherLine.rev]);
      console.log('[PASS] 本地锁定跨心跳、另一端隔离、解除锁定、重连与管理员接管');
      assert.deepEqual(report.errors, []);
      console.log('[PASS] 控制面板、双画质、心跳、重连、融雪和清雪');
    } catch (error) {
      if (path) await take(admin, 'last');
      console.log(report.errors.slice(0, 4));
      throw error;
    } finally {
      if (path) await writeFile(join(path, 'weather-sync.json'), JSON.stringify(report, null, 2));
      await browser.close();
    }
  },
  { withOps: true }
);
