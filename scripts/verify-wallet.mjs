#!/usr/bin/env node
/**
 * npm run verify:wallet
 * 隔离的本地 SQLite、HTTP/WS 和 Chromium 真实组件回归。
 * 只终止本脚本启动的子进程，包含模拟崩溃和正常停服后的重启。
 */
import { chromium } from 'playwright-core';
import { createSqliteStore } from '../server/SqliteStore.mjs';
import { MATCH_VERSION } from '../src/game/TableRules.js';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

const root = fileURLToPath(new URL('../', import.meta.url));
const executablePath = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  chromium.executablePath(),
].find((p) => p && existsSync(p));
if (!executablePath) throw Error('没有找到 Chrome，请用 CHROME_PATH 指定浏览器路径。');
const temp = mkdtempSync(join(tmpdir(), 'liuzhou-local-qa-'));
const credential = randomBytes(12).toString('hex');
const rows = [],
  pageErrors = [];
let server, browser, db, url, merchant, invite, exited, largeWallet, staleMerchant;
function check(title, passed, info) {
  rows.push({ title, passed: Boolean(passed) });
  console.log(passed ? '[通过]' : '[未通过]', title, JSON.stringify(info));
}
async function openPort() {
  const probe = createServer();
  await new Promise((resolve, reject) => probe.once('error', reject).listen(0, '127.0.0.1', resolve));
  const { port } = probe.address();
  await new Promise((resolve) => probe.close(resolve));
  return port;
}
function seed() {
  db = createSqliteStore({ dataDir: temp });
  db.setOpsConfig('feature_flags', { o2o_coupons: true }, 'fixture');
  invite = db.adminCreateInviteBatch({ count: 1, maxUses: 48, prefix: 'QA' }).codes[0].code;
  const shop = db.createO2OMerchant({ name: '临时测试门店' }).merchant;
  db.createO2OCoupon({ merchantId: shop.id, title: '临时券', coinCost: 50, totalStock: 20, perUserLimit: 1 });
  merchant = db.getActiveO2OMerchants().find((m) => m.id === shop.id);
  const owner = db.registerUserAtomic({
    username: 'qawalletmany',
    usernameKey: 'qawalletmany',
    passwordSalt: 'test',
    passwordHash: 'test',
    skipInviteCheck: true,
    referralCodeGenerator: () => 'LARGEBAG',
  });
  const codes = [];
  for (const size of [51, 50]) {
    const many = db.createO2OCoupon({ merchantId: shop.id, title: '累计发券', perUserLimit: size }).coupon;
    for (let i = 0; i < size; i++) {
      const result = db.claimO2OCoupon(many.id, owner.user.id);
      if (!result.ok) throw Error(result.error);
      codes.push(result.claim.code);
    }
  }
  largeWallet = { token: owner.token, codes };
  const quoteShop = db.createO2OMerchant({ name: '改价测试门店' }).merchant;
  const quote = db.createO2OCoupon({ merchantId: quoteShop.id, title: '报价检查券', coinCost: 50, totalStock: 1 }).coupon;
  staleMerchant = db.getActiveO2OMerchants().find((m) => m.id === quoteShop.id);
  db.updateO2OCoupon(quote.id, { coinCost: 500, minSpendText: '满 100 元可用' });
  db.close();
  db = null;
}

async function stopServer(signal = 'SIGTERM') {
  if (!server || server.exitCode !== null || server.signalCode) return;
  server.kill(signal);
  await Promise.race([exited, delay(5000, null, { ref: false })]);
  if (server.exitCode === null && !server.signalCode) {
    server.kill('SIGKILL');
    await exited;
    throw Error('临时服务关闭超时');
  }
}

