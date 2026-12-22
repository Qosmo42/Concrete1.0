const pad = (n: number) => String(n).padStart(2, '0');

export function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const today = () => toDateStr(new Date());
export const currentMonth = () => today().slice(0, 7);

export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

export function monthLabel(month: string, withYear = true): string {
  const [y, m] = month.split('-').map(Number);
  return withYear ? `${y} 年 ${m} 月` : `${m}月`;
}

export function monthRange(month: string) {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  return { from: `${month}-01`, to: `${month}-${pad(last)}` };
}

export function friendlyDate(date: string): string {
  const t = today();
  if (date === t) return '今天';
  const y = new Date();
  y.setDate(y.getDate() - 1);
  if (date === toDateStr(y)) return '昨天';
  const [yy, mm, dd] = date.split('-').map(Number);
  return yy === new Date().getFullYear() ? `${mm}月${dd}日` : `${yy}/${mm}/${dd}`;
}

export function greeting(): string {
  const h = new Date().getHours();
  if (h < 6) return '夜深了';
  if (h < 11) return '早上好';
  if (h < 14) return '中午好';
  if (h < 18) return '下午好';
  return '晚上好';
}
