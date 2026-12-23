import test from 'node:test';
import assert from 'node:assert/strict';
import { loadIife } from './_env.mjs';

function boot() {
  const posted = [];
  const handlers = {};
  const win = loadIife('src/js/bridge.js', {
    addEventListener: (name, fn) => { (handlers[name] = handlers[name] || []).push(fn); },
    postMessage: (m) => posted.push(m)
  });
  return { B: win.RIBridge, posted, handlers };
}

function reply(handlers, req, payload) {
  const data = Object.assign({ source: 'recruit-ext', type: 'res', id: req.id, ok: true }, payload);
  handlers.message.forEach((h) => h({ data }));
}

test('扩展返回成功响应后 isOnline() 为 true（回归：此前依赖从未发送的 pong，永远离线）', async () => {
  const { B, posted, handlers } = boot();
  const p = B.call('ping', {}, 1000);
  const req = posted.filter((m) => m.op === 'ping').pop();
  assert.equal(req.source, 'recruit-web');
  assert.equal(req.type, 'req');
  reply(handlers, req, { data: { version: '0.1.0' } });
  const res = await p;
  assert.equal(res.ok, true);
  assert.equal(res.code, 'OK');
  assert.equal(B.isOnline(), true);
});

test('超时未响应返回 EXT_TIMEOUT，且不擅自把扩展判成离线', async () => {
  const { B } = boot();
  const res = await B.call('job.list', {}, 30);
  assert.equal(res.ok, false);
  assert.equal(res.code, 'EXT_TIMEOUT');
  assert.equal(B.isOnline(), false, '从未握手成功时仍是离线');
});

test('进度事件本身即证明扩展在线（不依赖 pong/心跳）', () => {
  const { B, handlers } = boot();
  assert.equal(B.isOnline(), false, '初始为离线');
  handlers.message.forEach((h) => h({ data: { source: 'recruit-ext', type: 'evt', name: 'task.progress', taskId: 't1', data: {} } }));
  assert.equal(B.isOnline(), true);
  assert.equal(B.info().online, true);
});

test('失败信封透传 code/reason/operatorActions', async () => {
  const { B, posted, handlers } = boot();
  const p = B.call('resume.search', {}, 1000);
  const req = posted.filter((m) => m.op === 'resume.search').pop();
  reply(handlers, req, { ok: false, code: 'NEED_HUMAN', reason: 'slider', waitUrl: 'https://x', operatorActions: ['拖滑块'] });
  const res = await p;
  assert.equal(res.ok, false);
  assert.equal(res.code, 'NEED_HUMAN');
  assert.equal(res.reason, 'slider');
  assert.equal(res.waitUrl, 'https://x');
  assert.equal(res.operatorActions[0], '拖滑块');
});

test('事件回调带 taskId/clientTaskId 透传', () => {
  const { B, handlers } = boot();
  let got = null;
  B.on('task.progress', (d) => { got = d; });
  handlers.message.forEach((h) => h({ data: { source: 'recruit-ext', type: 'evt', name: 'task.progress', taskId: 'task_1', clientTaskId: 'sy1', data: { status: '已完成' } } }));
  assert.equal(got.clientTaskId, 'sy1');
  assert.equal(got.data.status, '已完成');
});
