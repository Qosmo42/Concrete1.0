import { chromium } from 'playwright-core';
import { existsSync, writeFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as waitForNextEvent } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { DRAGON_CITY_TRADES_ENABLED } from '../../src/game/trades/TradeAvailability.js';
import { createSqliteStore } from '../../server/SqliteStore.mjs';
import { routeLocalAssets } from './routeLocalAssets.mjs';
import { driveRoute, roadHeading } from './driveTradeRoute.mjs';
import { PEOPLE, BY_STOP, newIncident, hostFor } from '../../src/game/trades/TradeCatalog.js';

const executablePath = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', chromium.executablePath(),
].find(p => p && existsSync(p));

async function resident({ api, credential, invite, dataDir }, name, from, reverse) {
  const user = await api('/api/auth/register', null, { username: name, password: credential, inviteCode: invite });
  assert(user.token);
  const profile = { ...user.profile, name: name.startsWith('trademob') ? '柳江花友' : '柳江骑手', initialized: true,
    hasExitedApartment: from !== 'home', tutorialsSeen: { driving: true } };
  const saved = await api('/api/profile/save', user, { profile, baseRevision: user.saveRevision });
  assert(saved.ok && !saved.clamped);
  // 测试居民上次在江边下线。只设置开局存档，进城以后始终通过游戏本身操作。
  const store = createSqliteStore({ dataDir });
  try {
    if (!DRAGON_CITY_TRADES_ENABLED) {
      assert(store.adminUpdatePlayerSave(user.user.id, { addVehicles: ['nightvan', 'flowertruck'] }).ok);
    }
    const door = from === 'home';
    const { x, y, z } = door ? { x: -51.67, y: 53.76, z: 347.78 } : BY_STOP[from];
    const entry = { userId: user.user.id, x, y, z, yaw: door ? Math.PI : roadHeading(from, reverse), mode: 'foot', state: {} };
    assert.equal(store.batchUpsertRealtimeStates([entry]).count, 1);
  } finally { store.close(); }
  return user;
}

async function shot(page, name, out) {
  if (!out) return;
  await mkdir(out, { recursive: true });
  // 等结算卡的 230 毫秒入场动画结束，截图保留可读的价格、回访提示和下一步。
  if (await page.locator('#lz-trades .wo-receipt').isVisible()) await page.waitForTimeout(300);
  await page.screenshot({ path: join(out, name + '.png'), timeout: 15000 });
}
const state = page => page.evaluate(() => window.__MAP_STUDIO__.trades.getState());

async function summary(page) {
  return page.evaluate(() => {
    const m = window.__MAP_STUDIO__;
    if (!m?.player) return { ready: m?.ready, text: document.body.innerText.slice(-320) };
    if (!m.trades) return { pos: m.player.position.toArray(), mode: m.player.mode, text: document.body.innerText.slice(-320) };
    const s = m.trades.getState();
    return { ready: s.ready, uid: m.multiplayer.getSelf()?.userId?.slice(0, 3), local: s.local, pos: m.player.position.toArray(),
      mode: m.player.mode, yaw: m.player.facingYaw, input: m.player.isInputLocked, enabled: m.player.enabled,
      trade: [s.run?.from, s.run?.stage, s.run?.viewed, s.run?.interrupted, s.run?.travelled], counts: s.book.counts,
      actors: s.customers, assist: s.assisting, van: m.player.getActiveStallStatus(), active: m.hud.waypoint?.name,
      wallet: m.progressStore.getCoins(), dialogs: [...document.querySelectorAll('[role=dialog]')].filter(d => d.offsetWidth).map(d => d.id || d.className),
      text: document.body.innerText.slice(-350) };
  });
}

export async function openTradePage(browser, fixture, mobile, errors, from = 'port', reverse = false) {
  const { url } = fixture;
  const user = await resident(fixture, (mobile ? 'trademob' : 'tradeqa') + from, from, reverse);
  const page = await browser.newPage(mobile ?
    { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 } :
    { viewport: { width: 1366, height: 800 } });
  page.setDefaultTimeout(8500);
  // 仅保留本地验收车的运动量，便于复盘键盘转向、制动和服务器舒适度扣分。绝不保存登录帧。
  const out = process.env.VERIFY_ARTIFACTS;
  if (out || !DRAGON_CITY_TRADES_ENABLED) {
    if (out) await mkdir(out, { recursive: true });
    const samples = [];
    page.on('websocket', ws => {
      ws.on('framesent', ({ payload }) => {
        if (typeof payload !== 'string' || !payload.startsWith('{')) return;
        const m = JSON.parse(payload);
        if (!DRAGON_CITY_TRADES_ENABLED && m.t === 'trade') errors.push('隐藏期间仍发送百业消息');
        if (out && m.t === 'm' && m.veh) samples.push([Date.now(), m.veh, m.x, m.z, m.yaw, m.spd, m.f]);
      });
    });
    if (out) page.once('close', () => writeFileSync(join(out, 'drive-' + from + '-' + (mobile ? 'touch' : 'desktop') + '.json'), JSON.stringify(samples)));
  }
  page.on('pageerror', err => { console.error('游戏异常', err.message.slice(0, 300)); errors.push(err.message); });
  page.on('console', m => {
    if (m.type() === 'error' || /GL_INVALID|CONTEXT_LOST|Shader Error/i.test(m.text())) errors.push(m.text().slice(0, 240));
  });
  await routeLocalAssets(page, url);
  await page.addInitScript(({ url, token }) => {
    if (location.origin === url) localStorage.setItem('lz_auth_token_v1', token);
  }, { url, token: user.token });
  const streetTest = !['port', 'home'].includes(from) || process.argv.includes('--meet');
  await page.goto(url + '/?quality=' + (mobile || streetTest ? 'mobile' : 'balanced') + (streetTest ? '&autostart=1' : ''), { waitUntil: 'domcontentloaded' });
  if (!streetTest) await page.locator('[data-action="enter"]').click({ timeout: 20000 });
  await page.waitForFunction(() => window.__MAP_STUDIO__?.ready, null, { timeout: 130000 });
  console.log('场景加载完成', (await summary(page)).pos);
  await page.waitForFunction(({ id, enabled }) => {
    const m = window.__MAP_STUDIO__;
    return m?.ready && m.multiplayer?.getSelf()?.userId === id && (!enabled || m.trades?.getState().ready);
  }, { id: user.user.id, enabled: DRAGON_CITY_TRADES_ENABLED }, { timeout: 34000 });
  await page.waitForFunction(() => window.__MAP_STUDIO__.player.enabled && !document.getElementById('loading'), null, { timeout: 40000 });
  await page.evaluate(() => {
    const m = window.__MAP_STUDIO__;
    m.opsManager?.closeAllModals();
    m.firstPlayTutorial?.close?.();
  });
  await page.waitForTimeout(650);
  console.log('进城', JSON.stringify(await summary(page)));
  return { page, user };
}

