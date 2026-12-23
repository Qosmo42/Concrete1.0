import test from 'node:test';
import assert from 'node:assert/strict';
import { loadIife } from './_env.mjs';

/* 回归：关键字搜索框必须等中文上屏再搜。
   旧实现只监听 input：合成过程中输入框里是拼音字母，320ms 防抖一过就拿拼音去筛（搜不到任何中文），
   而筛选会把整块页面重绘，正在合成的输入框被换掉，中文根本打不进去。 */

function fakeInput(initial) {
  const el = {
    value: initial || '',
    selectionStart: (initial || '').length,
    _on: {},
    addEventListener(type, fn) { (this._on[type] = this._on[type] || []).push(fn); },
    fire(type, ev) { (this._on[type] || []).forEach((fn) => fn(ev || { target: el })); },
    focus() { this.focused = true; },
    setSelectionRange() { this.caretSet = true; }
  };
  return el;
}

function loadUi() {
  const document = {
    getElementById: () => null,
    createElement: () => ({ style: {}, setAttribute() {}, appendChild() {}, remove() {}, addEventListener() {} }),
    body: { appendChild() {} }
  };
  const win = loadIife('src/js/ui.js', {
    document,
    Store: { esc: (s) => String(s == null ? '' : s) },
    requestAnimationFrame: () => {}
  });
  return win.UI;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test('UI.searchInput: 合成未上屏（拼音阶段）不触发搜索', async () => {
  const U = loadUi();
  const el = fakeInput('');
  const seen = [];
  U.searchInput(el, 20, (v) => seen.push(v));

  el.fire('compositionstart');
  el.value = 'zhongwen';
  el.fire('input');
  await sleep(60);
  assert.deepEqual(seen, [], '拼音阶段就触发搜索了');
});

test('UI.searchInput: 上屏后按最终中文搜一次，且只搜一次', async () => {
  const U = loadUi();
  const el = fakeInput('');
  const seen = [];
  U.searchInput(el, 20, (v) => seen.push(v));

  el.fire('compositionstart');
  el.value = 'zhong';
  el.fire('input');
  el.value = 'zhongwen';
  el.fire('input');
  el.value = '中文';
  el.fire('compositionend');
  /* 真实浏览器在 compositionend 之后还会补一个 input，不应搜两次 */
  el.fire('input');
  await sleep(80);
  assert.deepEqual(seen, ['中文'], '应只按上屏文字搜一次');
});

test('UI.searchInput: 非合成输入按防抖合并，用最后一次的值和光标位置', async () => {
  const U = loadUi();
  const el = fakeInput('');
  const seen = [];
  U.searchInput(el, 20, (v, pos) => seen.push([v, pos]));

  el.value = '算';
  el.selectionStart = 1;
  el.fire('input');
  await sleep(5);
  el.value = '算法';
  el.selectionStart = 2;
  el.fire('input');
  await sleep(60);
  assert.deepEqual(seen, [['算法', 2]]);
});

test('UI.searchInput: 回车立即搜，不等防抖', async () => {
  const U = loadUi();
  const el = fakeInput('算法');
  const seen = [];
  U.searchInput(el, 5000, (v) => seen.push(v));

  el.fire('keydown', { key: 'Enter' });
  await sleep(30);
  assert.deepEqual(seen, ['算法']);
});

test('UI.searchInput: 合成中按回车不搜（避免拿拼音去查）', async () => {
  const U = loadUi();
  const el = fakeInput('suan');
  const seen = [];
  U.searchInput(el, 20, (v) => seen.push(v));

  el.fire('compositionstart');
  el.fire('keydown', { key: 'Enter' });
  await sleep(40);
  assert.deepEqual(seen, []);
});

test('UI.setCaret: 重绘后把焦点与光标放回搜索框', () => {
  const U = loadUi();
  const el = fakeInput('算法');
  U.setCaret(el, 2);
  assert.equal(el.focused, true);
  assert.equal(el.caretSet, true);
});

test('UI.searchInput: 传空元素不抛错（页面未渲染搜索框时绑定不炸）', () => {
  const U = loadUi();
  assert.doesNotThrow(() => U.searchInput(null, 20, () => {}));
  assert.doesNotThrow(() => U.searchInput(undefined, 20, () => {}));
});

test('UI.searchInput: 连续两次输入法上屏各搜一次，不串值', async () => {
  const U = loadUi();
  const el = fakeInput('');
  const seen = [];
  U.searchInput(el, 20, (v) => seen.push(v));

  el.fire('compositionstart');
  el.value = 'yang';
  el.fire('input');
  el.value = '杨';
  el.fire('compositionend');
  await sleep(60);

  el.fire('compositionstart');
  el.value = 'yv';
  el.fire('input');
  el.value = '雨';
  el.fire('compositionend');
  await sleep(60);
  assert.deepEqual(seen, ['杨', '雨']);
});

test('UI.setCaret: 传空元素不抛错；没有位置信息时只把焦点放回去', () => {
  const U = loadUi();
  assert.doesNotThrow(() => U.setCaret(null, 3));
  const el = fakeInput('算法');
  U.setCaret(el, null);
  assert.equal(el.focused, true, '没有光标位置也要把焦点放回搜索框');
  assert.equal(el.caretSet, undefined, '没有位置信息时不乱设光标');
});

test('UI.isComposing: 合成中为 true，上屏后归零；焦点移走不残留', () => {
  const U = loadUi();
  const el = fakeInput('');
  U.searchInput(el, 999, () => {});
  assert.equal(U.isComposing(), false);
  el.fire('compositionstart');
  assert.equal(U.isComposing(), true, '合成中要让「等数据回来再重绘」的调用方知道不能重绘');
  el.fire('compositionend');
  assert.equal(U.isComposing(), false);
  /* 合成途中被重绘/移走焦点：计数必须回零，否则列表会一直不刷新 */
  el.fire('compositionstart');
  el.fire('blur');
  assert.equal(U.isComposing(), false);
});
