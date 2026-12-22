export const TODAY = '2025-05-12';

export function decimal(value, places = 2) {
  const text = String(value ?? '').trim();
  if (!new RegExp('^\\d+(?:\\.\\d{1,' + places + '})?$').test(text)) return null;
  const [whole, fraction = ''] = text.split('.');
  const result = Number(whole + fraction.padEnd(places, '0'));
  return Number.isSafeInteger(result) ? result : null;
}

export const units = value => decimal(value, 6);
export const major = value => value == null ? '' : String(value / 100);

export function safe(value) {
  if (!Number.isSafeInteger(value)) throw Error('This amount exceeds the supported range.');
  return value;
}

export function roundedProduct(a, b, divisor) {
  const denominator = BigInt(divisor);
  return safe(Number((BigInt(a) * BigInt(b) + denominator / 2n) / denominator));
}

export function money(value, { hidden = false, signed = false } = {}) {
  if (hidden) return '••••••';
  if (value == null) return '— Unknown';
  const absolute = Math.abs(value);
  const cents = absolute % 100;
  const whole = (absolute - cents) / 100;
  const digits = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(whole) +
    (cents ? '.' + String(cents).padStart(2, '0') : '');
  return (value < 0 ? '−' : signed && value > 0 ? '+' : '') + '৳' + digits;
}

export function validDate(date) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date || '') &&
    !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
}

export function days(date, count) {
  const value = new Date(date + 'T00:00:00Z');
  value.setUTCDate(value.getUTCDate() + count);
  return value.toISOString().slice(0, 10);
}

export function months(date, count) {
  const [year, month, day] = date.split('-').map(Number);
  const last = new Date(Date.UTC(year, month + count, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1 + count, Math.min(day, last))).toISOString().slice(0, 10);
}

export const monthEnd = date => days(months(date.slice(0, 7) + '-01', 1), -1);
export const dateText = (date, long = false) => date ? new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', ...(long ? { year: 'numeric' } : {}), timeZone: 'UTC'
}).format(new Date(date)) : 'No fixed date';
export const monthText = date => new Intl.DateTimeFormat('en-GB', {
  month: 'long', year: 'numeric', timeZone: 'UTC'
}).format(new Date(date + '-01'));
export const sum = (rows, get = x => x) => rows.reduce((total, row) => safe(total + get(row)), 0);

export function slices(amount, count) {
  const each = Math.floor(amount / count);
  return Array.from({ length: count }, (_, index) => index === count - 1 ? amount - each * index : each);
}

export function id() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}
