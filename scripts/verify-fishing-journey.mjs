import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { CLUB_ID, hasFish } from '../src/game/fishing/Fishery.js';
import { CATALOG_BY_ID } from '../src/game/fishing/FishCatalog.js';
import { reelInput } from './lib/playFishing.mjs';
import assert from 'node:assert/strict';
import { withLocalServer } from './lib/localFixture.mjs';
import { launchVenueBrowser, openVenuePlayer, captureVenue, mapEntrance, walkKey, walkTouch } from './lib/playVenue.mjs';
import { fishByKeyboard } from './lib/playAnglingKeys.mjs';

async function walkDeck(page) {
  const tested = await page.evaluate(() => {
    const { fishing, collision, obstacleGrid } = window.__MAP_STUDIO__, a = fishing.clubInfo.anchor;
    let count = 0;
    const failed = [];
    const sin = Math.sin(a.yaw), cos = Math.cos(a.yaw);
    for (const b of fishing.bays.filter(b => !b.spotFree)) {
      const max = (b.waterX - a.x) * sin + (b.waterZ - a.z) * cos;
      for (let d = 12.0; d <= max + 0.01; d += 0.2) for (let i = -8; i <= 8; i++) {
        const lx = b.lx + i * 0.21, x = a.x + lx * cos + d * sin, z = a.z - lx * sin + d * cos;
        const floor = collision.sampleWalkableY(x, z, -3.8, { stepUp: 2.3 });
        count++;
        if (!collision.isInWater(x, z) || floor?.surfaceName || obstacleGrid.blockedAt(x, z, 0.18, -4.99, -2.1)) {
          if (failed.length < 4) failed.push([b.bayNo, lx, d, floor?.surfaceName]);
        }
      }
    }
    return { count, failed, seats: fishing.bays.filter(b => !b.spotFree).length };
  });
  assert.equal(tested.seats, 24);
  assert(tested.count > 12000);
  assert.deepEqual(tested.failed, []);
  console.log('PASS 24 席水面与实体障碍', tested.count);
  await walkKey(page, 'a', () => {
    const { player: p, fishing: f } = window.__MAP_STUDIO__, a = f.clubInfo.anchor;
    return (p.position.x - a.x) * Math.cos(a.yaw) - (p.position.z - a.z) * Math.sin(a.yaw) > -0.36;
  });
  await walkKey(page, 'w', () => {
    const { player: p, fishing: f } = window.__MAP_STUDIO__, a = f.clubInfo.anchor;
    return (p.position.x - a.x) * Math.sin(a.yaw) + (p.position.z - a.z) * Math.cos(a.yaw) > 7.96;
  });
  const cross = async (num, dir, key) => {
    await walkKey(page, key, ({ num, dir }) => {
      const { player: p, fishing: f } = window.__MAP_STUDIO__, a = f.clubInfo.anchor;
      const lx = (p.position.x - a.x) * Math.cos(a.yaw) - (p.position.z - a.z) * Math.sin(a.yaw);
      return dir * (lx - f.bays[num - 1].lx) > -0.34;
    }, { num, dir }, 26000);
    const seat = await page.evaluate(() => window.__MAP_STUDIO__.fishing.getInteractPrompt()?.bayNo);
    assert.equal(+seat, num);
    await captureVenue(page, '钓场-钓位' + num);
  };
  await cross(1, 1, 'a');
  await cross(24, -1, 'd');
  console.log('PASS 坡道与长廊 · 首席至末席');
}

