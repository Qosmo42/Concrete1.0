// 游戏、商户后台与报表都按柳州当地时间（东八区）理解日期，避免设备时区改变券的有效期。
export function couponDateInput(timestamp) {
  const time = Number(timestamp);
  if (!Number.isFinite(time) || time <= 0) return '';
  const d = new Date(time + 8 * 3600_000);
  return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 16) : '';
}

export function parseCouponDate(value) {
  if (!value) return 0;
  const time = Date.parse(value + '+08:00');
  if (!Number.isFinite(time) || time <= 0) throw new Error('请选择有效的过期时间');
  return time;
}

export function formatCouponTime(timestamp) {
  return couponDateInput(timestamp).replace('T', ' ') || '—';
}

export function couponValidity(coupon) {
  if (coupon?.status === 'redeemed') return '核销于 ' + formatCouponTime(coupon.redeemedAt);
  return Number(coupon?.expiresAt) > 0 ? '有效期至 ' + formatCouponTime(coupon.expiresAt) : '长期有效';
}

export function isUsableCoupon(coupon, now = Date.now()) {
  return Boolean(
    coupon &&
    coupon.status !== 'redeemed' &&
    coupon.status !== 'expired' &&
    (!Number(coupon.expiresAt) || Number(coupon.expiresAt) > now)
  );
}
