import { checkSquare } from './checkSquare.mjs';
import { checkStreets } from './checkStreets.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { withLocalServer } from './localFixture.mjs';
import { useGroundScene } from './verificationTrace.mjs';
import { DISTRICTS, boatId } from '../../src/game/CityNotes.js';
import { NOTES_TARGETS } from '../../src/game/NotesWalk.js';
import { LD_KEYS } from '../../src/map/landmarks/liudong/LiudongPlan.js';

const executablePath = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  chromium.executablePath(),
].find((p) => p && existsSync(p));
const artifacts = process.env.VERIFY_ARTIFACTS;
const mobile = { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const pc = { viewport: { width: 1176, height: 708 } };
const visible = (page, selector) => page.locator(selector + ':visible').first();
const shot = async (page, name) => {
  if (artifacts) await page.screenshot({ path: join(artifacts, name + '.png'), scale: 'css' });
};
const waitFor = (page, check, value, timeout = 17000) => page.waitForFunction(check, value, { timeout });

async function resident({ api, credential, invite }, username, name, notes) {
  const actor = await api('/api/auth/register', null, { username, password: credential, inviteCode: invite });
  assert.ok(actor.token && actor.user?.id);
  const profile = { ...actor.profile, name, initialized: true, hasExitedApartment: true, cityNotes: notes };
  const saved = await api('/api/profile/save', actor, { baseRevision: actor.saveRevision, profile });
  assert.ok(saved.ok && !saved.clamped);
  return actor;
}

// 触屏来客在第八个真实瓦片传回时中断构建，之后仍要能进城、乘车和赴约。
// 仅注入这个本机页面。通用桌面档、另外的性能与启动检查都不受影响。
function interruptBuildings() {
  if (window.top !== window) return;
  const WorkerBase = window.Worker;
  const trace = (window.buildingTrace = { tiles: 0, stops: 0 });
  if (navigator.hardwareConcurrency < 4) Object.defineProperty(navigator, 'hardwareConcurrency', { value: 4 });
  if (navigator.deviceMemory < 4) Object.defineProperty(navigator, 'deviceMemory', { value: 4 });
  window.Worker = class extends WorkerBase {
    constructor(url, options) {
      super(url, options);
      if (options?.name !== 'liuzhou-buildings') return;
      this.addEventListener('message', (e) => {
        // 已在主线程事件队列中的包可能在 terminate 后到达。继续交给应用，检验取消标记能否挡住迟到的数据。
        if (trace.stops || !e.data?.tile || ++trace.tiles < 8) return;
        e.stopImmediatePropagation();
        this.dispatchEvent(new MessageEvent('messageerror'));
        if (trace.stops !== 1) throw new Error('接收消息失败后没有立即终止建筑任务');
      });
      const stop = this.terminate.bind(this);
      this.terminate = () => {
        trace.stops++;
        stop();
      };
    }
  };
}

async function checkStructures(a, b) {
  const capture = (page) =>
    page.evaluate(() => {
      const m = window.__MAP_STUDIO__;
      const group = m.engine.layers.get('ProceduralBuildingsLayer');
      const flags = group.userData;
      const tiles = group.children.filter((t) => t.userData.isBuildingTile);
      const physics = m.collision.getStats();
      const { uParkLawn, uParkExtent } = m.engine.materials.pbrUniforms;
      const { x: x0, y: z0, z: u, w: v } = uParkExtent.value;
      const { image } = uParkLawn.value;
      const ctx = image.getContext('2d');
      const grass = (x, z) =>
        ctx.getImageData(Math.round((x - x0) * u * image.width), Math.round((z - z0) * v * image.height), 1, 1).data[0];
      return {
        forest: {
          size: [image.width, image.height],
          grass: grass(-400, 1231),
          paved: [grass(-432, 1207), grass(-424, 1234), grass(-260, 1255), grass(-252.5, 1244.5), grass(-388, 1298)],
        },
        trace: window.buildingTrace,
        worker: !!flags.builtInWorker,
        mobile: flags.stats.mobileLite,
        count: flags.stats.renderedBuildings,
        ids: flags.stats.renderedBuildingIndexCount,
        physics: physics.buildingCount,
        synced: physics.syncedWithRenderedBuildings,
        expected: flags.stats.tileCount,
        tiles: tiles.map((t) => t.name).sort(),
      };
    });
  const [pc, mobile] = await Promise.all([capture(a), capture(b)]);
  assert.deepEqual(mobile.trace, { tiles: 8, stops: 1 });
  assert.equal(mobile.worker, false);
  assert.equal(mobile.mobile, true);
  for (const result of [pc, mobile]) {
    assert.ok(result.synced && result.physics > 0 && result.count > 0);
    assert.deepEqual(result.forest.size, result.mobile ? [752, 472] : [1504, 944]);
    assert.ok(result.forest.grass > 224, '马鞍山脚树下缺少草地');
    assert.ok(
      result.forest.paved.every((red) => red < 24),
      '马鞍山草地盖住园路或观光梯入口'
    );
    assert.equal(result.ids, result.count);
    assert.equal(result.tiles.length, result.expected);
    assert.equal(new Set(result.tiles).size, result.expected);
  }
  assert.equal(mobile.count, pc.count);
  assert.equal(mobile.physics, pc.physics);
  assert.deepEqual(mobile.tiles, pc.tiles);
  console.log('第八个建筑瓦片中断后完成重建，双端 ' + pc.count + ' 栋楼的总数、分区、碰撞楼数一致');
}

async function enter(browser, site, actor, touch, faults) {
  const page = await browser.newPage(touch ? mobile : pc);
  page.setDefaultTimeout(14500);
  page.on('pageerror', (err) => faults.push(err.message.slice(0, 180)));
  page.on('console', (line) => {
    if (line.type() === 'error') faults.push(line.text().slice(0, 180));
  });
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/api/o2o/')) faults.push('逛街时请求了商家');
    if (url.origin === site || ['data:', 'blob:'].includes(url.protocol)) return route.continue();
    if (!/^\/(public|dist)\//.test(url.pathname)) return route.abort();
    const response = await page.request.get(site + url.pathname + url.search);
    return route.fulfill({ response, headers: { ...response.headers(), 'access-control-allow-origin': '*' } });
  });
  if (touch) await page.addInitScript(interruptBuildings);
  await page.addInitScript(
    ([origin, token]) => {
      if (location.origin === origin) localStorage.setItem('lz_auth_token_v1', token);
    },
    [site, actor.token]
  );
  await page.goto(site + '/?autostart=1&quality=' + (touch ? 'mobile' : 'high'), {
    waitUntil: 'domcontentloaded',
    timeout: 60000,
  });
  await waitFor(page, () => window.__MAP_STUDIO__?.ready, null, 120000);
  await page.evaluate(useGroundScene);
  await waitFor(page, (id) => window.__MAP_STUDIO__.multiplayer.getSelf()?.userId === id, actor.user.id);
  await page.evaluate(() => {
    const m = window.__MAP_STUDIO__;
    m.setPlayMode(true);
    m.worldClock.setTimePaused(true);
  });
  return page;
}