async function startServer({ paid = true } = {}) {
  const port = await openPort();
  url = 'http://127.0.0.1:' + port;
  server = spawn(process.execPath, ['server.mjs'], {
    cwd: root,
    env: {
      PATH: process.env.PATH,
      HOST: '127.0.0.1',
      PORT: String(port),
      DATA_DIR: temp,
      TZ: 'Asia/Shanghai',
      NODE_ENV: 'development',
      ENABLE_TABLE_STAKES: paid ? '1' : '0',
      ADMIN_INIT_PASSWORD: randomBytes(18).toString('hex'),
    },
    stdio: 'ignore',
  });
  exited = new Promise((resolve) => server.once('exit', resolve));
  let up = false;
  for (let n = 0; n < 120; n++) {
    if (server.exitCode !== null) break;
    try {
      up = (await fetch(url + '/api/health', { signal: AbortSignal.timeout(900) })).ok;
      if (up) break;
    } catch {
      /* 等待本地服务启动 */
    }
    await delay(90);
  }
  if (!up || server.exitCode !== null) throw Error('临时服务启动失败。');
}
async function client(name) {
  const p = await browser.newPage();
  p.setDefaultTimeout(15000);
  p.setDefaultNavigationTimeout(15000);
  p.on('pageerror', (e) => pageErrors.push(e.message.slice(0, 150)));
  await p.route('**/*', (route) => {
    const u = route.request().url();
    return u.startsWith(url + '/') ? route.continue() : route.abort();
  });
  await p.goto(url + '/api/health');
  await p.setContent(
    '<!doctype html><html><head><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script></head><body></body></html>'
  );
  await p.evaluate(
    async ({ name, invite, credential, merchant }) => {
      const { createAuthClient } = await import('/src/game/AuthClient.js');
      const { createPlayerProgressStore } = await import('/src/game/PlayerProgressStore.js');
      const { createO2OMerchantModal } = await import('/src/ui/O2OMerchantModal.js');
      const auth = createAuthClient();
      const progress = createPlayerProgressStore({ authClient: auth });
      const modal = createO2OMerchantModal({ authClient: auth, progressStore: progress });
      async function signup(username) {
        const a = await auth.register({ username, password: credential, inviteCode: invite });
        if (!a.ok) throw Error(a.error || '测试账号注册失败');
        progress.hydrateFromServer(a.profile, a.user.residentNo, a.saveRevision);
      }
      async function logout() {
        const result = await auth.logout();
        if (!result.ok) throw Error(result.error || '退出失败');
        modal.close();
        progress.clearForLogout();
      }
      function view() {
        return {
          coins: progress.getCoins(),
          coupons: progress.getCoupons().length,
          oldCodeVisible: !!document.querySelector('[data-o2o-copy]'),
          canClaim: !!document.querySelector('[data-o2o-claim]'),
        };
      }
      await signup(name);
      window.qa = { auth, progress, merchant, modal, signup, logout, view, base: progress.getCoins(), credential };
    },
    { name, credential, invite, merchant }
  );
  return p;
}
async function publicMessage() {
  const p = await client('qaresident');
  const start = await p.evaluate(async () => {
    const { createMultiplayerClient } = await import('/src/net/MultiplayerClient.js');
    const { createBarExperienceSystem } = await import('/src/game/BarExperienceSystem.js');
    const q = window.qa;
    const pos = { x: -51.83, y: 53.76, z: 347.7 };
    const mp = createMultiplayerClient({
      authClient: q.auth,
      requireAuth: true,
      autoConnect: false,
      getLocalState: () => ({ ...pos, mode: 'foot', yaw: 0 }),
      getPendingProgressSave: () => q.progress.getPendingCloudSave(),
    });
    const bar = createBarExperienceSystem({
      engine: {},
      player: { position: pos },
      authClient: q.auth,
      progressStore: q.progress,
      multiplayer: mp,
    });
    Object.assign(q, { mp, bar });
    mp.on('bar_dice_update', (m) => {
      bar.handleWsBarDiceUpdate(m);
      q.seen = true;
    });
    mp.connect();
    return { balance: q.base, rev: q.auth.getSaveRevision() };
  });
  await p.waitForFunction(() => window.qa.mp.getSelfId());
  const registration = await p.request.post(url + '/api/auth/register', {
    data: { username: 'qaseated', password: credential, inviteCode: invite },
  });
  const actor = await registration.json();
  if (!actor.token) throw Error('无法创建第二位测试玩家。');
  const joined = await p.request.post(url + '/api/bar/dice/join', {
    data: { tableId: 'dice_table_1' },
    headers: { Authorization: 'Bearer ' + actor.token },
  });
  if (!(await joined.json()).ok) throw Error('测试入座失败。');
  await p.waitForFunction(() => window.qa.seen);
  const next = await p.evaluate(async () => {
    const q = window.qa,
      balance = q.progress.getCoins(),
      rev = q.auth.getSaveRevision();
    q.progress.addXp(10, 'qa');
    await q.progress.flushCloudSave();
    const cloud = await q.auth.restoreSession();
    return { balance, rev, saved: cloud.profile?.coins, xp: cloud.profile?.xp };
  });
  check(
    '其他玩家入座后，未入座者余额与版本保持，获得经验后存档仍一致',
    start.balance === next.balance && start.rev === next.rev && next.saved === start.balance && next.xp >= 10,
    { start, next }
  );
  const limits = await p.evaluate(() => {
    const { auth, progress, bar } = window.qa;
    const balance = progress.getCoins(),
      rev = progress.getSaveRevision();
    function send(myCoins, mySaveRevision, userId = auth.getUser().id) {
      bar.handleWsBarDiceUpdate({
        table: { id: 'qa', phase: 'lobby', mySeatIndex: 0, seats: [{ userId }], myCoins, mySaveRevision },
      });
      return progress.getCoins();
    }
    return {
      balance,
      wrong: send(37, rev + 1, 'someone-else'),
      absent: send(null, rev + 1),
      zero: send(0, rev + 2),
      stale: send(38, rev + 1),
    };
  });
  check(
    '忽略非本人、空值和旧版本，仍接受本人合法零余额',
    limits.balance === limits.wrong && limits.balance === limits.absent && limits.zero === 0 && limits.stale === 0,
    limits
  );
  await p.close();
}
async function expiredResident() {
  const p = await client('qaexpirea');
  const results = await p.evaluate(async () => {
    const { auth, progress, credential } = window.qa;
    const { createResidentSession } = await import('/src/game/ResidentSession.js');
    const { createPlayerProgressStore, PROFILE_STORAGE_KEY } = await import('/src/game/PlayerProgressStore.js');
    const old = await auth.restoreSession();
    const oldToken = auth.getToken();
    let expired = 0,
      timerRuns = 0,
      closed = 0;
    const session = createResidentSession({
      authClient: auth,
      progressStore: progress,
      onExpired: () => {
        expired++;
        progress.clearForLogout({ preservePending: true });
      },
    });
    const belongsToA = session.capture();
    const firstTimedOut = !(await session.waitForWelcome(5));
    const waiting = session.waitForWelcome(2000);
    session.schedule('tutorial', 5, () => timerRuns++);
    session.schedule('tutorial', 1000, () => timerRuns++);
    progress.addCoins(90, 'qa:expired');
    const r = await fetch('/api/auth/logout', { method: 'POST', headers: { Authorization: 'Bearer ' + oldToken } });
    if (!r.ok) throw Error('无法模拟会话过期');
    await progress.flushPendingCloudSave();
    const interrupted =
      !(await waiting) && !auth.isLoggedIn() && !belongsToA() && !localStorage.getItem(PROFILE_STORAGE_KEY);
    await window.qa.signup('qaexpireb');
    const refused = !session.applyLogin(old) && progress.getCoins() === 600 && !progress.getPendingCloudSave();
    const newWelcome = session.waitForWelcome(2000);
    session.welcome();
    const welcomed = await newWelcome;
    const b = session.capture();
    await auth.restoreSession();
    const notCancelled = b();
    const close = () => {
      closed++;
      progress.clearForLogout();
    };
    const once = session.logout(close);
    const same = session.logout(close) === once;
    await once;
    session.dispose();
    const fresh = createPlayerProgressStore({ authClient: auth });
    const session2 = createResidentSession({ authClient: auth, progressStore: fresh });
    const back = await auth.login({ username: 'qaexpirea', password: credential });
    if (!session2.applyLogin(back)) throw Error('原账号恢复失败');
    await fresh.flushPendingCloudSave();
    const saved = await auth.restoreSession();
    session2.applyLogin(saved);
    await fresh.flushPendingCloudSave();
    const final = await auth.restoreSession();
    const clean = !Object.keys(localStorage).some((key) => key.startsWith(PROFILE_STORAGE_KEY + ':pending:'));
    await new Promise((resolve) => setTimeout(resolve, 1050));
    return {
      firstTimedOut,
      expired,
      interrupted,
      refused,
      welcomed,
      notCancelled,
      same,
      closed,
      timerRuns,
      saved: saved.profile.coins,
      final: final.profile.coins,
      clean,
    };
  });
  check(
    '401 结束旧会话及等待中的首包，原账号教程不跨号触发',
    results.firstTimedOut && results.expired === 1 && results.interrupted && results.timerRuns === 0,
    results
  );
  check(
    '新登录拒绝旧登录结果，正常资料刷新不取消新会话',
    results.refused && results.welcomed && results.notCancelled,
    results
  );
  check('重复点击退出只处理一次', results.same && results.closed === 1, results);
  check(
    '过期后换号再切回原居民，待同步的 90 柳币只恢复一次并清除草稿',
    results.saved === 690 && results.final === 690 && results.clean,
    results
  );
  await p.close();
}

async function changeAccount() {
  const p = await client('qafirst');
  await p.evaluate(() => window.qa.modal.open(window.qa.merchant));
  await p.click('[data-o2o-claim]');
  await p.waitForSelector('[data-o2o-copy]');
  const v = await p.evaluate(async () => {
    const q = window.qa;
    await q.logout();
    await q.signup('qasecond');
    q.modal.open(q.merchant);
    return q.view();
  });
  check('同页换号，B 只能看到自己的券包和领券按钮', !v.oldCodeVisible && v.coupons === 0 && v.canClaim, v);
  await p.close();
}
async function changedOffer() {
  const p = await client('qaquote');
  try {
    await p.evaluate((stale) => window.qa.modal.open(stale), staleMerchant);
    const btn = p.locator('[data-o2o-claim]');
    const price = await btn.innerText();
    const conflict = p.waitForResponse((r) => r.url().endsWith('/claim'));
    await btn.click();
    const response = await conflict;
    const first = await response.json();
    await p.waitForFunction(() => document.querySelector('[data-o2o-claim]')?.innerText.includes('¥500'));
    const view = await p.evaluate(() => window.qa.view());
    check(
      '旧价 50 的请求遇到改价 500，拒绝扣款并刷新券面',
      price.includes('¥50 ') && response.status() === 409 &&
        response.request().headers()['x-coupon-offer'] === staleMerchant.coupons[0].offerRevision &&
        first.code === 'offer_changed' && view.coins === 600 && view.coupons === 0 &&
        (await p.locator('.o2o-cp-min').innerText()).includes('满 100 元可用'),
      view
    );
    await btn.click();
    await p.waitForSelector('[data-o2o-copy]');
    const accepted = await p.evaluate(() => window.qa.view());
    check('再次点击新价格后只发一张券', accepted.coins === 100 && accepted.coupons === 1, accepted);
  } finally {
    await p.close();
  }
}
async function couponWallet() {
  const full = await api('/api/o2o/coupons/mine', largeWallet);
  const codes = new Set(full.items?.map((c) => c.code));
  check(
    '刷新保留超过 100 张的完整券包',
    codes.size === 101 && largeWallet.codes.every((code) => codes.has(code)),
    codes.size
  );
  const p = await client('qabagowner');
  try {
    await p.evaluate(async () => {
      const q = window.qa;
      const { createCouponWallet } = await import('/src/ui/CouponWallet.js');
      q.copies = [];
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async (value) => q.copies.push(value) },
      });
      q.wallet = createCouponWallet({
        authClient: q.auth,
        progressStore: q.progress,
        sfx: () => null,
        toast: () => {},
        onOpen: () => {},
        onClose: () => {},
      });
      q.modal.open(q.merchant);
    });
    await p.click('[data-o2o-claim]');
    await p.click('[data-o2o-copy]');
    await p.evaluate(() => {
      const q = window.qa;
      q.modal.close();
      q.progress.addCoupon({ code: 'MAIL-GIFT', title: '活动赠券', expiresAt: 1 });
      q.wallet.open();
    });
    await p.waitForFunction(() => document.querySelector('[data-oc-refresh]')?.textContent === '刷新核销状态');
    await p.click('[data-oc-copy^="LZCP-"]');
    const match = await p.evaluate(() => {
      const q = window.qa;
      return [
        q.copies.length,
        q.copies[0] === q.copies[1] && q.copies[0].startsWith('LZCP-'),
        q.wallet.activeCount(),
        q.progress.getCoupons().some((c) => c.code === 'MAIL-GIFT'),
      ];
    });
    check('券包与商户页复制同一张本人的券，保留活动券且不把过期券计入角标', match.join() === '2,true,1,true', match);
    const stale = await p.evaluate(async () => {
      const q = window.qa;
      const previous = window.fetch;
      const { copyOwnedCoupon } = await import('/src/ui/CouponWallet.js');
      let arrived, release;
      const gotReply = new Promise((resolve) => {
        arrived = resolve;
      });
      const unblock = new Promise((resolve) => {
        release = resolve;
      });
      window.fetch = async (url, opts) => {
        const result = await previous(url, opts);
        if (!String(url).endsWith('/api/o2o/coupons/mine')) return result;
        const reply = await result.json();
        arrived();
        await unblock;
        return Response.json(reply);
      };
      const oldReceipt = q.wallet.refresh();
      await gotReply;
      await q.logout();
      const emptied = !q.wallet.isOpen() && !document.querySelector('[data-oc-copy]');
      await q.signup('qabagother');
      const canCopyOld = await copyOwnedCoupon({ code: q.copies[0], authClient: q.auth, progressStore: q.progress });
      window.fetch = previous;
      release();
      await oldReceipt;
      q.wallet.open();
      return [
        emptied,
        canCopyOld,
        q.copies.length,
        q.progress.getCoupons().length,
        !!document.querySelector('[data-oc-copy]'),
      ];
    });
    check('A 券包慢响应在 B 登录后被忽略，旧核销码无法复制', stale.join() === 'true,false,2,0,false', stale);
    await p.keyboard.press('Escape');
    check('Esc 关闭券包并释放输入', await p.evaluate(() => !window.qa.wallet.isOpen()));
    await p.evaluate(() => window.qa.wallet.dispose());
  } finally {
    await p.close();
  }
}

