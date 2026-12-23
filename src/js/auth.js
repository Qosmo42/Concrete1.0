/* 后台二次鉴权：用户名 + 密码（SHA-256 加盐）落在云表 ri_app_users
 *
 * 为什么要在平台登录之后再锁一道：
 *   微应用本身只校验「是否已通过平台登录」，任何平台账号进来都是完整后台；
 *   这一层给出「谁能进后台、谁是管理员」的应用内口径（面试作答页不经过这里）。
 *
 * 表结构（需平台侧建表，字段名如下）：
 *   username    String  登录名（唯一）
 *   role        String  角色，格式「角色[@团队名]」
 *                       admin 管理员（最高权限） / hr 人力 / lead 团队负责人 / interviewer 面试官
 *                       历史值 user 一律按 interviewer 处理（旧账号迁移口径）
 *                       团队名只对 lead / interviewer 有意义，如 lead@数据研究中心
 *   pwdHash     String  sha256(salt + ':' + 密码) 的小写十六进制
 *   salt        String  每用户随机盐
 *   status      String  active | disabled
 *   lastLoginAt Number  最近登录毫秒时间戳
 *
 * 说明与边界：
 *   · 密码只以加盐 SHA-256 存储，前端不落地明文；哈希用纯 JS 实现，
 *     因为非 HTTPS 环境下 crypto.subtle 不可用（生产 https 也照此实现，口径统一）。
 *   · 本层是「应用内门禁」，不是服务端授权：云数据面的访问仍由平台 token + 表权限把守。
 */
