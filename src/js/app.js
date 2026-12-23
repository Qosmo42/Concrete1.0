/* 应用入口：路由与整体框架 */
(function (global) {
  'use strict';
  var S = global.Store, U = global.UI;

  /* perm：该菜单要求的权限动作（AppAuth.can），不写表示所有登录角色可见 */
  /* 菜单只留「一条招聘流水线」：岗位 → 简历池 → 面试安排 → Offer 管理。
     面试记录是面试安排的明细（由面试安排页右上角进入，不占菜单），
     面试流程并入面试记录，录用审核与录用/入职合并成 Offer 管理，招聘简章只从招聘岗位页进。
     账号（用户管理 / 修改密码 / 退出登录）统一收到「账号」分组。 */
  var NAV = [
    { grp: '招聘流程' },
    { path: '#/hr', label: '工作台', ico: 'dashboard', key: 'hr' },
    { path: '#/hr/jobs', label: '招聘岗位', ico: 'briefcase', key: 'jobs', perm: 'jobs.view' },
    { path: '#/hr/candidates', label: '简历池', ico: 'users', key: 'candidates', perm: 'pool' },
    { path: '#/hr/interviews', label: '面试安排', ico: 'calendar', key: 'interviews' },
    { path: '#/hr/offers', label: 'Offer 管理', ico: 'check', key: 'offers', perm: 'offers' },
    { grp: '数据洞察' },
    { path: '#/hr/analytics', label: '综合分析报表', ico: 'report', key: 'analytics', perm: 'analytics' },
    { grp: '账号' },
    { path: '#/hr/users', label: '用户管理', ico: 'users', key: 'users', perm: 'users' }
  ];

  var TITLES = {
    hr: '工作台', candidates: '简历池', jobs: '招聘岗位', interviews: '面试安排',
    new: '新建面试', sessions: '面试记录', poster: '招聘简章', offers: 'Offer 管理',
    approvals: 'Offer 管理', platforms: '简历接入',
    users: '用户管理', analytics: '综合分析报表',
    candDetail: '候选人详情', eval: '面试评价', flow: '面试记录'
  };

  var MATCH = [
    ['/hr/candidates/', 'candDetail'],
    ['/hr/candidates', 'candidates'],
    ['/hr/flow', 'flow'],
    ['/hr/jobs', 'jobs'],
    ['/hr/interviews', 'interviews'],
    ['/hr/new', 'new'],
    ['/hr/sessions/', 'sessionDetail'],
    ['/hr/sessions', 'sessions'],
    ['/hr/poster', 'poster'],
    ['/hr/eval', 'eval'],
    ['/hr/approvals', 'approvals'],
    ['/hr/offers', 'offers'],
    ['/hr/analytics', 'analytics'],
    ['/hr/users', 'users'],
    ['/hr', 'hr']
  ];

  function parseHash() {
    var h = (location.hash || '').replace(/^#/, '');
    if (!h) h = '/hr';
    var qsIdx = h.indexOf('?');
    var path = qsIdx === -1 ? h : h.slice(0, qsIdx);
    var query = qsIdx === -1 ? '' : h.slice(qsIdx + 1);
    return { path: path, query: query };
  }

  function activeKey(path) {
    for (var i = 0; i < MATCH.length; i++) {
      if (path.indexOf(MATCH[i][0]) === 0) {
        var k = MATCH[i][1];
        if (k === 'candDetail') return 'candidates';
        /* 面试记录/面试评价是「面试安排」的明细页，菜单高亮仍归面试安排 */
        if (k === 'eval' || k === 'sessionDetail' || k === 'sessions' || k === 'flow') return 'interviews';
        return k;
      }
    }
    return '';
  }

  /* 面包屑名称：明细页不跟菜单项走（面试记录/面试评价已不在菜单里） */
  function crumbLabel(path, key) {
    if (/^\/hr\/sessions/.test(path)) return '面试记录';
    if (/^\/hr\/eval\//.test(path)) return '面试评价 · 答题记录';
    if (/^\/hr\/new/.test(path)) return '新建面试';
    return TITLES[key] || '工作台';
  }

  function footText() {
    var C = window.Cloud;
    if (!C) return '加载中…';
    var s = C.status();
    if (s === 'online') return '';
    if (s === 'connecting') return '加载中…';
    if (s === 'login') return '登录中…';
    if (s === 'error') return '云端同步异常 · 正在重试';
    return '云端未连接 · 数据不可用';
  }

  function shell(path) {
    var key = activeKey(path);
    var AU = global.AppAuth;
    function allow(n) { return !n.perm || !AU || AU.can(n.perm); }
    var links = NAV.filter(allow).map(function (n) {
      if (n.grp) return '<div class="grp">' + n.grp + '</div>';
      return '<a href="' + n.path + '" class="' + (n.key === key ? 'on' : '') + '">'
        + U.icon(n.ico, 'ico') + n.label + '</a>';
    }).join('');

    return '<div class="shell">'
      + '<aside class="sidebar" id="sidebar">'
      + '<div class="brand"><h1><span class="mark">' + U.icon('briefcase', 'ico') + '</span>人才招聘智能体</h1>'
      + '<div class="sub">简历 · 面试 · 评价 · 录用</div>'
      + '<div class="badge-ai">D4 招聘全流程管理</div></div>'
      + '<nav class="nav">' + links
      /* 「账号」分组由 NAV 末尾给出（用户管理也在其中），这里只补两条动作 */
      + '<a href="javascript:void(0)" id="nav-pwd">' + U.icon('user', 'ico') + '修改密码</a>'
      + '<a href="javascript:void(0)" id="nav-logout">' + U.icon('arrow', 'ico') + '退出登录</a>'
      + '</nav>'
      + '<div class="side-foot" id="side-foot">'
      + (function () {
        var au = global.AppAuth && global.AppAuth.current();
        if (!au) return '';
        return '<div class="side-user" title="当前登录账号">'
          + U.icon('user', 'ico')
          + '<div class="su-t"><b>' + S.esc(au.u) + '</b>'
          + '<span class="su-r">' + S.esc(global.AppAuth.roleLabel(au.role))
          + (au.team ? ' · ' + S.esc(au.team) : '') + '</span></div>'
          + '</div>';
      })()
      + '<span id="side-status">' + footText() + '</span></div>'
      + '</aside>'
      + '<div class="main">'
      + '<div class="topbar"><div class="flex">'
      + '<button class="btn ghost sm hide-desktop" id="menu-btn" aria-label="菜单">☰</button>'
      + '<div class="crumb">招聘全流程 ／ <b>' + crumbLabel(path, key) + '</b></div></div>'
      + '<div class="acts">'
      + '<button class="btn sm" id="top-cand">' + U.icon('user') + '候选人作答</button>'
      + (function () {
        var au = global.AppAuth && global.AppAuth.current();
        if (!au) return '';
        return '<span class="top-user" id="top-user" title="当前登录账号，点击可修改密码">'
          + U.icon('user', 'ico')
          + '<b>' + S.esc(au.u) + '</b>'
          + '<span class="tu-r">' + S.esc(global.AppAuth.roleLabel(au.role))
          + (au.team ? ' · ' + S.esc(au.team) : '') + '</span></span>'
          + '<button class="btn ghost sm" id="top-logout">' + U.icon('arrow') + '退出</button>';
      })()
      + '</div></div>'
      + '<div class="content" id="view"></div>'
      + '</div></div>';
  }

  /* 路由 → 需要装载的数据范围（scope）+ 视图函数。
     数据装载在 app.js 统一收口，视图只管画。 */
  function routeInfo(r) {
    var m, p = r.path;
    if (p === '/hr' || p === '/hr/') {
      return { scope: 'dashboard', title: '工作台 · 招聘全流程',
        draw: function (v) { global.HR.dashboard(v); } };
    }
    if ((m = p.match(/^\/hr\/candidates\/(.+)$/))) {
      var cid = decodeURIComponent(m[1]);
      return { scope: 'candidate', params: { id: cid }, title: '候选人详情 · 招聘全流程',
        draw: function (v) { global.HR.candidateDetail(v, cid); } };
    }
    if (p.indexOf('/hr/candidates') === 0) {
      /* 简历池自己按筛选条件分页取数 */
      return { self: true, title: '简历池 · 招聘全流程',
        draw: function (v) { global.HR.candidates(v); } };
    }
    if (p.indexOf('/hr/flow') === 0) {
      /* 旧链接兼容：原「面试流程」页已并入「面试记录」的候选人流程视图 */
      return { scope: 'sessions', title: '面试记录 · 招聘全流程', draw: function (v) { global.HR.sessions(v); } };
    }
    if (p.indexOf('/hr/jobs') === 0) {
      return { scope: 'jobs', title: '招聘岗位 · 招聘全流程', draw: function (v) { global.HR.jobs(v); } };
    }
    if (p.indexOf('/hr/interviews') === 0) {
      return { scope: 'interviews', title: '面试安排 · 招聘全流程', draw: function (v) { global.HR.interviews(v); } };
    }
    if (p.indexOf('/hr/new') === 0) {
      /* 旧入口保留兼容：新建面试统一并入两轮面试流程，不再单独建脱离流程的日程 */
      return { scope: 'flow', title: '面试流程 · 招聘全流程', draw: function (v) { global.Flow.page(v); } };
    }
    if ((m = p.match(/^\/hr\/sessions\/(.+)$/))) {
      /* 面试记录详情：一条 = 某个候选人的某一轮面试，纵向列出过程节点 */
      var rid = decodeURIComponent(m[1]);
      return { scope: 'sessions', params: { id: rid }, title: '面试记录 · 招聘全流程',
        draw: function (v) { global.HR.sessionDetail(v, rid); } };
    }
    if (p.indexOf('/hr/sessions') === 0) {
      /* 面试记录由 DB.scope('sessions') 统一装载；这里若按 self 跳过装载，
         视图读到的 store 是空的，页面恒显示「全部（0）」。 */
      return { scope: 'sessions', title: '面试记录 · 招聘全流程', draw: function (v) { global.HR.sessions(v); } };
    }
    if ((m = p.match(/^\/hr\/eval\/(.+)$/))) {
      var sid = decodeURIComponent(m[1]);
      return { scope: 'session', params: { id: sid }, title: '面试评价 · 招聘全流程',
        draw: function (v) { global.HR.evalDetail(v, sid); } };
    }
    if (p.indexOf('/hr/poster') === 0) {
      return { scope: 'jobs', title: '招聘简章 · 招聘全流程', draw: function (v) { global.Poster.page(v); } };
    }
    if (p.indexOf('/hr/approvals') === 0) {
      /* 旧链接兼容：录用审核已并入 Offer 管理 */
      return { scope: 'offers', title: 'Offer 管理 · 招聘全流程',
        draw: function (v) { global.HR.offersHub(v, 'approval'); } };
    }
    if (p.indexOf('/hr/offers') === 0) {
      return { scope: 'offers', title: 'Offer 管理 · 招聘全流程',
        draw: function (v) { global.HR.offersHub(v, (r.query && r.query.tab) || ''); } };
    }
    if (p.indexOf('/hr/analytics') === 0) {
      return { scope: 'analytics', title: '综合分析报表 · 招聘全流程', draw: function (v) { global.HR.analytics(v); } };
    }
    if (p.indexOf('/hr/platforms') === 0) {
      /* 页面自己拉三张平台表（任意一张没建也不影响打开），不走统一 scope */
      return { self: true, title: '简历接入 · 招聘全流程',
        draw: function (v) { global.Platforms.page(v); } };
    }
    if (p.indexOf('/hr/users') === 0) {
      return { self: true, title: '用户管理 · 招聘全流程',
        draw: function (v) { global.AppAuthUI.renderUsers(v); } };
    }
    return null;
  }

  function skeleton() {
    return '<div class="sk-wrap">'
      + '<div class="sk-row"><i class="sk" style="width:180px;height:26px"></i><i class="sk" style="width:96px;height:32px"></i></div>'
      + '<div class="sk-grid">'
      + '<i class="sk" style="height:92px"></i><i class="sk" style="height:92px"></i>'
      + '<i class="sk" style="height:92px"></i><i class="sk" style="height:92px"></i>'
      + '</div>'
      + '<div class="sk-grid" style="grid-template-columns:1fr 1fr">'
      + '<i class="sk" style="height:240px"></i><i class="sk" style="height:240px"></i>'
      + '</div></div>';
  }

  function loadFail(mount, err) {
    var msg = (err && err.message) || '数据读取失败';
    mount.innerHTML = '<div class="empty" style="padding:56px 20px">'
      + '<p>这一页的数据没能读出来</p>'
      + '<div class="sub">' + S.esc(msg) + '</div>'
      + '<button class="btn primary mt16" id="retry-load">重试</button></div>';
    var b = mount.querySelector('#retry-load');
    if (b) b.addEventListener('click', function () { render(); });
  }

  /* 每次渲染的序号：避免快速切换页面时，先发出的旧请求把新页面覆盖掉 */
  var renderSeq = 0;

  function render() {
    var r = parseHash();
    var app = document.getElementById('app');

    /* 兼容历史链接：#/hr/candidate/<id> 是早期写法，统一归到复数路由，
       否则会落到下面的兜底分支被弹回工作台，表现为「点候选人看不到详情」 */
    if (/^\/hr\/candidate\//.test(r.path)) {
      r.path = r.path.replace(/^\/hr\/candidate\//, '/hr/candidates/');
      R.replaceHash(r.path + (r.query ? '?' + r.query : ''));
    }

    /* 路由级权限守卫：菜单隐藏只是体验，直接敲地址也必须拦住 */
    var GUARD = [
      [/^\/hr\/users/, 'users', '仅管理员可访问用户管理'],
      [/^\/hr\/jobs/, 'jobs.view', '所有登录账号可访问招聘岗位'],
      [/^\/hr\/poster/, 'poster', '所有登录账号可生成招聘简章'],
      [/^\/hr\/platforms/, 'platforms', '所有登录账号可配置简历接入'],
      [/^\/hr\/approvals/, 'offers', '所有登录账号可查看录用审核'],
      [/^\/hr\/offers/, 'offers', '所有登录账号可查看录用与入职'],
      [/^\/hr\/analytics/, 'analytics', '所有登录账号可查看招聘数据']
    ];
    for (var gi = 0; gi < GUARD.length; gi++) {
      if (GUARD[gi][0].test(r.path) && !(global.AppAuth && global.AppAuth.can(GUARD[gi][1]))) {
        app.innerHTML = '<div class="empty"><p>没有权限</p><div class="sub">' + GUARD[gi][2] + '</div>'
          + '<div class="mt16"><button class="btn primary" data-go="#/hr">返回工作台</button></div></div>';
        var gb = app.querySelector('[data-go]');
        if (gb) gb.addEventListener('click', function () { App.go('#/hr'); });
        return;
      }
    }

    /* 候选人端：独立版式，不含工作台导航 */
    if (r.path.indexOf('/candidate') === 0) {
      app.innerHTML = '';
      global.Candidate.render(app, r.query);
      window.scrollTo(0, 0);
      document.title = '候选人作答 · 招聘全流程';
      return;
    }

    /* AI 简历问数：独立窗口整页聊天（候选人详情页的【AI 问数】按钮以新 window 打开） */
    if (/^\/hr\/ai(\/|\?|$)/.test(r.path)) {
      app.innerHTML = '';
      window.scrollTo(0, 0);
      document.title = 'AI 简历问数 · 招聘全流程';
      if (global.AI && global.AI.page) global.AI.page(app, r.query);
      else app.innerHTML = '<div class="ai-page"><div class="ai-page-b"><div class="ai-tip">AI 模块未加载，请刷新页面重试。</div></div></div>';
      return;
    }

    var info = routeInfo(r);
    if (!info) { app.innerHTML = ''; location.hash = '#/hr'; return; }

    app.innerHTML = shell(r.path);
    var view = app.querySelector('#view');
    document.title = info.title;

    var seq = ++renderSeq;

    function paint() {
      if (seq !== renderSeq) return;
      view.innerHTML = '';
      info.draw(view);
      bindShell(app);
      window.scrollTo(0, 0);
    }

    if (info.self) { paint(); return; }

    view.innerHTML = skeleton();
    ensureTeamScope().then(function () { return S.scope(info.scope, info.params); }).then(function () {
      if (seq !== renderSeq) return;
      paint();
    }).catch(function (err) {
      if (seq !== renderSeq) return;
      loadFail(view, err);
    });
  }

  /* 团队数据边界（已调整为全账号共享同一个岗位池）：
 * 所有账号（admin / hr / lead / interviewer）共享同一份招聘岗位与招聘数据，
 * 不再按团队过滤岗位或候选人；岗位的创建者记录在岗位的 publisher（发布人）字段上。
 * 保留 DB.setTeam 接口但不启用边界（每次统一置空）。
 * 每次切换账号会重新计算。 */
  var teamScope = { user: null, promise: null };
  function ensureTeamScope() {
    var DB = global.DB;
    if (!DB || !DB.setTeam) return Promise.resolve();
    var au = global.AppAuth && global.AppAuth.current ? global.AppAuth.current() : null;
    if (teamScope.user === (au ? au.u : null) && teamScope.promise) return teamScope.promise;
    teamScope.user = au ? au.u : null;
    DB.setTeam(null);
    teamScope.promise = Promise.resolve();
    return teamScope.promise;
  }
  global.AppTeamScope = ensureTeamScope;

  function bindShell(app) {
    var pwdBtn = app.querySelector('#nav-pwd');
    if (pwdBtn) pwdBtn.addEventListener('click', function () { global.AppAuthUI.openPasswordDialog(); });
    var outBtn = app.querySelector('#nav-logout');
    if (outBtn) outBtn.addEventListener('click', function () {
      U.confirm({
        title: '退出登录', text: '退出后需要重新输入后台账号密码。', okText: '退出',
        onOk: function () { global.AppAuth.logout(); location.reload(); }
      });
    });
    var menu = app.querySelector('#menu-btn');
    if (menu) {
      menu.addEventListener('click', function () {
        var sb = app.querySelector('#sidebar');
        if (sb) sb.classList.toggle('open');
      });
    }
    var topOut = app.querySelector('#top-logout');
    if (topOut) topOut.addEventListener('click', function () {
      U.confirm({
        title: '退出应用', text: '退出后需要重新输入账号密码才能继续使用。', okText: '退出',
        onOk: function () { global.AppAuth.logout(); location.reload(); }
      });
    });
    var topUser = app.querySelector('#top-user');
    if (topUser) topUser.addEventListener('click', function () { global.AppAuthUI.openPasswordDialog(); });
    var topCand = app.querySelector('#top-cand');
    if (topCand) topCand.addEventListener('click', function () { App.go('#/candidate'); });
  }

  var R = global.Route;

  /* 登录跳转中：整页即将离开，只给一个明确的过渡界面，不渲染业务页、不降级 */
  function loginGate(text) {
    var app = document.getElementById('app');
    if (!app) return;
    app.innerHTML = '<div class="boot-gate">'
      + '<div class="boot-card">'
      + '<div class="boot-spin"></div>'
      + '<div class="boot-t">' + (text || '正在连接平台…') + '</div>'
      + '<div class="boot-s">首次使用需完成平台登录，登录后会自动回到当前页面</div>'
      + '</div></div>';
  }

  /* 云端不可用：纯云端模式下没有本地副本，直接给明确的阻断提示 + 重连入口，
     绝不渲染空列表让人误以为数据丢了 */
  function offlineGate(text, detail) {
    var app = document.getElementById('app');
    if (!app) return;
    app.innerHTML = '<div class="boot-gate">'
      + '<div class="boot-card">'
      + '<div class="boot-t">' + (text || '云端暂时连不上') + '</div>'
      + '<div class="boot-s">' + (detail || '云端暂时不可用，请检查网络后重试。') + '</div>'
      + '<button class="btn primary" id="boot-retry" style="margin-top:16px">重新连接</button>'
      + '</div></div>';
    var b = app.querySelector('#boot-retry');
    if (b) b.addEventListener('click', function () { location.reload(); });
  }

  var App = {
    ready: false,
    go: function (hash) {
      hash = String(hash || '');
      if (hash.charAt(0) !== '#') hash = '#' + hash;
      /* 未就绪（连接/登录中）只记意图：避免地址栏出现片段被带进 redirect_uri */
      if (!App.ready) { R.save(hash); R.replaceHash(hash); return; }
      if (location.hash === hash) render();
      else location.hash = hash;
    },
    render: render,
    init: function () {
      /* route.js 已在加载时记录意图并摘掉地址栏片段；这里只挂监听与过渡界面 */
      R.capture();
      window.addEventListener('hashchange', function () {
        R.save(R.hashOf());
        if (App.ready) render();
      });
      /* 候选人作答页是给访客用的：不启动云端登录、不取 open-id、不跳 SSO，直接放行渲染。
         作答数据走「邀请链接里自带的题目 + 本机草稿」，提交后由候选人把回执交给招聘人员导入。 */
      if (isCandidateRoute()) {
        App.guest = true;
        /* route.js 启动时把 hash 摘成了「意图」（防登录回跳丢路由）；访客不分登录两段，
           这里立刻还原成地址栏路由，否则 render() 解析不到 /candidate 会退回工作台。 */
        R.restore();
        App.ready = true;
        render();
        return;
      }
      loginGate('加载中…');
      bootCloud();
    }
  };

  /* 本次打开的是不是候选人作答页（含 route.js 记下的路由意图）。
     hash 可能在登录回跳/整页跳转中被清成空，意图才是权威来源。 */
  function isCandidateRoute() {
    var h = String(location.hash || '').replace(/^#/, '');
    if (/^\/candidate(\/|$|\?)/.test(h)) return true;
    try {
      var intent = sessionStorage.getItem('recruit:route-intent') || '';
      if (/^\/candidate(\/|$|\?)/.test(intent)) return true;
    } catch (e) { /* 隐私模式忽略 */ }
    return false;
  }

  function isLoginRedirect(err) {
    var msg = (err && (err.message || err.code || err)) + '';
    return msg.indexOf('NEED_LOGIN') !== -1;
  }

  /* 平台鉴权网关（client_id / auth-info）判定：这不是「业务云端」能重试好的，
     而是当前页面拿不到平台身份 → 重新走一次平台登录/回跳。 */
  function isPlatformAuthErr(err) {
    var msg = (err && (err.message || err)) + '';
    return msg.indexOf('获取平台认证基础参数失败') !== -1
      || msg.indexOf('auth-info') !== -1;
  }

  /* 云端就绪（或已降级）后统一收口：清地址栏、恢复目标路由、放行渲染 */

  /* 应用内二次鉴权：平台登录通过后，没有后台账号就停在登录页。
     返回 true 表示已放行（含「鉴权模块未加载」的兜底，避免把自己锁死）。 */
  function gateThenBoot() {
    var A = global.AppAuth, UIx = global.AppAuthUI;
    if (!A || !UIx) return true;
    if (A.current()) return true;
    UIx.renderLogin(document.getElementById('app'), function () {
      finishBoot();
    });
    return false;
  }
  function finishBoot() {
    R.cleanSsoParams();
    R.restore();
    App.ready = true;
    render();
  }

  function bootCloud() {
    var tries = 0;
    (function poll() {
      if (window.Cloud) { start(window.Cloud); return; }
      /* cloud.js 是 <script type="module">（天然 defer）：要等它把 window.Cloud 挂上 */
      if (tries++ > 60) { S.get(); finishBoot(); return; }
      window.setTimeout(poll, 50);
    })();
  }

  function start(C) {
    /* 护栏：数据层脚本没加载上时，别让用户看到「Cannot read properties of undefined」这种内部报错 */
    if (!window.DB || !window.Store) {
      offlineGate('应用资源未完整加载', '页面资源加载失败，请刷新重试。');
      return;
    }
    C.onChange(function () {
      var el = document.getElementById('side-status');
      if (el) el.textContent = footText();
      /* 运行期登录态失效：切到登录门禁，等 SDK 把页面导向平台登录（回跳后自动继续） */
      if (C.status() === 'login') loginGate('登录已失效，正在跳转平台登录…');
    });
    /* 写入失败要说清楚：没存上就是没存上，不能静默丢掉 */
    S.onWriteError(function (err, kind) {
      var msg = (err && err.message) || '写入失败';
      var pre = '云端保存失败';
      U.toast(pre + '（' + kind + '）：' + msg, 'warn');
    });

    /* 本地模式也走应用内账号门禁：账号表存在本地库（或云端）里，登录后放行 */
    C.boot().then(function () {
      /* 平台登录之后再锁一道应用内账号（面试作答页不走这里） */
      if (!gateThenBoot()) return;
      finishBoot();
    }).catch(function (err) {
      if (isLoginRedirect(err)) {
        /* 正在整页跳转平台登录：保持过渡界面，等回跳后重走一遍 */
        loginGate('正在跳转平台登录…');
        return;
      }
      /* 脚本错误（变量未定义、方法不存在等）不是网络问题：不要落到「云端暂时不可用」，
         否则会把排查方向带偏。这里直接点明是脚本/渲染出错。 */
      var emsg = (err && (err.message || err)) + '';
      if (isPlatformAuthErr(err)) {
        /* 平台鉴权参数拿不到：不是普通断网。提示用户重新登录平台，给重试按钮走重登链路 */
        offlineGate('平台鉴权失败',
          '拿不到平台登录凭证（client_id 为空），网关会拒绝后续请求。<br>请点下面的按钮重新走一次平台登录；仍不行请检查平台是否已登录。'
          + (emsg ? '<br><span class="muted small">' + S.esc(emsg) + '</span>' : ''));
        return;
      }
      if ((typeof ReferenceError !== 'undefined' && err instanceof ReferenceError)
        || (typeof TypeError !== 'undefined' && err instanceof TypeError)
        || /is not defined|is not a function|Cannot read/.test(emsg)) {
        offlineGate('页面脚本出错', '这不是网络问题：' + S.esc(emsg) + '。请强制刷新（Ctrl/Cmd+Shift+R）后重试。');
        return;
      }
      C.goOffline(err);
      var why = (err && err.message) || '';
      /* 清掉地址栏里残留的 code/state：否则刷新会拿一次性 code 再走一遍失败链路 */
      try { R.cleanSsoParams(); } catch (e0) { }
      /* 纯云端模式：没有本地副本可降级，直接阻断并给重连入口 */
      offlineGate(
        why.indexOf('反复跳转') !== -1 ? '平台登录未完成' : '云端暂时连不上',
        (why.indexOf('反复跳转') !== -1
          ? '登录未完成，请刷新页面重试。'
          : '云端暂时不可用，请检查网络后重试。')
        + (why ? '<br><span class="muted small">' + S.esc(why) + '</span>' : '')
      );
    });
  }

  global.App = App;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', App.init);
  else App.init();
})(window);