// 除站台和亭子两个场景的初始位置外，不改角色位置，不注入网络事件。
async function placeAt(page, point, yaw) {
  await page.evaluate(
    ({ point: { x, y, z }, yaw }) => {
      const m = window.__MAP_STUDIO__;
      m.player.teleport(x, z, y, { exitIndoor: true, silent: true, yaw });
      m.obstacleGrid.warmAround(x, z, 120);
    },
    { point, yaw }
  );
}

async function invite(a, b) {
  await a.keyboard.press('KeyB');
  await visible(a, '[data-place=east]').click();
  await visible(a, '[data-invite]').click();
  await waitFor(a, () => {
    const img = document.querySelector('.mt-pic img');
    return img?.naturalWidth > 0 && img.src.endsWith('/walk/east.webp');
  });
  await visible(a, '[data-walk-peer]').waitFor();
  await shot(a, 'walk-pick');
  await visible(a, '[data-walk-peer]').click();
  await visible(a, '[data-walk-do=cancel]').waitFor();
  await visible(b, '[data-mp-friends-btn]').tap();
  await visible(b, '[data-walk-do=accept]').waitFor();
  await waitFor(b, () => {
    const el = document.querySelector('.fr-shell'),
      image = el?.querySelector('.mt-pic img');
    return el && getComputedStyle(el).opacity === '1' && image?.naturalWidth > 0;
  });
  await shot(b, 'walk-invite');
  await visible(b, '[data-walk-do=accept]').tap();
  await visible(a, '[data-walk-do=go]').click();
  await visible(b, '[data-walk-do=go]').tap();
  for (const p of [a, b]) await waitFor(p, () => /柳东专线/.test(window.__MAP_STUDIO__.hud.waypoint?.name));
  await placeAt(a, { x: -506.45, y: 7.6, z: 433.47 }, Math.atan2(-0.58, -1));
  await placeAt(b, { x: -507.68, y: 7.6, z: 433.61 }, Math.atan2(-0.58, -1));
  for (const p of [a, b])
    await waitFor(p, () => /柳东/.test(document.querySelector('#lz-interact-prompt:not([hidden])')?.textContent));
  await a.keyboard.press('KeyF');
  await visible(b, '[data-touch-btn=interact]').tap();
  for (const p of [a, b]) {
    await waitFor(p, () => window.__MAP_STUDIO__.player.position.x > 4000);
    await waitFor(p, () => window.__MAP_STUDIO__.hud.waypoint?.name === '柳东新区 · 声光广场');
  }
}

