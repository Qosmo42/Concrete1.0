import test from 'node:test';
import assert from 'node:assert/strict';
import { loadIife, memoryStorage, fakeEl } from './_env.mjs';

function boot({ online = true, values = {}, bridge = null } = {}) {
  const calls = [];
  const state = {
    platforms: [{ id: 'p1', name: 'boss', label: 'BOSS直聘', extensionToken: 'AB12-CD34', loginState: '已登录' }],
    jobs: [{ id: 'j1', title: '后端工程师', dept: '数据平台', status: '招聘中' }],
    publishes: [], syncs: []
  };
  const Store = {
    esc: (s) => String(s == null ? '' : s),
    fmtDateTime: () => '2026-01-01 10:00',
    get: () => state,
    platforms: () => state.platforms,
    publishes: () => state.publishes,
    syncs: () => state.syncs,
    platformById: (id) => state.platforms.find((p) => p.id === id) || null,
    jobById: (id) => state.jobs.find((j) => j.id === id) || null,
    publishesOfJob: () => [],
    addCandidate: (c) => { calls.push(['addCandidate', c]); return c; },
    updateSync: (id, patch) => {
      calls.push(['updateSync', id, patch]);
      const t = state.syncs.find((x) => x.id === id);
      if (t) Object.assign(t, patch); else state.syncs.push(Object.assign({ id }, patch));
      return patch;
    },
    addPublish: (p) => { calls.push(['addPublish', p]); return p; },
    addSync: (o) => { calls.push(['addSync', o]); return Object.assign({ id: 'sy1' }, o); }
  };
  const UI = {
    icon: () => '', toast: (m) => calls.push(['toast', m]),
    copy: () => {}, confirm: (o) => { calls.push(['confirm', o]); }, modal: (o) => { calls.push(['modal', o]); }
  };
  const DB = { list: (t, o) => Promise.resolve(t === 'candidates' ? [{ name: '张三' }] : []), update: () => Promise.resolve() };
  const handlers = {};
  const RIBridge = {
    isOnline: () => online,
    on: (n, fn) => { (handlers[n] = handlers[n] || []).push(fn); },
    focus: () => Promise.resolve({}),
    call: (op, params) => { calls.push(['call', op, params]); return Promise.resolve(bridge || { ok: true, data: { taskId: 'task_1' } }); }
  };
  const doc = {
    body: fakeEl(),
    querySelector: (sel) => (sel === '#modal-host' ? Object.assign(fakeEl(), { querySelector: (q) => Object.assign(fakeEl(), { value: q in values ? values[q] : 'j1' }) }) : fakeEl()),
    querySelectorAll: () => [],
    getElementById: () => fakeEl(),
    createElement: () => fakeEl()
  };
  const win = loadIife('src/js/platforms.js', {
    Store, UI, DB, RIBridge, document: doc,
    localStorage: memoryStorage(), Cloud: { status: () => 'online' }
  });
  function emit(name, d) { (handlers[name] || []).forEach((fn) => fn(d)); }
  return { P: win.Platforms, calls, state, emit, handlers };
}

test('stOf: 历史状态别名归一', () => {
  const { P } = boot();
  assert.equal(P.stOf({ status: '待发布' }), '排队中');
  assert.equal(P.stOf({ status: '已发布' }), '已完成');
  assert.equal(P.stOf({ status: '等待人工' }), '等待人工');
  assert.equal(P.stOf({}), '排队中');
});

test('等待原因标签：已知 key 转中文，未知回退原文', () => {
  const { P } = boot();
  assert.equal(P.waitLabel('slider'), '滑块/人机验证');
  assert.equal(P.waitLabel('live'), '活体/实名认证');
  assert.equal(P.waitLabel('custom'), 'custom');
});

