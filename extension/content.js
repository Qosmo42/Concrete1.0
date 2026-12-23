/* 内容脚本：只做「微应用页面 ↔ 扩展后台」的中继
 * 页面侧协议见 src/js/bridge.js，两边保持同一套消息格式。
 */
(function () {
  'use strict';

  var SRC_WEB = 'recruit-web';
  var SRC_EXT = 'recruit-ext';

  function toPage(msg) {
    msg.source = SRC_EXT;
    try { window.postMessage(msg, '*'); } catch (e) { }
  }

  window.addEventListener('message', function (ev) {
    var d = ev.data;
    if (!d || d.source !== SRC_WEB || d.type !== 'req') return;
    chrome.runtime.sendMessage({ kind: 'ri.req', op: d.op, params: d.params || {} }, function (res) {
      if (chrome.runtime.lastError || !res) {
        /* service worker 休眠/不可达属于「扩展暂时不在线」，页面据此保留排队态而不是判失败 */
        toPage({ type: 'res', id: d.id, ok: false, code: 'EXT_OFFLINE', reason: String(chrome.runtime.lastError && chrome.runtime.lastError.message || '扩展无响应') });
        return;
      }
      toPage({
        type: 'res', id: d.id, ok: !!res.ok, data: res.data == null ? null : res.data,
        code: res.code, reason: res.reason, waitUrl: res.waitUrl,
        operatorActions: res.operatorActions
      });
    });
  });

  /* 后台的长任务进度 → 页面 */
  chrome.runtime.onMessage.addListener(function (msg) {
    if (!msg || msg.kind !== 'ri.evt') return;
    toPage({ type: 'evt', name: msg.name, taskId: msg.taskId, clientTaskId: msg.clientTaskId, data: msg.data });
  });

  /* 告诉后台本页在线，便于后台把事件推回来 */
  chrome.runtime.sendMessage({ kind: 'ri.hello', href: location.href }, function () { void chrome.runtime.lastError; });
})();
