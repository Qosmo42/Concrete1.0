import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { loadIife, memoryStorage } from './_env.mjs';

/* 最小 Parse 替身：只覆盖 auth.js 用到的 Query/Object/run 三件事，
 * 便于在无云环境下验证哈希、登录态与权限判定。 */
function fakeCloud(seed = []) {
  const store = [];
  let seq = 0;
  function makeObj(init = {}) {
    const attrs = Object.assign({}, init);
    const o = {
      id: init.__id || 'obj' + (++seq),
      get: (k) => attrs[k],
      set: (k, v) => { attrs[k] = v; },
      save: () => { if (!store.includes(o)) store.push(o); return Promise.resolve(o); },
      destroy: () => { const i = store.indexOf(o); if (i >= 0) store.splice(i, 1); return Promise.resolve(); }
    };
    return o;
  }
  seed.forEach((u) => makeObj(u).save());
  const Cloud = {
    Parse: {
      Query: function () { this.limit = () => this; this.find = () => Promise.resolve(store.slice()); },
      Object: { extend: () => function () { return makeObj(); } }
    },
    run: (fn) => Promise.resolve().then(fn)
  };
  return { Cloud, store, seed: (u) => makeObj(u).save() };
}

function boot(seed) {
  const storage = memoryStorage();
  const { Cloud, store } = fakeCloud(seed);
  /* unescape 是 sha256 内做 UTF-8 预处理用的宿主全局，vm 沙箱不自动提供 */
  const win = loadIife('src/js/auth.js', { Cloud, localStorage: storage, unescape: globalThis.unescape });
  return { A: win.AppAuth, store, storage };
}

/* ---------------- SHA-256 ---------------- */