function faceKeyboard({ point, offset }) {
  const m = window.__MAP_STUDIO__,
    player = m.player;
  const turn = Math.atan2(point.x + offset - player.position.x, point.z - player.position.z) - player.lookYaw;
  player.applyTouchLookDelta(-Math.atan2(Math.sin(turn), Math.cos(turn)) / 0.0044, 0);

  // 读实际调度的基频。仅在播放琴键的同步调用期间拦截，保留原来的 Web Audio 播放。
  const tones = (window.__walkTones = []);
  const play = m.sound.playPlazaKey;
  m.sound.playPlazaKey = (key, gain) => {
    const set = AudioParam.prototype.setValueAtTime;
    let hz;
    AudioParam.prototype.setValueAtTime = function (value, ...args) {
      if (value >= 200 && !hz) hz = value;
      return set.call(this, value, ...args);
    };
    try {
      return play(key, gain);
    } finally {
      AudioParam.prototype.setValueAtTime = set;
      tones.push({ key, gain, hz });
    }
  };
}

async function playTogether(a, b) {
  await a.evaluate(faceKeyboard, { point: LD_KEYS, offset: -1.45 });
  await b.evaluate(faceKeyboard, { point: LD_KEYS, offset: 1.45 });
  const cdp = await b.context().newCDPSession(b);
  const box = await visible(b, '[data-touch-stick]').boundingBox();
  assert.ok(box);
  const stick = (type, d) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: d === null ? [] : [{ x: box.x + box.width / 2, y: box.y + box.height / 2 - d }],
    });
  const walk = async (p, touch) => {
    if (touch) {
      await stick('touchStart', 0);
      await p.waitForTimeout(72);
      await stick('touchMove', 37);
    } else await a.keyboard.down('KeyW');
    try {
      await waitFor(p, (z) => window.__MAP_STUDIO__.player.position.z <= z, LD_KEYS.z + 1.6, 25000);
    } finally {
      if (touch) await stick('touchEnd', null);
      else await a.keyboard.up('KeyW');
    }
  };
  try {
    await Promise.all([walk(a, false), walk(b, true)]);
  } finally {
    await cdp.detach();
  }
  for (const p of [a, b]) {
    await waitFor(p, () => {
      const m = window.__MAP_STUDIO__;
      return (
        m.progressStore.hasCityNote('duet') &&
        m.progressStore.hasCityNote('together') &&
        m.getWalkPiano().held === 24 &&
        !m.hud.waypoint
      );
    });
    const tones = await p.evaluate(() => window.__walkTones);
    for (const [key, f] of [
      [3, 392],
      [4, 440],
    ]) {
      const local = (p === a) === (key === 3);
      assert.ok(
        tones.some(
          (v) => v.key === key && Math.abs(v.hz - f) < 0.01 && (local ? v.gain === 1 : v.gain > 0 && v.gain < 0.6)
        ),
        '琴键不同步 ' + JSON.stringify(tones)
      );
    }
    await shot(p, p === a ? 'walk-duet' : 'walk-touch');
  }
}
async function wearTitles({ api }, a, b, owner, guest) {
  for (const [p, actor, index, label] of [
    [a, owner, 4, '柳江二重奏'],
    [b, guest, 5, '柳州好搭子'],
  ]) {
    if (p === a) await a.keyboard.press('KeyB');
    else await visible(b, '[data-act=lifestyle]').tap();
    const method = p === a ? 'click' : 'tap';
    await visible(p, '[data-section=awards]')[method]();
    await visible(p, '[data-wear="' + index + '"]')[method]();
    await waitFor(p, (t) => window.__MAP_STUDIO__.progressStore.getLevelMilestonesState().activeTitle === t, label);
    await p.keyboard.press('Escape');
    await p.evaluate(() => window.__MAP_STUDIO__.progressStore.flushCloudSave());
    const { profile } = await api('/api/auth/me', actor);
    assert.equal(profile.life.title, label);
    assert.equal(profile.coins, actor.profile.coins);
    for (const key of ['duet', 'together']) assert.ok(profile.cityNotes.includes(key));
    await waitFor(
      p === a ? b : a,
      (t) => window.__MAP_STUDIO__.remotePlayers.getPeers().some((v) => v.cosmetics?.journeyTitle === t),
      label
    );
  }
  await shot(b, 'walk-titles');
}

