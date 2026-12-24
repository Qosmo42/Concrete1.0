import crypto from 'node:crypto';

export function mapCouponRow(r) {
  if (!r) return null;
  const totalStock = Number(r.total_stock) || 0;
  const claimedCount = Number(r.claimed_count) || 0;
  // 库存和 updated_at 在每次发券时也会变化，只为玩家实际确认的条款生成指纹。
  const offerRevision = crypto
    .createHash('sha256')
    .update(
      JSON.stringify([
        r.id,
        r.merchant_id,
        r.title,
        r.subtitle,
        r.discount_text,
        r.min_spend_text,
        r.coin_cost,
        r.min_active_min,
        r.per_user_limit,
        r.expires_at,
      ])
    )
    .digest('hex');
  return {
    offerRevision,
    id: r.id,
    merchantId: r.merchant_id,
    title: r.title || '',
    subtitle: r.subtitle || '',
    discountText: r.discount_text || '',
    minSpendText: r.min_spend_text || '',
    coinCost: Math.max(0, Math.floor(Number(r.coin_cost) || 0)),
    minActiveMin: Math.max(0, Math.floor(Number(r.min_active_min) || 0)),
    totalStock,
    claimedCount,
    redeemedCount: Number(r.redeemed_count) || 0,
    remainingStock: totalStock > 0 ? Math.max(0, totalStock - claimedCount) : -1,
    perUserLimit: Math.max(1, Number(r.per_user_limit) || 1),
    expiresAt: Number(r.expires_at) || 0,
    active: Number(r.active) === 1,
    createdAt: Number(r.created_at) || 0,
    updatedAt: Number(r.updated_at) || 0,
  };
}

