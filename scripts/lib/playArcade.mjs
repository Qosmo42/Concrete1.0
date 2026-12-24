import assert from 'node:assert/strict';
import { ARCADE, MACHINES } from '../../src/game/arcade/ArcadePlan.js';
import { captureVenue, mapEntrance, walkKey, walkTouch } from './playVenue.mjs';

// 从地图门口开始。所有移动均用方向键或摇杆，不读写角色变换矩阵。
export function arcadeWalk(page, session = null) {
  const mobile = !!session;
  const interact = () => mobile ? page.tap('[data-touch-btn=interact]') : page.keyboard.press('f');
  const press = selector => page.locator(selector).first()[mobile ? 'tap' : 'click']();
  async function move(key,condition,arg,timeout=24000) {
    try {
      if (mobile) await walkTouch(page,session,key,condition,arg,timeout);
      else await walkKey(page,key,condition,arg,timeout);
    } catch(error) {
      const state = await page.evaluate(() => {
        const {player:p,arcadeHall:h} = window.__MAP_STUDIO__;
        return { position:p.position.toArray(), yaw:p.facingYaw, inputLock:p.isInputLocked, movementLock:p.isMovementLocked,
          focused:h.focused, prompt:h.prompt()?.id, classes:document.body.className,
          focus:document.activeElement?.tagName + '.' + document.activeElement?.className };
      });
      console.error('电玩城移动失败', {key,arg,mobile,state});
      await captureVenue(page,'电玩城-移动异常-' + key);
      throw error;
    }
  }

  async function enter() {
    await mapEntrance(page, ARCADE.name, mobile);
    await move('w', () => {
      const m = window.__MAP_STUDIO__;
      return m.indoorManager.getNearbyPrompt(m.player.position)?.id === 'arcade-entry';
    });
    await interact();
    await page.waitForFunction(() => window.__MAP_STUDIO__.arcadeHall.stats().inside);
    await page.waitForTimeout(670);
  }

  async function along(axis, target) {
    const p = await page.evaluate(key => window.__MAP_STUDIO__.player.position[key],axis);
    if (Math.abs(target-p) < 0.52) return;
    const sign = p < target ? 1 : -1;
    const key = axis === 'z' ? sign < 0 ? 'w' : 's' : sign < 0 ? 'a' : 'd';
    await move(key, ([a,t,d]) => (window.__MAP_STUDIO__.player.position[a]-t)*d >= -0.36,[axis,target,sign]);
  }

  async function approach(code) {
    const s = MACHINES.find(x => x.code === code);
    assert.ok(s);
    // 沿过道接近机台，避开不同排的椅子和分隔墙。
    const z = await page.evaluate(() => window.__MAP_STUDIO__.player.position.z);
    if (Math.abs(z - s.line.z) > 1) {
      await along('x', ARCADE.x);
      await along('z', s.line.z);
    }
    await along('x',s.line.x);
    await page.waitForFunction(id => window.__MAP_STUDIO__.arcadeHall.prompt()?.id === id,s.id,{timeout:3500});
  }

  async function open(code, action) {
    await interact();
    const card = page.locator('.lz-arc-card');
    await card.waitFor({state:'visible'});
    assert.ok((await card.innerText()).includes(code));
    if (action) await press('[data-arc=' + action + ']');
  }

  async function exit() {
    await along('x', ARCADE.x);
    await move('s', () => {
      const m = window.__MAP_STUDIO__;
      return m.indoorManager.getNearbyPrompt(m.player.position)?.id === 'arcade-exit';
    });
    await interact();
    await page.waitForFunction(() => !window.__MAP_STUDIO__.arcadeHall.stats().inside);
    await page.waitForTimeout(430);
  }
  return { enter, approach, open, press, interact, exit, along };
}

