/* 微应用 ↔ 浏览器扩展 桥接层
 *
 * 通道：window.postMessage（本页 content script 负责转 chrome.runtime）
 * 约定：
 *   页面 → 扩展：{ source:'recruit-web', type:'req', id, op, params }
 *   扩展 → 页面：{ source:'recruit-ext', type:'res', id, ok, data, code, reason, waitUrl, operatorActions }
 *                { source:'recruit-ext', type:'evt', name:'task.progress', taskId, data }
 *                { source:'recruit-ext', type:'pong', version, online, account, token }
 * 扩展不在线时所有调用都会超时失败，调用方必须按"离线"降级处理（任务留在排队中）。
 */
(function (global) {
  'use strict';

  var SRC_WEB = 'recruit-web';
  var SRC_EXT = 'recruit-ext';
  var seq = 0;
  var pending = {};       /* id → {resolve, reject, timer} */
  var handlers = {};      /* name → [fn] */
  var info = { online: false, version: '', account: '', token: '', at: 0 };

  function post(msg) {
    try { global.postMessage(msg, '*'); } catch (e) { }
  }

  global.addEventListener('message', function (ev) {
    var d = ev.data;
    if (!d || d.source !== SRC_EXT) return;

    if (d.type === 'pong') {
      info.online = true;
      info.version = d.version || '';
      info.account = d.account || '';
      info.token = d.token || '';
      info.at = Date.now();
      return;
    }
    if (d.type === 'res') {
      var p = pending[d.id];
      if (!p) return;
      delete pending[d.id];
      clearTimeout(p.timer);
      /* 收到任何成功响应即证明扩展在线：以前只有 pong 会刷新时间戳，而没人发 pong */
      if (d.ok) { info.online = true; info.at = Date.now(); }
      p.resolve({
        ok: !!d.ok, data: d.data == null ? null : d.data,
        code: d.code || (d.ok ? 'OK' : 'ERROR'),
        reason: d.reason || '', waitUrl: d.waitUrl || '',
        operatorActions: d.operatorActions || []
      });
      return;
    }
    if (d.type === 'evt') {
      /* 事件本身证明扩展还活着：刷新在线时间戳，别让进度事件与在线判定两套口径 */
      info.online = true;
      info.at = Date.now();
      (handlers[d.name] || []).forEach(function (fn) {
        try { fn(d); } catch (e) { }
      });
    }
  });

  function call(op, params, timeoutMs) {
    return new Promise(function (resolve) {
      seq += 1;
      var id = 'rq' + seq + '_' + Date.now().toString(36);
      var timer = setTimeout(function () {
        delete pending[id];
        /* 超时只说明「这一次没等到回应」，不等于扩展离线：在线标志交给 ping 与成功响应维护 */
        resolve({ ok: false, code: 'EXT_TIMEOUT', reason: '浏览器扩展响应超时（可能已休眠）', data: null, operatorActions: [] });
      }, timeoutMs || 15000);
      pending[id] = { resolve: resolve, timer: timer };
      post({ source: SRC_WEB, type: 'req', id: id, op: op, params: params || {} });
    });
  }

  var B = global.RIBridge = {
    /* 探测扩展是否已安装并在线 */
    ping: function (timeoutMs) {
      return call('ping', {}, timeoutMs || 1200).then(function (r) {
        info.online = !!r.ok;
        if (r.ok) info.at = Date.now();
        if (r.ok && r.data) {
          info.version = r.data.version || info.version;
          info.account = r.data.account || '';
        }
        return r;
      });
    },
    call: call,
    bind: function (token) { return call('bind', { token: token }, 4000); },
    focus: function (url) { return call('focus', { url: url }, 6000); },
    on: function (name, fn) { (handlers[name] = handlers[name] || []).push(fn); },
    info: function () { return info; },
    isOnline: function () { return info.online && (Date.now() - info.at < 120000); }
  };

  /* 启动时探一次，页面上的扩展状态就绪 */
  setTimeout(function () { B.ping(1200); }, 600);
  /* 周期性探活：isOnline() 只看最近一次成功响应，没有心跳会导致闲置 2 分钟后自判离线 */
  setInterval(function () { B.ping(1500); }, 60000);
})(window);
