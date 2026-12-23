/* 落款联系人：录用通知书落款处的那位人事联系人（姓名 / 职务 / 电话 / 回传邮箱 / 落款单位）
 *
 * 产品口径（与「收货地址」一个心思）：
 *   · 一份**共享**列表，不按登录用户切分 —— 谁维护都是同一份，存云端（ri_offer_contacts）；
 *   · 可以有多位，其中一位设为默认；发录用通知书时选一位，正文里的回传邮箱与
 *     「如有疑问，请向我院人事办垂询（某某，电话）」都取所选那一位；
 *   · 维护入口只对 HR/admin 渲染（AppAuth.isHR），面试官连录用与入职页都进不来。
 *
 * 不新增 offers 字段：正文快照（offers.mailBody）里已经写了联系人与回传邮箱，
 * 需要还原「这份通知书用的谁」时用 matchBody() 从正文反认，比多存一份字段更不容易飘。
 */
(function (global) {
  'use strict';

  var S = global.Store, U = global.UI;
  var C = global.OfferContacts = {};

  var LS_LEGACY = 'ri.offer.cfg';          /* 1.4.x 把联系人存在本机：只读一次做兜底/迁移，不再写 */
  var ORG = '示例研究院';
  var BUILTIN = { name: '张老师', title: '人事办', phone: '000-0000-0000', email: 'hr@example.com', org: ORG };

  function str(v) { return String(v == null ? '' : v).trim(); }
  function e(v) { return S.esc(v == null ? '' : String(v)); }
  function A() { return global.AppAuth; }
  function canEdit() { return !!(A() && A().isHR()); }
  function me() { var s = A() && A().current(); return s ? (s.u || s.username || '') : ''; }
  function rowsOf() { return ((S.get() || {}).contacts || []); }

  /* 行为统一：去空白、缺单位补「示例研究院」、默认标记与序号转成规范类型 */
  function norm(c) {
    var o = {
      id: str(c && c.id),
      name: str(c && c.name),
      title: str(c && c.title),
      phone: str(c && c.phone),
      email: str(c && c.email),
      org: str(c && c.org) || ORG,
      note: str(c && c.note),
      isDefault: !!(c && c.isDefault),
      sortNo: Number(c && c.sortNo) || 0
    };
    if (c && c.createdAt) o.createdAt = c.createdAt;
    return o;
  }
  C.norm = norm;

  function bySort(a, b) {
    var d = (a.sortNo || 0) - (b.sortNo || 0);
    if (d) return d;
    return (a.createdAt || 0) - (b.createdAt || 0);
  }

  /* 旧版本的本机设置：有就当成一条「未保存的联系人」，避免老用户升级后联系人被换掉 */
  C.legacy = function () {
    var raw = null;
    try { raw = global.localStorage && global.localStorage.getItem(LS_LEGACY); } catch (err) { return null; }
    if (!raw) return null;
    var o = null;
    try { o = JSON.parse(raw) || {}; } catch (err) { return null; }
    if (!str(o.contact) && !str(o.replyMail)) return null;
    var c = norm({
      name: str(o.contact) || BUILTIN.name,
      phone: str(o.phone) || BUILTIN.phone,
      email: str(o.replyMail) || BUILTIN.email,
      org: str(o.fromName) || ORG,
      isDefault: true, sortNo: 1
    });
    c._virtual = true;
    return c;
  };

  /* 列表：云端 > 旧本机设置 > 内置默认。永远至少有一条，调用方不用防空 */
  C.list = function () {
    var rows = rowsOf().map(norm);
    if (rows.length) return rows.sort(bySort);
    var lg = C.legacy();
    if (lg) return [lg];
    var d = norm(BUILTIN);
    d.isDefault = true; d.sortNo = 1; d._virtual = true;
    return [d];
  };

  C.saved = function () { return rowsOf().length > 0; };

  /* 按 id 取；id 为空或查不到时取默认那位（没有默认就取第一位） */
  C.pick = function (id) {
    var rows = C.list(), i;
    if (id) for (i = 0; i < rows.length; i++) if (rows[i].id === id) return rows[i];
    for (i = 0; i < rows.length; i++) if (rows[i].isDefault) return rows[i];
    return rows[0];
  };

  /* 从通知书正文认回联系人：电话 > 邮箱 > 姓名，命中即算 */
  C.matchBody = function (text) {
    var t = String(text == null ? '' : text);
    if (!t) return null;
    var rows = C.list(), i;
    for (i = 0; i < rows.length; i++) if (rows[i].phone && t.indexOf(rows[i].phone) !== -1) return rows[i];
    for (i = 0; i < rows.length; i++) if (rows[i].email && t.indexOf(rows[i].email) !== -1) return rows[i];
    for (i = 0; i < rows.length; i++) if (rows[i].name && t.indexOf(rows[i].name + '，') !== -1) return rows[i];
    return null;
  };

  /* 换联系人时把已手改过的正文里的三处值替换掉；
     整段落款单位（独占一行）也一起换，其余文案一个字不动。 */
  C.retext = function (body, from, to) {
    var t = String(body == null ? '' : body);
    if (!from || !to) return t;
    [['email'], ['phone'], ['name']].forEach(function (k) {
      var a = str(from[k[0]]), b = str(to[k[0]]);
      if (a && b && a !== b) t = t.split(a).join(b);
    });
    var oa = str(from.org), ob = str(to.org);
    if (oa && ob && oa !== ob) {
      t = t.split('\n').map(function (line) { return line.trim() === oa ? ob : line; }).join('\n');
    }
    return t;
  };

  /* 表单校验：返回空串表示通过，否则是给用户看的那句话 */
  C.valid = function (row) {
    var r = row || {};
    if (!str(r.name)) return '请填写联系人姓名';
    if (!str(r.phone)) return '请填写联系电话';
    if (str(r.phone).replace(/[^0-9]/g, '').length < 7) return '联系电话至少 7 位数字';
    if (!str(r.email)) return '请填写回传邮箱';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str(r.email))) return '回传邮箱格式不对，请检查';
    return '';
  };

  /* 只在 store 里还没装过联系人时拉一次（录用与入职页由 DB.scope 预装） */
  C.ensure = function (done) {
    var st = S.get();
    if (st && st.contacts && st.contacts.length) { done && done(C.list()); return; }
    if (!global.DB || !global.DB.list) { done && done(C.list()); return; }
    global.DB.list('offerContacts', { order: { key: 'sortNo', asc: true }, limit: 50 })
      .then(function (rows) { st.contacts = rows || []; done && done(C.list()); },
        function () { st.contacts = st.contacts || []; done && done(C.list()); });
  };

  /* ---------------- 写入 ---------------- */
  C.save = function (row) {
    var st = S.get();
    st.contacts = st.contacts || [];
    var r = norm(row);
    if (!r.sortNo) {
      r.sortNo = st.contacts.reduce(function (m, x) { return Math.max(m, Number(x.sortNo) || 0); }, 0) + 1;
    }
    if (r.isDefault) {
      st.contacts.forEach(function (x) {
        if (x.id !== row.id && x.isDefault) S.updateContact(x.id, { isDefault: false });
      });
    }
    r.createdBy = me();
    if (row.id) {
      delete r.id;
      S.updateContact(row.id, r);
      return r;
    }
    return S.addContact(r);
  };

  C.remove = function (id) {
    if (!id) return;
    S.removeContact(id);
  };

  C.setDefault = function (id) {
    var st = S.get();
    (st.contacts || []).forEach(function (x) {
      var want = x.id === id;
      if (!!x.isDefault !== want) S.updateContact(x.id, { isDefault: want });
    });
  };

  /* 上移/下移：重排 sortNo 后逐条落库，列表顺序就是通知书里的可选顺序 */
  C.move = function (id, dir) {
    var rows = C.list().filter(function (x) { return x.id; });
    var i = -1;
    rows.forEach(function (x, k) { if (x.id === id) i = k; });
    var j = i + (dir < 0 ? -1 : 1);
    if (i < 0 || j < 0 || j >= rows.length) return false;
    var t = rows[i]; rows[i] = rows[j]; rows[j] = t;
    rows.forEach(function (x, k) { if (Number(x.sortNo) !== k + 1) S.updateContact(x.id, { sortNo: k + 1 }); });
    return true;
  };

  /* ---------------- 维护界面（仅 HR/admin） ---------------- */
  function modalBody() {
    var host = global.document && global.document.getElementById('modal-host');
    if (!host) return null;
    var mask = host.lastElementChild;
    return mask && mask.querySelector ? mask.querySelector('.mb') : null;
  }

  function actOf(el, root) {
    var n = el;
    while (n && n !== root) {
      if (n.getAttribute && n.getAttribute('data-act')) return n;
      n = n.parentNode;
    }
    return null;
  }

  C.listHtml = function () {
    var rows = C.list();
    var out = '<div class="sub mb8">这份列表由人事统一维护，所有账号看到的都是同一份；发录用通知书时选其中一位，'
      + '正文里的回传邮箱与联系人电话就按所选那一位生成。</div>';
    if (!C.saved()) {
      out += '<div class="sub mb8" style="color:#b26a00">当前这几位还没保存到云端（来自旧版本的本机设置或内置默认值），'
        + '点「保存这一位」确认后即写入，之后所有账号共用这份列表。</div>';
    }
    out += '<table class="tb"><thead><tr><th>联系人</th><th>职务 / 部门</th><th>联系电话</th>'
      + '<th>回传邮箱</th><th>默认</th><th style="width:230px"></th></tr></thead><tbody>';
    out += rows.map(function (r, i) {
      return '<tr>'
        + '<td><b>' + e(r.name) + '</b>' + (r.note ? '<div class="sub">' + e(r.note) + '</div>' : '') + '</td>'
        + '<td class="sub">' + e(r.title || '—') + '</td>'
        + '<td class="mono sub">' + e(r.phone) + '</td>'
        + '<td class="sub">' + e(r.email) + '</td>'
        + '<td>' + (r.isDefault ? '<span class="tag ok">默认</span>' : '<span class="sub">—</span>') + '</td>'
        + '<td style="white-space:nowrap"><div class="flex" style="gap:6px">'
        + (r.id ? '<button class="btn sm" data-act="up" data-id="' + e(r.id) + '"' + (i === 0 ? ' disabled' : '') + '>↑</button>'
          + '<button class="btn sm" data-act="down" data-id="' + e(r.id) + '"' + (i === rows.length - 1 ? ' disabled' : '') + '>↓</button>' : '')
        + '<button class="btn sm" data-act="' + (r.id ? 'edit' : 'newfrom') + '" data-id="' + e(r.id) + '">' + (r.id ? '编辑' : '保存这一位') + '</button>'
        + (r.id && !r.isDefault ? '<button class="btn sm" data-act="def" data-id="' + e(r.id) + '">设为默认</button>' : '')
        + (r.id ? '<button class="btn sm danger" data-act="del" data-id="' + e(r.id) + '">删除</button>' : '')
        + '</div></td></tr>';
    }).join('');
    out += '</tbody></table>'
      + '<div class="flex mt12"><button class="btn primary" data-act="add">＋ 新增联系人</button></div>';
    return out;
  };

  /* 表单：prefill 为要编辑（或带出）的那一条；无 id 时保存即新增 */
  C.formHtml = function (prefill) {
    var r = prefill || {};
    var f = function (lab, inputId, val, ph) {
      return '<div class="field"><label>' + lab + '</label><input type="text" id="' + inputId
        + '" value="' + e(val) + '"' + (ph ? ' placeholder="' + e(ph) + '"' : '') + '></div>';
    };
    return '<div class="row">'
      + f('联系人姓名<span class="req">*</span>', 'oc-name', r.name)
      + f('职务 / 部门', 'oc-title', r.title, '如：人事办')
      + '</div>'
      + '<div class="row">'
      + f('联系电话<span class="req">*</span>', 'oc-phone', r.phone)
      + f('回传邮箱<span class="req">*</span>', 'oc-email', r.email, '候选人把签字版回传到这个邮箱')
      + '</div>'
      + '<div class="row">'
      + f('落款单位', 'oc-org', r.org || ORG, ORG)
      + f('排序', 'oc-order', r.sortNo || '', '数字越小越靠前')
      + '</div>'
      + f('备注', 'oc-note', r.note, '如：周一至周五 9:00-17:00')
      + '<label class="ap-check" style="margin-top:8px"><input type="checkbox" id="oc-def"' + (r.isDefault || !C.saved() ? ' checked' : '')
      + '><span>设为默认联系人（发通知书时默认选中这一位）</span></label>'
      + '<div class="flex mt12"><button class="btn primary" data-act="save">保存</button>'
      + '<button class="btn" data-act="back">返回列表</button></div>';
  };

  C.manage = function (done) {
    if (!canEdit()) { U.toast('只有 HR 可以维护落款联系人', 'warn'); return; }
    C.ensure(function () {
      var view = 'list', editId = '', prefill = {};
      U.modal({
        title: '落款联系人',
        wide: true,
        okText: '完成',
        cancelText: '关闭',
        html: '<div id="oc-body"></div>',
        onOk: function () { done && done(); }
      });
      var box = modalBody();
      if (!box) return;
      var host = box.querySelector('#oc-body');

      function render() {
        if (!host) return;
        host.innerHTML = view === 'form' ? C.formHtml(prefill) : C.listHtml();
      }
      function val(id) {
        var el = box.querySelector('#' + id);
        if (!el) return '';
        return el.type === 'checkbox' ? !!el.checked : String(el.value == null ? '' : el.value);
      }
      function save() {
        var row = {
          id: editId, name: val('oc-name'), title: val('oc-title'), phone: val('oc-phone'),
          email: val('oc-email'), org: val('oc-org'), note: val('oc-note'),
          isDefault: val('oc-def'), sortNo: Number(val('oc-order')) || 0
        };
        var bad = C.valid(row);
        if (bad) { U.toast(bad, 'warn'); return; }
        C.save(row);
        U.toast('落款联系人已保存', 'ok');
        view = 'list'; editId = '';
        render();
      }

      if (host && host.addEventListener) {
        host.addEventListener('click', function (ev) {
          var b = actOf(ev.target, host);
          if (!b) return;
          var act = b.getAttribute('data-act');
          var id = b.getAttribute('data-id') || '';
          if (act === 'add') { editId = ''; prefill = {}; view = 'form'; render(); }
          else if (act === 'newfrom') { editId = ''; prefill = C.pick(''); view = 'form'; render(); }
          else if (act === 'edit') { editId = id; prefill = C.pick(id); view = 'form'; render(); }
          else if (act === 'back') { view = 'list'; editId = ''; prefill = {}; render(); }
          else if (act === 'save') save();
          else if (act === 'def') { C.setDefault(id); render(); U.toast('已设为默认联系人', 'ok'); }
          else if (act === 'del') {
            U.confirm({
              title: '删除联系人',
              text: '删除后，已发出的通知书不受影响（正文是快照）；还没发出的草稿需要重新选一位。',
              okText: '删除',
              onOk: function () { C.remove(id); render(); U.toast('已删除', 'ok'); }
            });
          } else if (act === 'up') { C.move(id, -1); render(); }
          else if (act === 'down') { C.move(id, 1); render(); }
        });
      }
      render();
    });
  };

  C.canEdit = canEdit;
})(window);
