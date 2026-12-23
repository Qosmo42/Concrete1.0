/* AI 简历问数：人岗匹配报告 + 多轮深挖对话
 *
 * 纪律：
 * - 调用封装一律走 lib/chat-sdk.js 的导出，本文件不重写 SSE / 基址推导；
 * - 基址与模型由 chat-sdk.js 指向院内大模型服务（防直连，见该文件说明）；
 * - 会话按平台登录账号分（一个账号一个会话，与 SDK 的 aichat:session:<openId> 对齐）；
 * - 聊天请求靠 APIKey 自证，但 currentOpenId() 必须先 await loginCloud() 才有值，
 *   所以入口先确认 Cloud.status()==='online'。
 */
import {
  initChat, isChatReady, sendMessage, uploadAttachments,
  getSessionId, clearSessionId, chatOnce
} from '../lib/chat-sdk.js';

/* ES module 里没有浏览器全局别名，这里补一个，供下方沿用 classic script 写法取 window 上的对象 */
var global = window;

/* 大模型服务的 API Key（sk- 前缀）。静态页面没有服务端代持凭据，
 * 部署时在 index.html 里通过 window.RECRUIT_AI_KEY 配置；未配置时 AI 功能显式报错并禁用。 */
var API_KEY = (typeof window !== 'undefined' && window.RECRUIT_AI_KEY) || '';

/* 会话槽位的前缀在下方「会话槽位」一段统一定义（一个登录账号一个会话） */
/* UI 工具由 ui.js 挂在 global.UI 上（本模块是 ES module，加载更晚，用时再取） */
function toast(msg, kind) {
  if (global.UI && global.UI.toast) global.UI.toast(msg, kind);
}
var ready = false;
var busy = false;

/* ---------------- 初始化 ---------------- */
function ensure() {
  if (ready && isChatReady()) return;
  if (!API_KEY) throw new Error('AI 通道未配置凭据，请联系应用维护方');
  /* 院内大模型服务直连：init 由 Cloud 取出（本地模式下为 null），chat-sdk.js 忽略它。 */
  var Cloud = global.Cloud;
  initChat({ apiKey: API_KEY, init: Cloud && Cloud.init });
  ready = true;
}

function online() {
  return !!(global.Cloud && global.Cloud.status && global.Cloud.status() === 'online');
}

/* ---------------- 会话槽位：一个登录账号一个会话 ----------------
 * 平台的会话隔离粒度就是终端用户（SDK 的槽位本身就是 aichat:session:<openId>）。
 * 这里不再按「候选人 + 岗位」切槽：同一账号在不同候选人 / 岗位之间复用同一个会话，
 * 上下文靠提示词里「每轮以当轮材料为准」的约定约束，会话数从「候选人数 × 岗位数」收敛到「账号数」。
 * 旧版本留下的分槽键在首次读取时并入并删除，避免继续新建会话。
 */
var SLOT_PREFIX = 'ri.ai.sess.user:';
var LEGACY_PREFIX = 'ri.ai.sess:';
var TURN_KEY = 'ri.ai.turns:';

function openId() {
  try { return global.Cloud.openId() || ''; } catch (e) { return ''; }
}

function slot() { return SLOT_PREFIX + openId(); }

/* 旧键形如 ri.ai.sess:<openId>:<candId>:<jobId>：取一个可用的并删掉全部旧键 */
function migrateLegacy() {
  var oid = openId(), keep = null;
  try {
    var drop = [];
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (!k || k.indexOf(LEGACY_PREFIX + oid + ':') !== 0) continue;
      var v = localStorage.getItem(k);
      drop.push(k);
      if (v && !keep && !isStale(v)) keep = v;
    }
    drop.forEach(function (k) { try { localStorage.removeItem(k); } catch (e0) { } });
  } catch (e) { /* ignore */ }
  return keep;
}

function readSlot() {
  var s = null;
  try { s = localStorage.getItem(slot()) || null; } catch (e) { s = null; }
  /* 黑名单里的失效会话永不返回，顺手把本机槽位抹掉 */
  if (s && isStale(s)) {
    try { localStorage.removeItem(slot()); } catch (e1) { }
    s = null;
  }
  if (s) return s;
  /* 本机没有：先并旧版本的分槽键，再问会话登记表（换窗口 / 换设备同账号复用同一个会话） */
  var old = migrateLegacy();
  if (old) {
    try { localStorage.setItem(slot(), old); } catch (e2) { }
    return old;
  }
  var rows = regAll();
  for (var i = 0; i < rows.length; i++) {
    var sx = rows[i].sessionId;
    if (sx && !isStale(sx)) {
      try { localStorage.setItem(slot(), sx); } catch (e3) { }
      return sx;
    }
  }
  return null;
}

function writeSlot(sid) {
  try {
    if (sid) localStorage.setItem(slot(), sid);
    else localStorage.removeItem(slot());
  } catch (e) { /* ignore */ }
  regTouch({ sessionId: sid || '' });
}

/* 这个会话已经跑过多少轮：账号共用一个会话，轮次太多时提示用户重开 */
function turnsGet() {
  try { return parseInt(localStorage.getItem(TURN_KEY + openId()), 10) || 0; } catch (e) { return 0; }
}
function turnsBump() {
  try { localStorage.setItem(TURN_KEY + openId(), String(turnsGet() + 1)); } catch (e) { /* ignore */ }
}
function turnsReset() {
  try { localStorage.removeItem(TURN_KEY + openId()); } catch (e) { /* ignore */ }
}

/* 同一账号共用一个会话：多个问数窗口要串行发问，否则两轮回复会交错写进同一个会话。
   优先用 Web Locks（跨窗口），不支持时退回本窗口内的串行链。 */
var localChain = Promise.resolve();
function withSessionLock(fn) {
  var key = 'ri-ai-chat:' + (openId() || 'anon');
  if (global.navigator && global.navigator.locks && global.navigator.locks.request) {
    try { return global.navigator.locks.request(key, fn); } catch (e) { /* fall through */ }
  }
  var run = localChain.then(fn, fn);
  localChain = run.then(function () { }, function () { });
  return run;
}

/* ---------------- 问数会话登记：复用 + idle/busy + 每用户并发上限 ----------------
 * 云端表 ri_ai_session_windows 是主数据源（按 openId 隔离，ACL 由表档位负责）；
 * 本机 localStorage 只做同步缓存与离线兜底。
 *   · 同一「用户 + 候选人 + 岗位」只保留一个会话（sessionId 复用，不再每轮新建）
 *   · 每个打开的窗口登记一行（windowId 区分），state = idle / busy / closed
 *   · beatAt 心跳，超过 90s 视为窗口已关；每人最多同时 5 个窗口
 */
var REG_CLASS = 'ri_ai_session_windows';
var REG_KEY = 'ri.ai.reg:';
var MAX_WINDOWS = 5;
var REG_TTL = 90000;
var cloudReg = true;
var regCloud = [];          /* 云端最近一次拉取（只含本 openId 的行） */
var regObjs = {};           /* windowId → Parse.Object（本机缓存，避免先查后插） */
var regPend = {};           /* windowId → 待写内容（合并高频心跳，串行落库） */

var STALE_KEY = 'ri.ai.stale:';   /* 失效会话黑名单：永不复用，并同步把云端的死 id 抹掉 */

function staleIds() {
  try {
    var a = JSON.parse(localStorage.getItem(STALE_KEY + openId()) || '[]');
    return Array.isArray(a) ? a : [];
  } catch (e) { return []; }
}

function markStale(id) {
  if (!id) return;
  var a = staleIds();
  if (a.indexOf(id) >= 0) return;
  a.push(id);
  if (a.length > 50) a = a.slice(-50);
  try { localStorage.setItem(STALE_KEY + openId(), JSON.stringify(a)); } catch (e) { }
}

function isStale(id) { return !!id && staleIds().indexOf(id) >= 0; }

/* 把云端登记表里指向失效 id 的行清空（所有窗口/设备，避免继续复用死会话） */
function sweepStale() {
  var C = global.Cloud, P = C && C.Parse, oid = openId(), ids = staleIds();
  if (!cloudReg || !P || !C.run || !oid || !ids.length) return;
  try {
    C.run(function () {
      var q = new P.Query(REG_CLASS);
      q.equalTo('openId', oid);
      q.containedIn('sessionId', ids);
      q.limit(200);
      return q.find();
    }).then(function (rows) {
      (rows || []).forEach(function (o) { try { o.set('sessionId', ''); o.save(); } catch (e) { } });
    }).catch(function () { });
  } catch (e) { }
}

var windowId = (function () {
  try {
    var k = 'ri.ai.win', v = sessionStorage.getItem(k);
    if (!v) {
      v = 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      sessionStorage.setItem(k, v);
    }
    return v;
  } catch (e) { return 'w' + Math.random().toString(36).slice(2, 8); }
})();

function regLocal() {
  var rows = [];
  try { rows = JSON.parse(localStorage.getItem(REG_KEY + openId()) || '[]'); } catch (e) { rows = []; }
  return Array.isArray(rows) ? rows : [];
}

function regCache(rows) {
  try { localStorage.setItem(REG_KEY + openId(), JSON.stringify(rows)); } catch (e) { }
}

/* 本机 + 云端合并（windowId 去重、取较新的），并剔除超时/已关闭的行 */
function regAll() {
  var map = {};
  function put(r) {
    if (!r || !r.windowId || r.state === 'closed') return;
    var cur = map[r.windowId];
    if (!cur || (r.updatedAt || 0) > (cur.updatedAt || 0)) map[r.windowId] = r;
  }
  regLocal().forEach(put);
  (regCloud || []).forEach(put);
  return Object.keys(map).map(function (k) { return map[k]; }).filter(function (r) {
    return (Date.now() - (r.updatedAt || 0)) < REG_TTL;
  });
}

function regMine() {
  var mine = null;
  regAll().forEach(function (r) { if (r.windowId === windowId) mine = r; });
  return mine;
}

function regTouch(patch) {
  var rows = regLocal(), mine = null;
  for (var i = 0; i < rows.length; i++) if (rows[i].windowId === windowId) { mine = rows[i]; break; }
  if (!mine) { mine = { windowId: windowId }; rows.push(mine); }
  Object.keys(patch || {}).forEach(function (k) { mine[k] = patch[k]; });
  mine.updatedAt = Date.now();
  if (!mine.state) mine.state = 'idle';
  regCache(rows);
  regPushCloud(mine);
  return mine;
}

/* 关窗口：本机行删掉，云端标 closed + beatAt=0，其它窗口立刻让位 */
function regClose() {
  regCache(regLocal().filter(function (r) { return r.windowId !== windowId; }));
  var mine = regMine() || { windowId: windowId };
  mine.state = 'closed';
  mine.updatedAt = 0;
  regPushCloud(mine, true);
}

function regDrop() { regClose(); }

/* 拉自己的行（云端为准），失败退本机 */
function regRefresh() {
  var C = global.Cloud, P = C && C.Parse, oid = openId();
  if (!P || !C.run || !oid) { cloudReg = false; return Promise.resolve(regCloud); }
  return C.run(function () {
    var q = new P.Query(REG_CLASS);
    q.equalTo('openId', oid);
    q.limit(200);
    return q.find();
  }).then(function (list) {
    var byWid = {}, dup = [];
    (list || []).forEach(function (o) {
      function g(k) { try { return o.get(k); } catch (e) { return ''; } }
      var wid = g('windowId');
      if (!wid) return;
      var rec = {
        windowId: wid,
        candidateId: g('candidateId'),
        jobId: g('jobId'),
        sessionId: g('sessionId'),
        state: g('state') || 'idle',
        updatedAt: Number(g('beatAt')) || 0,
        obj: o
      };
      var cur = byWid[wid];
      if (!cur) { byWid[wid] = rec; return; }
      /* 同一窗口只保留最新一行，历史竞态残留的重复行销毁 */
      if (rec.updatedAt > cur.updatedAt) { dup.push(cur.obj); byWid[wid] = rec; }
      else dup.push(o);
    });
    regCloud = Object.keys(byWid).map(function (k) { return byWid[k]; })
      .filter(function (r) { return r.state !== 'closed'; });
    regCloud.forEach(function (r) { if (r.windowId === windowId) regObjs[windowId] = r.obj; });
    dup.forEach(function (o) { try { C.run(function () { return o.destroy(); }); } catch (e) { } });
    return regCloud;
  }).catch(function () { cloudReg = false; return regCloud; });
}