test('openPublishAssist: 弹窗给出职位名称/技能/JD 三段与 AI 重写', () => {
  const { P, calls } = boot();
  P.openPublishAssist(null, { id: 'j1', title: '后端工程师', skills: ['Python', 'SQL'], jd: '【岗位职责】\n- 开发接口' });
  const modal = calls.find((c) => c[0] === 'modal');
  assert.ok(modal, '应弹出复制文案弹窗');
  const html = modal[1].html;
  assert.ok(html.includes('pa-title') && html.includes('pa-skills') && html.includes('pa-jd'));
  assert.ok(html.includes('让 AI 重写一版'));
  assert.ok(html.includes('打开 BOSS 职位管理'));
  assert.ok(html.includes('后端工程师') && html.includes('Python、SQL'));
});

test('importTaskItems: 同岗位下按姓名去重（库中已有 + 同批重复都跳过）', () => {
  const { P, calls } = boot();
  const items = [{ name: '张三', tags: ['Python'] }, { name: '李四', tags: ['SQL'] }, { name: '李四', tags: ['dup'] }];
  const mount = Object.assign(fakeEl(), { querySelector: () => Object.assign(fakeEl(), { value: 'j1' }), querySelectorAll: () => [] });
  P.importTaskItems(mount, { id: 's1', mode: '搜索', keyword: 'Python', status: '已完成', items });
  // 模拟用户确认：直接走 import 的内部逻辑（弹窗 onOk 由 Store 驱动）
  const modal = calls.find((c) => c[0] === 'modal');
  assert.ok(modal, '应弹出岗位选择框');
  modal[1].onOk();
  return new Promise((resolve) => setTimeout(() => {
    const adds = calls.filter((c) => c[0] === 'addCandidate').map((c) => c[1].name);
    assert.equal(JSON.stringify(adds), JSON.stringify(['李四']));
    const upd = calls.filter((c) => c[0] === 'updateSync').pop();
    assert.equal(upd[2].imported, 1);
    assert.ok(upd[2].message.includes('跳过重复 2'));
    resolve();
  }, 50));
});

test('waitingCount: 统计等待人工任务数', () => {
  const { P, state } = boot();
  state.syncs = [{ id: 'a', status: '等待人工' }, { id: 'b', status: '已完成' }];
  assert.equal(P.waitingCount(), 1);
});

test('runSyncTask: 扩展接单后登记 taskId 并保持运行中', async () => {
  const { P, calls } = boot();
  P.runSyncTask({ id: 's1', keyword: 'Python', city: '南京', filters: { max: 30 } }, { id: 'p1', extensionToken: 'TK' }, true);
  const first = calls.filter((c) => c[0] === 'updateSync')[0];
  assert.equal(first[2].status, '运行中');
  assert.equal(first[2].claimedBy, '浏览器扩展');
  assert.ok(first[2].leaseUntil > Date.now(), '应写入租约');
  await new Promise((r) => setTimeout(r, 20));
  const last = calls.filter((c) => c[0] === 'updateSync').pop();
  assert.equal(last[2].status, '运行中');
  assert.ok(last[2].message.includes('task_1'), '回写扩展侧任务号便于对账');
  const call = calls.find((c) => c[0] === 'call');
  assert.equal(call[1], 'resume.search');
  assert.equal(call[2].keyword, 'Python');
  assert.equal(call[2].max, 30);
  assert.equal(call[2].clientTaskId, 's1#1', '必须回传 clientTaskId（带轮次），否则首帧进度事件会丢');
});

test('runSyncTask: 收件夹模式走 resume.syncInbox', () => {
  const { P, calls } = boot();
  P.runSyncTask({ id: 's2', filters: { max: 5 } }, { extensionToken: '' }, false);
  const call = calls.find((c) => c[0] === 'call');
  assert.equal(call[1], 'resume.syncInbox');
  assert.equal(call[2].max, 5);
});

