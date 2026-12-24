// 客户端只记录曝光、浏览和游戏内到访。领券、核销只认服务端的券码流水。
const EVENT_TYPES = new Set([
  'ad_impression',
  'ad_click',
  'merchant_dwell',
  'merchant_view',
  'coupon_view',
  'coupon_claim',
  'coupon_redeem',
]);
const DAY_MS = 86_400_000;
const SHANGHAI_OFFSET_MS = 8 * 3_600_000;
const LEGACY_GAP_MS = 90_000;

function migrate(db) {
  const columns = new Set(
    db
      .prepare('PRAGMA table_info(o2o_analytics_events)')
      .all()
      .map((r) => r.name)
  );
  for (const name of ['event_id', 'visit_id', 'merchant_id', 'coupon_id']) {
    if (!columns.has(name)) db.exec(`ALTER TABLE o2o_analytics_events ADD COLUMN ${name} TEXT NOT NULL DEFAULT ''`);
  }
  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_o2o_event_id
      ON o2o_analytics_events(user_id, event_id) WHERE event_id <> '';
    CREATE INDEX IF NOT EXISTS idx_o2o_visit
      ON o2o_analytics_events(merchant_id, user_id, visit_id, created_at) WHERE visit_id <> '';
    CREATE INDEX IF NOT EXISTS idx_o2o_claim_merchant ON o2o_coupon_claims(merchant_id);
    CREATE INDEX IF NOT EXISTS idx_o2o_redeem_time ON o2o_coupon_claims(redeemed_at) WHERE status = 'redeemed';
  `);
}

// 在一个 SQLite 快照内生成各维度，避免窗口切换或后台核销导致总数与明细不一致。
// 到访归入首段所在日期，后续心跳只加时长。旧客户端没有访问编号，只能按同一登录用户、
// 同店、相邻上报间隔估算连续停留。旧匿名事件缺少会话标识，不能把不同访客合为一人。
const SUMMARY_SQL = `
  WITH
  legacy AS (
    SELECT id, user_id, COALESCE(NULLIF(merchant_id,''), target_id) AS shop, created_at, dwell_ms,
      LAG(created_at) OVER (
        PARTITION BY user_id, COALESCE(NULLIF(merchant_id,''), target_id) ORDER BY created_at, id
      ) AS prev
    FROM o2o_analytics_events
    WHERE event_type = 'merchant_dwell' AND visit_id = '' AND created_at BETWEEN :since - :gap AND :until
  ),
  sessions AS (
    SELECT *, SUM(CASE WHEN user_id = '' OR prev IS NULL OR created_at - prev > :gap THEN 1 ELSE 0 END)
      OVER (PARTITION BY user_id, shop ORDER BY created_at, id) AS visit
    FROM legacy
  ),
  visits(shop, user_id, started, dwell) AS (
    SELECT shop, user_id, MIN(created_at), SUM(dwell_ms) FROM sessions
    GROUP BY shop, user_id, visit HAVING MIN(created_at) >= :since
    UNION ALL
    SELECT e.merchant_id, e.user_id, MIN(e.created_at), SUM(e.dwell_ms)
    FROM o2o_analytics_events e
    WHERE e.event_type = 'merchant_dwell' AND e.visit_id <> '' AND e.created_at BETWEEN :since AND :until
      AND NOT EXISTS (
        SELECT 1 FROM o2o_analytics_events p
        WHERE p.merchant_id = e.merchant_id AND p.user_id = e.user_id AND p.visit_id = e.visit_id
          AND p.visit_id <> '' AND p.created_at < :since
      )
    GROUP BY e.merchant_id, e.user_id, e.visit_id
  ),
  events(kind, shop, slot, district, uid, at_ms, dwell, claimed_redeemed) AS MATERIALIZED (
    SELECT 'merchant_dwell', m.id, '', m.district, v.user_id, v.started, v.dwell, 0
    FROM visits v JOIN o2o_merchants m ON m.id = v.shop
    UNION ALL
    SELECT e.event_type, m.id, '', m.district, e.user_id, e.created_at, e.dwell_ms, 0
    FROM o2o_analytics_events e
    LEFT JOIN o2o_coupons c ON c.id = e.target_id AND e.event_type = 'coupon_view'
    JOIN o2o_merchants m ON m.id = COALESCE(NULLIF(e.merchant_id,''), e.target_id)
      OR (e.merchant_id = '' AND m.id = c.merchant_id AND NOT EXISTS (
        SELECT 1 FROM o2o_merchants original WHERE original.id = e.target_id
      ))
    WHERE e.event_type IN ('coupon_view','merchant_view') AND e.created_at BETWEEN :since AND :until
    UNION ALL
    SELECT event_type, '', target_id, district, user_id, created_at, dwell_ms, 0
    FROM o2o_analytics_events
    WHERE event_type IN ('ad_impression','ad_click') AND created_at BETWEEN :since AND :until
    UNION ALL
    SELECT 'coupon_claim', cl.merchant_id, '', m.district, cl.user_id, cl.claimed_at, 0,
      CASE WHEN cl.status = 'redeemed' AND cl.redeemed_at BETWEEN cl.claimed_at AND :until THEN 1 ELSE 0 END
    FROM o2o_coupon_claims cl LEFT JOIN o2o_merchants m ON m.id = cl.merchant_id
    WHERE cl.claimed_at BETWEEN :since AND :until
    UNION ALL
    SELECT 'coupon_redeem', cl.merchant_id, '', m.district, cl.user_id, cl.redeemed_at, 0, 0
    FROM o2o_coupon_claims cl LEFT JOIN o2o_merchants m ON m.id = cl.merchant_id
    WHERE cl.status = 'redeemed' AND cl.redeemed_at BETWEEN :since AND :until
  ),
  visitors AS (
    SELECT DISTINCT shop, uid FROM events WHERE kind = 'merchant_dwell' AND uid <> ''
  )
  SELECT 'total' AS section, kind AS key, json_object(
    'count', COUNT(*), 'uniqueUsers', COUNT(DISTINCT NULLIF(uid,'')),
    'totalDwellMs', SUM(dwell), 'redeemedFromClaims', SUM(claimed_redeemed)
  ) AS value FROM events GROUP BY kind
  UNION ALL
  SELECT 'merchant', e.shop, json_object(
    'targetId', e.shop, 'merchantName', COALESCE(m.name,e.shop), 'district', COALESCE(m.district,''),
    'visits', SUM(e.kind = 'merchant_dwell'),
    'uniqueUsers', COUNT(DISTINCT CASE WHEN e.kind = 'merchant_dwell' THEN v.uid END),
    'visitorsWhoClaimed', COUNT(DISTINCT CASE WHEN e.kind = 'coupon_claim' THEN v.uid END),
    'totalDwellMs', SUM(CASE WHEN e.kind = 'merchant_dwell' THEN e.dwell ELSE 0 END),
    'couponViews', SUM(e.kind = 'coupon_view'), 'couponClaims', SUM(e.kind = 'coupon_claim'),
    'couponRedemptions', SUM(e.kind = 'coupon_redeem'), 'redeemedFromClaims', SUM(e.claimed_redeemed)
  )
  FROM events e
  LEFT JOIN visitors v ON v.shop = e.shop AND v.uid = e.uid
  LEFT JOIN o2o_merchants m ON m.id = e.shop
  WHERE e.shop <> '' GROUP BY e.shop
  UNION ALL
  SELECT 'day', strftime('%Y-%m-%d', (at_ms + 28800000) / 1000, 'unixepoch') AS day_key, json_object(
    'impressions', SUM(kind = 'ad_impression'), 'visits', SUM(kind = 'merchant_dwell'),
    'couponClaims', SUM(kind = 'coupon_claim'), 'couponRedemptions', SUM(kind = 'coupon_redeem'),
    'redeemedFromClaims', SUM(claimed_redeemed)
  ) FROM events GROUP BY day_key
  UNION ALL
  SELECT 'slot', e.slot, json_object(
    'targetId', e.slot, 'slotName', COALESCE(s.name,e.slot), 'district', COALESCE(s.district,''),
    'impressions', COUNT(*), 'uniqueUsers', COUNT(DISTINCT NULLIF(e.uid,'')),
    'avgDwellMs', ROUND(AVG(e.dwell))
  ) FROM events e LEFT JOIN ad_slots s ON s.id = e.slot WHERE e.kind = 'ad_impression' GROUP BY e.slot
  UNION ALL
  SELECT 'district', COALESCE(NULLIF(district,''),'未知区域') AS district_name, json_object(
    'events', COUNT(*), 'uniqueUsers', COUNT(DISTINCT NULLIF(uid,'')), 'totalDwellMs', SUM(dwell)
  ) FROM events GROUP BY district_name
`;

function field(value, limit = 80) {
  return typeof value === 'string' ? value.trim().slice(0, limit) : '';
}

export function createO2OAnalyticsStore({ db, assertOpen, runInTransaction, getShanghaiDayKey }) {
  runInTransaction(() => migrate(db));
  const merchant = db.prepare('SELECT id, district FROM o2o_merchants WHERE id = ?');
  const coupon = db.prepare('SELECT id, merchant_id FROM o2o_coupons WHERE id = ?');
  const insert = db.prepare(`
    INSERT INTO o2o_analytics_events (
      event_type, target_id, district, user_id, dwell_ms, created_at, event_id, visit_id, merchant_id, coupon_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, event_id) WHERE event_id <> '' DO NOTHING
  `);
  const report = db.prepare(SUMMARY_SQL);

  function recordO2OAnalyticsBatch(events = [], userId = '') {
    assertOpen();
    if (!Array.isArray(events) || !events.length) return { ok: true, inserted: 0 };
    const uid = field(userId, 64);
    const now = Date.now();
    let inserted = 0;
    runInTransaction(() => {
      for (const ev of events.slice(0, 100)) {
        const type = field(ev?.eventType || ev?.type, 40);
        if (!EVENT_TYPES.has(type)) continue;
        let shopId = field(ev.merchantId);
        let couponId = field(ev.couponId);
        const target = field(ev.targetId || ev.id) || couponId || shopId;
        if (!target) continue;
        let district = field(ev.district, 48);
        if (type.startsWith('ad_')) {
          shopId = couponId = '';
        } else {
          const isCoupon = type.startsWith('coupon_');
          const cp =
            isCoupon && (couponId || type !== 'coupon_view' || !merchant.get(target))
              ? coupon.get(couponId || target)
              : null;
          if (couponId && !cp) continue;
          if (cp && shopId && cp.merchant_id !== shopId) continue;
          const shop = merchant.get(cp?.merchant_id || shopId || target);
          if (!shop || (target !== shop.id && target !== cp?.id)) continue;
          shopId = shop.id;
          couponId = cp?.id || '';
          district = shop.district || district;
        }
        // 只使用当前会话与接收时间。客户端自报的领券、核销事件留作排错，不计入业务报表。
        const dwell = Math.max(0, Math.min(3_600_000, Math.floor(Number(ev.dwellMs) || 0)));
        const visitId = type === 'merchant_dwell' ? field(ev.visitId) : '';
        inserted += Number(
          insert.run(type, target, district, uid, dwell, now, field(ev.eventId), visitId, shopId, couponId).changes
        );
      }
    });
    return { ok: true, inserted };
  }

  function getO2OAnalyticsSummary(days = 7, now = Date.now()) {
    assertOpen();
    const until = Number.isFinite(Number(now)) ? Math.floor(Number(now)) : Date.now();
    const safeDays = Math.max(1, Math.min(90, Math.floor(Number(days) || 7)));
    const today = Math.floor((until + SHANGHAI_OFFSET_MS) / DAY_MS) * DAY_MS - SHANGHAI_OFFSET_MS;
    const sinceMs = today - (safeDays - 1) * DAY_MS;
    const totalsByEventType = {};
    const byMerchant = [];
    const byAdSlot = [];
    const byDistrict = [];
    const daily = new Map();
    for (let i = 0; i < safeDays; i++) {
      const dayKey = getShanghaiDayKey(sinceMs + i * DAY_MS);
      daily.set(dayKey, {
        dayKey,
        impressions: 0,
        visits: 0,
        couponClaims: 0,
        couponRedemptions: 0,
        redeemedFromClaims: 0,
      });
    }
    for (const { section, key, value } of report.iterate({ since: sinceMs, until, gap: LEGACY_GAP_MS })) {
      const row = JSON.parse(value);
      switch (section) {
        case 'total':
          totalsByEventType[key] = row;
          break;
        case 'merchant':
          row.avgDwellMs = row.visits ? Math.round(row.totalDwellMs / row.visits) : 0;
          row.conversionPct = row.uniqueUsers ? Math.round((row.visitorsWhoClaimed * 1000) / row.uniqueUsers) / 10 : 0;
          byMerchant.push(row);
          break;
        case 'day':
          daily.set(key, { dayKey: key, ...row });
          break;
        case 'slot':
          byAdSlot.push(row);
          break;
        case 'district':
          byDistrict.push({ district: key, ...row });
          break;
      }
    }
    byMerchant.sort((a, b) => b.visits - a.visits || b.couponClaims - a.couponClaims || b.couponViews - a.couponViews);
    byAdSlot.sort((a, b) => b.impressions - a.impressions);
    byDistrict.sort((a, b) => b.events - a.events);
    return {
      days: safeDays,
      sinceMs,
      untilMs: until,
      totalsByEventType,
      byAdSlot,
      byMerchant,
      byDistrict,
      dailySeries: [...daily.values()],
    };
  }

  return { recordO2OAnalyticsBatch, getO2OAnalyticsSummary };
}