async function plaza(browser, { url }, out, errors) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 800 } });
  page.on('pageerror', e => errors.push(e.message));
  await routeLocalAssets(page, url);
  await page.goto(url + '/?autostart=1', { waitUntil: 'domcontentloaded' });
  const strip = page.locator('#lz-trades');
  const panel = page.locator('#lz-trade-board');
  await strip.locator('[data-work=board]').waitFor({ state: 'visible', timeout: 130000 });
  await page.waitForTimeout(650);
  const start = await summary(page);
  assert(start.local && start.pos[1] > 7);
  await page.keyboard.press('5');
  const lower = panel.locator('[data-work=stairs-0]');
  await lower.waitFor({ state: 'visible' });
  await shot(page, '上层步道-下楼接单', out);
  await lower.click();
  await page.locator('.fpt-cta').click({ timeout: 15000 });
  await strip.locator('[data-work=step]').waitFor({ state: 'visible' });
  const at = await summary(page);
  assert(at.pos[1] < 0 && at.mode === 'ride');
  assert(Math.cos(at.yaw - roadHeading('port')) > .98, '楼下九号车头应顺着柳江路');
  await shot(page, '上层步道-到店取餐', out);
  await page.keyboard.press('f');
  await page.waitForFunction(() => window.__MAP_STUDIO__.trades.getState().run?.stage === 0);
  await driveRoute(page, 'stage');
  await page.keyboard.press('f');
  await page.waitForFunction(() => window.__MAP_STUDIO__.trades.getState().book.counts.delivery === 1);
  await shot(page, '上层步道-初次送达', out);
  // 如果第一份没有经过现场，就从观景口再接一张赶场单。换场前留足重进时间。
  const first = await state(page);
  if (!first.event.points && first.event.endsAt - Date.now() > 170000 && BY_STOP[first.event.stop].x > BY_STOP.stage.x) {
    await page.keyboard.press('5');
    await panel.locator('[data-work=accept-1]').click();
    await page.waitForFunction(() => window.__MAP_STUDIO__.trades.getState().run?.stage === -1);
    const stop = (await state(page)).run.legs[0].to;
    assert.equal(stop, first.event.stop);
    await page.keyboard.press('f');
    await page.waitForFunction(() => window.__MAP_STUDIO__.trades.getState().run?.stage === 0);
    await driveRoute(page, stop);
    await page.keyboard.press('f');
    await page.waitForFunction(() => window.__MAP_STUDIO__.trades.getState().book.counts.delivery === 2);
    assert((await state(page)).event.points > 0);
  }
  const before = await state(page);
  const wallet = await page.evaluate(() => window.__MAP_STUDIO__.progressStore.getCoins());
  // 收据出现后立即刷新，不给 500ms 合并写入留等待时间。
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__MAP_STUDIO__?.ready && !document.getElementById('loading'), null, { timeout: 130000 });
  await strip.locator('[data-work=board]').waitFor({ state: 'visible', timeout: 30000 });
  const after = await state(page);
  assert.equal(await page.evaluate(() => window.__MAP_STUDIO__.progressStore.getCoins()), wallet);
  assert.deepEqual(after.book.counts, before.book.counts);
  assert.deepEqual(after.book.friends, before.book.friends);
  if (before.event.id === after.event.id) {
    assert.equal(after.event.points, before.event.points);
    assert.deepEqual(after.event.counts, before.event.counts);
    if (before.event.rush) assert.deepEqual(after.event.rush, before.event.rush);
  }
  await page.keyboard.press('5');
  await panel.waitFor({ state: 'visible' });
  await shot(page, '试玩重进-贡献和记忆', out);
  await page.close();
  console.log('通过 · 游客下楼、驾驶指南、观景口交餐与重进，外卖', after.book.counts.delivery, '本场贡献', after.event.points);
}

// 以 1802 玄关存档进城，按 F 下楼，在交车点骑新手九号穿过广场，走与风情港起步相反的线路。
async function fromApartment(page, out) {
  const wait = (test, timeout = 14500) => page.waitForFunction(test, null, { timeout });
  const panel = page.locator('#lz-trades');
  const board = page.locator('#lz-trade-board');
  const accept = () => board.locator('[data-work=accept-0]').click();
  await wait(() => window.__MAP_STUDIO__.player.position.y > 50 && !window.__MAP_STUDIO__.player.isInputLocked);
  await page.waitForTimeout(1300);
  await shot(page, '公寓-玄关', out);
  await page.keyboard.press('f');
  await wait(() => window.__MAP_STUDIO__.player.position.y < 2);
  await panel.locator('[data-work=board]').waitFor({ state: 'visible' });
  await shot(page, '公寓-交车点', out);
  await page.keyboard.press('5');
  assert.equal(await board.locator('[data-start]').inputValue(), 'bay');
  await accept();
  await wait(() => window.__MAP_STUDIO__.player.mode === 'ride');
  await driveRoute(page, 'bay', { limit: 4, fromHome: true });
  await page.keyboard.press('f');
  await wait(() => window.__MAP_STUDIO__.trades.getState().run?.stage === 0);
  await driveRoute(page, 'willow', { reverse: true });
  await page.keyboard.press('f');
  await wait(() => window.__MAP_STUDIO__.trades.getState().book.counts.delivery === 1);
  await panel.locator('[data-work=tab-ride]').click();
  await accept();
  await wait(() => window.__MAP_STUDIO__.trades.getState().taxiLoan);
  await page.keyboard.press('f');
  await wait(() => window.__MAP_STUDIO__.trades.getState().run?.stage === 0);
  await driveRoute(page, 'port', { cameraStop: 'stage', reverse: true, limit: 10 });
  assert.equal((await state(page)).run.viewed, 2);
  await page.keyboard.press('f');
  await wait(() => window.__MAP_STUDIO__.trades.getState().book.counts.ride === 1);
  assert.equal((await state(page)).book.friends[0].mask, 3);
  await shot(page, '公寓-风情港下车', out);
  console.log('通过 · 1802 下楼、九号穿过广场取餐、沿江送达、反向载客到风情港');
}

