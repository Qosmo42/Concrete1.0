import test from 'node:test';
import assert from 'node:assert/strict';
import { loadIife } from './_env.mjs';

/* 录用审批与录用通知书：
   · 审批表 19 列 / 5 签字位 / 4 条口径说明必须与模板一致（照抄 xlsx）
   · 通知书正文是「固定长文案 + 4 个占位符」，改动就是改正式文书，必须有测试兜住
   · 状态机：已通过 → 候选人推进到「录用」；已驳回 → 回「简历筛选」并留痕
*/

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function load(opts = {}) {
  const state = Object.assign({ approvals: [], rounds: [], candidates: [], jobs: [] }, opts.state || {});
  const calls = { create: [], update: [], remove: [], move: [] };
  const Store = {
    esc,
    get: () => state,
    jobById: opts.jobById || (() => ({ dept: '数据研究中心', team: '示例项目' })),
    candidateById: opts.candidateById || (() => null),
    moveStage: (...a) => calls.move.push(a),
    fmtDate: () => '2026-09-10',
    fmtDateTime: () => '2026-09-10 10:00'
  };
  const UI = {
    toast: () => {},
    icon: () => '',
    modal: (o) => { if (opts.autoModal) o.onOk && o.onOk(); },
    confirm: (o) => { if (opts.autoModal) o.onOk && o.onOk(); },
    docWrap: (title, body, landscape) => '<!doctype html><title>' + title + '</title>'
      + (landscape ? '<style>@page{size:A4 landscape}</style>' : '') + '<body>' + body + '</body>'
  };
  const DB = {
    list: (kind, q) => Promise.resolve(opts.listRows || []),
    create: (kind, o) => { calls.create.push([kind, o]); return Promise.resolve('apr_new'); },
    update: (kind, id, patch) => { calls.update.push([kind, id, patch]); return Promise.resolve(id); },
    remove: (kind, id) => { calls.remove.push([kind, id]); return Promise.resolve(id); }
  };
  const AppAuth = {
    isHR: () => opts.isHR !== false,
    isLead: () => opts.isLead === true,
    current: () => ({ u: '王伟', role: opts.isHR === false ? 'interviewer' : 'hr' })
  };
  const win = loadIife('src/js/approval.js', {
    Store, UI, DB, AppAuth,
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    document: { getElementById: (id) => (opts.inputs || {})[id] || null }
  });
  /* 通知书的模板与渲染在同一份代码里，一起放进本文件测；
     落款联系人走 contacts.js（这里给的是「云端为空 → 内置默认」那一位） */
  const winC = loadIife('src/js/contacts.js', {
    Store, UI, AppAuth,
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} }
  });
  const win2 = loadIife('src/js/offers.js', {
    Store, UI, AppAuth, OfferContacts: winC.OfferContacts,
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    document: { getElementById: (id) => (opts.inputs || {})[id] || null }
  });
  return { Approval: win.Approval, Offers: win2.Offers, calls, state };
}

const CAND = {
  id: 'c1', name: '陈晨', jobTitle: '后端开发工程师', jobId: 'j1',
  edu: '硕士', school: '示例大学', major: '计算机科学与技术', years: 3
};
const ROUNDS = [
  { roundNo: 1, result: '通过', score: 88, leadInterviewer: '张明', comment: '技术栈全面', createdAt: 1 },
  { roundNo: 2, result: '通过', score: 84, leadInterviewer: '李华', comment: '业务理解好', createdAt: 2 }
];

/* ---------------- 审批单字段映射 ---------------- */

