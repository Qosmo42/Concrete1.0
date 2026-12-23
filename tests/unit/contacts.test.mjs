import test from 'node:test';
import assert from 'node:assert/strict';
import { loadIife, memoryStorage } from './_env.mjs';

/* 落款联系人：云端共享一份列表（不按登录用户切分），发录用通知书时选一位。
   · 列表优先级：云端 > 旧版本本机设置 ri.offer.cfg > 内置默认
   · 换联系人时正文只替换电话/邮箱/姓名与落款单位行，其它措辞一个字不动
   · 校验、默认位、排序都要有测试兜住，否则发出去的是正式文书
*/

function load(opts = {}) {
  const state = Object.assign({ contacts: [] }, opts.state || {});
  const calls = { add: [], update: [], remove: [] };
  const Store = {
    esc: (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
    get: () => state,
    addContact: (c) => { calls.add.push(c); const row = Object.assign({ id: 'ct_' + (state.contacts.length + 1) }, c); state.contacts.push(row); return row; },
    updateContact: (id, patch) => {
      calls.update.push([id, patch]);
      const t = state.contacts.find((x) => x.id === id);
      if (t) Object.assign(t, patch);
      return t;
    },
    removeContact: (id) => { calls.remove.push(id); state.contacts = state.contacts.filter((x) => x.id !== id); }
  };
  const UI = { toast: () => {}, modal: () => ({}), confirm: (o) => { o.onOk && o.onOk(); }, icon: () => '' };
  const AppAuth = {
    isHR: () => opts.isHR !== false,
    current: () => ({ u: '王伟', role: opts.isHR === false ? 'interviewer' : 'hr' })
  };
  const storage = opts.legacy === undefined ? memoryStorage() : opts.legacy;
  const win = loadIife('src/js/contacts.js', { Store, UI, AppAuth, localStorage: storage });
  return { C: win.OfferContacts, state, calls, Store };
}

const row = (o) => Object.assign({
  id: 'ct_1', name: '张老师', title: '人事办', phone: '000-0000-0000',
  email: 'hr@example.com', org: '示例研究院', isDefault: false, sortNo: 1
}, o);

test('norm: 去空白、缺落款单位补默认、默认位与序号转成规范类型', () => {
  const { C } = load();
  const n = C.norm({ name: '  张明 ', phone: ' 000-0000-0000 ', email: ' f@x.cn ', isDefault: 'yes', sortNo: '3' });
  assert.equal(n.name, '张明');
  assert.equal(n.phone, '000-0000-0000');
  assert.equal(n.email, 'f@x.cn');
  assert.equal(n.org, '示例研究院');
  assert.equal(n.isDefault, true);
  assert.equal(n.sortNo, 3);
});

test('list: 云端没有数据时给一位内置默认，永远不返回空数组', () => {
  const { C } = load();
  const rows = C.list();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, '张老师');
  assert.equal(rows[0]._virtual, true);
  assert.equal(C.saved(), false);
});

test('list: 旧版本本机设置（ri.offer.cfg）优先于内置，且标成未保存', () => {
  const storage = memoryStorage();
  storage.setItem('ri.offer.cfg', JSON.stringify({
    replyMail: 'h@x.cn', contact: '郝娟', phone: '18855114330', fromName: '示例研究院'
  }));
  const { C } = load({ legacy: storage });
  const rows = C.list();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, '郝娟');
  assert.equal(rows[0].email, 'h@x.cn');
  assert.equal(rows[0]._virtual, true);
});

test('list: 云端有数据时按 sortNo 升序，旧本机设置不再参与', () => {
  const storage = memoryStorage();
  storage.setItem('ri.offer.cfg', JSON.stringify({ contact: '郝娟', replyMail: 'h@x.cn' }));
  const { C } = load({
    legacy: storage,
    state: { contacts: [row({ id: 'ct_2', name: '王芳', sortNo: 2 }), row({ id: 'ct_1', name: '张老师', sortNo: 1 })] }
  });
  assert.deepEqual(C.list().map((x) => x.name), ['张老师', '王芳']);
  assert.equal(C.saved(), true);
});

test('pick: 指定 id 命中；没指定取默认那位；没有默认取第一位', () => {
  const { C } = load({
    state: {
      contacts: [row({ id: 'a', name: '甲', sortNo: 1 }), row({ id: 'b', name: '乙', sortNo: 2, isDefault: true })]
    }
  });
  assert.equal(C.pick('a').name, '甲');
  assert.equal(C.pick('').name, '乙');
  assert.equal(C.pick('不存在').name, '乙');

  const { C: C2 } = load({ state: { contacts: [row({ id: 'a', name: '甲', sortNo: 2 }), row({ id: 'b', name: '乙', sortNo: 1 })] } });
  assert.equal(C2.pick('').name, '乙', '没有默认标记时取排序第一位');
});