async function desktop(page, user, fixture, out) {
  const start = await summary(page);
  assert(!start.local, '需使用登录账号完成真实结算');
  assert(Math.abs(start.pos[0] + 503) < 4, '未从路面存档恢复');
  const board = page.locator('#lz-trade-board');
  const btn = action => board.locator('[data-work="' + action + '"]');
  const wait = (check, timeout = 9000) => page.waitForFunction(check, null, { timeout });
  const result = [];
  const panel = page.locator('#lz-trades');
  await panel.locator('[data-work=board]').waitFor({ state: 'visible' });
  await shot(page, '01-进城', out);
  await page.keyboard.press('5');
  await board.waitFor({ state: 'visible' });
  assert.equal(await board.locator('[data-start]').inputValue(), 'port');
  await shot(page, '02-派单', out);
  await btn('accept-0').click();
  await wait(() => window.__MAP_STUDIO__.trades.getState().run?.stage === -1);
  await page.waitForTimeout(480);
  console.log('取餐前', JSON.stringify(await summary(page)));
  assert.equal((await summary(page)).mode, 'ride');
  await wait(() => window.__MAP_STUDIO__.trades.getState().customers.some(c => c.id === 'self' && c.name === '韦叔'));
  await shot(page, '02b-摊主递餐', out);
  await page.keyboard.press('f');
  await wait(() => window.__MAP_STUDIO__.trades.getState().run?.stage === 0);
  await shot(page, '03-取餐', out);
  result.push(await driveRoute(page, 'stage'));
  await wait(() => window.__MAP_STUDIO__.trades.getState().customers.some(c => c.id === 'self' && c.name === '鹿子'));
  await shot(page, '04-送达', out);
  await page.keyboard.press('f');
  await wait(() => window.__MAP_STUDIO__.trades.getState().book.counts.delivery === 1);
  const linked = await state(page);
  assert.equal(linked.book.regular, 0);
  assert.equal(linked.book.friends[0].mask, 1);
  await shot(page, '05-回头客', out);
  await panel.locator('[data-work=tab-ride]').click();
  assert.equal(await board.locator('[data-start]').inputValue(), 'stage');
  await shot(page, '06-邀约', out);
  await btn('accept-0').click();
  await wait(() => window.__MAP_STUDIO__.trades.getState().taxiLoan);
  await wait(() => window.__MAP_STUDIO__.trades.getState().customers.some(c => c.id === 'self' && !c.aboard));
  await page.keyboard.press('f');
  await wait(() => window.__MAP_STUDIO__.trades.getState().customers.some(c => c.aboard && c.name === '鹿子'));
  assert(Math.cos((await summary(page)).yaw - roadHeading('stage')) > .98, '新召的五菱要顺着去程摆车');
  await shot(page, '07-载客', out);
  result.push(await driveRoute(page, 'bay', { cameraStop: 'willow', limit: 10 }));
  const arrived = await state(page);
  assert.equal(arrived.run.viewed, 2, '应该在取景路段慢行');
  await shot(page, '08-到站', out);
  await page.keyboard.press('f');
  await wait(() => window.__MAP_STUDIO__.trades.getState().book.counts.ride === 1);
  assert.equal((await state(page)).book.friends[0].mask, 3);
  assert.equal((await summary(page)).mode, 'foot');
  await panel.locator('[data-work=tab-stall]').click();
  await btn('mix-3').click();
  await wait(() => window.__MAP_STUDIO__.trades.getState().book.packs.nightvan.mix === 3);
  await shot(page, '09-备料', out);
  await btn('open-stall').click();
  await wait(() => window.__MAP_STUDIO__.player.getActiveStallStatus().active);
  await wait(() => window.__MAP_STUDIO__.trades.getState().queue?.order?.customerName === '鹿子', 14000);
  const before = await state(page);
  assert.equal(before.queue.order.wanted, PEOPLE[0].taste);
  await shot(page, '10-回访', out);
  await page.keyboard.press('3');
  await wait(() => window.__MAP_STUDIO__.trades.getState().book.friends[0].mask === 7);
  await page.waitForTimeout(400);
  await shot(page, '11-信物', out);
  await panel.locator('[data-work=group]').click();
  assert.match(await board.locator('.wo-list').innerText(), /鹿子牵线/);
  assert.match(await board.locator('.wo-list').innerText(), /双份炸蛋 × 6/);
  assert.equal(await board.locator('[data-start]').inputValue(), 'bay');
  await shot(page, '11b-转介绍团单', out);
  await btn('tab-friends').click();
  await shot(page, '12-街坊簿', out);
  await btn('memory-0').click();
  await wait(() => document.querySelector('[data-opening-photo]')?.naturalWidth === 640);
  await shot(page, '12b-鹿子的留影', out);
  await board.getByRole('button', { name: '回街坊簿' }).click();
  await btn('invite-0').click();
  await wait(() => window.__MAP_STUDIO__.trades.getState().book.invited === 0);
  await btn('tab-friends').click();
  await btn('invite--1').click();
  await wait(() => window.__MAP_STUDIO__.trades.getState().book.invited === -1);
  const verification = await page.evaluate(async () => {
    const m = window.__MAP_STUDIO__, store = m.progressStore;
    await store.flushPendingCloudSave?.();
    return { photos: store.getSavedPhotos().map(p => p.id), vehicles: store.getOwnedVehicleIds(),
      stock: m.trades.getState().book.packs.nightvan.stock, coins: store.getCoins(), stats: m.trades.getState().book.counts };
  });
  console.log('交接结果', verification);
  assert(verification.photos.includes('trade-luzi'));
  assert(!verification.vehicles.includes('miniev') && !verification.vehicles.includes('nightvan'));
  assert.deepEqual(verification.stock, [1, 1, 3]);
  const saved = await fixture.api('/api/auth/me', user);
  assert(saved.profile.coins > start.wallet && saved.profile.savedPhotos.some(p => p.id === 'trade-luzi'));
  assert.equal(saved.profile.coins, verification.coins, '真实账号余额应与收摊前持有金额一致');
  if (out) {
    await writeFile(join(out, 'journey.json'), JSON.stringify({ result, verification }, null, 2));
    const url = await page.evaluate(() => window.__MAP_STUDIO__.progressStore.getSavedPhotos().find(p => p.id === 'trade-luzi').dataUrl);
    await writeFile(join(out, '鹿子-第一张开摊照.jpg'), Buffer.from(url.split(',')[1], 'base64'));
  }
  await page.keyboard.press('Escape');
  await page.keyboard.press('g');
  await wait(() => !window.__MAP_STUDIO__.player.getActiveStallStatus().active);
  await page.keyboard.press('Escape');
  await page.locator('[data-m=trades]').click();
  await board.waitFor({ state: 'visible' });
  assert(await page.evaluate(() => window.__MAP_STUDIO__.hud.isDispatchOpen()));
  await page.keyboard.press('5');
  await board.waitFor({ state: 'hidden' });
  console.log('通过 · 柳江路真实按键跑单、同客上车、沿江慢行、回访、配料与照片墙');
}
// 加验东段两个方向，覆盖七站中其余三处。双单必须分别交接，不能直接跳到终点。
async function riverDouble(page, reverse, out) {
  const first = reverse ? 'east' : 'bridge', second = reverse ? 'bay' : 'sand';
  const wait = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 10000 });
  await page.keyboard.press('5');
  await page.locator('#lz-trade-board [data-work="accept-2"]').click();
  await wait(() => window.__MAP_STUDIO__.trades.getState().run?.stage === -1);
  assert.deepEqual((await state(page)).run.legs.map(l => l.to), [first, second]);
  await page.keyboard.press('f');
  await wait(() => window.__MAP_STUDIO__.trades.getState().run?.stage === 0);
  for (const [i, to] of [first, second].entries()) {
    await driveRoute(page, to, { reverse, limit: 10.4 });
    await wait(() => window.__MAP_STUDIO__.trades.getState().customers.some(c => c.id === 'self'));
    await shot(page, '江岸双单-' + to, out);
    await page.keyboard.press('f');
    await wait(count => window.__MAP_STUDIO__.trades.getState().book.counts.delivery === count, i + 1);
  }
  assert.equal((await state(page)).run, null);
  console.log('通过 · ' + (reverse ? '金沙角经东门回湾景' : '湾景经文惠桥到金沙角'));
}

