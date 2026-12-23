import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadIife, ROOT } from './_env.mjs';

/* Flow.state 状态机：三轮面试（初试/复试/终面）的锁定与待办判定。 */
function loadFlow(store) {
  const st = store || { rounds: [], candidates: [] };
  const Store = {
    esc: (s) => String(s == null ? '' : s),
    get: () => st
  };
  const UI = { icon: () => '', toast: () => {}, modal: () => {}, confirm: () => {} };
  const win = loadIife('src/js/flow.js', { Store, UI });
  return { Flow: win.Flow, st };
}

const t = (o) => Object.assign({ createdAt: 1 }, o);

test('flow.state: 无轮次时既不锁定也没有待办', () => {
  const { Flow } = loadFlow();
  assert.equal(Flow.state([]).lock, '');
  assert.equal(Flow.state([]).pending, '');
});

test('flow.state: 初试待进行 → 锁定并等待填评价', () => {
  const { Flow } = loadFlow();
  const s = Flow.state([t({ roundNo: 1, status: '待进行', result: '' })]);
  assert.equal(s.lock, '面试中');
  assert.equal(s.pending, 'review');
});

test('flow.state: 初试通过 → 等待 HR 指派复试，仍锁定', () => {
  const { Flow } = loadFlow();
  const s = Flow.state([t({ roundNo: 1, status: '已通过', result: '通过' })]);
  assert.equal(s.pending, 'assign');
  assert.equal(s.lock, '面试中');
});

test('flow.state: 初试未通过 → 回池且不锁定', () => {
  const { Flow } = loadFlow();
  const s = Flow.state([t({ roundNo: 1, status: '未通过', result: '未通过' })]);
  assert.equal(s.lock, '');
  assert.equal(s.pending, 'rejected');
});

test('flow.state: 终面通过（三轮全通过）→ 全部通过且解锁', () => {
  const { Flow } = loadFlow();
  const s = Flow.state([
    t({ roundNo: 1, status: '已通过', result: '通过', createdAt: 1 }),
    t({ roundNo: 2, status: '已通过', result: '通过', createdAt: 2 }),
    t({ roundNo: 3, status: '已通过', result: '通过', createdAt: 3 })
  ]);
  assert.equal(s.pending, 'passed');
  assert.equal(s.lock, '');
});

test('flow.state: 未通过后重新选面（新一轮初试进行中）仍锁定，历史不干扰', () => {
  const { Flow } = loadFlow();
  const s = Flow.state([
    t({ roundNo: 1, status: '未通过', result: '未通过', createdAt: 1 }),
    t({ roundNo: 1, status: '待进行', result: '', createdAt: 2 })
  ]);
  assert.equal(s.lock, '面试中');
  assert.equal(s.pending, 'review');
  assert.equal(s.roundNo, 1);
});

test('flow.state: 未通过后重新选面且新一轮通过 → 进入指派，不判成 rejected', () => {
  const { Flow } = loadFlow();
  const s = Flow.state([
    t({ roundNo: 1, status: '未通过', result: '未通过', createdAt: 1 }),
    t({ roundNo: 1, status: '已通过', result: '通过', createdAt: 2 })
  ]);
  assert.equal(s.pending, 'assign');
});

test('flow.state: HR 终止面试流程（本轮置已终止）→ 不锁定、可重新选面', () => {
  const { Flow } = loadFlow();
  const s = Flow.state([t({ roundNo: 2, status: '已终止', result: '已终止' })]);
  assert.equal(s.lock, '');
  assert.equal(s.pending, 'cancelled');
});

test('flow.state: 旧数据里的「已取消」仍按已结束处理（兼容）', () => {
  const { Flow } = loadFlow();
  const s = Flow.state([t({ roundNo: 1, status: '已取消', result: '已取消' })]);
  assert.equal(s.lock, '');
  assert.equal(s.pending, 'cancelled');
});

test('flow.label: 轮次名一律按 roundNo 派生为 一面/二面', () => {
  const { Flow } = loadFlow();
  assert.equal(Flow.label({ roundNo: 1, roundName: '初试' }), '一面');
  assert.equal(Flow.label({ roundNo: 2, roundName: '复试' }), '二面');
  assert.equal(Flow.label({ roundNo: 3, roundName: '' }), '第3轮');
  assert.equal(Flow.label(null), '');
});

test('flow 文案：源码里不再出现「初试/复试/终面」旧口径', () => {
  const files = ['src/js/flow.js', 'src/js/schedule.js', 'src/js/pool.js', 'src/js/hr.js', 'src/js/auth.js'];
  const root = ROOT;
  const hits = [];
  for (const f of files) {
    const text = fs.readFileSync(path.join(root, f), 'utf8');
    text.split('\n').forEach((line, i) => {
      if (/初试|复试|终面/.test(line)) hits.push(`${f}:${i + 1}`);
    });
  }
  assert.deepEqual(hits, [], '仍有旧轮次文案：' + hits.join(', '));
});

