#!/usr/bin/env node
// npm run verify:o2o 只使用临时库，模拟旧版升级、跨日归集、断网和换号。
import { strict as assert } from 'node:assert';
import { couponDateInput, parseCouponDate, isUsableCoupon, couponValidity } from '../src/game/CouponTerms.js';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createSqliteStore } from '../server/SqliteStore.mjs';
import { createO2OAnalytics } from '../src/game/O2OAnalytics.js';

const temp = mkdtempSync(join(tmpdir(), 'lz-o2o-qa-'));
const day = 86_400_000;
const midnight = Math.floor((Date.now() + day / 3) / day) * day - day / 3;
const end = midnight + day - 1;
const here = { x: 0, z: 0 };
const away = { x: 5, z: 0 };
let checks = 0;
function check(name, actual, expected = true) {
  assert.deepEqual(actual, expected, name);
  checks++;
  console.log('[通过]', name);
}

function resident(store, name) {
  return store.registerUserAtomic({
    username: name,
    usernameKey: name,
    skipInviteCheck: true,
    passwordSalt: 'temporary',
    passwordHash: 'temporary',
    referralCodeGenerator: () => name.toUpperCase(),
  }).user.id;
}

function checkOffer() {
  const store = createSqliteStore({ dataDir: join(temp, 'offers') });
  try {
    const uid = resident(store, 'offer1');
    const other = resident(store, 'offer2');
    const shop = store.createO2OMerchant({ name: '测试门店' }).merchant;
    const cp = store.createO2OCoupon({ merchantId: shop.id, title: '惠民券', coinCost: 50, totalStock: 5 }).coupon;
    const claim = (who, key, terms) => store.claimO2OCoupon(cp.id, who, Date.now(), key, terms.offerRevision);
    const first = claim(uid, 'first-claim', cp);
    check('首次使用展示的条款兑换', [first.ok, first.coins], [true, 550]);
    const stockOnly = store.updateO2OCoupon(cp.id, { totalStock: 10 });
    check('他人领券和商户补货不会使当前报价失效', stockOnly.offerRevision, cp.offerRevision);
    const edited = store.updateO2OCoupon(cp.id, { minSpendText: '满 100 元可用' });
    const rejected = claim(other, 'second-claim', cp);
    check(
      '改动门槛后拒绝旧券面并返回新券面',
      [rejected.status, rejected.code, rejected.coupon?.minSpendText],
      [409, 'offer_changed', '满 100 元可用']
    );
    const raised = store.updateO2OCoupon(cp.id, { coinCost: 500 });
    const changed = claim(other, 'second-claim', edited);
    check(
      '改价后未确认不会扣款、发券或消耗库存',
      [
        changed.status,
        store.getPlayerWallet(other).coins,
        store.listUserCoupons(other).length,
        changed.coupon?.remainingStock,
      ],
      [409, 600, 0, 9]
    );
    const replay = claim(uid, 'first-claim', cp);
    check(
      '改价前成功的请求重传仍返回原券与原扣款',
      [replay.replayed, replay.claim.code, replay.coins, replay.claim.coinCost],
      [true, first.claim.code, 550, 50]
    );
    const shortened = store.updateO2OCoupon(cp.id, { expiresAt: Date.now() + 60000 });
    check('只变更有效期也要重新确认', claim(other, 'second-claim', raised).code, 'offer_changed');
    check('确认新条款后正常兑换', claim(other, 'second-claim', shortened).coins, 100);
  } finally {
    store.close();
  }
}

