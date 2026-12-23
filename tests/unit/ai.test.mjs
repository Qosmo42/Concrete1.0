import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { ROOT, memoryStorage, fakeEl } from './_env.mjs';

/* ai.js 是 ES module，测试里把 chat-sdk 的 import 换成桩、export 换成挂 window，其余原样执行 */
function loadAI() {
  const raw = fs.readFileSync(path.join(ROOT, 'src/js/ai.js'), 'utf8');
  const code = raw
    .replace(/^import[\s\S]*?from '\.\.\/lib\/chat-sdk\.js';/m,
      'var initChat=function(){},isChatReady=function(){return false},sendMessage=function(){return Promise.resolve({})},uploadAttachments=function(){return Promise.resolve([])},getSessionId=function(){return ""},clearSessionId=function(){};')
    .replace(/export default AI;/, 'window.__AI = AI;');
  const sandbox = {};
  sandbox.window = sandbox;
  sandbox.global = sandbox;
  sandbox.console = console;
  sandbox.setTimeout = setTimeout;
  sandbox.clearTimeout = clearTimeout;
  sandbox.Promise = Promise;
  sandbox.JSON = JSON;
  sandbox.Date = Date;
  sandbox.Math = Math;
  sandbox.localStorage = memoryStorage();
  sandbox.document = { querySelector: () => fakeEl(), querySelectorAll: () => [], getElementById: () => fakeEl(), body: fakeEl() };
  sandbox.addEventListener = () => {};
  sandbox.Cloud = { status: () => 'online', Parse: {}, run: () => Promise.resolve(), init: {} };
  sandbox.UI = { toast() {}, icon: () => '' };
  sandbox.DB = {};
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: 'src/js/ai.js' });
  SB = sandbox;
  return sandbox.__AI;
}

let SB = null;

const AI = loadAI();
const LS = SB.localStorage;
const NEW_REPORT = [
  '### **匹配度结论**',
  '**匹配度 76 分 · 推荐 · 置信度 中**',
  '一句话结论：后端经验扎实，但缺少大模型工程化落地证据。',
  '',
  '### 匹配度评分',
  '本岗位独立评分，与下方人才画像无关。',
  '| 评分项 | 权重 | 得分 | 依据（标签 + 依据） | 置信度 |',
  '| 硬性门槛 | 30% | 90 | 原文：「本科，6 年」 | 高 |',
  '| 必备技能覆盖 | 25% | 80 | 原文：「Python/FastAPI」 | 高 |',
  '| 场景相似度 | 20% | 70 | 推断：同行业 | 中 |',
  '| 职责层级匹配 | 15% | 75 | 原文：「负责模块」 | 中 |',
  '| 风险扣分 | 10% | 60 | 原文：「两段短期任职」 | 中 |',
  '',
  '### 人才画像',
  '与岗位无关，只评价候选人本身。',
  '| 维度 | 得分 | 画像依据（标签 + 依据） | 置信度 |',
  '| 专业功底 | 85 | 原文：「体系化方法」 | 高 |',
  '| 经历厚度 | 80 | 原文：「复杂平台」 | 中 |',
  '| 成果含金量 | 70 | 原文：「降本 30%」 | 中 |',
  '| 成长性 | 82 | 原文：「两年升两级」 | 中 |',
  '| 稳定与可信 | 60 | 原文：「两段短期」 | 中 |',
  '',
  '### 风险与缺口',
  '| 严重度 | 风险点 | 依据 | 验证动作 |',
  '| 高 | 缺大模型落地 | 原文：「未提及」 | 让其讲一次 RAG 上线经过 |',
  '| 中 | 任职周期偏短 | 原文：「两段 8 个月」 | 逐段确认离职原因 |',
  '',
  '### 加分项',
  '- 原文：「主导过数据平台迁移」',
  '',
  '### 下一步建议',
  '推进到复试，重点验证大模型工程化能力。'
].join('\n');

test('parseReport: 新骨架解析出匹配度/五维/分项/分级风险', () => {
  const r = AI.parseReport(NEW_REPORT);
  assert.equal(r.score, 76);
  assert.equal(r.tier, '推荐');
  assert.equal(r.dims.length, 5);
  assert.equal(r.dims[0].name, '专业功底');
  assert.equal(r.dims[0].score, 85);
  assert.equal(r.dims[0].level, '达标');
  assert.equal(r.items.length, 5);
  assert.equal(r.items[0].name, '硬性门槛');
  assert.equal(r.items[0].weight, 30);
  assert.equal(r.items[0].score, 90);
  assert.equal(r.riskItems.length, 2);
  assert.equal(r.riskItems[0].level, '高');
  assert.equal(r.talentScore, Math.round((85 + 80 + 70 + 82 + 60) / 5));
  assert.equal(r.eligible, false, '匹配度与画像都需 ≥80 才有资格');
});

