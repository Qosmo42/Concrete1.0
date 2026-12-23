import test from 'node:test';
import assert from 'node:assert/strict';
import { loadIife } from './_env.mjs';

/* 回归：UI.modal 的 onOk 必须在弹窗 DOM 还在的时候执行。
   之前的实现是 close(); onOk(); —— 于是 onOk 里 getElementById 拿到 null，
   「发起一面」选了面试官也提示「请至少选择一位面试官」，淘汰原因永远读成空。 */
function makeDom() {
  const host = {
    children: [],
    appendChild(el) { this.children.push(el); return el; }
  };
  function elem() {
    return {
      className: '', innerHTML: '', textContent: '', style: {}, dataset: {},
      removed: false,
      addEventListener(type, fn) { this._on = this._on || {}; this._on[type] = fn; },
      remove() {
        this.removed = true;
        host.children = host.children.filter((c) => c !== this);
      }
    };
  }
  return { host, elem };
}

function loadUi() {
  const dom = makeDom();
  const document = {
    getElementById: (id) => (id === 'modal-host' ? dom.host : null),
    createElement: () => dom.elem()
  };
  const win = loadIife('src/js/ui.js', {
    document,
    Store: { esc: (s) => String(s == null ? '' : s) },
    requestAnimationFrame: () => {},
    setTimeout: () => {}
  });
  return { U: win.UI, host: dom.host };
}

function clickOk(mask) {
  mask._on.click({ target: { getAttribute: () => 'ok' } });
}

test('UI.modal: onOk 执行时弹窗仍在文档里（能读到输入），执行完才关闭', () => {
  const { U, host } = loadUi();
  let seenInsideDomAtOnOk = null;
  let maskRef = null;
  U.modal({
    title: '选面试官',
    html: '<div id="fl-iv-box"></div>',
    okText: '确认',
    onOk: () => { seenInsideDomAtOnOk = host.children.indexOf(maskRef) !== -1; }
  });
  maskRef = host.children[0];
  assert.ok(maskRef, '弹窗没有挂到 modal-host');
  clickOk(maskRef);
  assert.equal(seenInsideDomAtOnOk, true, 'onOk 执行时弹窗已被摘掉（读不到输入）');
  assert.equal(maskRef.removed, true, 'onOk 之后弹窗应当关闭');
  assert.equal(host.children.length, 0);
});

test('UI.modal: onOk 抛错时弹窗也会关闭，不把界面卡住', () => {
  const { U, host } = loadUi();
  U.modal({ title: 'x', html: '<div></div>', okText: '确认', onOk: () => { throw new Error('boom'); } });
  const mask = host.children[0];
  assert.throws(() => clickOk(mask), /boom/);
  assert.equal(mask.removed, true);
  assert.equal(host.children.length, 0);
});

test('UI.modal: 取消不触发 onOk，只触发 onCancel', () => {
  const { U, host } = loadUi();
  let ok = 0, cancel = 0;
  U.modal({ title: 'x', html: '<div></div>', onOk: () => { ok++; }, onCancel: () => { cancel++; } });
  const mask = host.children[0];
  mask._on.click({ target: { getAttribute: () => 'cancel' } });
  assert.equal(ok, 0);
  assert.equal(cancel, 1);
  assert.equal(host.children.length, 0);
});

test('UI.modal: onOk 返回 false 时不关闭弹窗（表单校验失败不能丢掉已填内容）', () => {
  const { U, host } = loadUi();
  let tries = 0;
  U.modal({
    title: '表单', html: '<input id="x">',
    onOk: () => { tries++; if (tries === 1) return false; }
  });
  const mask = host.children[0];
  clickOk(mask);
  assert.equal(tries, 1);
  assert.equal(mask.removed, false, 'return false 时弹窗必须留着');
  assert.equal(host.children.length, 1);
  clickOk(mask);
  assert.equal(mask.removed, true, '第二次通过后关闭');
});