// 两名玩家在同一条街，接单和交接用触屏。观察者只读可见人物，永远读不到另一人的账本。
async function meet(browser, fixture, out, errors) {
  const initial = newIncident(Date.now());
  const stop = initial.stop;
  // 观察者面向车辆出发方向。面朝反方向时，工作车刚好挡在第三人称相机与玩家之间，
  // 现有的镜头避让会连车带乘客一起隐藏，无法从这个角度比对副驾位置。
  const reverse = ['east', 'bridge', 'sand'].includes(stop);
  const { page: a } = await openTradePage(browser, fixture, true, errors, stop, reverse);
  const { page: b } = await openTradePage(browser, fixture, false, errors, stop, reverse);
  const waiter = (page, fn, arg = null) => page.waitForFunction(fn, arg, { timeout: 16500 });
  const host = s => s.customers.find(c => c.id === 'event');
  assert.equal((await state(b)).event.id, (await state(a)).event.id);
  if ((await state(b)).event.id === initial.id) {
    await waiter(b, () => window.__MAP_STUDIO__.trades.getState().customers.some(c => c.id === 'event'));
    const leader = host(await state(b));
    assert.equal(leader.name, PEOPLE[hostFor(initial)].name);
    await shot(b, '活动召集人', out);
  }
  const strip = a.locator('#lz-trades');
  const board = a.locator('#lz-trade-board');
  await strip.locator('[data-work=board]').tap();
  await board.locator('[data-work=tab-ride]').tap();
  await board.locator('[data-work=accept-0]').tap();
  const otherSees = (aboard) => waiter(b, mounted => window.__MAP_STUDIO__.trades.getState().customers
    .some(c => c.id !== 'self' && c.id !== 'event' && c.aboard === mounted && c.name === '鹿子'), aboard);
  await otherSees(false);
  await a.waitForTimeout(380);
  await shot(a, '触屏接人', out);
  const covered = await a.locator('[data-touch-btn]').evaluateAll(btns => btns.filter(btn => {
    const r = btn.getBoundingClientRect();
    return r.width && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.closest('#lz-trades');
  }).map(btn => btn.dataset.touchBtn));
  assert.deepEqual(covered, [], '行车卡挡住了触控键');
  await strip.locator('[data-work=step]').tap();
  await otherSees(true);
  // 两个窗口的渲染帧相互独立，先收到远端上车消息不保证本地已经画出座位挂点。
  await waiter(a, () => window.__MAP_STUDIO__.trades.getState().customers.some(c => c.id === 'self' && c.aboard));
  await waiter(b, () => {
    const m = window.__MAP_STUDIO__;
    const rider = m.trades.getState().customers.find(c => c.aboard);
    return rider && m.remotePlayers.getPeerVehicleSeatWorldTransform(rider.id, 'miniev', 1)?.ready;
  });
  const local = (await state(a)).customers.find(c => c.id === 'self');
  const remote = (await state(b)).customers.find(c => c.id !== 'event');
  assert(local?.aboard && remote?.aboard);
  assert(Math.hypot(local.x - remote.x, local.z - remote.z) < 2.5, '两端副驾位置不一致');
  await shot(b, '同行者视角', out);
  await strip.locator('[data-work=board]').tap();
  await board.locator('[data-work=cancel]').tap();
  await waiter(b, () => window.__MAP_STUDIO__.trades.getState().customers.every(c => c.id === 'event'));
  await waiter(a, () => !window.__MAP_STUDIO__.trades.getState().taxiLoan);
  assert.equal((await state(a)).book.counts.ride, 0);
  assert.equal((await state(b)).book.friends[0].visits, 0);
  // 撤单不消耗首班帮摊。两端看到相同的现场进度，收据和回头客只归摊主。
  await strip.locator('[data-work=board]').tap();
  await board.locator('[data-work=tab-stall]').tap();
  await board.locator('[data-work=price-2]').tap();
  await waiter(a, () => window.__MAP_STUDIO__.trades.getState().book.packs.nightvan.plan === 2);
  await board.locator('[data-work=open-stall]').tap();
  await waiter(a, () => window.__MAP_STUDIO__.trades.getState().queue?.order);
  const waiting = await state(a);
  const before = waiting.event.points;
  assert.equal(waiting.queue.order.plan.ttl, 9);
  await otherSees(false);
  await shot(b, '旁观顾客点单', out);
  // B 选好下一单的出发站，等 A 出餐。进度更新不能关闭 B 的选站控件。
  await b.keyboard.press('5');
  const bDesk = b.locator('#lz-trade-board');
  const station = bDesk.locator('select[data-start]');
  const pick = initial.stop === 'bay' ? 'port' : 'bay';
  await station.selectOption(pick);
  await station.focus();
  const selected = await station.elementHandle();
  const previous = (await state(b)).event;
  await a.locator('#lz-stall-order-card [data-recipe="2"]').tap();
  await waiter(a, () => window.__MAP_STUDIO__.trades.getState().book.counts.stall === 1);
  const after = await state(a);
  if (after.event.id === initial.id) {
    assert(after.event.points > before);
    await waiter(b, points => window.__MAP_STUDIO__.trades.getState().event.points === points, after.event.points);
    assert.equal((await state(b)).event.counts.stall, 1);
    assert.equal((await state(b)).book.points, 0);
    assert.match(await bDesk.locator('aside .wo-spaced strong').innerText(), new RegExp('^' + after.event.points + ' /'));
    const next = (await state(b)).event;
    if (previous.rush?.until === next.rush?.until && !(next.rush && Math.abs(next.rush.until - Date.now()) < 5000)) {
      assert(await selected.evaluate(el => el.isConnected && el === document.activeElement), '别人的订单刷新了选站控件');
    }
    assert.equal(await station.inputValue(), pick);
  }
  await b.keyboard.press('Escape');
  assert.equal((await state(b)).book.friends[0].visits, 0);
  await strip.locator('[data-work=tab-ride]').tap();
  assert.match(await board.locator('[data-work=accept-0]').innerText(), /收摊接单/);
  await board.locator('[data-work=accept-0]').tap();
  await waiter(a, () => window.__MAP_STUDIO__.trades.getState().taxiLoan);
  assert(!(await state(a)).assisting);
  assert(!(await summary(a)).van.active);
  await a.close();
  await b.close();
  console.log('通过 · 两名玩家同地见面、触屏叫车、远端副驾、撤单、现场贡献与收摊接单');
}

