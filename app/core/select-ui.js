// 原生 select 统一换成应用自己的卡片下拉。
// 原生 select 继续保留在 DOM 里承载 value / change，只把可见层换成按钮 + 浮层菜单，
// 这样各模块原有的取值、持久化和 QA 选择器都不用改。
import { el } from './dom.js';

const MENU_ID = 'ui-select-menu';
let active = null; // { select, wrap, btn, menu, items, index }
let observer = null;

function menuHost() {
  let host = document.getElementById('ui-select-layer');
  if (!host) {
    host = el('div', { class: 'ui-select-layer', id: 'ui-select-layer' });
    document.body.append(host);
  }
  return host;
}

function menuNode() {
  let menu = document.getElementById(MENU_ID);
  if (!menu) {
    menu = el('div', { class: 'ui-select-menu', id: MENU_ID, role: 'listbox', hidden: true });
    menuHost().append(menu);
  }
  return menu;
}

function selectedText(select) {
  const opt = select.selectedOptions && select.selectedOptions[0];
  return opt ? String(opt.textContent || '').trim() : '';
}

function close(refocus) {
  if (!active) return;
  const done = active;
  active = null;
  document.removeEventListener('pointerdown', done.onOutside, true);
  document.removeEventListener('keydown', done.onDocKey, true);
  window.removeEventListener('resize', done.onPlace);
  window.removeEventListener('scroll', done.onScroll, true);
  done.menu.hidden = true;
  done.menu.replaceChildren();
  done.wrap.classList.remove('is-open');
  done.btn.setAttribute('aria-expanded', 'false');
  if (refocus && done.btn.isConnected && !done.btn.disabled) done.btn.focus();
}

function place(entry) {
  const { btn, menu } = entry;
  if (!btn.isConnected) { close(false); return; }
  const r = btn.getBoundingClientRect();
  const width = Math.max(168, Math.min(380, Math.round(r.width) || 168));
  menu.style.width = width + 'px';
  menu.style.maxHeight = Math.max(120, Math.min(340, window.innerHeight - 24)) + 'px';
  let left = Math.min(Math.max(8, r.left), window.innerWidth - width - 8);
  menu.style.left = Math.round(left) + 'px';
  // 先放到下方量高度，放不下再翻到上方
  menu.style.top = Math.round(r.bottom + 6) + 'px';
  const h = menu.offsetHeight;
  if (r.bottom + 6 + h > window.innerHeight - 8 && r.top - h - 6 > 8) {
    menu.style.top = Math.round(r.top - h - 6) + 'px';
  }
}

function buildItems(entry) {
  const { select, menu, items } = entry;
  menu.replaceChildren();
  items.length = 0;
  const opts = Array.from(select.options || []);
  if (!opts.length) {
    menu.append(el('div', { class: 'ui-select-empty', text: '暂无可选项' }));
    return;
  }
  const current = select.selectedOptions && select.selectedOptions[0];
  for (const opt of opts) {
    const isCurrent = opt === current;
    const item = el('button', {
      class: 'ui-select-option' + (isCurrent ? ' is-active' : '') + (opt.disabled ? ' is-disabled' : ''),
      type: 'button',
      role: 'option',
      'aria-selected': isCurrent ? 'true' : 'false',
      disabled: opt.disabled,
    }, [
      el('span', { class: 'ui-select-option-label', text: String(opt.textContent || '').trim() }),
      isCurrent ? el('span', { class: 'ui-select-check', html: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3.2 8.3l3 3L12.8 4.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>' }) : null,
    ]);
    item.dataset.value = opt.value;
    item.addEventListener('click', () => {
      if (opt.disabled) return;
      const changed = select.value !== opt.value;
      select.value = opt.value;
      if (changed) select.dispatchEvent(new Event('change', { bubbles: true }));
      close(true);
    });
    item.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const delta = e.key === 'ArrowDown' ? 1 : -1;
        const next = items[(items.indexOf(item) + delta + items.length) % items.length];
        if (next) next.focus();
      } else if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        const next = e.key === 'Home' ? items[0] : items[items.length - 1];
        if (next) next.focus();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        close(true);
      } else if (e.key === 'Tab') {
        close(false);
      }
    });
    menu.append(item);
    items.push(item);
  }
}