async function delayedClaim() {
  const p = await client('qaslow');
  let release, ack;
  const a = new Promise((resolve) => {
    ack = resolve;
  });
  const hold = new Promise((resolve) => {
    release = resolve;
  });
  await p.route('**/api/o2o/coupons/*/claim', async (route) => {
    try {
      const res = await route.fetch({ timeout: 6000 });
      ack(res.status());
      await hold;
      await route.fulfill({ response: res });
    } catch {
      ack(0);
      await route.abort().catch(() => {});
    }
  });
  try {
    await p.evaluate(() => window.qa.modal.open(window.qa.merchant));
    await p.click('[data-o2o-claim]');
    const status = await Promise.race([a, delay(7000, 0, { ref: false })]);
    if (status !== 200) throw Error('未完成延迟领券实验。');
    const start = await p.evaluate(async () => {
      const q = window.qa;
      await q.logout();
      await q.signup('qafast');
      q.modal.open(q.merchant);
      return q.progress.getCoins();
    });
    const arrived = p.waitForResponse((r) => r.url().endsWith('/claim') && r.status() === 200);
    release();
    await arrived;
    await p.waitForTimeout(420);
    const v = await p.evaluate(() => window.qa.view());
    check(
      'A 的领券响应晚到时，不覆盖 B 的钱或券',
      v.coins === start && v.coupons === 0 && !v.oldCodeVisible && v.canClaim,
      v
    );
  } finally {
    release();
    await p.close();
  }
}
async function delayedProfile(expectedStatus) {
  const p = await client('qaolder' + expectedStatus);
  let release, ack;
  const waiting = new Promise((resolve) => {
    ack = resolve;
  });
  const hold = new Promise((resolve) => {
    release = resolve;
  });
  await p.route(
    '**/api/profile/save',
    async (route) => {
      try {
        const res = await route.fetch({ timeout: 6500 });
        ack(res.status());
        await hold;
        await route.fulfill({ response: res });
      } catch {
        ack(0);
        await route.abort().catch(() => {});
      }
    },
    { times: 1 }
  );
  try {
    // 保留原账号客户端状态。由另一页触发领券冲突或会话失效。
    await p.evaluate(async (expected) => {
      const q = window.qa;
      if (expected !== 200) {
        const path = expected === 409 ? '/api/o2o/coupons/' + q.merchant.coupons[0].id + '/claim' : '/api/auth/logout';
        const r = await fetch(path, {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + q.auth.getToken(), 'Content-Type': 'application/json' },
          body: '{}',
        });
        if (!(await r.json()).ok) throw Error('未能准备延迟响应');
      }
      q.progress.addXp(10, 'qa');
      q.waitSave = q.progress.flushCloudSave();
    }, expectedStatus);
    const status = await Promise.race([waiting, delay(7500, 0, { ref: false })]);
    if (status !== expectedStatus) throw Error('没有收到预期的存档响应 ' + expectedStatus + '，实际为 ' + status);
    const before = await p.evaluate(async (expected) => {
      // 模拟登录态被替换，显式退出会主动等待待保存请求。
      const q = window.qa;
      await q.signup('qanewer' + expected);
      return {
        money: q.progress.getCoins(),
        vouchers: q.progress.getCoupons().length,
        rev: q.progress.getSaveRevision(),
      };
    }, expectedStatus);
    release();
    const after = await p.evaluate(async () => {
      const q = window.qa;
      await q.waitSave;
      return {
        money: q.progress.getCoins(),
        vouchers: q.progress.getCoupons().length,
        rev: q.progress.getSaveRevision(),
        authRev: q.auth.getSaveRevision(),
      };
    });
    const saved = await p.evaluate(async () => {
      const q = window.qa;
      q.progress.addXp(5, 'qa');
      await q.progress.flushCloudSave();
      const r = await q.auth.restoreSession();
      return {
        money: r.profile?.coins,
        vouchers: r.profile?.coupons?.length || 0,
        username: r.user?.username,
        xp: r.profile?.xp,
      };
    });
    check(
      'A 的存档响应 ' + status + ' 晚于 B 登录，不影响 B 的登录、余额、券包和版本',
      saved.username === 'qanewer' + expectedStatus &&
        saved.xp === 5 &&
        before.money === after.money &&
        before.vouchers === after.vouchers &&
        before.rev === after.rev &&
        before.rev === after.authRev &&
        before.money === saved.money &&
        before.vouchers === saved.vouchers,
      { status, before, after, saved }
    );
  } finally {
    release();
    await p.close();
  }
}
async function savings() {
  const p = await client('qafunds');
  const expected = await p.evaluate(() => {
    const q = window.qa;
    q.modal.open(q.merchant);
    q.progress.addCoins(90, 'qa');
    document.querySelector('[data-o2o-claim]').click();
    return q.base + 90 - 50;
  });
  await p.waitForSelector('[data-o2o-copy]');
  await p.evaluate(() => window.qa.progress.flushPendingCloudSave());
  const saved = await p.evaluate(async () => (await window.qa.auth.restoreSession()).profile.coins);
  check('刚获 90 后立即用 50 换券，服务器保存正确余额', saved === expected, { expected, saved });
  const result = await p.evaluate(async () => {
    const q = window.qa;
    await q.logout();
    await q.signup('qaleave');
    const expected = q.progress.getCoins() + 90;
    q.progress.addCoins(90, 'qa');
    await q.logout();
    const logged = await q.auth.login({ username: 'qaleave', password: q.credential });
    return { expected, saved: logged.profile?.coins };
  });
  check('当前退出顺序下，立即退出仍能保存奖励', result.expected === result.saved, result);
  await p.close();
}
async function guide() {
  const p = await client('qaridera');
  const v = await p.evaluate(async () => {
    const q = window.qa;
    const { createDay1Director } = await import('/src/game/Day1Director.js');
    const waypoints = [];
    let garage = '';
    const director = createDay1Director({
      progressStore: q.progress,
      hud: { setWaypoint: (point) => waypoints.push(point) },
      fishing: { getClubEntrancePos: () => ({ x: -438, y: -2, z: 516 }) },
      onOpenGarage: (vehicle) => {
        garage = vehicle;
      },
    });
    const button = document.querySelector('[data-income-route]');
    const goal = document.querySelector('.d1-subbar-goal');
    function firstRide() {
      const before = q.progress.getCoins();
      director.notifyNinebotMounted();
      return q.progress.getCoins() - before;
    }
    const first = firstRide();
    const firstGoal = { text: goal.textContent, btn: button.textContent, visible: !button.hidden };
    button.click();
    const nav = director.getNavigationBeacon();
    const cancel = button.textContent;
    button.click();
    const cleared = !director.getNavigationBeacon() && waypoints.at(-1) === null;
    button.click();
    await q.progress.flushCloudSave();
    await q.logout();
    await q.signup('qariderb');
    const clean =
      !director.getNavigationBeacon() &&
      waypoints.at(-1) === null &&
      button.hidden &&
      document.querySelector('#lz-day1-ribbon').hidden &&
      document.querySelector('#lz-day1-subtitle').hidden &&
      !director.getState().flags.rodeNinebot;
    const second = firstRide();
    await q.logout();
    const back = await q.auth.login({ username: 'qaridera', password: q.credential });
    q.progress.hydrateFromServer(back.profile, back.user.residentNo, back.saveRevision);
    const repeat = firstRide();
    q.progress.addCoins(2400 - q.progress.getCoins(), 'qa-earned');
    const enough = button.textContent;
    button.click();
    director.dispose();
    return { first, second, repeat, nav, cancel, cleared, clean, garage, firstGoal, enough };
  });
  check('复用生活指南时两个居民各领一次首骑奖励', v.first === 90 && v.second === 90 && v.repeat === 0, v);
  check(
    '600 入城礼加 90 首骑后距夜宵车差 1710，提供钓鱼入口',
    v.firstGoal.visible && v.firstGoal.text.includes('1,710') && v.firstGoal.btn === '去钓场挑战',
    v.firstGoal
  );
  check(
    '导航使用钓台真实入口并且可以取消',
    v.nav?.x === -438 && v.nav?.z === 516 && v.cancel === '取消导航' && v.cleared,
    v.nav
  );
  check('换号已清除上个居民的导航、赚钱指引与庆祝提示', v.clean);
  check('攒够 2400 可以直接打开夜宵车详情', v.enough === '去车库看车' && v.garage === 'nightvan', v.garage);
  await p.close();
}