/* ---------- 面试记录详情的过程节点（Flow.nodes） ---------- */
const at = (iso) => new Date(iso).getTime();
const base = {
  id: 'r1', candidateId: 'c1', candidateName: '刘洋', jobTitle: '算法工程师',
  roundNo: 1, interviewers: ['周涛', '张老师'], leadInterviewer: '周涛',
  operator: '王伟', createdAt: at('2026-11-10T02:00:00Z'),
  scheduledAt: '2026-11-10T02:00:30Z'
};

test('flow.nodes: 未评价的轮次只有「发起」是已完成，其余节点标待处理', () => {
  const { Flow } = loadFlow();
  const nodes = Flow.nodes(Object.assign({}, base, { status: '待进行', result: '' }));
  /* 跨 realm 的数组不能直接 deepEqual，取 JSON 再比 */
  assert.deepEqual(JSON.parse(JSON.stringify(nodes.map((n) => n.key))), ['start', 'review', 'result', 'next']);
  assert.equal(nodes[0].state, 'done');
  assert.equal(nodes[0].who, '王伟');
  assert.ok(nodes[0].at > 0);
  assert.match(nodes[0].note, /周涛、张老师/);
  assert.match(nodes[0].note, /主面试官 周涛/);
  assert.equal(nodes[1].state, 'pending');
  assert.equal(nodes[2].state, 'pending');
  assert.equal(nodes[3].state, 'pending');
  /* 没有发生的事不臆造时间 */
  assert.equal(nodes[2].at, 0);
  assert.equal(nodes[3].at, 0);
});

test('flow.nodes: scheduledAt 与发起同一次操作时不单列「安排面试时间」', () => {
  const { Flow } = loadFlow();
  const nodes = Flow.nodes(Object.assign({}, base, { status: '待进行', result: '' }));
  assert.equal(nodes.filter((n) => n.key === 'schedule').length, 0);
});

test('flow.nodes: 排期与发起相差超过 1 分钟才单列安排节点', () => {
  const { Flow } = loadFlow();
  const nodes = Flow.nodes(Object.assign({}, base, {
    status: '待进行', result: '', scheduledAt: '2026-11-11T06:00:00Z'
  }));
  const sch = nodes.filter((n) => n.key === 'schedule')[0];
  assert.ok(sch, '应出现安排面试时间节点');
  assert.equal(sch.at, at('2026-11-11T06:00:00Z'));
  assert.equal(sch.who, '王伟');
});

test('flow.nodes: 本轮通过 → 结论 ok，后续流转提示 HR 指派下一轮', () => {
  const { Flow } = loadFlow();
  const nodes = Flow.nodes(Object.assign({}, base, {
    status: '已通过', result: '通过', score: 88, comment: '表达清晰',
    reviewer: '周涛', reviewedAt: '2026-11-12T08:00:00Z'
  }));
  const by = Object.fromEntries(nodes.map((n) => [n.key, n]));
  assert.equal(by.review.state, 'done');
  assert.match(by.review.note, /88/);
  assert.equal(by.review.who, '周涛');
  assert.equal(by.review.at, at('2026-11-12T08:00:00Z'));
  assert.equal(by.result.state, 'ok');
  assert.equal(by.result.note, '通过');
  assert.equal(by.next.state, 'done');
  assert.match(by.next.note, /二面/);
});

test('flow.nodes: 终面通过 → 后续流转指向录用审核', () => {
  const { Flow } = loadFlow();
  const nodes = Flow.nodes(Object.assign({}, base, {
    roundNo: 3, status: '已通过', result: '通过', score: 90, reviewer: '周涛',
    reviewedAt: '2026-11-12T08:00:00Z'
  }));
  assert.match(nodes[nodes.length - 1].note, /录用审核/);
});

test('flow.nodes: 未通过 → 后续流转提示回池；已终止 → 评价节点跳过', () => {
  const { Flow } = loadFlow();
  const bad = Flow.nodes(Object.assign({}, base, {
    status: '未通过', result: '未通过', score: 60, reviewer: '周涛',
    reviewedAt: '2026-11-12T08:00:00Z'
  }));
  const byBad = Object.fromEntries(bad.map((n) => [n.key, n]));
  assert.equal(byBad.result.state, 'bad');
  assert.match(byBad.next.note, /简历池/);

  const stop = Flow.nodes(Object.assign({}, base, { status: '已终止', result: '已终止' }));
  const byStop = Object.fromEntries(stop.map((n) => [n.key, n]));
  assert.equal(byStop.review.state, 'skip');
  assert.equal(byStop.result.state, 'skip');
  assert.match(byStop.next.note, /已终止/);
});

test('flow.nodes: 历史记录 reviewedAt 为毫秒数也能解析', () => {
  const { Flow } = loadFlow();
  const nodes = Flow.nodes(Object.assign({}, base, {
    status: '已通过', result: '通过', score: 80, reviewer: '周涛', reviewedAt: 1762900000000
  }));
  const by = Object.fromEntries(nodes.map((n) => [n.key, n]));
  assert.equal(by.review.at, 1762900000000);
  assert.equal(by.result.at, 1762900000000);
});
