// 新人走出 1802 后通过真实键鼠或触点输入完成交互。观景台用独立的北门起点，电梯往返均在游戏内触发。
import assert from 'node:assert/strict';

async function turnToDoor(page, mobile) {
  if (!mobile) {
    await page.mouse.move(150, 400);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(1260, 400, { steps: 15 });
    await page.mouse.up({ button: 'right' });
    return;
  }
  const cdp = await page.context().newCDPSession(page);
  try {
    for (let i = 0; i < 2; i++) {
      const move = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x ? [{ x, y: 162 }] : [] });
      await move('touchStart', 450);
      for (let j = 1; j <= 9; j++) await move('touchMove', 450 + 38 * j);
      await move('touchEnd');
    }
  } finally {
    await cdp.detach();
  }
}
async function walkToShop(page) {
  await page.keyboard.down('KeyW');
  await page.keyboard.down('KeyD');
  try {
    await page.waitForFunction(
      () => {
        const M = window.__MAP_STUDIO__,
          p = M.player.position;
        return (
          p.z >= 362 &&
          !M.indoorManager.getNearbyPrompt(p) &&
          M.o2oMerchants.getNearestInteractable(p)?.merchantId === 'lobby'
        );
      },
      null,
      { timeout: 5000 }
    );
  } finally {
    await page.keyboard.up('KeyD');
    await page.keyboard.up('KeyW');
  }
}
async function walkToBike(page) {
  const cdp = await page.context().newCDPSession(page);
  const b = await page.locator('[data-touch-stick]').boundingBox();
  const touch = (type, dx, dy) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x: b.x + b.width * (0.5 + dx), y: b.y + b.height * (0.5 + dy) }],
    });
  try {
    await touch('touchStart', 0, 0);
    for (let i = 0; i < 56; i++) {
      const { theta, available } = await page.evaluate(() => {
        const M = window.__MAP_STUDIO__,
          p = M.player.position,
          b = M.player.bikeState;
        return {
          theta: Math.atan2(b.x - p.x, b.z - p.z) - M.player.lookYaw,
          available: M.player.getTouchVehicleContext()?.action === 'mount',
        };
      });
      if (available) break;
      await touch('touchMove', -0.32 * Math.sin(theta), -0.32 * Math.cos(theta));
      await page.waitForTimeout(80);
    }
  } finally {
    await touch('touchEnd');
    await cdp.detach();
  }
}
async function measure(page, ms) {
  return page.evaluate(async (ms) => {
    const M = window.__MAP_STUDIO__,
      frame = () => new Promise((r) => requestAnimationFrame(r)),
      calls = [],
      intervals = [],
      triangles = [];
    const t0 = await frame();
    let last = t0;
    do {
      const t = await frame();
      calls.push(M.engine._lastFrameCalls);
      triangles.push(M.engine._lastFrameTriangles);
      intervals.push(t - last);
      last = t;
    } while (last - t0 < ms);
    const pct = (list, p) => list.sort((a, b) => a - b)[Math.floor(list.length * p)];
    return {
      ms: Math.round(last - t0),
      count: calls.length,
      fps: +((1000 * calls.length) / (last - t0)).toFixed(1),
      medianCalls: pct(calls, 0.5),
      triangles: pct(triangles, 0.5),
      p95: +pct(intervals, 0.95).toFixed(1),
      p99: +pct(intervals, 0.99).toFixed(1),
      max: +Math.max(...intervals).toFixed(1),
    };
  }, ms);
}
function night() {
  const M = window.__MAP_STUDIO__;
  M.setTimeOfDay('night');
  M.setWeather('clear', { lock: true });
  M.otherworld.setEnabled(true, { silent: true });
  M.otherworld.setWhalePhase(0.35);
}
export async function playJourney({ page, press, shot, mobile, username, fixture, check, initial, duration }) {
  const { api, admin, credential, merchant } = fixture;
  const button = page.locator('[data-touch-btn="interact"]');
  const interact = async () => (mobile ? button.tap({ timeout: 5000 }) : page.keyboard.press('KeyF'));
  const balance = () => page.evaluate(() => window.__MAP_STUDIO__.progressStore.getCoins());
  // 同一存档、同一位置，分别验证窄屏、常规手机与平板，最后恢复原视口。
  const layout = async (step, matrix = false) => {
    if (!mobile) return;
    const initialView = page.viewportSize();
    const sizes = [[initialView.width, initialView.height]];
    if (matrix) sizes.push([568, 320], [667, 375], [740, 360], [1024, 768]);
    for (const [width, height] of sizes) {
      if (width !== initialView.width) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(400);
      }
      const { active, overlaps, viewport, covered } = await page.evaluate(() => {
        const { active, overlaps, viewport } = window.__MAP_STUDIO__.touchControls.getLayoutRects();
        const covered = [];
        for (const item of document.querySelectorAll(
          '[data-touch-btn], [data-touch-stick], .d1-expand, .d1-collapse, [data-income-route]'
        )) {
          if (
            !item.checkVisibility({ opacityProperty: true }) ||
            item.disabled ||
            getComputedStyle(item).pointerEvents === 'none'
          )
            continue;
          const r = item.getBoundingClientRect();
          if (!r.width || !r.height) continue;
          const atCenter = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
          if (!atCenter || !item.contains(atCenter)) covered.push(item.dataset.touchBtn || item.className);
        }
        return { active, overlaps, viewport, covered };
      });
      check(
        '横屏 ' + step + ' ' + width + '×' + height + ' 操作区无遮挡',
        active && viewport.width === width && viewport.height === height && !overlaps.length && !covered.length,
        { overlaps, covered }
      );
      if (width === 568 && matrix) await shot('compact-' + step);
    }
    if (matrix) {
      await page.setViewportSize(initialView);
      await page.waitForTimeout(400);
    }
  };
  await page.waitForTimeout(600);
  await page.fill('#reg-name', mobile ? '柳江新居民' : '柳州新邻居');
  await press('.reg-next');
  await page.waitForSelector('[data-cc-submit]');
  await page.waitForTimeout(600);
  await press('[data-cc-submit]');
  await press('[data-idc-shoot]');
  await page.waitForSelector('[data-idc-go]');
  await page.waitForTimeout(500);
  const gift = await page.innerText('[data-starting-coins]');
  await shot('card');
  await press('[data-idc-go]');
  await page.waitForFunction(() => {
    const M = window.__MAP_STUDIO__,
      el = document.getElementById('lz-onboarding-curtain');
    return (
      M.indoorManager?.isIndoors?.() &&
      M.player.enabled &&
      (!el || el.style.display === 'none' || el.hidden) &&
      M.multiplayer.getSelfId()
    );
  });
  await page.waitForTimeout(950);
  const hud = await page.innerText('#lz-hud [data-money]');
  check(
    '通行证、1802 首次读档与 HUD 一致',
    gift.includes('¥' + initial) && (await balance()) === initial && hud === '¥' + initial,
    [gift, hud]
  );
  await shot('apartment');
  await layout('公寓', true);
  await turnToDoor(page, mobile);
  await page.waitForFunction(
    () => {
      const M = window.__MAP_STUDIO__;
      return M.indoorManager.getNearbyPrompt(M.player.position)?.id === 'apt-door-exit';
    },
    null,
    { timeout: 4000 }
  );
  await page.waitForTimeout(400);
  await interact();
  await page.waitForFunction(() => !window.__MAP_STUDIO__.indoorManager.isIndoors(), null, { timeout: 5000 });
  await page.waitForTimeout(1300);
  if (mobile) {
    await walkToBike(page);
    await page.waitForTimeout(350);
    await shot('bike');
    await layout('门店与骑车', true);
    const vehicle = page.locator('[data-touch-btn="vehicle"]');
    check(
      '场景交互与首骑都有可用入口',
      (await vehicle.isVisible()) && (await vehicle.innerText()).includes('骑行') && (await button.isVisible())
    );
    await vehicle.tap({ timeout: 5000 });
    await page.waitForFunction(() => window.__MAP_STUDIO__.player.mode === 'ride', null, { timeout: 6000 });
    await page.waitForTimeout(1500);
    const close = page.locator('.fpt-cta');
    if (await close.isVisible()) await close.tap();
    await page.waitForTimeout(550);
    await shot('riding');
    await layout('速度表', true);
    check('首骑只增加 90 柳币', (await balance()) === initial + 90);
    await interact();
    await page.waitForFunction(() => window.__MAP_STUDIO__.player.mode === 'foot', null, { timeout: 4000 });
    await page.waitForTimeout(450);
  } else await walkToShop(page);
  await page.waitForTimeout(450);
  if (mobile) {
    await press('.d1-expand');
    await page.waitForTimeout(300);
    await layout('赚钱路线', true);
    await shot('guide');
    const income = page.locator('[data-income-route]');
    check(
      '首骑后按实际余额显示距夜宵车的差额',
      (await page.innerText('.d1-subbar-goal')).includes('1,710') && (await income.innerText()) === '去钓场挑战'
    );
    await income.tap();
    const route = await page.evaluate(() => {
      const m = window.__MAP_STUDIO__;
      const target = m.day1Director.getState().navigationBeacon;
      const pier = m.fishing.getClubEntrancePos();
      return { target, distance: target ? Math.hypot(target.x - pier.x, target.z - pier.z) : null };
    });
    check('触摸赚钱入口定位到实际钓台入口', route.distance === 0 && (await income.innerText()) === '取消导航', route);
    await income.tap();
    check(
      '再次触摸取消赚钱导航',
      await page.evaluate(() => !window.__MAP_STUDIO__.day1Director.getState().navigationBeacon)
    );
    await press('.d1-collapse');
    await page.waitForTimeout(350);
  }
  await shot('entrance');
  await interact();
  await page.waitForSelector('[data-o2o-claim]', { timeout: 6000 });
  await page.waitForTimeout(400);
  await shot('shop');
  const offer = page.waitForRequest((r) => r.url().endsWith('/claim') && r.method() === 'POST');
  await press('[data-o2o-claim]');
  check(
    '兑换使用点击时看到的券面版本',
    (await offer).headers()['x-coupon-offer'] === merchant.coupons[0].offerRevision &&
      Boolean(merchant.coupons[0].offerRevision)
  );
  await page.waitForSelector('[data-o2o-copy]', { timeout: 8000 });
  await shot('claimed');
  const code = await page.getAttribute('[data-o2o-copy]', 'data-o2o-copy');
  const expected = initial + (mobile ? 90 : 0) - 50;
  const redeemed = await api('/api/admin/o2o/coupons/redeem', admin, { code });
  check(
    '领券扣 50 币，门店核销成功',
    (await balance()) === expected && redeemed.claim?.status === 'redeemed',
    await balance()
  );
  await page.waitForFunction(
    (code) => window.__MAP_STUDIO__.progressStore.getCoupons().some((c) => c.code === code && c.status === 'redeemed'),
    code,
    { timeout: 8000 }
  );
  check('同一券码只能核销一次', (await api('/api/admin/o2o/coupons/redeem', admin, { code })).status === 409);
  await page.waitForTimeout(650);
  check(
    '已核销券显示核销时刻并撤下复制按钮',
    !(await page.locator('[data-o2o-copy]').count()) && (await page.innerText('.o2o-voucher')).includes('核销于')
  );
  await shot('redeemed');
  await press('button[data-o2o-close]');
  await page.evaluate(async () => {
    const M = window.__MAP_STUDIO__;
    await M.ensureWorldHydrated({ all: true });
    M.maanshanScenic.teleportToNorthGate();
  });
  await page.evaluate(night);
  await page.waitForTimeout(2200);
  await page.evaluate(() => window.__MAP_STUDIO__.o2oMerchants.flushAnalytics());
  const summary = await api('/api/admin/o2o/analytics?days=7', admin);
  const ledger = summary.summary?.byMerchant.filter((m) => m.targetId === merchant.id);
  assert.equal(ledger?.length, 1);
  const stats = ledger[0];
  const fields = [
    'visits',
    'uniqueUsers',
    'visitorsWhoClaimed',
    'couponViews',
    'couponClaims',
    'couponRedemptions',
    'redeemedFromClaims',
  ];
  check(
    '每名玩家一次到访、浏览、领券和核销，单门店单行',
    fields.every((k) => stats[k] === (mobile ? 2 : 1)),
    fields.map((k) => stats[k])
  );
  async function elevator(up) {
    if (mobile) {
      check(
        '电梯单一触控入口 ' + (up ? '上山' : '下山'),
        (await button.innerText()).includes(up ? '上山' : '下山') &&
          !(await page.locator('#lz-interact-prompt').isVisible())
      );
      await layout(up ? '山脚' : '山顶');
    }
    await interact();
    await page.waitForFunction(() => window.__MAP_STUDIO__.maanshanScenic.getState().mode === 'elevator', null, {
      timeout: 4000,
    });
    await page.waitForFunction((up) => {
      const M = window.__MAP_STUDIO__;
      return (
        M.maanshanScenic.getState().mode === 'none' && (up ? M.player.position.y > 170 : M.player.position.y < 100)
      );
    }, up);
  }
  await shot('base');
  await elevator(true);
  await page.waitForTimeout(1250);
  await shot('arrival');
  await page.evaluate(night);
  await page.waitForTimeout(3200);
  await shot('summit');
  const view = await page.evaluate(() => {
    const M = window.__MAP_STUDIO__,
      c = M.engine.camera;
    return {
      position: M.player.position.toArray(),
      camera: c.position.toArray(),
      fov: c.fov,
      tier: M.perfManager.getTier(),
      touch: M.touchControls.isActive(),
      sky: M.engine.getTimeOfDay(),
      otherworld: M.otherworld.isEnabled(),
      lod: M.luobozhouSunsetBar.getLodState(),
    };
  });
  check(
    '夜间观景台与远景细节筛选已激活',
    view.sky === 'night' &&
      view.otherworld &&
      view.touch === mobile &&
      view.tier === (mobile ? 'mobile' : 'high') &&
      view.lod.hidden > 0 &&
      view.lod.threshold === (mobile ? 1 : 2),
    view.lod.hidden
  );
  const frames = await measure(page, duration);
  await elevator(false);
  check('观光电梯往返后余额不变', (await balance()) === expected);
  if (!mobile) {
    await page.keyboard.press('Escape');
    await page.click('[data-m="logout"]', { timeout: 6000 });
    await page.waitForFunction(() => !window.__MAP_STUDIO__.authClient.isLoggedIn());
    await page.click('[data-action="enter"]:visible', { timeout: 6000 });
    await page.fill('#am-login-user', username);
    await page.fill('#am-login-pass', credential);
    await page.click('[data-am-submit]:visible');
    await page.waitForFunction(
      () => window.__MAP_STUDIO__.indoorManager.isIndoors() && window.__MAP_STUDIO__.player.enabled,
      null,
      { timeout: 15000 }
    );
    await page.waitForTimeout(950);
    await shot('relogin');
    check(
      '重登后余额与已核销券都正确',
      (await balance()) === expected &&
        (await page.evaluate(
          (code) =>
            window.__MAP_STUDIO__.progressStore.getCoupons().some((c) => c.status === 'redeemed' && c.code === code),
          code
        ))
    );
  }
  return { view, frames, stats, coins: expected };
}