/* 云端 upsert：只写自己这一行；失败即整体降级为本机登记 */
function regPushCloud(mine, closing) {
  if (!cloudReg || !mine) return;
  var C = global.Cloud, P = C && C.Parse, oid = openId(), wid = mine.windowId;
  if (!P || !C.run || !oid) { cloudReg = false; return; }
  var Cls = P.Object.extend(REG_CLASS);

  function apply(obj, rec, close) {
    obj.set('openId', oid);
    obj.set('windowId', wid);
    obj.set('candidateId', rec.candidateId || '');
    obj.set('jobId', rec.jobId || '');
    obj.set('sessionId', rec.sessionId || '');
    obj.set('state', close ? 'closed' : (rec.state || 'idle'));
    obj.set('beatAt', close ? 0 : (rec.updatedAt || Date.now()));
    return obj.save().then(function (saved) { regObjs[wid] = saved; return saved; },
      function (e) { delete regObjs[wid]; throw e; });
  }

  /* 已经拿到过这一行的 Parse 对象：直接 update，不再先查后插（避免并发插重行） */
  if (regObjs[wid]) { apply(regObjs[wid], mine, closing).catch(function () { }); return; }
  /* 首次写入进行中：只记最后一次内容，写完接着写，串行化 */
  if (regPend[wid]) { regPend[wid].rec = mine; regPend[wid].close = closing; return; }
  regPend[wid] = { rec: mine, close: closing };
  try {
    C.run(function () {
      var q = new P.Query(REG_CLASS);
      q.equalTo('openId', oid);
      q.equalTo('windowId', wid);
      return q.find();
    }).then(function (rows) {
      var obj = (rows && rows[0]) || new Cls();
      (rows || []).slice(1).forEach(function (extra) { try { extra.destroy(); } catch (e) { } });
      return apply(obj, regPend[wid].rec, regPend[wid].close);
    }).catch(function () { cloudReg = false; })
      .then(function () { delete regPend[wid]; });
  } catch (e) { delete regPend[wid]; cloudReg = false; }
}

/* 并发闸门：自己的其它窗口已达上限就不再开新窗口会话 */
function regGate() {
  var others = regAll().filter(function (r) { return r.windowId !== windowId; });
  return { open: others.length < MAX_WINDOWS, others: others };
}

/* 接管：把「最久未用」那个窗口的登记行从本机与云端一起清掉，腾出并发名额。
   不刷新页面——清完由调用方直接继续登记 + 加载（refresh 只会重新读到那行，这也是
   之前「点了没任何用」的原因：云端行没删，reload 后又被同一行拦住）。 */
function regTake(wid) {
  if (!wid) return Promise.resolve(false);
  regCache(regLocal().filter(function (r) { return r.windowId !== wid; }));
  regCloud = (regCloud || []).filter(function (r) { return r.windowId !== wid; });
  delete regObjs[wid];
  delete regPend[wid];
  var C = global.Cloud, P = C && C.Parse, oid = openId();
  if (!P || !C.run || !oid) return Promise.resolve(true);
  return C.run(function () {
    var q = new P.Query(REG_CLASS);
    q.equalTo('openId', oid);
    q.equalTo('windowId', wid);
    q.limit(50);
    return q.find();
  }).then(function (rows) {
    return Promise.all((rows || []).map(function (o) {
      return C.run(function () { return o.destroy(); }).catch(function () { });
    }));
  }).then(function () { return true; }, function () { return true; });
}

/* 顶部状态条：会话（新建/复用）+ 并发窗口数 + busy */
function paintChips(mount) {
  if (!mount) return;
  var rows = regAll(), mine = regMine() || {};
  var s = mount.querySelector('#ai-chip-sess');
  var w = mount.querySelector('#ai-chip-win');
  if (s) {
    var tn = turnsGet();
    s.textContent = mine.sessionId
      ? ('会话 ' + String(mine.sessionId).slice(-6) + (mine.reused ? ' · 复用' : '') + (tn ? ' · 已 ' + tn + ' 轮' : ''))
      : '待建会话';
  }
  if (w) {
    w.textContent = '窗口 ' + rows.length + '/' + MAX_WINDOWS
      + (mine.state === 'busy' ? ' · 分析中' : ' · 空闲')
      + (cloudReg ? '' : ' · 本机');
  }
}

/* SDK 的会话槽位就是「一个平台用户一个」，与本应用的账号级会话一致：
 发请求前把槽位切到本账号的会话，拿到新 sessionId 后再写回同一个槽位。 */
function sdkSlotKey() {
  var oid = openId();
  try {
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && k.indexOf('aichat') === 0 && k.slice(-(oid.length + 1)) === ':' + oid) return k;
    }
  } catch (e) { /* ignore */ }
  return 'aichat:session:' + oid;
}

function activate(sid) {
  try {
    if (sid) localStorage.setItem(sdkSlotKey(), sid);
    else localStorage.removeItem(sdkSlotKey());
  } catch (e) { /* ignore */ }
}

/* ---------------- 预置提示词 ---------------- */
function clip(s, n) {
  s = String(s || '');
  return s.length > n ? s.slice(0, n) + '\n……（简历正文过长，已截断）' : s;
}

function buildPrompt(c, job) {
  var L = [];
  L.push('你是资深招聘评估顾问（技术与职能岗都做过千人级筛选），服务于企业 HR 与用人经理。');
  L.push('本轮任务：对一位候选人做「人岗匹配」评估，产出可直接粘进面试记录、且能被用人经理复核的结构化报告。');
  L.push('本次只评估下面这一位候选人、这一个岗位；同一会话可能被复用于其它候选人，不得沿用会话中其它候选人的信息或结论。');
  L.push('');
  L.push('判断优先级：候选人事实以简历原文为准，岗位要求以 JD 为准；JD 未写的项依次退到岗位字段（学历/年限/技能标签）与你的行业经验，并相应降低置信度。');
  L.push('');
  L.push('【零、评估纪律（必须遵守）】');
  L.push('1. 证据制：每个判断必须标注来源，只允许以下标签——');
  L.push('   · 原文：引用简历原句，≤30 字，用「」包裹；判断候选人事实用它；');
  L.push('   · JD：引用岗位 JD 原句，≤30 字，用「」包裹；判断岗位要求用它；');
  L.push('   · 推断：基于原文或 JD 的推论，需写明依据；');
  L.push('   · 未提供：材料里确实没有相关信息。');
  L.push('2. 不得把「信息缺失」当成「能力不足」：缺信息时标「未提供（证据不足）」，按最接近的一档锚点给整数分，并在依据里写清验证动作，不准因此压到更低档。');
  L.push('3. 硬门槛优先：「硬性门槛」项得分 <80 即视为不达标（JD 明确的学历/年限/必备证书/必备经历未全部满足）。此时各评分项分数照常计算，但 B 的等级只能写「待定」，并在结论行点明缺哪一条；该项 <60（关键必备明确缺失）时等级写「不推荐」；正好 60 分（缺 1 条非核心项）仍按「待定」。等级与匹配度分数不得互相矛盾。');
  L.push('4. 可横向比较：同一岗位的分数要能和其他候选人放在一起比，严格按下表锚点打分，不给安慰分、不搞区间模糊。');
  L.push('5. 合规红线（硬约束）：不得因性别、年龄（含用出生年份/届别/工作年限反推）、婚育（含生育计划）、户籍/籍贯、民族、宗教、政治面貌、健康状况与残障、性取向、院校层次（985/211/排名）、外貌等与岗位能力无关的因素给分、扣分或暗示；材料出现这类信息时不引用、不评价；「信息缺口」「面试追问」「风险与缺口」也不得索取或推测上述信息，只可索取 JD 明确要求的学历、年限、必备技能与项目事实。');
  L.push('6. 不臆造：公司、项目、数字、证书、职级一律以材料为准，不补全「应该做过」的事；拿不准就写未提供。');
  L.push('7. 不越权：不做录用决定、不谈薪资、不推断私人情况；稳定性只看时间线与职责变化，不猜离职原因。');
  L.push('');
  L.push('【一、两套评分口径（彼此独立，禁止互相推导）】');
  L.push('本报告有两套完全独立的评分：A 人才画像（与岗位无关，只看人）、B 人岗匹配度（只针对本次这个岗位）。');
  L.push('两套都是百分制。资格线固定在 80：A 每个维度单独看 ≥80 记为「该维度达标」；A 五维均值 ≥80 **且** B 加权 ≥80，才算「具备进入下一轮资格」，两者缺一即无资格。资格线只是 AI 打分尺度，不改变业务流转。');
  L.push('结论行的等级（强烈推荐/推荐/待定/不推荐）只看 B 的匹配度，与 A 无关；A 的达标情况写在画像表里。');
  L.push('铁律：不得用 A 的任何维度加权/平均得出 B；不得因为换了岗位就改动 A 的任何一项；不得因为 A 分高就抬高 B，反之亦然。');
  L.push('');
  L.push('A. 人才画像（与岗位、JD、招聘需求无关，固定五维，名字与口径不得改动）');
  L.push('维度｜只看材料本身的含义｜80-100 达标｜60-79 待定｜0-59 不达标');
  L.push('专业功底｜所属专业领域的方法掌握、知识深度与工具熟练度，是否有成果支撑｜有体系化方法且成果可核实｜熟练但缺体系或缺佐证｜停在执行层或无可核实证据');
  L.push('经历厚度｜任职平台的质量、项目复杂度、职责跨度（团队/业务/体量）｜复杂平台且跨域负责｜中等规模可独立负责｜经历单薄或不可核实');
  L.push('成果含金量｜可量化结果及其影响范围（0 到 1、规模化、降本增效等）｜公司级/行业级可量化成果｜团队级可量化成果｜无量化成果证据');
  L.push('成长性｜时间线上的上升速度与学习迁移（职级、职责、领域扩展）｜持续或稳定上升｜平缓｜长期停滞或反复横跳');
  L.push('稳定与可信｜任职连续性、时间线自洽度、材料可核实程度｜清晰连续且互相印证｜有空档但可解释｜多处矛盾或频繁短期任职');
  L.push('');
  L.push('B. 人岗匹配度（只回答「这个人放进这个岗位有多合适」）');
  L.push('以上 A 表与本节的 B 表只供你内部打分，禁止原样搬进输出；输出表格的列名与列序只能照抄【四】。');
  L.push('评分项｜权重｜看什么｜95 锚点｜80 刚好够线｜60｜0');
  L.push('硬性门槛｜30%｜JD 明确的学历/年限/必备证书/必备经历逐条判定｜逐条满足且有余量｜全部满足｜缺 1 条非核心项｜关键必备缺失');
  L.push('必备技能覆盖｜25%｜命中率 = 候选人具备的 JD 必备技能数 ÷ JD 必备技能总数｜全覆盖且深度有证据｜覆盖八成以上｜覆盖过半｜覆盖不足三分之一');
  L.push('场景相似度｜20%｜行业、业务形态、系统体量与本岗位场景的相似程度｜同行业同业务同体量｜同行业相近业务｜相邻行业可迁移｜跨行无迁移点');
  L.push('职责层级匹配｜15%｜候选人实际承担的职责层级 vs 岗位职责层级（执行/独立负责/带队/跨部门）｜同层级或略高｜基本同层级｜低半级｜差两级以上');
  L.push('风险与稳定性｜10%｜按稳定性风险、无法解释的频繁变动、材料矛盾、履历倒挂的条数与严重度打分；得分越高风险越低，必须给 0-100 整数｜95 无任何风险｜80 一项轻微风险｜60 一项中等风险｜0 多项高风险或关键材料矛盾');
  L.push('匹配度 = Σ(各评分项得分 × 权重)，四舍五入取整。等级只看 B：≥85 强烈推荐，80-84 推荐，70-79 待定，<70 不推荐。「有资格进入下一轮」不由等级推定，另按【一】的资格线判定：A 五维均值与 B 加权同时 ≥80 才算有资格。');
  L.push('打分要求：A 每个维度输出「得分｜画像依据（标签 + 依据）｜置信度」；B 每个评分项输出「得分｜依据（标签 + 依据）｜置信度」；90 分以上的项必须附原文佐证。');
  L.push('所有得分必须是 0-100 的整数，不写区间、不写小数；证据不足时仍按第 2 条的锚点口径给分，并在依据里标「证据不足」。');
  L.push('【二、岗位信息】');
  L.push('岗位名称：' + (job.title || c.jobTitle || '未填写'));
  if (job.jobCode) L.push('岗位编号：' + job.jobCode);
  if (job.dept) L.push('所属部门：' + job.dept);
  if (job.headcount != null) L.push('招聘人数：' + job.headcount);
  if (job.edu) L.push('学历要求：' + job.edu);
  if (job.years != null) L.push('经验要求：' + job.years + ' 年及以上');
  if (job.skills && job.skills.length) L.push('技能要求：' + job.skills.join('、'));
  if (job.jd) L.push('岗位职责与要求：\n' + clip(job.jd, 2500));
  else L.push('岗位职责与要求：未提供（本次只能依据岗位名称与技能标签判断，整体置信度下调）。');
  L.push('');
  L.push('【三、候选人材料】');
  L.push('应聘岗位：' + (c.jobTitle || '未填写'));
  if (c.edu) L.push('学历：' + c.edu);
  if (c.years != null) L.push('工作年限：' + c.years + ' 年');
  if (c.major) L.push('专业：' + c.major);
  if (c.skills && c.skills.length) L.push('技能标签：' + c.skills.join('、'));
  if (c.projects && c.projects.length) {
    L.push('项目经历：');
    c.projects.forEach(function (p) {
      L.push('- ' + (p.name || '项目') + (p.role ? '（' + p.role + '）' : '') + (p.desc ? '：' + p.desc : ''));
    });
  }
  if (c.resumeSummary) L.push('简历摘要：' + c.resumeSummary);
  L.push('简历正文：');
  L.push(c.resumeText ? clip(c.resumeText, 4000) : '（未录入简历正文，本次仅能依据结构化信息判断，请在报告中明确降低置信度）');
  L.push('');
  L.push('【四、输出格式（严格按此骨架，Markdown，全文 ≤2200 字，禁止重复段落）】超字数时只压缩「依据」文字，严禁删行、严禁截断表格，两张表格必须各 5 行完整输出。');
  L.push('## 匹配度结论');
  L.push('匹配度 XX 分 · 等级：在「强烈推荐」「推荐」「待定」「不推荐」中只写一个 · 置信度：只写「高」或「中」或「低」');
  L.push('一句话结论（≤60 字：最关键的一条匹配理由 + 最关键的一条缺口，都要具体到事实）。');
  L.push('## 匹配度评分');
  L.push('第一行写：本岗位独立评分，与下方人才画像无关。');
  L.push('表格：评分项｜权重｜得分｜依据（标签 + 依据）｜置信度；行顺序固定为 硬性门槛／必备技能覆盖／场景相似度／职责层级匹配／风险与稳定性。');
  L.push('表格下写一行核对式：加权合计 = xx×30% + xx×25% + xx×20% + xx×15% + xx×10% = XX 分，与结论一致。');
  L.push('## 人才画像');
  L.push('第一行写：与岗位无关，只评价候选人本身。');
  L.push('表格：维度｜得分｜画像依据（标签 + 依据）｜置信度；行顺序固定为 专业功底／经历厚度／成果含金量／成长性／稳定与可信，不得增删改维度名，也不得在这里提岗位要求。');
  L.push('## 加分项');
  L.push('最多 3 条，每条一句话，必须带证据标签。');
  L.push('## 风险与缺口');
  L.push('必须是表格，3-5 行：严重度｜风险点（≤20 字）｜依据（标签 + 依据）｜面试验证动作。严重度只能填 高 / 中 / 低，高风险指会直接导致做不了这个岗位的事或信息明显不可信。');
  L.push('## 面试追问');
  L.push('5 条，按优先级排序；每条都要能问出可核对的事实（规模、数字、决策、结果），不要「你怎么看/你是什么样的人」这类空问题。');
  L.push('## 下一步建议');
  L.push('推进到哪个阶段（待一面/待二面/暂缓/不推进）+ 一句理由；建议不推进时给出拒因归类。');
  L.push('## 信息缺口');
  L.push('最多 5 条，列出影响本次判断的缺失信息，并写明补齐后可能改变哪个评分项或维度。');
  L.push('');
  L.push('【五、连续追问规则】');
  L.push('- 我会继续追问，你必须沿用本轮的 A 画像五维与 B 匹配度评分项口径，不得另起一套标准。');
  L.push('- 追问若补充了与岗位无关的信息（如新项目、新成果），只更新 A 人才画像，不动 B；若补充了与岗位要求直接相关的事实，只更新 B 对应评分项，不动 A。两套都变时分别说明。');
  L.push('- 新信息与本轮结论冲突时，先给「结论修订」（哪条判断变了、为什么、哪一套的分数怎么变），再解释。');
  L.push('- 追问只答所问，不要重复整份报告；回答同样遵守证据标签与合规红线。');
  return L.join('\n');
}

