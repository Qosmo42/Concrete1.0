import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadIife, ROOT } from './_env.mjs';

const win = loadIife('src/js/pool.js', {
  Store: { esc: (s) => String(s == null ? '' : s), fmtDate: () => '2026-01-01', get: () => ({}) },
  UI: { icon: () => '<i></i>', toast() {} },
  AppAuth: { isHR: () => true, current: () => ({ u: 'admin' }) }
});
const card = win.HR._aiCard;

const RV = (over) => Object.assign({
  score: 72, talentScore: 81,
  dimensionScores: [
    { name: '专业功底', score: 88 },
    { name: '经历厚度', score: 60 },
    { name: '成果含金量', score: 59 }
  ]
}, over || {});

test('五维取值：只保留有分数的维度，最多 5 个', () => {
  /* vm 沙箱里的 Array 与测试文件不同源，用长度与内容断言 */
  assert.equal(card.dims(null).length, 0);
  assert.equal(card.dims({}).length, 0);
  assert.equal(card.dims(RV()).length, 3);
  assert.equal(card.dims({ dimensionScores: [{ name: 'x', score: null }, { name: 'y', score: 70 }] }).length, 1, '空分数的维度要丢掉');
  const many = { dimensionScores: [1, 2, 3, 4, 5, 6].map((n) => ({ name: 'd' + n, score: 50 + n })) };
  assert.equal(card.dims(many).length, 5);
});

test('五维横向条：行数=维度数，宽度按分数百分比，颜色按 80/60 分档', () => {
  const html = card.panel(RV());
  assert.equal((html.match(/class="d5-row"/g) || []).length, 3);
  assert.match(html, /<i class="ok" style="width:88%">/);
  assert.match(html, /<i class="warn" style="width:60%">/);
  assert.match(html, /<i class="bad" style="width:59%">/);
  assert.match(html, /class="dims5"/);
  /* 分数越界要夹到 0~100，否则进度条会溢出 */
  const clamp = card.panel({ dimensionScores: [{ name: '专业功底', score: 130 }, { name: '成长性', score: -5 }] });
  assert.match(clamp, /style="width:100%"/);
  assert.match(clamp, /style="width:0%"/);
});

test('五维横向条：标签压成两个字，全名留在 title 里', () => {
  assert.equal(card.short('专业功底'), '专业');
  assert.equal(card.short('经历厚度'), '经历');
  assert.equal(card.short('成果含金量'), '成果');
  assert.equal(card.short('成长性'), '成长');
  assert.equal(card.short('稳定与可信'), '稳定');
  assert.equal(card.short('硬性条件'), '硬性', '旧口径五维也要能压');
  const html = card.panel(RV());
  assert.match(html, /<span class="d5-k">专业<\/span>/);
  assert.match(html, /title="专业功底 88　经历厚度 60　成果含金量 59"/);
});

test('五维横向条：无维度时返回空串（卡片不占位、布局退回单列）', () => {
  assert.equal(card.panel(null), '');
  assert.equal(card.panel({ score: 70 }), '');
});

test('画像综合分：优先 talentScore，缺失时按五维均值取整，无维度返回 null', () => {
  assert.equal(card.avg(RV()), 81);
  assert.equal(card.avg({ dimensionScores: [{ name: 'a', score: 80 }, { name: 'b', score: 81 }] }), 81);
  assert.equal(card.avg({ dimensionScores: [{ name: 'a', score: 70 }, { name: 'b', score: 81 }] }), 76);
  assert.equal(card.avg(null), null);
  assert.equal(card.avg({ score: 70 }), null);
});

test('AI 标记：只显示综合评分（五维平均），人岗匹配分不进简历列表', () => {
  assert.match(card.tag(null), /未评分/);
  assert.match(card.tag(null), /tag gray/);
  const t = card.tag(RV());
  assert.match(t, /AI评分/);
  assert.match(t, /tag ai/);
  assert.match(t, /<b>81<\/b>/, '方块里的数字是综合评分（talentScore），不是匹配度 72');
  assert.equal(/72/.test(t), false, '简历列表不得出现人岗匹配分');
  assert.match(t, /综合评分/);
  /* 只有匹配度、没有五维的旧记录：列表不显示匹配度，按未评分处理 */
  assert.match(card.tag({ score: 72 }), /未评分/);
  assert.match(card.tag({ dimensionScores: [{ name: 'a', score: 80 }, { name: 'b', score: 81 }] }), /<b>81<\/b>/);
});

test('分数分档：80 及以上 ok，60-79 warn，60 以下 bad', () => {
  assert.equal(card.cls(80), 'ok');
  assert.equal(card.cls(79), 'warn');
  assert.equal(card.cls(60), 'warn');
  assert.equal(card.cls(59), 'bad');
});

/* 版式契约（源级断言）：标记必须紧跟姓名靠左排，右上整块留给五维条。
   之前是 .top 两端对齐，标记被推到右上、五维条只能塞右下角。 */
test('简历池卡片头部：阶段 → AI评分 → 锁定标记按序排在同一行容器里，五维条独立成右列', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/js/pool.js'), 'utf8');
  const top = src.slice(src.indexOf("'<div class=\"top\">"), src.indexOf("'<div class=\"meta\">"));
  assert.match(top, /class="ctags"/, '标记要收进同一个容器，不能各占两端');
  const iStage = top.indexOf('HR.stageTag(c.stage)');
  const iAi = top.indexOf('aiTagOf(rv)');
  const iLock = top.indexOf('global.Flow.badge(lock)');
  assert.ok(iStage >= 0 && iAi > iStage, '阶段标记在前，AI 评分紧随其后');
  assert.ok(iLock > iAi, '锁定标记排在最后');
  /* 五维条与姓名行同级（grid 第二列），不再塞在 foot 里 */
  assert.equal(/class="foot"[^]{0,80}dimPanel/.test(src), false, '五维条不得写在 foot 里');
  const css = fs.readFileSync(path.join(ROOT, 'src/css/app.css'), 'utf8');
  assert.match(css, /\.cand-card-i\.has-dims \.dims5\{grid-column:2;grid-row:1 \/ 4;align-self:start/,
    '五维条要占右列从首行起，右上不能留空');
  assert.match(css, /\.cand-card-i \.top\{[^}]*justify-content:flex-start/,
    '头部不能再用 space-between 把标记推到右边');
});
