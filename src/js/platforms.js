/* BOSS 直聘连接与简历同步（单平台收敛版）
 *
 * 只做三件事：
 *  1. 与浏览器扩展配对（绑定码）、看扩展在线/BOSS 登录状态；
 *  2. 简历流入：收件夹同步 / 平台搜索，任务状态机含「等待人工」接力；
 *  3. 只读展示在线职位，作为"发布结果"的人工核对面。
 *
 * 不做：多平台、自动发布（改为复制文案 + 打开页面 + 台账记录）。
 */
(function (global) {
  'use strict';

  var P = global.Platforms = {};
  var S = global.Store, U = global.UI;

  var BOSS = { name: 'boss', label: 'BOSS直聘' };
  var JOB_LIST_URL = 'https://www.zhipin.com/web/chat/job/list';
  var LOGIN_URL = 'https://www.zhipin.com/web/user/?ka=header-login';

  var ST = { QUEUED: '排队中', RUNNING: '运行中', WAITING: '等待人工', DONE: '已完成', FAILED: '失败' };
  var ST_ALIAS = { '待发布': ST.QUEUED, '发布中': ST.RUNNING, '已发布': ST.DONE, '已失败': ST.FAILED };
  var WAIT = [
    { key: 'login', label: '登录' },
    { key: 'slider', label: '滑块/人机验证' },
    { key: 'sms', label: '短信验证码' },
    { key: 'live', label: '活体/实名认证' },
    { key: 'risk', label: '风控拦截' },
    { key: 'other', label: '其他' }
  ];
  var WAIT_TIMEOUT = 30 * 60 * 1000;

  function e(s) { return S.esc(s == null ? '' : s); }
  function stOf(x) {
    var s = String((x && x.status) || ST.QUEUED);
    return ST_ALIAS[s] || s;
  }
  function waitLabel(k) {
    for (var i = 0; i < WAIT.length; i++) if (WAIT[i].key === k) return WAIT[i].label;
    return k || '需要人工处理';
  }
  function mins(ts) { return ts ? Math.max(0, Math.round((Date.now() - ts) / 60000)) : 0; }
  function extOnline() {
    return !!(global.RIBridge && global.RIBridge.isOnline && global.RIBridge.isOnline());
  }
  function statusTag(s) {
    var cls = s === ST.DONE ? 'ok' : (s === ST.WAITING || s === ST.FAILED) ? 'danger' : 'warn';
    if (s === ST.RUNNING) cls = '';
    return '<span class="tag ' + cls + '">' + e(s) + '</span>';
  }
  P.stOf = stOf;
  P.waitLabel = waitLabel;
  P.extOnline = extOnline;

  /* 只有一个 BOSS 绑定：取第一条 */
  function platform() {
    var list = (S.platforms ? S.platforms() : []) || [];
    for (var i = 0; i < list.length; i++) if (!list[i].name || list[i].name === 'boss') return list[i];
    return null;
  }
  P.platform = platform;

  function newToken() {
    var s = '', cs = 'ACDEFGHJKLMNPQRTUVWXY34679';
    for (var i = 0; i < 8; i++) s += cs[Math.floor(Math.random() * cs.length)];
    return s.slice(0, 4) + '-' + s.slice(4);
  }

  /* ---------------- 数据加载 ---------------- */
  function load() {
    var DB = global.DB || {};
    function safe(fn, dft) {
      try { return fn().then(function (r) { return r || dft; }, function () { return dft; }); }
      catch (err) { return Promise.resolve(dft); }
    }
    return Promise.all([
      safe(function () { return DB.list('platforms', { limit: 10 }); }, []),
      safe(function () { return DB.list('jobPublishes', { order: { key: 'updatedAt', asc: false }, limit: 50 }); }, []),
      safe(function () { return DB.list('resumeSyncs', { order: { key: 'createdAt', asc: false }, limit: 60 }); }, []),
      /* 入库弹窗要选岗位 */
      safe(function () { return DB.list('jobs', { order: { key: 'createdAt', asc: false }, limit: 200 }); }, [])
    ]).then(function (r) {
      var st = S.get();
      st.platforms = r[0] || [];
      st.jobPublishes = r[1] || [];
      st.resumeSyncs = r[2] || [];
      st.jobs = r[3] || [];
      return st;
    });
  }
  P.load = load;

  function page(mount) {
    mount.innerHTML = '<div class="empty" style="padding:56px 20px"><p>正在读取 BOSS 连接…</p></div>';
    load().then(function () { render(mount); }, function () { render(mount); });
  }
  P.page = page;

  var lastMount = null;

  function render(mount) {
    if (!mount) return;    /* 异步回调时页面可能已切走 */
    lastMount = mount;
    var pl = platform();
    var online = extOnline();
    var syncs = S.syncs ? S.syncs() : [];
    var pubs = S.publishes ? S.publishes() : [];
    var waiting = syncs.concat(pubs).filter(function (x) { return stOf(x) === ST.WAITING; });

    var token = pl && pl.extensionToken ? pl.extensionToken : '';
    var login = (pl && pl.loginState) || '未登录';

    var html = '<div class="page-head"><div>'
      + '<h2>简历接入</h2>'
      + '<p>浏览器扩展连着你的招聘账号：同步收件箱、搜简历、同步在线简历。卡在登录/验证时任务会挂起，你在浏览器里点完再回来继续。</p>'
      + '<button class="btn" id="pl-back">' + U.icon('chev') + '返回简历池</button>'
      + '<button class="btn" data-go="#/hr/candidates">' + U.icon('chev') + '返回简历池</button>'
      + '<button class="btn" id="pl-open-login">' + U.icon('inbox') + '打开 BOSS 登录</button>'
      + '<button class="btn primary" id="pl-bind">' + U.icon('check') + (token ? '重新配对' : '配对扩展') + '</button>'
      + '</div></div>'

      + (waiting.length
        ? '<div class="notice danger mb16">' + U.icon('warn')
          + '<div><b>' + waiting.length + ' 个任务卡在人工处理</b>'
          + '<div class="sub">' + waiting.slice(0, 3).map(function (x) {
            return e(waitLabel(x.waitReason)) + '（已等 ' + mins(x.waitingSince) + ' 分钟）';
          }).join('　·　') + '</div></div></div>'
        : '')

      /* 连接状态 */
      + '<div class="card mb16"><div class="card-h"><h3>1. 连接状态</h3>'
      + '<span class="hint">' + (online ? '扩展已连接' : '扩展未连接') + '</span></div><div class="card-b">'
      + '<div class="kv">'
      + '<div class="k">浏览器扩展</div><div class="v">'
      + (online ? '<span class="tag ok">在线</span>' : '<span class="tag warn">未连接</span>')
      + '<span class="sub">　装好扩展并完成配对后这里会显示在线</span></div>'
      + '<div class="k">BOSS 账号</div><div class="v">' + (login === '已登录'
        ? '<span class="tag ok">已登录</span>' : '<span class="tag warn">' + e(login) + '</span>')
      + (pl && pl.account ? '<span class="sub">　' + e(pl.account) + '</span>' : '') + '</div>'
      + '<div class="k">配对码</div><div class="v"><span class="mono">' + (token ? e(token) : '尚未生成')
      + '</span>' + (token ? '　<button class="btn sm" id="pl-copy-token">复制</button>' : '') + '</div>'
      + '<div class="k">最近检查</div><div class="v sub">' + (pl && pl.lastCheckAt ? S.fmtDateTime(pl.lastCheckAt) : '—') + '</div>'
      + '</div>'
      + '<div class="tip" style="margin-top:10px">首次使用：装扩展（仓库 <code>extension/</code> 目录，Chrome「加载已解压的扩展程序」）→ 点「配对扩展」生成配对码 → 在扩展弹窗里粘贴保存 → 点「打开 BOSS 登录」登录账号。</div>'
      + '</div></div>'

      /* 简历流入 */
      + '<div class="card mb16"><div class="card-h"><h3>2. 简历流入</h3>'
      + '<span class="hint">搜简历 / 同步收件夹</span></div><div class="card-b">'
      + '<div class="flex wrap" style="gap:8px">'
      + '<button class="btn primary" id="pl-search">' + U.icon('users') + '平台搜索简历</button>'
      + '<button class="btn" id="pl-sync">' + U.icon('dl') + '同步简历收件夹</button>'
      + '<button class="btn" id="pl-jobs">' + U.icon('briefcase') + '读取在线职位</button>'
      + '</div>'
      + '<div class="tip" style="margin-top:10px">搜索结果先落成任务（含姓名/链接/技能标签），确认后再入库到简历池；同步在线简历请在候选人详情页操作。</div>'
      + '</div></div>'

      /* 任务表 */
      + '<div class="card mb16"><div class="card-h"><h3>3. 同步 / 搜索任务</h3>'
      + '<span class="hint">' + syncs.length + ' 条</span></div><div class="card-b tight">'
      + (syncs.length ? syncTable(syncs) : '<div class="empty" style="padding:26px 16px"><p>还没有任务</p><div class="sub">点上面「平台搜索简历」或「同步简历收件夹」</div></div>')
      + '</div></div>'

      /* 在线职位（只读） */
      + '<div class="card mb16" id="pl-jobcard"><div class="card-h"><h3>4. 在线职位（只读）</h3>'
      + '<span class="hint" id="pl-jobtotal">—</span></div><div class="card-b tight" id="pl-jobs-body">'
      + '<div class="empty" style="padding:24px 16px"><p>点「读取在线职位」查看 BOSS 后台当前在线职位</p>'
      + '<div class="sub">发布仍在 BOSS 页面人工提交，这里只做核对</div></div>'
      + '</div></div>'

      /* 发布台账 */
      + '<div class="card"><div class="card-h"><h3>5. 发布台账</h3>'
      + '<span class="hint">' + pubs.length + ' 条</span></div><div class="card-b tight">'
      + (pubs.length ? pubTable(pubs)
        : '<div class="empty" style="padding:24px 16px"><p>还没有记录</p><div class="sub">在「招聘岗位」点「复制岗位文案」会自动记一条</div></div>')
      + '</div></div>';

    mount.innerHTML = html;

    /* ---- 连接区 ---- */
    mount.querySelector('#pl-back').addEventListener('click', function () { global.App.go('#/hr/candidates'); });
    mount.querySelector('#pl-bind').addEventListener('click', function () { bindDialog(mount); });
    var copyBtn = mount.querySelector('#pl-copy-token');
    if (copyBtn) copyBtn.addEventListener('click', function () {
      var t = token;
      if (!t) { U.toast('先生成配对码', 'warn'); return; }
      U.copy(t);
      if (global.RIBridge) global.RIBridge.bind(t);
    });
    mount.querySelector('#pl-open-login').addEventListener('click', function () {
      if (!online) { U.toast('扩展未连接：先装扩展并配对', 'warn'); return; }
      U.toast('正在打开 BOSS 登录页…');
      global.RIBridge.call('login', { platform: BOSS.name }, 60000).then(function (res) {
        if (res.ok) {
          S.updatePlatform(pl.id, { loginState: '已登录', lastCheckAt: Date.now(), lastSeenAt: Date.now() });
          U.toast('已登录', 'ok');
          render(mount);
          return;
        }
        if (res.code === 'NEED_HUMAN') {
          S.updatePlatform(pl.id, { loginState: '未登录', lastCheckAt: Date.now() });
          openHumanWindow({ id: pl.id, waitReason: res.reason, waitUrl: res.waitUrl }, 'platform');
          return;
        }
        U.toast(res.reason || '打开登录页失败', 'warn');
      });
    });

    /* ---- 简历流入 ---- */
    mount.querySelector('#pl-search').addEventListener('click', function () { openSync(mount, '搜索', function () { render(mount); }); });
    mount.querySelector('#pl-sync').addEventListener('click', function () { openSync(mount, '收件夹', function () { render(mount); }); });
    mount.querySelector('#pl-jobs').addEventListener('click', function () { loadJobs(mount); });

    /* ---- 任务行操作 ---- */
    Array.prototype.forEach.call(mount.querySelectorAll('[data-resume]'), function (b) {
      b.addEventListener('click', function () {
        requeueAndRun(b.getAttribute('data-resume'), '人工处理后继续');
        render(mount);
      });
    });
    Array.prototype.forEach.call(mount.querySelectorAll('[data-openwin]'), function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-openwin'), task = null;
        syncs.forEach(function (x) { if (x.id === id) task = x; });
        if (task) openHumanWindow(task, 'sync');
      });
    });
    Array.prototype.forEach.call(mount.querySelectorAll('[data-import]'), function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-import'), task = null;
        syncs.forEach(function (x) { if (x.id === id) task = x; });
        if (task) importTaskItems(mount, task);
      });
    });
    Array.prototype.forEach.call(mount.querySelectorAll('[data-requeue]'), function (b) {
      b.addEventListener('click', function () {
        requeueAndRun(b.getAttribute('data-requeue'), '重新排队');
        render(mount);
      });
    });
  }

  /* ---------------- 配对 ---------------- */
  function bindDialog(mount) {
    var pl = platform();
    var token = (pl && pl.extensionToken) || newToken();
    U.modal({
      title: '配对浏览器扩展',
      html: '<div class="field"><label>配对码</label>'
        + '<div class="flex" style="gap:8px"><input type="text" id="pl-token" readonly value="' + e(token) + '" class="mono">'
        + '<button class="btn" id="pl-regen" type="button">重新生成</button>'
        + '<button class="btn" id="pl-copy2" type="button">复制</button></div>'
        + '<div class="tip">在 Chrome 扩展弹窗里粘贴这个码保存即可；更换电脑时重新配对。</div></div>'
        + '<div class="field"><label>BOSS 账号（便于区分，不填密码）</label>'
        + '<input type="text" id="pl-acc" placeholder="如：138****8888 / 公司招聘号" value="' + e((pl && pl.account) || '') + '"></div>',
      okText: '保存',
      onOk: function () {
        var host = document.querySelector('#modal-host');
        var tk = (host.querySelector('#pl-token').value || '').trim();
        var acc = (host.querySelector('#pl-acc').value || '').trim();
        var patch = {
          name: BOSS.name, label: BOSS.label, connectMode: 'extension',
          extensionToken: tk, account: acc, lastCheckAt: Date.now()
        };
        if (pl) S.updatePlatform(pl.id, patch); else S.addPlatform(patch);
        if (global.RIBridge) global.RIBridge.bind(tk);
        U.toast('已保存配对信息', 'ok');
        render(mount);
      }
    });
    var regen = document.querySelector('#modal-host #pl-regen');
    if (regen) regen.addEventListener('click', function () {
      document.querySelector('#modal-host #pl-token').value = newToken();
    });
    var cp = document.querySelector('#modal-host #pl-copy2');
    if (cp) cp.addEventListener('click', function () {
      U.copy(document.querySelector('#modal-host #pl-token').value);
    });
  }
  P.bindDialog = bindDialog;

  /* ---------------- 任务表 ---------------- */
  function syncTable(list) {
    return '<table class="tb"><thead><tr><th>类型</th><th>关键词</th><th>状态</th><th>卡在哪</th><th>已等</th><th class="num">命中/入库</th><th></th></tr></thead><tbody>'
      + list.map(function (x) {
        var st = stOf(x);
        var timeout = st === ST.WAITING && x.waitingSince && (Date.now() - x.waitingSince > WAIT_TIMEOUT);
        var waitCell = st === ST.WAITING
          ? '<span class="tag danger">' + e(waitLabel(x.waitReason)) + '</span>'
            + (timeout ? '<div class="sub" style="color:#b3261e">已超时，可重新排队</div>' : '')
          : (st === ST.FAILED ? '<span class="sub" style="color:#b3261e">' + e(x.message || '失败') + '</span>' : '<span class="sub">—</span>');
        var ops = '';
        if (st === ST.WAITING) {
          ops = '<button class="btn sm primary" data-resume="' + x.id + '">我已处理，继续</button> '
            + '<button class="btn sm" data-openwin="' + x.id + '">打开窗口</button> ';
          if (timeout) ops += '<button class="btn sm" data-requeue="' + x.id + '">重新排队</button>';
        } else if (st === ST.FAILED) {
          ops = '<button class="btn sm" data-requeue="' + x.id + '">重新排队</button>';
        } else if (st === ST.QUEUED) {
          /* 排队中必须有出口：扩展离线时建的任务、以及离线时点重排的任务都停在这里 */
          ops = '<button class="btn sm primary" data-requeue="' + x.id + '">下发</button>';
        } else if (st === ST.RUNNING) {
          var since = x.claimedAt || x.updatedAt || x.createdAt || 0;
          var stalled = since && (Date.now() - since > 10 * 60 * 1000);
          if (stalled) {
            ops = '<span class="sub" style="color:#b7791f">疑似中断</span> '
              + '<button class="btn sm" data-requeue="' + x.id + '">重新排队</button>';
          }
        } else if (st === ST.DONE && (x.items || []).length) {
          ops = '<button class="btn sm primary" data-import="' + x.id + '">入库（' + (x.items || []).length + '）</button>';
          if (x.imported) ops += ' <span class="sub">已入库 ' + x.imported + '</span>';
        }
        return '<tr class="' + (st === ST.WAITING ? 'pl-row-wait' : '') + '">'
          + '<td>' + e(x.mode || '收件夹') + '</td>'
          + '<td class="sub">' + e(x.keyword || '—') + '</td>'
          + '<td>' + statusTag(st) + '</td>'
          + '<td>' + waitCell + '</td>'
          + '<td class="sub">' + (st === ST.WAITING && x.waitingSince ? mins(x.waitingSince) + ' 分钟' : '—') + '</td>'
          + '<td class="num">' + (x.found == null ? '—' : x.found) + ' / ' + (x.imported == null ? '—' : x.imported) + '</td>'
          + '<td style="white-space:nowrap">' + ops + '</td></tr>';
      }).join('')
      + '</tbody></table>';
  }

  function pubTable(list) {
    return '<table class="tb"><thead><tr><th>岗位</th><th>方式</th><th>操作人</th><th>时间</th><th>说明</th></tr></thead><tbody>'
      + list.map(function (x) {
        return '<tr><td>' + e(x.jobTitle || '—') + '</td>'
          + '<td><span class="tag">' + e(x.platformLabel || '复制文案') + '</span></td>'
          + '<td class="sub">' + e(x.operator || '—') + '</td>'
          + '<td class="sub">' + (x.updatedAt ? S.fmtDateTime(x.updatedAt) : '—') + '</td>'
          + '<td class="sub">' + e(x.message || '—') + '</td></tr>';
      }).join('') + '</tbody></table>';
  }

  /* ---------------- 搜索结果入库（去重） ----------------
   * 去重规则：同一目标岗位下按姓名去重（BOSS 搜索列表不带手机号，姓名+岗位是最稳的键）。
   * 入库字段：name / jobId / jobTitle / channel=BOSS直聘 / stage=待筛选 / skills=搜索标签 / 来源关键词进 stageHistory.note
   */
  function importTaskItems(mount, task) {
    var items = (task.items || []).filter(function (x) { return x && String(x.name || '').trim(); });
    if (!items.length) { U.toast('这个任务没有可入库的候选人', 'warn'); return; }

    var jobs = ((S.get() || {}).jobs || []).filter(function (j) { return j.status !== '关闭'; });
    if (!jobs.length) {
      U.toast('先去「招聘岗位」登记一个岗位，再入库', 'warn');
      return;
    }
    var opts = jobs.map(function (j) {
      return '<option value="' + e(j.id) + '">' + e(j.title) + (j.dept ? '（' + e(j.dept) + '）' : '') + '</option>';
    }).join('');

    U.modal({
      title: '入库到简历池',
      okText: '开始入库',
      html: '<div class="field"><label>目标岗位</label><select id="im-job">' + opts + '</select>'
        + '<div class="tip">同名候选人会跳过，不会重复入库。</div></div>'
        + '<div class="field"><label>待入库（' + items.length + ' 人）</label>'
        + '<div class="pl-cmd" style="max-height:200px">'
        + items.slice(0, 40).map(function (x) {
          return e(x.name) + (x.tags && x.tags.length ? '　·　' + e(x.tags.slice(0, 4).join('、')) : '');
        }).join('\n') + '</div></div>',
      onOk: function () {
        var host = document.querySelector('#modal-host');
        var jid = host.querySelector('#im-job').value;
        importItems(mount, task, jid, items);
      }
    });
  }

  function importItems(mount, task, jid, items) {
    var job = (S.jobById ? S.jobById(jid) : null) || {};
    var DB = global.DB || {};
    var existing = {};
    function run() {
      var created = 0, skipped = 0;
      items.forEach(function (it) {
        var name = String(it.name || '').trim();
        if (!name) { skipped += 1; return; }
        if (existing[name]) { skipped += 1; return; }
        existing[name] = 1;
        S.addCandidate({
          name: name,
          jobId: jid,
          jobTitle: job.title || '',
          channel: 'BOSS直聘',
          stage: '待筛选',
          skills: (it.tags || []).slice(0, 8),
          /* 不写 resumeSummary：线上 candidates 表还没有这个字段，写了会整条保存失败。
             来源关键词放进 stageHistory.note（该字段线上已存在）。 */
          stageHistory: [{
            stage: '待筛选', at: Date.now(),
            note: 'BOSS 搜索命中' + (task.keyword ? '（关键词：' + task.keyword + '）' : '')
          }],
          createdAt: Date.now()
        });
        created += 1;
      });
      S.updateSync(task.id, {
        imported: (task.imported || 0) + created,
        message: '已入库 ' + created + ' 人，跳过重复 ' + skipped + ' 人'
      });
      U.toast('入库完成：新增 ' + created + ' 人，跳过 ' + skipped + ' 人', 'ok');
      render(mount);
    }
    var q = DB.list ? DB.list('candidates', { where: { jobId: jid }, select: ['name'], limit: 300 }) : Promise.resolve([]);
    Promise.resolve(q).then(function (rows) {
      (rows || []).forEach(function (r) { if (r && r.name) existing[String(r.name).trim()] = 1; });
      run();
    }, function () { run(); });
  }
  P.importTaskItems = importTaskItems;

  /* ---------------- 在线职位（只读） ---------------- */
  function loadJobs(mount) {
    var body = mount.querySelector('#pl-jobs-body');
    if (!body) return;
    if (!extOnline()) { body.innerHTML = '<div class="empty" style="padding:24px 16px"><p>扩展未连接</p><div class="sub">先完成配对并登录 BOSS</div></div>'; return; }
    body.innerHTML = '<div class="empty" style="padding:24px 16px"><p>正在读取在线职位…</p></div>';
    global.RIBridge.call('job.list', { platform: BOSS.name }, 30000).then(function (res) {
      if (!res.ok) {
        body.innerHTML = '<div class="empty" style="padding:24px 16px"><p>读取失败</p><div class="sub">'
          + e(res.reason || res.code) + '</div></div>';
        return;
      }
      var jobs = (res.data && res.data.jobs) || [];
      var total = (res.data && res.data.total) || jobs.length;
      var tEl = mount.querySelector('#pl-jobtotal');
      if (tEl) tEl.textContent = '共 ' + total + ' 个';
      if (!jobs.length) { body.innerHTML = '<div class="empty" style="padding:24px 16px"><p>没有读到在线职位</p></div>'; return; }
      body.innerHTML = '<table class="tb"><thead><tr><th>职位</th><th>状态</th><th class="num">浏览/沟通/感兴趣</th></tr></thead><tbody>'
        + jobs.map(function (j) {
          return '<tr><td>' + e(j.title || '—') + (j.id ? '<div class="sub mono">' + e(j.id) + '</div>' : '') + '</td>'
            + '<td><span class="tag">' + e(j.status || '—') + '</span></td>'
            + '<td class="num sub">' + e((j.stats || []).join(' / ') || '—') + '</td></tr>';
        }).join('') + '</tbody></table>';
    });
  }
  P.loadJobs = loadJobs;

  /* ---------------- 简历同步 / 搜索 ---------------- */
  function openSync(mount, mode, after) {
    var pl = platform();
    if (!pl || !pl.extensionToken) {
      U.confirm({
        title: '还没配对扩展',
        html: '<p>简历同步与搜索都由浏览器扩展执行，需要先配对。</p>',
        okText: '去配对',
        onOk: function () { bindDialog(mount); }
      });
      return;
    }
    var isSearch = mode === '搜索';
    var dlg = U.modal({
      title: isSearch ? 'BOSS 搜简历' : 'BOSS 收件箱',
      headRight: '<button type="button" class="mh-link" id="sy-cfg">配置' + U.icon('chev') + '</button>',
      html: (isSearch
        ? '<div class="field"><label>搜索关键词</label><input type="text" id="sy-kw" placeholder="如：Python 后端"></div>'
          + '<div class="field"><label>城市</label><input type="text" id="sy-city" placeholder="如：南京"></div>'
          + '<div class="field"><label>最多抓取</label><input type="number" id="sy-max" min="1" max="100" value="30"></div>'
        : '<div class="field"><label>最多同步</label><input type="number" id="sy-max" min="1" max="200" value="50"></div>'
          + '<div class="tip">读取「沟通/收件夹」里未处理的新简历，列表先落任务，确认后再入库。</div>'),
      okText: isSearch ? '开始搜索' : '开始同步',
      onOk: function () {
        var host = document.querySelector('#modal-host');
        var kwEl = host.querySelector('#sy-kw');
        var cityEl = host.querySelector('#sy-city');
        var maxEl = host.querySelector('#sy-max');
        var keyword = kwEl ? (kwEl.value || '').trim() : '';
        if (isSearch && !keyword) { U.toast('搜索模式请填关键词', 'warn'); return; }
        var filters = { max: Math.max(1, Math.min(200, parseInt(maxEl && maxEl.value, 10) || 30)) };
        var task = S.addSync({
          platformId: pl.id, platform: BOSS.name, platformLabel: BOSS.label,
          mode: isSearch ? '搜索' : '收件夹',
          keyword: keyword, city: cityEl ? (cityEl.value || '').trim() : '',
          filters: filters, status: ST.QUEUED, attempts: 0, waitReason: '',
          found: 0, imported: 0, skipped: 0, message: '等待扩展执行', operator: '当前用户'
        });
        if (extOnline()) {
          runSyncTask(task, pl, isSearch);
          U.toast(isSearch ? '已下发搜索任务' : '已下发同步任务', 'ok');
        } else {
          U.toast('扩展未连接，任务已排队', 'warn');
        }
        if (after) after();
      }
    });
    /* 弹窗标题右侧「配置」：进平台页做扩展配对、账号登录与任务接力 */
    var cfgBtn = document.querySelector('#sy-cfg');
    if (cfgBtn) cfgBtn.addEventListener('click', function () {
      if (dlg && dlg.close) dlg.close();
      global.App.go('#/hr/platforms');
    });
  }
  P.openSync = openSync;

  /* ---------------- 扩展执行 / 进度 ---------------- */
  var TASK_MAP = {};

  function refreshIfVisible() {
    if (lastMount) { try { render(lastMount); } catch (err) { } }
  }

  /* 每个任务的下发轮次：事件带「id#轮次」后缀，上一轮的迟到事件直接丢弃 */
  var RUNS = {};

  /* 把任务放回队列并立即重新下发（扩展离线时只排队）：接力与重排队共用同一条路径 */
  function requeueAndRun(id, why) {
    var task = null;
    (S.syncs() || []).forEach(function (x) { if (x.id === id) task = x; });
    if (!task) return;
    /* 刚下发不到 90 秒就别再发一轮：两轮事件会同时回推同一个任务 */
    if (stOf(task) === ST.RUNNING && Date.now() - (task.claimedAt || 0) < 90000) {
      U.toast('任务正在执行，请稍等', 'warn');
      return;
    }
    /* 旧一轮还挂在扩展里就先撤掉，避免双跑 */
    Object.keys(TASK_MAP).forEach(function (extId) {
      if (TASK_MAP[extId] !== id || !global.RIBridge) return;
      global.RIBridge.call('task.cancel', { taskId: extId }, 3000);
      delete TASK_MAP[extId];
    });
    S.updateSync(id, {
      status: ST.QUEUED, message: why || '重新排队', waitReason: '', waitingSince: null,
      claimedBy: '', claimedAt: null, leaseUntil: null
    });
    var pl = platform();
    if (pl && pl.extensionToken && extOnline()) {
      U.toast('已重新下发', 'ok');
      runSyncTask(task, pl, String(task.mode || '').indexOf('搜索') === 0);
    } else {
      U.toast('已排队，扩展连接后点行内「下发」即可', 'warn');
    }
  }

  function runSyncTask(task, pl, isSearch) {
    var B = global.RIBridge;
    if (!B) return;
    var now = Date.now();
    S.updateSync(task.id, {
      status: ST.RUNNING, claimedBy: '浏览器扩展', claimedAt: now,
      leaseUntil: now + 10 * 60 * 1000, message: '扩展执行中'
    });
    refreshIfVisible();
    /* 每下发一次算新一轮：事件里带上轮次，上一轮的迟到事件不会改写这一轮 */
    var run = (RUNS[task.id] || 0) + 1;
    RUNS[task.id] = run;
    B.call(isSearch ? 'resume.search' : 'resume.syncInbox', {
      platform: BOSS.name, token: pl.extensionToken || '',
      keyword: task.keyword || '', city: task.city || '',
      max: (task.filters && task.filters.max) || 30,
      clientTaskId: task.id + '#' + run     /* 回传本地任务号+轮次，避免进度事件早于 taskId 登记而丢失 */
    }, 120000).then(function (res) {
      if (res.ok) {
        var extTaskId = res.data && res.data.taskId;
        if (extTaskId) TASK_MAP[extTaskId] = task.id;
        S.updateSync(task.id, { status: ST.RUNNING, message: '扩展执行中' + (extTaskId ? '（任务 ' + extTaskId + '）' : '') });
      } else if (res.code === 'NEED_HUMAN') {
        S.updateSync(task.id, {
          status: ST.WAITING, waitReason: res.reason || 'other',
          waitUrl: res.waitUrl || '', waitingSince: Date.now(),
          message: (res.operatorActions || []).join('；') || '需要人工处理'
        });
      } else if (res.code === 'EXT_OFFLINE' || res.code === 'EXT_TIMEOUT') {
        /* 扩展休眠/没开：退回排队，别把「没连上」记成业务失败 */
        S.updateSync(task.id, {
          status: ST.QUEUED, message: res.code === 'EXT_TIMEOUT' ? '扩展响应超时，任务已排队' : '扩展未连接，任务已排队',
          waitReason: '', waitingSince: null,
          claimedBy: '', claimedAt: null, leaseUntil: null
        });
      } else if (res.code === 'NOT_BOUND' || res.code === 'AUTH_REQUIRED') {
        S.updateSync(task.id, {
          status: ST.WAITING,
          waitReason: res.code === 'AUTH_REQUIRED' ? 'login' : 'other',
          waitUrl: res.waitUrl || '', waitingSince: Date.now(),
          message: res.reason || (res.code === 'NOT_BOUND'
            ? '扩展未配对：在弹窗右上「配置」里生成配对码，粘贴到扩展里'
            : 'BOSS 登录态失效：重新登录后点「我已处理，继续」')
        });
      } else {
        S.updateSync(task.id, { status: ST.FAILED, message: res.reason || res.code });
      }
      refreshIfVisible();
    }).catch(function (err) {
      /* 回写过程本身抛错时别让任务永久停在「运行中」 */
      S.updateSync(task.id, { status: ST.FAILED, message: (err && err.message) || '扩展调用异常' });
      refreshIfVisible();
    });
  }
  P.runSyncTask = runSyncTask;

  function bindProgress() {
    var B = global.RIBridge;
    if (!B || B.__riBound) return;
    B.__riBound = true;
    B.on('task.progress', function (d) {
      var raw = String(d.clientTaskId || ''), parts = raw.split('#');
      var id = parts[0] || TASK_MAP[d.taskId];
      if (!id) return;
      /* 轮次不匹配＝上一轮的迟到事件：丢弃，否则会把新一轮拉回旧结论 */
      if (parts[1] && String(RUNS[id] || '') !== parts[1]) return;
      var data = d.data || {};
      var cur = null;
      (S.syncs() || []).forEach(function (x) { if (x.id === id) cur = x; });
      /* 终态不可逆：已完成的任务不再被后续事件改写 */
      if (cur && stOf(cur) === ST.DONE && data.status !== '已完成') return;
      var patch = { message: data.message || '', found: data.found, imported: data.imported, items: data.items };
      if (data.status === '已完成') patch.status = ST.DONE;
      else if (data.status === '失败') patch.status = ST.FAILED;
      else if (data.status === '等待人工') {
        patch.status = ST.WAITING;
        patch.waitReason = data.reason || 'other';
        patch.waitUrl = data.url || '';
        patch.waitingSince = Date.now();
      } else patch.status = ST.RUNNING;
      Object.keys(patch).forEach(function (k) { if (patch[k] == null) delete patch[k]; });
      S.updateSync(id, patch);
      refreshIfVisible();
    });
  }
  bindProgress();

  /* ---------------- 人机接力 ---------------- */
  function openHumanWindow(task, kind) {
    var reason = waitLabel(task.waitReason);
    if (kind !== 'platform' && global.RIBridge) {
      try { global.RIBridge.focus(task.waitUrl || ''); } catch (err) { }
    }
    U.modal({
      title: '需要你手动完成：' + reason,
      okText: '我已处理，继续',
      cancelText: null,
      html: '<p style="margin:0 0 8px">任务已暂停，原因是 <b>' + e(reason) + '</b>。</p>'
        + (task.waitUrl ? '<p class="sub" style="margin:0 0 8px">当前页面：<a href="' + e(task.waitUrl) + '" target="_blank" rel="noopener">' + e(task.waitUrl) + '</a></p>' : '')
        + (reason.indexOf('活体') >= 0 ? '<p class="sub">活体/实名一般在手机 App 完成；手机通过后回到这里点「我已处理，继续」。</p>'
          : '<p class="sub">在浏览器窗口里完成操作后，回到这里点「我已处理，继续」。</p>'),
      onOk: function () {
        if (kind === 'platform') {
          var pl = platform();
          if (global.RIBridge && pl) {
            global.RIBridge.call('page.state', { platform: BOSS.name }, 8000).then(function (r) {
              if (r.ok && r.data && r.data.ready) {
                S.updatePlatform(pl.id, { loginState: '已登录', lastCheckAt: Date.now(), lastSeenAt: Date.now() });
                U.toast('已登录', 'ok');
              } else {
                S.updatePlatform(pl.id, { loginState: '未登录', lastCheckAt: Date.now() });
                U.toast('还没检测到登录态', 'warn');
              }
              refreshIfVisible();
            });
          }
          return;
        }
        S.updateSync(task.id, {
          status: ST.RUNNING, waitReason: '', waitingSince: null,
          claimedBy: '人工处理后继续', claimedAt: Date.now(), leaseUntil: Date.now() + 5 * 60 * 1000
        });
        var pl2 = platform();
        if (pl2) {
          var cur = null;
          (S.syncs() || []).forEach(function (x) { if (x.id === task.id) cur = x; });
          if (cur) runSyncTask(cur, pl2, String(cur.mode || '').indexOf('搜索') === 0);
        }
        U.toast('已继续执行', 'ok');
        refreshIfVisible();
      }
    });
  }
  P.openHumanWindow = openHumanWindow;

  /* ---------------- 发布辅助（AI 生成 → 分段复制 → 人工到 BOSS 粘贴） ----------------
   * 发布是计费写操作，不做自动化：这里只把「职位名称 / 技能关键词 / 岗位描述」拆成三段，
   * 每段可单独复制，HR 到 BOSS 发布页粘贴即可。
   */
  function jdFallback(job) {
    var lines = [];
    lines.push('【岗位概述】' + (job.title || '该岗位') + '，负责' + (job.dept || '业务团队') + '相关工作的落地与推进。');
    lines.push('');
    lines.push('【岗位职责】');
    lines.push('- 负责本岗位核心业务的需求分析、方案设计与执行落地；');
    lines.push('- 与产品、研发、业务方协作，推动项目按期交付；');
    lines.push('- 沉淀方法与文档，持续优化流程与效率。');
    lines.push('');
    lines.push('【任职要求】');
    lines.push('- 学历：' + (job.edu || '本科及以上') + '；');
    lines.push('- 经验：' + (job.years != null ? job.years + ' 年及以上相关经验' : '相关岗位经验') + '；');
    if (job.skills && job.skills.length) lines.push('- 技能：' + job.skills.join('、') + '；');
    lines.push('- 能独立承担模块级工作，沟通与协作顺畅。');
    lines.push('');
    lines.push('【加分项】');
    lines.push('- 有同类业务或同规模项目经验；');
    lines.push('- 有从 0 到 1 或规模化落地的经历。');
    return lines.join('\n');
  }

  function openPublishAssist(mount, job) {
    var title = String(job.title || '').trim();
    var skills = (job.skills || []).join('、');
    var jd = String(job.jd || '').trim() || jdFallback(job);
    var pl = platform();

    U.modal({
      title: '复制发布文案到 BOSS',
      okText: '全部复制',
      cancelText: '关闭',
      html: '<div class="tip" style="margin:0 0 12px">发布是按岗位计费的写操作，这里只准备文案。复制后到 BOSS「职位管理 → 发布职位」粘贴即可。</div>'
        + '<div class="field"><label>职位名称（建议 ≤20 字）</label>'
        + '<div class="flex" style="gap:8px"><input type="text" id="pa-title" value="' + e(title) + '">'
        + '<button class="btn" id="pa-copy-title" type="button">复制</button></div></div>'
        + '<div class="field"><label>技能关键词（用于筛选/匹配）</label>'
        + '<div class="flex" style="gap:8px"><input type="text" id="pa-skills" value="' + e(skills) + '">'
        + '<button class="btn" id="pa-copy-skills" type="button">复制</button></div></div>'
        + '<div class="field"><label>岗位描述（可直接粘贴到 BOSS 的「职位描述」）</label>'
        + '<textarea id="pa-jd" rows="12">' + e(jd) + '</textarea>'
        + '<div class="flex" style="gap:8px;margin-top:6px">'
        + '<button class="btn" id="pa-copy-jd" type="button">复制描述</button>'
        + '<button class="btn" id="pa-open" type="button">打开 BOSS 职位管理</button>'
        + '<button class="btn" id="pa-regen" type="button">让 AI 重写一版</button>'
        + '</div></div>',
      onOk: function () {
        U.copy('【职位名称】\n' + title + '\n\n【技能关键词】\n' + skills + '\n\n【岗位描述】\n' + jd);
        recordAssist(job);
      }
    });

    var host = document.querySelector('#modal-host');
    function val(id) { var el = host.querySelector(id); return el ? el.value : ''; }
    host.querySelector('#pa-copy-title').addEventListener('click', function () { U.copy(val('#pa-title')); });
    host.querySelector('#pa-copy-skills').addEventListener('click', function () { U.copy(val('#pa-skills')); });
    host.querySelector('#pa-copy-jd').addEventListener('click', function () { U.copy(val('#pa-jd')); });
    host.querySelector('#pa-open').addEventListener('click', function () {
      if (global.RIBridge && extOnline()) global.RIBridge.call('focus', { url: JOB_LIST_URL }, 8000);
      else { try { global.open(JOB_LIST_URL, '_blank'); } catch (err) { } }
      recordAssist(job);
    });
    host.querySelector('#pa-regen').addEventListener('click', function () {
      if (!global.AI || !global.AI.jobGen) { U.toast('AI 模块未加载', 'warn'); return; }
      if (!global.AI.available()) { U.toast('云端未连接或 AI 通道未配置', 'warn'); return; }
      var need = title + '。' + (skills ? '技能要求：' + skills + '。' : '')
        + (job.dept ? '部门：' + job.dept + '。' : '') + '请重写一版面向招聘网站的职位描述。';
      U.toast('正在让 AI 重写岗位描述…');
      global.AI.jobGen(need).then(function (j) {
        var ta = host.querySelector('#pa-jd');
        if (ta && j && j.jd) { ta.value = j.jd; U.toast('已重写，确认后复制', 'ok'); }
        else U.toast('AI 没有返回可用的岗位描述', 'warn');
      }).catch(function (err) {
        U.toast((err && err.message) || 'AI 重写失败', 'warn');
      });
    });
  }
  P.openPublishAssist = openPublishAssist;

  function recordAssist(job) {
    var pl = platform();
    S.addPublish({
      jobId: job.id, jobTitle: job.title,
      platformId: (pl && pl.id) || '', platform: BOSS.name, platformLabel: '复制文案',
      status: ST.DONE, message: '已复制发布文案，人工到 BOSS 提交',
      operator: '当前用户', publishedAt: Date.now()
    });
    refreshIfVisible();
  }

  P.waitingCount = function () {
    return (S.syncs ? S.syncs() : []).filter(function (x) { return stOf(x) === ST.WAITING; }).length;
  };
})(window);