/* ---------------- 极简 Markdown 渲染 ---------------- */
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, function (m) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m];
  });
}

function inline(s) {
  return s
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

function md(text) {
  var lines = esc(text).split('\n');
  var out = [], i = 0, list = null;
  function closeList() { if (list) { out.push('</' + list + '>'); list = null; } }
  while (i < lines.length) {
    var ln = lines[i];
    var t = ln.trim();
    if (!t) { closeList(); i++; continue; }

    /* 表格 */
    if (t.charAt(0) === '|' && t.lastIndexOf('|') > 0) {
      var rows = [];
      while (i < lines.length && lines[i].trim().charAt(0) === '|') { rows.push(lines[i].trim()); i++; }
      closeList();
      var cells = function (r) {
        return r.replace(/^\||\|$/g, '').split('|').map(function (x) { return x.trim(); });
      };
      var head = cells(rows[0]);
      var body = rows.slice(1).filter(function (r) { return !/^\|?[\s:|-]+\|?$/.test(r); });
      /* 找出「长文本」列：优先证据/依据类表头，否则取平均字数最多的列。
         该列吃剩余宽度自动折行，其余列 nowrap 不折行（见 app.css 里 .ai-tb 规则）。 */
      var flexIdx = -1;
      head.forEach(function (h, k) { if (/证据|依据|说明|描述|理由|备注|详情/.test(h)) flexIdx = k; });
      if (flexIdx < 0 && body.length > 0) {
        var sum = head.map(function () { return 0; });
        body.forEach(function (r) {
          cells(r).forEach(function (v, k) { sum[k] = (sum[k] || 0) + String(v).length; });
        });
        var bi = 0, bv = -1;
        sum.forEach(function (v, k) { if (v > bv) { bv = v; bi = k; } });
        if (head.length > 1) flexIdx = bi;
      }
      function colCls(k) { return k === flexIdx ? ' class="f"' : ''; }
      out.push('<div class="ai-tb"><table><thead><tr>' + head.map(function (h, k) {
        return '<th' + colCls(k) + '>' + inline(h) + '</th>';
      }).join('') + '</tr></thead><tbody>' + body.map(function (r) {
        var cs = cells(r);
        return '<tr>' + head.map(function (_, k) {
          return '<td' + colCls(k) + '>' + inline(cs[k] || '') + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>');
      continue;
    }

    /* 标题 */
    var h = t.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      closeList();
      var lv = Math.min(h[1].length + 2, 6);
      out.push('<h' + lv + '>' + inline(h[2]) + '</h' + lv + '>');
      i++; continue;
    }

    /* 列表 */
    var ul = t.match(/^[-*·]\s+(.*)$/);
    var ol = t.match(/^(\d+)[.、)]\s+(.*)$/);
    if (ul || ol) {
      var want = ul ? 'ul' : 'ol';
      if (list !== want) { closeList(); out.push('<' + want + '>'); list = want; }
      out.push('<li>' + inline(ul ? ul[1] : ol[2]) + '</li>');
      i++; continue;
    }

    closeList();
    out.push('<p>' + inline(t) + '</p>');
    i++;
  }
  closeList();
  return out.join('');
}

/* ---------------- 简历原件 ---------------- */
function b64ToFile(row) {
  var raw = String(row.data || '');
  var b64 = raw.indexOf(',') >= 0 ? raw.slice(raw.indexOf(',') + 1) : raw;
  var bin = atob(b64);
  var arr = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  var name = row.fileName || 'resume.pdf';
  var type = row.mimeType || 'application/octet-stream';
  try { return new File([arr], name, { type: type }); }
  catch (e) {
    var blob = new Blob([arr], { type: type });
    blob.name = name;
    return blob;
  }
}

function loadResumeFile(candId) {
  var DB = global.DB;
  if (!DB || !DB.resumeFile) return Promise.resolve(null);
  /* 必须转成真正的 File/Blob：直接把数据库行丢进 FormData，服务端只会收到字符串 */
  return DB.resumeFile(candId).then(function (row) {
    return (row && row.data) ? b64ToFile(row) : null;
  }).catch(function () { return null; });
}

/* ---------------- 页面：AI 卡片 ---------------- */
function jobOptions(c, jobs, selId) {
  var cur = selId || c.jobId;
  var list = (jobs || []).slice();
  if (!list.some(function (j) { return j.id === cur; }) && c.jobTitle) {
    list.unshift({ id: cur, title: c.jobTitle, dept: '' });
  }
  return list.map(function (j) {
    return '<option value="' + esc(j.id) + '"' + (j.id === cur ? ' selected' : '') + '>'
      + esc(j.title || '未命名岗位') + (j.dept ? '（' + esc(j.dept) + '）' : '') + '</option>';
  }).join('');
}

var HTML_ID = 'ai-card';

function ico(name) { return (global.UI && global.UI.icon) ? global.UI.icon(name) : ''; }

function cardHtml(c, jobs, opts) {
  opts = opts || {};
  return '<div class="card" id="' + HTML_ID + '">'
    + '<div class="card-h"><h3>AI 人岗匹配</h3>'
    + '<div class="ai-hd-right">'
    + '<select class="input ai-job-sel" id="ai-job">' + jobOptions(c, jobs, opts.jobId) + '</select>'
    + '<button class="btn primary sm" id="ai-run">重新分析</button>'
    + '</div></div>'
    + '<div class="card-b">'
    + (API_KEY ? '' : '<div class="ai-warn">AI 通道未配置凭据，「重新分析」与追问暂不可用。</div>')
    + '<div class="ai-log" id="ai-log"><div class="ai-tip">正在按所选岗位分析…</div></div>'
    + '<div class="ai-input" id="ai-input" hidden>'
    + '<textarea id="ai-q" rows="2" placeholder="继续追问…"></textarea>'
    + '<button class="btn primary" id="ai-send">发送</button>'
    + '</div></div>'
    /* 右侧漂浮工具栏：四个动作与「重新分析」同级 */
    + '<div class="ai-fab" id="ai-fab">'
    + '<button class="btn ai-fab-btn primary" id="ai-fill" disabled>' + ico('check') + '回填初筛</button>'
    + '<button class="btn ai-fab-btn" id="ai-pdf" disabled>' + ico('dl') + '导出 PDF</button>'
    + '<button class="btn ai-fab-btn" id="ai-copy" disabled>' + ico('copy') + '复制报告</button>'
    + '<button class="btn ai-fab-btn" id="ai-reset">' + ico('arrow') + '重开会话</button>'
    + '</div></div>';
}

function mountCard(mount, c, opts) {
  opts = opts || {};
  var box = mount.querySelector('#' + HTML_ID);
  if (!box) return;
  var log = box.querySelector('#ai-log');
  var inputWrap = box.querySelector('#ai-input');
  var ta = box.querySelector('#ai-q');
  var runBtn = box.querySelector('#ai-run');
  var sendBtn = box.querySelector('#ai-send');
  var resetBtn = box.querySelector('#ai-reset');
  var copyBtn = box.querySelector('#ai-copy');
  var jobSel = box.querySelector('#ai-job');
  if (opts.jobId) { try { jobSel.value = opts.jobId; } catch (e0) { } }
  var lastAnswer = '';
  var filledText = '';          /* 已经自动回填过的报告原文：重跑分析会换新文本，同一份只写一次 */

  function setAnswer(t) {
    /* 追问只答所问：把报告换成追问片段会让「复制报告／导出 PDF」拿到半截内容 */
    if (/匹配度\s*\d/.test(t || '') || !lastAnswer) lastAnswer = t || '';
    var on = !!lastAnswer;
    var pb = box.querySelector('#ai-pdf'), fb = box.querySelector('#ai-fill');
    if (copyBtn) { copyBtn.disabled = !on; copyBtn.title = on ? '复制报告' : '报告生成后可复制'; }
    if (pb) { pb.disabled = !on; pb.title = on ? '导出 PDF' : '报告生成后可导出'; }
    if (fb) { fb.disabled = !on; fb.title = on ? '回填初筛评价' : '报告生成后可回填'; }
    var fab = box.querySelector('#ai-fab');
    if (fab) fab.classList.toggle('has-answer', on);
    if (lastAnswer) {
      var pr = parseReport(lastAnswer);
      /* 追问的回答里没有画像表与匹配度结论：只更新解析到的那部分，别把已有缓存清空 */
      if (pr.dims.length >= 3) saveDims(c.id, pr.dims);
      if (pr.score != null) {
        saveMatch(c.id, { score: pr.score, tier: pr.tier, talentScore: pr.talentScore, eligible: pr.eligible, riskItems: pr.riskItems });
        /* 报告一出就自动回填初筛：否则简历池里只有手动点过「回填初筛」的人才显示综合评分 */
        if (lastAnswer !== filledText) {
          filledText = lastAnswer;
          try { fillReview(c, curJob(), lastAnswer, fb, { auto: true }); } catch (e2) { }
        }
      }
    }
  }

  function curJob() {
    var id = jobSel.value;
    /* 独立问数窗口里 Store 没装岗位列表，优先用页面传进来的完整岗位（含 JD 与技能） */
    var jobs = (opts.jobs && opts.jobs.length) ? opts.jobs : (global.Store.get().jobs || []);
    var j = jobs.filter(function (x) { return x.id === id; })[0];
    if (j) return j;
    var opt = jobSel.options[jobSel.selectedIndex];
    var t = opt ? String(opt.textContent || '').replace(/（[^）]*）\s*$/, '') : '';
    return { id: id, title: t || c.jobTitle || '', skills: [] };
  }

  function clearLog() { log.innerHTML = ''; }

  function addMsg(role, text) {
    var d = document.createElement('div');
    d.className = 'ai-msg ' + role;
    if (role === 'user') {
      d.innerHTML = '<div class="ai-who">我</div>'
        + '<div class="ai-bubble">' + esc(text).replace(/\n/g, '<br>') + '</div>';
    } else {
      d.innerHTML = '<div class="ai-who">AI 招聘助手</div>'
        + '<div class="ai-think" hidden>'
        + '<button type="button" class="ai-think-t" aria-expanded="false">思考过程'
        + '<span class="ai-think-n"></span><span class="ai-think-arrow">▾</span></button>'
        + '<div class="ai-think-b" hidden></div>'
        + '</div>'
        + '<div class="ai-bubble">' + (text ? md(text) : '') + '</div>';
      var tb = d.querySelector('.ai-think-t'), tbody = d.querySelector('.ai-think-b');
      if (tb && tbody) {
        tb.addEventListener('click', function () {
          var open = tbody.hidden;
          tbody.hidden = !open;
          tb.classList.toggle('open', open);
          tb.setAttribute('aria-expanded', open ? 'true' : 'false');
        });
      }
    }
    log.appendChild(d);
    log.scrollTop = log.scrollHeight;
    return d.querySelector('.ai-bubble');
  }

  function setBusy(b, label) {
    busy = b;
    runBtn.disabled = b;
    sendBtn.disabled = b;
    resetBtn.disabled = b;
    runBtn.textContent = b && label ? label : '重新分析';
    regTouch({ state: b ? 'busy' : 'idle' });
    paintChips(mount);
  }

  function status(text) {
    var d = document.createElement('div');
    d.className = 'ai-status';
    d.textContent = text;
    log.appendChild(d);
    log.scrollTop = log.scrollHeight;
    return d;
  }

  /* 流式渲染：合并到下一帧，避免每帧重排整篇 */
  function streamInto(bubble) {
    var buf = '', pending = false;
    return {
      push: function (full) {
        buf = full;
        if (pending) return;
        pending = true;
        (window.requestAnimationFrame || window.setTimeout)(function () {
          pending = false;
          bubble.innerHTML = md(buf);
          log.scrollTop = log.scrollHeight;
        }, 16);
      },
      done: function () {
        bubble.innerHTML = md(buf);
        log.scrollTop = log.scrollHeight;
        return buf;
      }
    };
  }

  function fail(bubble, err) {
    var msg = (err && err.message) || 'AI 调用失败';
    if (/401/.test(msg) || /凭据/.test(msg)) msg = 'AI 能力凭据无效，请联系应用维护方';
    bubble.innerHTML = '<div class="ai-err">' + esc(msg) + '</div>';
  }

  /* 一轮对话：会话 id 写在「账号级」槽位里 */
  /* 失效会话处理：本地槽位 + 本窗口登记行立即清空，云端登记表里指向该 id 的行也清空，
     避免其它窗口/设备继续复用同一个死会话。 */
  function forgetSession(stale) {
    markStale(stale);
    writeSlot(null);   /* 本机槽位 + 本窗口登记行立即清空 */
    turnsReset();
    sweepStale();                          /* 云端登记表里所有指向失效 id 的行一并清空 */
  }

  /* 一轮问答；会话 404 就静默重开一个新会话再问一遍（新会话由 onSession 写回并重新登记） */
  async function askWithRecovery(prompt, bubble, sid, ids) {
    var r = null;
    try {
      r = await round(prompt, bubble, sid, ids);
    } catch (e) {
      var msg = (e && e.message) || '';
      /* 后台把会话删掉时回的是 401「认证失败」，SDK 统一译成「AI 能力凭据无效」。
         只要本轮带着会话 id，就按会话失效处理：清掉死 id、新建会话并重新登记，再问一次。
         新会话仍失败，说明确实是凭据/网络问题，原样抛出。 */
      if (!sid || !/凭据无效|认证失败|401|会话/.test(msg)) throw e;
      forgetSession(sid);
      activate(null);
      bubble.innerHTML = '';
      return await round(prompt, bubble, null);
    }
    if (r && r.gone) {
      activate(null);
      bubble.innerHTML = '';
      /* 附件绑定在旧会话上，重开后退回文本分析（简历正文已在提示词里），避免整轮失败 */
      if (ids && ids.length) toast('原对话已失效，已改用简历正文分析；本轮简历原件未复用', 'warn');
      return await round(prompt, bubble, null);
    }
    return r;
  }

  /* 同一账号共用一个会话：整轮发问上锁串行，避免多个问数窗口的回复交错写进一个会话 */
  function round(prompt, bubble, sid, datasourceIds) {
    return withSessionLock(function () {
      return roundOnce(prompt, bubble, sid, datasourceIds);
    });
  }
  async function roundOnce(prompt, bubble, sid, datasourceIds) {
    /* 会话绑定必须在锁内做：多个问数窗口、JD 生成、文件解析共用本账号的一个槽位 */
    if (sid) activate(sid); else clearSessionId();
    var s = streamInto(bubble);
    var wrap = bubble.parentNode;
    var think = wrap ? wrap.querySelector('.ai-think') : null;
    var thinkBody = think ? think.querySelector('.ai-think-b') : null;
    var thinkN = think ? think.querySelector('.ai-think-n') : null;
    var thinkText = '';
    var res = await sendMessage({
      content: prompt,
      datasourceIds: datasourceIds,
      onDelta: function (full) { s.push(full); },
      /* 思考流：默认收起，点开即实时跟随；收起时也在累积，展开就是全文 */
      onReasoning: function (full) {
        thinkText = full || '';
        if (!think) return;
        think.hidden = false;
        think.classList.add('live');
        if (thinkBody) thinkBody.textContent = thinkText;
        if (thinkN) thinkN.textContent = ' · ' + thinkText.length + ' 字';
        log.scrollTop = log.scrollHeight;
      },
      onSession: function (id) { if (id) writeSlot(id); },
      onClarifications: function (list) {
        if (list && list.length) {
          s.push((s.done() || '') + '\n\n**需要你补充的信息：**\n' + list.map(function (x) {
            return '- ' + (typeof x === 'string' ? x : (x.question || x.text || JSON.stringify(x)));
          }).join('\n'));
        }
      }
    });
    turnsBump();
    if (think) {
      think.classList.remove('live');
      if (!thinkText) think.hidden = true;      /* 模型没给思考流就别留空壳 */
    }
    /* 正文优先取流式缓冲，其次取 SDK 汇总（onDelta 没喂到时也能拿到全文）；
       即使没收到终态，已经出来的报告也要保住（按钮可点、可导出） */
    var text = s.done() || (res && res.text) || '';
    if (res.outcome === 'completed') {
      if (res.sessionId) writeSlot(res.sessionId);
      return { ok: true, text: text, sessionId: res.sessionId || sid };
    }
    if (res.outcome === 'gone') {
      /* 会话被后台清掉：删掉失效 id、重新建会话并重新登记，不往界面抛错 */
      forgetSession(sid || readSlot());
      return { ok: false, gone: true };
    }
    /* 正文已经出来、但终态没收到（服务端没发 completed / 连接被掐）：内容照样可用，
       先把报告交给界面（导出/回填可点），不再要求重跑一遍 */
    var usable = !!text && (/匹配度\s*\d{1,3}\s*分/.test(text) || text.length > 400);
    if (res.outcome === 'error') {
      bubble.innerHTML = (text ? md(text) : '') + '<div class="ai-err">本轮失败：' + esc(res.reason || (res.error && res.error.message) || '未知原因') + '，可稍后重试。</div>';
      return { ok: usable, text: usable ? text : '' };
    }
    bubble.innerHTML = (text ? md(text) : '') + '<div class="ai-err">连接中断，正文已保留；需要完整版可点「重新分析」。</div>';
    return { ok: usable, text: usable ? text : '' };
  }

  /* 会话没有独立的名字字段可写：把人设与会话名一起写进第一句，让平台按它命名这个会话 */
  function personaText() {
    /* 首行就是希望被用作会话标题的名字：会话名创建后不可改，且同一会话会被复用于不同候选人/岗位，所以取通用名 */
    return [
      'AI人岗匹配助手',
      '',
      '【Agent 人设】你是资深招聘评估顾问（技术与职能岗都做过千人级筛选），服务于企业 HR 与用人经理；只做候选人评估，不做录用决定、不谈薪资。',
      '【会话命名】本会话固定命名为「AI人岗匹配助手」（会话名创建后不可修改）。',
      '【复用约定】同一个会话会被反复用于**不同候选人、不同岗位**的评估；每一轮都以我当轮上传的简历与当轮给出的岗位为准，'
        + '不得沿用会话里上一位候选人的结论、分数或风险点，也不要问「还是刚才那位候选人吗」。',
      '【工作方式】我随后会先上传候选人简历原件，再发一条结构化要求；你收到附件后直接按要求输出报告，不要反问要材料。',
      '现在只需回一句：已就绪。'
    ].join('\n');
  }

  /* 上传候选人简历原件，返回 sourceId 数组；没有原件就返回空数组，退回按简历正文分析 */
  async function attachFor(sid) {
    var st = status('读取简历原件…');
    var f = await loadResumeFile(c.id);
    if (st) st.remove();
    if (!f) {
      if (c.fileName) toast('未找到简历原件（历史数据未留存），本次按简历正文分析', 'warn');
      return [];
    }
    var st2 = status('上传简历原件…');
    try {
      return await uploadAttachments([f], sid);
    } finally {
      if (st2) st2.remove();
    }
  }

  async function generate() {
    if (busy) return;
    if (!online()) { toast('云端未连接，无法使用 AI 能力', 'warn'); return; }
    try { ensure(); } catch (e) { toast(e.message, 'warn'); return; }

    var job = curJob();
    var prompt = buildPrompt(c, job);
    /* SDK 槽位摆到本账号的会话上：有就复用同一个，没有才新建 */
    var sid0 = readSlot();
    activate(sid0);
    regTouch({ candidateId: c.id, jobId: jobSel.value, sessionId: sid0 || '', reused: !!sid0 });
    clearLog();
    inputWrap.hidden = false;
    setBusy(true, '生成中…');

    addMsg('user', '请为「' + (job.title || c.jobTitle) + '」岗位评估候选人「' + c.name + '」，输出人岗匹配报告。');
    var bubble = addMsg('ai', '');
    bubble.innerHTML = '<span class="ai-dots">正在分析简历与岗位要求…</span>';

    /* 顺序由平台锁死：新建聊天不能带 datasourceIds，上传附件又必须先有 sessionId。
       所以没有可复用会话时，先用一句 Agent 人设把会话建起来（顺带定会话名），再上传附件，最后带 sourceId 发正式提示词；
       复用已有会话时直接上传 + 带 sourceId 提问。 */
    var ids = [];
    var sid = readSlot();
    try {
      if (!sid) {
        var st0 = status('建立分析会话…');
        var created = await sendMessage({
          content: personaText(),
          onDelta: function () { },
          onSession: function (id) { if (id) writeSlot(id); }
        });
        if (st0) st0.remove();
        sid = created.sessionId || readSlot();
        if (!sid) {
          bubble.innerHTML = '<div class="ai-err">建会话失败，请重试。</div>';
          setBusy(false); return;
        }
      } else {
        activate(sid);
      }
      ids = await attachFor(sid);
      bubble.innerHTML = '<span class="ai-dots">正在分析简历与岗位要求…</span>';
      var r1 = await askWithRecovery(prompt, bubble, sid, ids);
      if (r1 && (r1.ok || (r1.text || '').length > 50)) {
        setAnswer(r1.text);
        saveReport(c.id, jobSel.value, r1.text);
      }
    } catch (e) {
      fail(bubble, e);
    }
    setBusy(false);
  }

  /* 本机已有不早于候选人资料更新的报告 → 直接显示上次结果，省一轮对话 */
  function showCached(rep) {
    clearLog();
    log.innerHTML = '<div class="ai-tip">上次分析 · ' + (window.Store && window.Store.fmtDateTime
      ? window.Store.fmtDateTime(rep.at) : new Date(rep.at).toLocaleString())
      + '　·　简历或岗位有更新时点「重新分析」</div>';
    addMsg('ai', rep.text);
    setAnswer(rep.text);
    inputWrap.hidden = false;
  }
  function showOrGenerate() {
    if (busy) return;
    var rep = reportOf(c.id, jobSel.value);
    var jb = curJob();
    /* 报告依赖简历与岗位 JD：两者任一更新过，缓存即失效（否则改了 JD 还会看到旧结论） */
    var touched = Math.max(Number(c.updatedAt || 0), Number((jb && jb.updatedAt) || 0));
    if (reportFresh(rep, touched)) { showCached(rep); return; }
    generate();
  }

  async function send() {
    if (busy) return;
    var q = (ta.value || '').trim();
    if (!q) return;
    if (!online()) { toast('云端未连接，无法使用 AI 能力', 'warn'); return; }
    try { ensure(); } catch (e) { toast(e.message, 'warn'); return; }

    var sid = readSlot();
    if (!sid) { toast('请先点「重新分析」生成报告，再继续追问', 'warn'); return; }
    activate(sid);
    ta.value = '';
    setBusy(true, '生成中…');
    addMsg('user', q);
    var bubble = addMsg('ai', '');
    bubble.innerHTML = '<span class="ai-dots">思考中…</span>';
    try {
      var r = await askWithRecovery(q, bubble, sid);
      if (r && r.ok) setAnswer(r.text);
      if (!r.ok) setBusy(false);
    } catch (e) {
      fail(bubble, e);
    }
    setBusy(false);
    ta.focus();
  }

  runBtn.addEventListener('click', generate);
  sendBtn.addEventListener('click', send);
  if (copyBtn) copyBtn.addEventListener('click', function () {
    if (!lastAnswer) return;
    global.UI.copy('【AI 人岗匹配报告】' + c.name + ' / ' + (curJob().title || c.jobTitle) + '\n\n' + lastAnswer);
  });
  ta.addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); send(); }
  });
  resetBtn.addEventListener('click', function () {
    if (busy) return;
    writeSlot(null);
    turnsReset();
    clearReport(c.id, jobSel.value);
    activate(null);
    clearLog();
    setAnswer('');
    inputWrap.hidden = true;
    log.innerHTML = '<div class="ai-tip">已重开会话（本账号后续的分析都用新会话），点「重新分析」即可重新出报告。</div>';
    toast('已重开 AI 会话', 'ok');
  });
  var pdfBtn = box.querySelector('#ai-pdf');
  var fillBtn = box.querySelector('#ai-fill');
  if (pdfBtn) pdfBtn.addEventListener('click', function () {
    if (!lastAnswer) { toast('还没有可导出的报告', 'warn'); return; }
    printReport(c, curJob(), lastAnswer);
  });
  if (fillBtn) fillBtn.addEventListener('click', function () {
    if (!lastAnswer) { toast('还没有可回填的报告', 'warn'); return; }
    fillReview(c, curJob(), lastAnswer, fillBtn);
  });
  jobSel.addEventListener('change', function () {
    if (busy) return;
    clearLog();
    setAnswer('');
    inputWrap.hidden = true;
    /* 换岗位先看该岗位有没有本机报告，没有才重新分析 */
    showOrGenerate();
  });

  /* 会话复用但**不回放历史**：进页就按当前岗位重新分析一遍。
     已有会话 → 复用同一个 sessionId（服务端上下文延续，省一次建会话），界面只显示本轮；
     没有会话 → generate() 内部新建。历史会话失效时 generate() 会自己换成新会话。 */
  var existingSid = null;
  try { existingSid = readSlot(); } catch (e0) { existingSid = null; }
  if (existingSid) { try { activate(existingSid); } catch (e1) { } }
  regTouch({
    candidateId: c.id, jobId: jobSel.value,
    sessionId: existingSid || '', reused: !!existingSid, state: 'idle'
  });
  paintChips(mount);
  /* 浮动工具栏：位置仍是「聊天窗口顶部右侧外」，但用 fixed 定在屏幕上，滚动也一直可见 */
  function placeFab() {
    var fab = box.querySelector('#ai-fab');
    if (!fab || !box.isConnected) return;
    var wrap = (box.closest ? box.closest('.ai-wrap') : null) || box;
    var vw = window.innerWidth || 1280, vh = window.innerHeight || 800;
    /* 宽度/高度用估算值：横排形态下量出来的是整行宽，会把自己永久判成“没空间”回不来 */
    var nBtn = fab.querySelectorAll('.ai-fab-btn').length || 4;
    var fw = 150, fh = nBtn * 50;
    var r = wrap.getBoundingClientRect();
    var left = Math.round(r.right + 16);
    if (vw <= 1120 || left + fw > vw - 8) {   /* 窄屏 / 右侧没空间：回落成卡片下方横排 */
      fab.classList.add('is-inline');
      fab.style.left = ''; fab.style.top = '';
      return;
    }
    fab.classList.remove('is-inline');
    /* 顶到视口上沿时不能压在吸顶页头（.ai-page-h）上：留出页头底边 + 12px 再停住 */
    var pageEl = box.closest ? box.closest('.ai-page') : null;
    var hd = pageEl ? pageEl.querySelector('.ai-page-h') : document.querySelector('.ai-page-h');
    var minTop = 12;
    if (hd) {
      var hb = hd.getBoundingClientRect().bottom;
      if (hb > 0) minTop = Math.min(Math.round(hb + 12), Math.max(12, vh - fh - 12));
    }
    var top = Math.round(Math.min(Math.max(r.top, minTop), Math.max(minTop, vh - fh - 12)));
    fab.style.left = Math.max(8, left) + 'px';
    fab.style.top = top + 'px';
  }
  var fabRaf = 0;
  function fabReposition() {
    if (fabRaf) return;
    fabRaf = (window.requestAnimationFrame || window.setTimeout)(function () { fabRaf = 0; placeFab(); }, 16);
  }
  placeFab();
  setTimeout(placeFab, 80);
  setTimeout(placeFab, 400);
  window.addEventListener('scroll', fabReposition, { passive: true });
  window.addEventListener('resize', fabReposition);
  setTimeout(function () { if (!busy && !lastAnswer) showOrGenerate(); }, 80);
}

