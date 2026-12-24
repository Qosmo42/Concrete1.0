// DOM 小工具。规则：用户输入一律先 esc() 再拼进模板，禁止直接插值。
import { createMarkdownToolbar, handleMarkdownEnter } from './markdown.js';
export const $ = (sel, root = document) => root.querySelector(sel);
export const $all = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** 建 SVG：document.createElement('svg') 得到的是 HTML 元素，图形不会上色，
 *  必须让浏览器按 SVG 命名空间解析，所以用 div + 整段字符串的方式建。 */
export function svg(markup = '', attrs = {}) {
  const host = document.createElement('div');
  host.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg">' + markup + '</svg>';
  const node = host.firstElementChild;
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') node.setAttribute('class', v);
    else if (k === 'text') node.textContent = v;
    else node.setAttribute(k, v);
  }
  return node;
}

/** 建元素：el('div', {class:'x', text:'hi'}, [child|string]) */
export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  // 全站没有 <form>，但按钮默认 type=submit 仍可能在以后套表单时触发意外提交；
  // 统一先落成普通按钮，显式传 type 时再覆盖。
  if (tag === 'button') node.type = 'button';
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'html') node.innerHTML = v;
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (v === true) node.setAttribute(k, '');
    else node.setAttribute(k, v);
  }
  const list = Array.isArray(children) ? children : [children];
  for (const c of list) {
    if (c == null || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

export function clear(node) {
  while (node && node.firstChild) node.removeChild(node.firstChild);
}

export function on(node, evt, fn, opts) {
  if (!node) return () => {};
  node.addEventListener(evt, fn, opts);
  return () => node.removeEventListener(evt, fn, opts);
}

export function off(node, evt, fn) {
  if (node) node.removeEventListener(evt, fn);
}

/** 点击事件委托：命中最接近 selector 的祖先 */
export function onClick(root, selector, handler) {
  return on(root, 'click', (e) => {
    const target = e.target instanceof Element ? e.target.closest(selector) : null;
    if (target && root.contains(target)) handler(e, target);
  });
}

let toastTimer = null;
export function toast(message, ms = 2200) {
  const host = document.getElementById('toast-host');
  if (!host) return;
  const item = el('div', { class: 'toast', text: message });
  host.append(item);
  setTimeout(() => {
    item.classList.add('is-out');
    setTimeout(() => item.remove(), 220);
  }, ms);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { /* 保留引用，避免被回收 */ }, 0);
}

/** 弹窗内 Tab 焦点陷阱：只在容器内循环，返回 true 表示已处理 */
export function trapTab(e, container) {
  if (!container || e.key !== 'Tab') return false;
  const nodes = Array.from(container.querySelectorAll(
    'button:not([disabled]), input:not([disabled]), select:not([disabled]):not(.ui-native-select), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
  )).filter(n => n.getClientRects().length > 0);
  if (!nodes.length) { e.preventDefault(); return true; }
  const first = nodes[0];
  const last = nodes[nodes.length - 1];
  const active = document.activeElement;
  if (!container.contains(active)) {
    e.preventDefault();
    first.focus();
    return true;
  }
  if (e.shiftKey && active === first) {
    e.preventDefault();
    last.focus();
    return true;
  }
  if (!e.shiftKey && active === last) {
    e.preventDefault();
    first.focus();
    return true;
  }
  return false;
}

/** dialog-host 是否被别的弹窗占着。每日礼物、挑战中心、任务编辑等都共用这一个容器。 */
function dialogHostBusy(host) {
  return !!(host && !host.hidden && host.childElementCount > 0);
}

/** 等共用 dialog-host 空出来，避免后到的确认框把先开的礼物/引导/挑战弹窗直接清掉。 */
function waitDialogHostIdle(host) {
  return new Promise((resolve) => {
    if (!dialogHostBusy(host)) { resolve(true); return; }
    let tries = 0;
    const timer = setInterval(() => {
      if (!dialogHostBusy(host)) {
        clearInterval(timer);
        resolve(true);
        return;
      }
      // 最多等 2 分钟；仍未空出来就放弃本次弹窗，而不是把别人的弹窗直接清掉。
      if (++tries >= 1200) {
        clearInterval(timer);
        resolve(false);
      }
    }, 100);
  });
}

// 确认框/输入框自身串行：两个都调 confirmDialog 时，后一个必须等前一个关掉再画。
let dialogQueue = Promise.resolve();
function enqueueDialog(task) {
  const run = dialogQueue.then(task, task);
  dialogQueue = run.then(() => {}, () => {});
  return run;
}

/** 确认弹窗，返回 Promise<boolean> */
export function confirmDialog({ title = '确认操作', body = '', okText = '确定', cancelText = '取消', danger = false, cancelPrimary = false } = {}) {
  const host = document.getElementById('dialog-host');
  if (!host) return Promise.resolve(window.confirm(body || title));
  return enqueueDialog(async () => {
    if (!(await waitDialogHostIdle(host))) return false;
    return new Promise((resolve) => {
      const close = (value) => {
        host.hidden = true;
        host.innerHTML = '';
        document.removeEventListener('keydown', onKey);
        host.removeEventListener('mousedown', onHostMouse);
        resolve(value);
      };
      const onKey = (e) => {
        if (trapTab(e, host)) return;
        if (e.key === 'Escape') close(false);
        if (e.key === 'Enter') {
          e.preventDefault();
          // 焦点在“取消”上时按 Enter 必须是取消；否则危险操作会被键盘误确认
          if (document.activeElement === cancelBtn) close(false);
          else close(true);
        }
      };
      const onHostMouse = (e) => { if (e.target === host) close(false); };

      host.innerHTML = '';
      const okBtn = el('button', { class: 'btn ' + (danger ? 'btn-danger' : 'btn-primary'), text: okText });
      const cancelBtn = el('button', { class: 'btn ' + (cancelPrimary ? 'btn-primary' : 'btn-ghost'), text: cancelText });
      okBtn.addEventListener('click', () => close(true));
      cancelBtn.addEventListener('click', () => close(false));
      // 不能用 { once:true }：第一次在弹窗内部按下鼠标就会把遮罩关闭能力消耗掉
      host.addEventListener('mousedown', onHostMouse);

      const dlg = el('div', { class: 'dialog' }, [
        el('h3', { text: title }),
        el('p', { text: body }),
        el('div', { class: 'dialog-actions' }, [cancelBtn, okBtn]),
      ]);
      host.append(dlg);
      host.hidden = false;
      document.addEventListener('keydown', onKey);
      setTimeout(() => (cancelPrimary ? cancelBtn : okBtn).focus(), 30);
    });
  });
}

/** 输入弹窗：默认单行；multiline=true 时换成多行文本（Ctrl + Enter 保存，Enter 换行） */
export function promptDialog({ title = '请输入', value = '', placeholder = '', okText = '确定', multiline = false, markdown = false, maxlength = 2000, deleteText = '', onDelete = null } = {}) {
  const host = document.getElementById('dialog-host');
  if (!host) return Promise.resolve(window.prompt(title, value));
  return enqueueDialog(async () => {
    if (!(await waitDialogHostIdle(host))) return null;
    return new Promise((resolve) => {
      const close = (v) => {
        host.hidden = true;
        host.innerHTML = '';
        document.removeEventListener('keydown', onKey);
        host.removeEventListener('mousedown', onHostMouse);
        resolve(v);
      };
      const onKey = (e) => {
        if (trapTab(e, host)) return;
        if (e.key === 'Escape') close(null);
        if (e.key === 'Enter' && (!multiline || e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          // 焦点在“删除”或“取消”上时按 Enter 必须走对应动作，不能把输入内容直接提交
          if (deleteBtn && document.activeElement === deleteBtn) deleteBtn.click();
          else if (document.activeElement === cancelBtn) close(null);
          else close(input.value.trim() || null);
        }
      };
      const onHostMouse = (e) => { if (e.target === host) close(null); };
      host.innerHTML = '';
      const input = multiline
        ? el('textarea', { class: 'input dialog-textarea', rows: '6', maxlength: String(maxlength), placeholder })
        : el('input', { class: 'input', placeholder });
      input.value = value;
      if (multiline && markdown) input.addEventListener('keydown', (e) => { handleMarkdownEnter(e, input); });
      const okBtn = el('button', { class: 'btn btn-primary', text: okText });
      const cancelBtn = el('button', { class: 'btn btn-ghost', text: '取消' });
      const deleteBtn = deleteText ? el('button', { class: 'btn btn-danger prompt-delete', text: deleteText, style: 'margin-right:auto' }) : null;
      okBtn.addEventListener('click', () => close(input.value.trim() || null));
      cancelBtn.addEventListener('click', () => close(null));
      if (deleteBtn) deleteBtn.addEventListener('click', () => {
        try { if (onDelete) onDelete(); } finally { close(null); }
      });
      host.addEventListener('mousedown', onHostMouse);
      const toolbar = multiline && markdown ? createMarkdownToolbar(input, { onError: (msg) => toast(msg) }) : null;
      host.append(el('div', { class: multiline ? 'dialog dialog-wide' : 'dialog' }, [
        el('h3', { text: title }),
        el('div', { class: 'field' }, [toolbar, input]),
        multiline ? el('p', { class: 'set-note', style: 'margin:6px 0 0', text: 'Ctrl + Enter 保存，Enter 换行' }) : null,
        el('div', { class: 'dialog-actions', style: 'margin-top:14px' }, [deleteBtn, cancelBtn, okBtn]),
      ]));
      host.hidden = false;
      document.addEventListener('keydown', onKey);
      setTimeout(() => {
        input.focus();
        if (!multiline) input.select();
        else { input.selectionStart = input.value.length; input.selectionEnd = input.value.length; }
      }, 30);
    });
  });
}
