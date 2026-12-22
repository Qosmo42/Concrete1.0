// DOM and formatting helpers.

/**
 * Creates an element. Children that are strings become text nodes, so text
 * from customers is never parsed as HTML.
 *   h('button', { class: 'primary', onclick: save }, 'Save')
 */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'value' || typeof value === 'boolean' || typeof value === 'number') el[key] = value;
    else el.setAttribute(key, value);
  }
  el.append(...compact(children));
  return el;
}

/** Flattens children and drops null / false, so `cond ? node : null` works. */
export function compact(children) {
  return children
    .flat(Infinity)
    .filter((child) => child !== null && child !== undefined && child !== false)
    .map((child) => (child instanceof Node ? child : String(child)));
}

// ── Formatting ───────────────────────────────────────────────────────────────

const timeFormat = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
const weekdayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const dateFormat = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
const dayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fullFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

const DAY_MS = 24 * 60 * 60 * 1000;

export const clockTime = (iso) => timeFormat.format(new Date(iso));
export const fullTime = (iso) => fullFormat.format(new Date(iso));
export const dayLabel = (iso) => dayFormat.format(new Date(iso));

/** Inbox timestamp: time today, weekday this week, date otherwise. */
export function shortTime(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return timeFormat.format(date);
  if (now - date < 6 * DAY_MS) return weekdayFormat.format(date);
  return dateFormat.format(date);
}

export function customerName(customer) {
  const fullName = [customer.firstName, customer.lastName].filter(Boolean).join(' ');
  return fullName || (customer.username ? `@${customer.username}` : `User ${customer.telegramUserId}`);
}

export function initials(name) {
  return name
    .replace('@', '')
    .split(/\s+/)
    .map((word) => Array.from(word)[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

// ── Misc ─────────────────────────────────────────────────────────────────────

export function debounce(fn, ms) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

/** Compares numeric string ids (BigInt-safe). */
export function compareIds(a, b) {
  const x = BigInt(a);
  const y = BigInt(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

/** Short message at the bottom of the screen. kind: 'info' | 'error' */
export function toast(message, kind = 'info') {
  let region = document.querySelector('.toasts');
  if (!region) {
    region = h('div', { class: 'toasts', role: 'status', 'aria-live': 'polite' });
    document.body.append(region);
  }
  const item = h('div', { class: `toast ${kind}` }, message);
  region.append(item);
  setTimeout(() => item.remove(), kind === 'error' ? 6000 : 3000);
}
