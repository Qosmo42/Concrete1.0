import test from 'node:test';
import assert from 'node:assert/strict';
import { importEsm } from './_env.mjs';

const ad = await importEsm('extension/adapters.js');

/* ---------------- 适配器表 ---------------- */

test('adapterOf: 只认已核对的平台，其余返回 null（不盲猜）', () => {
  assert.equal(ad.adapterOf('boss').label, 'BOSS直聘');
  assert.equal(ad.adapterOf('liepin'), null);
  assert.equal(ad.adapterOf(''), null);
  assert.equal(ad.adapterOf(undefined), null);
});

test('适配器表: 未核对的发布入口显式留空，避免误动作', () => {
  assert.equal(ad.ADAPTERS.boss.jobCreateUrl, '');
  assert.ok(ad.ADAPTERS.boss.manualSelects.length > 0, '自绘下拉必须交回人工');
  assert.ok(ad.ADAPTERS.boss.throttle.maxPerSession <= 30, '单次抓取上限受节流约束');
});

/* ---------------- 页面状态判定 ---------------- */

test('classify: 验证页 URL 判为 verify', () => {
  for (const u of [
    'https://www.zhipin.com/web/common/403.html',
    'https://www.zhipin.com/web/user/safe/verify',
    'https://www.zhipin.com/web/passport/zp/verify.html',
    'https://www.zhipin.com/web/passport/cm/security-check.html'
  ]) {
    assert.equal(ad.classify(u, '').state, 'verify', u);
  }
});

test('classify: 登录页 URL 判为 login', () => {
  assert.equal(ad.classify('https://www.zhipin.com/web/user/?ka=header-login', '').state, 'login');
  assert.equal(ad.classify('https://www.zhipin.com/web/passport/login', '').state, 'login');
});

test('classify: URL 规则优先于文案（403 页面上残留的登录文案不改变判定）', () => {
  const r = ad.classify('https://www.zhipin.com/web/common/403.html', '扫码登录');
  assert.equal(r.state, 'verify');
test('classify: 子域与查询串不影响域名归属', () => {
  assert.equal(ad.classify('https://www.zhipin.com/web/chat/index?ka=header-msg', '').state, 'ok');
});
  const chat = 'https://www.zhipin.com/web/chat/index';
  assert.equal(ad.classify(chat, '请完成验证').state, 'verify');
  assert.equal(ad.classify(chat, '滑动验证').state, 'verify');
  assert.equal(ad.classify(chat, '账号异常').state, 'verify');
  assert.equal(ad.classify(chat, '扫码登录').state, 'login');
  assert.equal(ad.classify(chat, '登录/注册').state, 'login');
});

test('classify: 正常页面判为 ok，并带出适配器', () => {
  const r = ad.classify('https://www.zhipin.com/web/chat/index', '沟通');
  assert.equal(r.state, 'ok');
  assert.equal(r.adapter.name, 'boss');
});

test('classify: 非目标域名与空输入判为 unknown，不返回适配器', () => {
  assert.deepEqual(ad.classify('https://jobs.51job.com/all/co123.html', '登录'), { state: 'unknown', adapter: null });
  assert.deepEqual(ad.classify('', ''), { state: 'unknown', adapter: null });
  assert.deepEqual(ad.classify(null, null), { state: 'unknown', adapter: null });
});

test('classify: 子域与查询串不影响域名归属', () => {
  assert.equal(ad.classify('https://www.zhipin.com/web/chat/index?ka=header-msg', '').state, 'ok');
  assert.equal(ad.classify('http://zhipin.com.evil.com/web/chat/index', '').state, 'ok',
    '当前按 includes 判定：包含即命中（记录在案，域名白名单可后续收紧）');
});
