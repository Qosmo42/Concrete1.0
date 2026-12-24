import { chromium } from 'playwright-core';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { routeLocalAssets } from './routeLocalAssets.mjs';
import { useGroundScene } from './verificationTrace.mjs';

export async function launchVenueBrowser() {
  const executablePath = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', chromium.executablePath(),
  ].find(p => p && existsSync(p));
  return chromium.launch({ executablePath, headless: true, args: ['--enable-unsafe-swiftshader',
    '--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows'] });
}

export async function openVenuePlayer(browser, { api, invite, url, credential }, username, { mobile, errors, profile, beforeLoad } = {}) {
  const actor = await api('/api/auth/register', null, { username, password: credential, inviteCode: invite });
  assert(actor.token, actor.error);
  const save = await api('/api/profile/save', actor, {
    profile: { ...actor.profile, name: username, initialized: true, hasExitedApartment: true, ...profile },
    baseRevision: actor.saveRevision,
  });
  assert(save.ok && !save.clamped, save.error);
  await beforeLoad?.(actor);
  const page = await browser.newPage(mobile ?
    { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 } :
    { viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(12000);
  await routeLocalAssets(page, url);
  page.on('pageerror', e => { errors?.push(e.message); console.log('页面异常', e.message.slice(0, 180)); });
  page.on('console', m => {
    if (m.type() === 'error' || /GL_INVALID|CONTEXT_LOST|Shader Error/.test(m.text())) {
      console.log('浏览器', m.text().slice(0, 215));
      errors?.push(m.text().slice(0, 215));
    }
  });
  await page.addInitScript(([url, token]) => {
    if (location.origin === url) localStorage.setItem('lz_auth_token_v1', token);
  }, [url, actor.token]);
  async function load() {
    await page.goto(url + '/?autostart=1&quality=' + (mobile ? 'mobile' : process.env.VENUE_QUALITY || 'mobile'), { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(() => window.__MAP_STUDIO__?.ready, null, { timeout: 160000 });
    console.log('城市就绪', username, await page.evaluate(() => {
      const m = window.__MAP_STUDIO__;
      return { enabled: m.player.enabled, auth: m.authClient?.isLoggedIn?.(), online: !!m.multiplayer.getSelf()?.userId };
    }));
    await page.waitForFunction(id => {
      const m = window.__MAP_STUDIO__;
      return m?.ready && m.multiplayer?.getSelf()?.userId === id && m.player.enabled && !document.getElementById('loading');
    }, actor.user.id, { timeout: 31000 }).catch(async e => {
      await captureVenue(page,'进城异常');
      throw e;
    });
    await page.evaluate(useGroundScene);
    await page.waitForTimeout(800);
  }
  await load();
  return { page, actor, load };
}

export async function captureVenue(page, name) {
  const out = process.env.VERIFY_ARTIFACTS;
  if (!out) return;
  await mkdir(out, { recursive: true });
  await page.screenshot({ path: join(out, name + '.jpg'), quality: 94, animations: 'disabled', timeout: 18000 });
}

// 只使用玩家可见的地图入口，进场后使用真实按键和触点。
export async function mapEntrance(page, text, mobile = false) {
  if (mobile) await page.tap('[data-touch-btn=map]');
  else await page.keyboard.press('m');
  await page.locator('[data-wmap-q]').fill(text);
  const first = page.locator('[data-wmap-tp="0"]');
  assert.ok((await first.locator('../..').innerText()).includes(text));
  await first[mobile ? 'tap' : 'click']();
  await page.waitForTimeout(1400);
}

export async function walkKey(page, code, condition, arg, timeout = 13000) {
  await page.keyboard.down(code);
  try {
    await page.waitForFunction(condition, arg, { timeout });
  } finally {
    await page.keyboard.up(code);
  }
  await page.waitForTimeout(280);
}


export async function walkTouch(page, session, direction, condition, arg, timeout = 16000) {
  const stick = page.locator('[data-touch-stick]');
  await stick.waitFor({ state:'visible' });
  const b = await stick.boundingBox();
  const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
  const [dx, dy] = { a:[-1,0], d:[1,0], w:[0,-1], s:[0,1] }[direction];
  const move = (type, x, y) => session.send('Input.dispatchTouchEvent', {
    type, touchPoints:type === 'touchEnd' ? [] : [{ id:1, x, y }],
  });
  await move('touchStart', cx, cy);
  try {
    await move('touchMove', cx + dx * b.width * 0.36, cy + dy * b.width * 0.36);
    await page.waitForFunction(condition, arg, { timeout });
  } finally {
    await move('touchEnd');
  }
  await page.waitForTimeout(300);
}