async function lastLetter(a, b) {
  const hill = NOTES_TARGETS[boatId('hill')];
  await placeAt(a, hill, Math.atan2(1, 0.154));
  await waitFor(a, () => /展开纸船/.test(document.querySelector('#lz-interact-prompt:not([hidden])')?.textContent));
  await visible(b, '[data-mp-friends-btn]').tap();
  // 等到门牌坐标刷新。若恰好取到朋友上一站的状态，用面板已有的刷新按钮。
  const upToDate = () => document.querySelector('.fr-peer-head')?.innerText.includes('凌云阁');
  if (!(await b.evaluate(upToDate))) {
    await b.waitForTimeout(1550);
    await visible(b, '[data-fr-refresh]').tap();
  }
  await waitFor(b, upToDate);
  await visible(b, '[data-fr-tp]').tap();
  await waitFor(
    b,
    (h) => {
      const { x, y, z } = window.__MAP_STUDIO__.player.position;
      return Math.abs(y - h.y) < 0.18 && Math.hypot(x - h.x, z - h.z) < 5.2;
    },
    hill
  );
  await a.keyboard.press('KeyF');
  await waitFor(a, () => window.__MAP_STUDIO__.progressStore.hasCityNote('hill-boat'));
  await visible(a, '.jn-next').waitFor();
  await shot(a, 'walk-letter');
  await a.keyboard.press('Escape');
  await a.evaluate(() => window.__MAP_STUDIO__.progressStore.flushCloudSave());
}