async function trial(fixture, browser) {
  const errors = [];
  const { page, actor, load } = await openVenuePlayer(browser, fixture, 'anglerTest', { errors });
  const server = async () => (await fixture.api('/api/auth/me', actor)).profile;
  const read = () => page.evaluate(() => {
    const m = window.__MAP_STUDIO__, f = m.fishing.getState();
    return { phase: f.phase, error: f.failure, isLocal: f.report?.practice, weight: f.lastCatch?.weightKg,
      action: f.lastCatch?.landing?.action, quota: f.report?.quota, top: f.report?.mine, coins: m.progressStore.getCoins(),
      pass: f.pass.remainingCasts, tank: m.progressStore.getAquariumFish(), creel: m.progressStore.getFishCreel() };
  });
  const sync = async () => assert.ok((await page.evaluate(() => window.__MAP_STUDIO__.progressStore.flushPendingCloudSave())).ok);
  try {
    await mapEntrance(page, '龙城大钓场');
    await captureVenue(page, '钓场-大门');
    await page.keyboard.press('f');
    await page.waitForSelector('[data-waterboard] .lz-water-species');
    await captureVenue(page, '钓场-鱼情');
    await page.locator('[data-buy-tier=single]').click();
    await page.waitForFunction(() => window.__MAP_STUDIO__.fishing.getState().pass.remainingCasts === 5);
    await page.keyboard.press('Escape');
    await sync();
    assert.equal((await server()).fishing.pass.remainingCasts, 5);
    await walkDeck(page);
    // 记录主相机真正画到的竿和浮漂。移动端静态距离裁剪会在提交 GPU 前临时隐藏物体，
    // 仅检查 visible 属性不足以发现竿身消失。
    await page.evaluate(() => {
      const engine=window.__MAP_STUDIO__.engine;
      window.__drawnFishingParts = {};
      for (const part of ['RodLower','RodTip','Bobber']) {
        const obj=engine.scene.getObjectByName('LiujiangFishing'+part);
        const draw=obj.onAfterRender;
        obj.onAfterRender=function(...args) {
          if (args[2]===engine.camera) window.__drawnFishingParts[part]=true;
          draw.apply(this,args);
        };
      }
    });
    const watcher=await fixture.api('/api/auth/register',null,{username:'pierWatcher',password:fixture.credential,inviteCode:fixture.invite});
    assert.ok(watcher.token);
    const occupied=async()=> (await fixture.api('/api/fishing/state',watcher)).report.occupied;
    let res = await fishByKeyboard(page);
    if (res.tutorial) {
      await captureVenue(page, '钓场-教学');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(150);
      res = await fishByKeyboard(page, { start: '', onPhase: async s => {
        if (s === 'showcase') {
          await page.waitForTimeout(1090);
          assert.equal(await page.locator('#lz-day1-ribbon').isVisible(),false);
          await captureVenue(page, '钓场-举鱼');
        } else if (['cruise','run'].includes(s)) void captureVenue(page, '钓场-' + s);
      } });
    }
    assert.equal(res.phase, 'caught', res.error || JSON.stringify(res));
    await page.waitForSelector('.lz-weigh [data-choose=keep]');
    await page.waitForTimeout(450);
    await captureVenue(page, '钓场-称重');
    assert.deepEqual(await page.evaluate(()=>window.__drawnFishingParts),{RodLower:true,RodTip:true,Bobber:true});
    assert.deepEqual(await occupied(),['24']);
    const initial = await read();
    assert(!initial.isLocal);
    assert.equal(initial.pass, 4);
    assert.equal(initial.top.units, Math.round(initial.weight * 100));
    await page.click('.lz-weigh [data-choose=keep]');
    await page.waitForSelector('.lz-weigh [data-a=next]');
    await sync();
    const kept = await read();
    assert.equal(kept.action, 'keep');
    assert.equal(kept.tank.length, 1);
    assert.equal(kept.coins, initial.coins);
    assert.equal(kept.tank[0].weightKg, initial.weight);
    assert.equal((await server()).aquariumFish[0].catchId, kept.tank[0].catchId);
    await page.click('.lz-weigh [data-a=rank]');
    await page.waitForSelector('.lz-water-winner');
    await captureVenue(page, '钓场-单尾榜');
    await page.click('[data-tab=tank]');
    await page.waitForSelector('.lz-creel [data-choice=tank]');
    if (!await page.isVisible('[data-move=creel]')) await page.click('.lz-creel [data-choice=tank]');
    await page.click('[data-move=creel]');
    await page.waitForSelector('.lz-creel [data-choice=creel]');
    await sync();
    assert.equal((await server()).fishCreel[0].catchId, kept.tank[0].catchId);
    await captureVenue(page, '钓场-鱼护');
    await page.click('.lz-fish-tab[data-tab=rods]');
    const shotsReady = () => page.waitForFunction(() => {
      const shots = Array.from(document.querySelectorAll('.lz-tackle img[data-item-shot]'));
      return shots.length === 9 && shots.every(x=>x.naturalWidth > 0);
    },null,{timeout:9000});
    await shotsReady();
    assert.equal(await page.locator('.lz-tackle .lz-item-stage canvas').count(),1);
    await page.click('[data-item-id=carbon]');
    await page.click('[data-upgrade-level="2"]');
    await page.waitForFunction(() => window.__MAP_STUDIO__.fishing.getState().rodLevel === 2);
    await shotsReady();
    await captureVenue(page, '钓场-工坊');
    await page.click('[data-item-light]');
    assert.equal(await page.locator('.lz-tackle .lz-item-stage').getAttribute('data-dark'),'true');
    await page.click('[data-item-id=sonar_portable]');
    await page.waitForTimeout(240);
    await captureVenue(page, '钓场-探鱼器');
    await page.click('[data-item-id=bait_river_shrimp]');
    await page.click('[data-buy-bait=bait_river_shrimp]');
    await page.waitForFunction(() => window.__MAP_STUDIO__.progressStore.getFishingGearState().activeBaitId === 'bait_river_shrimp');
    await sync();
    const gear = await server();
    assert.equal(gear.fishingGear.baits.bait_river_shrimp, 10);
    assert.equal(gear.coins, kept.coins - 340);
    assert.equal(gear.fishing.rodLevel, 2);
    await page.click('[data-equip-bait=""]');
    await page.click('[data-equip-bait=bait_river_shrimp]');
    await page.click('[data-item-id=bamboo]');
    await page.click('[data-upgrade-level="1"]');
    await sync();
    assert.equal((await server()).fishingGear.activeRodId,'bamboo');
    for (let i=0;i<3;i++) {
      await page.click('[data-tab=tank]');
      assert.equal(await page.locator('.lz-item-stage canvas').count(),0);
      await page.click('.lz-fish-tab[data-tab=rods]');
      await shotsReady();
      assert.equal(await page.locator('.lz-item-stage canvas').count(),1);
    }
    console.log('PASS 九种钓具真 3D 缩略图、购置换装、明暗切换与反复开关只存在一个转台');
    await page.keyboard.press('Escape');
    assert.deepEqual(await occupied(),['24']);
    assert.equal(await page.locator('.lz-tackle .lz-item-stage canvas').count(),0);
    assert.equal(await page.locator('.lz-weigh [data-stage] canvas').count(),1);
    await page.click('.lz-weigh [data-a=exit]');
    await page.waitForSelector('#lz-day1-ribbon.show',{timeout:4500});
    for (let i=0;i<12&&(await occupied()).length;i++) await page.waitForTimeout(160);
    assert.deepEqual(await occupied(),[]);
    console.log('PASS 主镜头渲染竿身、竿尖和浮漂，跨称重/换鱼保留座位，离座实时开放');
    await load();
    const next = await read();
    assert.equal(next.tank.length, 0);
    assert.equal(next.creel[0].catchId, kept.tank[0].catchId);
    assert.equal(next.pass, 4);
    assert.equal(await page.evaluate(()=>window.__MAP_STUDIO__.fishing.getState().rodLevel),1);
    assert.equal(await page.evaluate(()=>window.__MAP_STUDIO__.progressStore.getFishingGearState().activeBaitId),'bait_river_shrimp');
    assert.equal(next.coins, gear.coins);
    assert.deepEqual(errors, []);
    console.log('PASS 正式包真实账号 · 购票、鱼情、控竿、服务端称重、单尾榜、收藏、移入鱼护、重登');
  } catch (e) {
    console.error('测试进度', await read());
    await captureVenue(page, '钓场-异常');
    throw e;
  } finally {
    await page.close();
  }
}
// 给隔离库补历史钓获，模拟晚场只剩鱼王或全场钓完。不指定下一竿、重量或胜负。
async function lateSession(fixture, actor, empty = false) {
  const {report}=await fixture.api('/api/fishing/state',actor);
  const visitor=await fixture.api('/api/auth/register',null,{ username:empty ? 'lastStock' : 'lateStock', password:fixture.credential, inviteCode:fixture.invite });
  assert.ok(visitor.token);
  const db=new DatabaseSync(join(fixture.dataDir,'liuzhou.db'));
  try {
    db.exec('BEGIN IMMEDIATE');
    const insert=db.prepare("INSERT INTO fishing_landings(id,day,uid,spot,fish,units,skill,price,stamp,action) VALUES(?,?,?,?,?,?,80,1,?,'release')");
    let n=0;
    for (const row of report.stock){
      const item=CATALOG_BY_ID.get(row.id);
      if (!empty && item.rarity==='boss') continue;
      let left=row.left;
      const min=Math.round(item.minWeight*100), max=Math.round(item.maxWeight*100);
      while (left>=min){
        const take=Math.min(max,left);
        insert.run((empty ? 'last-' : 'stock-')+(++n),report.day,visitor.user.id,CLUB_ID,item.id,take,report.serverTime-1);
        left-=take;
      }
    }
    db.exec('COMMIT');
  } finally { db.close(); }
  const live=(await fixture.api('/api/fishing/state',actor)).report;
  assert.equal(live.stock.filter(hasFish).length,empty ? 0 : 1);
}

