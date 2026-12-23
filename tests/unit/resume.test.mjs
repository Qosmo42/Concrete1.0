import test from 'node:test';
import assert from 'node:assert/strict';
import { loadIife } from './_env.mjs';

function loadResume() {
  const win = loadIife('src/js/resume.js');
  return win.Resume;
}

const R = loadResume();

/* PDF 抽出的文字顺序是乱的，姓名要靠「姓名：」「与电话邮箱相邻」「独立成行」等线索找，
   而且必须过「干扰词 + 姓氏表」两道闸门，否则会把『至今』『软件工程』当姓名。 */
test('parse: 自荐信里「硕士 + 姓名」能取到姓名', () => {
  const t = '王老师您好：\n 我是安徽大学计算机硕士郭伦芳，投递研发工程师岗位，附件为我的简历。';
  assert.equal(R.parse(t).name, '郭伦芳');
  const t2 = '尊敬的招聘负责人：\r\n您好！\r\n\r\n我是示例大学运筹学与控制论专业硕士研究生林晓明，冒昧投递贵院产品经理岗位。';
  assert.equal(R.parse(t2).name, '林晓明');
});

test('parse: 姓名行与电话/邮箱相邻时取到姓名', () => {
  const t = '教育背景\n实习经历\n项目经历\n2024.09-至今\n安徽建筑大学\n统计学 | 本科\n'
    + '出生年月：2001.03\n邮箱：mooner1550@163.com\n电话：18726642353\n杨雨薇\n应用统计 | 硕士';
  const p = R.parse(t);
  assert.equal(p.name, '杨雨薇');
  assert.equal(p.school, '安徽建筑大学');
});

test('parse: 显式「姓名：X」优先', () => {
  assert.equal(R.parse('姓名：李四\n手机：13900001111').name, '李四');
});

test('parse: 栏目名/学校专业/版式碎片不会被当成姓名', () => {
  const cases = [
    '个人信息\n教育背景\n工作经历\n项目经历\n技能特长',
    '安徽大学\n计算机科学与技术\n硕士',
    '截至今日\n总结一下\n软件工程专业\n性能调优',
    '您好，我对贵公司很感兴趣，希望获得面试机会。'
  ];
  cases.forEach((t) => assert.equal(R.parse(t).name, '', JSON.stringify(t)));
});

test('parse: 学校名不带上「我是/来自」等前缀', () => {
  assert.equal(R.parse('我是安徽大学计算机硕士郭伦芳').school, '安徽大学');
  assert.equal(R.parse('我是示例大学运筹学与控制论专业硕士研究生林晓明').school, '示例大学');
});

test('nameOk: 只接受「姓氏 + 名」形态的 2-4 个汉字', () => {
  assert.equal(R.nameOk('张伟'), '张伟');
  assert.equal(R.nameOk('欧阳娜娜'), '欧阳娜娜');
  assert.equal(R.nameOk('至今'), '');
  assert.equal(R.nameOk('软件工程'), '');
  assert.equal(R.nameOk('解决方案'), '');
  assert.equal(R.nameOk('卞诗雨的'), '');
  assert.equal(R.nameOk('杨雨薇9.7'), '杨雨薇');
});