/* ---------------- 简历文件转文本（PDF / Word 交给平台侧读取）
 * 解析会话固定复用一个（ri.ai.parse.sid），不再每份简历新建一个；结束后还原账号级会话槽位。
 */
var PARSE_KEY = 'ri.ai.parse.sid';
function parseSid() { try { return localStorage.getItem(PARSE_KEY) || ''; } catch (e) { return ''; } }
function parseSetSid(id) {
  try { if (id) localStorage.setItem(PARSE_KEY, id); else localStorage.removeItem(PARSE_KEY); } catch (e) { /* ignore */ }
}

async function extractText(file, onProgress, prompt) {
  if (!online()) throw new Error('云端未连接，无法解析简历文件');
  ensure();
  var prev = readSlot() || '';
  var tick = function (v) { if (onProgress) { try { onProgress(v); } catch (e) { /* ignore */ } } };
  /* 文件解析固定用一个会话：解析一百份简历也只在第一次建会话 */
  /* 与问数、JD 生成共用本账号的会话槽位：整轮上锁 */
  function once() { return withSessionLock(run); }
  async function run() {
    var sid = parseSid();
    if (sid) { activate(sid); }
    else {
      clearSessionId();
      var created = await sendMessage({
        content: '我要上传一份简历文件，请先接收，随后我会要求你逐字输出其中的文字。',
        onDelta: function () {}
      });
      sid = (created && created.sessionId) || getSessionId();
      if (!sid) throw new Error('建立解析会话失败，请重试');
      parseSetSid(sid);
    }
    tick(15);
    var ids = await uploadAttachments([file], sid);
    tick(40);
    var got = '';
    var res = await sendMessage({
      content: prompt || '请把这份文件里的文字逐字完整输出，不要总结。',
      datasourceIds: ids,
      onDelta: function (full) {
        got = String(full || '');
        tick(Math.min(95, 40 + Math.round(got.length / 80)));
      }
    });
    if (res && res.outcome === 'gone') {
      /* 解析会话被后台清掉：丢掉死 id，重开一个再试一次 */
      parseSetSid('');
      return null;
    }
    if (!res || res.outcome !== 'completed') {
      throw new Error('文件解析未完成，请重试；也可改为粘贴简历文本');
    }
    tick(100);
    if (!got.trim()) throw new Error('未读到文件内容，请确认文件可正常打开，或改为粘贴简历文本');
    return got;
  }

  try {
    var out = await once();
    if (out == null) out = await once();
    return out;
  } finally {
    clearSessionId();
    if (prev) activate(prev);
  }
}

