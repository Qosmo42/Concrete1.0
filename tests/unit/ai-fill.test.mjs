import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { ROOT, memoryStorage } from './_env.mjs';

/* ai.js 是 ES module：把 chat-sdk 的 import 换成桩、export 换成挂 window，
   再补一个最小的 Store stub，用来验证「回填初筛评价」的字段与覆盖语义。 */
const REPORT = [
  '## 匹配度结论',
  '匹配度 76 分 · 推荐 · 置信度 中',
  '一句话结论：后端经验扎实，但缺少大模型工程化落地证据。',
  '',
  '## 匹配度评分',
  '本岗位独立评分，与下方人才画像无关。',
  '| 评分项 | 权重 | 得分 | 依据（标签 + 依据） | 置信度 |',
  '| 硬性门槛 | 30% | 90 | 原文：「本科，6 年」 | 高 |',
  '| 必备技能覆盖 | 25% | 80 | 原文：「Python/FastAPI」 | 高 |',
  '| 场景相似度 | 20% | 70 | 推断：同行业 | 中 |',
  '| 职责层级匹配 | 15% | 75 | 原文：「负责模块」 | 中 |',
  '| 风险扣分 | 10% | 60 | 原文：「两段短期任职」 | 中 |',
  '',
  '## 人才画像',
  '与岗位无关，只评价候选人本身。',
  '| 维度 | 得分 | 画像依据（标签 + 依据） | 置信度 |',
  '| 专业功底 | 85 | 原文：「体系化方法」 | 高 |',
  '| 经历厚度 | 80 | 原文：「复杂平台」 | 中 |',
  '| 成果含金量 | 70 | 原文：「降本 30%」 | 中 |',
  '| 成长性 | 82 | 原文：「两年升两级」 | 中 |',
  '| 稳定与可信 | 60 | 原文：「两段短期」 | 中 |',
  '',
  '## 风险与缺口',
  '| 严重度 | 风险点 | 依据 | 验证动作 |',
  '| 高 | 缺大模型落地 | 原文：「未提及」 | 让其讲一次 RAG 上线经过 |',
  '| 中 | 任职周期偏短 | 原文：「两段 8 个月」 | 逐段确认离职原因 |',
  '',
  '## 加分项',
  '- 原文：「主导过数据平台迁移」',
  '',
  '## 下一步建议',
  '推进到复试，重点验证大模型工程化能力。'
].join('\n');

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
  sandbox.setTimeout = () => 0;          /* 缺字段兜底定时器不参与本用例 */
  sandbox.clearTimeout = () => {};
  sandbox.Promise = Promise;
  sandbox.JSON = JSON;
  sandbox.Date = Date;
  sandbox.Math = Math;
  sandbox.localStorage = memoryStorage();
  sandbox.Cloud = { status: () => 'online', Parse: {}, run: () => Promise.resolve(), init: {}, openId: () => 'oid' };
  sandbox.DB = {};
  const toasts = [];
  sandbox.UI = { toast: (m, k) => toasts.push({ m, k }), icon: () => '' };
  const calls = { add: [], update: [] };
  const reviews = [];
  sandbox.Store = {
    get: () => ({ reviews }),
    reviewByCandidate: (cid) => reviews.filter((r) => r.candidateId === cid && /AI/.test(r.reviewer || ''))[0] || null,
    addReview: (r) => { const rec = Object.assign({ id: 'rev_' + (calls.add.length + 1) }, r); reviews.unshift(rec); calls.add.push(rec); return rec; },
    updateReview: (id, patch) => {
      calls.update.push({ id, patch });
      const t = reviews.filter((x) => x.id === id)[0];
      if (!t) return null;
      Object.assign(t, patch);
      return t;
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox, { filename: 'src/js/ai.js' });
  return { AI: sandbox.__AI, calls, reviews, toasts };
}

const CAND = { id: 'cand_1' };
const JOB = { id: 'job_1', title: '后端工程师' };

test('回填初筛：写入 reviews 的字段与分支口径', () => {
  const { AI, calls, toasts } = loadAI();
  const rec = AI.fillReview(CAND, JOB, REPORT, null, { auto: true });
  assert.ok(rec, '报告能解析就要写库');
  assert.equal(calls.add.length, 1);
  const r = calls.add[0];
  assert.equal(r.candidateId, 'cand_1');
  assert.equal(r.jobId, 'job_1');
  assert.equal(r.score, 76, 'score 存人岗匹配度');
  assert.equal(r.talentScore, Math.round((85 + 80 + 70 + 82 + 60) / 5), 'talentScore 存五维均值');
  assert.equal(r.dimensionScores.length, 5);
  assert.equal(r.matchItems.length, 5);
  assert.equal(r.riskItems.length, 2);
  assert.equal(r.reviewer, 'AI 人岗匹配');
  assert.match(r.summary, /匹配度 76 \/ 综合 \d+/);
  assert.equal(toasts.length, 0, '自动回填不弹提示，避免打断分析');
});

test('回填初筛：同一候选人同一岗位重跑覆盖原记录，不再堆行', () => {
  const { AI, calls, reviews } = loadAI();
  AI.fillReview(CAND, JOB, REPORT, null, { auto: true });
  assert.equal(reviews.length, 1);
  const again = AI.fillReview(CAND, JOB, REPORT, null, { auto: true });
  assert.equal(calls.add.length, 1, '第二次不得新增记录');
  assert.equal(calls.update.length, 1);
  assert.equal(again.id, reviews[0].id);
});

test('回填初筛：换了岗位就是另一条评价，必须新增', () => {
  const { AI, calls } = loadAI();
  AI.fillReview(CAND, JOB, REPORT, null, { auto: true });
  AI.fillReview(CAND, { id: 'job_2', title: '算法工程师' }, REPORT, null, { auto: true });
  assert.equal(calls.add.length, 2, '不同岗位各自保留一条');
  assert.equal(calls.update.length, 0);
});

test('回填初筛：解析不出匹配分不写库，手动模式给提示', () => {
  const { AI, calls, toasts } = loadAI();
  assert.equal(AI.fillReview(CAND, JOB, '这里没有报告骨架', null, { auto: true }), null);
  assert.equal(calls.add.length, 0, '自动模式静默失败');
  assert.equal(toasts.length, 0);
  AI.fillReview(CAND, JOB, '这里没有报告骨架', null, {});
  assert.equal(toasts.length, 1, '手动点回填要告诉用户为什么没成');
  assert.equal(toasts[0].k, 'warn');
});

test('回填初筛：手动模式成功后有提示，并禁用按钮', () => {
  const { AI, toasts } = loadAI();
  const btn = { textContent: '回填初筛', disabled: false };
  AI.fillReview(CAND, JOB, REPORT, btn, {});
  assert.equal(btn.textContent, '已回填');
  assert.equal(btn.disabled, true);
  assert.equal(toasts.length, 1);
  assert.equal(toasts[0].k, 'ok');
  assert.match(toasts[0].m, /匹配度 76 分/);
});