test('审批单自动带出：部门/团队合成一格、两轮分数与评价汇总按模板格式', () => {
  const { Approval } = load({ jobById: () => ({ dept: '数据研究中心', team: '示例项目' }) });
  const d = Approval.draftOf(CAND, ROUNDS);
  assert.equal(d.deptTeam, '数据研究中心/示例项目');
  assert.equal(d.candidateName, '陈晨');
  assert.equal(d.eduTop, '硕士');
  assert.equal(d.schoolTop, '示例大学');
  assert.equal(d.majorTop, '计算机科学与技术');
  assert.equal(d.years, 3);
  assert.equal(d.round1Score, 88);
  assert.equal(d.round2Score, 84);
  const seg = d.evalSummary.split('\n');
  assert.equal(seg.length, 2);
  assert.equal(seg[0], '张明（一面通过）：技术栈全面');
  assert.equal(seg[1], '李华（二面通过）：业务理解好');
});

test('审批单只看本轮：回池重来的旧轮次不参与（上一次未通过之前的不算）', () => {
  const { Approval } = load();
  const rs = [
    { roundNo: 1, result: '未通过', score: 60, comment: '旧', createdAt: 1 },
    { roundNo: 1, result: '通过', score: 90, comment: '新一', createdAt: 10 },
    { roundNo: 2, result: '通过', score: 91, comment: '新二', createdAt: 11 },
    { roundNo: 3, result: '通过', score: 92, comment: '新三', createdAt: 12 }
  ];
  const d = Approval.draftOf(CAND, rs);
  assert.equal(d.round1Score, 90);
  assert.equal(d.round2Score, 91);
  assert.equal(d.round3Score, 92);
  assert.ok(!d.evalSummary.includes('旧'));
});

test('审批表单元格：心理测评两行、院校与专业分两行、缺分显示「—」', () => {
  const { Approval } = load();
  assert.equal(
    Approval.cellText({ psychoZone: '健康区', psychoLevel: '比较推荐' }, 'psychoCell', 0),
    '处于【健康区】\n测评推荐等级：比较推荐'
  );
  assert.equal(Approval.cellText({ schoolTop: '示例大学', majorTop: '机械设计' }, 'schoolTopCell', 0),
    '示例大学\n机械设计');
  assert.equal(Approval.cellText({}, 'round2Score', 0), '—');
  assert.equal(Approval.cellText({ round2Score: 84 }, 'round2Score', 0), '84');
  assert.equal(Approval.cellText({}, 'no', 4), '5');
  assert.equal(Approval.cellText({ gender: '男' }, 'gender', 0), '男');
});

/* ---------------- 模板结构 ---------------- */

test('审批表按模板渲染：18 列、5 个签字位、4 条口径说明、横向 A4', () => {
  const { Approval } = load();
  const html = Approval.sheet([Object.assign({ createdBy: '王伟' }, Approval.draftOf(CAND, ROUNDS))]);
  const th = html.match(/<th>/g) || [];
  assert.equal(th.length, 18, '18 列表头');
  ['招聘部门/团队', '最高学历院校及专业', '第一学历院校及专业', '笔试（≥80分）',
    '一面（≥80分）', '二面（≥80分）', '面试评价', '心理测评情况',
    '基本工资（元）', '试用期月度工资测算', '备注'].forEach((t) => {
    assert.ok(html.includes(t), '缺少列头：' + t);
  });
  assert.ok(html.includes('@page{size:A4 landscape}'), '审批表应是横向打印');
  ['制表/人才发展中心：', '招聘部门/团队：', '协管领导：', '分管院领导：', '执行院长：'].forEach((k) => {
    assert.ok(html.includes(k), '缺少签字位：' + k);
  });
  assert.ok(html.includes('王伟'), '签字位应带出制表人');
  ['1、面试流程：', '2、面试、笔试均采用百分制评价', '3、心理测试结果区间分为健康区', '4、入职定薪参照']
    .forEach((k) => assert.ok(html.includes(k), '缺少口径说明：' + k));
});

test('审批表一页多人：一行一人，序号按行递增', () => {
  const { Approval } = load();
  const a = Approval.draftOf(CAND, ROUNDS);
  const b = Object.assign({}, a, { candidateName: '赵敏' });
  const html = Approval.sheetBody([a, b]);
  const rows = html.match(/<tr>/g) || [];
  assert.equal(rows.length, 3, '表头 1 行 + 数据 2 行');
  assert.ok(html.includes('赵敏'));
});

