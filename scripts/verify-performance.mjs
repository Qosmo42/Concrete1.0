// 生产包、独立 Chromium 上下文、临时数据库，外部静态资源映射回本机。
// 从注册点击到可输入角色名。桌面独立浏览器进程冷启 3 次，逐次验收并报告中位数，触屏模拟连续观测 60 秒。
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { STARTING_COINS } from '../src/game/EconomyCatalog.js';
import { withLocalServer } from './lib/localFixture.mjs';
import { routeLocalAssets } from './lib/routeLocalAssets.mjs';
import { playJourney } from './lib/playJourney.mjs';

const executablePath = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  chromium.executablePath(),
].find((p) => p && existsSync(p));
assert.ok(executablePath, '需要 Chrome 或 CHROME_PATH');
const artifacts = process.env.VERIFY_ARTIFACTS;
const smoke = process.argv.includes('--smoke');
const attempts = smoke ? 1 : 3;
const result = { smoke, desktop: [], errors: [], checks: [] };
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
function check(name, passed, data) {
  console.log(passed ? '[通过]' : '[失败]', name, JSON.stringify(data) ?? '');
  result.checks.push({ name, passed: !!passed });
  assert.ok(passed, name);
}
async function persist() {
  if (artifacts) await writeFile(join(artifacts, 'performance.json'), JSON.stringify(result, null, 2));
}

