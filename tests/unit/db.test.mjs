import test from 'node:test';
import assert from 'node:assert/strict';
import { loadIife } from './_env.mjs';

const win = loadIife('src/js/db.js', { Cloud: { status: () => 'online' } });
const DB = win.DB;

test('toRow: 岗位 owner 旧名映射到 ownerName（平台保留字段不可用）', () => {
  const row = DB._toRow('jobs', { title: '后端', owner: '张三' });
  assert.equal(row.ownerName, '张三');
  assert.equal(row.owner, undefined, 'owner 不得写出（平台保留字段）');
});

test('toRow: 只写白名单字段，未知字段丢弃', () => {
  const row = DB._toRow('jobs', { title: '后端', __junk: 'x', id: 'job_1', createdAt: 1 });
  assert.deepEqual(Object.keys(row), ['title']);
});

test('toRow: 日期转 ISO、JSON 字段序列化、数字布尔直传', () => {
  const row = DB._toRow('jobs', { title: 'A', openedAt: Date.parse('2026-01-02T00:00:00Z'), skills: ['Python', 'SQL'], headcount: 2 });
  assert.equal(row.openedAt, '2026-01-02T00:00:00.000Z');
  assert.equal(row.skills, '["Python","SQL"]');
  assert.equal(row.headcount, 2);
});

test('toRow: 空日期写 null，不产生非法字符串', () => {
  const row = DB._toRow('jobs', { title: 'A', openedAt: '' });
  assert.equal(row.openedAt, null);
});

test('fromRow: updatedAt 系统字段被补回（此前"最近更新"一直为空）', () => {
  const o = DB._fromRow('candidates', { objectId: 'c1', name: '张三', updatedAt: '2026-01-03T00:00:00.000Z' });
  assert.equal(o.updatedAt, Date.parse('2026-01-03T00:00:00.000Z'));
});

test('fromRow: reviews.risks 纯文本兜底成单元素数组', () => {
  const o = DB._fromRow('reviews', { objectId: 'r1', risks: '模型优化未体现', strengths: '["覆盖 Python"]' });
  assert.equal(JSON.stringify(o.risks), JSON.stringify(['模型优化未体现']));
  assert.equal(JSON.stringify(o.strengths), JSON.stringify(['覆盖 Python']));
});

test('fromRow: dimensionScores 旧对象格式保持原样（不误当数组）', () => {
  const o = DB._fromRow('reviews', { objectId: 'r1', dimensionScores: '{"dims":[{"key":"专业匹配","score":86}]}' });
  assert.ok(!Array.isArray(o.dimensionScores));
  assert.equal(o.dimensionScores.dims[0].score, 86);
});

test('fromRow: 历史 skills 逗号串回退为数组', () => {
  const o = DB._fromRow('jobs', { objectId: 'j1', title: 'A', skills: 'Python, SQL、Redis' });
  assert.equal(JSON.stringify(o.skills), JSON.stringify(['Python', 'SQL', 'Redis']));
});

test('fromRow: 空记录返回 null', () => {
  assert.equal(DB._fromRow('jobs', null), null);
});

test('toRow: 发布台账不写系统保留字段 updatedAt（写它会整条被拒）', () => {
  const row = DB._toRow('jobPublishes', {
    jobId: 'j1', status: '已完成', updatedAt: 1700000000000, publishedAt: 1700000000000
  });
  assert.equal(row.updatedAt, undefined, 'updatedAt 不得出现在写入行');
  assert.equal(row.jobId, 'j1');
  assert.equal(row.publishedAt, new Date(1700000000000).toISOString());
});

test('fromRow: 发布台账仍能从系统字段补回 updatedAt', () => {
  const o = DB._fromRow('jobPublishes', {
    objectId: 'p1', jobId: 'j1', status: '已完成',
    publishedAt: '2026-01-02T00:00:00.000Z', updatedAt: '2026-01-03T00:00:00.000Z'
  });
  assert.equal(o.updatedAt, Date.parse('2026-01-03T00:00:00.000Z'));
  assert.equal(o.publishedAt, Date.parse('2026-01-02T00:00:00.000Z'));
});

