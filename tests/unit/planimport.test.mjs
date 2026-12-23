import test from 'node:test';
import assert from 'node:assert/strict';
import { loadIife } from './_env.mjs';

/* 招聘计划导入：表头映射、CSV 解析、行→岗位转换（都是纯函数，不碰网络与 DOM） */
function load() {
  const win = loadIife('src/js/planimport.js', {
    UI: { icon: () => '', modal: () => ({ close() {} }), toast() {} },
    Store: { esc: (s) => String(s == null ? '' : s), importJobs: () => ({ added: 0, skipped: 0 }) }
  });
  return win.PlanImport;
}

test('planimport: 标准表头全部映射到岗位字段', () => {
  const PI = load();
  const rows = [
    ['岗位名称', '部门', '项目团队', '招聘人数', '学历要求', '工作年限', '专业范围', '技能关键词', '月薪范围', '招聘类型', '提报人', '岗位职责', '备注'],
    ['AI 工程师', '数据研究中心', 'AI 平台项目', '3', '硕士及以上', '2', '计算机、人工智能', 'Python、大模型；RAG', '14K-21K', '社招', '孙威蔚', '负责平台研发', '含博士需求']
  ];
  const res = PI.rowsToJobs(rows);
  assert.equal(res.ok, true);
  assert.equal(res.jobs.length, 1);
  const j = res.jobs[0];
  assert.equal(j.title, 'AI 工程师');
  assert.equal(j.dept, '数据研究中心');
  assert.equal(j.team, 'AI 平台项目');
  assert.equal(j.headcount, 3);
  assert.equal(j.edu, '硕士及以上');
  assert.equal(j.years, 2);
  assert.deepEqual(Array.from(j.skills), ['Python', '大模型', 'RAG']);
  assert.equal(j.salary, '14K-21K');
  assert.equal(j.hireType, '社招');
  assert.equal(j.ownerName, '孙威蔚');
  assert.equal(j.note, '含博士需求');
});

test('planimport: 表头同义词与括号/星号容错', () => {
  const PI = load();
  const rows = [
    ['招聘职位', '所属部门（必填）', '需求人数*', '经验要求', '技能要求'],
    ['数据分析师', '数据智能中心', '2', '3年以上', 'SQL / Python']
  ];
  const res = PI.rowsToJobs(rows);
  assert.equal(res.ok, true);
  assert.equal(res.jobs.length, 1);
  assert.equal(res.jobs[0].title, '数据分析师');
  assert.equal(res.jobs[0].dept, '数据智能中心');
  assert.equal(res.jobs[0].headcount, 2);
  assert.equal(res.jobs[0].years, 3);
  assert.deepEqual(Array.from(res.jobs[0].skills), ['SQL', 'Python']);
});

test('planimport: 表头不在第一行也能找到（前面有标题/说明行）', () => {
  const PI = load();
  const rows = [
    ['2026 年招聘计划统计'],
    [],
    ['岗位名称', '招聘人数'],
    ['算法工程师', '1']
  ];
  const res = PI.rowsToJobs(rows);
  assert.equal(res.ok, true);
  assert.equal(res.jobs[0].title, '算法工程师');
});

test('planimport: 缺「岗位名称」列时给出可操作的报错', () => {
  const PI = load();
  const res = PI.rowsToJobs([['部门', '人数'], ['数据智能中心', '2']]);
  assert.equal(res.ok, false);
  assert.equal(res.jobs.length, 0);
  assert.match(res.error, /岗位名称/);
});

test('planimport: 空标题行跳过、表内同名同部门去重计数', () => {
  const PI = load();
  const rows = [
    ['岗位名称', '部门'],
    ['后端工程师', '平台部'],
    ['', '平台部'],
    ['后端工程师', '平台部'],
    ['后端工程师', '研究院']
  ];
  const res = PI.rowsToJobs(rows);
  assert.equal(res.ok, true);
  assert.equal(res.jobs.length, 2);
  assert.equal(res.skipped, 1);
});

test('planimport: 只有表头没有数据时判为没东西可导入', () => {
  const PI = load();
  const res = PI.rowsToJobs([['岗位名称', '部门']]);
  assert.equal(res.ok, false);
  assert.match(res.error, /没有可导入/);
});

test('planimport: 缺列时用默认值兜底', () => {
  const PI = load();
  const res = PI.rowsToJobs([['岗位名称'], ['测试工程师']]);
  const j = res.jobs[0];
  assert.equal(j.headcount, 1);
  assert.equal(j.edu, '本科及以上');
  assert.equal(j.years, 0);
  assert.equal(j.team, '');
  assert.deepEqual(Array.from(j.skills), []);
});

test('planimport: CSV 解析支持引号内的逗号与换行', () => {
  const PI = load();
  const rows = PI.csvRows('岗位名称,部门,备注\n"后端, 平台",平台部,"第一行\n第二行"\n');
  assert.equal(rows.length, 2);
  assert.deepEqual(Array.from(rows[1]), ['后端, 平台', '平台部', '第一行\n第二行']);
  const res = PI.rowsToJobs(rows);
  assert.equal(res.jobs[0].title, '后端, 平台');
  assert.equal(res.jobs[0].note, '第一行\n第二行');
});
