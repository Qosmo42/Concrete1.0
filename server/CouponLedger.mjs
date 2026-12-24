import crypto from 'node:crypto';
import { mapCouponRow } from './O2OCatalogStore.mjs';

// 旧券没有发券时快照，只能采用升级时服务端可核实的条款。不读取玩家上报的券面。
function migrateTerms(db) {
  const columns = db.prepare('PRAGMA table_info(o2o_coupon_claims)').all();
  if (!columns.some((c) => c.name === 'terms_json')) {
    db.exec('ALTER TABLE o2o_coupon_claims ADD COLUMN terms_json TEXT');
  }
  db.exec(`
    UPDATE o2o_coupon_claims AS cl SET terms_json = (
      SELECT json_object('title', c.title, 'subtitle', c.subtitle, 'discountText', c.discount_text,
        'minSpendText', c.min_spend_text, 'coinCost', c.coin_cost, 'expiresAt', c.expires_at)
      FROM o2o_coupons c WHERE c.id = cl.coupon_id
    ) WHERE terms_json IS NULL
  `);
}

export function createCouponLedger({
  db,
  assertOpen,
  runInTransaction,
  readWallet,
  writeWallet,
  getPlayerSave,
  restoreAccountCoupons,
  stmtGetMerchant,
  stmtGetCoupon,
  codeAlphabet,
}) {
  runInTransaction(() => migrateTerms(db));
  const stmtIncrementCouponClaimed = db.prepare(`
    UPDATE o2o_coupons
    SET claimed_count = claimed_count + 1, updated_at = ?
    WHERE id = ? AND active = 1 AND (total_stock <= 0 OR claimed_count < total_stock)
  `);
  const stmtIncrementCouponRedeemed = db.prepare(`
    UPDATE o2o_coupons SET redeemed_count = redeemed_count + 1, updated_at = ? WHERE id = ?
  `);
  const stmtCountUserCouponClaims = db.prepare(`
    SELECT COUNT(*) AS cnt FROM o2o_coupon_claims WHERE coupon_id = ? AND user_id = ?
  `);
  const stmtGetCouponClaimByCode = db.prepare('SELECT * FROM o2o_coupon_claims WHERE code = ?');
  const stmtInsertCouponClaim = db.prepare(`
    INSERT INTO o2o_coupon_claims (code, coupon_id, merchant_id, user_id, status, claimed_at, redeemed_at, redeemed_by, request_id, terms_json)
    VALUES (?, ?, ?, ?, 'claimed', ?, 0, '', ?, ?)
  `);
  const stmtMarkCouponClaimRedeemed = db.prepare(`
    UPDATE o2o_coupon_claims
    SET status = 'redeemed', redeemed_at = ?, redeemed_by = ?
    WHERE code = ? AND status = 'claimed'
  `);

  function generateUniqueCouponCode() {
    for (let attempt = 0; attempt < 64; attempt++) {
      const bytes = crypto.randomBytes(8);
      let a = '';
      let b = '';
      for (let i = 0; i < 4; i++) {
        a += codeAlphabet[bytes[i] % codeAlphabet.length];
        b += codeAlphabet[bytes[i + 4] % codeAlphabet.length];
      }
      const code = `LZCP-${a}-${b}`;
      if (!stmtGetCouponClaimByCode.get(code)) return code;
    }
    return `LZCP-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  }

  function couponStock(id) {
    const row = stmtGetCoupon.get(id);
    const totalStock = Number(row?.total_stock) || 0;
    const claimedCount = Number(row?.claimed_count) || 0;
    return { totalStock, claimedCount, remainingStock: totalStock ? Math.max(0, totalStock - claimedCount) : -1 };
  }

  function claimO2OCoupon(couponId, userId, now = Date.now(), requestId = '', offerRevision) {
    assertOpen();
    const cid = typeof couponId === 'string' ? couponId.trim() : '';
    const uid = typeof userId === 'string' ? userId.trim() : '';
    if (!cid || !uid) return { ok: false, status: 400, error: '无效的领券参数' };
    const ts = Number.isFinite(Number(now)) ? Math.floor(Number(now)) : Date.now();

    return runInTransaction(() => {
      const account = readWallet(uid);
      if (!account) return { ok: false, status: 404, error: '账号不存在' };
      const { user, isAuthor, profile, currentCoins } = account;

      // 网络在扣款后中断时，重试同一请求只返回原券及当前余额，不占第二份库存。
      if (requestId) {
        if (typeof requestId !== 'string' || !/^[a-zA-Z0-9_-]{8,80}$/.test(requestId)) {
          return { ok: false, status: 400, error: '无效的兑换编号' };
        }
        const prev = db
          .prepare('SELECT code, coupon_id FROM o2o_coupon_claims WHERE user_id = ? AND request_id = ?')
          .get(uid, requestId);
        if (prev) {
          if (prev.coupon_id !== cid) return { ok: false, status: 409, error: '兑换编号已被其他券使用' };
          const save = getPlayerSave(uid);
          const claim = save?.progress?.coupons?.find((item) => item?.code === prev.code);
          if (!claim) return { ok: false, status: 409, error: '请刷新券包确认兑换结果' };
          return {
            ok: true,
            replayed: true,
            stock: couponStock(cid),
            claim,
            coinCost: claim.coinCost,
            coins: save.progress.coins,
            profile: save.progress,
            saveRevision: save.saveRevision,
          };
        }
      }

      const cpRow = stmtGetCoupon.get(cid);
      if (!cpRow || Number(cpRow.active) !== 1) {
        return { ok: false, status: 404, error: '该优惠券已下架或不存在' };
      }
      const expiresAt = Number(cpRow.expires_at) || 0;
      if (expiresAt > 0 && expiresAt <= ts) {
        return { ok: false, status: 410, error: '该优惠券已过期' };
      }

      const merchantRow = stmtGetMerchant.get(cpRow.merchant_id);
      if (!merchantRow || Number(merchantRow.active) !== 1) {
        return { ok: false, status: 400, error: '关联商户暂未营业' };
      }

      // 新客户端带上玩家点击时的券面指纹。已成功的幂等重试在上面直接返回原券。
      if (offerRevision !== undefined) {
        const coupon = mapCouponRow(cpRow);
        if (coupon.offerRevision !== offerRevision) {
          return {
            ok: false,
            status: 409,
            code: 'offer_changed',
            coupon,
            error: '优惠内容已更新，本次未扣款。请确认最新价格和使用条件后重新领取。',
          };
        }
      }

      const perLimit = Math.max(1, Number(cpRow.per_user_limit) || 1);
      const userClaimed = Number(stmtCountUserCouponClaims.get(cid, uid)?.cnt || 0);
      if (userClaimed >= perLimit) {
        return { ok: false, status: 409, error: '你已达到该优惠券的领取上限' };
      }

      const coinCost = Math.max(0, Math.floor(Number(cpRow.coin_cost) || 0));
      const minActiveMin = Math.max(0, Math.floor(Number(cpRow.min_active_min) || 0));
      if (minActiveMin > 0 && !isAuthor) {
        const accountAgeMin = Math.floor(Math.max(0, ts - (Number(user.createdAt) || 0)) / 60000);
        if (accountAgeMin < minActiveMin) {
          return {
            ok: false,
            status: 403,
            error: `该尊享券需入驻满 ${minActiveMin} 分钟后方可兑换（当前还差 ${Math.max(1, minActiveMin - accountAgeMin)} 分钟）`,
          };
        }
      }

      if (coinCost > 0 && !isAuthor && currentCoins < coinCost) {
        return {
          ok: false,
          status: 402,
          error: `柳州币不足（兑换需要 ¥${coinCost.toLocaleString('zh-CN')}，当前余额 ¥${currentCoins.toLocaleString('zh-CN')}）`,
          coins: currentCoins,
          coinCost,
        };
      }

      const incRes = stmtIncrementCouponClaimed.run(ts, cid);
      if (Number(incRes?.changes || 0) === 0) {
        return { ok: false, status: 409, stock: couponStock(cid), error: '该优惠券已被领完啦' };
      }

      if (coinCost > 0 && !isAuthor) {
        profile.coins = Math.max(0, currentCoins - coinCost);
      }

      const code = generateUniqueCouponCode();
      const terms = {
        title: cpRow.title || '',
        subtitle: cpRow.subtitle || '',
        discountText: cpRow.discount_text || '',
        minSpendText: cpRow.min_spend_text || '',
        coinCost,
        expiresAt,
      };
      stmtInsertCouponClaim.run(code, cid, cpRow.merchant_id, uid, ts, requestId || null, JSON.stringify(terms));
      restoreAccountCoupons(uid, profile);
      const couponRecord = profile.coupons.find((entry) => entry?.code === code);
      const nextRev = writeWallet(account, ts);

      return {
        ok: true,
        claim: couponRecord,
        stock: couponStock(cid),
        coinCost,
        coins: isAuthor ? currentCoins : profile.coins,
        profile,
        saveRevision: nextRev,
      };
    });
  }

  function redeemO2OCoupon(code, operator = 'admin', now = Date.now()) {
    assertOpen();
    const cleanCode = typeof code === 'string' ? code.trim().toUpperCase() : '';
    if (!cleanCode) return { ok: false, status: 400, error: '请输入核销码' };
    const ts = Number.isFinite(Number(now)) ? Math.floor(Number(now)) : Date.now();
    const cleanOp = String(operator || 'admin')
      .trim()
      .slice(0, 64);

    return runInTransaction(() => {
      const claimRow = stmtGetCouponClaimByCode.get(cleanCode);
      if (!claimRow) return { ok: false, status: 404, error: '核销码不存在' };
      if (claimRow.status === 'redeemed') {
        return { ok: false, status: 409, error: '该优惠券已完成核销，请勿重复使用' };
      }
      const expiresAt = Number(JSON.parse(claimRow.terms_json).expiresAt) || 0;
      if (expiresAt > 0 && expiresAt <= ts) {
        return { ok: false, status: 410, error: '该优惠券已过期' };
      }

      const updRes = stmtMarkCouponClaimRedeemed.run(ts, cleanOp, cleanCode);
      if (Number(updRes?.changes || 0) === 0) {
        return { ok: false, status: 409, error: '优惠券核销状态冲突' };
      }
      stmtIncrementCouponRedeemed.run(ts, claimRow.coupon_id);

      let nextRev = null;
      const uid = claimRow.user_id;
      const account = readWallet(uid);
      if (account?.existingSave) {
        restoreAccountCoupons(uid, account.profile);
        nextRev = writeWallet(account, ts);
      }

      return {
        ok: true,
        claim: lookupCouponClaim(cleanCode),
        userId: uid,
        saveRevision: nextRev,
      };
    });
  }

  function mapClaim(r) {
    return {
      ...JSON.parse(r.terms_json),
      code: r.code,
      couponId: r.coupon_id,
      merchantId: r.merchant_id,
      merchantName: r.m_name || '',
      district: r.m_district || '',
      address: r.m_address || '',
      accentColor: r.m_accent_color || '#FF5C35',
      status: r.status,
      claimedAt: Number(r.claimed_at) || 0,
      redeemedAt: Number(r.redeemed_at) || 0,
      redeemedBy: r.redeemed_by || '',
    };
  }

  const list = db.prepare(`
    SELECT cl.*, m.name AS m_name, m.district AS m_district, m.address AS m_address, m.accent_color AS m_accent_color
    FROM o2o_coupon_claims cl
    LEFT JOIN o2o_merchants m ON m.id = cl.merchant_id
    WHERE cl.user_id = ? ORDER BY cl.claimed_at DESC, cl.rowid DESC LIMIT ?
  `);
  function listUserCoupons(userId, limit = 100) {
    assertOpen();
    const uid = typeof userId === 'string' ? userId.trim() : '';
    return uid ? list.all(uid, limit).map(mapClaim) : [];
  }

  const lookup = db.prepare(`
    SELECT cl.*, m.name AS m_name, m.district AS m_district, m.address AS m_address, m.accent_color AS m_accent_color,
      u.username AS u_username, u.resident_no AS u_resident_no, p.nickname AS p_name
    FROM o2o_coupon_claims cl
    LEFT JOIN o2o_merchants m ON m.id = cl.merchant_id
    LEFT JOIN users u ON u.id = cl.user_id
    LEFT JOIN player_saves p ON p.user_id = cl.user_id
    WHERE cl.code = ?
  `);
  function lookupCouponClaim(code) {
    assertOpen();
    const cleanCode = typeof code === 'string' ? code.trim().toUpperCase() : '';
    const r = cleanCode && lookup.get(cleanCode);
    if (!r) return null;
    return {
      ...mapClaim(r),
      userId: r.user_id,
      username: r.u_username || '',
      nick: r.p_name?.trim() || r.u_username || r.user_id,
      residentNo: r.u_resident_no || '',
    };
  }

  return { claimO2OCoupon, redeemO2OCoupon, listUserCoupons, lookupCouponClaim };
}