(function (global) {
  'use strict';

  var TABLE = 'ri_app_users';
  var SESS_KEY = 'recruit:app-auth';
  var TTL = 12 * 3600 * 1000;      /* 登录态 12 小时 */

  /* ---------------- SHA-256（纯 JS，UTF-8 预处理） ---------------- */
  function rightRotate(v, a) { return (v >>> a) | (v << (32 - a)); }

  function sha256(str) {
    var maxWord = Math.pow(2, 32);
    var words = [], asciiBitLength = 0, result = '';
    var utf8 = unescape(encodeURIComponent(String(str)));
    /* 每次调用都重算初始常量：缓存会把上一轮的终值当成初值，哈希就错了 */
    var hash = [], k = [], primeCounter = 0;
    var isComposite = {};
    for (var candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (var i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (Math.pow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
      }
    }
    asciiBitLength = utf8.length * 8;      /* 位数按「补位前」的长度算 */
    utf8 += '\x80';
    while (utf8.length % 64 !== 56) utf8 += '\x00';
    for (i = 0; i < utf8.length; i++) {
      var j = utf8.charCodeAt(i);
      if (j >> 8) return '';                       /* 只接受 UTF-8 字节流 */
      words[i >> 2] |= j << (((3 - i) % 4) * 8);
    }
    words[words.length] = (asciiBitLength / maxWord) | 0;
    words[words.length] = asciiBitLength;

    for (var w = 0; w < words.length;) {
      var chunk = words.slice(w, (w += 16));
      var oldHash = hash;
      hash = hash.slice(0, 8);
      for (i = 0; i < 64; i++) {
        var w15 = chunk[i - 15], w2 = chunk[i - 2];
        var a = hash[0], e = hash[4];
        var temp1 = hash[7]
          + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25))
          + ((e & hash[5]) ^ ((~e) & hash[6]))
          + k[i]
          + (chunk[i] = i < 16 ? chunk[i] : (
            chunk[i - 16]
            + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3))
            + chunk[i - 7]
            + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))
          ) | 0);
        var temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22))
          + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash = [(temp1 + temp2) | 0].concat(hash);
        hash[4] = (hash[4] + temp1) | 0;
      }
      for (i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
    }
    for (i = 0; i < 8; i++) {
      for (j = 3; j + 1; j--) {
        var b = (hash[i] >> (j * 8)) & 255;
        result += (b < 16 ? '0' : '') + b.toString(16);
      }
    }
    return result;
  }

  function randHex(n) {
    var s = '';
    try {
      var a = new Uint8Array(n);
      (global.crypto || global.msCrypto).getRandomValues(a);
      for (var i = 0; i < n; i++) s += ('0' + a[i].toString(16)).slice(-2);
    } catch (e) {
      for (var j = 0; j < n; j++) s += ('0' + Math.floor(Math.random() * 256).toString(16)).slice(-2);
    }
    return s;
  }

  function hashPwd(plain, salt) { return sha256(String(salt || '') + ':' + String(plain || '')); }

  /* ---------------- 云表读写 ---------------- */
  function Parse() {
    var C = global.Cloud;
    return C && C.Parse;
  }

  function run(fn) {
    if (!global.Cloud || !global.Cloud.run) return Promise.reject(new Error('云端未就绪'));
    return global.Cloud.run(fn);
  }

  /* 角色串解析：'lead@数据组' → {role:'lead', team:'数据组'}
     历史值 'user' / 空 / 未知值一律按面试官处理，admin 保持最高权限。
     团队名放在同一个 role 字段里（用 @ 分隔），这样不用给云表加字段，
     已有账号行不需要任何迁移动作。 */
  function parseRole(raw) {
    var s = String(raw == null ? '' : raw).trim();
    var i = s.indexOf('@');
    var base = i === -1 ? s : s.slice(0, i).trim();
    var team = i === -1 ? '' : s.slice(i + 1).trim();
    if (base === 'admin') return { role: 'admin', team: '' };
    if (base === 'hr') return { role: 'hr', team: team };
    if (base === 'lead') return { role: 'lead', team: team };
    return { role: 'interviewer', team: team };
  }

  /* 存表用：admin 原样保留，hr / lead / interviewer 按角色 + 团队拼成 'lead@团队'。
     早期这里会把 admin 也归一成 interviewer，导致 admin 登录后 current().role 变面试官、
     账号管理整块不可用（login 用例抓到的就是这个）。 */
  function roleStr(role, team) {
    var r = String(role || '').trim();
    if (r === 'admin') return 'admin';
    if (r !== 'hr' && r !== 'lead' && r !== 'interviewer') r = 'interviewer';
    var t = String(team || '').trim();
    return (r === 'lead' || r === 'interviewer') && t ? r + '@' + t : r;
  }

  function mapRow(o) {
    function g(k) { try { return o.get(k); } catch (e) { return undefined; } }
    var raw = g('role');
    var pr = parseRole(raw);
    return {
      id: o.id,
      username: g('username') || '',
      role: pr.role,
      team: pr.team,
      roleRaw: String(raw == null ? '' : raw),
      pwdHash: g('pwdHash') || '',
      salt: g('salt') || '',
      status: g('status') || 'active',
      lastLoginAt: Number(g('lastLoginAt')) || 0,
      _obj: o
    };
  }

  function list() {
    var P = Parse();
    if (!P) return Promise.reject(new Error('云端未就绪'));
    return run(function () {
      var q = new P.Query(TABLE);
      q.limit(200);
      return q.find();
    }).then(function (rows) {
      return (rows || []).map(mapRow);
    });
  }

  /* 在云表里查重、建号；注册与管理员建号共用 */
  function createInTable(username, plain, role, team) {
    var P = Parse();
    if (!P) return Promise.reject(new Error('云端未就绪'));
    return findByName(username).then(function (exist) {
      if (exist) throw new Error('用户名已存在');
      var salt = randHex(16);
      var o = new (P.Object.extend(TABLE))();
      o.set('username', username);
      o.set('role', role === 'admin' ? 'admin' : roleStr(role, team));
      o.set('salt', salt);
      o.set('pwdHash', hashPwd(plain, salt));
      o.set('status', 'active');
      o.set('lastLoginAt', 0);
      return run(function () { return o.save(); }).then(function () { return mapRow(o); });
    });
  }

  function findByName(username) {
    return list().then(function (rows) {
      var want = String(username || '').trim().toLowerCase();
      for (var i = 0; i < rows.length; i++) {
        if (String(rows[i].username).trim().toLowerCase() === want) return rows[i];
      }
      return null;
    });
  }

  function createUser(username, plain, role, team) {
    var P = Parse();
    if (!P) return Promise.reject(new Error('云端未就绪'));
    var name = String(username || '').trim();
    if (!name) return Promise.reject(new Error('用户名不能为空'));
    if (String(plain || '').length < 6) return Promise.reject(new Error('密码至少 6 位'));
    if (role === 'lead' && !String(team || '').trim()) {
      return Promise.reject(new Error('团队负责人必须绑定团队'));
    }
    if (role === 'hr' && !isAdminRole()) {
      return Promise.reject(new Error('只有 admin 账号可以新增 HR 账号'));
    }
    return createInTable(name, plain, role, team);
  }

  function saveFields(row, fields) {
    if (!row || !row._obj) return Promise.reject(new Error('用户不存在'));
    Object.keys(fields || {}).forEach(function (k) { row._obj.set(k, fields[k]); });
    return run(function () { return row._obj.save(); }).then(function () { return mapRow(row._obj); });
  }

  /* ---------------- 登录态 ---------------- */
  function current() {
    try {
      var o = JSON.parse(localStorage.getItem(SESS_KEY) || 'null');
      if (!o || !o.u || !o.exp || o.exp < Date.now()) return null;
      /* 老会话里 role 还是 'user'：读出来统一归一化，避免旧登录态没有权限 */
      var pr = parseRole(o.roleRaw || o.role);
      return { u: o.u, role: pr.role, team: o.team || pr.team, exp: o.exp, at: o.at };
    } catch (e) { return null; }
  }

  function setSession(user) {
    var s = {
      u: user.username, role: user.role, team: user.team || '',
      roleRaw: roleStr(user.role, user.team),
      exp: Date.now() + TTL, at: Date.now()
    };
    try { localStorage.setItem(SESS_KEY, JSON.stringify(s)); } catch (e) { }
    return s;
  }

  function logout() {
    try { localStorage.removeItem(SESS_KEY); } catch (e) { }
  }

  function login(username, plain) {
    return findByName(username).then(function (row) {
      if (!row) throw new Error('用户名或密码错误');
      if (row.status === 'disabled') throw new Error('该账号已禁用，请联系管理员');
      if (hashPwd(plain, row.salt) !== row.pwdHash) throw new Error('用户名或密码错误');
      setSession(row);
      saveFields(row, { lastLoginAt: Date.now() }).catch(function () { });
      return row;
    });
  }

  /* 账号管理（用户管理）权限：只有 admin 拥有；业务权限不再按角色区分 */
  function isAdmin() {
    var s = current();
    return !!(s && s.role === 'admin');
  }

  /* 公开注册：任意访客凭用户名 + 密码口可注册，默认角色为面试官，注册后直接登录 */
  function register(username, plain, plain2) {
    var name = String(username || '').trim();
    if (!name) return Promise.reject(new Error('用户名不能为空'));
    if (String(plain || '').length < 6) return Promise.reject(new Error('密码至少 6 位'));
    if (plain2 !== undefined && String(plain) !== String(plain2)) {
      return Promise.reject(new Error('两次输入的密码不一致'));
    }
    return createInTable(name, plain, 'interviewer', '').then(function (row) {
      setSession(row);
      return row;
    });
  }

  /* admin 专属能力：账号管理（增删改、重置密码、改角色、启禁用） */
  function isAdminRole() {
    var s = current();
    return !!(s && s.role === 'admin');
  }

  /* ---------------- 权限矩阵 ----------------
   * 统一权限口径（不再按 interviewer / hr / lead 区分业务权限）：
   * · 管理员 admin 额外拥有「用户管理」权限（users）；
   * · 其余所有业务权限对全部登录账号开放，大家共享同一个岗位池与简历池，均可发布岗位。
   * 说明：这是应用内口径，云数据面仍由平台 token + 表权限把守。 */
  var ALL_ROLES = ['admin', 'hr', 'lead', 'interviewer'];
  var PERM = {
    users: ['admin'],
    'jobs.edit': ALL_ROLES,
    'jobs.view': ALL_ROLES,
    pool: ALL_ROLES,
    'pool.create': ALL_ROLES,
    'pool.delete': ALL_ROLES,
    'flow.start': ALL_ROLES,
    'flow.assign': ALL_ROLES,
    'flow.unlock': ALL_ROLES,
    offers: ALL_ROLES,
    analytics: ALL_ROLES,
    platforms: ALL_ROLES,
    poster: ALL_ROLES
  };

  function can(action) {
    var s = current();
    if (!s) return false;
    var allow = PERM[action];
    if (!allow) return true;
    return allow.indexOf(s.role) !== -1;
  }

  /* 业务权限不再区分角色：只要是已登录账号，业务侧一律放开 */
  function isHR() {
    return !!current();
  }

  function isLead() {
    return !!current();
  }

  function team() {
    var s = current();
    return s ? (s.team || '') : '';
  }

  var ROLE_LABEL = { admin: '管理员', hr: '普通账号', lead: '普通账号', interviewer: '普通账号' };
  function roleLabel(role) { return ROLE_LABEL[role] || ROLE_LABEL.interviewer; }

  function changePassword(oldPlain, newPlain) {
    var s = current();
    if (!s) return Promise.reject(new Error('请先登录'));
    if (String(newPlain || '').length < 6) return Promise.reject(new Error('新密码至少 6 位'));
    return findByName(s.u).then(function (row) {
      if (!row) throw new Error('当前账号不存在');
      if (hashPwd(oldPlain, row.salt) !== row.pwdHash) throw new Error('原密码不正确');
      var salt = randHex(16);
      return saveFields(row, { salt: salt, pwdHash: hashPwd(newPlain, salt) });
    });
  }

  function resetPassword(row, newPlain) {
    if (!isAdmin()) return Promise.reject(new Error('只有管理员可以重置密码'));
    if (String(newPlain || '').length < 6) return Promise.reject(new Error('密码至少 6 位'));
    var salt = randHex(16);
    return saveFields(row, { salt: salt, pwdHash: hashPwd(newPlain, salt) });
  }

  function setRole(row, role, team) {
    if (!isAdmin()) return Promise.reject(new Error('只有管理员可以改角色'));
    var s = current();
    if (s && row.username === s.u && role !== s.role) throw new Error('不能修改自己的角色');
    if (role === 'lead' && !String(team || '').trim()) throw new Error('团队负责人必须绑定团队');
    if ((row.role === 'hr' || role === 'hr') && !isAdminRole()) {
      throw new Error('只有 admin 账号可以授予或撤销 HR 角色');
    }
    return saveFields(row, { role: role === 'admin' ? 'admin' : roleStr(role, team) });
  }

  function setStatus(row, status) {
    if (!isAdmin()) return Promise.reject(new Error('只有管理员可以启用/禁用账号'));
    var s = current();
    if (s && row.username === s.u && status !== 'active') throw new Error('不能禁用当前登录的账号');
    return saveFields(row, { status: status === 'active' ? 'active' : 'disabled' });
  }

  function removeUser(row) {
    if (!isAdmin()) return Promise.reject(new Error('只有管理员可以删除账号'));
    if (!row || (!row._obj && !row.id)) return Promise.reject(new Error('用户不存在'));
    var s = current();
    if (s && row.username === s.u) throw new Error('不能删除当前登录的账号');
    if (row.role === 'hr' && !isAdminRole()) throw new Error('只有 admin 账号可以删除 HR 账号');
    return run(function () { return row._obj.destroy(); });
  }

  global.AppAuth = {
    sha256: sha256,
    hashPwd: hashPwd,
    list: list,
    find: findByName,
    createUser: createUser,
    register: register,
    login: login,
    logout: logout,
    current: current,
    isAdmin: isAdmin,
    isAdminRole: isAdminRole,
    isHR: isHR,
    isLead: isLead,
    team: team,
    can: can,
    roleLabel: roleLabel,
    parseRole: parseRole,
    roleStr: roleStr,
    changePassword: changePassword,
    resetPassword: resetPassword,
    setRole: setRole,
    setStatus: setStatus,
    removeUser: removeUser
  };
})(window);