async function saveRaces() {
  const p = await client('qadrain');
  let release, arrived;
  const blocked = new Promise((resolve) => {
    release = resolve;
  });
  const sent = new Promise((resolve) => {
    arrived = resolve;
  });
  await p.route(
    '**/api/profile/save',
    async (route) => {
      arrived();
      await blocked;
      await route.continue();
    },
    { times: 1 }
  );
  try {
    await p.evaluate(() => {
      const q = window.qa;
      q.progress.addCoins(60);
      q.saving = q.progress.flushCloudSave();
    });
    await Promise.race([
      sent,
      delay(8000, null, { ref: false }).then(() => {
        throw Error('保存请求未发出');
      }),
    ]);
    await p.evaluate(() => {
      const q = window.qa;
      q.progress.addCoins(30);
      q.modal.open(q.merchant);
      document.querySelector('[data-o2o-claim]').click();
    });
    release();
    await p.waitForSelector('[data-o2o-copy]');
    const balance = await p.evaluate(async () => (await window.qa.auth.restoreSession()).profile.coins);
    check('第一笔保存延迟，领券等两笔奖励全部写入', balance === 640, { balance });

    await p.route('**/api/profile/save', (route) => route.abort(), { times: 1 });
    const fail = await p.evaluate(async () => {
      const q = window.qa;
      q.progress.addCoins(15);
      const logout = await q.auth.logout();
      return { refused: !logout.ok, loggedIn: q.auth.isLoggedIn(), coins: q.progress.getCoins() };
    });
    check('断网时退出会保留会话和未保存的奖励', fail.refused && fail.loggedIn && fail.coins === 655, fail);
    const retried = await p.evaluate(async () => {
      const q = window.qa;
      await q.logout();
      const r = await q.auth.login({ username: 'qadrain', password: q.credential });
      return r.profile?.coins;
    });
    check('恢复网络后重试退出只入账一次', retried === 655, { retried });
  } finally {
    release();
    await p.close();
  }
}

async function walletConflict() {
  const p = await client('qarebase');
  const v = await p.evaluate(async () => {
    const q = window.qa;
    q.progress.addCoins(90);
    const claim = await fetch('/api/o2o/coupons/' + q.merchant.coupons[0].id + '/claim', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + q.auth.getToken() },
    });
    if (!claim.ok) throw Error('建立同账号扣款冲突失败');
    const saved = await q.progress.flushPendingCloudSave();
    const me = await q.auth.restoreSession();
    return {
      success: saved.ok,
      local: q.progress.getCoins(),
      db: me.profile?.coins,
      count: me.profile?.coupons.length,
    };
  });
  check(
    '同一账号发生并发扣款，重试时保留本地奖励和云端券包',
    v.success && v.local === 640 && v.db === 640 && v.count === 1,
    v
  );
  const beacon = await p.evaluate(async () => {
    const q = window.qa;
    const profile = q.progress.getProfile();
    profile.idCard.photoDataUrl = 'data:image/jpeg;base64,' + 'A'.repeat(76000);
    profile.savedPhotos = [{ url: 'data:image/jpeg;base64,' + 'B'.repeat(85000) }];
    let blob;
    const sendBeacon = navigator.sendBeacon;
    navigator.sendBeacon = (_url, next) => {
      blob = next;
      return true;
    };
    try {
      q.auth.sendBeaconSave({ profile });
    } finally {
      navigator.sendBeacon = sendBeacon;
    }
    const out = JSON.parse(await blob.text());
    return { bytes: blob.size, coins: out.profile?.coins, photosOmitted: !out.profile?.savedPhotos };
  });
  check(
    '超大证件照及相册不会挤掉关页保存的余额',
    beacon.bytes <= 61440 && beacon.coins === 640 && beacon.photosOmitted,
    beacon
  );
  await p.close();
}