function open(select, wrap, btn, keyboard) {
  if (select.disabled) return;
  if (active && active.select === select) { close(false); return; }
  close(false);

  const menu = menuNode();
  const entry = {
    select, wrap, btn, menu, items: [], index: 0,
    onPlace: null, onScroll: null, onOutside: null, onDocKey: null,
  };
  entry.onPlace = () => place(entry);
  entry.onScroll = (e) => {
    if (menu.contains(e.target)) return;
    close(false);
  };
  entry.onOutside = (e) => {
    if (menu.contains(e.target) || wrap.contains(e.target)) return;
    close(false);
  };
  entry.onDocKey = (e) => {
    if (e.key === 'Escape' && active === entry) {
      e.preventDefault();
      e.stopPropagation();
      close(true);
    }
  };

  active = entry;
  wrap.classList.add('is-open');
  btn.setAttribute('aria-expanded', 'true');
  buildItems(entry);
  menu.hidden = false;
  place(entry);

  // 打开时先把当前项聚焦，键盘上下键可以直接接着走
  const current = select.selectedOptions && select.selectedOptions[0];
  const focusItem = entry.items.find((x) => x.dataset.value === (current ? current.value : ''));
  if (keyboard && focusItem) focusItem.focus();
  else if (keyboard && entry.items[0]) entry.items[0].focus();

  document.addEventListener('pointerdown', entry.onOutside, true);
  document.addEventListener('keydown', entry.onDocKey, true);
  window.addEventListener('resize', entry.onPlace);
  window.addEventListener('scroll', entry.onScroll, true);
}

function sync(select) {
  const ctx = select._uiSelect;
  if (!ctx || !ctx.wrap.isConnected) return;
  const { wrap, btn, label, chevron } = ctx;
  // 不把原生样式类复制到可见层：模块 / QA 用 .wb-filter-select 这类选择器找的必须仍是原生 select。
  // 只把类名放进 data 属性，尺寸和字号的兼容规则写在 select-ui.css 里。
  const cls = Array.from(select.classList).filter((c) => c !== 'ui-native-select').join(' ');
  wrap.dataset.uiClass = cls;
  wrap.className = 'ui-select' +
    (select.classList.contains('is-active') ? ' is-active' : '') +
    (select.disabled ? ' is-disabled' : '') +
    (active && active.select === select ? ' is-open' : '');
  const text = selectedText(select);
  label.textContent = text || '请选择';
  label.classList.toggle('is-empty', !text);
  const title = select.getAttribute('title') || select.getAttribute('aria-label') || text || '选择';
  btn.title = title;
  btn.disabled = !!select.disabled;
  btn.setAttribute('aria-label', title);
  btn.setAttribute('aria-expanded', active && active.select === select ? 'true' : 'false');
  chevron.classList.toggle('is-empty', !text);
  if (select.disabled && active && active.select === select) close(false);
  // 打开状态下列表项变了就重画，避免显示旧选项
  if (active && active.select === select) {
    buildItems(active);
    place(active);
  }
}