test('parseReport: 匹配度写法容错（全角冒号、缺分隔符）', () => {
  const r = AI.parseReport('## 匹配度结论\n匹配度：81 分，强烈推荐\n\n## 人才画像\n| 维度 | 得分 | 依据 |\n| 专业功底 | 82 | 原文 |\n| 经历厚度 | 83 | 原文 |\n| 成长性 | 81 | 原文 |');
  assert.equal(r.score, 81);
  assert.equal(r.tier, '强烈推荐');
  assert.equal(r.dims.length, 3);
});

test('parseReport: 兼容旧骨架（匹配结论 + 维度评分带权重列）', () => {
  const legacy = ['## 匹配结论', '匹配度 63 分 · 推荐 · 置信度 中', '## 维度评分',
    '| 维度 | 权重 | 得分 | 证据 |', '| 硬性条件 | 20% | 90 | 原文 |', '| 专业技能 | 25% | 70 | 原文 |',
    '| 项目与业务复杂度 | 25% | 60 | 原文 |', '| 行业与业务理解 | 15% | 50 | 原文 |', '| 稳定性与成长曲线 | 15% | 80 | 原文 |'].join('\n');
  const r = AI.parseReport(legacy);
  assert.equal(r.score, 63);
  assert.equal(r.dims.length, 5);
  assert.equal(r.dims[0].score, 90, '权重列不能被当成得分');
});

test('parseReport: 空文本/乱文本不抛错，字段为空', () => {
  const r = AI.parseReport('随便一段没有结构的话');
  assert.equal(r.score, null);
  assert.equal(r.dims.length, 0);
  assert.equal(r.riskItems.length, 0);
  assert.equal(r.eligible, false);
});

test('jobGenPrompt: 覆盖字段清单/输出纪律/合规红线，并嵌入一句话需求', () => {
  const p = AI.jobGenPrompt('招一个做数据平台的后端，会 Python，3 年以上');
  ['title', 'dept', 'headcount', 'edu', 'years', 'skills', 'major', 'hireType', 'salary', 'team', 'jd']
    .forEach((k) => assert.ok(p.includes(k), '缺少字段 ' + k));
  assert.ok(p.includes('只输出一个 JSON'));
  assert.ok(p.includes('严禁编造'));
  assert.ok(p.includes('性别'));
  assert.ok(p.includes('招一个做数据平台的后端'));
});

test('人岗匹配提示词：口径无自相矛盾，且与代码资格线一致', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/js/ai.js'), 'utf8');
  assert.equal(src.includes('分数区间'), false, '评分口径不得允许区间分（与"只写整数"冲突）');
  assert.ok(src.includes('A 五维均值 ≥80 **且** B 加权 ≥80'), '资格线必须写明两套同时达标（代码判定同此）');
  assert.ok(src.includes('out.score >= 80 && out.talentScore'), '代码资格线应与提示词一致');
  assert.ok(src.includes('B 的等级只能写「待定」'), '硬门槛压等级不得压分数');
});

test('parseReport: 硬门槛压等级时资格线同步失效（不会同屏「待定」+「有资格」）', () => {
  const md = ['## 匹配度结论', '匹配度 88 分 · 待定 · 置信度 中', '## 匹配度评分',
    '| 评分项 | 权重 | 得分 | 依据 | 置信度 |', '| 硬性门槛 | 30% | 70 | 原文：「本科」 | 高 |',
    '## 人才画像', '| 维度 | 得分 | 依据 | 置信度 |', '| 专业功底 | 90 | 原文 | 高 |',
    '| 经历厚度 | 90 | 原文 | 高 |', '| 成果含金量 | 90 | 原文 | 高 |',
    '| 成长性 | 90 | 原文 | 高 |', '| 稳定与可信 | 90 | 原文 | 高 |'].join('\n');
  const r = AI.parseReport(md);
  assert.equal(r.score, 88);
  assert.equal(r.tier, '待定');
  assert.equal(r.eligible, false, '等级为待定时即使两套分都过 80 也无资格');
});

test('parseReport: 等级推荐且两套均 ≥80 才有资格', () => {
  const md = ['## 匹配度结论', '匹配度 88 分 · 推荐 · 置信度 中', '## 人才画像',
    '| 维度 | 得分 | 依据 |', '| 专业功底 | 90 | 原文 |', '| 经历厚度 | 90 | 原文 |',
    '| 成果含金量 | 90 | 原文 |'].join('\n');
  assert.equal(AI.parseReport(md).eligible, true);
});