// 从零熟客、零贡献开始，亲手做出三份、接六份团购、原路载客、在现场领奖。
async function relay(browser, fixture, out, errors) {
  const remaining = newIncident(Date.now()).endsAt - Date.now();
  if (remaining < 195000) {
    console.log('本场不足三分十五秒，从下一场开始实跑。');
    await waitForNextEvent(remaining + 500);
  }
  const event = newIncident(Date.now());
  const { page, user } = await openTradePage(browser, fixture, false, errors, event.stop, true);
  const strip = page.locator('#lz-trades');
  const board = page.locator('#lz-trade-board');
  const press = key => page.keyboard.press(key);
  const click = (action, root = board) => root.locator('[data-work="' + action + '"]').click();
  const wait = (fn, arg = null) => page.waitForFunction(fn, arg, { timeout: 22000 });
  const { event: live } = await state(page);
  assert.equal(live.id, event.id);
  await press('5');
  await click('tab-stall', board.locator('nav'));
  await click('mix-' + (live.trend + 1));
  await click('price-1');
  await wait(mix => {
    const plan = window.__MAP_STUDIO__.trades.getState().book.packs.nightvan;
    return plan.mix === mix && plan.plan === 1;
  }, live.trend + 1);
  await click('open-stall');
  for (let turn = 0; turn < 3; ++turn) {
    await wait(n => window.__MAP_STUDIO__.trades.getState().queue?.order?.turn === n, turn);
    const { order } = (await state(page)).queue;
    assert(order.busy && order.stock[order.wanted] > 0);
    if (turn === 2) await shot(page, '接力01-摆摊第三单', out);
    await press(String(order.wanted + 1));
    await wait(n => window.__MAP_STUDIO__.trades.getState().book.counts.stall === n, turn + 1);
  }
  assert((await state(page)).book.group);
  await shot(page, '接力02-熟客转介绍', out);
  await click('group', strip);
  await shot(page, '接力03-团购六份', out);
  let variant = 1;
  for (const role of ['delivery', 'ride']) {
    await click('accept-' + variant);
    await wait(r => window.__MAP_STUDIO__.trades.getState().run?.role === r, role);
    await wait(() => window.__MAP_STUDIO__.trades.getState().customers.some(c => c.id === 'self'));
    const { run } = await state(page);
    const next = run.legs[0].to;
    const reverse = BY_STOP[next].x < BY_STOP[run.from].x;
    if (role === 'delivery') assert(run.group);
    else assert.equal(next, event.stop);
    await press('f');
    await wait(() => window.__MAP_STUDIO__.trades.getState().run?.stage === 0);
    await driveRoute(page, next, { reverse, cameraStop: run.via, limit: 10.2 });
    await press('f');
    await wait(r => window.__MAP_STUDIO__.trades.getState().book.counts[r] === 1, role);
    await shot(page, role === 'delivery' ? '接力04-六份送达' : '接力05-网约车最后一棒', out);
    const paid = await state(page);
    assert.equal(paid.book.groups, 1);
    assert.equal(paid.event.id, event.id);
    if (role === 'delivery') {
      const invited = PEOPLE[run.group.to];
      const cta = strip.locator('[data-work=tab-ride]');
      assert.equal(await cta.innerText(), '捎' + invited.name + '一程');
      await cta.click();
      const first = board.locator('.wo-job').first();
      assert((await first.innerText()).includes(invited.name));
      const line = await first.locator('.wo-story').innerText();
      assert(invited.outings.some(([, phrase]) => line.includes(phrase)));
      // 这位街坊正好去现场时，直接送他。否则仍可改接赶场单。
      if ((await first.locator('h3').innerText()).trim().endsWith(BY_STOP[event.stop].name)) variant = 0;
      await shot(page, '接力04b-熟客就地约车', out);
    }
  }
  assert.match(await strip.locator('.wo-receipt').innerText(), /三行接力/);
  await press('5');
  await board.waitFor({ state: 'visible' });
  await shot(page, '接力06-全城达标', out);
  await click('claim');
  await wait(() => window.__MAP_STUDIO__.trades.getState().book.claimed);
  await shot(page, '接力07-现场谢礼', out);
  const done = await state(page);
  assert.equal(done.book.rallies, 1);
  assert.equal(await board.locator('[data-work=claim]').count(), 0);
  const coins = await page.evaluate(async () => {
    const p = window.__MAP_STUDIO__.progressStore;
    await p.flushPendingCloudSave();
    return p.getCoins();
  });
  assert.equal(coins, (await fixture.api('/api/auth/me', user)).profile.coins);
  console.log('通过 · 一人接力', live.title, done.event.points, done.event.counts, '余额', coins);
  await page.close();
}

