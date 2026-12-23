/* 后台登录 / 账号管理界面（依赖 auth.js 的 window.AppAuth） */
(function (global) {
  'use strict';
  var A = global.AppAuth;
  var U = global.UI, S = global.Store;

  function e(s) { return S.esc(s); }

  function card(inner, sub) {
    return '<div class="auth-gate"><div class="auth-card">'
      + '<div class="auth-h"><span class="mark">' + U.icon('briefcase') + '</span>'
      + '<div><b>招聘全流程 · 后台登录</b>'
      + '<div class="sub">' + e(sub || '请输入后台账号') + '</div></div></div>'
      + '<div class="auth-b">' + inner + '</div></div></div>';
  }

  /* ---------------- 登录 ---------------- */
  function renderLogin(mount, onOk) {
    mount.innerHTML = card('<div class="sub">正在读取账号表…</div>');
    A.list().then(function (rows) {
      if (!rows.length) renderInit(mount, onOk);
      else renderForm(mount, onOk);
    }).catch(function (err) {
      renderNoTable(mount, onOk, err);
    });
  }

  function renderForm(mount, onOk) {
    mount.innerHTML = card(
      '<div class="field"><label>用户名</label><input type="text" id="au-u" autocomplete="username" placeholder="后台账号"></div>'
      + '<div class="field"><label>密码</label><input type="password" id="au-p" autocomplete="current-password" placeholder="密码"></div>'
      + '<div class="auth-err" id="au-err"></div>'
      + '<button class="btn primary block" id="au-go">登录</button>'
      + '<div class="auth-tip">没有账号？<a href="javascript:void(0)" id="au-reg">点此注册</a>，只需用户名和密码。</div>'
    );
    var u = mount.querySelector('#au-u'), p = mount.querySelector('#au-p'), err = mount.querySelector('#au-err');
    function submit() {
      err.textContent = '';
      A.login(u.value, p.value).then(function () {
        U.toast('已登录', 'ok');
        onOk && onOk();
      }).catch(function (ex) {
        err.textContent = ex.message || '登录失败';
      });
    }
    mount.querySelector('#au-go').addEventListener('click', submit);
    p.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') submit(); });
    var reg = mount.querySelector('#au-reg');
    if (reg) reg.addEventListener('click', function () { renderRegister(mount, onOk, u.value); });
    u.focus();
  }

  /* 公开注册：任意访客只需填用户名 + 密码即可注册并登录，默认角色为面试官 */
  function renderRegister(mount, onOk, prefill) {
    mount.innerHTML = card(
      '<div class="auth-tip">注册新账号：只需用户名和密码，注册后自动登录（默认角色：普通账号）。</div>'
      + '<div class="field"><label>用户名</label><input type="text" id="au-ru" autocomplete="username" placeholder="如 zhangsan"></div>'
      + '<div class="field"><label>密码（≥6 位）</label><input type="password" id="au-rp" autocomplete="new-password"></div>'
      + '<div class="field"><label>确认密码</label><input type="password" id="au-rp2" autocomplete="new-password"></div>'
      + '<div class="auth-err" id="au-rerr"></div>'
      + '<button class="btn primary block" id="au-rgo">注册并登录</button>'
      + '<div class="auth-tip"><a href="javascript:void(0)" id="au-back">← 返回登录</a></div>',
      '注册新账号'
    );
    if (prefill) mount.querySelector('#au-ru').value = prefill;
    var err = mount.querySelector('#au-rerr');
    mount.querySelector('#au-rgo').addEventListener('click', function () {
      err.textContent = '';
      var name = mount.querySelector('#au-ru').value.trim();
      var p1 = mount.querySelector('#au-rp').value;
      var p2 = mount.querySelector('#au-rp2').value;
      if (!name) { err.textContent = '请填写用户名'; return; }
      if (p1.length < 6) { err.textContent = '密码至少 6 位'; return; }
      if (p1 !== p2) { err.textContent = '两次输入的密码不一致'; return; }
      A.register(name, p1, p2).then(function () {
        U.toast('注册成功，已登录', 'ok');
        onOk && onOk();
      }).catch(function (ex) {
        err.textContent = ex.message || '注册失败';
      });
    });
    mount.querySelector('#au-back').addEventListener('click', function () { renderForm(mount, onOk); });
    mount.querySelector('#au-ru').focus();
  }

  function renderInit(mount, onOk) {
    mount.innerHTML = card(
      '<div class="auth-tip">账号表还是空的：先创建**第一个管理员**账号（之后由它在「用户管理」里添加其他人）。</div>'
      + '<div class="field"><label>管理员用户名</label><input type="text" id="au-u" autocomplete="username" placeholder="如 admin"></div>'
      + '<div class="field"><label>密码（≥6 位）</label><input type="password" id="au-p" placeholder="设置密码"></div>'
      + '<div class="field"><label>确认密码</label><input type="password" id="au-p2" placeholder="再输一次"></div>'
      + '<div class="auth-err" id="au-err"></div>'
      + '<button class="btn primary block" id="au-go">创建并进入</button>'
    );
    var err = mount.querySelector('#au-err');
    mount.querySelector('#au-go').addEventListener('click', function () {
      err.textContent = '';
      var u = mount.querySelector('#au-u').value.trim();
      var p = mount.querySelector('#au-p').value;
      var p2 = mount.querySelector('#au-p2').value;
      if (!u) { err.textContent = '请填写用户名'; return; }
      if (p.length < 6) { err.textContent = '密码至少 6 位'; return; }
      if (p !== p2) { err.textContent = '两次输入的密码不一致'; return; }
      A.createUser(u, p, 'admin').then(function () {
        return A.login(u, p);
      }).then(function () {
        U.toast('管理员已创建', 'ok');
        onOk && onOk();
      }).catch(function (ex) {
        err.textContent = ex.message || '创建失败';
      });
    });
  }

  /* 账号表不可用：说清要建什么，不给本机兜底（账号只认云表） */
  function renderNoTable(mount, onOk, err) {
    mount.innerHTML = card(
      '<div class="auth-err">读取账号表失败：' + e((err && err.message) || '未知错误') + '</div>'
      + '<div class="auth-tip">请确认平台侧已建立云表 <b>ri_app_users</b>，字段：'
      + '<code>username</code> / <code>role</code> / <code>pwdHash</code> / <code>salt</code> / '
      + '<code>status</code> / <code>lastLoginAt</code>，权限档「仅创建者可读写」。</div>'
      + '<button class="btn block" id="au-retry">重试</button>'
    );
    mount.querySelector('#au-retry').addEventListener('click', function () {
      renderLogin(mount, onOk);
    });
  }

  /* ---------------- 修改自己的密码 ---------------- */
  function openPasswordDialog() {
    var s = A.current();
    if (!s) { U.toast('请先登录', 'warn'); return; }
    U.modal({
      title: '修改密码 · ' + s.u,
      html: '<div class="field"><label>原密码</label><input type="password" id="pw-old"></div>'
        + '<div class="field"><label>新密码（≥6 位）</label><input type="password" id="pw-new"></div>'
        + '<div class="field"><label>确认新密码</label><input type="password" id="pw-new2"></div>'
        + '<div class="auth-err" id="pw-err"></div>',
      okText: '保存',
      onOk: function () {
        var o = document.getElementById('pw-old'), n = document.getElementById('pw-new'), n2 = document.getElementById('pw-new2');
        if (!o || !n) return;
        var errEl = document.getElementById('pw-err');
        if (n.value.length < 6) { if (errEl) errEl.textContent = '新密码至少 6 位'; return; }
        if (n.value !== (n2 && n2.value)) { if (errEl) errEl.textContent = '两次输入不一致'; return; }
        A.changePassword(o.value, n.value).then(function () {
          U.toast('密码已更新', 'ok');
        }).catch(function (ex) {
          U.toast(ex.message || '修改失败', 'warn');
        });
      }
    });
  }

  /* ---------------- 用户管理（仅管理员） ----------------
   * 统一权限口径：所有登录账号的业务权限完全一致（共享同一岗位池与简历池）；
   * 管理员（admin）只额外拥有「用户管理」权限（新建/改角色/重置密码/启禁用）。 */
  function fmt(ts) {
    if (!ts) return '—';
    try { return new Date(ts).toLocaleString('zh-CN', { hour12: false }); } catch (e) { return '—'; }
  }

  function roleTag(x) {
    var cls = x.role === 'admin' ? 'warn' : 'gray';
    return '<span class="tag ' + cls + '">' + e(A.roleLabel(x.role)) + '</span>';
  }

  function renderUsers(mount) {
    if (!A.isAdmin()) {
      mount.innerHTML = '<div class="empty"><p>没有权限</p><div class="sub">仅管理员（admin）可管理账号</div></div>';
      return;
    }
    mount.innerHTML = '<div class="page-head"><div><h2>用户管理</h2>'
      + '<p>所有登录账号的业务权限完全一致，共享同一岗位池与简历池；管理员（admin）额外拥有用户管理权限（新建账号、改角色、重置密码、启禁用/删除）。</p></div>'
      + '<div class="flex"><button class="btn primary" id="u-add">' + U.icon('plus') + '新建账号</button></div></div>'
      + '<div class="card"><div class="card-b tight" id="u-list"><div class="sub">正在读取…</div></div></div>'
      + '<div class="card mt16" id="u-form" hidden><div class="card-h"><h3>新建账号</h3></div>'
      + '<div class="card-b">'
      + '<div class="row"><div class="field"><label>用户名</label><input type="text" id="u-new-name" placeholder="登录名"></div>'
      + '<div class="field"><label>角色</label><select id="u-new-role">'
      + '<option value="interviewer">普通账号（业务权限与所有人一致）</option>'
      + '<option value="admin">管理员（额外可管理账号）</option>'
      + '</select></div>'
      + '<div class="field"><label>初始密码（≥6 位）</label><input type="password" id="u-new-pwd"></div></div>'
      + '<div class="flex" style="justify-content:flex-end;gap:8px"><button class="btn" id="u-cancel">取消</button>'
      + '<button class="btn primary" id="u-create">创建</button></div>'
      + '</div></div>';

    var listBox = mount.querySelector('#u-list');
    var formBox = mount.querySelector('#u-form');
    var roleSel = mount.querySelector('#u-new-role');

    mount.querySelector('#u-add').addEventListener('click', function () { formBox.hidden = false; });
    mount.querySelector('#u-cancel').addEventListener('click', function () { formBox.hidden = true; });
    mount.querySelector('#u-create').addEventListener('click', function () {
      var n = mount.querySelector('#u-new-name').value.trim();
      var r = roleSel.value;
      var p = mount.querySelector('#u-new-pwd').value;
      A.createUser(n, p, r, '').then(function () {
        U.toast('已创建 ' + n, 'ok');
        formBox.hidden = true;
        mount.querySelector('#u-new-name').value = '';
        mount.querySelector('#u-new-pwd').value = '';
        return refresh();
      }).catch(function (ex) { U.toast(ex.message || '创建失败', 'warn'); });
    });

    function rowHtml(x) {
      var me = (A.current() || {}).u === x.username;
      return '<tr>'
        + '<td><b>' + e(x.username) + '</b>' + (me ? ' <span class="tag ok">当前</span>' : '') + '</td>'
        + '<td>' + roleTag(x) + '</td>'
        + '<td>' + (x.status === 'active' ? '<span class="tag ok">启用</span>' : '<span class="tag gray">禁用</span>') + '</td>'
        + '<td class="sub">' + fmt(x.lastLoginAt) + '</td>'
        + '<td style="white-space:nowrap">'
        + '<button class="btn sm" data-act="role" data-u="' + e(x.username) + '">改角色</button> '
        + '<button class="btn sm" data-act="status" data-u="' + e(x.username) + '">' + (x.status === 'active' ? '禁用' : '启用') + '</button> '
        + '<button class="btn sm" data-act="reset" data-u="' + e(x.username) + '">重置密码</button> '
        + (!me ? '<button class="btn sm danger" data-act="del" data-u="' + e(x.username) + '">删除</button>' : '')
        + '</td></tr>';
    }

    function openRoleDialog(row) {
      var curRole = row.role === 'admin' ? 'admin' : 'interviewer';
      var legacy = row.role !== 'admin' && row.role !== 'interviewer';
      U.modal({
        title: '角色 · ' + row.username,
        html: '<div class="field"><label>角色</label><select id="r-role">'
          + '<option value="interviewer"' + (curRole === 'interviewer' ? ' selected' : '') + '>普通账号（业务权限与所有人一致）</option>'
          + '<option value="admin"' + (curRole === 'admin' ? ' selected' : '') + '>管理员（额外可管理账号）</option>'
          + '</select></div>'
          + '<div class="sub">所有账号业务权限完全一致；管理员额外拥有用户管理权限。'
          + (legacy ? '保存后该账号角色统一显示为普通账号。' : '') + '</div>'
          + '<div class="auth-err" id="r-err"></div>',
        okText: '保存',
        onOk: function () {
          var r = (document.getElementById('r-role') || {}).value || 'interviewer';
          var errEl = document.getElementById('r-err');
          A.setRole(row, r, row.team || '').then(function () {
            U.toast('角色已更新', 'ok');
            refresh();
          }).catch(function (ex) {
            if (errEl) errEl.textContent = ex.message || '保存失败';
            else U.toast(ex.message || '保存失败', 'warn');
          });
        }
      });
    }

    function refresh() {
      return A.list().then(function (rows) {
        var order = { admin: 0, hr: 1, lead: 2, interviewer: 3 };
        rows.sort(function (a, b) {
          var d = (order[a.role] == null ? 9 : order[a.role]) - (order[b.role] == null ? 9 : order[b.role]);
          return d || a.username.localeCompare(b.username);
        });
        listBox.innerHTML = rows.length
          ? '<table class="tb"><thead><tr><th>用户名</th><th>角色</th><th>状态</th><th>最近登录</th><th></th></tr></thead><tbody>'
            + rows.map(rowHtml).join('') + '</tbody></table>'
          : '<div class="empty"><p>还没有账号</p><div class="sub">点右上角「新建账号」添加</div></div>';
        listBox.querySelectorAll('[data-act]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var name = btn.getAttribute('data-u');
            var act = btn.getAttribute('data-act');
            var row = rows.filter(function (x) { return x.username === name; })[0];
            if (!row) return;
            if (act === 'role') {
              openRoleDialog(row);
            } else if (act === 'status') {
              A.setStatus(row, row.status === 'active' ? 'disabled' : 'active')
                .then(function () { U.toast('状态已更新', 'ok'); refresh(); })
                .catch(function (ex) { U.toast(ex.message, 'warn'); });
            } else if (act === 'reset') {
              U.modal({
                title: '重置密码 · ' + name,
                html: '<div class="field"><label>新密码（≥6 位）</label><input type="password" id="rs-p"></div>'
                  + '<div class="auth-err" id="rs-err"></div>',
                okText: '保存',
                onOk: function () {
                  var v = document.getElementById('rs-p');
                  A.resetPassword(row, v ? v.value : '').then(function () {
                    U.toast('密码已重置', 'ok');
                  }).catch(function (ex) {
                    var el = document.getElementById('rs-err');
                    if (el) el.textContent = ex.message;
                    else U.toast(ex.message, 'warn');
                  });
                }
              });
            } else if (act === 'del') {
              U.confirm({
                title: '删除账号', text: '删除后该账号立即无法登录，确定吗？', okText: '删除',
                onOk: function () {
                  A.removeUser(row).then(function () { U.toast('已删除', 'ok'); refresh(); })
                    .catch(function (ex) { U.toast(ex.message, 'warn'); });
                }
              });
            }
          });
        });
      }).catch(function (ex) {
        listBox.innerHTML = '<div class="empty"><p>读取账号失败</p><div class="sub">' + e(ex.message || '') + '</div></div>';
      });
    }

    refresh();
  }

  global.AppAuthUI = {
    renderLogin: renderLogin,
    renderUsers: renderUsers,
    openPasswordDialog: openPasswordDialog
  };
})(window);