async function card(page, guest) {
  // 来客进门的位置随访客和同屋玩家变化。走到电脑和名片的交互范围相交处，
  // 原地转头先看电脑再看名片，确保较近的椅子不会抢走相框的提示。
  const aim = (where) => page.evaluate((where) => {
    const { player: p, playerApartment: apt } = window.__MAP_STUDIO__;
    const [x, , z] = Array.isArray(where) ? where : apt[where];
    const yaw = Math.atan2(x - p.position.x, z - p.position.z) - p.lookYaw;
    p.applyTouchLookDelta(-Math.atan2(Math.sin(yaw), Math.cos(yaw)) / 0.0044, 0);
  }, where);
  await aim([-52.19, 53.76, 351.18]);
  await page.keyboard.down('ControlLeft');
  try {
    await page.keyboard.down('KeyW');
    await waitFor(page, () => window.__MAP_STUDIO__.player.position.z >= 350.93);
  } finally {
    await page.keyboard.up('KeyW');
    await page.keyboard.up('ControlLeft');
  }
  await page.waitForTimeout(350);
  const prompt = (label) => waitFor(
    page,
    (s) => document.querySelector('#lz-interact-prompt:not([hidden])')?.textContent.includes(s),
    label
  );
  await aim('pcDeskFacePos');
  await prompt('创作者主机');
  await visible(page, '[data-touch-btn=interact]').tap();
  const ranking = visible(page, '.jn-from-desk [data-ranking]');
  await ranking.waitFor();
  const jobs = await page.evaluate(() => {
    const daily = window.__MAP_STUDIO__.progressStore.getDailyBounties();
    return {
      expected: daily.items.map((job) => job.id),
      shown: Array.from(document.querySelectorAll('.jn-from-desk [data-bounty]'), (item) => item.dataset.bounty),
    };
  });
  assert.ok(jobs.expected.length > 0);
  assert.deepEqual(jobs.shown, jobs.expected);
  await shot(page, guest ? 'guest-desk' : 'own-desk');
  await ranking.tap();
  const board = page.locator('#lz-leaderboard-modal');
  await board.waitFor({ state: 'visible' });
  await page.locator('#lz-lifestyle-hub-modal').waitFor({ state: 'hidden' });
  await visible(page, 'button[data-lb-close]').tap();
  await board.waitFor({ state: 'hidden' });
  await aim('cardInteractPos');
  await prompt(guest ? '房主名片' : '居民证');
  await shot(page, guest ? 'guest-wall' : 'own-wall');
  await visible(page, '[data-touch-btn=interact]').tap();
  const canvas = visible(page, '#lz-idcard-modal canvas');
  await canvas.waitFor();
  assert.equal(await page.locator('[data-idc-dl]').count(), guest ? 0 : 1);
  if (guest) assert.match(await canvas.getAttribute('aria-label'), /风里来信/);
  const frame = await canvas.boundingBox();
  assert.ok(frame && frame.y > 0 && frame.y + frame.height <= mobile.viewport.height);
  await shot(page, guest ? 'guest-plaque' : 'own-pass');
  await visible(page, '[data-idc-close]').tap();
  await page.locator('#lz-idcard-modal').waitFor({ state: 'detached' });
}