async function api(path, actor, body) {
  const res = await fetch(url + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(actor ? { Authorization: 'Bearer ' + actor.token } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  return { ...(await res.json()), status: res.status };
}

async function registerActor(username) {
  const reg = await api('/api/auth/register', null, { username, password: credential, inviteCode: invite });
  if (!reg.token) throw Error(reg.error || '注册测试用户失败');
  return { token: reg.token, id: reg.user.id };
}

const account = (actor) => api('/api/auth/me', actor);
const balances = async (...actors) => Promise.all(actors.map(async (v) => (await account(v)).profile.coins));
const dice = (actor, action, data = {}) => api('/api/bar/dice/' + action, actor, { tableId: 'dice_table_2', ...data });
const stateOf = async (actor) => (await api('/api/bar/dice/state?tableId=dice_table_2', actor)).table;
const requestGame = (actor, args) => dice(actor, 'start', { matchVersion: MATCH_VERSION, wager: 100, fillNpcs: false, ...args });

async function callTwoOnes(p) {
  await p.waitForSelector('[data-dc-bid]');
  check('新一手不预选叫点且没有重摇入口', await p.locator('[data-dc-bid]').isDisabled() && !await p.locator('[data-dc-shake]').count());
  for (const id of ['count="2"', 'face="1"', 'zhai="true"', 'bid']) await p.click('[data-dc-'+id+']');
}

async function interruptedSave() {
  const p = await client('qapending');
  // 模拟保存答复丢失，随后新增奖励，原来的写入已完成。
  await p.route(
    '**/api/profile/save',
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 }
  );
  const v = await p.evaluate(async () => {
    const q = window.qa;
    q.progress.addCoins(60);
    const failed = await q.progress.flushPendingCloudSave();
    q.progress.addCoins(30);
    const saved = await q.progress.flushPendingCloudSave();
    const me = await q.auth.restoreSession();
    return { failed: !failed.ok, saved: saved.ok, balance: me.profile?.coins };
  });
  check('保存已生效但回包丢失，补存新奖励不重复计入首笔', v.failed && v.saved && v.balance === 690, v);

  await p.route('**/api/profile/save', (route) => route.abort(), { times: 1 });
  await p.evaluate(async () => {
    const q = window.qa;
    q.progress.addCoins(8);
    await q.progress.flushPendingCloudSave();
  });
  const restore = async () => {
    await p.reload();
    await p.setContent(
      '<!doctype html><script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>'
    );
    return p.evaluate(async () => {
      const { createAuthClient } = await import('/src/game/AuthClient.js');
      const { createPlayerProgressStore } = await import('/src/game/PlayerProgressStore.js');
      const auth = createAuthClient();
      const user = await auth.restoreSession();
      const store = createPlayerProgressStore({ authClient: auth });
      store.hydrateFromServer(user.profile, user.user.residentNo, user.saveRevision);
      await store.flushPendingCloudSave();
      window.qa = { auth, progress: store };
      return (await auth.restoreSession()).profile.coins;
    });
  };
  const restored = await restore();
  check('断网未提交的奖励，刷新并恢复同一登录后补存', restored === 698, { restored });
  await p.route(
    '**/api/profile/save',
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 }
  );
  await p.evaluate(async () => {
    const q = window.qa;
    q.progress.addCoins(10);
    await q.progress.flushPendingCloudSave();
    q.progress.addCoins(20);
    q.progress.getPendingCloudSave();
  });
  const resumed = await restore();
  check('上一笔已写入且未收到响应，刷新后可找回下一笔', resumed === 728, { resumed });
  await p.route(
    '**/api/profile/save',
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 }
  );
  const uncertain = await p.evaluate(async (cp) => {
    const q = window.qa;
    q.progress.addCoins(40);
    const failed = await q.progress.flushPendingCloudSave();
    const claim = await fetch('/api/o2o/coupons/' + cp + '/claim', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + q.auth.getToken() },
    });
    if (!claim.ok) throw Error('未能模拟另一次扣款');
    q.progress.addCoins(20);
    q.progress.getPendingCloudSave();
    return !failed.ok;
  }, merchant.coupons[0].id);
  const adjusted = await restore();
  check('写入已成功但回包丢失，随后另端扣费，刷新时只补上后续新增的奖励', uncertain && adjusted === 738, { adjusted });
  await p.close();
}

async function pendingWalletPush() {
  const p = await client('qapush');
  let release, received;
  const block = new Promise((resolve) => {
    release = resolve;
  });
  const ready = new Promise((resolve) => {
    received = resolve;
  });
  await p.route(
    '**/api/profile/save',
    async (route) => {
      const response = await route.fetch();
      received(response.status());
      await block;
      await route.fulfill({ response });
    },
    { times: 1 }
  );
  try {
    await p.evaluate(() => {
      const q = window.qa;
      q.progress.addCoins(90);
      q.saving = q.progress.flushPendingCloudSave();
    });
    if ((await Promise.race([ready, delay(7500, 0, { ref: false })])) !== 200) throw Error('未获得首次写入的成功响应');
    await p.evaluate(async () => {
      const q = window.qa;
      const response = await fetch('/api/o2o/coupons/' + q.merchant.coupons[0].id + '/claim', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + q.auth.getToken() },
      });
      const data = await response.json();
      if (!data.ok) throw Error('测试中的另一端扣费失败');
      q.progress.applyServerCoinSync(data.coins, data.saveRevision);
      q.progress.addCoupon(data.claim);
      await q.auth.restoreSession();
      q.progress.addCoins(20);
    });
    release();
    const result = await p.evaluate(async () => {
      const q = window.qa;
      const drained = await q.saving;
      const me = await q.auth.restoreSession();
      return {
        saved: drained.ok,
        balance: me.profile.coins,
        local: q.progress.getCoins(),
        coupons: me.profile.coupons.length,
      };
    });
    check(
      '扣款推送早于上一笔保存回包，旧回包不会抵消扣款或覆盖后续奖励',
      result.saved && result.balance === 660 && result.local === 660 && result.coupons === 1,
      result
    );
  } finally {
    release();
    await p.close();
  }
}

async function realBeacon() {
  const p = await client('qabeacon');
  await p.evaluate(async () => {
    const { createMultiplayerClient } = await import('/src/net/MultiplayerClient.js');
    const q = window.qa;
    q.progress.setIdentity({ name: '云端居民', photoDataUrl: 'data:image/jpeg;base64,' + 'A'.repeat(82000) });
    q.progress.saveScenicPhoto({ id: 'river', dataUrl: 'data:image/jpeg;base64,' + 'B'.repeat(97000) });
    const saved = await q.progress.flushPendingCloudSave();
    if (!saved.ok) throw Error('准备带照片的测试档案失败');
    q.mp = createMultiplayerClient({
      authClient: q.auth,
      autoConnect: false,
      requireAuth: true,
      getLocalState: () => ({ x: -450, y: 8, z: 435, mode: 'foot', yaw: 0 }),
      getPendingProgressSave: () => q.progress.getPendingCloudSave(),
    });
  });
  const sent = p.waitForResponse((r) => r.url() === url + '/api/save');
  await p.evaluate(() => {
    const q = window.qa;
    q.progress.addCoins(50);
    q.mp.flushUnloadSave();
  });
  const response = await sent;
  const bytes = response.request().postDataBuffer()?.length;
  const saved = await p.evaluate(async () => {
    const q = window.qa;
    const afterUnload = await q.auth.restoreSession();
    q.progress.addCoins(20);
    const drained = await q.progress.flushPendingCloudSave();
    const latest = await q.auth.restoreSession();
    return {
      first: afterUnload.profile.coins,
      after: latest.profile.coins,
      flushed: drained.ok,
      idPhoto: afterUnload.profile.idCard.photoDataUrl.length,
      postcard: afterUnload.profile.savedPhotos[0]?.dataUrl?.length,
    };
  });
  check(
    '真实关页请求小于浏览器限额，证件照和相册仍完整',
    response.status() === 200 &&
      bytes <= 61440 &&
      saved.first === 650 &&
      saved.idPhoto === 82023 &&
      saved.postcard === 97023,
    { bytes, ...saved }
  );
  check('关页请求后继续游戏并获得奖励，正常保存不重复计入上一笔', saved.flushed && saved.after === 670, saved);
  await p.close();
}

async function sandboxAndSession() {
  const p = await client('qasandbox');
  const sandbox = await p.evaluate(async () => {
    const q = window.qa;
    q.progress.setUnlockAll(true);
    q.progress.addCoins(80);
    const blocked = await q.progress.flushCloudSave();
    const beacon = q.progress.getPendingCloudSave();
    const server = await q.auth.restoreSession();
    return { stopped: blocked.skipped, clean: !beacon, coins: server.profile.coins };
  });
  check('试驾模式不会将模拟奖励或关页快照写入云端', sandbox.stopped && sandbox.clean && sandbox.coins === 600, sandbox);
  const recovered = await p.evaluate(async () => {
    const q = window.qa;
    const { createPlayerProgressStore, PROFILE_STORAGE_KEY, PHOTO_STORAGE_KEY } =
      await import('/src/game/PlayerProgressStore.js');
    q.progress.setUnlockAll(false);
    const current = await q.auth.restoreSession();
    q.progress.hydrateFromServer(current.profile, current.user.residentNo, current.saveRevision);
    q.progress.addCoins(90);
    q.progress.getPendingCloudSave();
    const draft = localStorage.getItem(PROFILE_STORAGE_KEY);
    await q.signup('qasandboxb');
    // 同一设备曾保存过 A 的待同步档案和拆分照片。B 登入并刷新后两者均不可恢复给 B。
    localStorage.setItem(PROFILE_STORAGE_KEY, draft);
    localStorage.setItem(PHOTO_STORAGE_KEY, 'data:image/jpeg;base64,' + 'A'.repeat(82));
    const store = createPlayerProgressStore({ authClient: q.auth });
    const b = await q.auth.restoreSession();
    store.hydrateFromServer(b.profile, b.user.residentNo, b.saveRevision);
    await store.flushPendingCloudSave();
    const latest = await q.auth.restoreSession();
    return {
      local: store.getCoins(),
      cloud: latest.profile.coins,
      photo: !!localStorage.getItem(PHOTO_STORAGE_KEY),
      correctId: store.getProfile().idCard.residentNo === b.user.residentNo,
      pending: !!store.getPendingCloudSave(),
    };
  });
  check(
    '登录 B 不补存 A 的草稿或残留证件照',
    recovered.local === 600 && recovered.cloud === 600 && recovered.correctId && !recovered.pending && !recovered.photo,
    recovered
  );
  await p.close();
}