test('runSyncTask: NEED_HUMAN 转「等待人工」并记录原因/地址/等待起点', async () => {
  const { P, calls } = boot({
    bridge: { ok: false, code: 'NEED_HUMAN', reason: 'slider', waitUrl: 'https://www.zhipin.com/web/user/', operatorActions: ['请在浏览器里完成滑块验证'] }
  });
  P.runSyncTask({ id: 's3', filters: { max: 30 } }, { extensionToken: 'TK' }, false);
  await new Promise((r) => setTimeout(r, 20));
  const last = calls.filter((c) => c[0] === 'updateSync').pop();
  assert.equal(last[2].status, '等待人工');
  assert.equal(last[2].waitReason, 'slider');
  assert.equal(last[2].waitUrl, 'https://www.zhipin.com/web/user/');
  assert.ok(last[2].waitingSince > 0);
  assert.equal(last[2].message, '请在浏览器里完成滑块验证');
});

test('runSyncTask: NEED_HUMAN 缺 reason/operatorActions 时有兜底', async () => {
  const { P, calls } = boot({ bridge: { ok: false, code: 'NEED_HUMAN' } });
  P.runSyncTask({ id: 's4', filters: {} }, { extensionToken: 'TK' }, false);
  await new Promise((r) => setTimeout(r, 20));
  const last = calls.filter((c) => c[0] === 'updateSync').pop();
  assert.equal(last[2].status, '等待人工');
  assert.equal(last[2].waitReason, 'other');
  assert.equal(last[2].waitUrl, '');
  assert.equal(last[2].message, '需要人工处理');
});

test('runSyncTask: 其它失败转「失败」并带原因，无 reason 时用错误码', async () => {
  const a = boot({ bridge: { ok: false, code: 'EXT_ERROR', reason: '扩展内部异常' } });
  a.P.runSyncTask({ id: 's5', filters: {} }, { extensionToken: 'TK' }, false);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(a.calls.filter((c) => c[0] === 'updateSync').pop()[2].message, '扩展内部异常');
  assert.equal(a.calls.filter((c) => c[0] === 'updateSync').pop()[2].status, '失败');

  const b = boot({ bridge: { ok: false, code: 'EXT_ERROR' } });
  b.P.runSyncTask({ id: 's6', filters: {} }, { extensionToken: 'TK' }, false);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(b.calls.filter((c) => c[0] === 'updateSync').pop()[2].message, 'EXT_ERROR');
});

test('openSync: 未配对扩展时引导去配对，不建任务', () => {
  const { P, calls, state } = boot();
  state.platforms[0].extensionToken = '';
  P.openSync(fakeEl(), '搜索');
  assert.ok(calls.some((c) => c[0] === 'confirm'), '应弹出配对引导');
  assert.equal(calls.filter((c) => c[0] === 'addSync').length, 0);
});

test('openSync: 搜索模式缺关键词时不建任务', () => {
  const { P, calls } = boot({ values: { '#sy-kw': '   ' } });
  P.openSync(fakeEl(), '搜索');
  calls.find((c) => c[0] === 'modal')[1].onOk();
  assert.ok(calls.some((c) => c[0] === 'toast' && c[1].includes('关键词')));
  assert.equal(calls.filter((c) => c[0] === 'addSync').length, 0);
  assert.equal(calls.filter((c) => c[0] === 'call').length, 0);
});

test('openSync: 关键词/城市去空白、上限收敛到 1-200 后下发', () => {
  const { P, calls } = boot({ values: { '#sy-kw': ' Python 后端 ', '#sy-city': ' 南京 ', '#sy-max': '999' } });
  P.openSync(fakeEl(), '搜索');
  calls.find((c) => c[0] === 'modal')[1].onOk();
  const add = calls.find((c) => c[0] === 'addSync')[1];
  assert.equal(add.mode, '搜索');
  assert.equal(add.keyword, 'Python 后端');
  assert.equal(add.city, '南京');
  assert.equal(add.filters.max, 200);
  assert.equal(add.status, '排队中');
  assert.equal(calls.find((c) => c[0] === 'call')[1], 'resume.search');
});

