import test from 'node:test';
import assert from 'node:assert/strict';
import { loadIife } from './_env.mjs';

function loadStore({ math } = {}) {
  const writes = [];
  const DB = {
    create: (kind, obj) => { writes.push([kind, obj]); return Promise.resolve('id_' + kind); },
    update: (kind, id, patch) => { writes.push([kind, patch]); return Promise.resolve(id); },
    remove: () => Promise.resolve(),
    resolve: (id) => id,
    isTemp: () => false,
    scope: () => Promise.resolve({})
  };
  const win = loadIife('src/js/store.js', Object.assign({ DB, Cloud: { status: () => 'online' } }, math ? { Math: math } : {}));
  return { S: win.Store, writes };
}

test('reviewByCandidate: 只认 AI 初筛记录，人工面试评价不参与', () => {
  const { S } = loadStore();
  const st = S.get();
  st.reviews = [
    { id: 'r1', candidateId: 'c1', score: 72, reviewer: 'mo_OBmPZenalr1b4xqft4hUNA', summary: '本次面试共 8 题', reviewedAt: 200 },
    { id: 'r2', candidateId: 'c1', score: 65, reviewer: 'AI 人岗匹配', summary: 'AI 初筛 · 待定', reviewedAt: 100 }
  ];
  assert.equal(S.reviewByCandidate('c1').score, 65);

  st.reviews = [{ id: 'r3', candidateId: 'c1', score: 72, reviewer: '张三', summary: 'AI 初筛 · 推荐', reviewedAt: 1 }];
  assert.equal(S.reviewByCandidate('c1').score, 72, 'summary 前缀命中 AI 首筛也算');
});

test('reviewByCandidate: 没有 AI 记录时返回 null（不会把面试分当初筛分）', () => {
  const { S } = loadStore();
  S.get().reviews = [{ id: 'r1', candidateId: 'c1', score: 72, reviewer: 'mo_x', summary: '面试评价', reviewedAt: 1 }];
  assert.equal(S.reviewByCandidate('c1'), null);
});

test('importJobs: 同名同部门去重，其余照常入库', () => {
  const { S } = loadStore();
  const st = S.get();
  st.jobs = [{ id: 'j0', title: '算法工程师', dept: '数据智能中心' }];
  const r = S.importJobs([
    { title: '算法工程师', dept: '数据智能中心' },
    { title: '后端工程师', dept: '数据平台', owner: '张三' }
  ]);
  assert.equal(r.added, 1);
  assert.equal(r.skipped, 1);
  assert.equal(st.jobs[0].owner, '张三');
});

test('addCandidate: 默认阶段/渠道/stageHistory 自动补齐', () => {
  const { S } = loadStore();
  const c = S.addCandidate({ name: '李四' });
  assert.equal(c.stage, '待筛选');
  assert.equal(c.channel, '其他');
  assert.equal(c.stageHistory.length, 1);
  assert.equal(c.stageHistory[0].stage, '待筛选');
});

test('updateCandidate: 未知候选人返回 null，不抛错', () => {
  const { S } = loadStore();
  assert.equal(S.updateCandidate('nope', { name: 'x' }), null);
});

test('makeCode: 6 位、只取去歧义字符集', () => {
  const { S } = loadStore();
  for (let i = 0; i < 20; i++) {
    assert.match(S.makeCode([]), /^[ACDEFGHJKLMNPQRTUVWXY34679]{6}$/);
  }
});

test('makeCode: 撞库 400 次后仍有可用兜底码（不与既有码重复）', () => {
  const fixed = Object.create(Math);
  fixed.random = () => 0;
  const { S } = loadStore({ math: fixed });
  const code = S.makeCode(['AAAAAA']);
  assert.match(code, /^X[0-9A-Z]{0,5}$/, '固定随机数必然全撞，应走兜底');
  assert.notEqual(code, 'AAAAAA');
});