/* ---------------- 岗位 JD 助手（固定会话） ----------------
 * 专用一个 chat 会话做「一句话需求 → 岗位名称/描述/技能/薪资口径」的结构化生成，
 * 会话 id 记在本机（ri.ai.jobgen.sid），首次使用时创建、之后一直复用，不读历史。
 */
/* 每个登录账号一个 JD 生成会话（与问数会话分开：这里要 JSON 输出，混在评估会话里容易串味） */
function jobGenKey() { return 'ri.ai.jobgen.sid:' + (openId() || 'anon'); }
function jobGenSid() { try { return localStorage.getItem(jobGenKey()) || ''; } catch (e) { return ''; } }
function jobGenSetSid(id) {
  try { if (id) localStorage.setItem(jobGenKey(), id); else localStorage.removeItem(jobGenKey()); } catch (e) { /* ignore */ }
}

function jobGenPrompt(need) {
  var L = [];
  L.push('你是企业招聘岗位设计专家。用人部门只给一句话需求，你要把它扩写成可以直接发布的结构化岗位信息。');
  L.push('');
  L.push('【输出纪律】');
  L.push('1. 只输出一个 JSON 对象（用 ```json 代码块包裹），不要解释、不要前后寒暄、不要输出第二个代码块。');
  L.push('2. 字段固定为这些键，一个不多一个不少：title, dept, headcount, edu, years, skills, major, hireType, salary, team, jd。');
  L.push('3. edu 只能取：不限 / 大专及以上 / 本科及以上 / 硕士及以上 / 博士 之一。');
  L.push('4. years、headcount 必须是数字（years 0-20，headcount 1-20），不能带单位或文字。');
  L.push('5. skills 是 5-8 个名词短语（技术栈/工具/领域词），要能被简历直接命中，不要写成整句。');
  L.push('6. salary 只在需求里明确提到薪资、或该岗位行业口径非常确定时才给（如 "15K-25K"），否则给空字符串，严禁编造。');
  L.push('7. dept、team、hireType、major 依据需求合理推断；推断不出就给空字符串，不要瞎填公司名或真实人名。');
  L.push('8. jd 是纯文本（不要 Markdown 表格、不要 # 标题），严格按下面四段，段名用【】包裹：');
  L.push('   【岗位概述】2-3 句：这个岗位在团队里负责什么、为什么现在要招、成功的样子是什么。');
  L.push('   【岗位职责】5-7 条，每条以 "- " 开头，动词开头，落到可交付的产出。');
  L.push('   【任职要求】5-7 条，每条以 "- " 开头，明确区分「必备」与「优先」，必备项必须可验证（年限/技术/项目类型/学历）。');
  L.push('   【加分项】2-3 条，每条以 "- " 开头，写能拉开差距的经历，不写虚的软素质。');
  L.push('9. 合规红线：不得出现性别、年龄、婚育、户籍、民族、宗教、院校层次、外貌等与岗位能力无关的要求，也不得暗示。');
  L.push('10. 中文输出。title 控制在 12-20 字，必要时带方向或层级，例如「后端开发工程师（数据平台方向）」。');
  L.push('');
  L.push('【一句话需求】');
  L.push(String(need || '').trim());
  L.push('');
  L.push('现在直接输出 JSON。');
  return L.join('\n');
}

