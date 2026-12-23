/* 云数据层：Parse 云数据面（8 张表）连接与单条读写
 *
 * 纪律：
 * - 初始化三值来自创建回执，原样照抄，不做运行时注入；
 * - 所有数据操作都在 await loginCloud() 之后；
 * - 不写 owner、不手写 ACL（后端按表档位自动落）；
 * - 表名用回执给出的完整类名，不自行拼前缀。
 *
 * 1.2.0 起不再「启动即全量拉取 + 整状态回写」：
 * 读走 db.js 的按屏幕/按字段/按页查询，写走本文件的 saveRecord / destroyRecord，
 * 每次只提交一条记录，避免数据量上来后打开首页就把整库拉下来。
 */
/* parse-sdk.js 改为普通脚本（window.ParseSdk），本文件也不再是 module：
   index.html 里两者都是普通 <script>，按顺序执行，window.Cloud 在加载时即就绪，
   db.js / auth.js / app.js 读到的就是它（不再有 defer 时序问题）。 */
var __ps = window.ParseSdk || {};
var initCloud = __ps.initCloud, loginCloud = __ps.loginCloud, logoutCloud = __ps.logoutCloud,
  withSession = __ps.withSession, currentOpenId = __ps.currentOpenId,
  cloudGatewayHeaders = __ps.cloudGatewayHeaders, RParse = __ps.Parse;
/* 自托管云数据面（server/cloudserver.py，SQLite 落盘）。
   默认走「同源 /cloudbase/v1」：页面与数据在同一台服务器，部署到其它 host
   时用 window.RECRUIT_CLOUD_BASE 覆盖。 */
var CLOUD_BASE = (function () {
  var base = '/cloudbase/v1';
  try {
    if (typeof window !== 'undefined' && window.RECRUIT_CLOUD_BASE) base = String(window.RECRUIT_CLOUD_BASE);
    if (base.charAt(0) === '/' && typeof location !== 'undefined' && location.origin && location.origin !== 'null') {
      base = location.origin + base;
    }
  } catch (e) { /* 沙箱/测试环境没有 location：保持相对路径即可 */ }
  return base.replace(/\/$/, '');
})();

/* -------- 等初始化完成才能给别的脚本用 --------
 * index.html 里 cloud.js 是 <script type="module">，天然 defer：它执行时 store.js / db.js /
 * app.js 这些普通脚本已经先跑完、并且早就读走了 window.Cloud（当时还是 undefined）。
 * 这里在文件顶部挂一个 ready() 的轮询，让 app.js 的 bootCloud() 能等到；
 * db.js 里的 global.Cloud 引用改成「用的时候现取」（见 db.js 顶部 CF()）。 */


var INIT = {
  serverURL: CLOUD_BASE,
  applicationId: 'cloudbase',
  javascriptKey: '3f7a9c2e5b8d4f1a6c0e9b3d7a2f5c8e'
};

var CLS = {
  jobs: 'ri_jobs',
  candidates: 'ri_candidates',
  sessions: 'ri_interview_sessions',
  reviews: 'ri_interview_reviews',
  employees: 'ri_employees',
  interviews: 'ri_interviews',
  offers: 'ri_offers',
  resumeFiles: 'ri_resume_files',
  /* 招聘平台（CDP 托管浏览器）相关：三张表需平台侧先建好 */
  platforms: 'ri_job_platforms',
  jobPublishes: 'ri_job_publishes',
  resumeSyncs: 'ri_resume_syncs',
  /* 两轮面试流程：一条 = 某候选人某一轮面试 */
  rounds: 'ri_interview_rounds',
  /* 拟录用人员审批单：一条 = 某候选人的一次录用审批（回执 revision 11 建表） */
  approvals: 'ri_approvals',
  /* 落款联系人：一条 = 一位可用的人事联系人（云端共享一份，回执 revision 12 建表） */
  offerContacts: 'ri_offer_contacts'
};

var status = 'connecting';       /* connecting | online | offline | error | login */
var lastError = '', listeners = [];