/* ---------------- 保存与状态机 ---------------- */

test('审批单保存：同一候选人已有审批单时更新原记录，不新建（幂等）', async () => {
  const old = { id: 'apr_1', candidateId: 'c1', status: '待审批', createdAt: 1 };
  const { Approval, calls } = load({ listRows: [old] });
  const id = await Approval.save(CAND, { gender: '男' });
  assert.equal(id, 'apr_1');
  assert.equal(calls.create.length, 0, '不应新建第二条');
  assert.equal(calls.update.length, 1);
  assert.equal(calls.update[0][2].gender, '男');
  assert.equal(calls.update[0][2].candidateId, 'c1');
});

test('审批单保存：没有审批单时新建，状态为待审批并记录制表人', async () => {
  const { Approval, calls } = load({ listRows: [] });
  const id = await Approval.save(CAND, { gender: '女' });
  assert.equal(id, 'apr_new');
  assert.equal(calls.create.length, 1);
  const row = calls.create[0][1];
  assert.equal(row.status, '待审批');
  assert.equal(row.createdBy, '王伟');
  assert.equal(row.candidateName, '陈晨');
});

test('标记已通过：写 decidedBy/decidedAt，候选人推进到录用', async () => {
  const c = Object.assign({ stage: '面试中' }, CAND);
  const { Approval, calls } = load({ candidateById: () => c });
  await new Promise((resolve) => {
    Approval.decide({ id: 'apr_1', candidateId: 'c1', status: '待审批' }, '已通过', resolve);
  });
  const patch = calls.update[0][2];
  assert.equal(patch.status, '已通过');
  assert.equal(patch.decidedBy, '王伟');
  assert.ok(/^\d{4}-\d{2}-\d{2}T/.test(patch.decidedAt), 'decidedAt 必须是 ISO 字符串');
  assert.deepEqual(calls.move[0], ['c1', '待入职', '录用审批通过']);
});

test('标记已驳回：记录原因并回简历池（阶段回「待筛选」）', async () => {
  const c = Object.assign({ stage: '待入职' }, CAND);
  const { Approval, calls } = load({
    candidateById: () => c,
    autoModal: true,
    inputs: { 'ap-reason': { value: '编制冻结' } }
  });
  await new Promise((resolve) => {
    Approval.decide({ id: 'apr_1', candidateId: 'c1', status: '待审批' }, '已驳回', resolve);
  });
  const patch = calls.update[0][2];
  assert.equal(patch.status, '已驳回');
  assert.equal(patch.rejectReason, '编制冻结');
  assert.deepEqual(calls.move[0], ['c1', '待筛选', '录用审批驳回，退回简历池']);
});

test('面试官不能标记审批结论（只有 HR/admin 可操作）', () => {
  const { Approval, calls } = load({ isHR: false });
  Approval.decide({ id: 'apr_1', candidateId: 'c1' }, '已通过');
  assert.equal(calls.update.length, 0);
});

/* ---------------- 录用通知书模板 ---------------- */

test('通知书正文：模板固定文案 + 4 个占位符全部替换', () => {
  const { Offers } = load();
  const text = Offers.build({
    name: '赵敏', jobTitle: '技术支持',
    replyDeadline: new Date('2026-09-14T00:00:00').getTime(),
    signDate: new Date('2026-09-10T00:00:00').getTime()
  });
  assert.ok(text.includes('录 用 通 知 书'));
  assert.ok(text.includes('尊敬的 赵敏：'));
  assert.ok(text.includes('现拟录用您担任  技术支持  岗位'));
  assert.ok(text.includes('并于 2026年9月14日 前将签字版回传至邮箱'));
  assert.ok(text.includes('示例研究院\n2026年9月10日'), '落款日期没填上');
  /* 三个固定段落一个都不能少 */
  assert.ok(text.includes('入 职 欢 迎 信'));
  assert.ok(text.includes('入 职 须 知'));
  assert.ok(text.includes('党组织代码：000000000000'));
  assert.ok(text.includes('接收人：王芳'));
  assert.ok(text.includes('报到地址：示例市示例区示例路1号1号楼2层。'));
  assert.ok(text.includes('工资卡复印件'));
  assert.ok(!text.includes('{'), '还有未替换的占位符');
});