test('sha256: 对齐 NIST/标准向量', () => {
  const { A } = boot();
  assert.equal(A.sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(A.sha256(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(A.sha256('The quick brown fox jumps over the lazy dog'), 'd7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592');
});

test('sha256: 跨块输入稳定，无状态残留（回归：常量缓存会把上一轮终值当初值）', () => {
  const { A } = boot();
  const long = 'a'.repeat(1000);
  const first = A.sha256(long);
  assert.equal(first.length, 64);
  assert.equal(A.sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(A.sha256(long), first, '同一实例连续调用必须稳定');
  assert.equal(A.sha256('abcd'), '88d4266fd4e6338d13b845fcf289579d209c897823b9217da3e161936f031589');
});

test('sha256: 中文与非 ASCII 按 UTF-8 字节计算（对齐 node:crypto）', () => {
  const { A } = boot();
  for (const s of ['招聘面试官', 'café', '🙂 表情', 'a'.repeat(70) + '中']) {
    assert.equal(A.sha256(s), createHash('sha256').update(s, 'utf8').digest('hex'), '不一致：' + s);
  }
});

/* ---------------- 口令哈希 ---------------- */

test('hashPwd: 同口令不同盐结果不同，且等于 sha256(salt:口令)', () => {
  const { A } = boot();
  const a = A.hashPwd('secret123', 'aaaa');
  const b = A.hashPwd('secret123', 'bbbb');
  assert.notEqual(a, b);
  assert.equal(a, A.sha256('aaaa:secret123'));
  assert.equal(A.hashPwd('secret123', 'aaaa'), a, '同输入必须稳定');
});

test('hashPwd: 空口令/空盐不抛错', () => {
  const { A } = boot();
  assert.equal(A.hashPwd('', ''), A.sha256(':'));
  assert.equal(A.hashPwd(undefined, undefined), A.sha256(':'));
});

const ADMIN = { username: 'admin', role: 'admin', salt: 's1', status: 'active' };

function adminSeed() {
  const { A, store, storage } = boot([ADMIN]);
  const pwdHash = A.hashPwd('admin123', 's1');
  store[0].set('pwdHash', pwdHash);
  return { A, store, storage };
}

test('login: 成功后写入 12 小时登录态并回写最近登录时间', async () => {
  const { A, store } = adminSeed();
  const row = await A.login('admin', 'admin123');
  assert.equal(row.username, 'admin');
  assert.equal(A.current().u, 'admin');
  assert.equal(A.current().role, 'admin');
  assert.ok(A.current().exp > Date.now());
  assert.ok(Number(store[0].get('lastLoginAt')) > 0);
  assert.ok(A.isAdmin());
});

test('login: 用户名大小写与首尾空白不敏感', async () => {
  const { A } = adminSeed();
  const row = await A.login('  ADMIN ', 'admin123');
  assert.equal(row.username, 'admin');
});

test('login: 三种失败路径分别给出可读原因', async () => {
  const { A, store } = adminSeed();
  await assert.rejects(() => A.login('nobody', 'admin123'), /用户名或密码错误/);
  await assert.rejects(() => A.login('admin', 'wrong'), /用户名或密码错误/);
  store[0].set('status', 'disabled');
  await assert.rejects(() => A.login('admin', 'admin123'), /已禁用/);
  assert.equal(A.current(), null, '失败不得写入登录态');
});

test('current: 过期或损坏的登录态一律视为未登录', async () => {
  const { A, storage } = adminSeed();
  await A.login('admin', 'admin123');
  storage.setItem('recruit:app-auth', JSON.stringify({ u: 'admin', role: 'admin', exp: Date.now() - 1 }));
  assert.equal(A.current(), null);
  storage.setItem('recruit:app-auth', '{not json');
  assert.equal(A.current(), null);
  storage.setItem('recruit:app-auth', JSON.stringify({ role: 'admin', exp: Date.now() + 1000 }));
  assert.equal(A.current(), null);
});

test('logout: 清空登录态', async () => {
  const { A } = adminSeed();
  await A.login('admin', 'admin123');
  A.logout();
  assert.equal(A.current(), null);
  assert.equal(A.isAdmin(), false);
});

/* ---------------- 账号管理 ---------------- */

test('createUser: 空用户名与短口令被拒', async () => {
  const { A } = adminSeed();
  await assert.rejects(() => A.createUser('   ', 'abcdef', 'user'), /用户名不能为空/);
  await assert.rejects(() => A.createUser('hr01', '12345', 'user'), /密码至少 6 位/);
});

test('createUser: 用户名重复被拒，落库的是加盐哈希而非明文', async () => {
  const { A, store } = adminSeed();
  await assert.rejects(() => A.createUser('admin', 'abcdef', 'user'), /用户名已存在/);
  await A.createUser('hr01', 'abcdef', 'user');
  const obj = store.find((o) => o.get('username') === 'hr01');
  assert.equal(obj.get('role'), 'interviewer', '历史角色 user 归一为 interviewer');
  assert.equal(obj.get('status'), 'active');
  assert.equal(obj.get('pwdHash'), A.hashPwd('abcdef', obj.get('salt')));
  assert.ok(!JSON.stringify(obj.get && obj.get('pwdHash')).includes('abcdef'));
  assert.equal(obj.get('salt').length, 32, '盐为 16 字节十六进制');
});

test('changePassword: 未登录/短口令/原密码错三种前置拦截', async () => {
  const { A } = adminSeed();
  await assert.rejects(() => A.changePassword('admin123', 'newpass1'), /请先登录/);
  await A.login('admin', 'admin123');
  await assert.rejects(() => A.changePassword('admin123', '123'), /新密码至少 6 位/);
  await assert.rejects(() => A.changePassword('wrong', 'newpass1'), /原密码不正确/);
  await A.changePassword('admin123', 'newpass1');
  A.logout();
  await assert.rejects(() => A.login('admin', 'admin123'), /用户名或密码错误/);
  assert.ok(await A.login('admin', 'newpass1'), '改密后新口令可用');
});

test('权限闸门: 非管理员不能重置口令/改角色/启停/删号', async () => {
  const { A, store } = adminSeed();
  await A.createUser('hr01', 'abcdef', 'user');
  const other = store.find((o) => o.get('username') === 'hr01');
  await A.login('hr01', 'abcdef');
  assert.equal(A.isAdmin(), false);
  await assert.rejects(() => A.resetPassword({ username: 'hr01' }, 'newpass1'), /只有管理员/);
  await assert.rejects(() => A.setRole({ username: 'hr01' }, 'admin'), /只有管理员/);
  await assert.rejects(() => A.setStatus({ username: 'hr01' }, 'disabled'), /只有管理员/);
  await assert.rejects(() => A.removeUser(other), /只有管理员/);
});

test('权限闸门: 管理员不能对自己降级/禁用/删除', async () => {
  const { A, store } = adminSeed();
  await A.login('admin', 'admin123');
  const self = store[0];
  assert.throws(() => A.setRole({ username: 'admin' }, 'user'), /不能修改自己的角色/);
  assert.throws(() => A.setStatus({ username: 'admin' }, 'disabled'), /不能禁用当前登录的账号/);
  assert.throws(() => A.removeUser({ username: 'admin', _obj: self }), /不能删除当前登录的账号/);
});

test('resetPassword: 管理员重置后旧口令失效、新口令可用', async () => {
  const { A, store } = adminSeed();
  await A.createUser('hr01', 'abcdef', 'user');
  const target = store.find((o) => o.get('username') === 'hr01');
  const row = { username: 'hr01', _obj: target };
  await A.login('admin', 'admin123');
  const oldSalt = target.get('salt');
  await A.resetPassword(row, 'reset123');
  assert.notEqual(target.get('salt'), oldSalt, '重置必须换盐');
  A.logout();
  await assert.rejects(() => A.login('hr01', 'abcdef'), /用户名或密码错误/);
  assert.ok(await A.login('hr01', 'reset123'));
});

test('removeUser: 有 _obj 才能删，删后列表不再返回', async () => {
  const { A, store } = adminSeed();
  await A.createUser('hr01', 'abcdef', 'user');
  await A.login('admin', 'admin123');
  await assert.rejects(() => A.removeUser({ username: 'hr01' }), /用户不存在/);
  const target = { username: 'hr01', _obj: store.find((o) => o.get('username') === 'hr01') };
  await A.removeUser(target);
  assert.equal((await A.list()).some((u) => u.username === 'hr01'), false);
});

test('list/find: 无云端时不抛同步异常，返回拒绝原因', async () => {
  const win = loadIife('src/js/auth.js', { localStorage: memoryStorage(), unescape: globalThis.unescape });
  await assert.rejects(() => win.AppAuth.list(), /云端未就绪/);
  await assert.rejects(() => win.AppAuth.createUser('a', 'abcdef', 'user'), /云端未就绪/);
});

test('mapRow: 角色/状态缺省有兜底', async () => {
  const { A } = boot([{ username: 'u1', salt: 's', pwdHash: 'h' }]);
  const rows = await A.list();
  assert.equal(rows[0].role, 'interviewer');
  assert.equal(rows[0].status, 'active');
  assert.equal(rows[0].lastLoginAt, 0);
});

test('removeUser: 空记录返回「用户不存在」而不是抛 TypeError', async () => {
  const { A } = adminSeed();
  await A.login('admin', 'admin123');
  await assert.rejects(() => A.removeUser(null), /用户不存在/);
  await assert.rejects(() => A.removeUser({ username: 'x' }), /用户不存在/);
});
