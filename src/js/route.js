/* 路由意图与登录回跳：hash 路由在平台登录跳转/回跳过程中不丢失
 *
 * 平台登录是「整页跳 Keycloak → 带 code 回跳」的导航，hash 路由在这种往返里
 * 有两处天然缺陷，本模块专门兜住：
 *
 * 1) 跳出去时：SDK 用 cleanPageUrl(location.href) 拼 redirect_uri，若地址里带
 *    `#/hr/candidates`，片段会被一并塞进 redirect_uri。OAuth2 的 redirect_uri
 *    不允许带片段，Keycloak 追加的 `?code=…&state=…` 会落到 `#` 之后，
 *    页面 location.search 里读不到 code，换票永远不触发 → 反复跳登录。
 *    处理：启动时先把目标路由存成「意图」，再把片段从地址栏摘掉，
 *    让 SDK 拼出的 redirect_uri 是干净的。
 *
 * 2) 回来时：回跳地址只剩 query，location.hash 为空，若此时兜底成默认路由，
 *    用户原本要去的页面（尤其候选人邀请链接 #/candidate?code=…）就丢了。
 *    处理：登录结束（成功或降级）后按意图恢复路由。
 *
 * 另外兜一层：若上游仍把 code/state 追加到了片段里（形如
 * `#/hr?code=…&state=…`），启动时把它们搬回 query，让 SDK 能正常换票。
 * 注意候选人邀请链接的 code 是「面试码」（6 位），与 SSO 的 code 同名，
 * 因此只有在片段里同时出现 state/session_state 时才认定为 SSO 回跳。
 *
 * 本模块只做路由意图与地址栏整理，不碰 SDK 的会话、鉴权与网关头。
 */
(function (global) {
  'use strict';

  var KEY = 'recruit:route-intent';
  var SSO_PARAMS = ['code', 'state', 'session_state', 'session_code', 'iss'];

  function hashOf() {
    return (global.location.hash || '').replace(/^#/, '');
  }

  function isDefault(h) {
    return !h || h === '/' || h === '/hr' || h === '/hr/';
  }

  function hasSsoCode() {
    try {
      return new URLSearchParams(global.location.search).getAll('code').length > 0;
    } catch (e) {
      return /[?&]code=/.test(global.location.search || '');
    }
  }

  /* 只记「有意义的」目标路由，默认页不覆盖已有意图 */
  function save(h) {
    h = h || hashOf();
    if (isDefault(h)) return;
    try { sessionStorage.setItem(KEY, h); } catch (e) { /* 隐私模式忽略 */ }
  }

  function load() {
    try { return sessionStorage.getItem(KEY) || ''; } catch (e) { return ''; }
  }

  function clear() {
    try { sessionStorage.removeItem(KEY); } catch (e) { /* ignore */ }
  }

  function replaceUrl(url) {
    try {
      global.history.replaceState(null, '', url);
    } catch (e) {
      /* 极老浏览器没有 replaceState：保持原地址，业务仍可运行 */
    }
  }

  /* 用 replaceState 改 hash：不触发 hashchange，避免与渲染互相打架 */
  function replaceHash(h) {
    h = String(h || '').replace(/^#/, '');
    replaceUrl(global.location.pathname + global.location.search + '#' + h);
  }

  /* 地址栏去掉片段，只留 path + query */
  function stripHash() {
    replaceUrl(global.location.pathname + global.location.search);
  }

  /* 把误落到片段里的 SSO 参数搬回 query（仅当片段里带 state/session_state） */
  function normalizeSsoInHash() {
    var h = hashOf();
    var i = h.indexOf('?');
    if (i === -1) return;
    var fragPath = h.slice(0, i);
    var fragQuery = h.slice(i + 1);
    var params;
    try { params = new URLSearchParams(fragQuery); } catch (e) { return; }
    if (!params.get('code')) return;
    if (!params.get('state') && !params.get('session_state')) return;
    var search = global.location.search || '';
    var merged = fragQuery;
    if (search) merged = search.replace(/^\?/, '') + '&' + fragQuery;
    save(fragPath);
    replaceUrl(global.location.pathname + '?' + merged);
  }

  /* 启动即记录一次：此刻尚未发生任何跳转，最可靠 */
  function capture() {
    save(hashOf());
  }

  /* 跳登录前摘掉片段，保证 SDK 拼出的 redirect_uri 不带 hash */
  function stripToIntent() {
    var h = hashOf();
    if (!h) return '';
    save(h);
    stripHash();
    return h;
  }

  /* 登录结束（成功或降级）后调用：把用户送回原目标路由 */
  function restore() {
    var cur = hashOf();
    if (!isDefault(cur)) { clear(); return cur; }
    var want = load();
    if (want && !isDefault(want)) {
      replaceHash(want);
      clear();
      return want;
    }
    replaceHash('/hr');
    return '/hr';
  }

  /* 清掉回跳残留在地址栏的 code/state，避免被下一轮 redirect_uri 继承 */
  function cleanSsoParams() {
    if (!hasSsoCode()) return;
    try {
      var u = new URL(global.location.href);
      SSO_PARAMS.forEach(function (k) { u.searchParams.delete(k); });
      var search = u.search === '?' ? '' : u.search;
      replaceUrl(u.pathname + search + (u.hash || ''));
    } catch (e) { /* 地址栏清理失败不影响业务 */ }
  }

  /* 启动顺序：先搬 SSO 参数，再记录意图，最后摘片段 */
  normalizeSsoInHash();
  capture();
  stripToIntent();

  global.Route = {
    capture: capture,
    save: save,
    load: load,
    clear: clear,
    pending: load,
    restore: restore,
    replaceHash: replaceHash,
    stripHash: stripHash,
    stripToIntent: stripToIntent,
    normalizeSsoInHash: normalizeSsoInHash,
    cleanSsoParams: cleanSsoParams,
    hasSsoCode: hasSsoCode,
    hashOf: hashOf,
    isDefault: isDefault
  };
})(window);
