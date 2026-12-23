import test from 'node:test';
import assert from 'node:assert/strict';
import { loadIife } from './_env.mjs';

/* hr.js 是 classic IIFE：顶部只取 Store/UI，页面函数按需调用。
   这里注入最小桩，只验证筛选谓词与 AI 初筛卡这两段纯逻辑。 */
const win = loadIife('src/js/hr.js', {
  Store: {
    esc: (s) => String(s == null ? '' : s),
    fmtDate: (ts) => 'D' + ts,
    fmtDateTime: (ts) => 'T' + ts,
    get: () => ({ jobs: [], candidates: [], rounds: [], reviews: [] })
  },
  UI: { icon: () => '<i></i>', toast() {}, modal() {} },
  AppAuth: { isHR: () => true, current: () => ({ u: 'admin' }), can: () => true },
  App: { go() {} }
});
const HR = win.HR;
const match = HR._jobMatch;

const J = (over) => Object.assign({ id: 'j1', title: '算法工程师', dept: '数据智能中心', edu: '硕士及以上', skills: ['Python', 'LLM'] }, over);

test('岗位筛选：模式 all 全通过，has / none 按收到简历数分流', () => {
  const j1 = J({ id: 'j1' });
  const j2 = J({ id: 'j2', title: '产品经理' });
  const candN = { j1: 3 };
  assert.equal(match(j1, { mode: 'all' }, candN), true);
  assert.equal(match(j2, { mode: 'all' }, candN), true);
  assert.equal(match(j1, { mode: 'has' }, candN), true);
  assert.equal(match(j2, { mode: 'has' }, candN), false);
  assert.equal(match(j1, { mode: 'none' }, candN), false);
  assert.equal(match(j2, { mode: 'none' }, candN), true);
});

test('岗位筛选：candN 缺省或岗位不在其中按 0 处理，不抛错', () => {
  const j = J({ id: 'jx' });
  assert.equal(match(j, { mode: 'has' }, undefined), false);
  assert.equal(match(j, { mode: 'none' }, undefined), true);
});

test('岗位筛选：部门与学历是精确匹配，空串表示不限', () => {
  const j = J();
  assert.equal(match(j, { dept: '数据智能中心' }), true);
  assert.equal(match(j, { dept: '数据智能' }), false, '部门不得模糊命中');
  assert.equal(match(j, { dept: '' }), true);
  assert.equal(match(j, { edu: '硕士及以上' }), true);
  assert.equal(match(j, { edu: '本科及以上' }), false);
});

test('岗位筛选：关键词跨岗位名/部门/团队/提报人/专业/技能，忽略大小写与首尾空格', () => {
  const j = J({ team: '汽车数据空间项目', ownerName: '杨春鲜', major: '计算机相关' });
  assert.equal(match(j, { kw: '算法' }), true);
  assert.equal(match(j, { kw: '  数据智能  ' }), true);
  assert.equal(match(j, { kw: '汽车' }), true);
  assert.equal(match(j, { kw: '杨春鲜' }), true);
  assert.equal(match(j, { kw: '计算机' }), true);
  assert.equal(match(j, { kw: 'llm' }), true, '技能关键词大小写不敏感');
  assert.equal(match(j, { kw: '不存在的词' }), false);
  assert.equal(match(j, { kw: '   ' }), true, '纯空格视为无关键词');
});

test('岗位筛选：多个条件同时生效（模式 + 部门 + 关键词）', () => {
  const candN = { j1: 2 };
  const j = J({ id: 'j1' });
  assert.equal(match(j, { mode: 'has', dept: '数据智能中心', kw: '算法' }, candN), true);
  assert.equal(match(j, { mode: 'has', dept: '健康大数据中心', kw: '算法' }, candN), false);
  assert.equal(match(j, { mode: 'has', kw: '产品' }, candN), false);
});

/* ---------------- 面试记录详情：AI 初筛评估卡 ---------------- */

const aiRev = {
  score: 72, tier: '待定', talentScore: 81, reviewedAt: 1700000000000,
  summary: 'AI 初筛 · 待定 · 未达 80 分资格线',
  dimensionScores: [
    { name: '专业功底', score: 88, level: '达标' },
    { name: '经历厚度', score: 55, level: '不达标' }
  ],
  matchItems: [{ name: '硬性门槛', weight: 30, score: 90 }],
  riskItems: [{ level: '高', title: '缺 LLM 证据', evidence: '原文：「数据平台」', verify: '追问上线情况' }],
  strengths: ['数据平台从 0 到 1'],
  suggestion: '建议进入初试'
};

test('AI 初筛卡：没有记录时给出「尚未做」与去详情页的入口', () => {
  const html = HR._aiReview(null, 'cand-1');
  assert.match(html, /AI 问数 · 初筛评估/);
  assert.match(html, /尚未做/);
  assert.match(html, /data-go="#\/hr\/candidates\/cand-1"/);
  assert.equal(/ai-rev-kpi/.test(html), false, '无记录时不渲染 KPI 行（匹配度数字）');
});

test('AI 初筛卡：五维、匹配度评分项、风险三张表齐全，权重与等级按数据渲染', () => {
  const html = HR._aiReview(aiRev, 'cand-1');
  assert.match(html, /72<small>分 · 人岗匹配/);
  assert.match(html, /画像综合 <b class="mono">81/);
  assert.match(html, /人才画像 · 五维/);
  assert.match(html, /人岗匹配 · 评分项/);
  assert.match(html, /风险与验证动作/);
  assert.match(html, /30%/);
  assert.equal((html.match(/<table class="tb">/g) || []).length, 3);
  assert.match(html, /<span class="tag ok">达标<\/span>/);
  assert.match(html, /<span class="tag danger">不达标<\/span>/);
  assert.match(html, /<span class="tag danger">高<\/span>/);
});

test('AI 初筛卡：明细字段缺失时只渲染已有部分，不抛错', () => {
  const html = HR._aiReview({ score: 60 }, 'cand-2');
  assert.match(html, /60<small>分 · 人岗匹配/);
  assert.equal(/人才画像 · 五维/.test(html), false);
  assert.equal(/<table class="tb">/.test(html), false);
  assert.match(html, /cand-2/);
});