async function retryClaim() {
  const p = await client('qaretry');
  const attempts = [];
  await p.route('**/api/o2o/coupons/*/claim', async (route) => {
    const response = await route.fetch();
    const received = await response.json();
    attempts.push(received.claim?.code);
    if (attempts.length === 1) await route.abort();
    else await route.fulfill({ response });
  });
  await p.evaluate(() => window.qa.modal.open(window.qa.merchant));
  await p.click('[data-o2o-claim]');
  await p.waitForSelector('[data-o2o-copy]');
  const result = await p.evaluate(async () => {
    const q = window.qa;
    const me = await q.auth.restoreSession();
    return { balance: me.profile.coins, local: q.progress.getCoins(), coupons: me.profile.coupons.length };
  });
  check(
    '服务器扣款后丢包，重试返回同一张券且只扣一次',
    attempts.length === 2 &&
      attempts[0] === attempts[1] &&
      result.local === 550 &&
      result.balance === 550 &&
      result.coupons === 1,
    result
  );
  await p.close();
}

async function storageGuards() {
  const a = await registerActor('qacoupona');
  const b = await registerActor('qacouponb');
  const claim = await api('/api/o2o/coupons/' + merchant.coupons[0].id + '/claim', a, {});
  const me = await account(b);
  const first = await api('/api/profile/save', b, {
    baseRevision: me.saveRevision,
    profile: { coins: 690, coupons: [claim.claim] },
  });
  const stale = await api('/api/save', b, { baseRevision: me.saveRevision, profile: { coins: 600 } });
  const future = await api('/api/profile/save', b, { baseRevision: first.saveRevision + 1, profile: { coins: 1 } });
  const wrongUser = await api('/api/profile/save', b, {
    baseRevision: first.saveRevision,
    profile: (await account(a)).profile,
  });
  const unversioned = await api('/api/save', b, { profile: me.profile });
  const noBase = await api('/api/profile/save', b, { profile: { coins: 600 } });
  const after = await account(b);
  check(
    '即使版本相同也不能写入另一居民档案，无版本的完整旧快照被拒绝',
    wrongUser.status === 409 &&
      unversioned.status === 409 &&
      noBase.status === 409 &&
      after.saveRevision === first.saveRevision,
    { foreign: wrongUser.status, unversioned: unversioned.status, patch: noBase.status }
  );
  check('客户端不能把他人的核销码写入自己的档案', claim.ok && first.ok && after.profile.coupons.length === 0, {
    count: after.profile.coupons.length,
  });
  check(
    '旧关页快照与超前版本都不能覆盖已保存的奖励',
    first.saveRevision > me.saveRevision &&
      stale.status === 409 &&
      future.status === 409 &&
      after.profile.coins === 690,
    { old: stale.status, future: future.status, coins: after.profile.coins }
  );
}

async function paidRound(a, b) {
  const offer = await requestGame(a);
  const proposalId = offer.table?.proposal?.id;
  if (!proposalId) throw Error(offer.error || '未生成确认单');
  const first = await requestGame(a, { proposalId });
  const started = await requestGame(b, { proposalId });
  if (!first.awaitingConfirmation || started.table?.phase !== 'playing') throw Error(started.error || '付费局开局失败');
  return started.table;
}

async function diceLedger() {
  const a = await registerActor('qaplayera');
  const b = await registerActor('qaplayerb');
  const c = await registerActor('qaplayerc');
  await dice(a, 'join');
  await dice(b, 'join');
  const proposal = await requestGame(a);
  const proposalId = proposal.table?.proposal?.id;
  if (!proposalId) throw Error(proposal.error || '缺少确认编号');
  const single = await requestGame(a, { proposalId });
  const repeat = await requestGame(a, { proposalId });
  const wrong = await requestGame(b, { proposalId, wager: 500 });
  const free = await requestGame(b, { wager: 0 });
  const before = await balances(a, b);
  check(
    '发起、单方重复确认、金额不符或切换免费局均不会扣走他人柳州币',
    single.awaitingConfirmation &&
      repeat.table.proposal.confirmedIds.length === 1 &&
      !wrong.ok &&
      !free.ok &&
      before.join() === '600,600',
    before
  );
  await dice(c, 'join');
  const old = await requestGame(b, { proposalId });
  check('席位变动使旧确认单失效', old.status === 409 && !(await stateOf(a)).proposal, { status: old.status });
  await api('/api/profile/save', c, { baseRevision: 1, profile: { coins: 10 } });
  const rev = (await account(a)).saveRevision;
  const poorId = (await requestGame(a)).table.proposal.id;
  await requestGame(a, { proposalId: poorId });
  await requestGame(b, { proposalId: poorId });
  const poor = await requestGame(c, { proposalId: poorId });
  const rolled = await balances(a, b, c);
  check(
    '最后一个席位余额不足，其他人的扣款和存档版本一并回滚',
    poor.insufficientCoins && rolled.join() === '600,600,10' && (await account(a)).saveRevision === rev,
    rolled
  );
  await dice(c, 'leave');
  const started = await paidRound(a, b);
  const rejected = await dice(c, 'join');
  const spectator = await stateOf(c);
  const [privateA, privateB] = await Promise.all([stateOf(a), stateOf(b)]);
  function hasOnlyOwnDice(table, owner, opponent) {
    // Two players face each other. Validate both seats by account, including
    // the opponent's presence, so an empty chair cannot pass the privacy test.
    const own = table.seats[table.mySeatIndex];
    const across = table.seats[(table.mySeatIndex + 2) % 4];
    return (
      table.seatedCount === 2 &&
      own?.userId === owner.id &&
      Array.isArray(own.dice) &&
      own.dice.length === 5 &&
      across?.userId === opponent.id &&
      across.dice === null &&
      table.seats.every((s, i) => i === table.mySeatIndex || !s?.dice)
    );
  }
  check(
    '开局锁定人数、骰数和锅底，同一玩家可重连且只能看到自己的骰子',
    !rejected.ok &&
      started.pot === 200 &&
      spectator.totalDice === 10 &&
      !('myCoins' in spectator) &&
      spectator.seats.every((s) => !s?.dice) &&
      hasOnlyOwnDice(privateA, a, b) &&
      hasOnlyOwnDice(privateB, b, a) &&
      (await dice(a, 'join')).table.myCoins === 500 &&
      (await balances(a, b)).join() === '500,500',
    { rejected: rejected.status, dice: spectator.totalDice, pot: spectator.pot }
  );
  const frozen = await dice(b, 'shake');
  const unchanged = (await stateOf(b)).seats[2].dice;
  check('旧接口不得重摇', frozen.status === 410 && unchanged.join() === privateB.seats[2].dice.join());
  await dice(b, 'leave', {round:started.round});
  await dice(b, 'leave', {round:started.round});
  const exited = await balances(a,b);
  check('单挑认输只结算一次',exited.join() === '700,500' && (await stateOf(a)).pot===0,exited);
  await dice(b, 'join');
  const second = await paidRound(a, b);
  const bid = await dice(a, 'bid', { count: 3, face: 4, zhai: true, turnId: second.turnId });
  const reveal = await dice(b, 'challenge', {turnId:bid.table.turnId});
  const duplicate = await dice(b, 'challenge', {turnId:bid.table.turnId});
  const paid = await balances(a, b);
  check(
    '正常开盅奖池只支付一次，公开结果不含赢家余额',
    reveal.result?.potPaid === 200 &&
      !('winnerCoinsAfter' in reveal.result) &&
      !duplicate.ok &&
      paid[0] === exited[0] + (reveal.result.winnerUserId === a.id ? 100 : -100) &&
      paid[0] + paid[1] === 1200,
    paid
  );
  await paidRound(a, b);
  await stopServer('SIGKILL');
  await startServer();
  const recovered = await balances(a, b);
  await stopServer();
  await startServer();
  const rebooted = await balances(a, b);
  check(
    '模拟进程中断，重启只退未结算的对局，再次重启不会重复支付',
    recovered.join() === paid.join() && rebooted.join() === paid.join(),
    { paid, recovered, rebooted }
  );
  await dice(a, 'join');
  await dice(b, 'join');
  await paidRound(a, b);
  await stopServer();
  await startServer();
  check('正常停服也会原额退款', (await balances(a, b)).join() === paid.join(), paid);
  await dice(a, 'join');
  const blocked = await requestGame(a, { fillNpcs: true });
  const solo = await requestGame(a, { fillNpcs: true, wager: 0 });
  check(
    '联机 NPC 保留免费四人玩法，拒绝收取锅底',
    !blocked.ok && solo.table?.seatedCount === 4 && solo.table.totalDice === 20 && solo.table.pot === 0,
    { seated: solo.table?.seatedCount, pot: solo.table?.pot }
  );
  await dice(a, 'leave');

  const players = await Promise.all(['qafoura', 'qafourb', 'qafourc', 'qafourd'].map(registerActor));
  // Seats fill opposite first (0, 2, 1, 3); place the two remaining people on consecutive turns.
  for (const i of [0,3,2,1]) await dice(players[i], 'join');
  const offer = await requestGame(players[2], { wager: 500 });
  const accept = (player) => requestGame(player, { wager: 500, proposalId: offer.table.proposal.id });
  await Promise.all([...players, players[3], players[2]].map(accept));
  const table = await stateOf(players[0]);
  const debits = await balances(...players);
  check(
    '四人并发确认每人 500，重发不会多扣，仍由发起者先叫点',
    table.pot === 2000 &&
      table.totalDice === 20 &&
      table.seats[table.turnSeatIndex]?.userId === players[2].id &&
      debits.join() === '100,100,100,100',
    debits
  );
  const leave = (p) => dice(p,'leave',{round:table.round});
  await Promise.all([leave(players[0]),leave(players[1]),leave(players[0])]);
  check('多人离席保留手牌、不提前退款', (await stateOf(players[2])).totalDice === 20 &&
    (await balances(...players)).join() === '100,100,100,100');
  const called = await dice(players[2],'bid',{count:4,face:1,zhai:true,turnId:table.turnId});
  check('只允许下家开盅', !(await dice(players[1],'challenge',{turnId:called.table.turnId})).ok);
  const opened = await dice(players[3],'challenge',{turnId:called.table.turnId});
  const returned = await balances(...players);
  check('实际开盅者和叫点者结算，其余两席原额退回',
    opened.ok && returned[0]===600 && returned[1]===600 && returned.slice(2).sort((a,b)=>a-b).join()==='100,1100',returned);
  const next = await paidRound(players[2], players[3]);
  const logout = await api('/api/auth/logout', players[3], {});
  const relog = await api('/api/auth/login', null, { username: 'qafourd', password: credential });
  const remaining = await stateOf(players[2]);
  check('退出登录不触发提前退款，不刷新首叫倒计时',
    logout.ok && relog.profile?.coins === returned[3]-100 && remaining.myCoins === returned[2]-100 &&
      remaining.phase === 'playing' && remaining.humanCount === 2 && remaining.turnRemainingMs <= next.turnRemainingMs,
    { balance: relog.profile?.coins, other: remaining.myCoins, phase: remaining.phase });
}

