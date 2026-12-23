/* 通用 UI 工具：图标、提示、弹窗、下载 */
(function (global) {
  'use strict';

  var I = {
    dashboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9"/><rect x="14" y="3" width="7" height="5"/><rect x="14" y="12" width="7" height="9"/><rect x="3" y="16" width="7" height="5"/></svg>',
    briefcase: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="7" width="19" height="13" rx="2"/><path d="M8 7V5.5A1.5 1.5 0 0 1 9.5 4h5A1.5 1.5 0 0 1 16 5.5V7"/><path d="M2.5 12h19"/></svg>',
    /* AI 问数：四角星，用于详情页入口按钮与问数窗口标题 */
    spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/></svg>',
    file: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>',
    chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    inbox: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="M3 6.5l9 6.5 9-6.5"/></svg>',
    upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4"/><path d="M7 9l5-5 5 5"/><path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>',
    mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12.5l5 5L20 6.5"/></svg>',
    chev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>',
    user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6.5 8-6.5s8 2.5 8 6.5"/></svg>',
    info: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.6v.2"/></svg>',
    warn: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.2"/></svg>',
    dl: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11"/><path d="M7.5 10.5L12 15l4.5-4.5"/><path d="M4 19h16"/></svg>',
    copy: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/></svg>',
    arrow: '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h13M13 6.5l5.5 5.5-5.5 5.5"/></svg>',
    users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="9" cy="8" r="3.4"/><path d="M2.5 20c0-3.4 2.9-5.6 6.5-5.6s6.5 2.2 6.5 5.6"/><path d="M16.5 5.2a3.4 3.4 0 0 1 0 6.6"/><path d="M18 14.6c2.2.6 3.5 2.2 3.5 4.4"/></svg>',
    calendar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    doc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M8.5 13h7M8.5 17h4.5"/></svg>',
    funnel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 5h18l-7 8v6l-4 2v-8z"/></svg>',
    report: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
    empty: '<svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3"><path d="M4 7h16v13H4z"/><path d="M8 7V4h8v3"/><path d="M8 12h8M8 16h5"/></svg>'
  };

  function icon(name, cls) {
    var s = I[name] || '';
    if (!s) return '';
    // 先清掉模板里自带的 class，避免出现重复 class 属性（浏览器会忽略后一个）
    s = s.replace(/<svg([^>]*?)\sclass="[^"]*"/, '<svg$1');
    return s.replace('<svg', '<svg class="' + (cls || 'ico') + '"');
  }

  function toast(msg, type) {
    var host = document.getElementById('toast-host');
    if (!host) return;
    var el = document.createElement('div');
    el.className = 'toast' + (type ? ' ' + type : '');
    el.textContent = msg;
    host.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('show'); });
    setTimeout(function () {
      el.classList.remove('show');
      setTimeout(function () { el.remove(); }, 260);
    }, 2400);
  }

  function modal(opts) {
    var host = document.getElementById('modal-host');
    var mask = document.createElement('div');
    mask.className = 'modal-mask';
    mask.innerHTML = '<div class="modal' + (opts.wide ? ' wide' : '') + (opts.doc ? ' doc' : '') + '" role="dialog" aria-modal="true">'
      + '<div class="mh"><span class="mh-t">' + global.Store.esc(opts.title || '提示') + '</span>'
      + (opts.headRight ? '<span class="mh-r">' + opts.headRight + '</span>' : '')
      + '</div>'
      + '<div class="mb">' + (opts.html || global.Store.esc(opts.text || '')) + '</div>'
      + '<div class="mf">'
      + (opts.cancelText === null ? '' : '<button class="btn" data-act="cancel">' + global.Store.esc(opts.cancelText || '取消') + '</button>')
      + '<button class="btn primary" data-act="ok">' + global.Store.esc(opts.okText || '确定') + '</button>'
      + '</div></div>';
    host.appendChild(mask);
    function close() { mask.remove(); }
    mask.addEventListener('click', function (e) {
      if (e.target === mask) { if (opts.dismissable !== false) { close(); opts.onCancel && opts.onCancel(); } return; }
      var act = e.target.getAttribute && e.target.getAttribute('data-act');
      if (act === 'cancel') { close(); opts.onCancel && opts.onCancel(); }
      /* 先执行 onOk 再关弹窗：onOk 里通常要读弹窗内的输入（选面试官、淘汰原因、复核分……），
         之前先 close() 会把 DOM 摘掉，getElementById 直接返回 null，表现为「选了也说没选」。
         onOk 显式 `return false` 表示「校验没过，别关」——表单弹窗靠这个保住用户已填的内容。 */
      if (act === 'ok') {
        var keep = false;
        try { keep = (opts.onOk && opts.onOk()) === false; }
        catch (err) { close(); throw err; }
        if (!keep) close();
      }
    });
    return { close: close };
  }

  function confirm(opts) {
    return modal({
      title: opts.title || '请确认',
      html: opts.html || global.Store.esc(opts.text || ''),
      okText: opts.okText || '确定',
      cancelText: opts.cancelText || '取消',
      onOk: opts.onOk,
      onCancel: opts.onCancel
    });
  }

  function copy(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { toast('已复制到剪贴板', 'ok'); })
        .catch(function () { fallbackCopy(text); });
    }
    fallbackCopy(text);
    return Promise.resolve();
  }

  function fallbackCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); toast('已复制到剪贴板', 'ok'); }
    catch (e) { toast('复制失败，请手动选择文本', 'err'); }
    ta.remove();
  }

  function download(filename, content, mime) {
    var blob = new Blob([content], { type: (mime || 'text/plain') + ';charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
  }
  /* ---------------- 单据文档：下载 / 打印 ----------------
   * 单据（审批表、录用通知书）是「打印出来签字」的产物，统一用 A4 文档壳包一层：
   * 打印走站内隐藏 iframe，不新开标签页（浏览器拦截窗口会打断人事的操作节奏）。 */
  var DOC_CSS = '@page{size:A4{ORIENT};margin:14mm 12mm}'
    + '*{box-sizing:border-box}body{margin:0;color:#000;background:#fff;'
    + 'font-family:"PingFang SC","Microsoft YaHei","Helvetica Neue",Arial,sans-serif;font-size:10.5pt;line-height:1.7}'
    + 'h1{font-size:16pt;text-align:center;letter-spacing:4px;margin:0 0 10pt;font-family:"SimSun","Songti SC",serif}'
    + 'h2{font-size:12pt;text-align:center;letter-spacing:2px;margin:16pt 0 8pt;font-family:"SimSun","Songti SC",serif}'
    + 'p{margin:0 0 6pt;text-align:justify}'
    + 'table{border-collapse:collapse;width:100%}'
    + '.doc-tb td,.doc-tb th{border:1px solid #000;padding:3pt 4pt;font-size:8.5pt;vertical-align:top;word-break:break-word}'
    + '.doc-tb th{font-weight:700;text-align:center;background:#f4f4f4}'
    + '.doc-tb .c{text-align:center}.doc-tb .pm{white-space:pre-wrap}'
    + '.doc-sign{display:flex;gap:10pt;margin-top:8pt;font-size:9.5pt;flex-wrap:wrap}'
    + '.doc-sign span{flex:1;min-width:120pt;border-bottom:1px solid #000;padding-bottom:14pt}'
    + '.doc-notes{margin-top:10pt;font-size:9pt}.doc-notes div{margin-bottom:2pt}'
    + '.doc-foot{margin-top:6pt;font-size:8.5pt;color:#333}'
    + '.doc-pg{page-break-before:always}';
  function cssFor(landscape) { return DOC_CSS.replace('{ORIENT}', landscape ? ' landscape' : ''); }

  function docWrap(title, body, landscape) {
    return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>'
      + global.Store.esc(title) + '</title><style>' + cssFor(landscape) + '</style></head><body>'
      + body + '</body></html>';
  }

  /* 下载成 .html：双击用浏览器打开即可「打印 → 另存为 PDF」 */
  function saveDoc(filename, html) {
    download(filename, html, 'text/html');
  }

  /* 站内隐藏 iframe 打印：srcdoc 里等图片/字体就绪再 print */
  function printDoc(html) {
    var old = document.getElementById('print-frame');
    if (old) old.remove();
    var f = document.createElement('iframe');
    f.id = 'print-frame';
    f.setAttribute('aria-hidden', 'true');
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;';
    f.srcdoc = html;
    document.body.appendChild(f);
    var done = false;
    function go() {
      if (done) return;
      done = true;
      try {
        f.contentWindow.focus();
        f.contentWindow.print();
      } catch (e) { toast('打印失败，请改用下载后用浏览器打印', 'warn'); }
    }
    f.addEventListener('load', function () { setTimeout(go, 120); });
    setTimeout(go, 1200);
  }

  function ring(score, color, label) {
    var r = 44, c = 2 * Math.PI * r, off = c * (1 - Math.max(0, Math.min(100, score)) / 100);
    var col = color || (score >= 75 ? '#2e7d5b' : score >= 65 ? '#b7791f' : '#b3261e');
    return '<div class="score-ring"><svg width="104" height="104" viewBox="0 0 104 104">'
      + '<circle cx="52" cy="52" r="' + r + '" fill="none" stroke="#eef1f6" stroke-width="9"/>'
      + '<circle cx="52" cy="52" r="' + r + '" fill="none" stroke="' + col + '" stroke-width="9" stroke-linecap="round"'
      + ' stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '" transform="rotate(-90 52 52)"/>'
      + '</svg><div class="n"><b>' + score + '</b><span>' + (label || '综合得分') + '</span></div></div>';
  }

  /* 正在进行的输入法合成数量：让「等数据回来再重绘」的调用方知道此刻能不能安全重绘
     （重绘会把正在合成的输入框换掉，中文直接打不进去）。 */
  var composingN = 0;
  function isComposing() { return composingN > 0; }

  /* 关键字搜索框绑定：中文输入法必须等上屏后再搜。
     compositionstart~end 之间输入框里是拼音字母，既不能拿它去筛（搜不到任何中文），也不能重绘。
     合成结束后补一次搜索，回调拿到值和光标位置，便于重绘后恢复。 */
  function searchInput(el, delay, onSearch) {
    if (!el) return;
    var composing = false, timer = 0;
    function caret() {
      try { return el.selectionStart; } catch (e) { return null; }
    }
    function fire() {
      timer = 0;
      onSearch(String(el.value == null ? '' : el.value), caret());
    }
    function schedule(ms) {
      if (timer) clearTimeout(timer);
      timer = setTimeout(fire, ms || 0);
    }
    el.addEventListener('compositionstart', function () {
      if (!composing) { composing = true; composingN++; }
      if (timer) { clearTimeout(timer); timer = 0; }
    });
    el.addEventListener('compositionend', function () {
      if (composing) { composing = false; composingN = Math.max(0, composingN - 1); }
      schedule(delay);          /* 上屏后按最终文字搜一次 */
    });
    el.addEventListener('input', function () {
      if (composing) return;    /* 拼音阶段不搜 */
      schedule(delay);
    });
    /* 回车立刻搜，不等防抖 */
    el.addEventListener('keydown', function (ev) {
      if (ev && ev.key === 'Enter' && !composing) { schedule(0); }
    });
    /* 元素被重绘换掉时，合成计数不能残留在旧元素上 */
    el.addEventListener('blur', function () {
      if (composing) { composing = false; composingN = Math.max(0, composingN - 1); }
    });
  }

  /* 重绘后把光标放回原位（搜索框是整块重绘的一部分） */
  function setCaret(el, pos) {
    if (!el) return;
    try { el.focus(); } catch (e) { }
    if (pos == null) return;
    try { el.setSelectionRange(pos, pos); } catch (e2) { }
  }

  global.UI = { icon: icon, toast: toast, modal: modal, confirm: confirm, copy: copy, download: download, ring: ring,
    docWrap: docWrap, saveDoc: saveDoc, printDoc: printDoc, searchInput: searchInput, setCaret: setCaret,
    isComposing: isComposing };
})(window);