test('toRow: resume_files.uploadedAt 转 ISO（线上是 String，写毫秒会被判 schema mismatch）', () => {
  const row = DB._toRow('resumeFiles', { fileName: 'a.png', uploadedAt: 1700000000000 });
  assert.equal(row.uploadedAt, new Date(1700000000000).toISOString());
});

test('toRow: 只传旧字段名 owner 时仍能落到 ownerName（别名 + only 白名单）', () => {
  const row = DB._toRow('jobs', { title: 'A', owner: '张三' }, ['owner']);
  assert.equal(row.ownerName, '张三');
  assert.equal(row.title, undefined, 'other 字段不得顺手带出');
});

test('saveResumeFile: 候选人还是临时 id 时，原件挂到云端返回的真实 id', async () => {
  const saved = [];
  const Cloud = {
    status: () => 'online',
    CLASSES: { resumeFiles: 'ri_resume_files', candidates: 'ri_candidates' },
    saveRecord: (cls, id, fields) => { saved.push({ cls, id, fields }); return Promise.resolve('real_cand_1'); },
    run: (fn) => Promise.resolve(fn()),
    Parse: {
      Query: function () {
        this.equalTo = () => this; this.limit = () => this;
        this.first = () => Promise.resolve(null); this.find = () => Promise.resolve([]);
      }
    }
  };
  const win = loadIife('src/js/db.js', { Cloud });
  const W = win.DB;
  W.create('candidates', { id: 'cand_tmp1', name: '临时' });     /* 登记 pending 映射 */
  await W.saveResumeFile('cand_tmp1', { fileName: 'a.pdf', data: 'AA', sizeBytes: 1 });
  const row = saved.filter((s) => s.cls === 'ri_resume_files').pop();
  assert.equal(row.fields.candidateId, 'real_cand_1', '原件必须挂真实 id，否则详情页永远查不到');
});

/* ---------------- 录用审批 / 录用通知书（回执 revision 11） ---------------- */

test('toRow: 审批单日期字段转 ISO，createdAt 是系统字段不写', () => {
  const row = DB._toRow('approvals', {
    candidateId: 'c1', status: '已通过', decidedAt: Date.parse('2026-09-10T02:00:00Z'), createdAt: 1700000000000
  });
  assert.equal(row.decidedAt, '2026-09-10T02:00:00.000Z');
  assert.equal(row.createdAt, undefined, 'createdAt 由平台系统字段提供，写入会被拒');
  assert.equal(row.status, '已通过');
});

test('toRow: 审批单数值字段保持 Number，不转字符串', () => {
  const row = DB._toRow('approvals', { age: 28, round1Score: 88, baseSalary: 2600, probationSalary: 13043 });
  assert.equal(typeof row.age, 'number');
  assert.equal(typeof row.round1Score, 'number');
  assert.equal(typeof row.baseSalary, 'number');
  assert.equal(row.probationSalary, 13043);
});

test('fromRow: 审批单 decidedAt 回读成毫秒，便于界面格式化', () => {
  const o = DB._fromRow('approvals', {
    objectId: 'apr1', candidateName: '陈晨', decidedAt: '2026-09-10T02:00:00.000Z', age: 28
  });
  assert.equal(o.decidedAt, Date.parse('2026-09-10T02:00:00.000Z'));
  assert.equal(o.age, 28);
});

test('toRow/fromRow: offers.checklist 数组 ↔ JSON 字符串往返', () => {
  const list = [{ k: '身份证原件及复印件 5 份', done: true }, { k: '银行卡复印件', done: false }];
  const row = DB._toRow('offers', { candidateId: 'c1', checklist: list });
  assert.equal(typeof row.checklist, 'string');
  const back = DB._fromRow('offers', { objectId: 'o1', checklist: row.checklist });
  assert.equal(back.checklist.length, 2);
  assert.equal(back.checklist[0].done, true);
});