function emit() { listeners.forEach(function (cb) { try { cb(status, lastError); } catch (e) { /* ignore */ } }); }

/* ---------- 登录跳转护栏 ----------
 * 平台登录是整页跳转。若上游（登录页/回跳地址）反复把页面打回来却始终不带 code，
 * 就会形成「打开 → 跳登录 → 回来 → 再跳登录」的死循环，用户看到的是白屏闪烁。
 * 这里按 tab 记「没带 code 就开页」的次数：两分钟内累计到第 4 次才判定链路走不通，
 * 直接停止重试并把控制权还给用户（纯云端模式没有本地副本可降级，改为阻断提示）。
 * 阈值留到 4 次是为了不误伤正常场景——用户手动回退、刷新几次再登录，不该被当成死循环。
 * 只要某一轮带回了 code（说明登录确实回到了本页），计数立即清零。
 */
var LOGIN_TRIES_KEY = 'recruit:login-tries';
var LOGIN_TRIES_WINDOW = 120000;
var LOGIN_TRIES_MAX = 3;

function hasSsoCodeInUrl() {
  try {
    return new URLSearchParams(window.location.search).getAll('code').length > 0;
  } catch (e) {
    return /[?&]code=/.test(window.location.search || '');
  }
}

function readLoginTries() {
  try {
    var o = JSON.parse(sessionStorage.getItem(LOGIN_TRIES_KEY) || '{}');
    if (!o || !o.t || Date.now() - o.t > LOGIN_TRIES_WINDOW) return 0;
    return Number(o.n) || 0;
  } catch (e) { return 0; }
}

function bumpLoginTries() {
  try {
    sessionStorage.setItem(LOGIN_TRIES_KEY, JSON.stringify({ n: readLoginTries() + 1, t: Date.now() }));
  } catch (e) { /* ignore */ }
}

function clearLoginTries() {
  try { sessionStorage.removeItem(LOGIN_TRIES_KEY); } catch (e) { /* ignore */ }
}

/* ---------- 登录态失效 ----------
 * 平台 token 是 JWT。刷新页面时 loginCloud() 有一条「本地有会话就一个请求都不打」的捷径，
 * token 过期时这条捷径会把过期登录态照样当成有效 → 界面显示已连接，但每个数据请求都
 * 401 400001「令牌验证失败」，且不会跳登录页。这里补两处：
 *   1) 启动前先看过期时间，过期就先清本应用会话，逼 loginCloud 走完整登录链路；
 *   2) 运行期任何数据请求被判为认证失败，清会话并重走登录（SDK 会 401 → 跳平台登录）。
 * 只清本应用会话（logoutCloud），平台 token 归平台管，不擅自删。
 */
/* 向 SDK 要当前的 `Authorization`（而不是自己去读 IDATA-* 会话键：那些键由 SDK 维护，
   业务代码手写会与换票流程打架，登录闸门也会拦）。解 JWT 的 exp 判断是否过期。 */
function tokenExpired() {
  /* 自托管数据面不签平台 JWT：没有可过期的登录态，恒返回 false。
     （保留函数是为了不打断调用点；将来接回平台鉴权时只改这里。） */
  return Promise.resolve(false);
}

function isAuthError(e) {
  var m = String((e && e.message) || e) + ' ' + String((e && e.code) || '');
  if (/客户端不能为空/.test(m)) return false;   /* 配置问题，重登也修不好，交给错误提示 */
  return /400001|401|令牌|登录态|未登录|unauthorized|未经授权/i.test(m);
}

var reauthing = false;
function reauth(reason) {
  if (reauthing) return;
  reauthing = true;
  status = 'login';
  lastError = reason || '登录已失效';
  emit();
  logoutCloud().catch(function () { }).then(function () {
    bootPromise = null;          /* 允许重新走一次完整登录 */
    return boot();
  }).catch(function () {
    /* 正在整页跳转平台登录，界面已切到登录门禁，这里不再抛 */
  }).then(function () { reauthing = false; });
}

