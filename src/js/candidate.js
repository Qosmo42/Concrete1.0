/* 候选人作答端：逐题作答、文字/语音输入、提交（不展示评价） */
(function (global) {
  'use strict';
  var S = global.Store, U = global.UI;
  function e(s) { return S.esc(s); }

  var view = { code: '', idx: 0, started: false, preview: false, timer: null, rec: null };

  /* ---------------- 访客模式 ----------------
   * 作答页是给访客用的：不登录平台、也不取 open-id。身份只用本机随机数——
   * 首次进入生成一次写入 localStorage，之后同一台设备复用（本机草稿按它分区）。
   * 云端只在已登录设备（人力自查/预览）时可用；访客一律走本机草稿 + 作答回执。
   */
  var GUEST_KEY = 'recruit:guest-id';
  var DRAFT_PREFIX = 'recruit:cand-draft:';

  function guestId() {
    var id = '';
    try { id = localStorage.getItem(GUEST_KEY) || ''; } catch (e) { id = ''; }
    if (id) return id;
    try {
      if (window.crypto && window.crypto.randomUUID) id = window.crypto.randomUUID();
    } catch (e) { id = ''; }
    if (!id) id = String(Date.now()) + '-' + Math.random().toString(36).slice(2, 10);
    id = 'g_' + id;
    try { localStorage.setItem(GUEST_KEY, id); } catch (e) { /* 隐私模式忽略 */ }
    return id;
  }

  function localMode() { return !!(global.App && global.App.guest); }
  function cloudOnline() { return !!(global.Cloud && global.Cloud.status() === 'online'); }

  function draftKey(code) { return DRAFT_PREFIX + guestId() + ':' + String(code || ''); }

  function saveDraft(ses) {
    if (!ses || !ses.code) return;
    try {
      localStorage.setItem(draftKey(ses.code), JSON.stringify({
        answers: ses.answers || [], status: ses.status || '待作答',
        submittedAt: ses.submittedAt || null, idx: view.idx, at: Date.now()
      }));
    } catch (e) { /* 配额满 / 隐私模式：退化为仅内存 */ }
  }

  function readDraft(code) {
    try {
      var raw = localStorage.getItem(draftKey(code));
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  /* 本机草稿回灌：刷新后作答进度、提交状态都不丢（云端在线时以云端数据为准） */
  function mergeDraft(ses) {
    if (!ses || !ses.code) return;
    var d = readDraft(ses.code);
    if (!d) return;
    if (ses.status === '待作答' && d.status === '已提交') {
      ses.status = '已提交';
      ses.submittedAt = d.submittedAt || Date.now();
    }
    if ((ses.answers || []).length) return;
    if ((d.answers || []).length) ses.answers = d.answers;
  }

  function persistAnswer(ses) {
    saveDraft(ses);
    if (cloudOnline()) S.persist('sessions', ses, ['answers']);
  }

  function parseQuery(qs) {
    var out = {};
    (qs || '').split('&').forEach(function (kv) {
      if (!kv) return;
      var i = kv.indexOf('=');
      var k = decodeURIComponent(i === -1 ? kv : kv.slice(0, i));
      var v = i === -1 ? '' : decodeURIComponent(kv.slice(i + 1));
      out[k] = v;
    });
    return out;
  }

  function answerOf(ses, qid) {
    var list = ses.answers || [];
    for (var i = 0; i < list.length; i++) if (list[i].qid === qid) return list[i].text || '';
    return '';
  }

  function setAnswer(ses, qid, text, preview) {
    if (preview) return;
    var list = ses.answers || (ses.answers = []);
    var found = null;
    for (var i = 0; i < list.length; i++) if (list[i].qid === qid) { found = list[i]; break; }
    if (found) { found.text = text; found.updatedAt = Date.now(); }
    else list.push({ qid: qid, text: text, mode: 'text', updatedAt: Date.now() });
    window.clearTimeout(view.timer);
    view.timer = window.setTimeout(function () { persistAnswer(ses); }, 400);
  }

  function footTip() {
    if (cloudOnline()) return '作答内容仅招聘工作人员可见 · 已实时同步至平台云端';
    if (localMode()) return '作答内容仅招聘工作人员可见';
    if (window.Cloud) {
      var s = window.Cloud.status();
      if (s === 'connecting' || s === 'login') return '作答内容仅招聘工作人员可见 · 正在连接云端…';
    }
    return '云端未连接 · 作答内容暂时无法保存，请刷新页面重试';
  }

  function frame(inner, opts) {
    opts = opts || {};
    return '<div class="cand-wrap">'
      + '<div class="cand-top"><div class="l"><span class="mark">' + U.icon('briefcase') + '</span>'
      + '<span>招聘面试官 · 候选人作答</span></div>'
      + '<div class="flex"><span class="tag gray">' + (opts.preview ? '预览模式' : '作答中') + '</span></div></div>'
      + (opts.preview ? '<div class="banner-preview">预览模式：当前界面为人力预览，作答内容不会保存，也不会生成评价。</div>' : '')
      + (!opts.preview && !cloudOnline()
          ? (localMode()
          ? '<div class="banner-preview">本地作答模式：作答存在本机，提交后把回执交给招聘人员。</div>'
            : '<div class="banner-preview">云端未连接：作答内容暂时无法保存。请检查网络后刷新页面，再重新进入。</div>')
          : '')
      + '<div class="cand-body">' + inner + '</div>'
      + '<div class="cand-foot"><span class="tip">' + footTip() + '</span></div>'
      + '</div>';
  }

  function entry(mount, opts) {
    mount.innerHTML = frame(
      '<div class="cand-card" style="max-width:580px;margin:20px auto">'
      + '<div class="ch"><div class="t">进入面试</div><div class="s">粘贴招聘人员发来的邀请链接，或输入面试码</div></div>'
      + '<div class="cb">'
      + (opts.linkError ? '<div class="notice warn mb12">' + U.icon('warn')
          + '<div><b>' + e(opts.linkError) + '</b><br>请让招聘人员重新发送邀请链接，或改用「任务文件」作答。</div></div>' : '')
      + '<div class="fld-label">方式一 · 粘贴邀请链接<span class="tag ok">推荐</span></div>'
      + '<textarea id="c-task" placeholder="粘贴邀请链接或任务码" style="min-height:82px;font-size:12px;font-family:var(--mono);line-height:1.6"></textarea>'
      + '<div class="flex wrap mt8" style="gap:8px"><button class="btn primary" id="c-import">' + U.icon('arrow') + '载入面试</button>'
      + '<button class="btn" id="c-pick">' + U.icon('file') + '选择任务文件</button>'
      + '<input type="file" id="c-taskfile" accept=".txt,.json" style="display:none"></div>'
      + '<div class="link-hint">' + U.icon('info') + '<span>点开链接通常会自动进入作答；只有一段文字时粘贴到上面再点「载入面试」。</span></div>'

      + '<div class="or-line"><span>或 · 输入 6 位面试码</span></div>'
      + '<input type="text" id="c-code" maxlength="6" placeholder="例如 K7QM42" autocomplete="off" spellcheck="false"'
      + ' style="text-transform:uppercase;letter-spacing:6px;font-family:var(--mono);font-size:18px;text-align:center;height:46px">'
      + '<button class="btn block mt8" id="c-go" style="height:40px">进入面试</button>'
      + '<div class="notice warn mt12" id="c-miss" style="display:none">' + U.icon('warn')
      + '<div><b>云端没有找到这个面试码。</b><br>请确认面试码是否完整、是否已被招聘人员撤回；也可以改用「方式一」粘贴邀请链接。</div></div>'
      + '</div></div>', opts);

    var input = mount.querySelector('#c-code');
    var taskTa = mount.querySelector('#c-task');
    var miss = mount.querySelector('#c-miss');
    input.focus();
    input.addEventListener('input', function () {
      input.value = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
      miss.style.display = 'none';
    });
    input.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') go(); });
    mount.querySelector('#c-go').addEventListener('click', go);

    /* 任务码输入框：粘贴链接或任务码后可直接回车载入 */
    taskTa.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); doImport(); }
    });
    taskTa.addEventListener('paste', function () {
      window.setTimeout(function () {
        var v = taskTa.value.trim();
        if (v.length > 40 && global.Share.parseAny(v)) doImport();
      }, 60);
    });

    var fileInput = mount.querySelector('#c-taskfile');
    mount.querySelector('#c-pick').addEventListener('click', function () { fileInput.click(); });
    mount.querySelector('#c-import').addEventListener('click', doImport);
    fileInput.addEventListener('change', function () {
      var f = fileInput.files && fileInput.files[0];
      if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        taskTa.value = String(r.result || '');
        doImport();
      };
      r.onerror = function () { U.toast('文件读取失败', 'err'); };
      r.readAsText(f, 'utf-8');
    });

    function doImport() {
      var raw = taskTa.value.trim();
      if (!raw) { U.toast('请先粘贴邀请链接或任务码'); taskTa.focus(); return; }
      var parsed = global.Share.parseAny(raw);
      if (!parsed) { U.toast('无法识别：请确认整段链接或 T1 开头的任务码已完整复制', 'err'); taskTa.focus(); return; }
      if (parsed.kind !== 'task') { U.toast('这是作答回执，请交给招聘人员导入', 'err'); return; }
      var ses = global.Share.importTask(parsed.payload);
      if (!ses) { U.toast('任务内容不完整，请向招聘人员重新索取', 'err'); return; }
      view.code = ses.code; view.idx = 0; view.started = false; view.preview = false;
      if (ses.status !== '待作答') { submitted(mount, ses, {}); return; }
      intro(mount, ses, {});
    }

    function cloudLookup(code, cb) {
      var C = global.Cloud;
      if (!C || C.status() !== 'online') { cb(null); return; }
      C.findSessionByCode(code).then(function (r) {
        if (r && r.data) S.hydrate(r.data);
        cb(r ? r.session : null);
      }).catch(function () { cb(null); });
    }

    function enter(ses, code) {
      view.code = code; view.idx = 0; view.started = false;
      view.preview = !!opts.preview;
      render(mount, opts);
    }

    function go() {
      var code = (input.value || '').trim().toUpperCase();
      if (code.length < 4) { U.toast('请输入完整面试码'); input.focus(); return; }
      var ses = S.sessionByCode(code);
      if (ses) { enter(ses, code); return; }
      /* 访客模式没有云端读取权限：只凭 6 位码取不到题目，必须用带题目的邀请链接 */
      if (!cloudOnline()) {
        miss.style.display = 'flex';
        taskTa.focus();
        try { taskTa.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e0) { }
        U.toast('访客模式无法凭面试码取题，请使用招聘人员发来的完整邀请链接', 'err');
        return;
      }
      U.toast('正在从云端查询面试码…');
      cloudLookup(code, function (found) {
        if (found) { enter(found, code); return; }
        miss.style.display = 'flex';
        taskTa.focus();
        try { taskTa.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e0) { }
        U.toast('没有找到该面试码，请确认后重试或使用邀请链接', 'err');
      });
    }

  }

  function render(mount, opts) {
    opts = opts || {};
    view.preview = !!opts.preview;
    var ses = S.sessionByCode(view.code);
    mergeDraft(ses);

    if (!ses) { entry(mount, opts); return; }

    if (ses.status !== '待作答') { submitted(mount, ses, opts); return; }
    if (!view.started) { intro(mount, ses, opts); return; }
    answering(mount, ses, opts);
  }

  function intro(mount, ses, opts) {
    var mins = Math.max(5, Math.round(ses.questions.length * 2.5));
    mount.innerHTML = frame(
      '<div class="cand-card" style="max-width:640px;margin:16px auto">'
      + '<div class="ch"><div class="t">' + e(ses.jobTitle) + ' · 面试作答</div>'
      + '<div class="s">面试码 ' + e(ses.code) + '　共 ' + ses.questions.length + ' 题　预计 ' + mins + ' 分钟</div></div>'
      + '<div class="cb">'
      + '<div class="grid k2" style="gap:10px">'
      + '<div class="mini-stat"><div class="k">应聘岗位</div><div class="v">' + e(ses.jobTitle) + '</div></div>'
      + '<div class="mini-stat"><div class="k">题目数量</div><div class="v">' + ses.questions.length + ' 题</div></div>'
      + '</div>'
      + '<div class="notice info mt16">' + U.icon('info') + '<div><b>作答须知</b><br>'
      + '1. 每题建议 100 字以上，尽量结合具体项目与数据；<br>'
      + '2. 可键盘输入或语音输入，最后一题点「提交面试」完成。</div></div>'
      + '<button class="btn primary block mt16" id="c-start" style="height:42px">开始作答</button>'
      + '</div></div>', opts);

    mount.querySelector('#c-start').addEventListener('click', function () {
      if (opts.preview) { U.toast('预览模式：可体验作答流程，不会保存'); }
      view.started = true; view.idx = 0;
      render(mount, opts);
    });
  }

  function answering(mount, ses, opts) {
    var qs = ses.questions;
    var i = Math.max(0, Math.min(view.idx, qs.length - 1));
    view.idx = i;
    var q = qs[i];
    var text = answerOf(ses, q.id);
    var answeredCount = qs.filter(function (x) { return (answerOf(ses, x.id) || '').trim().length > 0; }).length;
    var pct = Math.round((answeredCount / qs.length) * 100);

    var dots = qs.map(function (x, k) {
      var has = (answerOf(ses, x.id) || '').trim().length > 0;
      return '<i class="' + (k === i ? 'cur' : (has ? 'done' : '')) + '"></i>';
    }).join('');

    mount.innerHTML = frame(
      '<div class="cand-card">'
      + '<div class="ch"><div class="t">第 ' + (i + 1) + ' 题 / 共 ' + qs.length + ' 题</div>'
      + '<div class="s">' + e(ses.jobTitle) + '　面试码 ' + e(ses.code) + '</div></div>'
      + '<div class="progress-line"><i style="width:' + pct + '%"></i></div>'
      + '<div class="cb">'
      + '<div class="q-stage">'
      + '<div class="qidx">' + (i + 1) + ' / ' + qs.length + '　<span class="tag">' + e(q.dim) + '</span></div>'
      + '<div class="qtext">' + e(q.text) + '</div>'
      + '<div class="qhint">' + e(q.hint || '') + '</div>'
      + '</div>'
      + '<div class="ans-area">'
      + '<div class="ans-head"><span class="ans-lab">回答内容</span>'
      + '<div class="ans-tools"><span class="small muted" id="c-count">' + text.replace(/\s/g, '').length + ' 字</span>'
      + '<button class="mic-btn" id="c-mic" type="button" title="点击开始语音输入">' + U.icon('mic') + '<span class="dot"></span><span class="mic-lb" id="c-mic-t">语音输入</span></button></div></div>'
      + '<textarea id="c-ans" placeholder="请在此输入你的回答……">' + e(text) + '</textarea>'
      + '<div class="mic-live" id="c-live" style="display:none"><span class="bars"><i></i><i></i><i></i><i></i></span><span id="c-live-t">正在听…</span></div>'
      + '<div class="ans-hint" id="c-mic-note" style="display:none"></div>'
      + '</div>'
      + '<div class="flex between mt12">'
      + '<button class="btn" id="c-prev"' + (i === 0 ? ' disabled' : '') + '>上一题</button>'
      + '<div class="flex">'
      + (i < qs.length - 1
        ? '<button class="btn primary" id="c-next">下一题</button>'
        : '<button class="btn primary" id="c-submit">提交面试</button>')
      + '</div></div>'
      + '<div class="dots mt16">' + dots + '<span class="small muted" style="margin-left:10px">已答 ' + answeredCount + '/' + qs.length + '</span></div>'
      + '</div></div>', opts);

    var ta = mount.querySelector('#c-ans');
    var counter = mount.querySelector('#c-count');
    ta.addEventListener('input', function () {
      counter.textContent = ta.value.replace(/\s/g, '').length + ' 字';
      setAnswer(ses, q.id, ta.value, opts.preview);
      var dot = mount.querySelectorAll('.dots i')[i];
      if (dot) dot.className = 'cur' + (ta.value.trim() ? ' done' : '');
    });

    /* ---------- 语音输入 ---------- */
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    var mic = mount.querySelector('#c-mic');
    var micT = mount.querySelector('#c-mic-t');
    var liveBar = mount.querySelector('#c-live');
    var liveT = mount.querySelector('#c-live-t');
    var noteEl = mount.querySelector('#c-mic-note');
    var rec = null, wantRec = false, restarts = 0, fatal = false, stream = null, busy = false;
    var origPlaceholder = ta.getAttribute('placeholder');

    function inFrame() {
      try { return window.self !== window.top; } catch (err) { return true; }
    }

    /* 语音可用性判断：把最常见的三个失败原因提前告诉候选人 */
    function envIssue() {
      if (inFrame()) return 'frame';
      if (window.isSecureContext === false) return 'insecure';
      if (!SR) return 'nosr';
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return 'nodmic';
      return '';
    }
    var ISSUE_TEXT = {
      frame: '预览窗口中无法使用麦克风，请改用键盘作答。',
      insecure: '当前地址不支持麦克风，请改用键盘作答。',
      nosr: '当前浏览器不支持语音识别，请改用键盘作答。',
      nodmic: '无法调用麦克风，请改用键盘作答。'
    };
    var issue = envIssue();
    if (issue && noteEl) {
      noteEl.innerHTML = U.icon('warn') + '<span>' + ISSUE_TEXT[issue] + '</span>'
        + (issue === 'frame' ? '<button class="btn sm" id="c-mic-pop" type="button">在新窗口打开</button>' : '');
      noteEl.style.display = 'flex';
      var pop = mount.querySelector('#c-mic-pop');
      if (pop) pop.addEventListener('click', function () { window.open(location.href, '_blank', 'noopener'); });
    }

    function syncCount() { counter.textContent = ta.value.replace(/\s/g, '').length + ' 字'; }

    function joinText(base, add) {
      add = String(add || '').replace(/\s+/g, ' ').trim();
      if (!add) return base;
      var b = String(base || '').replace(/\s+$/, '');
      if (!b) return add;
      var lastC = b.slice(-1), firstC = add.charAt(0);
      if (/[\u4e00-\u9fa5，。；：、！？]/.test(lastC)) return b + add;
      if (/[\u4e00-\u9fa5，。；：、！？]/.test(firstC)) return b + add;
      return b + ' ' + add;
    }

    function commitText(t) {
      var next = joinText(ta.value, t);
      if (next === ta.value) return;
      ta.value = next;
      syncCount();
      setAnswer(ses, q.id, ta.value, opts.preview);
      var dot = mount.querySelectorAll('.dots i')[i];
      if (dot) dot.className = 'cur done';
    }

    function setMicUI(on, label) {
      mic.classList.toggle('rec', !!on);
      micT.textContent = label || (on ? '停止录音' : '语音输入');
      if (liveBar) liveBar.style.display = on ? 'flex' : 'none';
      ta.setAttribute('placeholder', on ? '正在录音，说话内容会实时转成文字……' : origPlaceholder);
    }

    function releaseStream() {
      if (!stream) return;
      try { stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e0) { }
      stream = null;
    }

    function stopMic(silent) {
      wantRec = false; fatal = false; busy = false;
      if (rec) {
        try { rec.onend = null; rec.onerror = null; rec.onresult = null; rec.stop(); } catch (err) { }
        rec = null;
      }
      view.rec = null;
      releaseStream();
      setMicUI(false);
      if (!silent && liveT) liveT.textContent = '正在听…';
    }

    function beginRec() {
      if (!wantRec) return;
      var r;
      try { r = new SR(); }
      catch (err) { wantRec = false; setMicUI(false); releaseStream(); U.toast('语音识别初始化失败，请改用键盘输入', 'err'); return; }
      r.lang = 'zh-CN';
      r.continuous = true;
      r.interimResults = true;
      r.maxAlternatives = 1;
      rec = r; view.rec = r;
      if (liveT) liveT.textContent = '正在听…请直接说话';

      r.onresult = function (ev) {
        restarts = 0;
        var interim = '';
        for (var k = ev.resultIndex; k < ev.results.length; k++) {
          var res = ev.results[k];
          var txt = res[0] && res[0].transcript ? res[0].transcript : '';
          if (res.isFinal) commitText(txt);
          else interim += txt;
        }
        if (liveT) liveT.textContent = interim ? ('识别中：' + interim) : '正在听…请直接说话';
      };

      r.onerror = function (ev) {
        var c = ev.error || '';
        if (c === 'aborted') return;
        if (c === 'no-speech') { if (liveT) liveT.textContent = '没有听到声音，请靠近麦克风继续说'; return; }
        fatal = true; wantRec = false;
        var msg = '语音识别中断，可重新点击麦克风或改用键盘输入';
        if (c === 'not-allowed' || c === 'service-not-allowed') {
          msg = window.isSecureContext === false
            ? '语音识别需要 HTTPS 安全环境，当前页面无法调用麦克风'
            : '麦克风权限被拒绝：请点击地址栏左侧图标，允许麦克风后重试';
        } else if (c === 'audio-capture') msg = '未检测到可用麦克风设备，请检查设备连接';
        else if (c === 'network') msg = '语音识别服务连不上（浏览器需访问语音云服务）：请改用 Edge 浏览器，或直接键盘作答';
        U.toast(msg, 'err');
        stopMic(true);
      };

      r.onend = function () {
        rec = null; view.rec = null;
        if (wantRec && !fatal && restarts < 2) {
          restarts++;
          try { r.start(); return; } catch (err2) { }
        }
        if (wantRec) U.toast('识别已暂停，可再次点击麦克风继续', 'err');
        wantRec = false;
        releaseStream();
        setMicUI(false);
      };

      try { r.start(); }
      catch (err) {
        /* Chrome 偶发 InvalidStateError：稍等重试一次 */
        if (err && err.name === 'InvalidStateError' && wantRec) {
          window.setTimeout(function () { if (wantRec && !rec) beginRec(); }, 260);
          return;
        }
        wantRec = false; rec = null; view.rec = null; releaseStream(); setMicUI(false);
        U.toast('无法启动语音识别：' + (err && err.message ? err.message : '请改用键盘输入'), 'err');
      }
    }

    function startMic() {
      var problem = envIssue();
      if (problem) {
        var msg = problem === 'frame' ? '预览窗口中浏览器会拦截麦克风，请点「在新窗口打开」后重试'
          : problem === 'insecure' ? '语音输入需要 HTTPS 地址，当前页面被浏览器禁止调用麦克风'
            : problem === 'nosr' ? '当前浏览器不支持语音识别，请使用 Chrome / Edge，或改为键盘输入'
              : '当前浏览器无法调用麦克风，请使用 Chrome / Edge';
        U.toast(msg, 'err');
        if (noteEl && noteEl.style.display === 'none') { noteEl.style.display = 'flex'; }
        return;
      }
      if (busy || wantRec) return;
      busy = true; wantRec = true; restarts = 0; fatal = false;
      setMicUI(true, '启动中…');
      if (liveT) liveT.textContent = '正在申请麦克风权限…';

      /* 先显式申请权限并保留音轨，避免部分浏览器在识别开始时才发现没有权限 */
      navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
        .then(function (st) {
          stream = st;
          busy = false;
          if (!wantRec) { releaseStream(); setMicUI(false); return; }
          setMicUI(true, '停止录音');
          beginRec();
        })
        .catch(function (err) {
          busy = false; wantRec = false; setMicUI(false); releaseStream();
          var n = err && err.name;
          if (n === 'NotAllowedError' || n === 'SecurityError' || n === 'PermissionDeniedError') {
            U.toast('麦克风权限被拒绝：请点击地址栏左侧的锁形图标，允许麦克风后重试', 'err');
          } else if (n === 'NotFoundError' || n === 'DevicesNotFoundError') {
            U.toast('未检测到麦克风设备，请检查设备连接', 'err');
          } else if (n === 'NotReadableError' || n === 'TrackStartError') {
            U.toast('麦克风被其他程序占用，请关闭其它录音软件后重试', 'err');
          } else {
            U.toast('无法启用麦克风：' + (err && err.message ? err.message : '未知原因'), 'err');
          }
        });
    }

    mic.addEventListener('click', function () {
      if (wantRec) { stopMic(); return; }
      startMic();
    });

    mount.querySelector('#c-prev').addEventListener('click', function () {
      stopMic();
      view.idx = Math.max(0, i - 1);
      render(mount, opts);
    });
    var next = mount.querySelector('#c-next');
    if (next) next.addEventListener('click', function () {
      stopMic();
      view.idx = Math.min(qs.length - 1, i + 1);
      render(mount, opts);
    });
    var subBtn = mount.querySelector('#c-submit');
    if (subBtn) subBtn.addEventListener('click', function () {
      stopMic();
      var missing = qs.filter(function (x) { return (answerOf(ses, x.id) || '').trim().length < 2; });
      if (opts.preview) {
        U.toast('预览模式：未实际提交，正式作答时才生成评价', 'ok');
        return;
      }
      U.confirm({
        title: '提交面试',
        html: '<div style="line-height:1.8">共 ' + qs.length + ' 题，已完成 ' + (qs.length - missing.length) + ' 题。'
          + (missing.length ? '<br><span style="color:#b3261e">还有 ' + missing.length + ' 题未作答（第 ' + missing.map(function (x) { return qs.indexOf(x) + 1; }).join('、') + ' 题），未作答题目将按缺失计分。</span>' : '')
          + '<br>提交后不可再次作答，是否确认提交？</div>',
        okText: '确认提交',
        cancelText: '再检查一下',
        onOk: function () { doSubmit(mount, ses, opts); }
      });
    });

  }

  function doSubmit(mount, ses, opts) {
    ses.submittedAt = Date.now();
    ses.status = '已提交';
    saveDraft(ses);   /* 本机留档：访客刷新后仍能看到回执 */
    if (cloudOnline()) S.persist('sessions', ses, ['submittedAt', 'status', 'answers']);
    U.toast(cloudOnline() ? '已提交，感谢你的作答' : '已提交，请把回执交给招聘人员', 'ok');
    submitted(mount, ses, opts);
  }

  function submitted(mount, ses, opts) {
    var code = global.Share.receiptCode(ses);
    mount.innerHTML = frame(
      '<div class="cand-card" style="max-width:560px;margin:24px auto">'
      + '<div class="ch"><div class="t">面试已完成</div><div class="s">' + e(ses.jobTitle) + '　面试码 ' + e(ses.code) + '</div></div>'
      + '<div class="cb" style="text-align:center;padding:24px 20px 8px">'
      + '<div class="done-ico">' + U.icon('check') + '</div>'
      + '<div style="font-size:16px;font-weight:600;margin:12px 0 6px">感谢你的作答</div>'
      + '<p class="small muted" style="margin:0 auto;max-width:380px;line-height:1.9">你的回答已于 ' + S.fmtDateTime(ses.submittedAt)
      + ' 提交，招聘工作人员会尽快评估并联系你。面试码已失效，无需重复作答。</p>'
      + '</div>'
      + '<div class="cb" style="border-top:1px solid #eef1f6;text-align:left">'
      + '<div class="small b" style="margin-bottom:6px">作答回执</div>'
      + '<div class="small muted" style="line-height:1.9;margin-bottom:10px">如果本次是在自己的设备上作答，请把回执交给招聘人员，对方导入后可生成评价。'
      + '回执仅包含题目与你的回答，不含评分。</div>'
      + '<div class="flex wrap" style="gap:8px"><button class="btn primary" id="r-dl">' + U.icon('dl') + '下载回执文件</button>'
      + '<button class="btn" id="r-copy">复制回执码</button></div>'
      + (opts.preview ? '' : '')
      + '</div></div>', opts);

    mount.querySelector('#r-dl').addEventListener('click', function () {
      U.download('面试回执_' + (S.candOf(ses).name || ses.code) + '_' + ses.code + '.json',
        global.Share.receiptFile(ses), 'application/json');
      U.toast('回执文件已下载，请发给招聘人员', 'ok');
    });
    mount.querySelector('#r-copy').addEventListener('click', function () {
      U.copy(code);
    });

    if (opts.preview) {
      var card = mount.querySelector('.cand-card .cb:last-child');
      var btn = document.createElement('button');
      btn.className = 'btn block mt12';
      btn.textContent = '返回工作台';
      btn.addEventListener('click', function () { global.App.go('#/hr'); });
      if (card) card.appendChild(btn);
    }
  }

  global.Candidate = {
    render: function (mount, query) {
      var p = parseQuery(query);
      view.preview = p.preview === '1';
      guestId();   /* 一进作答页就落一个本机随机标识，草稿与回执都挂在它下面 */

      /* 链接里的 d 参数可能被聊天工具二次转义，这里再兜底取一次 */
      var token = p.d || '';
      if (!token) {
        var m = String(location.search || '').match(/[?&]d=([^&]+)/);
        if (m) { try { token = decodeURIComponent(m[1]); } catch (e1) { token = m[1]; } }
      }

      /* 带任务码的链接：自动载入任务，可直接作答 */
      if (token) {
        var parsed = global.Share.parseAny(token);
        if (parsed && parsed.kind === 'task') {
          var imported = global.Share.importTask(parsed.payload);
          if (imported) {
            /* 本机草稿回灌：访客刷新后应看到「已提交 / 回执」状态，而不是从头再答一遍 */
            mergeDraft(imported);
            view.code = imported.code; view.idx = 0; view.started = false;
            if (imported.status !== '待作答') { submitted(mount, imported, { preview: false }); return; }
            intro(mount, imported, { preview: false });
            return;
          }
        }
        entry(mount, {
          preview: view.preview,
          linkError: parsed && parsed.kind === 'rct' ? '这是作答回执链接，不能用来作答' : '邀请链接不完整（可能被聊天工具截断）'
        });
        return;
      }

      if (p.code) {
        var code = String(p.code).toUpperCase();
        view.code = code;
        view.idx = 0;
        view.started = false;
        var ses = S.sessionByCode(code);
        mergeDraft(ses);
        if (ses) {
          if (ses.status !== '待作答') { submitted(mount, ses, { preview: view.preview }); return; }
          intro(mount, ses, { preview: view.preview });
          return;
        }
        var C = global.Cloud;
        if (C && C.status() === 'online') {
          mount.innerHTML = frame('<div class="cand-card" style="max-width:520px;margin:24px auto"><div class="cb">'
            + '<div class="t">正在从云端载入面试任务…</div>'
            + '<div class="s">面试码 ' + e(code) + '</div></div></div>', {});
          C.findSessionByCode(code).then(function (r) {
            if (r && r.data) S.hydrate(r.data);
            var s2 = r ? r.session : null;
            if (!s2) {
              view.code = '';
              entry(mount, { preview: view.preview, linkError: '没有找到面试码 ' + code + ' 对应的面试任务' });
              return;
            }
            if (s2.status !== '待作答') { submitted(mount, s2, { preview: view.preview }); return; }
            intro(mount, s2, { preview: view.preview });
          }).catch(function () {
            view.code = '';
            entry(mount, { preview: view.preview, linkError: '云端读取失败，请稍后重试或让招聘人员重新发送链接' });
          });
          return;
        }
        view.code = '';
        entry(mount, { preview: view.preview, linkError: '没有面试码 ' + code + ' 对应的面试任务' });
        return;
      }
      entry(mount, { preview: view.preview });
    }
  };
})(window);