test('toRow: offers 通知书新字段都在白名单里（replyDeadline/onboardedAt 走 ISO）', () => {
  const row = DB._toRow('offers', {
    approvalId: 'apr1', mailTo: 'a@b.com', mailSubject: 'S', mailBody: 'B',
    replyDeadline: Date.parse('2026-09-20T00:00:00Z'),
    onboardedAt: Date.parse('2026-10-08T00:00:00Z'), operator: '王伟', onboardAt: 1700000000000
  });
  assert.equal(row.approvalId, 'apr1');
  assert.equal(row.mailTo, 'a@b.com');
  assert.equal(row.replyDeadline, '2026-09-20T00:00:00.000Z');
  assert.equal(row.onboardedAt, '2026-10-08T00:00:00.000Z');
  assert.equal(row.onboardAt, undefined, '幽灵字段 onboardAt 不存在，应被白名单丢弃');
});

test('scope(jobs): 岗位路由必须一并装载轻量候选人（否则「收到简历」恒为 0）', async () => {
  const calls = [];
  const origList = DB.list, origAgg = DB.aggregate;
  DB.list = (kind, opts) => {
    calls.push([kind, opts]);
    if (kind === 'jobs') return Promise.resolve([{ id: 'j1', title: '算法工程师' }]);
    if (kind === 'candidates') return Promise.resolve([{ id: 'c1', jobId: 'j1', stage: '简历筛选' }]);
    return Promise.resolve([]);
  };
  DB.aggregate = () => Promise.resolve({ total: 1 });
  try {
    const data = await DB.scope('jobs', {});
    assert.equal(data.jobs.length, 1);
    assert.equal((data.candidates || []).length, 1, 'jobs scope 未带回候选人');
    const candCall = calls.find((c) => c[0] === 'candidates');
    assert.ok(candCall, 'jobs scope 应查询 candidates');
    assert.ok(Array.isArray(candCall[1].select) && candCall[1].select.includes('jobId'),
      '只取轻量字段，且必须含 jobId（按岗位计数用）');
    assert.equal(candCall[1].limit, 300);
  } finally {
    DB.list = origList;
    DB.aggregate = origAgg;
  }
});

test('scope(sessions): 评价三来源合并去重（答题会话 / 轮次候选人 / AI 初筛）', async () => {
  const origList = DB.list, origCount = DB.count;
  const seen = [];
  DB.list = (kind, opts) => {
    const w = (opts && opts.where) || {};
    seen.push([kind, w]);
    if (kind === 'sessions') return Promise.resolve([{ id: 's1', candidateId: 'c1' }]);
    if (kind === 'rounds') return Promise.resolve([{ id: 'r1', candidateId: 'c2' }]);
    if (kind === 'reviews') {
      if (w.sessionId) return Promise.resolve([{ id: 'rv1', sessionId: 's1' }]);
      if (w.candidateId) {
        /* rv1 与按会话查到的那条重复；rv2 是 AI 初筛（sessionId 为空） */
        return Promise.resolve([{ id: 'rv1', sessionId: 's1' }, { id: 'rv2', sessionId: '' }]);
      }
    }
    return Promise.resolve([]);
  };
  DB.count = () => Promise.resolve(1);
  try {
    const data = await DB.scope('sessions', {});
    const ids = (data.reviews || []).map((r) => r.id).sort();
    /* vm 沙箱里的 Array 与测试文件不同源，按字符串比较 */
    assert.equal(ids.join(','), 'rv1,rv2', '同一行不得重复，AI 初筛行必须并入');
    const candQuery = seen.filter((x) => x[0] === 'reviews' && x[1].candidateId);
    assert.ok(candQuery.length, '必须按候选人再查一次评价，否则 AI 初筛取不到');
  } finally {
    DB.list = origList;
    DB.count = origCount;
  }
});