async function openDiceClient(name, spectator = false) {
  const p = await client(name);
  await p.evaluate(async () => {
    const { createMultiplayerClient } = await import('/src/net/MultiplayerClient.js');
    const { createBarExperienceSystem } = await import('/src/game/BarExperienceSystem.js');
    const q = window.qa;
    const position = { x: 572, y: 0, z: -1540 };
    const mp = createMultiplayerClient({
      authClient: q.auth,
      autoConnect: false,
      requireAuth: true,
      getLocalState: () => ({ ...position, mode: 'foot', yaw: 0 }),
    });
    const bar = createBarExperienceSystem({
      engine: {},
      player: { position },
      authClient: q.auth,
      progressStore: q.progress,
      multiplayer: mp,
    });
    Object.assign(q, { mp, bar });
    mp.on('bar_dice_update', (msg) => {
      q.table = msg.table;
      bar.handleWsBarDiceUpdate(msg);
    });
    mp.on('bar_dice_fx', (msg) => bar.handleWsBarDiceFx(msg));
    mp.connect();
  });
  await p.waitForFunction(() => window.qa.mp.getSelfId());
  await p.evaluate(() => window.qa.bar.openDiceTable('dice_table_3'));
  await p.waitForSelector(spectator ? '[data-dc-phase="spectating"]' : '[data-dc-start-pvp]');
  return p;
}

async function freeByDefault() {
  const a = await registerActor('qafreea');
  const b = await registerActor('qafreeb');
  await dice(a, 'join');
  await dice(b, 'join');
  const before = await stateOf(a);
  const denied = await Promise.all([
    requestGame(a),
    requestGame(b, { wager: 500 }),
    requestGame(a, { fillNpcs: true }),
    requestGame(a, { proposalId: 'expired_offer' }),
  ]);
  const after = await stateOf(a);
  check(
    '默认拒绝旧版付费开局、NPC 局和重发的支付确认，不生成提案或动用钱包',
    denied.every((r) => r.status === 403 && r.code === 'DICE_FREE_ONLY') &&
      after.paidEnabled === false &&
      !after.proposal &&
      after.phase === 'lobby' &&
      before.mySaveRevision === after.mySaveRevision &&
      (await balances(a, b)).join() === '600,600',
    denied.map((r) => r.status)
  );
  const pages = [await openDiceClient('qafreeclienta'), await openDiceClient('qafreeclientb')];
  try {
    for (const p of pages) await p.waitForSelector('[data-dc-start-pvp]:enabled');
    const ui = await Promise.all(
      pages.map((p) =>
        p.evaluate(() => ({
          options: Array.from(document.querySelectorAll('[data-dc-wager]'), (el) => el.dataset.dcWager),
          free: document.body.innerText.includes('友谊局'),
        }))
      )
    );
    check(
      '默认界面只提供免费选项',
      ui.every((v) => v.free && v.options.join() === '0'),
      ui
    );
    await pages[0].click('[data-dc-start-pvp]');
    await callTwoOnes(pages[0]);
    await pages[1].click('[data-dc-challenge]');
    await pages[1].click('[data-dc-rematch]');
    await Promise.all(
      pages.map((p) => p.waitForFunction(() => window.qa.table?.round === 2 && window.qa.table?.phase === 'playing'))
    );
    const states = await Promise.all(
      pages.map((p) =>
        p.evaluate(async () => ({
          wager: window.qa.table.wager,
          pot: window.qa.table.pot,
          coins: (await window.qa.auth.restoreSession()).profile.coins,
        }))
      )
    );
    check(
      '真人免费局可叫点、开盅和再来一局，两位玩家余额保持不变',
      states.every((t) => t.wager === 0 && t.pot === 0 && t.coins === 600),
      states
    );
  } finally {
    await Promise.all(pages.map((p) => p.close()));
  }
}

async function guestDice() {
  const p = await client('qaguest');
  await p.setViewportSize({ width: 320, height: 568 });
  await p.addStyleTag({ url: url + '/src/ui/ui-tokens.css' });
  await p.evaluate(async () => {
    const q = window.qa;
    await q.logout();
    const { createBarExperienceSystem } = await import('/src/game/BarExperienceSystem.js');
    q.bar = createBarExperienceSystem({
      engine: {},
      player: { position: { x: 572, y: 0, z: -1540 } },
      authClient: q.auth,
      progressStore: q.progress,
    });
    q.bar.openDiceTable('dice_table_1');
  });
  await p.waitForSelector('[data-dc-wager="0"]');
  const freeOnly = (await p.locator('[data-dc-wager]').count()) === 1;
  await p.click('[data-dc-start-npc]');
  await p.waitForSelector('[data-dc-bid]');
  const game = await p.evaluate(() => {
    const q = window.qa,
      t = q.bar.getDiceModal().getTableState();
    return { coins: q.progress.getCoins(), local: t.local, seated: t.seatedCount, dice: t.totalDice };
  });
  // Four players expose all 17 quantities. Hit-test the narrowest supported
  // portrait layout so a grid overflow cannot clip a legal call again.
  const controls = await p.evaluate(() => {
    const buttons = [...document.querySelectorAll('[data-dc-count], [data-dc-face], [data-dc-zhai], [data-dc-bid]')];
    return buttons.length === 26 && buttons.every((button) => {
      const r = button.getBoundingClientRect();
      return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight &&
        button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    });
  });
  for (const opt of ['count="12"', 'face="3"', 'zhai="false"']) await p.click('[data-dc-' + opt + ']');
  check('四人竖屏显示全部叫点按钮，最右侧可选 12 个 3 飞',
    controls && await p.locator('[data-dc-bid]').isEnabled() && (await p.innerText('[data-dc-bid]')).includes('12 个 3 飞'));
  await p.keyboard.press('Escape');
  const after = await p.evaluate(() => window.qa.progress.getCoins());
  check(
    '访客局仅限免费，补齐四座，开局到离桌都不改动余额',
    freeOnly && game.local && game.coins === 600 && game.seated === 4 && game.dice === 20 && after === 600,
    { game, after }
  );
  await p.close();
}

