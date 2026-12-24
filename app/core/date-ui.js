// 原生 input[type=date] 统一换成应用内的日历弹层。
// 原生 input 继续留在 DOM 里承载 value / min / max / change，可见层是按钮 + 日历卡片，
// 各模块原有的取值、校验和持久化逻辑都不用改。
import { el } from './dom.js';
import { dateKey } from './time.js';

const PANEL_ID = 'ui-date-panel';
const WEEK_SHORT = ['一', '二', '三', '四', '五', '六', '日'];
const WEEK_LONG = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
let active = null; // { input, wrap, btn, panel, viewYear, viewMonth, viewMode, focusKey, focusMonth }
let observer = null;

function pad2(n) {
  return String(n).padStart(2, '0');
}

function keyOf(y, m, d) {
  return String(y).padStart(4, '0') + '-' + pad2(m) + '-' + pad2(d);
}

function daysInMonth(y, m) {
  return new Date(y, m, 0).getDate();
}

function parseKey(value) {
  const m = String(value || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (!Number.isFinite(y) || mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return null;
  return { y, mo, d };
}

function validKey(value) {
  return !!parseKey(value);
}

function keyOfDate(date) {
  return keyOf(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

function addDaysKey(key, delta) {
  const p = parseKey(key);
  if (!p) return '';
  // 用中午 12 点做加减，避开夏令时切换日附近 0 点不存在的问题
  const d = new Date(p.y, p.mo - 1, p.d + Number(delta || 0), 12, 0, 0, 0);
  return keyOfDate(d);
}

function addMonthsKey(key, delta) {
  const p = parseKey(key);
  if (!p) return '';
  const target = new Date(p.y, p.mo - 1 + Number(delta || 0), 1, 12, 0, 0, 0);
  const y = target.getFullYear();
  const mo = target.getMonth() + 1;
  return keyOf(y, mo, Math.min(p.d, daysInMonth(y, mo)));
}

function weekdayIndex(key) {
  const p = parseKey(key);
  if (!p) return 0;
  // 周一 = 0，周日 = 6
  return (new Date(p.y, p.mo - 1, p.d, 12).getDay() + 6) % 7;
}

function longDate(key) {
  const p = parseKey(key);
  if (!p) return '';
  return p.y + '年' + p.mo + '月' + p.d + '日 ' + WEEK_LONG[weekdayIndex(key)];
}

function readValue(input) {
  return validKey(input.value) ? String(input.value) : '';
}

function boundOf(input, attr) {
  const raw = String(input.getAttribute(attr) || '').trim().slice(0, 10);
  return validKey(raw) ? raw : '';
}

function boundsOf(input) {
  let min = boundOf(input, 'min');
  let max = boundOf(input, 'max');
  if (min && max && min > max) return { min: '', max: '' };
  return { min, max };
}

function inBounds(key, input) {
  if (!validKey(key)) return false;
  const b = boundsOf(input);
  if (b.min && key < b.min) return false;
  if (b.max && key > b.max) return false;
  return true;
}

function canMonth(input, y, m) {
  if (m < 1 || m > 12) return false;
  const first = keyOf(y, m, 1);
  const last = keyOf(y, m, daysInMonth(y, m));
  const b = boundsOf(input);
  if (b.min && last < b.min) return false;
  if (b.max && first > b.max) return false;
  return true;
}

function canYear(input, y) {
  return canMonth(input, y, 1) || canMonth(input, y, 12);
}

function shiftMonth(y, m, delta) {
  const d = new Date(y, m - 1 + Number(delta || 0), 1, 12);
  return { y: d.getFullYear(), m: d.getMonth() + 1 };
}

function clampFocus(input, key) {
  if (inBounds(key, input)) return key;
  const b = boundsOf(input);
  if (b.min && String(key || '') < b.min) return b.min;
  if (b.max && String(key || '') > b.max) return b.max;
  const today = dateKey();
  if (b.min && today < b.min) return b.min;
  if (b.max && today > b.max) return b.max;
  return today;
}

function firstEnabledInMonth(input, y, m) {
  const b = boundsOf(input);
  for (let d = 1; d <= daysInMonth(y, m); d++) {
    const key = keyOf(y, m, d);
    if ((!b.min || key >= b.min) && (!b.max || key <= b.max)) return key;
  }
  return '';
}

function effectiveFocus(entry) {
  const input = entry.input;
  let key = entry.focusKey;
  if (!validKey(key)) key = readValue(input) || clampFocus(input, dateKey());
  const p = parseKey(key);
  if (p && p.y === entry.viewYear && p.mo === entry.viewMonth && inBounds(key, input)) return key;
  return firstEnabledInMonth(input, entry.viewYear, entry.viewMonth) || clampFocus(input, key);
}

function effectiveFocusMonth(entry) {
  const input = entry.input;
  let mo = Number(entry.focusMonth) || 0;
  if (mo && canMonth(input, entry.viewYear, mo)) return mo;
  for (let m = 1; m <= 12; m++) {
    if (canMonth(input, entry.viewYear, m)) return m;
  }
  return 1;
}

function panelNode() {
  let panel = document.getElementById(PANEL_ID);
  if (!panel) {
    const host = el('div', { class: 'ui-date-layer', id: 'ui-date-layer' });
    document.body.append(host);
    panel = el('div', {
      class: 'ui-date-panel',
      id: PANEL_ID,
      role: 'dialog',
      'aria-modal': 'false',
      'aria-label': '选择日期',
      hidden: true,
    });
    host.append(panel);
  }
  return panel;
}

function close(refocus) {
  if (!active) return;
  const done = active;
  active = null;
  document.removeEventListener('pointerdown', done.onOutside, true);
  document.removeEventListener('keydown', done.onDocKey, true);
  done.panel.removeEventListener('keydown', done.onKey);
  window.removeEventListener('resize', done.onPlace);
  window.removeEventListener('scroll', done.onScroll, true);
  done.panel.hidden = true;
  done.panel.replaceChildren();
  done.wrap.classList.remove('is-open');
  done.btn.setAttribute('aria-expanded', 'false');
  if (refocus && done.btn.isConnected && !done.btn.disabled) done.btn.focus();
}

function place(entry) {
  const { btn, panel } = entry;
  if (!btn.isConnected) { close(false); return; }
  const r = btn.getBoundingClientRect();
  const width = Math.max(280, Math.min(304, Math.round(panel.getBoundingClientRect().width) || 296));
  panel.style.width = width + 'px';
  panel.style.maxHeight = Math.max(280, window.innerHeight - 16) + 'px';
  let left = r.left;
  if (left + width > window.innerWidth - 8) left = window.innerWidth - width - 8;
  if (left < 8) left = 8;
  panel.style.left = Math.round(left) + 'px';
  // 先放下方，放不下再翻到上方
  panel.style.top = Math.round(r.bottom + 6) + 'px';
  const h = panel.offsetHeight;
  if (r.bottom + 6 + h > window.innerHeight - 8 && r.top - h - 6 > 8) {
    panel.style.top = Math.round(r.top - h - 6) + 'px';
  } else if (r.bottom + 6 + h > window.innerHeight - 8) {
    panel.style.top = '8px';
  }
}

function sync(input) {
  const ctx = input && input._uiDate;
  if (!ctx || !ctx.wrap.isConnected) return;
  const { wrap, btn, label } = ctx;
  // 不复制原生类名：模块 / QA 用 .log-date 这类选择器找的必须仍是原生 input。
  const cls = Array.from(input.classList).filter((c) => c !== 'ui-native-date').join(' ');
  wrap.dataset.uiClass = cls;
  wrap.className = 'ui-date' +
    (input.disabled ? ' is-disabled' : '') +
    (active && active.input === input ? ' is-open' : '');
  const value = readValue(input);
  label.textContent = value || '选择日期';
  label.classList.toggle('is-empty', !value);
  const title = input.getAttribute('title') || input.getAttribute('aria-label') || (value ? longDate(value) : '选择日期');
  btn.title = title;
  btn.disabled = !!input.disabled;
  btn.setAttribute('aria-label', title);
  btn.setAttribute('aria-expanded', active && active.input === input ? 'true' : 'false');
  if (input.disabled && active && active.input === input) close(false);
}

function render(entry) {
  const { input, panel, viewYear, viewMonth, viewMode } = entry;
  const b = boundsOf(input);
  const selected = readValue(input);
  const today = dateKey();
  const focusKey = effectiveFocus(entry);
  const isDays = viewMode === 'days';
  panel.replaceChildren();

  const prev = el('button', {
    class: 'ui-date-nav', type: 'button',
    'aria-label': isDays ? '上个月' : '上一年',
    html: '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M7.8 2.4L4.2 6l3.6 3.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  });
  const next = el('button', {
    class: 'ui-date-nav', type: 'button',
    'aria-label': isDays ? '下个月' : '下一年',
    html: '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M4.2 2.4L7.8 6l-3.6 3.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  });

  const title = isDays
    ? el('button', {
      class: 'ui-date-title', type: 'button',
      text: viewYear + '年' + viewMonth + '月',
      title: '选择年份和月份',
      'aria-label': viewYear + '年' + viewMonth + '月，选择年份和月份',
    })
    : el('span', { class: 'ui-date-title is-static', text: viewYear + '年' });

  const targetMonth = isDays ? shiftMonth(viewYear, viewMonth, -1) : null;
  const targetMonthNext = isDays ? shiftMonth(viewYear, viewMonth, 1) : null;
  prev.disabled = isDays ? !canMonth(input, targetMonth.y, targetMonth.m) : !canYear(input, viewYear - 1);
  next.disabled = isDays ? !canMonth(input, targetMonthNext.y, targetMonthNext.m) : !canYear(input, viewYear + 1);

  const nav = (delta) => {
    if (entry.viewMode === 'days') {
      const target = shiftMonth(entry.viewYear, entry.viewMonth, delta);
      if (!canMonth(entry.input, target.y, target.m)) return;
      entry.viewYear = target.y;
      entry.viewMonth = target.m;
      const p = parseKey(entry.focusKey);
      const d = Math.min(p ? p.d : 1, daysInMonth(target.y, target.m));
      entry.focusKey = keyOf(target.y, target.m, d);
      entry.focusKey = effectiveFocus(entry);
    } else {
      const y = entry.viewYear + delta;
      if (!canYear(entry.input, y)) return;
      entry.viewYear = y;
      entry.focusMonth = effectiveFocusMonth(entry);
    }
    render(entry);
    setTimeout(() => focusCurrent(entry), 0);
  };
  prev.addEventListener('click', () => nav(-1));
  next.addEventListener('click', () => nav(1));
  if (isDays) {
    title.addEventListener('click', () => {
      entry.viewMode = 'months';
      entry.focusMonth = entry.viewMonth;
      render(entry);
      setTimeout(() => focusCurrent(entry), 0);
    });
  }

  panel.append(el('div', { class: 'ui-date-head' }, [prev, title, next]));

  if (isDays) {
    panel.append(el('div', { class: 'ui-date-week' }, WEEK_SHORT.map((w) => el('span', { text: w }))));
    const first = new Date(viewYear, viewMonth - 1, 1, 12);
    const leading = (first.getDay() + 6) % 7; // 周一开头
    const start = new Date(viewYear, viewMonth - 1, 1 - leading, 12);
    const grid = el('div', { class: 'ui-date-grid', role: 'group', 'aria-label': viewYear + '年' + viewMonth + '月' });

    for (let i = 0; i < 42; i++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i, 12);
      const key = keyOfDate(d);
      const other = d.getMonth() !== viewMonth - 1;
      const disabled = !inBounds(key, input);
      const isSelected = key === selected;
      const isToday = key === today;
      const isFocus = key === focusKey;
      const day = el('button', {
        class: 'ui-date-day' +
          (other ? ' is-other' : '') +
          (isSelected ? ' is-selected' : '') +
          (isToday ? ' is-today' : '') +
          (disabled ? ' is-disabled' : ''),
        type: 'button',
        text: String(d.getDate()),
        tabindex: isFocus && !disabled ? '0' : '-1',
        disabled,
        'aria-label': longDate(key) + (isSelected ? '，已选择' : ''),
        'aria-pressed': isSelected ? 'true' : 'false',
        dataset: { key },
      });
      if (isToday) day.setAttribute('aria-current', 'date');
      day.addEventListener('click', () => { if (!disabled) commit(entry, key); });
      day.addEventListener('focus', () => {
        entry.focusKey = key;
        const p = parseKey(key);
        if (p) { entry.viewYear = p.y; entry.viewMonth = p.mo; }
      });
      grid.append(day);
    }
    panel.append(grid);
  } else {
    const months = el('div', { class: 'ui-date-months', role: 'group', 'aria-label': viewYear + '年，选择月份' });
    for (let m = 1; m <= 12; m++) {
      const disabled = !canMonth(input, viewYear, m);
      const selectedMonth = selected && parseKey(selected) && parseKey(selected).y === viewYear && parseKey(selected).mo === m;
      const todayMonth = today && parseKey(today) && parseKey(today).y === viewYear && parseKey(today).mo === m;
      const btn = el('button', {
        class: 'ui-date-month' +
          (selectedMonth ? ' is-selected' : '') +
          (todayMonth ? ' is-today' : '') +
          (disabled ? ' is-disabled' : ''),
        type: 'button',
        text: m + '月',
        disabled,
        dataset: { month: String(m) },
        'aria-label': viewYear + '年' + m + '月' + (selectedMonth ? '，已选择' : ''),
      });
      btn.addEventListener('click', () => {
        if (disabled) return;
        entry.viewMode = 'days';
        entry.viewMonth = m;
        const p = parseKey(entry.focusKey);
        const d = Math.min(p ? p.d : 1, daysInMonth(viewYear, m));
        entry.focusKey = effectiveFocus(Object.assign({}, entry, { viewMonth: m, focusKey: keyOf(viewYear, m, d) }));
        render(entry);
        setTimeout(() => focusCurrent(entry), 0);
      });
      months.append(btn);
    }
    panel.append(months);
  }

  const todayBtn = el('button', {
    class: 'ui-date-action', type: 'button', text: '今天',
    disabled: !inBounds(today, input),
  });
  todayBtn.addEventListener('click', () => { if (!todayBtn.disabled) commit(entry, today); });
  const actions = [todayBtn];
  if (!input.required) {
    const clearBtn = el('button', {
      class: 'ui-date-action is-ghost', type: 'button', text: '清除',
      disabled: !selected,
    });
    clearBtn.addEventListener('click', () => { if (!clearBtn.disabled) commit(entry, ''); });
    actions.push(clearBtn);
  }
  panel.append(el('div', { class: 'ui-date-foot' }, [
    el('span', {
      class: 'ui-date-selected' + (selected ? '' : ' is-empty'),
      text: selected ? longDate(selected) : (input.required ? '请选择日期' : '未选择日期'),
      title: selected ? longDate(selected) : '',
    }),
    el('div', { class: 'ui-date-actions' }, actions),
  ]));

  // 极窄屏幕时允许日历自身滚动，不把底部按钮顶出去
  if (b.min || b.max) panel.dataset.bounded = '1';
  else delete panel.dataset.bounded;
}

function focusCurrent(entry) {
  const { panel, viewMode } = entry;
  if (!panel || panel.hidden) return;
  if (viewMode === 'days') {
    const want = effectiveFocus(entry);
    let node = panel.querySelector('[data-key="' + want + '"]');
    if (!node || node.disabled) node = panel.querySelector('.ui-date-day:not([disabled])');
    if (node) node.focus({ preventScroll: true });
  } else {
    const mo = effectiveFocusMonth(entry);
    let node = panel.querySelector('[data-month="' + mo + '"]');
    if (!node || node.disabled) node = panel.querySelector('.ui-date-month:not([disabled])');
    if (node) node.focus({ preventScroll: true });
  }
}

function moveDay(entry, delta) {
  let key = effectiveFocus(entry);
  if (!key) return;
  const target = addDaysKey(key, delta);
  if (!inBounds(target, entry.input)) return;
  const p = parseKey(target);
  entry.focusKey = target;
  entry.viewYear = p.y;
  entry.viewMonth = p.mo;
  render(entry);
  focusCurrent(entry);
}

function moveMonth(entry, delta) {
  let key = effectiveFocus(entry);
  if (!key) return;
  const target = addMonthsKey(key, delta);
  if (!inBounds(target, entry.input)) return;
  const p = parseKey(target);
  entry.focusKey = target;
  entry.viewYear = p.y;
  entry.viewMonth = p.mo;
  render(entry);
  focusCurrent(entry);
}

function moveWeekEdge(entry, edge) {
  let key = effectiveFocus(entry);
  if (!key) return;
  const idx = weekdayIndex(key);
  const target = addDaysKey(key, edge === 'start' ? -idx : 6 - idx);
  if (!inBounds(target, entry.input)) return;
  const p = parseKey(target);
  entry.focusKey = target;
  entry.viewYear = p.y;
  entry.viewMonth = p.mo;
  render(entry);
  focusCurrent(entry);
}

function commit(entry, value) {
  const input = entry.input;
  const old = input.value;
  if (old === value) { close(true); return; }
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  close(true);
}

function onPanelKeydown(entry, e) {
  const target = e.target instanceof Element ? e.target : null;
  if (e.key === 'Tab') {
    const focusables = Array.from(entry.panel.querySelectorAll('button:not([disabled])'));
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus({ preventScroll: true });
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus({ preventScroll: true });
    }
    return;
  }

  if (entry.viewMode === 'months') {
    if (target && target.classList.contains('ui-date-month') && /^(Arrow|Home|End)$/.test(e.key)) {
      e.preventDefault();
      const current = Number(target.dataset.month) || 1;
      let next = current;
      if (e.key === 'ArrowRight') next = Math.min(12, current + 1);
      else if (e.key === 'ArrowLeft') next = Math.max(1, current - 1);
      else if (e.key === 'ArrowDown') next = Math.min(12, current + 3);
      else if (e.key === 'ArrowUp') next = Math.max(1, current - 3);
      else if (e.key === 'Home') next = 1;
      else if (e.key === 'End') next = 12;
      for (let m = next; m >= 1 && m <= 12; m += (next >= current ? 1 : -1)) {
        const node = entry.panel.querySelector('[data-month="' + m + '"]:not([disabled])');
        if (node) { node.focus({ preventScroll: true }); break; }
      }
    }
    return;
  }

  if (!target || !target.classList.contains('ui-date-day')) return;
  if (e.key === 'ArrowRight') { e.preventDefault(); moveDay(entry, 1); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); moveDay(entry, -1); }
  else if (e.key === 'ArrowDown') { e.preventDefault(); moveDay(entry, 7); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); moveDay(entry, -7); }
  else if (e.key === 'PageDown') { e.preventDefault(); moveMonth(entry, 1); }
  else if (e.key === 'PageUp') { e.preventDefault(); moveMonth(entry, -1); }
  else if (e.key === 'Home') { e.preventDefault(); moveWeekEdge(entry, 'start'); }
  else if (e.key === 'End') { e.preventDefault(); moveWeekEdge(entry, 'end'); }
  else if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    if (!target.disabled) commit(entry, target.dataset.key);
  }
}

function open(input, wrap, btn) {
  if (input.disabled) return;
  if (active && active.input === input) { close(false); return; }
  close(false);

  const panel = panelNode();
  const selected = readValue(input);
  const start = selected && inBounds(selected, input) ? selected : clampFocus(input, dateKey());
  const base = start;
  const p = parseKey(base) || parseKey(dateKey());
  const entry = {
    input, wrap, btn, panel,
    viewYear: p.y,
    viewMonth: p.mo,
    viewMode: 'days',
    focusKey: base,
    focusMonth: p.mo,
    onPlace: null, onScroll: null, onOutside: null, onDocKey: null,
    onKey: null,
  };

  entry.onPlace = () => place(entry);
  entry.onScroll = (e) => {
    if (panel.contains(e.target)) return;
    // 聚焦日格时浏览器可能补一次轻微滚动；跟随按钮重新定位，避免刚打开就被关掉
    if (btn.isConnected) place(entry);
    else close(false);
  };
  entry.onOutside = (e) => {
    if (panel.contains(e.target) || wrap.contains(e.target)) return;
    close(false);
  };
  entry.onDocKey = (e) => {
    if (e.key === 'Escape' && active === entry) {
      e.preventDefault();
      e.stopPropagation();
      close(true);
    }
  };
  entry.onKey = (e) => onPanelKeydown(entry, e);

  active = entry;
  wrap.classList.add('is-open');
  btn.setAttribute('aria-expanded', 'true');
  panel.hidden = false;
  render(entry);
  place(entry);
  panel.addEventListener('keydown', entry.onKey);
  document.addEventListener('pointerdown', entry.onOutside, true);
  document.addEventListener('keydown', entry.onDocKey, true);
  window.addEventListener('resize', entry.onPlace);
  window.addEventListener('scroll', entry.onScroll, true);
  setTimeout(() => { if (active === entry) focusCurrent(entry); }, 0);
}

function enhance(input) {
  if (!(input instanceof HTMLInputElement) || input.type !== 'date') return;
  if (input.dataset.uiSkip === '1' || input._uiDate) return;
  if (input.closest('.ui-date')) return;
  const parent = input.parentNode;
  if (!parent) return;

  const originalTabIndex = input.getAttribute('tabindex');
  const originalAriaHidden = input.getAttribute('aria-hidden');
  const wrap = el('span', { class: 'ui-date' });
  const btn = el('button', {
    class: 'ui-date-btn', type: 'button', 'aria-haspopup': 'dialog', 'aria-expanded': 'false',
  });
  const label = el('span', { class: 'ui-date-label' });
  const icon = el('span', {
    class: 'ui-date-icon',
    html: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="2.2" y="3.4" width="11.6" height="10.4" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M2.2 6.5h11.6M5.2 2v2.6M10.8 2v2.6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>',
  });
  btn.append(label, icon);

  input.classList.add('ui-native-date');
  input.tabIndex = -1;
  input.setAttribute('aria-hidden', 'true');
  input._uiDate = { wrap, btn, label, icon, mo: null, originalTabIndex, originalAriaHidden };

  parent.insertBefore(wrap, input);
  wrap.append(input, btn);

  btn.addEventListener('click', (e) => {
    e.preventDefault();
    if (input.disabled) return;
    if (active && active.input === input) close(false);
    else open(input, wrap, btn);
  });
  btn.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!(active && active.input === input)) open(input, wrap, btn);
    }
  });
  // 点标签触发的原生激活 / 表单默认行为一律拦掉，避免隐藏 input 抢焦点
  wrap.addEventListener('click', (e) => {
    if (e.target === input) e.preventDefault();
  });

  // 程序里直接改 value 时也要刷新可见文字
  try {
    const valueDesc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    if (valueDesc && valueDesc.get && valueDesc.set) {
      Object.defineProperty(input, 'value', {
        configurable: true,
        get() { return valueDesc.get.call(this); },
        set(v) { valueDesc.set.call(this, v); sync(input); },
      });
    }
  } catch (e) { /* 个别环境不允许覆盖就退回 change / observer 同步 */ }

  // 模块校验失败时会调 input.focus()，把焦点转到真正可见的按钮上
  try {
    Object.defineProperty(input, 'focus', {
      configurable: true,
      value(opts) { if (!input.disabled && btn.isConnected) btn.focus(opts); },
    });
  } catch (e) { /* 忽略 */ }

  const mo = new MutationObserver(() => {
    sync(input);
    if (active && active.input === input && !active.panel.hidden) {
      render(active);
      setTimeout(() => { if (active === entryOf(input)) focusCurrent(active); }, 0);
    }
  });
  mo.observe(input, {
    attributes: true,
    attributeFilter: ['class', 'disabled', 'min', 'max', 'required', 'title', 'aria-label', 'placeholder'],
  });
  input._uiDate.mo = mo;
  const onSync = () => sync(input);
  input._uiDate.onSync = onSync;
  input.addEventListener('change', onSync);
  input.addEventListener('input', onSync);
  input.addEventListener('focus', () => sync(input));

  sync(input);
}

