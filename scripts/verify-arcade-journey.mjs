import assert from 'node:assert/strict';
import { withLocalServer } from './lib/localFixture.mjs';
import { launchVenueBrowser, openVenuePlayer, captureVenue } from './lib/playVenue.mjs';
import { arcadeWalk } from './lib/playArcade.mjs';
import { ARCADE } from '../src/game/arcade/ArcadePlan.js';

async function sight(page, peer, hidden) {
  await page.waitForFunction(([id,key,hide]) => {
    const m=window.__MAP_STUDIO__, root=m.engine.scene.getObjectByName('RemotePlayer_'+id);
    return root && root.visible === !hide && m.remotePlayers.getPeer(id)?.homeKey === key &&
      m.remotePlayers.getSightlineHiddenStats().hiddenPeers === (hide?1:0) &&
      document.body.classList.contains('lz-game-focus') === hide;
  }, [peer,ARCADE.key,hidden],{timeout:10000});
}

const readBasket = page => page.evaluate(() => window.__MAP_STUDIO__.basketball3D.getState());
const readRing = page => page.evaluate(() => window.__MAP_STUDIO__.ringToss.getState());
const readCoins = page => page.evaluate(() => window.__MAP_STUDIO__.progressStore.getCoins());
const status = (page,label) => page.waitForFunction(v =>
  document.querySelector('[data-t=status]')?.textContent === v, label,{timeout:12000});
async function touch(session, type, box) {
  const {x,y,width,height}=box;
  await session.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[
    {id:7, x:x+width/2, y:y+height/2},
  ]});
}
async function shoot(page, session, power) {
  const box = session && await page.locator('[data-act=shoot]').boundingBox();
  if (session) await touch(session,'touchStart',box);
  else await page.keyboard.down('Space');
  try {
    await page.waitForFunction(p => window.__MAP_STUDIO__.basketball3D.getState().chargePower >= p, power,{timeout:3300});
  } finally {
    if (session) await touch(session,'touchEnd',box);
    else await page.keyboard.up('Space');
  }
}

