/**
 * 金额精度治理：全链路以整数“分”存储与计算，仅在展示层格式化为“元”。
 */

/** 用户输入的元（字符串或数字）→ 整数分。使用字符串切分避免 0.1 + 0.2 类浮点误差 */
export function yuanToCents(input: string | number): number {
  const s = String(input).trim();
  if (!/^-?\d+(\.\d{0,2})?$/.test(s)) return NaN;
  const negative = s.startsWith('-');
  const [intPart, decPart = ''] = s.replace('-', '').split('.');
  const cents = Number(intPart) * 100 + Number(decPart.padEnd(2, '0'));
  return negative ? -cents : cents;
}

/** 整数分 → 元的字符串（保留两位小数），不经过浮点除法 */
export function centsToYuan(cents: number): string {
  const negative = cents < 0;
  const abs = Math.abs(Math.round(cents));
  const s = `${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
  return negative ? `-${s}` : s;
}

const cnyFormatter = new Intl.NumberFormat('zh-CN', {
  style: 'currency',
  currency: 'CNY',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const plainFormatter = new Intl.NumberFormat('zh-CN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** 格式化为人民币：¥1,234.56 */
export function formatCNY(cents: number, opts: { sign?: boolean; symbol?: boolean } = {}): string {
  const { sign = false, symbol = true } = opts;
  const value = cents / 100;
  const body = symbol ? cnyFormatter.format(Math.abs(value)) : plainFormatter.format(Math.abs(value));
  if (cents < 0) return `-${body}`;
  return sign && cents > 0 ? `+${body}` : body;
}

/** 图表轴等紧凑场景：1.2万 */
export function formatCompact(cents: number): string {
  const yuan = cents / 100;
  if (Math.abs(yuan) >= 10000) return `${(yuan / 10000).toFixed(1).replace(/\.0$/, '')}万`;
  if (Math.abs(yuan) >= 1000) return `${(yuan / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(Math.round(yuan));
}

/** 环比变化百分比；上期为 0 时返回 null */
export function percentChange(current: number, previous: number): number | null {
  if (!previous) return null;
  return ((current - previous) / previous) * 100;
}

/** 整数分求和（保持整数运算） */
export function sumCents(values: number[]): number {
  return values.reduce((acc, v) => acc + Math.round(v), 0);
}