async function touchTrial(fixture, browser) {
  const errors = [];
  const { page, actor } = await openVenuePlayer(browser, fixture, 'anglerTouch', {
    errors, mobile: true, profile: { tutorialsSeen: { fishing: true } },
  });
  const tap = selector => page.locator(selector).tap();
  const state = () => page.evaluate(() => {
    const m = window.__MAP_STUDIO__, s = m.fishing.getState();
    return { position:m.player.position.toArray(), phase:s.phase, bite:s.biteAlert, f:s.fight, tutorial:m.firstPlayTutorial.isOpen(),
      failure:s.failure, coins:m.progressStore.getCoins(), offer:s.lastCatch?.landing?.offer };
  });
  const session = await page.context().newCDPSession(page);
  const fingers = new Map();
  async function press(key, id, held) {
    if (fingers.has(id) === Boolean(held)) return;
    if (held) {
      const box = await page.locator('.lz-angle [data-a=' + key + ']').boundingBox();
      assert(box && box.height > 30 && box.y + box.height <= page.viewportSize().height, key);
      fingers.set(id, { id, x:box.x + box.width / 2, y:box.y + box.height / 2 });
    } else fingers.delete(id);
    await session.send('Input.dispatchTouchEvent', { type: held ? 'touchStart' : 'touchEnd', touchPoints:[...fingers.values()] });
  }
  async function playTouch(trophy) {
    const t0 = Date.now();
    const captured = new Set();
    while (Date.now() - t0 < 110000) {
      const s = await state();
      if (s.tutorial) { await tap('.fpt-cta'); continue; }
      if (['missed','retry','caught'].includes(s.phase)) break;
      const input = s.bite ? 1 : s.phase === 'reeling' ? reelInput(s.f) : 0;
      const mask = input & 6 ? input & 6 : input;
      const keys = ['reel', 'left', 'right'];
      // 换指时先抬起，避免浏览器把新触点的 touchend 发给刚按下的按钮。
      for (const held of [false, true]) {
        for (let i = 0; i < keys.length; i++) {
          if (Boolean(mask & (1 << i)) === held) await press(keys[i], i + 1, held);
        }
      }
      const phase = s.f?.state;
      if (['run','dive','rest','warn'].includes(phase) && !captured.has(phase)) {
        captured.add(phase);
        if (trophy) void captureVenue(page,'钓场-鱼王-'+phase);
        else if (phase==='run' || phase==='dive') void captureVenue(page,'钓场-手机反压');
      }
      await page.waitForTimeout(55);
    }
    const s = await state();
    assert.equal(s.phase, 'caught', JSON.stringify(s));
    return s;
  }
  try {
    await mapEntrance(page, '龙城大钓场', true);
    await tap('[data-touch-btn=interact]');
    await page.waitForSelector('[data-waterboard] .lz-water-winner');
    await captureVenue(page, '钓场-手机横屏渔讯');
    await tap('[data-buy-tier=single]');
    await page.waitForFunction(() => window.__MAP_STUDIO__.fishing.getState().pass.remainingCasts === 5);
    await tap('[data-action=close-ticket]');
    await walkTouch(page, session, 'a', () => {
      const { player: p, fishing: f } = window.__MAP_STUDIO__, a = f.clubInfo.anchor;
      return (p.position.x - a.x) * Math.cos(a.yaw) - (p.position.z - a.z) * Math.sin(a.yaw) > -0.44;
    });
    await walkTouch(page, session, 'w', () => {
      const { player: p, fishing: f } = window.__MAP_STUDIO__, a = f.clubInfo.anchor;
      return (p.position.x - a.x) * Math.sin(a.yaw) + (p.position.z - a.z) * Math.cos(a.yaw) > 7.98;
    });
    await tap('[data-touch-btn=interact]');
    const s = await playTouch(false);
    assert(s.offer > 0 && s.f.counters >= 1);
    await page.waitForTimeout(340);
    await captureVenue(page, '钓场-手机称重');
    await tap('.lz-weigh [data-choose=sell]');
    await page.waitForSelector('.lz-weigh [data-a=next]');
    assert.equal((await state()).coins, s.coins + s.offer);
    assert.equal((await fixture.api('/api/auth/me', actor)).profile.coins, s.coins + s.offer);
    const r = (await fixture.api('/api/fishing/state', actor)).report;
    assert.equal(r.top.length, 2);
    assert.equal(r.quota.sales, 1);
    await lateSession(fixture,actor);
    await tap('.lz-weigh [data-a=next]');
    await page.waitForFunction(()=>window.__MAP_STUDIO__.fishing.getState().phase!=='caught');
    const trophy=await playTouch(true);
    assert.ok(trophy.f?.required>=2 && trophy.f.counters>=trophy.f.required);
    await captureVenue(page,'钓场-手机鱼王');
    await tap('.lz-weigh [data-choose=keep]');
    await page.waitForSelector('.lz-weigh [data-a=next]');
    const fish=(await fixture.api('/api/auth/me',actor)).profile.aquariumFish;
    assert.equal(fish[0].rarity,'boss');
    assert.equal((await fixture.api('/api/fishing/state',actor)).report.quota.sales,1);
    console.log('PASS 晚场触控鱼王',fish[0].name,fish[0].weightKg,'kg · 实际反压',trophy.f.counters,'次 · 控竿',trophy.f.score);
    await tap('.lz-weigh [data-studio-act=theme]');
    assert.equal(await page.locator('.lz-weigh [data-short]').getAttribute('aria-pressed'),'false');
    await tap('.lz-weigh [data-a=rank]');
    await tap('.lz-fish-tab[data-tab=rods]');
    await tap('[data-item-id=bait_golden_tide]');
    await page.waitForFunction(()=> Array.from(document.querySelectorAll('.lz-tackle img')).every(x=>x.naturalWidth));
    await captureVenue(page, '钓场-手机工坊');
    await page.setViewportSize({width:390,height:844});
    await tap('[data-item-id=rod_bauhinia_legend]');
    await page.waitForTimeout(230);
    await captureVenue(page, '钓场-竖屏工坊');
    await tap('[data-action=close-codex]');
    await tap('.lz-weigh [data-a=exit]');
    await page.setViewportSize({width:844,height:390});
    await page.waitForFunction(()=>window.__MAP_STUDIO__.fishing.getState().phase==='idle');
    await mapEntrance(page, '龙城大钓场', true);
    await tap('[data-touch-btn=interact]');
    await page.waitForSelector('[data-buy-tier=daypass]:enabled');
    await lateSession(fixture,actor,true);
    await page.waitForFunction(()=>document.querySelectorAll('[data-buy-tier]:disabled').length===2,null,{timeout:18000});
    assert.match(await page.locator('.lz-fish-ticket-notice').innerText(),/今日已钓完/);
    assert.equal(await page.locator('.lz-fish-ticket-ov [data-waterboard] .lz-water-species small').filter({hasText:'已钓完'}).count(),6);
    await captureVenue(page,'钓场-暂停购票');
    await tap('[data-action=close-ticket]');
    assert.deepEqual(errors, []);
    console.log('PASS 模拟触屏 · 地图与购票、按住收线、松线反压、称重、限额回收、两账号榜单');
  } catch (e) {
    console.error('触屏进度', await state());
    await captureVenue(page, '钓场-触屏异常');
    throw e;
  } finally {
    await session.detach();
    await page.close();
  }
}


await withLocalServer(async fixture => {
  const browser = await launchVenueBrowser();
  try { await trial(fixture, browser); await touchTrial(fixture, browser); } finally { await browser.close(); }
});