function checkLedger() {
  const dataDir = join(temp, 'ledger');
  let store = createSqliteStore({ dataDir });
  try {
    const uid = resident(store, 'voucher1');
    const other = resident(store, 'voucher2');
    const shop = store.createO2OMerchant({ id: 'store', name: '江边小店', district: '城中' }).merchant;
    const cp = store.createO2OCoupon({
      id: 'voucher',
      merchantId: shop.id,
      title: '原始券',
      discountText: '减五元',
      coinCost: 50,
      totalStock: 4,
      perUserLimit: 3,
      expiresAt: midnight + day,
    }).coupon;
    const old = store.claimO2OCoupon(cp.id, uid, midnight - 1000, 'legacy-claim');
    check('旧版领券写入 50 柳币成本', old.coins, 550);
    const path = store.dbPath;
    store.close();
    const db = new DatabaseSync(path);
    try {
      // 模拟历史版本数据，无事件编号、访问编号或券面快照。
      db.exec(`
        DROP INDEX idx_o2o_event_id;
        DROP INDEX idx_o2o_visit;
        ALTER TABLE o2o_analytics_events DROP COLUMN event_id;
        ALTER TABLE o2o_analytics_events DROP COLUMN visit_id;
        ALTER TABLE o2o_analytics_events DROP COLUMN coupon_id;
        ALTER TABLE o2o_analytics_events DROP COLUMN merchant_id;
        ALTER TABLE o2o_coupon_claims DROP COLUMN terms_json;
      `);
      const insert = db.prepare(
        'INSERT INTO o2o_analytics_events(event_type,target_id,user_id,dwell_ms,created_at) VALUES(?,?,?,?,?)'
      );
      insert.run('merchant_dwell', shop.id, uid, 30000, midnight + 1000);
      insert.run('merchant_dwell', shop.id, uid, 10000, midnight + 11000);
      insert.run('merchant_dwell', shop.id, other, 2000, midnight + 11000);
      insert.run('merchant_dwell', shop.id, uid, 1000, midnight + 180000);
      insert.run('coupon_view', cp.id, uid, 0, midnight + 1500);
      insert.run('coupon_claim', cp.id, uid, 0, midnight + 2500);
      insert.run('coupon_redeem', cp.id, uid, 0, midnight + 2500);
    } finally {
      db.close();
    }
    store = createSqliteStore({ dataDir });
    const summary = (days = 1) => store.getO2OAnalyticsSummary(days, end);
    const stats = (days) => summary(days).byMerchant.find((m) => m.targetId === shop.id);
    const first = stats();
    check(
      '升级后 30 秒和 10 秒心跳合并，区分不同用户与间隔 90 秒以上的到访',
      [first.visits, first.totalDwellMs, first.uniqueUsers],
      [3, 43000, 2]
    );
    check(
      '历史券 ID 能定位门店，客户端领券与核销声明不算业务流水',
      [summary().byMerchant.length, first.couponViews, first.couponClaims, first.couponRedemptions],
      [1, 1, 0, 0]
    );
    check('统计窗口从上海时间零点开始', [summary().sinceMs, summary(7).dailySeries.length], [midnight, 7]);
    check('核销前的旧券不可在本期认领', stats(2).couponClaims, 1);
    store.updateO2OCoupon(cp.id, { coinCost: 95, title: '新券', discountText: '减一元', expiresAt: midnight + 50 });
    const oldTerms = store.lookupCouponClaim(old.claim.code);
    check(
      '旧券升级时冻结可核实的条款，不随模板编辑改变',
      [oldTerms.title, oldTerms.coinCost, oldTerms.discountText, oldTerms.expiresAt],
      ['原始券', 50, '减五元', midnight + day]
    );
    check('昨天领、本期核销的旧券仍有效', store.redeemO2OCoupon(old.claim.code, '店员甲', midnight + 200).ok);
    check('同一券码不可重复核销', store.redeemO2OCoupon(old.claim.code, '店员乙', midnight + 300).status, 409);
    check(
      '本期核销与本期领券已核销分列，含以前领取的券',
      [stats().couponClaims, stats().couponRedemptions, stats().redeemedFromClaims],
      [0, 1, 0]
    );
    check('新券遵循新版过期时间', store.claimO2OCoupon(cp.id, uid, midnight + 400).status, 410);
    store.updateO2OCoupon(cp.id, { expiresAt: midnight + 6000 });
    const fresh = store.claimO2OCoupon(cp.id, uid, midnight + 1200, 'today-voucher');
    const twice = store.claimO2OCoupon(cp.id, uid, midnight + 1300, 'today-voucher');
    check(
      '重试返回原券且只扣一次',
      [fresh.coins, twice.coins, twice.replayed, twice.claim.code],
      [455, 455, true, fresh.claim.code]
    );
    check(
      '扣款重传显示相同的真实剩余库存',
      [fresh.stock, twice.stock],
      [
        { totalStock: 4, claimedCount: 2, remainingStock: 2 },
        { totalStock: 4, claimedCount: 2, remainingStock: 2 },
      ]
    );
    const expires = store.claimO2OCoupon(cp.id, uid, midnight + 2500, 'other-voucher');
    store.updateO2OCoupon(cp.id, { coinCost: 1, expiresAt: 0, title: '第三版' });
    const frozen = store.getPlayerSave(uid).progress.coupons.find((c) => c.code === fresh.claim.code);
    check(
      '已发新券在登录券包和核销台均保留发放时条款',
      [frozen.title, frozen.coinCost, frozen.expiresAt, store.lookupCouponClaim(fresh.claim.code).title],
      ['新券', 95, midnight + 6000, '新券']
    );
    check('核销有效的新券', store.redeemO2OCoupon(fresh.claim.code, '店员甲', midnight + 3000).ok);
    check(
      '模板延期不会复活已过期的券',
      store.redeemO2OCoupon(expires.claim.code, '店员甲', midnight + 6000).status,
      410
    );
    check(
      '跨日流水与领取批次独立核对',
      [stats().couponClaims, stats().couponRedemptions, stats().redeemedFromClaims],
      [2, 2, 1]
    );
    check('到访登录人数按人去重，领取两张券的人只计一次', [stats().visitorsWhoClaimed, stats().conversionPct], [1, 50]);
    const daily = summary(2).dailySeries;
    check(
      '领取与核销分别计入各自发生日',
      daily.map((d) => [d.couponClaims, d.couponRedemptions, d.redeemedFromClaims]),
      [
        [1, 0, 1],
        [2, 2, 1],
      ]
    );
    const oldView = store.getO2OAnalyticsSummary(1, midnight + 1500);
    check(
      '历史时点不会计入之后发生的交易',
      [
        oldView.byMerchant[0].couponClaims,
        oldView.byMerchant[0].redeemedFromClaims,
        oldView.byMerchant[0].couponRedemptions,
      ],
      [1, 0, 1]
    );
    check('历史模板、商户删除受保护', [store.deleteO2OCoupon(cp.id), store.deleteO2OMerchant(shop.id)], [null, null]);
    const another = store.createO2OMerchant({ id: 'other', name: '另一家门店' }).merchant;
    check(
      '忽略门店和券不匹配的上报',
      store.recordO2OAnalyticsBatch(
        [
          { eventType: 'coupon_view', targetId: another.id, merchantId: another.id, couponId: cp.id },
          { eventType: 'merchant_dwell', targetId: 'invalid', visitId: 'x' },
        ],
        uid
      ).inserted,
      0
    );
    check('未发券门店仍可删除', store.deleteO2OMerchant(another.id));
    for (let i = 0; i < 32; i++) {
      const m = store.createO2OMerchant({ id: 'm' + i, name: '分店' + i }).merchant;
      store.recordO2OAnalyticsBatch([{ eventType: 'merchant_dwell', targetId: m.id, dwellMs: 1000 }], uid);
    }
    check('全商户对账不截断为前 30 名', summary(2).byMerchant.length, 33);
    store.close();
    store = createSqliteStore({ dataDir });
    const total = summary(2).totalsByEventType;
    check(
      '重启后 KPI、门店和趋势的张数一致',
      [
        total.coupon_claim.count,
        total.coupon_redeem.count,
        total.coupon_claim.redeemedFromClaims,
        total.merchant_dwell.count,
      ],
      [3, 2, 2, 35]
    );
  } finally {
    store.close();
  }
}