/* 从模型回复里抠出 JSON：允许 ```json 包裹、前后有解释文字 */
function parseJobJson(text) {
  var s = String(text || '').trim();
  if (!s) return null;
  s = s.replace(/^[\s\S]*?```(?:json)?\s*/i, '').replace(/```[\s\S]*$/, '').trim();
  var a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a >= 0 && b > a) s = s.slice(a, b + 1);
  try { return JSON.parse(s); } catch (e) { }
  /* 常见瑕疵：尾随逗号 */
  try { return JSON.parse(s.replace(/,\s*([}\]])/g, '$1')); } catch (e2) { }
  return null;
}

var JOB_EDU = ['不限', '大专及以上', '本科及以上', '硕士及以上', '博士'];
function normEdu(v) {
  var s = String(v || '').trim();
  if (JOB_EDU.indexOf(s) >= 0) return s;
  if (/博士/.test(s)) return '博士';
  if (/硕士|研究生/.test(s)) return '硕士及以上';
  if (/本科|学士/.test(s)) return '本科及以上';
  if (/大专|专科/.test(s)) return '大专及以上';
  return '本科及以上';
}

/* 一句话需求 → 岗位结构化信息；会话固定，失败时自动重建一次 */
async function jobGen(need, onProgress) {
  need = String(need || '').trim();
  if (need.length < 4) throw new Error('请先用一句话描述岗位需求，例如「招一个做数据平台的后端，会 Python 和向量库，3 年以上」');
  if (!online()) throw new Error('云端未连接，无法使用 AI 能力');
  ensure();

  var prompt = jobGenPrompt(need);
  /* 先记下 SDK 当前槽位，本流程独占一个会话，用完还原，避免影响其它问数流程 */
  var prevSid = getSessionId() || '';
  /* 与问数流程共用本账号的会话槽位：整轮上锁，避免和其它窗口互相改槽 */
  function once() { return withSessionLock(run); }
  async function run() {
    var sid = jobGenSid();
    if (sid) { try { activate(sid); } catch (e) { } }
    else { clearSessionId(); }          /* 没有历史会话：强制新建，不复用别处的槽位 */
    var got = '';
    var res = await sendMessage({
      content: prompt,
      onDelta: function (full) { got = full || ''; if (onProgress) { try { onProgress(got); } catch (e) { } } },
      /* 首聊只在 session.created 事件里给 id，靠回调 + 槽位双重兜底 */
      onSession: function (id) { if (id) jobGenSetSid(id); }
    });
    var gotSid = (res && res.sessionId) || getSessionId() || '';
    if (gotSid) jobGenSetSid(gotSid);
    return { res: res || {}, text: got || (res && res.text) || '', sid: gotSid };
  }

  var r;
  try {
    r = await once();
  } catch (e) {
    /* 会话可能被后台清掉（401）：丢掉旧 id，新建一个会话再试一次 */
    jobGenSetSid('');
    r = await once();
  }
  if (prevSid) { try { activate(prevSid); } catch (e0) { } } else { clearSessionId(); }
  var obj = parseJobJson(r.text);
  if (!obj || !obj.title) {
    if (r.res && r.res.outcome === 'gone') jobGenSetSid('');
    throw new Error('AI 返回没能解析成岗位信息，请点「AI 生成」重试一次');
  }
  var skills = Array.isArray(obj.skills) ? obj.skills
    : String(obj.skills || '').split(/[,，;；、\n/]/);
  skills = skills.map(function (x) { return String(x || '').trim(); })
    .filter(function (x) { return x && x.length <= 20; }).slice(0, 8);
  return {
    title: String(obj.title || '').trim().slice(0, 40),
    dept: String(obj.dept || '').trim().slice(0, 30),
    headcount: Math.max(1, Math.min(20, parseInt(obj.headcount, 10) || 1)),
    edu: normEdu(obj.edu),
    years: Math.max(0, Math.min(20, parseInt(obj.years, 10) || 0)),
    skills: skills,
    major: String(obj.major || '').trim().slice(0, 60),
    hireType: String(obj.hireType || '').trim().slice(0, 10),
    salary: String(obj.salary || '').trim().slice(0, 20),
    team: String(obj.team || '').trim().slice(0, 40),
    jd: String(obj.jd || '').trim().slice(0, 4000)
  };
}

/* ---------------- 独立问数窗口 ----------------
 * 由候选人详情页的【AI 问数】按钮以新 window 打开：一个候选人一个窗口（窗口之间可并行），
 * 但**会话是账号级的**——同一登录账号的所有问数共用一个会话，避免每个候选人 × 岗位各建一个。
 * 整页就是聊天，不带工作台外壳。
 */
function parseQ(qs) {
  var out = {};
  String(qs || '').split('&').forEach(function (kv) {
    if (!kv) return;
    var i = kv.indexOf('=');
    var k = decodeURIComponent(i === -1 ? kv : kv.slice(0, i));
    out[k] = i === -1 ? '' : decodeURIComponent(kv.slice(i + 1));
  });
  return out;
}