test('daysBetween: 缺参返回 null，同日为 0，倒序不为负', () => {
  const { S } = loadStore();
  const day = 86400000;
  const t0 = new Date(2026, 2, 1, 9, 0, 0).getTime();
  assert.equal(S.daysBetween(null, t0), null);
  assert.equal(S.daysBetween(t0, null), null);
  assert.equal(S.daysBetween(t0, t0 + 3600000), 0, '同一天按 0 天');
  assert.equal(S.daysBetween(t0, t0 + 3 * day), 3);
  assert.equal(S.daysBetween(t0 + 3 * day, t0), 0, '倒序钳到 0');
});

test('reachedStages: 未淘汰按当前阶段补齐前置，已淘汰只算历史', () => {
  const { S } = loadStore();
  /* 返回值来自 vm 领域，展开成宿主数组再比较原型 */
  assert.deepEqual([...S.reachedStages({ stage: '待二面', stageHistory: [] })], ['待筛选', '待一面', '待二面']);
  assert.deepEqual([...S.reachedStages({ stage: '已淘汰', stageHistory: [{ stage: '待筛选' }, { stage: '待一面' }] })],
    ['待筛选', '待一面']);
  assert.deepEqual([...S.reachedStages({ stage: '未知阶段', stageHistory: [] })], []);
  assert.deepEqual([...S.reachedStages({})], []);
});

test('moveStage: 追加阶段轨迹并清空淘汰原因', () => {
  const { S } = loadStore();
  const c = S.addCandidate({ name: '王五' });
  c.rejectReason = '经验不足';
  S.moveStage(c.id, '待一面', '电话通过');
  assert.equal(c.stage, '待一面');
  assert.equal(c.rejectReason, '', '离开淘汰态要清原因');
  assert.equal(c.stageHistory.length, 2);
  assert.equal(c.stageHistory[1].note, '电话通过');
  assert.ok(c.updatedAt > 0);
});

test('moveStage/rejectCandidate: 未知候选人返回 null，不抛错', () => {
  const { S } = loadStore();
  assert.equal(S.moveStage('nope', '待一面'), null);
  assert.equal(S.rejectCandidate('nope', '原因'), null);
});

test('rejectCandidate: 落到淘汰态并记录原因与轨迹', () => {
  const { S } = loadStore();
  const c = S.addCandidate({ name: '赵六' });
  S.rejectCandidate(c.id, '薪资不匹配');
  assert.equal(c.stage, '已淘汰');
  assert.equal(c.rejectReason, '薪资不匹配');
  assert.equal(c.stageHistory.pop().stage, '已淘汰');
});

test('cycleDays: 无入职记录返回 null，有则给出天数', () => {
  const { S } = loadStore();
  const day = 86400000;
  const created = new Date(2026, 2, 1, 10, 0, 0).getTime();
  assert.equal(S.cycleDays({ createdAt: created, stageHistory: [{ stage: '待一面', at: created + day }] }), null);
  assert.equal(S.cycleDays({
    createdAt: created,
    stageHistory: [{ stage: '已入职', at: created + 5 * day }]
  }), 5);
});

test('finalScore: 人工复核分优先，空值回落系统分，结果钳在 0-100 整数', () => {
  const { S } = loadStore();
  const st = S.get();
  st.sessions = [{ id: 's1', candidateId: 'c1', evaluation: { score: 80 } }];
  const ses = st.sessions[0];
  assert.equal(S.finalScore(null), null);
  assert.equal(S.finalScore(ses), 80);
  st.reviews = [{ id: 'r1', candidateId: 'c1', sessionId: 's1', score: '88.6', reviewer: '张三', reviewedAt: 1 }];
  assert.equal(S.finalScore(ses), 89, '复核分四舍五入');
  st.reviews = [{ id: 'r2', candidateId: 'c1', sessionId: 's1', score: '', reviewer: '张三', reviewedAt: 2 }];
  assert.equal(S.finalScore(ses), 80, '空复核分回落系统分');
  st.reviews = [{ id: 'r3', candidateId: 'c1', sessionId: 's1', score: 200, reviewer: '张三', reviewedAt: 3 }];
  assert.equal(S.finalScore(ses), 100, '上限钳位');
});