function entryOf(input) {
  return active && active.input === input ? active : null;
}

export function refreshDateUI(root) {
  const scope = root && root.querySelectorAll ? root : document;
  scope.querySelectorAll('input[type="date"]').forEach(enhance);
}

function dispose(input) {
  const ctx = input && input._uiDate;
  if (!ctx) return;
  try { ctx.mo.disconnect(); } catch (e) { /* 忽略 */ }
  if (active && active.input === input) close(false);
  if (ctx.onSync) {
    input.removeEventListener('change', ctx.onSync);
    input.removeEventListener('input', ctx.onSync);
  }
  input.classList.remove('ui-native-date');
  if (ctx.originalTabIndex == null) input.removeAttribute('tabindex');
  else input.setAttribute('tabindex', ctx.originalTabIndex);
  if (ctx.originalAriaHidden == null) input.removeAttribute('aria-hidden');
  else input.setAttribute('aria-hidden', ctx.originalAriaHidden);
  try { delete input.value; } catch (e) { /* 忽略 */ }
  try { delete input.focus; } catch (e) { /* 忽略 */ }
  if (ctx.wrap.isConnected && input.parentElement !== ctx.wrap) {
    // 原生 input 被单独移除时，别把空按钮留在页面上
    ctx.wrap.remove();
  }
  delete input._uiDate;
}

function disposeDetached(node) {
  if (!(node instanceof Element) || node.isConnected) return;
  if (node.closest && node.closest('.ui-date-panel')) return;
  if (node.tagName === 'INPUT' && node.type === 'date') { dispose(node); return; }
  if (node.querySelectorAll) node.querySelectorAll('input[type="date"]').forEach(dispose);
}

export function installDateUI() {
  if (observer) return;
  refreshDateUI(document);
  observer = new MutationObserver((records) => {
    for (const rec of records) {
      for (const node of rec.removedNodes) disposeDetached(node);
      for (const node of rec.addedNodes) {
        if (!(node instanceof Element)) continue;
        if (node.closest && node.closest('.ui-date-panel')) continue;
        if (node.tagName === 'INPUT' && node.type === 'date') enhance(node);
        else if (node.querySelectorAll) node.querySelectorAll('input[type="date"]').forEach(enhance);
      }
    }
    if (active && !active.btn.isConnected) close(false);
  });
  observer.observe(document.body, { childList: true, subtree: true });
  window.addEventListener('resize', () => { if (active) place(active); });
}
