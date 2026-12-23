import test from 'node:test';
import assert from 'node:assert/strict';
import { importEsm } from './_env.mjs';

const api = await importEsm('extension/boss-api.js');

/* ---------------- 返回码语义 ---------------- */

test('classifyCode: 已知返回码映射到信封语义', () => {
  assert.deepEqual(api.classifyCode(0), { kind: 'ok' });
  assert.equal(api.classifyCode(37).kind, 'auth');
  assert.equal(api.classifyCode(17).kind, 'param');
  assert.equal(api.classifyCode(19).kind, 'param');
  assert.equal(api.classifyCode(121).kind, 'risk');
  assert.equal(api.classifyCode(122).kind, 'risk');
  assert.equal(api.classifyCode(9).kind, 'rate');
});

test('classifyCode: 未知码归为 error，原因里带原码', () => {
  const r = api.classifyCode(500);
  assert.equal(r.kind, 'error');
  assert.ok(r.reason.includes('500'));
  assert.equal(api.classifyCode(undefined).kind, 'error');
});

test('classifyCode: 字符串数字同样识别（接口返回可能是字符串）', () => {
  assert.equal(api.classifyCode('0').kind, 'ok');
  assert.equal(api.classifyCode('122').kind, 'risk');
  assert.equal(api.classifyCode('9').kind, 'rate');
});

test('classifyCode: 风控与过期话术都指向人工处理', () => {
  assert.ok(api.classifyCode(121).reason.includes('安全验证'));
  assert.ok(api.classifyCode(37).reason.includes('会话过期'));
});

/* ---------------- 页面上下文脚本 ---------------- */

test('buildFetchScript: GET 带 query，方法/凭据/同源头齐全', () => {
  const s = api.buildFetchScript(api.BOSS_API.geekInfo, { query: { encryptGeekId: 'g1', a: 'b' } });
  assert.ok(s.includes('https://www.zhipin.com/wapi/zpjob/view/geek/info'));
  assert.ok(s.includes('?encryptGeekId=g1&a=b'));
  assert.ok(s.includes(`method: "GET"`));
  assert.ok(s.includes("credentials: 'include'"), '必须带页面 Cookie');
  assert.ok(s.includes('X-Requested-With'));
  assert.ok(!s.includes('body:'), 'GET 不应带 body');
  assert.ok(!s.includes('Content-Type'), 'GET 不应带 form 头');
});

test('buildFetchScript: POST 带表单体与 form 头', () => {
  const s = api.buildFetchScript(api.BOSS_API.jobOffline, { body: { jobId: 'j1' } });
  assert.ok(s.includes(`method: "POST"`));
  assert.ok(s.includes('application/x-www-form-urlencoded;charset=UTF-8'));
  assert.ok(s.includes('body: new URLSearchParams('));
  assert.ok(s.includes('j1'));
});

test('buildFetchScript: 无参时 query 为空、POST body 为 null', () => {
  assert.ok(api.buildFetchScript(api.BOSS_API.jobList).includes('"null"') === false);
  assert.ok(api.buildFetchScript(api.BOSS_API.jobOnline).includes('body: null'));
  assert.ok(api.buildFetchScript(api.BOSS_API.jobList).includes('""'));
});

test('buildFetchScript: 脚本能在当前运行时求值（语法有效）', async () => {
  const s = api.buildFetchScript(api.BOSS_API.jobList);
  assert.equal(typeof s, 'string');
  assert.doesNotThrow(() => new Function('return ' + s));
});

/* ---------------- 返回体字段兜底 ---------------- */

test('pickJobs: 逐一回退字段名，缺字段为空串', () => {
  const out = api.pickJobs({ jobList: [
    { encryptJobId: 'a', jobName: '后端', jobStatusDesc: '招聘中', salaryDesc: '20-30K', address: '南京' },
    { encryptJobID: 'b', jobTitle: '前端', status: 1 },
    { jobId: 'c', positionName: '算法' }
  ] });
  assert.equal(out[0].id, 'a');
  assert.equal(out[0].city, '南京');
  assert.equal(out[1].id, 'b');
  assert.equal(out[1].title, '前端');
  assert.equal(out[1].status, '1', '数字状态转字符串');
  assert.equal(out[2].title, '算法');
  assert.equal(out[2].salary, '');
});

test('pickJobs: 兼容数组直给、jobs/chattedJobList 别名与空返回', () => {
  assert.equal(api.pickJobs([{ jobId: 'x' }]).length, 1);
  assert.equal(api.pickJobs({ jobs: [{ jobId: 'y' }] })[0].id, 'y');
  assert.equal(api.pickJobs({ chattedJobList: [{ jobId: 'z' }] })[0].id, 'z');
  assert.deepEqual(api.pickJobs(null), []);
  assert.deepEqual(api.pickJobs({ jobList: null }), []);
});

test('pickGeeks: 逐一回退字段名并保留 securityId', () => {
  const out = api.pickGeeks({ friendList: [
    { encryptGeekId: 'g1', geekName: '张三', jobName: '后端', securityId: 's1', lastMsg: '你好' },
    { encryptFriendId: 'g2', friendName: '李四', expectPositionName: '前端' }
  ] });
  assert.equal(out[0].id, 'g1');
  assert.equal(out[0].securityId, 's1');
  assert.equal(out[1].id, 'g2');
  assert.equal(out[1].name, '李四');
  assert.equal(out[1].job, '前端');
});

test('pickGeeks: 兼容 geekList/list 别名与空返回', () => {
  assert.equal(api.pickGeeks({ geekList: [{ encryptGeekId: 'a' }] })[0].id, 'a');
  assert.equal(api.pickGeeks({ list: [{ encryptGeekId: 'b' }] })[0].id, 'b');
  assert.deepEqual(api.pickGeeks(null), []);
});

test('BOSS_API: 每个接口都有方法与大写路径', () => {
  for (const [name, spec] of Object.entries(api.BOSS_API)) {
    assert.ok(spec.method === 'GET' || spec.method === 'POST', name + ' 方法异常');
    assert.ok(spec.path.startsWith('/wapi/'), name + ' 路径异常');
  }
  assert.equal(api.BOSS_BASE, 'https://www.zhipin.com');
});