async function checkTelemetry() {
  const store = createSqliteStore({ dataDir: join(temp, 'telemetry') });
  const shop = store.createO2OMerchant({ id: 'shore', name: '滨江店', x: 0, z: 0, radius: 4 }).merchant;
  const cp = store.createO2OCoupon({ merchantId: shop.id, title: '测试券' }).coupon;
  const shops = new Map([[shop.id, shop]]);
  const sent = [];
  let at = 0,
    token = 'A',
    changed,
    failAfterWrite = true;
  const dom = (globalThis.document = Object.assign(new EventTarget(), { hidden: false }));
  const win = (globalThis.window = new EventTarget());
  const authClient = {
    getToken: () => token,
    onAuthChange: (fn) => {
      changed = fn;
      return () => {
        changed = null;
      };
    },
  };
  const api = createO2OAnalytics({
    authClient,
    now: () => at,
    send: async (url, options) => {
      const events = JSON.parse(options.body).events;
      const uid = options.headers.Authorization?.slice(7) || '';
      sent.push({ uid, events, url });
      const result = store.recordO2OAnalyticsBatch(events, uid);
      if (failAfterWrite) {
        failAfterWrite = false;
        throw Error('模拟服务端入库后网络断开');
      }
      return { ok: true, json: async () => result };
    },
  });
  const stat = () => store.getO2OAnalyticsSummary(7).byMerchant[0];
  const tick = (ms, pos) => {
    at = ms;
    api.update(shops, pos);
  };
  try {
    tick(0, here);
    check('网络中断时不谎报送达', await api.flushAnalytics(), 0);
    check('补发成功', await api.flushAnalytics(), 1);
    check(
      '已落库事件重试使用原编号，只记一次到访',
      sent[0].events[0].eventId === sent[1].events[0].eventId && stat().visits === 1
    );
    tick(30000, here);
    tick(40000, away);
    api.trackEvent({ eventType: 'coupon_view', targetId: shop.id, merchantId: shop.id, couponId: cp.id });
    await api.flushAnalytics();
    check('30 秒心跳加离场后一段共 40 秒', [stat().visits, stat().avgDwellMs, stat().couponViews], [1, 40000, 1]);
    const event = sent.at(-1).events.at(-1);
    check('同一事件保留商户和券两个独立标识', [event.merchantId, event.couponId], [shop.id, cp.id]);
    tick(41000, here);
    tick(41260, away);
    await api.flushAnalytics();
    check('离开门店再进入，即使是短暂停留也记为另一次到访', [stat().visits, stat().totalDwellMs], [2, 40260]);
    tick(43000, here);
    at = 44000;
    dom.hidden = true;
    dom.dispatchEvent(new Event('visibilitychange'));
    at = 99000;
    dom.hidden = false;
    dom.dispatchEvent(new Event('visibilitychange'));
    tick(101000, null);
    await api.flushAnalytics();
    check('切后台不累加离屏时长，同一次访问继续计时', [stat().visits, stat().totalDwellMs], [3, 43260]);
    tick(101500, here);
    at = 102000;
    token = 'B';
    changed();
    tick(102500, here);
    at = 103500;
    win.dispatchEvent(new Event('pagehide'));
    check(
      '切号与退出分别按原会话上报，不复用访问标识',
      [sent.at(-2).uid, sent.at(-1).uid, stat().uniqueUsers, stat().visits, stat().totalDwellMs],
      ['A', 'B', 2, 5, 44760]
    );
    check(
      '上报 URL 不包含会话凭据',
      sent.every((r) => r.url === '/api/o2o/analytics')
    );
    tick(110000, here);
    at = 113000;
    api.update(new Map(), here);
    await api.flushAnalytics();
    check('门店下架保留最后一段停留', stat().totalDwellMs, 47760);
    shop.worldY = 1;
    tick(113100, { ...here, y: 8 });
    await api.flushAnalytics();
    check('高架路过不计为街边门店到访', stat().visits, 6);
    tick(113200, { ...here, y: 1 });
    at = 114000;
    await api.flushAnalytics({ includeOpen: true });
    check('退出前提交未离店的停留时长', [stat().visits, stat().totalDwellMs], [7, 48560]);
    tick(114100, { ...here, y: 2 });
    tick(114200, { ...here, y: -10 });
    await api.flushAnalytics();
    check('退出被取消后继续同一次到访，升降离开时只补余量', [stat().visits, stat().totalDwellMs], [7, 48760]);
    const ad = { eventType: 'ad_impression', targetId: 'mixc_west_led', eventId: 'ad-once', dwellMs: 800 };
    store.recordO2OAnalyticsBatch([ad, ad], 'A');
    store.recordO2OAnalyticsBatch([ad], 'B');
    const slot = store.getO2OAnalyticsSummary(7).byAdSlot[0];
    check(
      '广告曝光按会话用户与事件去重，商户归集不影响广告统计',
      [slot.impressions, slot.uniqueUsers, slot.avgDwellMs],
      [2, 2, 800]
    );
  } finally {
    api.dispose();
    store.close();
    delete globalThis.window;
    delete globalThis.document;
  }
  check('组件销毁后取消原会话监听', changed, null);
}