async function thumbRoute(page, out) {
  const strip = page.locator('#lz-trades');
  const panel = page.locator('#lz-trade-board');
  const handover = () => strip.locator('[data-work=step]').tap();
  const accept = () => panel.locator('[data-work=accept-0]').tap();
  const wait = fn => page.waitForFunction(fn, null, { timeout: 12000 });
  await strip.locator('[data-work=board]').tap();
  await accept();
  await wait(() => window.__MAP_STUDIO__.player.mode === 'ride');
  await handover();
  await wait(() => window.__MAP_STUDIO__.trades.getState().run?.stage === 0);
  await driveRoute(page, 'stage', { touch: true, limit: 9.1 });
  await shot(page, '触屏骑手-送达', out);
  await handover();
  await wait(() => window.__MAP_STUDIO__.trades.getState().book.counts.delivery === 1);
  await strip.locator('[data-work=tab-ride]').tap();
  await accept();
  await wait(() => window.__MAP_STUDIO__.trades.getState().taxiLoan);
  await handover();
  await wait(() => window.__MAP_STUDIO__.trades.getState().customers.some(c => c.aboard));
  await driveRoute(page, 'bay', { cameraStop: 'willow', touch: true, limit: 9.5 });
  await shot(page, '触屏司机-湾景', out);
  assert.equal((await state(page)).run.viewed, 2);
  await handover();
  await wait(() => window.__MAP_STUDIO__.trades.getState().book.counts.ride === 1);
  assert.equal((await state(page)).book.friends[0].mask, 3);
  console.log('通过 · 手机横屏双指触控，按住油门、摇杆过弯、取景慢行、刹停交单');
}