function page(mount, query) {
  var q = parseQ(query);
  var cid = q.cand || '';
  var wantJob = q.job || '';
  var auto = q.auto === '1';
  var S = window.Store, U = window.UI;

  /* 并发上限：给出接管 / 关闭两条出路，而不是直接失败 */
  /* 并发上限：给出接管 / 关闭两条出路，而不是直接失败 */
  function gatePanel(others) {
    var oldest = others.slice().sort(function (a, b) { return (a.updatedAt || 0) - (b.updatedAt || 0); })[0] || null;
    var tip = others.length
      ? '已同时打开 ' + others.length + ' 个问数窗口（每人上限 ' + MAX_WINDOWS + ' 个）。<br>先关掉一个，或接管最久没用的那个。'
      : '没有可接管的窗口，请关掉本窗口稍后再开。';
    shell('<div class="ai-tip">' + tip
      + '<div class="mt12"><button class="btn primary sm" id="ai-take"' + (oldest ? '' : ' disabled') + '>接管最久未用</button> '
      + '<button class="btn sm" id="ai-wclose-x">关闭本窗口</button></div></div>', '已达并发上限', '');
    var t = mount.querySelector('#ai-take');
    if (t) t.addEventListener('click', function () {
      if (!oldest) return;
      t.disabled = true;
      t.textContent = '接管中…';
      /* 先把那一行从本机 + 云端一起清掉，名额真正腾出来，再继续加载本窗口 */
      regTake(oldest.windowId).then(function () {
        shell('<div class="ai-tip">正在读取简历…</div>', '载入中…', '');
        return beginSession().then(function () {
          toast('已接管该窗口的并发名额', 'ok');
        });
      }).catch(function (err) {
        fail('接管后加载失败：' + ((err && err.message) || err) + '，请关掉本窗口稍后再开。');
      });
    });
    var x = mount.querySelector('#ai-wclose-x');
    if (x) x.addEventListener('click', function () { try { window.close(); } catch (e) { } });
  }

  function head(name, job) {
    return '<div class="ai-page-h"><div class="row">'
      + '<div class="l"><span class="mark">' + U.icon('spark') + '</span>'
      + '<div><b>AI 人岗匹配</b><div class="sub">' + S.esc(name || '—')
      + (job ? '　·　' + S.esc(job) : '') + '</div></div></div>'
      + '<div class="ai-chips">'
      + '<span class="ai-chip" id="ai-chip-sess">—</span>'
      + '<span class="ai-chip" id="ai-chip-win">—</span>'
      + '</div>'
      + '<button class="btn ghost sm" id="ai-wclose">关闭</button>'
      + '</div></div>';
  }

  function shell(inner, name, job) {
    mount.innerHTML = '<div class="ai-page">' + head(name, job)
      + '<div class="ai-page-b"><div class="ai-wrap">' + inner + '</div></div></div>';
    var b = mount.querySelector('#ai-wclose');
    if (b) b.addEventListener('click', function () { try { window.close(); } catch (e) { } });
    paintChips(mount);
  }
  function fail(msg) {
    shell('<div class="ai-tip">' + S.esc(msg) + '</div>', '—', '');
  }

  if (!cid) { fail('缺少候选人参数，请从候选人详情页的「AI 问数」按钮打开。'); return; }
  if (!window.DB || !window.Cloud || window.Cloud.status() !== 'online') {
    fail('云端未连接，请刷新后重试。'); return;
  }

  shell('<div class="ai-tip">正在读取简历…</div>', '载入中…', '');

  function loadCard() {
    return Promise.all([window.DB.get('candidates', cid), window.DB.list('jobs', { limit: 200 })])
      .then(function (r) {
        var c = r[0], jobs = r[1] || [];
        if (!c) { fail('找不到该候选人。'); return; }
        var jid = wantJob || c.jobId || '';
        var job = jobs.filter(function (x) { return x.id === jid; })[0] || {};
        var jobTitle = job.title || c.jobTitle || (S.jobById(c.jobId) || {}).title || '';
        shell('<div id="ai-page-slot"></div>', c.name, jobTitle);
        var slot = mount.querySelector('#ai-page-slot');
        slot.innerHTML = cardHtml(c, jobs, { jobId: jid });
        mountCard(slot, c, { jobId: jid, auto: auto, jobs: jobs });
        regTouch({ candidateId: c.id, jobId: jid, sessionId: readSlot() || '', state: 'idle' });
        paintChips(mount);
        document.title = 'AI 问数 · ' + (c.name || '候选人');
      });
  }

  /* 会话登记 + 心跳 + 加载卡片：正常开窗与「接管后继续」共用这一条路径 */
  var hb = 0, hbBound = false;
  function beginSession() {
    if (!hb) hb = setInterval(function () { regTouch({}); paintChips(mount); }, 25000);
    if (!hbBound) {
      hbBound = true;
      window.addEventListener('pagehide', function () { if (hb) clearInterval(hb); regClose(); });
    }
    return loadCard();
  }

  /* 先跟云端对一次账：会话复用与并发数都要看“别人”的行，再决定能不能开 */
  regRefresh().then(function () {
    sweepStale();      /* 上次留下的失效 id：每次开窗顺手抹掉 */
    var gate = regGate();
    if (!gate.open) { gatePanel(gate.others); return null; }
    return beginSession();
  }).catch(function (err) {
    fail('读取候选人失败：' + ((err && err.message) || err));
  });
}
/* ---------------- 报告解析 / 导出 / 回填 ---------------- */
function parseReport(text) {
  var out = { score: null, tier: '', conclusion: '', strengths: [], risks: [], suggestion: '' };
  /* 先抹掉加粗/斜体标记：模型常写「**匹配度 10 分**」「## **人才画像**」，不摘掉就整段解析不到 */
  var t = String(text || '').replace(/\*\*/g, '').replace(/__/g, '');
  /* 匹配度：容「匹配度 10 分」「匹配度：10 分」「匹配度**10 分**（已摘标记）」等写法 */
  var m = /匹配度[^\d\n]{0,6}(\d{1,3})\s*分[^\n]*/.exec(t);
  if (m) {
    out.score = Math.max(0, Math.min(100, parseInt(m[1], 10)));
    var mt = /(强烈推荐|推荐|待定|不推荐)/.exec(m[0]);
    out.tier = mt ? mt[1] : '';
  }
  function section(name) {
    /* 标题层级放宽到 1-6 个 #：模型常用 ### / #### 起小节，太窄会整段解析不到 */
    /* 逐行扫描标题，不再拼动态正则：转义容易出错，且模型会用 ### / #### */
    var lines = String(t).split('\n');
    var at = -1;
    for (var i = 0; i < lines.length; i++) {
      var hm = /^#{1,6}\s+(.*)$/.exec(lines[i]);
      if (hm && hm[1].trim().replace(/^[*_`#\s]+/, '').indexOf(name) === 0) { at = i; break; }
    }
    if (at < 0) return '';
    var buf = [];
    for (var k = at + 1; k < lines.length; k++) {
      if (/^#{1,6}\s+/.test(lines[k])) break;
      buf.push(lines[k]);
    }
    return buf.join('\n').trim();
  }
  /* 兼容新旧骨架：新骨架分「匹配度结论 / 匹配度评分 / 人才画像」，旧骨架是「匹配结论 / 维度评分」 */
  function section2(name, alt) { return section(name) || (alt ? section(alt) : ''); }
  out.conclusion = section2('匹配度结论', '匹配结论').replace(/\*\*/g, '').split('\n')
    .map(function (l) { return l.trim(); })
    .filter(function (l) { return l && !/^匹配度/.test(l) && l.charAt(0) !== '|' && l.charAt(0) !== '#'; })
    .join(' ').replace(/^一句话结论[:：]\s*/, '').trim().slice(0, 200);
  function bullets(name) {
    return section(name).split('\n').map(function (l) { return l.replace(/^[-*]\s+/, '').trim(); })
      .filter(function (l) { return l && l.charAt(0) !== '|'; }).slice(0, 6);
  }
  out.strengths = bullets('加分项');
  out.risks = bullets('风险与缺口');
  out.suggestion = section('下一步建议').replace(/\n+/g, ' ').trim().slice(0, 300);

  /* 表格行 → 单元格数组（跳过表头与分隔行） */
  function rows(block) {
    var out2 = [];
    String(block || '').split('\n').forEach(function (line) {
      var s = line.trim();
      if (!s || s.charAt(0) !== '|') return;
      var cells = s.replace(/^\|/, '').replace(/\|$/, '').split('|').map(function (x) { return x.trim(); });
      if (!cells.length) return;
      if (/^[-:]+$/.test(cells[0].replace(/\s/g, ''))) return;          /* |---|---| */
      if (/^(维度|评分项|项目|严重度|风险)$/.test(cells[0])) return;       /* 表头 */
      out2.push(cells);
    });
    return out2;
  }
  /* 取「第一个纯数字」的单元格当得分：权重带 % 不会被误当分数 */
  function pickScore(cells, from) {
    for (var k = (from || 1); k < cells.length; k++) {
      var v = String(cells[k]).trim();
      if (/^\d{1,3}$/.test(v)) return Math.max(0, Math.min(100, parseInt(v, 10)));
    }
    return null;
  }

  /* 人才画像五维 → 雷达图数据（与岗位无关；80 分是单项达标线） */
  out.dims = [];
  rows(section2('人才画像', '维度评分')).forEach(function (cells) {
    if (cells.length < 2) return;
    var sc = pickScore(cells, 1);
    if (sc == null) return;
    out.dims.push({
      name: cells[0].replace(/\*\*/g, ''), score: sc,
      level: sc >= 80 ? '达标' : (sc >= 60 ? '待定' : '不达标')
    });
  });
  if (out.dims.length > 5) out.dims = out.dims.slice(0, 5);
  /* 画像综合分：五维均值，同样按 80 分线判定 */
  out.talentScore = out.dims.length
    ? Math.round(out.dims.reduce(function (a, d) { return a + d.score; }, 0) / out.dims.length)
    : null;

  /* 匹配度评分项（本岗位独立体系）：项目 / 权重 / 得分 */
  out.items = [];
  rows(section2('匹配度评分', '')).forEach(function (cells) {
    if (cells.length < 3) return;
    var w = parseInt(String(cells[1]).replace(/[^\d]/g, ''), 10);
    var sc = pickScore(cells, 2);
    if (sc == null) return;
    out.items.push({ name: cells[0].replace(/\*\*/g, ''), weight: isNaN(w) ? null : w, score: sc });
  });

  /* 风险分析：优先表格（严重度｜风险点｜依据｜验证动作），退回列表（高 · 缺口 · 验证） */
  out.riskItems = [];
  rows(section('风险与缺口')).forEach(function (cells) {
    if (cells.length < 2) return;
    out.riskItems.push({
      level: (String(cells[0]).match(/高|中|低/) || ['中'])[0],
      title: String(cells[1] || '').slice(0, 60),
      evidence: String(cells[2] || ''),
      verify: String(cells[3] || '')
    });
  });
  if (!out.riskItems.length) {
    bullets('风险与缺口').forEach(function (line) {
      var parts = String(line).split(/[·｜|]/).map(function (s) { return s.trim(); }).filter(Boolean);
      if (!parts.length) return;
      out.riskItems.push({
        level: (parts[0].match(/高|中|低/) || ['中'])[0],
        title: (parts[1] || parts[0]).slice(0, 60),
        evidence: parts[2] || '',
        verify: parts[3] || ''
      });
    });
  }
  out.riskItems = out.riskItems.slice(0, 6);
  /* 80 分资格线（仅 AI 打分尺度）：匹配度 ≥80 且画像综合分 ≥80 */
  /* 80 分资格线（仅 AI 打分尺度）：匹配度 ≥80 且画像综合分 ≥80；等级为「待定/不推荐」时一律无资格
     （硬门槛不达标时模型会把分数照常给、只压等级，这里必须跟等级合起来判，否则页面同屏出现「待定」+「有资格」） */
  var tierBlocked = out.tier === '待定' || out.tier === '不推荐';
  out.eligible = out.score != null && out.score >= 80 && out.talentScore != null && out.talentScore >= 80 && !tierBlocked;
  return out;
}

/* 导出 PDF：走浏览器打印（在打印对话框里选「另存为 PDF」），只排报告本体 */
function printReport(c, job, text) {
  var old = document.getElementById('ai-print');
  if (old) old.remove();
  var d = document.createElement('div');
  d.id = 'ai-print';
  d.innerHTML = '<h1>' + esc(c.name || '候选人') + ' · ' + esc(job.title || c.jobTitle || '') + '</h1>'
    + '<div class="ai-print-m">人岗匹配报告 · ' + new Date().toLocaleString('zh-CN') + '</div>'
    + '<div class="ai-print-b">' + md(text) + '</div>';
  document.body.appendChild(d);
  document.body.classList.add('printing-ai');
  var done = function () { document.body.classList.remove('printing-ai'); };
  window.addEventListener('afterprint', done, { once: true });
  setTimeout(function () { try { window.print(); } catch (e) { } setTimeout(done, 1500); }, 80);
}

/* 回填简历评价（初筛）：把 AI 分数与结论写进 reviews，简历池卡片即显示综合评分。
   两种触发：手动点「回填初筛」（汇报结果），以及报告一生成就自动回填（静默，不打断分析）。
   同一候选人 + 同一岗位重跑分析时覆盖原记录，不堆重复评价行。 */
function fillReview(c, job, text, btn, opts) {
  opts = opts || {};
  var auto = !!opts.auto;
  var S = window.Store, U = window.UI;
  var r = parseReport(text);
  if (r.score == null) {
    if (!auto) U.toast('没解析到匹配分，请重新分析后再回填', 'warn');
    return null;
  }
  var eligible = !!r.eligible;
  /* 既有字段（必定可写）：score=岗位匹配度，dimensionScores=五维画像，risks=简明风险文本 */
  var core = {
    sessionId: '', candidateId: c.id, jobId: job.id || '',
    score: r.score,
    summary: ('AI 初筛 · ' + (r.tier || '待定') + (eligible ? ' · 达 80 分资格线' : ' · 未达 80 分资格线')
      + '｜匹配度 ' + r.score + ' / 综合 ' + (r.talentScore == null ? '—' : r.talentScore) + '｜'
      + (r.conclusion || '')).replace(/\s+/g, ' ').slice(0, 300),
    strengths: r.strengths,
    /* risks 是既有字段（必可写）：把分级风险压成「高 · 风险点 · 依据 · 验证」文本，字段没建好时也不丢 */
    risks: (r.riskItems && r.riskItems.length)
      ? r.riskItems.map(function (x) { return x.level + ' · ' + x.title + (x.evidence ? ' · ' + x.evidence : '') + (x.verify ? ' · ' + x.verify : ''); })
      : r.risks,
    suggestion: r.suggestion,
    dimensionScores: (r.dims && r.dims.length) ? r.dims : null,
    reviewer: 'AI 人岗匹配', reviewedAt: Date.now()
  };
  /* 结构化明细（reviews 表已建 matchItems / riskItems / talentScore）。线上若缺字段写库会被拒，
     这里做一次性探测：失败一次就记住，之后只写既有字段。 */
  var EXTRAS_FAIL_KEY = 'ri.ai.reviewExtrasFailAt';
  var extrasOn = true;
  try {
    var failAt = Number(localStorage.getItem(EXTRAS_FAIL_KEY) || 0);
    /* 缺字段降级只在 24 小时内生效：字段补齐后自动恢复写明细 */
    extrasOn = !failAt || (Date.now() - failAt > 24 * 3600 * 1000);
  } catch (e) { extrasOn = true; }
  var full = {};
  Object.keys(core).forEach(function (k) { full[k] = core[k]; });
  if (extrasOn) {
    full.matchItems = (r.items && r.items.length) ? r.items : null;
    full.riskItems = (r.riskItems && r.riskItems.length) ? r.riskItems : null;
    full.talentScore = r.talentScore;
  }
  /* 同一候选人 + 同一岗位已有 AI 评价就覆盖（自动回填会在每次重跑分析时触发，不能堆行） */
  var prev = null;
  try { prev = (S.reviewByCandidate && S.reviewByCandidate(c.id)) || null; } catch (e1) { prev = null; }
  var same = !!(prev && String(prev.jobId || '') === String(job.id || ''));
  var rec = (same && S.updateReview) ? S.updateReview(prev.id, full) : null;
  if (!rec) rec = S.addReview(full);
  /* 兜底：写库被拒（多为明细字段不存在）时退回只写既有字段。
     定时器只能证明「还没写完」，不能证明写入失败 —— 先把记录当成可疑，查一次云端确认没写进去才降级，
     否则网络慢会被误判成缺字段，白白丢掉 24 小时的明细并可能留下两条重复评价。 */
  window.setTimeout(function () {
    if (!extrasOn) return;
    if (!rec || !global.DB || !global.DB.isTemp || !global.DB.isTemp(rec.id)) return;
    global.DB.list('reviews', { limit: 200 }).then(function (list) {
      var hit = (list || []).filter(function (x) {
        return x.candidateId === c.id && x.reviewedAt === rec.reviewedAt;
      })[0];
      if (hit) return;                       /* 只是慢，已经写进去了 */
      var rows = (S.get().reviews || []).filter(function (x) { return x.id === rec.id; });
      if (!rows.length) return;
      S.removeReview(rec.id);
      S.addReview(core);
      try { localStorage.setItem(EXTRAS_FAIL_KEY, String(Date.now())); } catch (e) { }
      U.toast('已回填评分与画像；明细字段（matchItems/riskItems/talentScore）缺失，后续不再重试', 'warn');
    }).catch(function () { });
  }, 1800);
  saveDims(c.id, r.dims);
  saveMatch(c.id, { score: r.score, tier: r.tier, talentScore: r.talentScore, eligible: eligible });
  if (btn) { btn.textContent = '已回填'; btn.disabled = true; }
  if (!auto) {
    U.toast('已回填：匹配度 ' + r.score + ' 分 · 综合 ' + (r.talentScore == null ? '—' : r.talentScore) + ' 分'
      + (eligible ? '（达 80 分线）' : '（未达 80 分线）'), 'ok');
  }
  return rec;
}

/* 五维画像本机缓存：报告一出就写，详情页即使没回填也能画雷达图 */
var DIMS_KEY = 'ri.ai.dims:';
function saveDims(candId, dims) {
  try { localStorage.setItem(DIMS_KEY + candId, JSON.stringify(dims || [])); } catch (e) { }
}
function dimsOf(candId) {
  try {
    var raw = localStorage.getItem(DIMS_KEY + candId);
    var d = raw ? JSON.parse(raw) : null;
    return (d && d.length >= 3) ? d : [];
  } catch (e) { return []; }
}

/* 最近一次完整报告的本机缓存：账号级会话下重新打开窗口默认直接显示上次结果，
   不再每次都跑一轮（否则同一个会话里的轮次会越滚越长）。简历或岗位更新后自动失效。 */
var REPORT_KEY = 'ri.ai.report:';
function reportKey(candId, jobId) {
  return REPORT_KEY + (openId() || 'anon') + ':' + candId + ':' + (jobId || '');
}
function saveReport(candId, jobId, text, at) {
  if (!text) return;
  try {
    localStorage.setItem(reportKey(candId, jobId), JSON.stringify({ text: String(text), at: at || Date.now() }));
  } catch (e) { /* 本机空间不足就放弃缓存，不影响分析结果 */ }
}
function reportOf(candId, jobId) {
  try {
    var raw = localStorage.getItem(reportKey(candId, jobId));
    var r = raw ? JSON.parse(raw) : null;
    return (r && r.text) ? r : null;
  } catch (e) { return null; }
}
function clearReport(candId, jobId) {
  try { localStorage.removeItem(reportKey(candId, jobId)); } catch (e) { /* ignore */ }
}
/* 缓存是否仍然有效：没有缓存、或被简历/岗位更新过就不算命中 */
function reportFresh(rep, touchedAt) {
  if (!rep || !rep.text || !rep.at) return false;
  var t = Number(touchedAt || 0);
  return !t || rep.at >= t;
}

/* 匹配度本机缓存：与五维画像分开存，详情页可分别展示「人才画像」与「AI 匹配度」 */
var MATCH_KEY = 'ri.ai.match:';
function saveMatch(candId, m) {
  try { localStorage.setItem(MATCH_KEY + candId, JSON.stringify(m || {})); } catch (e) { }
}
function matchOf(candId) {
  try {
    var raw = localStorage.getItem(MATCH_KEY + candId);
    var m = raw ? JSON.parse(raw) : null;
    return (m && typeof m.score === 'number') ? m : null;
  } catch (e) { return null; }
}

/* ---------------- 简历 AI 评分（按投递岗位） ----------------
 * 简历首次录入时自动评一次，分数落在候选人记录上（aiScore / aiReason / aiScoredAt），
 * 80 分及以上算合格（建议推进到一面）。历史批量导入的简历走补评脚本。 */
var SCORE_PASS = 80;
var scoreInflight = {};

function nativePlaceOf(c) {
  if (!c) return '';
  var direct = c.nativePlace || c.hometown || c.jiguan || c.origin;
  if (direct) return String(direct).replace(/\s+/g, ' ').trim().slice(0, 30);
  var txt = String(c.resumeText || '');
  var m = txt.match(/(?:籍\s*贯|户\s*籍(?:\s*所在地)?|出生地|生源地)\s*[:：]?\s*([^\s，,；;。|]{2,20})/);
  return m ? m[1].trim() : '';
}

function scorePrompt(c, job) {
  var jd = String((job && (job.jd || job.description || job.requirement)) || '').replace(/\s+/g, ' ').trim();
  var nativePlace = nativePlaceOf(c);
  var reqBits = [];
  if (job && job.edu) reqBits.push('学历要求：' + job.edu);
  if (job && job.years != null && job.years !== '') reqBits.push('经验要求：' + job.years + ' 年');
  if (job && Array.isArray(job.skills) && job.skills.length) reqBits.push('技能要求：' + job.skills.join('、'));
  var resume = String(c.resumeText || c.resumeSummary || '').replace(/\r/g, '').trim();
  return [
    '你是资深招聘官。请根据「投递岗位」评估该候选人简历与岗位的匹配度。',
    '评分维度与权重（合计 100 分，必须严格按以下权重打分，不能因某一项突出而忽略学历或籍贯）：',
    '1) 学历（权重 25 分，重要项，对照岗位学历要求）：达到或高于岗位要求（如要求本科、候选人为本科/硕士/博士）得 20-25 分；低于要求一档（如要求本科、候选人为大专）得 0-10 分；明显低于要求（高中/中专及以下）得 0-4 分；岗位明确放宽学历（如「大专及以上」）时，大专视为达标得 17-22 分。学历低于岗位要求且岗位未放宽时，属硬性短板，总分不应达到 80 分。',
    '2) 专业技能与项目匹配（权重 30 分）：必备技能覆盖度、项目复杂度与深度、与岗位职责的贴合度；缺失关键技能要明显扣分。',
    '3) 工作年限与稳定性（权重 20 分）：年限是否达到要求、履历连续性、跳槽频率与空窗期。',
    '4) 行业与场景相似度、专业相关性（权重 15 分）：行业经验与岗位场景是否接近、专业是否对口。',
    '5) 籍贯与工作地稳定性（权重 10 分，工作地在本市）：优先看简历中的「籍贯 / 户籍 / 出生地 / 生源地」；籍贯/户籍在本市得 9-10 分；在本省其他城市得 6-8 分；在省外得 2-5 分（省外适当降分，不得因此直接判不合格）；简历未写明籍贯且无法判断时给 8 分中性分，不要臆测，若现居地或明确期望工作地在本市可参照省内档给 6-8 分。',
    '评分口径（百分制）：80 分及以上 = 合格，建议推进到一面；60-79 = 勉强；60 以下 = 不建议推进。',
    '严格只输出一行 JSON，不要 Markdown、不要多余文字：{"score": 0到100的整数, "reason": "不超过80字的简洁理由，必须点出学历是否达标、籍贯/工作地是否在本市或本省内，并点出主要加分项与短板"}',
    '',
    '【岗位】' + ((job && job.title) || c.jobTitle || '未关联岗位'),
    reqBits.length ? '【岗位要求】' + reqBits.join('；') : '',
    jd ? '【岗位描述】' + jd.slice(0, 1800) : '',
    '【候选人】' + (c.name || '')
      + (c.edu ? ' · ' + c.edu : '')
      + (c.years != null ? ' · ' + c.years + ' 年经验' : '')
      + (c.school ? ' · ' + c.school : '')
      + (c.major ? ' · ' + c.major : '')
      + (nativePlace ? ' · 籍贯：' + nativePlace : ''),
    '【简历正文】' + (resume ? resume.slice(0, 3500) : '（无正文）')
  ].filter(Boolean).join('\n');
}

function parseScore(text) {
  var s = String(text || '').replace(/```(?:json)?/gi, '').trim();
  var m = s.match(/\{[\s\S]*\}/);
  if (m) {
    try {
      var o = JSON.parse(m[0]);
      var sc = Number(o.score != null ? o.score : o.评分);
      if (isFinite(sc)) {
        return {
          score: Math.max(0, Math.min(100, Math.round(sc))),
          reason: String(o.reason || o.理由 || '').replace(/\s+/g, ' ').trim().slice(0, 200)
        };
      }
    } catch (e) { /* 落到下面的兼容解析 */ }
  }
  var m2 = s.match(/"score"\s*:\s*(\d{1,3})/) || s.match(/(\d{1,3})\s*分/);
  if (m2) {
    var rm = s.match(/"reason"\s*:\s*"([^"]*)"/);
    var reason = rm ? rm[1] : s;
    return { score: Math.max(0, Math.min(100, Number(m2[1]))), reason: reason.replace(/\s+/g, ' ').trim().slice(0, 200) };
  }
  return null;
}

/* ---------------- 图片简历视觉识别（院内 Qwen3-VL） ----------------
 * 图片简历（png/jpg 截图等）没有文字层，先用视觉模型把图片转成纯文本写入 resumeText，
 * 再走同一套人岗匹配评分，避免图片简历永远 0 分。 */
var VISION_MODEL = 'qwen3-vl-30b-awq';
var VISION_PROMPT = [
  '请把这张图片中的简历内容完整、准确地转写为纯文本。',
  '要求：按原顺序逐段输出，保留姓名、联系方式、求职意向、教育经历、工作经历、项目经历、技能等全部信息；',
  '不要总结、不要遗漏、不要编造；看不清的字用□代替；只输出转写文本，不要额外解释。'
].join('\n');

function isImageName(name) {
  return /\.(png|jpe?g|webp|bmp|gif)$/i.test(String(name || ''));
}

function needsImageOcr(c) {
  if (!c) return false;
  var txt = String(c.resumeText || '').trim();
  if (/^【图片简历】/.test(txt)) return true;
  if (!txt && isImageName(c.fileName)) return true;
  return false;
}

function isImageCandidate(c) {
  if (!c) return false;
  return needsImageOcr(c) || isImageName(c.fileName);
}

function cleanVisionText(s) {
  return String(s || '')
    .replace(/^\s*```(?:markdown|text|md)?\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim();
}

/* 读取图片原件并调用 VL 模型识别正文；成功后会写回候选人 resumeText。
   opts.force=true 时忽略已有正文强制重新识别。 */
function extractResumeText(candId, opts) {
  opts = opts || {};
  try { ensure(); } catch (err) { return Promise.reject(err); }
  var S = global.Store, DB = global.DB;
  if (!S || !candId) return Promise.resolve('');
  var c = S.candidateById ? S.candidateById(candId) : null;
  if (!c) return Promise.resolve('');
  if (!opts.force && !needsImageOcr(c)) {
    return Promise.resolve(String(c.resumeText || '').trim());
  }
  if (!isImageCandidate(c)) return Promise.resolve(String(c.resumeText || '').trim());
  if (!DB || !DB.resumeFile) return Promise.resolve(String(c.resumeText || '').trim());

  /* 新建候选人时原件保存与评分是并发的：文件还没落库时稍等重试几次 */
  function fetchRow(tries) {
    return DB.resumeFile(candId).then(function (row) {
      if (row && row.data) return row;
      if (tries <= 1) return null;
      return new Promise(function (resolve) {
        setTimeout(function () { resolve(fetchRow(tries - 1)); }, 900);
      });
    }, function () { return null; });
  }

  return fetchRow(6).then(function (row) {
    if (!row || !row.data) throw new Error('未找到图片简历原件');
    var mime = String(row.mimeType || c.mimeType || '');
    var name = String(row.fileName || c.fileName || '');
    if (!/^image\//i.test(mime) && !isImageName(name)) {
      return String(c.resumeText || '').trim();
    }
    if (!/^image\//i.test(mime)) {
      mime = /\.jpe?g$/i.test(name) ? 'image/jpeg' : /\.webp$/i.test(name) ? 'image/webp' : 'image/png';
    }
    var b64 = String(row.data || '');
    if (/^data:[^,]*,/.test(b64)) b64 = b64.slice(b64.indexOf(',') + 1);
    var dataUrl = 'data:' + mime + ';base64,' + b64;
    return chatOnce(VISION_PROMPT, {
      maxTokens: 4096,
      temperature: 0.1,
      model: VISION_MODEL,
      image: dataUrl
    }).then(function (text) {
      var t = cleanVisionText(text);
      if (t.length < 20) throw new Error('图片简历文字识别结果为空');
      if (S.updateCandidate) S.updateCandidate(candId, { resumeText: t });
      c.resumeText = t;
      return t;
    });
  });
}

/* 给单个候选人按投递岗位评分；同一候选人并发调用只发一次请求。
   图片简历会先走视觉模型识别正文，再评分。
   opts.quiet=true 时不弹失败提示（批量补评用）。 */
function scoreCandidate(candId, opts) {
  var S = global.Store;
  if (!S || !candId) return Promise.resolve(null);
  if (scoreInflight[candId]) return scoreInflight[candId];
  var c = S.candidateById ? S.candidateById(candId) : null;
  if (!c) return Promise.resolve(null);
  var job = (c.jobId && S.jobById(c.jobId)) || null;
  if (!job && c.jobTitle) {
    var js = (S.get && S.get().jobs) || [];
    job = js.filter(function (j) { return j.title === c.jobTitle; })[0] || { title: c.jobTitle };
  }
  try { ensure(); } catch (err) {
    if (!opts || opts.quiet !== true) toast('AI 评分失败：' + ((err && err.message) || '未知错误'), 'warn');
    return Promise.resolve(null);
  }
  var prep = needsImageOcr(c)
    ? extractResumeText(candId).then(function (txt) {
      if (!txt) throw new Error('图片简历识别失败');
      return Object.assign({}, c, { resumeText: txt });
    })
    : Promise.resolve(c);
  var p = prep
    .then(function (c2) { return chatOnce(scorePrompt(c2, job), { maxTokens: 1600 }); })
    .then(function (text) {
      var r = parseScore(text);
      if (!r) throw new Error('评分结果无法解析');
      if (S.updateCandidate) S.updateCandidate(candId, {
        aiScore: r.score,
        aiReason: r.reason,
        aiScoredAt: Date.now(),
        aiScoreJob: (job && job.title) || c.jobTitle || ''
      });
      return r;
    })
    .catch(function (err) {
      if (!opts || opts.quiet !== true) toast('AI 评分失败：' + ((err && err.message) || '未知错误'), 'warn');
      return null;
    })
    .then(function (r) { delete scoreInflight[candId]; return r; });
  scoreInflight[candId] = p;
  return p;
}

var AI = {
  available: function () { return !!API_KEY && online(); },
  extractText: extractText,
  buildPrompt: buildPrompt,
  md: md,
  mountCard: mountCard,
  cardHtml: cardHtml,
  page: page,
  dimsOf: dimsOf,
  matchOf: matchOf,
  parseReport: parseReport,
  /* 回填初筛评价（数据修复/补录也用这一条，别在外部另写一套字段映射） */
  fillReview: fillReview,
  jobGen: jobGen,
  jobGenSid: jobGenSid,
  jobGenPrompt: jobGenPrompt,
  /* 简历 AI 评分（按投递岗位）：80 分合格 */
  SCORE_PASS: SCORE_PASS,
  scoreCandidate: scoreCandidate,
  extractResumeText: extractResumeText,
  VISION_MODEL: VISION_MODEL,
  nativePlaceOf: nativePlaceOf,
  scorePrompt: scorePrompt,
  parseScore: parseScore,
  /* 会话槽位（账号级）：供单测与排查用 */
  _slot: {
    key: slot, read: readSlot, write: writeSlot, migrate: migrateLegacy,
    stale: markStale, turns: turnsGet, turnsReset: turnsReset,
    saveReport: saveReport, reportOf: reportOf, clearReport: clearReport, reportFresh: reportFresh,
    lock: withSessionLock
  }
};

window.AI = AI;
export default AI;