async function coldStart(fixture, browser, mobile, index) {
  const { url, credential, invite, buildVersion } = fixture;
  const opts = mobile
    ? {
        viewport: { width: 844, height: 390 },
        deviceScaleFactor: 3,
        hasTouch: true,
        isMobile: true,
        userAgent:
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1',
      }
    : { viewport: { width: 1366, height: 800 } };
  const page = await browser.newPage(opts);
  const platform = mobile ? 'mobile' : 'desktop';
  const username = platform + 'river' + index;
  const shot = async (name) => {
    if (artifacts)
      await page.screenshot({ path: join(artifacts, platform + '-' + name + '.png'), scale: 'css', timeout: 15000 });
  };
  try {
    await page.addInitScript(() => {
      performance.setResourceTimingBufferSize(1000);
      window._qaLong = [];
      new PerformanceObserver((list) =>
        list.getEntries().forEach((e) => window._qaLong.push([e.startTime, e.duration]))
      ).observe({ type: 'longtask', buffered: true });
    });
    page.on('pageerror', (e) => result.errors.push(e.message.slice(0, 250)));
    page.on('console', (m) => {
      if (m.type() === 'error' || /WebGL.*(?:ERROR|CONTEXT_LOST)|GL_INVALID/i.test(m.text()))
        result.errors.push(m.text().slice(0, 250));
    });
    const requests = { geometry: 0, districts: 0 };
    await routeLocalAssets(page, url, (path) => {
      if (path === '/public/data/geometry.json') requests.geometry++;
      if (path === '/public/data/urban-districts.json') requests.districts++;
    });
    await page.goto(url + '/?quality=' + (mobile ? 'low' : 'high'), { waitUntil: 'domcontentloaded' });
    const press = async (selector) => (mobile ? page.tap(selector) : page.click(selector));
    await page.waitForSelector('[data-action="enter"]');
    const idleRequests = requests.geometry + requests.districts;
    const enterAt = await page.evaluate(() => performance.now());
    await press('[data-action="enter"]');
    await press('[data-am-tab="register"]');
    await page.waitForFunction(() => document.activeElement?.id === 'am-reg-user');
    for (const [field, value] of Object.entries({ user: username, pass: credential, pass2: credential, invite }))
      await page.fill('[data-am-reg-' + field + ']', value);
    assert.equal(await page.inputValue('[data-am-reg-user]'), username);
    const begin = await page.evaluate(() => performance.now());
    await press('[data-am-submit]:visible');
    await page.waitForFunction(() => window.__MAP_STUDIO__?.ready, null, { timeout: 120000 });
    await page.waitForFunction(() => {
      const input = document.querySelector('#reg-name');
      if (!input || input.disabled || input.readOnly || document.getElementById('loading')) return false;
      const box = input.getBoundingClientRect();
      return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === input;
    });
    const sample = await page.evaluate((begin) => {
      const M = window.__MAP_STUDIO__,
        renderer = M.engine.renderer;
      const resources = performance.getEntriesByType('resource');
      const dataEnd = (name) => resources.find((r) => new URL(r.name).pathname === '/public/data/' + name)?.responseEnd;
      const maps = resources.filter((r) => new URL(r.name).pathname.includes('/liuzhou-city-map-base-'));
      return {
        downloads: {
          geometryEnd: dataEnd('geometry.json'),
          districtsEnd: dataEnd('urban-districts.json'),
          maps: maps.map((r) => ({ path: new URL(r.name).pathname, start: r.startTime, end: r.responseEnd })),
        },
        registerMs: Math.round(performance.now() - begin),
        pageMs: Math.round(performance.now()),
        hydration: M.worldHydrator.getStats(),
        workers: {
          roads: !!M.engine.scene.getObjectByName('RoadNetworkLayer')?.userData.builtInWorker,
          buildings: !!M.engine.scene.getObjectByName('ProceduralBuildingsLayer')?.userData.builtInWorker,
        },
        buildVersion: window.__LZ_BUILD_VERSION__,
        tier: M.perfManager.getTier(),
        dpr: renderer.getPixelRatio(),
        resolution: [renderer.domElement.width, renderer.domElement.height],
        timings: window.__LZ_BOOT_TIMINGS__,
        longTasks: window._qaLong,
      };
    }, begin);
    sample.enterMs = Math.round(sample.pageMs - enterAt);
    sample.requests = requests;
    check(platform + ' 首页不抢下载，地形与街区各请求一次',
      idleRequests === 0 && requests.geometry === 1 && requests.districts === 1, { idleRequests, ...requests });
    if (!mobile) {
      check('桌面首帧前装配校园与外围地标', !sample.hydration.deferred && sample.hydration.pending === 0, {
        hydrated: sample.hydration.hydrated, pending: sample.hydration.pending, workers: sample.workers,
      });
    }
    const urban = sample.timings.phases.find((p) => p.pct === 76);
    assert.ok(urban && Number.isFinite(urban.startMs) && urban.ms > 0);
    sample.urbanTaskMs = Math.round(
      Math.max(
        0,
        ...sample.longTasks.map(([at, ms]) => Math.min(at + ms, urban.startMs + urban.ms) - Math.max(at, urban.startMs))
      )
    );
    sample.longestTaskMs = Math.round(Math.max(0, ...sample.longTasks.map((e) => e[1])));
    if (mobile) result.mobile = sample;
    else result.desktop.push(sample);
    console.log(
      platform,
      index,
      '注册至命名',
      sample.registerMs,
      'ms，3D 启动',
      sample.timings.totalMs,
      'ms，功能区最长阻塞',
      sample.urbanTaskMs,
      'ms'
    );
    const [w, h] = sample.resolution;
    check(
      platform + ' 生产构建、实际档位和渲染分辨率',
      sample.buildVersion === buildVersion &&
        sample.tier === (mobile ? 'mobile' : 'high') &&
        sample.dpr > 0 &&
        sample.dpr <= (mobile ? 2 : 1) &&
        Math.abs(w - opts.viewport.width * sample.dpr) < 2 &&
        Math.abs(h - opts.viewport.height * sample.dpr) < 2,
      [sample.buildVersion, sample.tier, sample.dpr, w, h]
    );
    const { geometryEnd, districtsEnd, maps } = sample.downloads;
    const mapWidth = mobile ? 2048 : 4096;
    check(
      platform + ' 先收齐地形与城区数据，再下载一次对应画质的二维底图',
      geometryEnd > 0 &&
        districtsEnd > 0 &&
        maps.length === 1 &&
        maps[0].path.endsWith('liuzhou-city-map-base-' + mapWidth + '.webp') &&
        maps[0].start >= Math.max(geometryEnd, districtsEnd) &&
        maps[0].end > maps[0].start,
      sample.downloads
    );
    check(
      platform + ' 城市功能区单次主线程阻塞 < 500 ms',
      sample.longestTaskMs > 0 && sample.urbanTaskMs < 500,
      sample.urbanTaskMs
    );
    if (mobile || index === attempts) {
      check(platform + ' 新账号默认隐藏商户与券包', await page.evaluate(() => {
        const m = window.__MAP_STUDIO__;
        return !m.opsManager.isFeatureEnabled('o2o_coupons') && !m.o2oMerchants.getMerchants().length &&
          !document.querySelector('#lz-o2o-coupons-modal, [data-wmap-cat="o2o"]:not([hidden]), [data-m="o2oCoupons"]:not([hidden])');
      }));
      // 仅在隔离服显式开启，保留领券、扣币、核销与跨会话测试。
      await fixture.setO2O(true);
      await page.waitForFunction(() => window.__MAP_STUDIO__.o2oMerchants.getMerchantById('lobby'), null, { timeout: 8000 });
      const journey = await playJourney({
        page,
        press,
        shot,
        mobile,
        username,
        fixture,
        check,
        initial: STARTING_COINS,
        duration: mobile && !smoke ? 60000 : 8000,
      });
      await fixture.setO2O(false);
      sample.journey = journey;
      const { frames } = journey;
      check(
        platform + ' 马鞍山夜景远景绘制次数',
        frames.medianCalls > 0 && frames.medianCalls < (mobile ? 1600 : 3000),
        frames
      );
      if (mobile) check('触屏模拟夜景 P95 帧间隔不超过两帧（60 Hz）', frames.p95 <= 33.4, frames.p95);
    }
    check(platform + ' 无脚本或渲染错误', !result.errors.length, result.errors);
  } catch (err) {
    await shot('failure').catch(() => {});
    throw err;
  } finally {
    await page.close();
    await persist();
  }
}