async function touch(page, out) {
  const strip = page.locator('#lz-trades');
  const overlay = page.locator('#lz-trade-board');
  const tap = async name => overlay.locator('[data-work="' + name + '"]').tap();
  await strip.locator('[data-work=board]').tap();
  await overlay.waitFor({ state: 'visible' });
  await shot(page, '13-触屏派单', out);
  await tap('tab-friends');
  await shot(page, '14-触屏街坊', out);
  await tap('tab-stall');
  await tap('open-stall');
  await page.waitForFunction(() => window.__MAP_STUDIO__.trades.getState().queue?.order, null, { timeout: 15500 });
  await page.waitForTimeout(360);
  await shot(page, '15-触屏点单', out);
  assert(!(await page.locator('[data-stb-upgrade]').isVisible()), '免费帮摊不该向新手推荐付费升级');
  const hidden = await page.locator('#lz-stall-order-card button').evaluateAll(nodes => nodes.filter(btn => {
    const r = btn.getBoundingClientRect();
    return !btn.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  }).map(btn => btn.textContent.trim()));
  assert.deepEqual(hidden, [], '上餐按钮被挡住');
  await page.locator('#lz-stall-order-card [data-recipe="0"]').tap();
  await page.waitForFunction(() => window.__MAP_STUDIO__.trades.getState().book.friends[0].miss === 'taste');
  await shot(page, '15a-约鹿子再来', out);
  await strip.locator('[data-work="retry-0"]').tap();
  await overlay.locator('.wo-shop').waitFor({ state: 'visible' });
  assert.match(await overlay.locator('.wo-shop').innerText(), /鹿子.*双份炸蛋/);
  await tap('open-stall');
  await page.waitForFunction(() => window.__MAP_STUDIO__.trades.getState().queue?.turn === 1, null, { timeout: 15000 });
  const second = (await state(page)).queue.order;
  assert.equal(second.index, 0);
  assert.equal(second.wanted, 2);
  assert.match(second.request, /别拿错/);
  await page.locator('#lz-stall-order-card [data-recipe="2"]').tap();
  await page.waitForFunction(() => window.__MAP_STUDIO__.trades.getState().book.counts.stall === 2);
  assert.equal((await state(page)).book.friends[0].miss, '');
  await strip.getByText(/挽回口碑/).waitFor({ state: 'visible' });
  await page.waitForTimeout(400);
  await shot(page, '15b-触屏结算', out);
  // 第三单同时触发每日悬赏和钱包入账。检查这里没有旧版本存档引发的 409。
  await page.waitForFunction(() => window.__MAP_STUDIO__.trades.getState().queue?.turn === 2, null, { timeout: 18000 });
  const third = (await state(page)).queue.order;
  assert(third.stock[third.wanted]);
  await page.locator('#lz-stall-order-card [data-recipe="' + third.wanted + '"]').tap();
  await page.waitForFunction(() => window.__MAP_STUDIO__.trades.getState().book.counts.stall === 3);
  const saved = await page.evaluate(() => window.__MAP_STUDIO__.progressStore.flushPendingCloudSave());
  assert(saved.ok && !saved.clamped);
  await strip.locator('[data-work=board]').tap();
  await overlay.waitFor({ state: 'visible' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(400);
  await shot(page, '16-窄屏备货', out);
  const overflow = await overlay.evaluate(root => {
    const body = root.querySelector('.wo-body');
    return body.scrollWidth - body.clientWidth;
  });
  assert(overflow <= 1, '窄屏经营面板横向溢出 ' + overflow);
  await overlay.locator('button[data-work="close"]').tap();
  assert(!(await summary(page)).input);
  console.log('通过 · 触屏接单台、摆摊帮厨、错单后当场再约、挽回口碑、第三单悬赏存档和窄屏备货');
}

// 从风情港起步，连续按收据上的下一步玩完六个街坊的故事。只操作界面、键盘和油门，不给进度或挪车。
async function album(page, user, fixture, out) {
  const desk = page.locator('#lz-trade-board');
  const receipt = page.locator('#lz-trades .wo-receipt');
  const click = (id, where = desk) => where.locator('[data-work="' + id + '"]').click();
  const wait = (test, arg = null) => page.waitForFunction(test, arg, { timeout: 17000 });
  const press = key => page.keyboard.press(key);
  const drives = [];
  const first = await summary(page);
  assert.deepEqual(first.counts, { delivery: 0, ride: 0, stall: 0 });
  await press('5');
  for (const [i, who] of PEOPLE.entries()) {
    console.log('沿江回访', i + 1, who.name);
    for (const role of ['delivery', 'ride']) {
      const food = role === 'delivery';
      if (i || !food) await click(food ? 'group' : 'tab-ride', receipt);
      const variant = i && food ? 1 : 0;
      if (!food && i) {
        const row = await desk.locator('.wo-job').first().innerText();
        assert(who.outings.some(([, line]) => row.includes(line)));
        await shot(page, who.name + '-约车', out);
      }
      await click('accept-' + variant);
      await wait(() => window.__MAP_STUDIO__.trades.getState().run?.stage === -1);
      const run = (await state(page)).run;
      assert.equal(run.role, role);
      assert.equal(run.legs[0].index, i);
      if (variant) assert(run.group);
      const to = run.legs[0].to;
      const reverse = BY_STOP[to].x < BY_STOP[run.from].x;
      await wait(() => window.__MAP_STUDIO__.trades.getState().customers.some(c => c.id === 'self'));
      const picked = await summary(page);
      const d = Math.hypot(picked.pos[0] - BY_STOP[run.from].x, picked.pos[2] - BY_STOP[run.from].z);
      console.log('接单', run.from, to, '交接距离', d.toFixed(1), '米');
      await press('f');
      await wait(() => window.__MAP_STUDIO__.trades.getState().run?.stage === 0);
      drives.push(await driveRoute(page, to, { reverse, cameraStop: run.via, limit: food ? 10.6 : 10 }));
      await press('f');
      await wait(([key, n]) => window.__MAP_STUDIO__.trades.getState().book.counts[key] === n, [role, i + 1]);
      const f = (await state(page)).book.friends[i];
      console.log('结算', who.name, role, f.stars, f.miss || '如约');
      assert(f.stars >= 4 && !f.miss);
      if (i && food) assert.equal(await receipt.locator('[data-work=tab-ride]').innerText(), '捎' + who.name + '一程');
      if (i && food) await shot(page, who.name + '-收货', out);
    }
    await click('tab-stall', receipt);
    const left = await page.evaluate(() => {
      const m = window.__MAP_STUDIO__;
      return m.trades.getState().book.shiftUntil - m.multiplayer.getServerNowMs();
    });
    if (left > 0 && left < 8500) await page.waitForTimeout(left + 700);
    await click('open-stall');
    await wait(() => window.__MAP_STUDIO__.trades.getState().queue?.order);
    const { order } = (await state(page)).queue;
    assert.equal(order.index, i);
    assert(order.stock[order.wanted] > 0);
    await press(String(order.wanted + 1));
    await wait(k => window.__MAP_STUDIO__.trades.getState().book.friends[k].mask === 7, i);
    await shot(page, who.name + '-信物', out);
    const book = (await state(page)).book;
    assert.equal(book.group.via, i);
    assert.equal(book.groups, i);
    console.log('收到信物', who.gift, book.streak, '连单');
  }
  await click('tab-friends', receipt);
  await shot(page, '六位街坊-信物全收齐', out);
  assert.equal(await desk.locator('main .wo-keepsake').count(), PEOPLE.length);
  const { book } = await state(page);
  assert.equal(book.best, 18);
  const saved = await page.evaluate(() => window.__MAP_STUDIO__.progressStore.flushPendingCloudSave());
  assert(saved.ok && !saved.clamped);
  const server = await fixture.api('/api/auth/me', user);
  assert.equal(server.profile.coins, (await summary(page)).wallet);
  assert(server.profile.savedPhotos.some(p => p.id === 'trade-luzi'));
  console.log('通过 · 沿江十八单', JSON.stringify({ metres: drives.reduce((n, d) => n + d.metres, 0), coins: server.profile.coins,
    groups: book.groups, best: book.best, counts: book.counts, gifts: book.friends.filter(f => f.mask === 7).length }));
}

async function originalStall(page, mobile, out, user, fixture) {
  const act = selector => mobile ? page.locator(selector).tap() : page.locator(selector).click();
  const absent = async () => {
    assert.equal(await page.locator('#lz-trades, #lz-trade-board, [data-m=trades], [data-recipe]').count(), 0);
    assert(await page.evaluate(() => {
      const m = window.__MAP_STUDIO__;
      return !m.trades && !m.hud.isDispatchOpen() && !m.npcSystem.getTradeCustomers().length;
    }));
  };
  const vehicle = mobile ? 'flowertruck' : 'nightvan';
  await page.keyboard.press('5');
  await absent();
  await act('#lz-hud [data-act=menu]');
  await page.locator('#game-menu').waitFor({ state: 'visible' });
  await absent();
  await page.locator('#game-menu .gm-act-grid').scrollIntoViewIfNeeded();
  await shot(page, vehicle + '-菜单', out);
  await act('#game-menu .gm-close');
  if (mobile) await act('[data-touch-btn=garage]');
  else await page.keyboard.press('u');
  await act('[data-gx-card=' + vehicle + ']');
  await act('[data-gx-enter]');
  await page.waitForFunction(() => window.__MAP_STUDIO__.player.mode === 'drive');
  if (mobile) await act('[data-touch-btn=interact]');
  else await page.keyboard.press('e');
  await page.waitForFunction(() => window.__MAP_STUDIO__.player.mode === 'foot');
  if (mobile) {
    // 触屏的「展开」只在车尾出现。沿驾驶室一侧向后走，摇杆方向随出车时的镜头变化。
    const cdp = await page.context().newCDPSession(page);
    const box = await page.locator('[data-touch-stick]').boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    const delta = await page.evaluate(() => {
      const p = window.__MAP_STUDIO__.player;
      return p.getDeployedParkedVehicles().find(v => v.id === 'flowertruck').yaw - p.lookYaw;
    });
    const stick = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    try {
      await stick('touchStart', { x, y });
      await stick('touchMove', { x: x + Math.sin(delta) * 19, y: y + Math.cos(delta) * 19 });
      await page.waitForFunction(() => window.__MAP_STUDIO__.player.getTouchVehicleContext().action === 'accessory', null, { timeout: 3200 });
    } finally {
      await stick('touchEnd');
      await cdp.detach();
    }
    await page.locator('[data-touch-btn=interact], [data-touch-btn=vehicle]').filter({ hasText: '展开' }).tap();
  } else await page.keyboard.press('g');
  const card = page.locator('#lz-stall-order-card');
  await card.waitFor({ state: 'visible', timeout: 20000 });
  await absent();
  const current = () => page.evaluate(() => {
    const m = window.__MAP_STUDIO__;
    return { ...m.stallBusiness.getState(), coins: m.progressStore.getCoins() };
  });
  const before = await current();
  assert.equal(before.vehicleId, vehicle);
  assert(before.open && before.activeOrder && !before.borrowed && !before.activeOrder.trade);
  assert.match(await card.innerText(), /现做上餐/);
  await shot(page, vehicle + '-普通订单', out);
  for (const key of ['1', '2', '3', '5']) await page.keyboard.press(key);
  assert.equal((await current()).activeOrder.id, before.activeOrder.id);
  if (mobile) await act('#lz-stall-order-card [data-stb-serve]');
  else await page.keyboard.press('q');
  await page.waitForFunction(() => window.__MAP_STUDIO__.stallBusiness.getState().ordersServedRound === 1);
  const after = await current();
  assert(after.coins >= before.coins + before.activeOrder.tipCoins && after.roundBonus === 0);
  await absent();
  await shot(page, vehicle + '-小费', out);
  await act('#lz-stall-badge [data-stb-close]');
  await page.waitForFunction(() => !window.__MAP_STUDIO__.stallBusiness.getState().open);
  const saved = await page.evaluate(() => window.__MAP_STUDIO__.progressStore.flushPendingCloudSave());
  assert(saved.ok && !saved.skipped);
  const stored = await fixture.api('/api/auth/me', user);
  assert.equal(stored.profile.coins, (await current()).coins);
  assert(stored.profile.unlockedVehicles.includes(vehicle));
  console.log('通过 · 百业入口、派单和配料已收起，车旁普通单上餐与小费正常', vehicle, before.activeOrder.tipCoins);
}

export async function checkTradeJourney(fixture, { mobileOnly = false, desktopOnly = false } = {}) {
  if (!DRAGON_CITY_TRADES_ENABLED) {
    const extra = process.argv.find(arg => /^--(plaza|thumbs|home|album|relay|meet|river)$/.test(arg));
    assert(!extra, '百业已隐藏。请在独立副本中启用 DRAGON_CITY_TRADES_ENABLED 并重新构建后再验证 ' + extra);
  }
  const out = process.env.VERIFY_ARTIFACTS;
  const args = ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'];
  const browser = await chromium.launch({ headless: true, executablePath, args });
  const errors = [];
  try {
    if (process.argv.includes('--plaza')) {
      await plaza(browser, fixture, out, errors);
    } else if (process.argv.includes('--thumbs')) {
      const { page } = await openTradePage(browser, fixture, true, errors);
      await thumbRoute(page, out);
      await page.close();
    } else if (process.argv.includes('--home')) {
      const { page } = await openTradePage(browser, fixture, false, errors, 'home');
      await fromApartment(page, out);
      await page.close();
    } else if (process.argv.includes('--album')) {
      const { page, user } = await openTradePage(browser, fixture, false, errors);
      await album(page, user, fixture, out);
      await page.close();
    } else if (process.argv.includes('--relay')) {
      await relay(browser, fixture, out, errors);
    } else if (process.argv.includes('--meet')) {
      await meet(browser, fixture, out, errors);
    } else if (process.argv.includes('--river')) {
      for (const reverse of [false, true]) {
        const from = reverse ? 'sand' : 'bay';
        const { page } = await openTradePage(browser, fixture, false, errors, from, reverse);
        await riverDouble(page, reverse, out);
        await page.close();
      }
    } else for (const mobile of mobileOnly ? [true] : desktopOnly ? [false] : [false, true]) {
      const { page, user } = await openTradePage(browser, fixture, mobile, errors);
      if (!DRAGON_CITY_TRADES_ENABLED) await originalStall(page, mobile, out, user, fixture);
      else if (mobile) await touch(page, out);
      else await desktop(page, user, fixture, out);
      await page.close();
    }
    assert.deepEqual(errors, []);
  } catch (err) {
    for (const ctx of browser.contexts()) for (const page of ctx.pages()) {
      console.error('失败现场', await summary(page).catch(() => '无法读取状态'), errors.slice(-4));
      await shot(page, 'failure', out).catch(() => {});
    }
    throw err;
  } finally { await browser.close(); }
}