function enhance(select) {
  if (!(select instanceof HTMLSelectElement)) return;
  if (select.dataset.uiSkip === '1' || select._uiSelect || select.multiple) return;
  if (select.closest('.ui-select')) return;
  const parent = select.parentNode;
  if (!parent) return;

  const originalTabIndex = select.getAttribute('tabindex');
  const originalAriaHidden = select.getAttribute('aria-hidden');
  const wrap = el('span', { class: 'ui-select' });
  const btn = el('button', {
    class: 'ui-select-btn', type: 'button', 'aria-haspopup': 'listbox',
    'aria-expanded': 'false',
  });
  const label = el('span', { class: 'ui-select-label' });
  const chevron = el('span', {
    class: 'ui-select-chevron',
    html: '<svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2.5 4.5l3.5 3.5 3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  });
  btn.append(label, chevron);
  select.classList.add('ui-native-select');
  select.tabIndex = -1;
  select.setAttribute('aria-hidden', 'true');
  parent.insertBefore(wrap, select);
  wrap.append(select, btn);

  select._uiSelect = { wrap, btn, label, chevron, mo: null, originalTabIndex, originalAriaHidden };

  btn.addEventListener('click', (e) => {
    e.preventDefault();
    if (select.disabled) return;
    if (active && active.select === select) close(false);
    else open(select, wrap, btn, false);
  });
  btn.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (active && active.select === select) {
        const delta = e.key === 'ArrowDown' ? 1 : -1;
        const items = active.items;
        if (!items.length) return;
        const cur = document.activeElement && items.indexOf(document.activeElement);
        const next = items[(Math.max(0, cur) + delta + items.length) % items.length];
        if (next) next.focus();
      } else {
        open(select, wrap, btn, true);
      }
    } else if (e.key === 'Escape' && active && active.select === select) {
      e.preventDefault();
      close(true);
    }
  });
  // 点标签触发的原生激活 / 表单默认行为一律拦掉，避免隐藏 select 抢焦点
  wrap.addEventListener('click', (e) => {
    if (e.target === select) e.preventDefault();
  });

  // 程序里直接改 value / selectedIndex 时也要刷新可见文字
  // （value 是原型访问器，给实例加一层转发；失败时仍有 change / observer 兜底）
  try {
    const valueDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
    if (valueDesc && valueDesc.get && valueDesc.set) {
      Object.defineProperty(select, 'value', {
        configurable: true,
        get() { return valueDesc.get.call(this); },
        set(v) { valueDesc.set.call(this, v); sync(select); },
      });
    }
    const indexDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'selectedIndex');
    if (indexDesc && indexDesc.get && indexDesc.set) {
      Object.defineProperty(select, 'selectedIndex', {
        configurable: true,
        get() { return indexDesc.get.call(this); },
        set(v) { indexDesc.set.call(this, v); sync(select); },
      });
    }
  } catch (e) { /* 个别环境不允许覆盖就退回 change / observer 同步 */ }

  // 选项重画、disabled / class 变化都由原生元素上的观察器兜住
  const mo = new MutationObserver(() => sync(select));
  mo.observe(select, {
    childList: true, subtree: true, characterData: true,
    attributes: true, attributeFilter: ['class', 'disabled', 'title', 'aria-label'],
  });
  select._uiSelect.mo = mo;
  select.addEventListener('change', () => sync(select));
  select.addEventListener('focus', () => sync(select));

  sync(select);
}

export function refreshSelectUI(root) {
  const scope = root && root.querySelectorAll ? root : document;
  scope.querySelectorAll('select').forEach(enhance);
}

function dispose(select) {
  const ctx = select && select._uiSelect;
  if (!ctx) return;
  try { ctx.mo.disconnect(); } catch (e) { /* 忽略 */ }
  if (active && active.select === select) close(false);
  select.classList.remove('ui-native-select');
  if (ctx.originalTabIndex == null) select.removeAttribute('tabindex');
  else select.setAttribute('tabindex', ctx.originalTabIndex);
  if (ctx.originalAriaHidden == null) select.removeAttribute('aria-hidden');
  else select.setAttribute('aria-hidden', ctx.originalAriaHidden);
  if (ctx.wrap.isConnected && ctx.wrap !== select.parentElement) {
    // 原生 select 被单独移除时，别把空按钮留在页面上
    ctx.wrap.remove();
  }
  delete select._uiSelect;
}

function disposeDetached(node) {
  if (!(node instanceof Element) || node.isConnected) return;
  if (node.tagName === 'SELECT') { dispose(node); return; }
  if (node.querySelectorAll) node.querySelectorAll('select').forEach(dispose);
}

export function installSelectUI() {
  if (observer) return;
  refreshSelectUI(document);
  observer = new MutationObserver((records) => {
    for (const rec of records) {
      for (const node of rec.removedNodes) disposeDetached(node);
      for (const node of rec.addedNodes) {
        if (!(node instanceof Element)) continue;
        if (node.tagName === 'SELECT') enhance(node);
        else if (node.querySelectorAll) node.querySelectorAll('select').forEach(enhance);
      }
    }
    if (active && !active.btn.isConnected) close(false);
  });
  observer.observe(document.body, { childList: true, subtree: true });
  window.addEventListener('resize', () => { if (active) place(active); });
}