if (artifacts) await mkdir(artifacts, { recursive: true });
await withLocalServer(async (fixture) => {
  async function runColdStart(mobile, index) {
    const browser = await chromium.launch({ executablePath, headless: true, args: ['--ignore-gpu-blocklist'] });
    try {
      result.chrome = browser.version();
      await coldStart(fixture, browser, mobile, index);
    } finally {
      await browser.close();
    }
  }
  try {
    for (let i = 1; i <= attempts; i++) await runColdStart(false, i);
    result.registerMedianMs = median(result.desktop.map((s) => s.registerMs));
    result.engineMedianMs = median(result.desktop.map((s) => s.timings.totalMs));
    result.registerMaxMs = Math.max(...result.desktop.map((s) => s.registerMs));
    result.engineMaxMs = Math.max(...result.desktop.map((s) => s.timings.totalMs));
    result.pageMaxMs = Math.max(...result.desktop.map((s) => s.pageMs));
    await runColdStart(true, 1);
    check(
      '桌面注册到命名、3D 启动中位数均 ≤ 15 秒',
      result.registerMedianMs <= 15000 && result.engineMedianMs <= 15000,
      [result.registerMedianMs, result.engineMedianMs]
    );
    check(
      '桌面每次冷启动从打开页面到命名框实际可点击均 ≤ 15 秒',
      Math.max(result.pageMaxMs, result.registerMaxMs, result.engineMaxMs) <= 15000,
      { pageMaxMs: result.pageMaxMs, registerMaxMs: result.registerMaxMs, engineMaxMs: result.engineMaxMs }
    );
    const total = result.checks.length;
    console.log('Performance and journey checks: ' + total + '/' + total + ' passed' + (smoke ? ' (smoke)' : ''));
  } finally {
    await persist();
  }
}, { withOps: true });