test('人岗匹配提示词：风险项已改为 0-100 量纲，且锚点表禁止搬进输出', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/js/ai.js'), 'utf8');
  assert.equal(src.includes('风险扣分'), false, '不得保留 0-10 量纲的「风险扣分」行');
  assert.ok(src.includes('风险与稳定性｜10%'));
  assert.ok(src.includes('必须给 0-100 整数'));
  assert.ok(src.includes('禁止原样搬进输出'), '锚点表必须显式禁止出现在输出里');
  assert.ok(src.includes('等级：在「强烈推荐」「推荐」「待定」「不推荐」中只写一个'));
  assert.ok(src.includes('「硬性门槛」项得分 <80 即视为不达标'));
});


test('会话槽位：同一账号只保留一个键，换候选人 / 岗位不新建会话', () => {
  const S = AI._slot;
  S.write('sess-A');
  assert.equal(S.read(), 'sess-A');
  S.write('sess-B');
  assert.equal(S.read(), 'sess-B', '写入即覆盖同一个账号级槽位');
  assert.equal(S.key(), 'ri.ai.sess.user:', '键里只有 openId，不含候选人 / 岗位');
  const keys = [];
  for (let i = 0; i < LS.length; i++) keys.push(LS.key(i));
  assert.equal(keys.filter((k) => k.startsWith('ri.ai.sess.')).length, 1, '账号级槽位只能有一个');
});

test('会话槽位：旧版本「候选人+岗位」分槽键并入账号级槽位并删除', () => {
  const S = AI._slot;
  S.write(null);
  LS.setItem('ri.ai.sess::cand_1:job_1', 'sess-legacy');
  assert.equal(S.read(), 'sess-legacy', '首次读取应接管旧会话，而不是新建');
  assert.equal(LS.getItem('ri.ai.sess::cand_1:job_1'), null, '旧键应被删除，避免继续产生分槽');
  assert.equal(S.read(), 'sess-legacy');
});

test('会话槽位：黑名单里的失效会话不再返回', () => {
  const S = AI._slot;
  S.write(null);
  S.write('sess-dead');
  S.stale('sess-dead');
  assert.equal(S.read(), null, '失效 id 必须丢弃');
  assert.equal(LS.getItem(S.key()), null, '失效槽位应被抹掉');
});

test('会话轮次计数：随会话累计，重开会话清零', () => {
  const S = AI._slot;
  S.turnsReset();
  assert.equal(S.turns(), 0);
  LS.setItem('ri.ai.turns:', '7');
  assert.equal(S.turns(), 7);
  S.turnsReset();
  assert.equal(S.turns(), 0);
});

test('报告缓存：按候选人+岗位存取，换岗位互不干扰，可清空', () => {
  const S = AI._slot;
  S.saveReport('cand-r1', 'job-1', '## 匹配度结论\n匹配度 72 分', 1700000000000);
  const r = S.reportOf('cand-r1', 'job-1');
  assert.equal(r.text, '## 匹配度结论\n匹配度 72 分');
  assert.equal(r.at, 1700000000000);
  assert.equal(S.reportOf('cand-r1', 'job-2'), null, '不同岗位不得互相命中');
  S.clearReport('cand-r1', 'job-1');
  assert.equal(S.reportOf('cand-r1', 'job-1'), null);
});

test('报告缓存：空正文不落缓存，避免下次打开显示空白报告', () => {
  const S = AI._slot;
  S.clearReport('cand-r2', 'job-1');
  S.saveReport('cand-r2', 'job-1', '');
  assert.equal(S.reportOf('cand-r2', 'job-1'), null);
});

test('会话锁：同账号并发发问串行执行（无 Web Locks 时退回本窗口串行链）', async () => {
  const order = [];
  const S = AI._slot;
  const slow = async () => {
    order.push('a-start');
    await new Promise((r) => setTimeout(r, 20));
    order.push('a-end');
  };
  const fast = async () => { order.push('b-start'); order.push('b-end'); };
  await Promise.all([S.lock(slow), S.lock(fast)]);
  assert.deepEqual(order, ['a-start', 'a-end', 'b-start', 'b-end'], '第二轮必须等第一轮结束');
});

test('报告缓存有效性：简历或岗位更新后失效，未知更新时间按命中处理', () => {
  const S = AI._slot;
  const rep = { text: 'x', at: 2000 };
  assert.equal(S.reportFresh(rep, 0), true, '不知道更新时间时按命中');
  assert.equal(S.reportFresh(rep, 1999), true, '缓存晚于更新时间');
  assert.equal(S.reportFresh(rep, 2000), true, '同一时刻算命中');
  assert.equal(S.reportFresh(rep, 2001), false, '资料更新后必须重新分析');
  assert.equal(S.reportFresh(null, 0), false);
  assert.equal(S.reportFresh({ text: '', at: 2000 }, 0), false, '空正文不算缓存');
  assert.equal(S.reportFresh({ text: 'x' }, 0), false, '缺时间戳不算缓存');
});