async function visit(a, b) {
  await a.evaluate(() => window.__MAP_STUDIO__.realEstate.teleportToHome('apt_1802'));
  await waitFor(a, () => window.__MAP_STUDIO__.engine.scene.getObjectByName('NineLetters')?.visible);
  await a.keyboard.press('KeyI');
  await visible(a, '[data-fr-invite-home]').click();
  await visible(a, '.is-self [data-fr-accept-home-invite]').waitFor();
  await visible(a, '.fr-close-btn').click();
  await visible(b, '[data-mp-friends-btn]').tap();
  // 从山顶传送开始计时。必须能在同一个私信面板中等到邀请按钮恢复，无需重开。
  const accept = visible(b, '[data-fr-accept-home-invite]:enabled');
  await accept.waitFor({ timeout: 28000 });
  await accept.tap();
  await waitFor(b, () => {
    const m = window.__MAP_STUDIO__;
    return !!m.realEstate.getVisitingSession() && m.engine.scene.getObjectByName('NineLetters')?.visible;
  });
  const [host, friend] = await Promise.all(
    [a, b].map((p) =>
      p.evaluate(() => {
        const m = window.__MAP_STUDIO__;
        return { home: m.realEstate.getActiveHomeKey(), x: m.player.position.x, z: m.player.position.z };
      })
    )
  );
  assert.ok(host.home && host.home === friend.home);
  assert.ok(Math.hypot(host.x - friend.x, host.z - friend.z) > 0.8);
  await card(b, true);
  await b.evaluate(() => window.__MAP_STUDIO__.realEstate.teleportToHome('apt_1802'));
  await waitFor(
    b,
    (key) => {
      const m = window.__MAP_STUDIO__;
      return (
        m.realEstate.getActiveHomeKey() !== key &&
        !m.realEstate.getVisitingSession() &&
        !m.engine.scene.getObjectByName('NineLetters')?.visible
      );
    },
    host.home
  );
  await card(b, false);
}

async function exercise(fixture) {
  const { url, api } = fixture;
  assert.ok(url.startsWith('http://127.0.0.1:'));
  const notes = DISTRICTS.filter((k) => k !== 'hill').map(boatId);
  const owner = await resident(fixture, 'riverletter1', '风里来信', notes);
  const guest = await resident(fixture, 'riverletter2', '江边小莫', []);
  assert.ok((await api('/api/friends/request', owner, { targetUserId: guest.user.id })).ok);
  assert.ok((await api('/api/friends/respond', guest, { requesterId: owner.user.id, accept: true })).ok);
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
  const faults = [];
  let a, b;
  try {
    a = await enter(browser, url, owner, false, faults);
    await checkSquare(a, shot);
    await checkStreets(a);
    b = await enter(browser, url, guest, true, faults);
    await checkStructures(a, b);
    await invite(a, b);
    console.log('已从风情港搭乘柳东专线，导航续接声光广场');
    await playTogether(a, b);
    await wearTitles(fixture, a, b, owner, guest);
    console.log('键盘与触屏双端赴约、合奏、两路 Web Audio 调度及佩戴称号通过');
    await lastLetter(a, b);
    await visit(a, b);
    for (const actor of [owner, guest]) {
      const me = await api('/api/auth/me', actor);
      assert.equal(me.profile.coins, actor.profile.coins);
      assert.equal(me.profile.cityNotes.filter((k) => k.endsWith('-boat')).length, actor === owner ? 9 : 0);
    }
    assert.deepEqual(faults, []);
    console.log('山顶传送、玄关纪念船、做客邀请、房主名片、回家复原通过，无商业请求');
  } catch (e) {
    for (const [key, page] of [
      ['desktop', a],
      ['touch', b],
    ])
      if (page) {
        await shot(page, 'failure-' + key).catch(() => {});
        console.error(
          key,
          await page
            .evaluate(() => {
              const m = window.__MAP_STUDIO__;
              return {
                position: m?.player.position.toArray(),
                mode: m?.player.mode,
                notes: m?.progressStore.getCityNotes(),
                home: !!m?.realEstate.getActiveHomeKey(),
                route: m?.hud.waypoint?.name,
                piano: m?.getWalkPiano(),
              };
            })
            .catch(() => null)
        );
      }
    if (faults.length) console.error(faults);
    throw e;
  } finally {
    await browser.close();
  }
}

export async function checkCityWalk() {
  assert.ok(executablePath, '需要本地 Chrome 或 CHROME_PATH');
  if (artifacts) await mkdir(artifacts, { recursive: true });
  await withLocalServer(exercise, { o2o: false });
}