async function checkNetwork() {
  let calls = 0,
    beacons = 0;
  const prev = Object.getOwnPropertyDescriptor(navigator, 'sendBeacon');
  Object.defineProperty(navigator, 'sendBeacon', {
    configurable: true,
    value: () => {
      beacons++;
      return false;
    },
  });
  const api = createO2OAnalytics({
    send: async () => {
      calls++;
      return calls === 2 ? { ok: true, json: async () => ({ ok: false }) } : { ok: false, status: 503 };
    },
  });
  try {
    api.trackEvent({ eventType: 'ad_click', targetId: 'x' });
    await api.flushAnalytics({ useBeacon: true });
    check('访客 Beacon 拒收时回退到 fetch', [beacons, calls], [1, 1]);
    for (let i = 0; i < 5; i++) await api.flushAnalytics();
    check('HTTP 或业务失败最多发送三次', calls, 3);
  } finally {
    api.dispose();
    if (prev) Object.defineProperty(navigator, 'sendBeacon', prev);
    else delete navigator.sendBeacon;
  }
}

try {
  const edge = Date.UTC(2026, 11, 14, 16, 1);
  check(
    '券的截止时间与管理端录入都用北京时间',
    [couponDateInput(edge), parseCouponDate('2026-12-15T00:01')],
    ['2026-12-15T00:01', edge]
  );
  check('卡券包显示准确到分钟的使用期限', couponValidity({ expiresAt: edge }), '有效期至 2026-12-15 00:01');
  check(
    '到期当刻和核销后都不可再使用',
    [
      isUsableCoupon({ status: 'claimed', expiresAt: edge }, edge - 1),
      isUsableCoupon({ status: 'claimed', expiresAt: edge }, edge),
      isUsableCoupon({ status: 'redeemed', expiresAt: edge }, edge - 1),
    ],
    [true, false, false]
  );
  checkLedger();
  checkOffer();
  await checkTelemetry();
  await checkNetwork();
  console.log(`O2O verification: ${checks}/${checks} passed`);
} finally {
  rmSync(temp, { recursive: true, force: true });
}