test('通知书缺姓名/岗位时留空位，不把 undefined 打到正式文书里', () => {
  const { Offers } = load();
  const text = Offers.build({});
  assert.ok(text.includes('尊敬的 ____：'));
  assert.ok(text.includes('担任  ____  岗位'));
  assert.ok(!/undefined|null|NaN/.test(text));
});

test('通知书打印版：三个标题各自成页', () => {
  const { Offers } = load();
  const html = Offers.docHtml({ candidateName: '赵敏' }, Offers.build({ name: '赵敏', jobTitle: '技术支持' }));
  assert.ok(html.includes('<h1>录 用 通 知 书</h1>'));
  assert.ok(html.includes('<h2>入 职 欢 迎 信</h2>'));
  assert.equal((html.match(/<h2>入 职 须 知<\/h2>/g) || []).length, 2);
  assert.equal((html.match(/doc-pg/g) || []).length, 3, '三个段落标题前分页');
});

test('入职材料清单：8 项材料 + 电子材料共 9 项，勾选状态可往返', () => {
  const { Offers } = load();
  assert.equal(Offers.CHECKS.length, 9);
  const fresh = Offers.checklistOf({});
  assert.equal(fresh.length, 9);
  assert.equal(fresh.every((x) => !x.done), true);
  const saved = Offers.checklistOf({ checklist: [{ k: 'A', done: true }, { k: 'B', done: false }] });
  assert.equal(saved.length, 2);
  assert.equal(saved[0].done, true);
});

test('通知书邮件主题带姓名与岗位', () => {
  const { Offers } = load();
  const s = Offers.subject({ name: '赵敏', jobTitle: '技术支持' });
  assert.ok(s.includes('赵敏'));
  assert.ok(s.includes('技术支持'));
  assert.ok(s.includes('录用通知书'));
});

/* ---------------- 权限与重新发起 ---------------- */

test('面试官看不到审批单与薪酬（只看到状态），团队负责人可以看', () => {
  const cand = Object.assign({ stage: '录用', createdAt: 1 }, CAND);
  const ap = { id: 'apr_1', candidateId: 'c1', status: '已通过', baseSalary: 2600, probationSalary: 13043, createdAt: 1 };
  const asInterviewer = load({ state: { approvals: [ap] }, isHR: false });
  const html1 = asInterviewer.Approval.panel(cand);
  assert.ok(!html1.includes('data-ap-view'), '面试官不该有查看审批表入口');
  assert.ok(!html1.includes('data-ap-dl'), '面试官不该能下载含薪酬的审批表');
  assert.ok(html1.includes('面试官只看流程状态'), '应提示只读原因');

  const asLead = load({ state: { approvals: [ap] }, isHR: false, isLead: true });
  const html2 = asLead.Approval.panel(cand);
  assert.ok(html2.includes('data-ap-view'), '团队负责人应能查看本团队审批表');
  assert.ok(!html2.includes('data-ap-pass'), '团队负责人不能标记审批结论');
});

test('驳回后重新提交：状态回到待审批，清掉上一轮的标记与原因', async () => {
  const old = { id: 'apr_1', candidateId: 'c1', status: '已驳回', createdAt: 1, decidedAt: 1700000000000, decidedBy: '王伟', rejectReason: '编制冻结' };
  const { Approval, calls } = load({ listRows: [old] });
  await Approval.save(CAND, { gender: '男' });
  const patch = calls.update[0][2];
  assert.equal(patch.status, '待审批');
  assert.equal(patch.decidedAt, null);
  assert.equal(patch.decidedBy, '');
  assert.equal(patch.rejectReason, '');
  assert.equal(calls.create.length, 0);
});