/* ---------- 会话内查询 ---------- */
function run(work) {
  if (status !== 'online') return Promise.reject(new Error('云端未连接'));
  return withSession(work).catch(function (e) {
    if (isAuthError(e)) reauth(String((e && e.message) || e));
    throw e;
  });
}

function withTimeout(p, ms, msg) {
  return Promise.race([p, new Promise(function (_, rej) {
    window.setTimeout(function () { rej(new Error(msg || '云端连接超时')); }, ms);
  })]);
}

/* ---------- 单条写入 ---------- */
function objFor(cls, id) {
  if (id) return RParse.Object.extend(cls).createWithoutData(id);
  return new (RParse.Object.extend(cls))();
}

function saveRecord(cls, id, fields) {
  var obj = objFor(cls, id);
  Object.keys(fields || {}).forEach(function (k) {
    if (fields[k] === undefined) return;
    obj.set(k, fields[k]);
  });
  return run(function () { return obj.save(); }).then(function (o) { return o.id; });
}

function destroyRecord(cls, id) {
  if (!id) return Promise.resolve();
  /* 自托管数据面：Parse 5.3 的 Object.destroy() 在成功后会对 null 用户做 JSON.stringify
     （pin/unpin 链路）→ toJSON 炸。走 RESTController 发 DELETE，结果语义一致。 */
  return run(function () {
    var RC = RParse.CoreManager && RParse.CoreManager.getRESTController
      ? RParse.CoreManager.getRESTController() : null;
    if (RC && typeof RC.request === 'function') {
      return RC.request('DELETE', 'classes/' + cls + '/' + id, {});
    }
    return RParse.Object.extend(cls).createWithoutData(id).destroy();
  });
}

/* ---------- 启动 ---------- */
var bootPromise = null;

function boot() {
  if (bootPromise) return bootPromise;
  bootPromise = (async function () {
    status = 'connecting';
    emit();
    initCloud(INIT);
    /* token 已过期就先清本应用会话：否则 loginCloud 的刷新捷径会拿过期登录态直接返回 online */
    if (await tokenExpired()) {
      try { await logoutCloud(); } catch (e) { }
    }
    /* 自托管数据面无平台登录态：loginCloud 只是本地起一个匿名的 Parse 会话。 */
    try {
      await withTimeout(loginCloud(), 15000, '云数据服务连接超时');
    } catch (e) {
      throw e;
    }
    clearLoginTries();
    status = 'online';
    emit();
    return { online: true };
  })();
  bootPromise.catch(function () { bootPromise = null; });
  return bootPromise;
}

function goOffline(err) {
  status = 'offline';
  lastError = (err && err.message) || '云端不可用';
  emit();
}

/* 候选人端：按面试码只取这一条面试记录（换设备也能进入） */
async function findSessionByCode(code) {
  if (status !== 'online') return null;
  var c = String(code || '').toUpperCase().replace(/\s/g, '');
  if (!c) return null;
  var q = new RParse.Query(CLS.sessions);
  q.equalTo('code', c);
  var res = await run(function () { return q.first(); });
  return res || null;
}

var Cloud = {
  boot: boot,
  run: run,
  saveRecord: saveRecord,
  destroyRecord: destroyRecord,
  findSessionByCode: findSessionByCode,
  goOffline: goOffline,
  status: function () { return status; },
  tokenExpired: tokenExpired,
  lastError: function () { return lastError; },
  onChange: function (cb) { if (typeof cb === 'function') listeners.push(cb); },
  openId: function () { try { return currentOpenId(); } catch (e) { return null; } },
  init: INIT,
  CLASSES: CLS,
  Parse: RParse
};

window.Cloud = Cloud;
window.Cloud.__ready = true;

/* 本地化已整体废弃：cloud.js 不再把 window.Cloud 换成 LocalDB。
   业务数据与账号（ri_app_users）统一走平台云表，跨设备共享。 */
/* 普通脚本：不需要 export */