test('funnel: 按到达阶段统计，可按岗位过滤', () => {
  const { S } = loadStore();
  const st = S.get();
  st.agg = null;
  st.candidates = [
    { id: 'c1', jobId: 'j1', stage: '待一面', stageHistory: [] },
    { id: 'c2', jobId: 'j1', stage: '待入职', stageHistory: [] },
    { id: 'c3', jobId: 'j2', stage: '待筛选', stageHistory: [] }
  ];
  const all = S.funnel();
  assert.equal(all.find((x) => x.stage === '待筛选').count, 3);
  assert.equal(all.find((x) => x.stage === '待一面').count, 2);
  assert.equal(all.find((x) => x.stage === '已入职').count, 0);
  const j1 = S.funnel('j1');
  assert.equal(j1.find((x) => x.stage === '待筛选').count, 2);
});

test('funnel/channelStats: 无岗位过滤时复用聚合结果', () => {
  const { S } = loadStore();
  const st = S.get();
  st.candidates = [];
  st.agg = { funnel: [{ stage: '待筛选', count: 9 }], channels: [{ channel: '内推', total: 9 }] };
  assert.equal(S.funnel()[0].count, 9);
  assert.equal(S.channelStats()[0].channel, '内推');
});

test('channelStats: 渠道缺省归「其他」，各转化率按分母为 0 时取 0', () => {
  const { S } = loadStore();
  const st = S.get();
  st.agg = null;
  st.candidates = [
    { id: 'c1', stage: '待一面', stageHistory: [] },
    { id: 'c2', stage: '已入职', stageHistory: [] },
    { id: 'c3', channel: '内推', stage: '待筛选', stageHistory: [] }
  ];
  const rows = S.channelStats();
  const other = rows.find((r) => r.channel === '其他');
  assert.equal(other.total, 2);
  assert.equal(other.interviewed, 2);
  assert.equal(other.offered, 1);
  assert.equal(other.onboarded, 1);
  assert.equal(other.ivRate, 100);
  assert.equal(other.ofRate, 50);
  assert.equal(other.obRate, 100);
  const ref = rows.find((r) => r.channel === '内推');
  assert.equal(ref.ivRate, 0, '分母为 0 时转化率为 0');
  assert.equal(rows[0].total, 2, '按总量倒序');
});

test('fmtDate/fmtClock/esc: 空值与负数有兜底，HTML 被转义', () => {
  const { S } = loadStore();
  assert.equal(S.fmtDate(null), '—');
  assert.equal(S.fmtDateTime(0), '—');
  assert.equal(S.fmtClock(-5), '00:00');
  assert.equal(S.fmtClock(90), '01:30');
  assert.equal(S.esc('<a href="x">&\'</a>'), '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;');
  assert.equal(S.nl2br('a\r\nb\rc\nd'), 'a<br>b<br>c<br>d');
  assert.equal(S.esc(null), '');
});

test('rejectNote: 云端没有 rejectReason 字段时回落到 stageHistory 的淘汰备注', () => {
  const { S } = loadStore();
  const c = S.addCandidate({ name: '钱七' });
  S.rejectCandidate(c.id, '薪资不匹配');
  assert.equal(S.rejectNote({ stage: '已淘汰', rejectReason: '', stageHistory: c.stageHistory }), '薪资不匹配');
  assert.equal(S.rejectNote({ stage: '已淘汰', rejectReason: '内存值', stageHistory: [] }), '内存值');
  assert.equal(S.rejectNote({ stage: '已淘汰', stageHistory: [] }), '');
  assert.equal(S.rejectNote(null), '');
});