test('openSync: 上限非法时回落默认值', () => {
  const { P, calls } = boot({ values: { '#sy-kw': 'Python', '#sy-max': 'abc' } });
  P.openSync(fakeEl(), '搜索');
  calls.find((c) => c[0] === 'modal')[1].onOk();
  assert.equal(calls.find((c) => c[0] === 'addSync')[1].filters.max, 30);
});

test('openSync: 扩展离线时只排队不下发', () => {
  const { P, calls } = boot({ online: false });
  P.openSync(fakeEl(), '收件夹');
  calls.find((c) => c[0] === 'modal')[1].onOk();
  const add = calls.find((c) => c[0] === 'addSync')[1];
  assert.equal(add.mode, '收件夹');
  assert.equal(add.status, '排队中');
  assert.equal(add.message, '等待扩展执行');
  assert.equal(calls.filter((c) => c[0] === 'call').length, 0, '离线不得下发');
  assert.ok(calls.some((c) => c[0] === 'toast' && c[1].includes('排队')));
});

test('runSyncTask: EXT_OFFLINE 退回「排队中」，不记成业务失败', async () => {
  const { P, calls } = boot({ bridge: { ok: false, code: 'EXT_OFFLINE', reason: '扩展未连接' } });
  P.runSyncTask({ id: 's7', filters: {} }, { extensionToken: 'TK' }, false);
  await new Promise((r) => setTimeout(r, 20));
  const last = calls.filter((c) => c[0] === 'updateSync').pop();
  assert.equal(last[2].status, '排队中');
  assert.equal(last[2].leaseUntil, null);
  assert.ok(last[2].message.includes('排队'));
});

test('runSyncTask: NOT_BOUND / AUTH_REQUIRED 转「等待人工」并给可操作提示', async () => {
  const a = boot({ bridge: { ok: false, code: 'NOT_BOUND' } });
  a.P.runSyncTask({ id: 's8', filters: {} }, { extensionToken: 'TK' }, false);
  await new Promise((r) => setTimeout(r, 20));
  const lastA = a.calls.filter((c) => c[0] === 'updateSync').pop();
  assert.equal(lastA[2].status, '等待人工');
  assert.ok(lastA[2].message.includes('配对码'));

  const b = boot({ bridge: { ok: false, code: 'AUTH_REQUIRED' } });
  b.P.runSyncTask({ id: 's9', filters: {} }, { extensionToken: 'TK' }, false);
  await new Promise((r) => setTimeout(r, 20));
  const lastB = b.calls.filter((c) => c[0] === 'updateSync').pop();
  assert.equal(lastB[2].status, '等待人工');
  assert.equal(lastB[2].waitReason, 'login');
});

test('进度事件按轮次隔离，且已完成状态不可被回退', async () => {
  const { P, calls, emit } = boot();
  P.runSyncTask({ id: 's1', filters: {} }, { extensionToken: 'TK' }, false);
  await new Promise((r) => setTimeout(r, 20));
  const before = calls.filter((c) => c[0] === 'updateSync').length;

  emit('task.progress', { clientTaskId: 's1#1', data: { status: '已完成', imported: 3 } });
  assert.equal(calls.filter((c) => c[0] === 'updateSync').pop()[2].status, '已完成');

  const at = calls.filter((c) => c[0] === 'updateSync').length;
  emit('task.progress', { clientTaskId: 's1#2', data: { status: '失败' } });
  assert.equal(calls.filter((c) => c[0] === 'updateSync').length, at, '上一轮的迟到事件必须被丢弃');

  emit('task.progress', { clientTaskId: 's1#1', data: { status: '失败' } });
  assert.equal(calls.filter((c) => c[0] === 'updateSync').pop()[2].status, '已完成', '已完成不可回退为失败');
  assert.ok(at >= before);
});