async function play(fixture) {
  const browser = await launchVenueBrowser();
  const errors=[], players=[];
  try {
    const left = await openVenuePlayer(browser, fixture, 'arcadeDesk', {errors});
    players.push(left);
    const a=left.page;
    const aw=arcadeWalk(a);
    await aw.enter();
    await captureVenue(a,'电玩城-入口');
    const stats = await a.evaluate(()=>window.__MAP_STUDIO__.arcadeHall.stats());
    assert.equal(stats.stage.lights,0);
    assert.equal(stats.stage.shadows,0);
    assert.ok(stats.stage.meshes <= 100 && stats.stage.tris < 250000);
    console.log('PASS 入口、灯光、网格和三角面',stats.stage.meshes,stats.stage.tris);

    const right = await openVenuePlayer(browser, fixture, 'arcadeTouch', {errors, mobile:true});
    players.push(right);
    const b=right.page;
    const touchSession=await b.context().newCDPSession(b);
    const bw=arcadeWalk(b,touchSession);
    await bw.enter();
    const [idA,idB]=await Promise.all([a,b].map(p=>p.evaluate(()=>window.__MAP_STUDIO__.multiplayer.getSelfId())));
    const walk=code=>Promise.all([aw.approach(code),bw.approach(code)]);
    const mutual=(hideA=false,hideB=false)=>Promise.all([sight(a,idB,hideA),sight(b,idA,hideB)]);
    await mutual();
    await walk('A01');
    await captureVenue(b,'电玩城-同机');
    await aw.open('A01','play');
    await mutual(true,false);
    await captureVenue(a,'电玩城-投篮');
    // 先由一人投篮，另一人应能原地围观。对方也开局后只看到自己的球。
    const flying = b.waitForFunction(() => window.__MAP_STUDIO__.basketball3D.getState().remoteBalls > 0,null,{timeout:7200});
    await shoot(a,null,.577);
    await flying;
    await captureVenue(b,'电玩城-旁观');
    await bw.open('A01','play');
    await mutual(true,true);
    // 直接轻触画面上的左右篮筐选边，不应误当成蓄力出手。
    await b.touchscreen.tap(351,173);
    assert.equal((await readBasket(b)).spot,'左筐');
    await b.touchscreen.tap(493,159);
    assert.equal((await readBasket(b)).spot,'右筐');
    assert.equal((await readBasket(b)).shotsTaken,0);
    await shoot(b,touchSession,.58);
    await shoot(a,null,.735);
    await b.waitForTimeout(1360);
    await captureVenue(b,'电玩城-触控投篮');
    const result=await Promise.all([a,b].map(readBasket));
    assert.deepEqual(result.map(s=>s.shotsTaken),[2,1]);
    assert.deepEqual(result.map(s=>s.remoteBalls),[0,0]);
    assert.ok(result.some(s=>s.shotsMade>0));
    assert.equal(await a.evaluate(()=>window.__MAP_STUDIO__.player.avatar.visible),false);
    await a.keyboard.press('q');
    await a.keyboard.press('q');
    assert.equal((await readBasket(a)).spot,'左筐');
    await shoot(a,null,.58);
    // 连续投完整局，不修改游戏时钟。另一端停在同一机台，不满三球没有奖励或名次。
    let state = await readBasket(a);
    while (state.timeLeft > 1.7 && state.phase==='playing') {
      await a.waitForTimeout(470);
      await a.keyboard.press(state.lit==='左筐'?'q':'e');
      await shoot(a,null,.592);
      state = await readBasket(a);
    }
    await a.waitForFunction(()=>window.__MAP_STUDIO__.basketball3D.getState().phase==='summary');
    const final = await readBasket(a);
    assert.ok(final.shotsTaken > 10 && final.score>0);
    await a.waitForFunction(()=>document.querySelector('[data-el=sum-rank]')?.innerText.includes('全服第 1 名'));
    await captureVenue(a,'电玩城-投篮终场');
    const board=(await fixture.api('/api/leaderboard?board=basketball',left.actor));
    assert.equal(board.myEntry?.score,final.score);
    assert.equal(board.entries.length,1);
    assert.equal((await fixture.api('/api/leaderboard?board=basketball',right.actor)).myEntry,null);
    await b.waitForFunction(()=>window.__MAP_STUDIO__.basketball3D.getState().phase==='summary');
    assert.equal((await readBasket(b)).bestScore,0);
    assert.equal(await b.locator('[data-el=sum-rank]').isVisible(),false);
    await captureVenue(b,'电玩城-触控投篮终场');
    console.log('PASS 45 秒实投、点筐选边、收官压哨、核分与周榜',final.score,'分',final.shotsMade,'/',final.shotsTaken);
    // 记录按键释放所在的事件循环，避免低帧率时解锁迟到吞掉第一步。
    await a.evaluate(() => {
      window.addEventListener('keyup',e=>{
        if (e.code==='Escape') window.__lockAtExit = window.__MAP_STUDIO__.player.isMovementLocked;
      },{capture:true,once:true});
    });
    await a.keyboard.press('Escape');
    assert.equal(await a.evaluate(()=>window.__lockAtExit),false);
    await bw.press('.lz-bb3-btn[data-act=exit]:visible');
    await mutual();
    console.log('PASS 同台投篮 · 实时旁观，双方开局互不挡人或挡球，退出恢复',result.map(s=>s.shotsMade));

    await walk('B01');
    const entry = await readCoins(b);
    await bw.open('B01','play');
    await mutual(false,true);
    assert.equal(await readCoins(b),entry-20);
    await captureVenue(b,'电玩城-触控套圈');
    const viewport=b.viewportSize();
    const marker={x:viewport.width*.37,y:viewport.height*.49,width:0,height:0};
    const offset=viewport.width*.27/(.89*3.1);
    for (let i=0;i<5;i++) {
      const aim=(await readRing(b)).aimYaw;
      const wanted=i%2===0?.27:-.27;
      const end={...marker,x:marker.x+offset*(wanted-aim)/.27};
      await touch(touchSession,'touchStart',marker);
      await touch(touchSession,'touchMove',end);
      await touch(touchSession,'touchEnd',end);
      await b.waitForTimeout(215);
      if (!i) await captureVenue(b,'电玩城-套圈预览');
      await bw.press('[data-rt-throw]');
      await b.waitForFunction(n=>window.__MAP_STUDIO__.ringToss.getState().ringsLeft===n,4-i,{timeout:4200});
      if (i<4) await b.locator('[data-rt-throw]:enabled').waitFor();
    }
    await b.waitForFunction(()=>window.__MAP_STUDIO__.ringToss.getState().phase==='summary');
    const won = await b.evaluate(()=>window.__MAP_STUDIO__.ringToss.getCollectionSnapshot());
    assert.equal(won.plays,1);
    assert.equal(won.prizeIds.length,2);
    assert.equal((await readRing(b)).won,2);
    await b.waitForFunction(()=>{
      const photos = [...document.querySelectorAll('.lz-rt-summary [data-item-shot]')];
      return photos.length === 10 && photos.every(el=>el.naturalWidth > 0);
    },null,{timeout:9000});
    assert.equal(await b.locator('.lz-rt-summary .lz-item-stage canvas').count(),1);
    await captureVenue(b,'电玩城-套圈结算');
    await bw.press('.lz-rt-summary [data-item-light]');
    assert.equal(await b.locator('.lz-rt-summary .lz-item-stage').getAttribute('data-dark'),'true');
    if (!await b.locator('.lz-rt-coll-wrap').evaluate(el=>el.open)) await bw.press('.lz-rt-coll-head');
    await bw.press('.lz-rt-coll-grid [data-item-id=goose_king]');
    await b.waitForSelector('.lz-rt-summary [data-current=goose_king]');
    await b.setViewportSize({width:390,height:844});
    await b.locator('.lz-rt-awards').scrollIntoViewIfNeeded();
    await b.waitForTimeout(260);
    await captureVenue(b,'电玩城-套圈收藏');
    await b.setViewportSize(viewport);
    await bw.press('.lz-rt-sum-actions [data-rt-exit]');
    assert.equal(await b.locator('.lz-item-stage canvas').count(),0);
    await mutual();
    assert.equal(await a.evaluate(()=>window.__MAP_STUDIO__.ringToss.getCollectionSnapshot().prizeIds.length),0);
    console.log('PASS 同机套圈 · 触控预览、五次投掷、只扣一次入场费、两件各中一次和收藏隔离');

    await walk('C01');
    await captureVenue(a,'电玩城-棋桌');
    await bw.open('C01');
    assert.equal(await b.locator('[data-arc=duel]').innerText(),'等一位棋友');
    await aw.open('C01','duel');
    await status(a,'正在等棋友');
    await b.waitForFunction(()=>document.querySelector('[data-arc=duel]')?.textContent==='加入同桌');
    await bw.press('[data-arc=duel]');
    await status(a,'轮到你');
    await mutual(true,true);
    for (let i=0;i<9;i++) {
      const p = i%2?b:a, ui=i%2?bw:aw;
      await status(p,'轮到你');
      const cell=i%2?135+i:110+i/2;
      await ui.press('[data-cell="'+cell+'"]');
      if (i===5) await captureVenue(b,'电玩城-真人同桌');
      await ui.press('[data-t=confirm]');
    }
    await Promise.all([status(a,'你赢了'),status(b,'对手获胜')]);
    assert.equal(await b.locator('[data-cell].line').count(),5);
    await captureVenue(a,'电玩城-五子连珠');
    await aw.press('[data-t=cancel]');
    await bw.press('[data-t=cancel]');
    await mutual();
    console.log('PASS 真账号双端五子棋，九手同步胜负与连线');

    await walk('D01');
    const coins=await readCoins(b);
    await bw.open('D01','duel');
    await status(b,'正在等棋友');
    await a.waitForFunction(()=>window.__MAP_STUDIO__.arcadeHall.stats().occupied.mixc_D01===1);
    await captureVenue(a,'电玩城-同桌等候');
    await aw.open('D01','duel');
    await status(b,'轮到你');
    await bw.press('[data-cell="4"]');
    await bw.press('[data-t=confirm]');
    await status(a,'轮到你');
    await aw.press('[data-cell="9"]');
    await aw.press('[data-t=confirm]');
    await status(b,'轮到你');
    assert.equal(await b.locator('[data-cell].down').count(),30);
    await captureVenue(b,'电玩城-真人暗棋');
    await aw.press('[data-t=leave]');
    await aw.press('[data-t=yes]');
    await status(b,'你赢了');
    await bw.press('[data-t=cancel]');
    assert.equal(await readCoins(b),coins);
    await mutual();
    console.log('PASS 暗棋翻子、双方颜色、主动认输、重新开放棋桌和免费对弈');

    await aw.open('D01','solo');
    await aw.press('[data-cell="10"]');
    await aw.press('[data-t=confirm]');
    await status(a,'轮到你');
    assert.equal(await a.locator('[data-cell].down').count(),30);
    await a.keyboard.press('Escape');
    await aw.press('[data-t=yes]');
    await Promise.all([aw.exit(),bw.exit()]);
    assert.equal(await a.evaluate(()=>window.__MAP_STUDIO__.player.isInputLocked),false);
    assert.equal(await b.evaluate(()=>window.__MAP_STUDIO__.player.isInputLocked),false);
    await left.load();
    assert.equal(await a.evaluate(()=>window.__MAP_STUDIO__.progressStore.getBasketballBest()),final.score);
    assert.equal((await fixture.api('/api/auth/me',left.actor)).profile.basketballBest,final.score);
    assert.deepEqual(errors,[]);
    console.log('PASS 陪练出招、键鼠与触控从室内返回北门、键位恢复，零页面错误');
  } catch (e) {
    for (const [i,p] of players.entries()) {
      await captureVenue(p.page,'电玩城-异常'+i).catch(()=>{});
      console.error('现场',i,await p.page.evaluate(()=>{
        const m=window.__MAP_STUDIO__;
        return { pos:m.player.position.toArray(), yaw:m.player.lookYaw,
          lock:m.player.isInputLocked, here:m.arcadeHall?.key, prompt:m.arcadeHall?.prompt()?.label,
          active:m.arcadeHall?.focused, hidden:m.remotePlayers?.getSightlineHiddenStats(), peers:m.remotePlayers.getPeers().map(p=>[p.nick,p.homeKey]),
          shots:m.basketball3D?.getState(),ring:m.ringToss?.getState(),table:document.querySelector('.lz-arcade')?.innerText.slice(-220) };
      }).catch(()=>null));
    }
    throw e;
  } finally { await browser.close(); }
}
await withLocalServer(play);