async function diceUi() {
  const a = await openDiceClient('qaclicka');
  const b = await openDiceClient('qaclickb');
  const pages = [a, b];
  const local = () => Promise.all(pages.map((p) => p.evaluate(() => window.qa.progress.getCoins())));
  const cloud = () =>
    Promise.all(pages.map((p) => p.evaluate(async () => (await window.qa.auth.restoreSession()).profile.coins)));
  try {
    await a.click('[data-dc-wager="100"]');
    await a.click('[data-dc-start-pvp]');
    await a.click('[data-dc-confirm]');
    await b.waitForSelector('[data-dc-confirm]');
    const waiting = await cloud();
    check(
      '双端界面显示应付金额，全员同意前无扣款',
      (await b.innerText('[data-dc-confirm]')).includes('100') && waiting.join() === '600,600',
      waiting
    );
    await b.click('[data-dc-cancel]');
    await a.waitForSelector('[data-dc-start-pvp]');
    await a.click('[data-dc-wager="100"]');
    await a.click('[data-dc-start-pvp]');
    await a.click('[data-dc-confirm]');
    await b.click('[data-dc-confirm]');
    await a.waitForSelector('[data-dc-bid]');
    await b.waitForFunction(() => window.qa.progress.getCoins() === 500);
    const charged = await local();
    check('取消后可重新发起，确认后两端各扣 100', charged.join() === '500,500', charged);
    await b.evaluate(() => window.qa.mp.disconnect());
    await a.waitForFunction(() => window.qa.table?.seats.some((s) => s?.offline));
    const beforeReturn = await a.evaluate(() => window.qa.table.turnRemainingMs);
    await b.evaluate(() => window.qa.mp.connect());
    await a.waitForFunction(() => window.qa.table?.phase === 'playing' && !window.qa.table.seats.some((s) => s?.offline));
    await b.waitForFunction(() => window.qa.mp.getSelfId());
    const resumed = await local();
    check('掉线重连不重置时钟，不重复扣款', resumed.join() === '500,500' &&
      (await a.evaluate(() => window.qa.table.turnRemainingMs)) <= beforeReturn, resumed);
    const c = await openDiceClient('qawatch', true);
    const watching = await c.evaluate(() => {
      const t = window.qa.bar.getDiceModal().getTableState();
      return {
        seat: t.mySeatIndex,
        wallet: 'myCoins' in t,
        dice: t.totalDice,
        secret: t.seats.some((s) => s?.dice),
        local: window.qa.progress.getCoins(),
        canBid: !!document.querySelector('[data-dc-bid]'),
      };
    });
    check(
      '第三名玩家可以旁观，看不到私骰和个人余额，不能叫点',
      watching.seat === -1 &&
        !watching.wallet &&
        watching.dice === 10 &&
        !watching.secret &&
        !watching.canBid &&
        watching.local === 600,
      watching
    );
    await callTwoOnes(a);
    await b.click('[data-dc-challenge]');
    await c.waitForSelector('[data-dc-join]');
    const spectatorAfter = await c.evaluate(async () => ({
      local: window.qa.progress.getCoins(),
      cloud: (await window.qa.auth.restoreSession()).profile.coins,
      phase: window.qa.bar.getDiceModal().getTableState().phase,
    }));
    check(
      '开盅后旁观者可选择下局入座，余额不变',
      spectatorAfter.phase === 'reveal' && spectatorAfter.local === 600 && spectatorAfter.cloud === 600,
      spectatorAfter
    );
    await c.click('[data-dc-close]');
    await c.close();
    await Promise.all(pages.map((p) => p.waitForSelector('[data-dc-rematch]')));
    await Promise.all(pages.map((p) => p.waitForFunction(() => window.qa.table?.phase === 'reveal')));
    const settled = await local();
    const saved = await cloud();
    check(
      '双端叫点和开盅后，胜负与云端钱包一致',
      settled.join() === saved.join() && [...settled].sort().join() === '500,700',
      { settled, saved }
    );
    await a.click('[data-dc-rematch]');
    await a.click('[data-dc-confirm]');
    await b.click('[data-dc-confirm]');
    await a.waitForSelector('[data-dc-bid]');
    const leaving = b.waitForResponse((r) => r.url().endsWith('/api/bar/dice/leave') && r.status() === 200);
    await b.keyboard.press('Escape');
    await b.click('[data-dc-leave-now]');
    const leaveResponse = await (await leaving).json();
    await b.waitForFunction((rev) => window.qa.progress.getSaveRevision() >= rev, leaveResponse.saveRevision);
    await a.waitForFunction(() => window.qa.table?.phase === 'reveal' && window.qa.table.humanCount === 1);
    const returned = await local();
    const expected = [settled[0]+100,settled[1]-100];
    check('再来一局需要重新确认，按 Esc 后明确认输才扣款',
      leaveResponse.coins === expected[1] && returned.join() === expected.join() &&
        (await cloud()).join() === expected.join(), {settled,returned});
    await b.evaluate(() => window.qa.bar.openDiceTable('dice_table_3'));
    await a.click('[data-dc-wager="100"]');
    await a.click('[data-dc-start-pvp]');
    await a.click('[data-dc-confirm]');
    await b.click('[data-dc-confirm]');
    await a.waitForSelector('[data-dc-bid]');
    await callTwoOnes(a);
    await b.evaluate(() => window.qa.mp.disconnect());
    await a.waitForFunction(() => window.qa.table?.seats.some((s) => s?.offline));
    await a.waitForFunction(() => window.qa.table?.phase === 'reveal' && window.qa.table.humanCount === 1, null, { timeout: 14000 });
    await b.evaluate(() => window.qa.mp.connect());
    await b.waitForFunction(() => window.qa.mp.getSelfId());
    await b.evaluate(() => window.qa.bar.refreshFromServer());
    const deadline = await local();
    check('掉线十秒照常开盅，恢复连接从服务端取回余额',
      Math.abs(deadline[0]-returned[0]) === 100 && deadline[0]+deadline[1] === 1200 &&
      (await cloud()).join() === deadline.join(), {deadline,returned});
  } finally {
    await Promise.all(pages.map((p) => p.close()));
  }
}

try {
  seed();
  await startServer({ paid: false });
  browser = await chromium.launch({ executablePath, headless: true });
  await freeByDefault();
  await stopServer();
  await startServer();
  await publicMessage();
  await changeAccount();
  await changedOffer();
  await expiredResident();
  await couponWallet();
  await delayedClaim();
  await delayedProfile(409);
  await savings();
  await guide();
  await saveRaces();
  await walletConflict();
  await interruptedSave();
  await retryClaim();
  await storageGuards();
  await diceUi();
  await diceLedger();
  await delayedProfile(200);
  await delayedProfile(401);
  await pendingWalletPush();
  await realBeacon();
  await sandboxAndSession();
  await guestDice();
  check('浏览器无未处理错误', pageErrors.length === 0, pageErrors);
  const failed = rows.filter((r) => !r.passed).length;
  console.log(`Wallet verification: ${rows.length - failed}/${rows.length} passed, ${failed} failed`);
  if (failed) process.exitCode = 1;
} finally {
  db?.close();
  await browser?.close();
  await stopServer();
  rmSync(temp, { recursive: true, force: true });
}
