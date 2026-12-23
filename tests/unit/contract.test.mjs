import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { ROOT } from './_env.mjs';

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('契约：前端调用的每个扩展 op 都在 background.js 的 OPS 表里', () => {
  const bg = read('extension/background.js');
  const opsBlock = bg.slice(bg.indexOf('const OPS = {'), bg.indexOf('chrome.runtime.onMessage'));
  const implemented = new Set();
  for (const m of opsBlock.matchAll(/(?:async\s+)?'([a-z][a-z.]*)'\s*[:(]/g)) implemented.add(m[1]);
  for (const m of opsBlock.matchAll(/async\s+([a-z][a-z]*)\(/g)) implemented.add(m[1]);
  for (const m of opsBlock.matchAll(/^\s{2}([a-z][a-z.]*)\s*:/gm)) implemented.add(m[1]);
  assert.ok(implemented.has('job.list') && implemented.has('resume.fetch'), 'OPS 解析失败：' + [...implemented].join(','));

  const used = new Set();
  for (const f of ['src/js/platforms.js', 'src/js/pool.js', 'src/js/bridge.js']) {
    const src = read(f);
    for (const m of src.matchAll(/call\(\s*(?:isSearch\s*\?\s*)?'([a-z][a-z.]*)'/g)) used.add(m[1]);
    for (const m of src.matchAll(/call\(\s*isSearch\s*\?\s*'[a-z.]+'\s*:\s*'([a-z][a-z.]*)'/g)) used.add(m[1]);
  }
  const missing = [...used].filter((op) => !implemented.has(op));
  assert.deepEqual(missing, [], '前端调用了扩展未实现的 op：' + missing.join(','));
});

test('契约：页面↔扩展三跳通道的标记与字段逐跳对齐', () => {
  const bg = read('extension/background.js');
  const content = read('extension/content.js');
  const bridge = read('src/js/bridge.js');

  /* 第一跳 页面 → content：bridge 发 {type:'req'}，content 只认 type==='req' 并转成 runtime 的 ri.req */
  assert.ok(/type:\s*'req'/.test(bridge), 'bridge 未以 type=req 发起请求');
  assert.ok(content.includes("d.type !== 'req'"), 'content 未按 type=req 过滤页面消息');
  assert.ok(content.includes("kind: 'ri.req'"), 'content 未转成 ri.req 投递后台');

  /* 第二跳 content → 页面（响应）：content 发 {type:'res'}，bridge 按 type=res 并读取全部结果字段 */
  assert.ok(/type:\s*'res'/.test(content), 'content 未以 type=res 回包');
  assert.ok(bridge.includes("d.type === 'res'"), 'bridge 未识别 res');
  for (const field of ['id', 'ok', 'data', 'code', 'reason', 'waitUrl', 'operatorActions']) {
    assert.ok(content.includes(field), 'content 未转发结果字段 ' + field);
    assert.ok(bridge.includes(field), 'bridge 未读取结果字段 ' + field);
  }

  /* 第三跳 content → 页面（进度事件）：后台用 ri.evt，content 转成 type=evt，bridge 按 type=evt 派发 */
  assert.ok(bg.includes("kind: 'ri.evt'"), 'background 未以 ri.evt 推送进度');
  assert.ok(content.includes("msg.kind !== 'ri.evt'"), 'content 未按 ri.evt 过滤进度');
  assert.ok(/type:\s*'evt'/.test(content), 'content 未转成页面 type=evt');
  assert.ok(bridge.includes("d.type === 'evt'"), 'bridge 未识别 evt');
  assert.ok(bridge.includes('handlers[d.name]'), 'bridge 未按事件名派发');

  /* clientTaskId 只做透传：content 转发，bridge 原样交给处理器，页面据此消解进度事件竞态 */
  assert.ok(content.includes('clientTaskId'), 'content 必须透传 clientTaskId');
  assert.equal(bridge.includes('clientTaskId'), false, 'bridge 只做透传，不单独维护该字段');
});

test('契约：扩展上报的任务状态都在前端状态机取值内', () => {
  const bg = read('extension/background.js');
  const plat = read('src/js/platforms.js');
  const stBlock = plat.slice(plat.indexOf('var ST = {'), plat.indexOf('var ST_ALIAS'));
  const allowed = new Set([...stBlock.matchAll(/:\s*'([^']+)'/g)].map((m) => m[1]));
  assert.ok(allowed.size >= 5, '状态机解析失败');
  const used = new Set([...bg.matchAll(/status:\s*'([^']+)'/g)].map((m) => m[1]));
  const unknown = [...used].filter((s) => !allowed.has(s));
  assert.deepEqual(unknown, [], '扩展上报了前端不认识的状态：' + unknown.join(','));
});

test('契约：扩展 manifest 具备调试与站点权限', () => {
  const mf = JSON.parse(read('extension/manifest.json'));
  assert.ok(mf.permissions.includes('debugger'));
  assert.ok(mf.permissions.includes('tabs'));
  assert.ok(mf.host_permissions.some((h) => h.includes('zhipin.com')));
  assert.equal(mf.manifest_version, 3);
});

test('契约：db 白名单里的表都在 cloud.js 的 CLS 中', () => {
  const db = read('src/js/db.js');
  const cloud = read('src/js/cloud.js');
  const cls = new Set([...cloud.matchAll(/(\w+):\s*'(ri_[a-z_]+)'/g)].map((m) => m[1]));
  const writableBlock = db.slice(db.indexOf('var WRITABLE = {'), db.indexOf('function toMs'));
  const tables = new Set([...writableBlock.matchAll(/^\s{4}(\w+):\s*\[/gm)].map((m) => m[1]));
  assert.ok(tables.size >= 10, '白名单表解析失败');
  const notInCls = [...tables].filter((t) => !cls.has(t));
  assert.deepEqual(notInCls, [], '白名单表未在 CLS 注册：' + notInCls.join(','));
});