test('matchBody: 从通知书正文反认联系人（电话 > 邮箱 > 姓名）', () => {
  const { C } = load({
    state: {
      contacts: [
        row({ id: 'a', name: '甲', phone: '16600000001', email: 'a@x.cn', sortNo: 1 }),
        row({ id: 'b', name: '乙', phone: '16600000002', email: 'b@x.cn', sortNo: 2 })
      ]
    }
  });
  assert.equal(C.matchBody('……请向我院人事办垂询（乙，16600000002）。').name, '乙');
  assert.equal(C.matchBody('回传至邮箱（b@x.cn）').name, '乙');
  assert.equal(C.matchBody('垂询（甲，电话见附件）').name, '甲');
  assert.equal(C.matchBody('和谁都没关系的一段话'), null);
  assert.equal(C.matchBody(''), null);
});

test('retext: 换联系人只替换电话/邮箱/姓名与落款单位行，其余措辞不动', () => {
  const { C } = load();
  const body = [
    '录 用 通 知 书',
    '尊敬的 赵敏：',
    '并于 2026年9月14日 前将签字版回传至邮箱（a@x.cn），如有疑问，请向我院人事办垂询（甲，16600000001）。',
    '示例研究院',
    '2026年9月10日'
  ].join('\n');
  const out = C.retext(body, row({ id: 'a', name: '甲', phone: '16600000001', email: 'a@x.cn' }),
    row({ id: 'b', name: '乙', phone: '16600000002', email: 'b@x.cn', org: '人才发展中心' }));
  assert.ok(out.includes('回传至邮箱（b@x.cn）'));
  assert.ok(out.includes('垂询（乙，16600000002）'));
  assert.ok(out.includes('\n人才发展中心\n'));
  assert.ok(!out.includes('a@x.cn') && !out.includes('16600000001') && !out.includes('（甲，'));
  assert.ok(out.includes('尊敬的 赵敏：'), '候选人姓名不该被动到');
  assert.ok(out.includes('2026年9月14日'), '回传截止日期不该被动到');
});

test('retext: 同一位置换时正文一字不变', () => {
  const { C } = load();
  const one = row({ id: 'a' });
  const body = '垂询（张老师，000-0000-0000），回传至 hr@example.com';
  assert.equal(C.retext(body, one, one), body);
});

test('valid: 姓名/电话/邮箱必填，邮箱格式与电话位数要拦', () => {
  const { C } = load();
  assert.equal(C.valid(row({})), '');
  assert.equal(C.valid({}), '请填写联系人姓名');
  assert.equal(C.valid({ name: '甲', phone: '123' }), '联系电话至少 7 位数字');
  assert.equal(C.valid({ name: '甲', phone: '000-0000-0000' }), '请填写回传邮箱');
  assert.equal(C.valid({ name: '甲', phone: '000-0000-0000', email: '不是邮箱' }), '回传邮箱格式不对，请检查');
});

test('save: 新增自动排到末尾；设为默认时把其它人的默认标记撤掉', () => {
  const { C, state, calls } = load({
    state: { contacts: [row({ id: 'a', name: '甲', sortNo: 1, isDefault: true })] }
  });
  C.save({ name: '乙', phone: '16600000002', email: 'b@x.cn', isDefault: true });
  assert.equal(state.contacts.length, 2);
  assert.equal(state.contacts[1].sortNo, 2, '新的一条排在末尾');
  assert.equal(state.contacts[1].createdBy, '王伟');
  assert.equal(calls.update[0][0], 'a');
  assert.equal(calls.update[0][1].isDefault, false);

  C.save({ id: 'a', name: '甲改', phone: '16600000001', email: 'a@x.cn', isDefault: false });
  assert.equal(state.contacts[0].name, '甲改');
  assert.equal(state.contacts[0].isDefault, false);
});

test('move: 上下移动重排 sortNo，边界不越界', () => {
  const { C, state } = load({
    state: { contacts: [row({ id: 'a', name: '甲', sortNo: 1 }), row({ id: 'b', name: '乙', sortNo: 2 }), row({ id: 'c', name: '丙', sortNo: 3 })] }
  });
  assert.equal(C.move('c', -1), true);
  const order = state.contacts.slice().sort((x, y) => x.sortNo - y.sortNo).map((x) => x.id);
  assert.deepEqual(order, ['a', 'c', 'b']);
  assert.equal(state.contacts.find((x) => x.id === 'c').sortNo, 2);
  assert.equal(C.move('a', -1), false, '第一位不能再上移');
  assert.equal(C.move('b', 1), false, '最后一位不能再下移');
});

test('manage: 面试官（非 HR）打不开落款联系人维护', () => {
  let opened = 0;
  const Store = { esc: (s) => String(s), get: () => ({ contacts: [] }) };
  const UI = { toast: () => {}, modal: () => { opened++; return {}; }, confirm: () => ({}) };
  const AppAuth = { isHR: () => false, current: () => ({ u: '周涛', role: 'interviewer' }) };
  const win = loadIife('src/js/contacts.js', { Store, UI, AppAuth, localStorage: memoryStorage() });
  win.OfferContacts.manage(() => {});
  assert.equal(opened, 0);
});
