/* 平台托管数据接口调用层：统一取 token + c/r 信封调用
 * 所有网络请求只经过本文件（getToken / invoke 两类），不直连任何自建服务。 */
(function (global) {
  'use strict';

  /* ---------------- 常量（按需配置） ---------------- */
  var CFG = (typeof window !== 'undefined' && window.RECRUIT_PLATFORM_API) || {};
  var ENTRY = CFG.entry || '';
  var TOKEN_URL = CFG.tokenUrl || '';
  var APP_ID = CFG.appId || '';
  var APP_KEY = CFG.appKey || '';
  var APP_SECRET = CFG.appSecret || '';

  var SS_KEY = 'ri.api.token';
  var EARLY = 60 * 1000;          // 提前 60 秒视为过期
  var FALLBACK_TTL = 50 * 60 * 1000;

  /* ---------------- 错误对象：三层可区分 ---------------- */
  function ApiError(layer, message, extra) {
    this.name = 'ApiError';
    this.layer = layer;           // token | network | http | biz
    this.message = message;
    this.extra = extra || null;
  }
  ApiError.prototype = Object.create(Error.prototype);
  ApiError.prototype.constructor = ApiError;

  /* ---------------- token 缓存 ---------------- */
  var mem = { token: '', exp: 0 };

  function readSession() {
    try {
      var raw = sessionStorage.getItem(SS_KEY);
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (o && o.token && o.exp) return o;
    } catch (e) {}
    return null;
  }
  function writeSession(token, exp) {
    try { sessionStorage.setItem(SS_KEY, JSON.stringify({ token: token, exp: exp })); } catch (e) {}
  }
  function clearSession() {
    try { sessionStorage.removeItem(SS_KEY); } catch (e) {}
  }
  function jwtExp(token) {
    try {
      var seg = String(token).split('.')[1];
      if (!seg) return 0;
      var b64 = seg.replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      var payload = JSON.parse(decodeURIComponent(escape(atob(b64))));
      return payload && payload.exp ? payload.exp * 1000 : 0;
    } catch (e) { return 0; }
  }

  var pending = null;   // 并发取 token 去重

  function getToken(force) {
    if (!ENTRY || !TOKEN_URL || !APP_ID || !APP_KEY || !APP_SECRET) {
      return Promise.reject(new ApiError('config', '未配置平台接口参数（window.RECRUIT_PLATFORM_API）'));
    }
    var now = Date.now();
    if (!force) {
      if (mem.token && mem.exp - now > EARLY) return Promise.resolve(mem.token);
      var s = readSession();
      if (s && s.exp - now > EARLY) { mem.token = s.token; mem.exp = s.exp; return Promise.resolve(s.token); }
    }
    if (pending) return pending;

    var url = TOKEN_URL + '?appId=' + encodeURIComponent(APP_ID)
      + '&appKey=' + encodeURIComponent(APP_KEY)
      + '&secretKey=' + encodeURIComponent(APP_SECRET);

    pending = fetch(url, { method: 'GET' })
      .catch(function () {
        throw new ApiError('network', '无法连接平台接口（获取访问令牌），请检查网络或稍后重试');
      })
      .then(function (res) {
        if (!res.ok) throw new ApiError('token', '获取访问令牌失败（HTTP ' + res.status + '）');
        return res.json();
      })
      .then(function (j) {
        var tk = j && (j.data || j.token);
        if (!tk || typeof tk !== 'string') {
          throw new ApiError('token', (j && (j.message || j.msg)) || '获取访问令牌失败：返回内容异常');
        }
        var exp = jwtExp(tk) || (Date.now() + FALLBACK_TTL);
        mem.token = tk; mem.exp = exp;
        writeSession(tk, exp);
        return tk;
      })
      .then(function (tk) { pending = null; return tk; }, function (e) { pending = null; throw e; });

    return pending;
  }

  /* ---------------- c/r 信封调用 ---------------- */
  function call(inner, retried) {
    return getToken(false).then(function (token) {
      return fetch(ENTRY, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Scj-Token': token },
        body: JSON.stringify({ c: JSON.stringify(inner) })
      }).catch(function () {
        throw new ApiError('network', '无法连接平台接口，请检查网络后重试');
      }).then(function (res) {
        if (res.status === 401 || res.status === 403) {
          if (retried) throw new ApiError('token', '访问令牌校验失败，请稍后重试');
          clearSession(); mem.token = ''; mem.exp = 0;
          return getToken(true).then(function () { return call(inner, true); });
        }
        if (!res.ok) throw new ApiError('http', '接口调用失败（HTTP ' + res.status + '）');
        return res.json();
      }).then(function (j) {
        if (!j || typeof j.r !== 'string') {
          throw new ApiError('http', '接口返回格式异常（缺少 r 信封）');
        }
        var env;
        try { env = JSON.parse(j.r); } catch (e) {
          throw new ApiError('http', '接口返回内容无法解析');
        }
        if (env && (env.status === 401 || env.status === 403) && !retried) {
          clearSession(); mem.token = ''; mem.exp = 0;
          return getToken(true).then(function () { return call(inner, true); });
        }
        return env;
      });
    });
  }

  /* invoke(path, method, body) → Promise<data>；失败抛 ApiError */
  function invoke(path, method, body) {
    return call({ method: method || 'POST', path: path, body: body || {} }).then(function (env) {
      var status = Number(env && env.status);
      var data = (env && env.data) || {};
      if (!(status >= 200 && status < 300)) {
        var detail = data && (data.detail || data.message || data.error);
        if (typeof detail === 'object') detail = JSON.stringify(detail);
        throw new ApiError('http', detail || ('接口返回状态 ' + (env && env.status)), env);
      }
      if (data && data.ok === false) {
        throw new ApiError('biz', data.error || '操作失败', env);
      }
      return data;
    });
  }

  global.PlatformApi = {
    ENTRY: ENTRY, APP_ID: APP_ID, APP_KEY: APP_KEY,
    ApiError: ApiError,
    getToken: getToken,
    call: call,
    invoke: invoke
  };
})(window);