export function createO2OCatalogStore({ db, assertOpen, stmtGetMerchant, stmtGetCoupon }) {
  const stmtInsertMerchant = db.prepare(`
    INSERT INTO o2o_merchants (
      id, name, category, district, address, description, poster_url,
      x, y, z, radius, accent_color, active, created_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const stmtUpdateMerchant = db.prepare(`
    UPDATE o2o_merchants
    SET name = ?, category = ?, district = ?, address = ?, description = ?, poster_url = ?,
        x = ?, y = ?, z = ?, radius = ?, accent_color = ?, active = ?, updated_at = ?
    WHERE id = ?
  `);
  const stmtDeleteMerchant = db.prepare(`
    DELETE FROM o2o_merchants WHERE id = ? AND NOT EXISTS (
      SELECT 1 FROM o2o_coupon_claims WHERE merchant_id = ?
    )
  `);

  const stmtInsertCoupon = db.prepare(`
    INSERT INTO o2o_coupons (
      id, merchant_id, title, subtitle, discount_text, min_spend_text,
      coin_cost, min_active_min,
      total_stock, claimed_count, redeemed_count, per_user_limit, expires_at, active, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?)
  `);
  const stmtUpdateCoupon = db.prepare(`
    UPDATE o2o_coupons
    SET title = ?, subtitle = ?, discount_text = ?, min_spend_text = ?,
        coin_cost = ?, min_active_min = ?,
        total_stock = ?, per_user_limit = ?, expires_at = ?, active = ?, updated_at = ?
    WHERE id = ?
  `);
  const stmtDeleteCoupon = db.prepare(`
    DELETE FROM o2o_coupons WHERE id = ? AND NOT EXISTS (
      SELECT 1 FROM o2o_coupon_claims WHERE coupon_id = ?
    )
  `);

  // --- O2O Merchants & Coupons ---
  function mapMerchantRow(r) {
    if (!r) return null;
    return {
      id: r.id,
      name: r.name || '',
      category: r.category || '',
      district: r.district || '',
      address: r.address || '',
      description: r.description || '',
      posterUrl: r.poster_url || '',
      x: Number(r.x) || 0,
      y: Number(r.y) || 0,
      z: Number(r.z) || 0,
      radius: Number(r.radius) || 14,
      accentColor: r.accent_color || '#FF5C35',
      active: Number(r.active) === 1,
      createdBy: r.created_by || '',
      createdAt: Number(r.created_at) || 0,
      updatedAt: Number(r.updated_at) || 0,
    };
  }

  function listO2OMerchants({ activeOnly = false, district = '', search = '', limit = 100, offset = 0 } = {}) {
    assertOpen();
    const safeLimit = Math.max(1, Math.min(200, Math.floor(Number(limit) || 100)));
    const safeOffset = Math.max(0, Math.floor(Number(offset) || 0));
    const where = [];
    const params = [];
    if (activeOnly) where.push('active = 1');
    if (typeof district === 'string' && district.trim()) {
      where.push('district = ?');
      params.push(district.trim());
    }
    if (typeof search === 'string' && search.trim()) {
      const like = `%${search.trim()}%`;
      where.push('(name LIKE ? OR category LIKE ? OR district LIKE ? OR address LIKE ?)');
      params.push(like, like, like, like);
    }
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const total = Number(db.prepare(`SELECT COUNT(*) AS cnt FROM o2o_merchants ${whereSql}`).get(...params)?.cnt || 0);
    const rows = db
      .prepare(
        `
      SELECT * FROM o2o_merchants
      ${whereSql}
      ORDER BY active DESC, created_at ASC, id ASC
      LIMIT ? OFFSET ?
    `
      )
      .all(...params, safeLimit, safeOffset);

    const allCoupons = db
      .prepare(
        `
      SELECT * FROM o2o_coupons
      WHERE merchant_id IN (SELECT value FROM json_each(?))
      ORDER BY created_at DESC, id ASC
    `
      )
      .all(JSON.stringify(rows.map((row) => row.id)))
      .map(mapCouponRow);
    const couponsByMerchant = new Map();
    for (const c of allCoupons) {
      if (activeOnly && !c.active) continue;
      if (!couponsByMerchant.has(c.merchantId)) couponsByMerchant.set(c.merchantId, []);
      couponsByMerchant.get(c.merchantId).push(c);
    }

    return {
      items: rows.map((r) => {
        const m = mapMerchantRow(r);
        m.coupons = couponsByMerchant.get(m.id) || [];
        return m;
      }),
      total,
      limit: safeLimit,
      offset: safeOffset,
    };
  }

  function getActiveO2OMerchants(now = Date.now()) {
    assertOpen();
    const ts = Number.isFinite(Number(now)) ? Math.floor(Number(now)) : Date.now();
    const res = listO2OMerchants({ activeOnly: true, limit: 200, offset: 0 });
    return res.items.map((m) => ({
      ...m,
      coupons: (m.coupons || []).filter((c) => c.active && (c.expiresAt === 0 || c.expiresAt > ts)),
    }));
  }

  function createO2OMerchant({
    id = '',
    name = '',
    category = '本地好店',
    district = '柳州城中',
    address = '',
    description = '',
    posterUrl = '',
    x = 0,
    y = 0,
    z = 0,
    radius = 14,
    accentColor = '#FF5C35',
    active = true,
    createdBy = 'admin',
  } = {}) {
    assertOpen();
    const cleanName = String(name || '')
      .trim()
      .slice(0, 64);
    if (!cleanName) return { ok: false, status: 400, error: '商户名称不能为空' };
    const now = Date.now();
    const cleanId =
      typeof id === 'string' && id.trim()
        ? id.trim().slice(0, 64)
        : `mch_${now.toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
    if (stmtGetMerchant.get(cleanId)) {
      return { ok: false, status: 409, error: '商户 ID 已存在' };
    }
    stmtInsertMerchant.run(
      cleanId,
      cleanName,
      String(category || '本地好店')
        .trim()
        .slice(0, 32),
      String(district || '柳州城中')
        .trim()
        .slice(0, 48),
      String(address || '')
        .trim()
        .slice(0, 120),
      String(description || '')
        .trim()
        .slice(0, 500),
      String(posterUrl || '')
        .trim()
        .slice(0, 500),
      Number.isFinite(Number(x)) ? Number(x) : 0,
      Number.isFinite(Number(y)) ? Number(y) : 0,
      Number.isFinite(Number(z)) ? Number(z) : 0,
      Number.isFinite(Number(radius)) ? Math.max(4, Math.min(80, Number(radius))) : 14,
      String(accentColor || '#FF5C35')
        .trim()
        .slice(0, 24),
      active ? 1 : 0,
      String(createdBy || 'admin').slice(0, 64),
      now,
      now
    );
    return { ok: true, merchant: mapMerchantRow(stmtGetMerchant.get(cleanId)) };
  }

  function updateO2OMerchant(id, patch = {}) {
    assertOpen();
    const cleanId = typeof id === 'string' ? id.trim() : '';
    if (!cleanId) return null;
    const existing = stmtGetMerchant.get(cleanId);
    if (!existing) return null;
    const now = Date.now();
    stmtUpdateMerchant.run(
      patch.name !== undefined
        ? String(patch.name || '')
            .trim()
            .slice(0, 64)
        : existing.name,
      patch.category !== undefined
        ? String(patch.category || '')
            .trim()
            .slice(0, 32)
        : existing.category,
      patch.district !== undefined
        ? String(patch.district || '')
            .trim()
            .slice(0, 48)
        : existing.district,
      patch.address !== undefined
        ? String(patch.address || '')
            .trim()
            .slice(0, 120)
        : existing.address,
      patch.description !== undefined
        ? String(patch.description || '')
            .trim()
            .slice(0, 500)
        : existing.description,
      patch.posterUrl !== undefined
        ? String(patch.posterUrl || '')
            .trim()
            .slice(0, 500)
        : existing.poster_url,
      patch.x !== undefined && Number.isFinite(Number(patch.x)) ? Number(patch.x) : Number(existing.x),
      patch.y !== undefined && Number.isFinite(Number(patch.y)) ? Number(patch.y) : Number(existing.y),
      patch.z !== undefined && Number.isFinite(Number(patch.z)) ? Number(patch.z) : Number(existing.z),
      patch.radius !== undefined && Number.isFinite(Number(patch.radius))
        ? Math.max(4, Math.min(80, Number(patch.radius)))
        : Number(existing.radius),
      patch.accentColor !== undefined
        ? String(patch.accentColor || '#FF5C35')
            .trim()
            .slice(0, 24)
        : existing.accent_color,
      patch.active !== undefined ? (patch.active ? 1 : 0) : Number(existing.active),
      now,
      cleanId
    );
    return mapMerchantRow(stmtGetMerchant.get(cleanId));
  }

  function deleteO2OMerchant(id) {
    assertOpen();
    if (!id || typeof id !== 'string') return false;
    // 级联删除会同时删除已发券码及其核销记录。有流水时只能下架。
    const cleanId = id.trim();
    if (stmtDeleteMerchant.run(cleanId, cleanId).changes) return true;
    return stmtGetMerchant.get(cleanId) ? null : false;
  }

  function listO2OCoupons({ merchantId = '', activeOnly = false, limit = 100, offset = 0 } = {}) {
    assertOpen();
    const safeLimit = Math.max(1, Math.min(200, Math.floor(Number(limit) || 100)));
    const safeOffset = Math.max(0, Math.floor(Number(offset) || 0));
    const where = [];
    const params = [];
    if (typeof merchantId === 'string' && merchantId.trim()) {
      where.push('c.merchant_id = ?');
      params.push(merchantId.trim());
    }
    if (activeOnly) where.push('c.active = 1');
    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const total = Number(db.prepare(`SELECT COUNT(*) AS cnt FROM o2o_coupons c ${whereSql}`).get(...params)?.cnt || 0);
    const rows = db
      .prepare(
        `
      SELECT c.*, m.name AS merchant_name, m.district AS merchant_district
      FROM o2o_coupons c
      LEFT JOIN o2o_merchants m ON m.id = c.merchant_id
      ${whereSql}
      ORDER BY c.active DESC, c.created_at DESC
      LIMIT ? OFFSET ?
    `
      )
      .all(...params, safeLimit, safeOffset);
    return {
      items: rows.map((r) => ({
        ...mapCouponRow(r),
        merchantName: r.merchant_name || '',
        merchantDistrict: r.merchant_district || '',
      })),
      total,
      limit: safeLimit,
      offset: safeOffset,
    };
  }

  function createO2OCoupon({
    id = '',
    merchantId = '',
    title = '',
    subtitle = '',
    discountText = '',
    minSpendText = '',
    coinCost = 0,
    minActiveMin = 0,
    totalStock = 100,
    perUserLimit = 1,
    expiresAt = 0,
    active = true,
  } = {}) {
    assertOpen();
    const mid = typeof merchantId === 'string' ? merchantId.trim() : '';
    if (!mid || !stmtGetMerchant.get(mid)) {
      return { ok: false, status: 400, error: '无效的关联商户 merchantId' };
    }
    const cleanTitle = String(title || '')
      .trim()
      .slice(0, 80);
    if (!cleanTitle) return { ok: false, status: 400, error: '优惠券标题不能为空' };
    const now = Date.now();
    const cleanId =
      typeof id === 'string' && id.trim()
        ? id.trim().slice(0, 64)
        : `cp_${now.toString(36)}_${crypto.randomBytes(3).toString('hex')}`;
    if (stmtGetCoupon.get(cleanId)) return { ok: false, status: 409, error: '优惠券 ID 已存在' };
    stmtInsertCoupon.run(
      cleanId,
      mid,
      cleanTitle,
      String(subtitle || '')
        .trim()
        .slice(0, 140),
      String(discountText || '')
        .trim()
        .slice(0, 40),
      String(minSpendText || '')
        .trim()
        .slice(0, 40),
      Math.max(0, Math.min(10000000, Math.floor(Number(coinCost) || 0))),
      Math.max(0, Math.min(100000, Math.floor(Number(minActiveMin) || 0))),
      Math.max(0, Math.min(1000000, Math.floor(Number(totalStock) || 0))),
      Math.max(1, Math.min(99, Math.floor(Number(perUserLimit) || 1))),
      Number.isFinite(Number(expiresAt)) ? Math.max(0, Math.floor(Number(expiresAt))) : 0,
      active ? 1 : 0,
      now,
      now
    );
    return { ok: true, coupon: mapCouponRow(stmtGetCoupon.get(cleanId)) };
  }

  function updateO2OCoupon(id, patch = {}) {
    assertOpen();
    const cleanId = typeof id === 'string' ? id.trim() : '';
    if (!cleanId) return null;
    const existing = stmtGetCoupon.get(cleanId);
    if (!existing) return null;
    const now = Date.now();
    stmtUpdateCoupon.run(
      patch.title !== undefined
        ? String(patch.title || '')
            .trim()
            .slice(0, 80)
        : existing.title,
      patch.subtitle !== undefined
        ? String(patch.subtitle || '')
            .trim()
            .slice(0, 140)
        : existing.subtitle,
      patch.discountText !== undefined
        ? String(patch.discountText || '')
            .trim()
            .slice(0, 40)
        : existing.discount_text,
      patch.minSpendText !== undefined
        ? String(patch.minSpendText || '')
            .trim()
            .slice(0, 40)
        : existing.min_spend_text,
      patch.coinCost !== undefined && Number.isFinite(Number(patch.coinCost))
        ? Math.max(0, Math.min(10000000, Math.floor(Number(patch.coinCost))))
        : Math.max(0, Math.floor(Number(existing.coin_cost) || 0)),
      patch.minActiveMin !== undefined && Number.isFinite(Number(patch.minActiveMin))
        ? Math.max(0, Math.min(100000, Math.floor(Number(patch.minActiveMin))))
        : Math.max(0, Math.floor(Number(existing.min_active_min) || 0)),
      patch.totalStock !== undefined && Number.isFinite(Number(patch.totalStock))
        ? Math.max(0, Math.floor(Number(patch.totalStock)))
        : Number(existing.total_stock),
      patch.perUserLimit !== undefined && Number.isFinite(Number(patch.perUserLimit))
        ? Math.max(1, Math.floor(Number(patch.perUserLimit)))
        : Number(existing.per_user_limit),
      patch.expiresAt !== undefined && Number.isFinite(Number(patch.expiresAt))
        ? Math.max(0, Math.floor(Number(patch.expiresAt)))
        : Number(existing.expires_at),
      patch.active !== undefined ? (patch.active ? 1 : 0) : Number(existing.active),
      now,
      cleanId
    );
    return mapCouponRow(stmtGetCoupon.get(cleanId));
  }

  function deleteO2OCoupon(id) {
    assertOpen();
    if (!id || typeof id !== 'string') return false;
    // 级联删除会同时删除已发券码及其核销记录。有流水时只能下架。
    const cleanId = id.trim();
    if (stmtDeleteCoupon.run(cleanId, cleanId).changes) return true;
    return stmtGetCoupon.get(cleanId) ? null : false;
  }

  return {
    listO2OMerchants,
    getActiveO2OMerchants,
    createO2OMerchant,
    updateO2OMerchant,
    deleteO2OMerchant,
    listO2OCoupons,
    createO2OCoupon,
    updateO2OCoupon,
    deleteO2OCoupon,
  };
}
