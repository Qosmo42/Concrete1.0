/* 邮箱简历同步：经平台托管数据接口（PlatformApi）读取收件箱简历附件，批量入库 */
(function (global) {
  'use strict';
  var S = global.Store, U = global.UI;
  function esc(v) { return S.esc(v == null ? '' : String(v)); }
  /* 邮箱凭据（账号 + 授权码）记在本机 localStorage：填过一次，下次自动带出。
     业务数据仍只走云数据面；这一项是便利项的例外，弹窗里提供「清除本机凭据」。 */
  var LS_CFG = 'ri.mailbox.cfg';
  var memSeen = {};

  function cfg() {
    try {
      var raw = global.localStorage && global.localStorage.getItem(LS_CFG);
      if (raw) return JSON.parse(raw) || {};
    } catch (e) { }
    return {};
  }
  function saveCfg(c) {
    try {
      if (c && (c.user || c.code)) global.localStorage.setItem(LS_CFG, JSON.stringify(c));
      else global.localStorage.removeItem(LS_CFG);
    } catch (e) { }
  }
  function seen() { return memSeen; }
  function markSeen(k) { memSeen[k] = Date.now(); }

  function host() {
    var h = document.getElementById('modal-host');
    if (!h) {
      h = document.createElement('div');
      h.id = 'modal-host';
      document.body.appendChild(h);
    }
    return h;
  }

  function grams(t) {
    var out = {}, s = String(t || '').replace(/[\s\-—·、,，/（）()]/g, '');
    for (var i = 0; i < s.length - 1; i++) out[s.substr(i, 2)] = 1;
    return out;
  }
  function guessJob(subject, jobs) {
    var s = String(subject || ''), sg = grams(s);
    var best = '', score = 0;
    jobs.forEach(function (j) {
      var sc = 0;
      if (j.title && s.indexOf(j.title) > -1) sc += 8;
      var tg = grams(j.title);
      Object.keys(tg).forEach(function (g) { if (sg[g]) sc += 1; });
      (j.skills || []).forEach(function (k) { if (k && s.indexOf(k) > -1) sc += 2; });
      if (j.dept && s.indexOf(j.dept) > -1) sc += 1;
      if (sc > score) { score = sc; best = j.id; }
    });
    return score >= 3 ? best : '';
  }

  function emailOf(from) {
    var m = String(from || '').match(/[\w.+-]+@[\w-]+\.[\w.]+/);
    return m ? m[0] : '';
  }

  function phoneOf(text) {
    var m = String(text || '').match(/1[3-9]\d{9}/);
    return m ? m[0] : '';
  }

  var MIME = {
    '.pdf': 'application/pdf',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.doc': 'application/msword',
    '.txt': 'text/plain',
    '.md': 'text/markdown'
  };
  function mimeOf(name) {
    var m = String(name || '').toLowerCase().match(/\.[a-z0-9]+$/);
    return (m && MIME[m[0]]) || 'application/octet-stream';
  }
  function fileOf(b64, name) {
    if (!b64) return null;
    var bin = atob(b64), len = bin.length, arr = new Uint8Array(len);
    for (var i = 0; i < len; i++) arr[i] = bin.charCodeAt(i);
    var type = mimeOf(name);
    try { return new File([new Blob([arr], { type: type })], name, { type: type }); }
    catch (e) { var b = new Blob([arr], { type: type }); b.name = name; return b; }
  }

  /* ---------------- 邮件分类：简历投递 / 其他 ----------------
     投递邮件标题的规律：带「应聘/简历/求职/投递」，或附件名里就有「简历/姓名-岗位」。
     广告、登录提醒、报表、成绩单、证明这类不需要解析，归到「其他」，不参与默认勾选。 */
  var RESUME_RE = /简历|履历|resume|\bcv\b|求职|应聘|投递|申请|个人|作品集|portfolio|内推/i;
  var EXCLUDE_RE = /登录|登陆|提醒|验证码|通知|公告|报表|报告|周报|月报|日报|账单|发票|对账|广告|推广|促销|优惠|活动|订阅|退订|unsubscribe|成绩单|证明|证书|体检|报销|工资|合同|会议|邀请|激活|注册|安全|风险|异常|额度|还款|贷款|保险|快递|订单|物流/i;

  function pickAtt(m) {
    var atts = (m.attachments || []).slice(0, 3);
    if (!atts.length) return null;
    for (var i = 0; i < atts.length; i++) {
      if (/简历|履历|resume|\bcv\b|求职|应聘/i.test(String(atts[i].filename || ''))) return atts[i];
    }
    var best = atts[0];
    for (var j = 1; j < atts.length; j++) {
      if ((atts[j].textLen || 0) > (best.textLen || 0)) best = atts[j];
    }
    return best;
  }

  function kindOf(m) {
    var att = pickAtt(m);
    if (!att) return 'other';
    var fn = String(att.filename || '');
    if (/^邮件正文/.test(fn)) return 'other';   // 历史数据里的正文兜底，不当简历附件
    var files = (m.attachments || []).map(function (a) { return String(a.filename || ''); }).join(' ');
    var hay = String(m.subject || '') + ' ' + files;
    if (RESUME_RE.test(hay)) return 'resume';
    if (EXCLUDE_RE.test(hay)) return 'other';
    return 'resume';   // 有文档附件、又不是已知的非简历类型，默认按投递处理
  }

  function normName(v) { return String(v || '').replace(/\s/g, '').trim(); }
  function normPhone(v) { return String(v || '').replace(/\D/g, ''); }

  /* 姓名兜底：优先从附件名（「刘竞东简历.pdf」「产品经理_杨雨薇_硕士…」）与
     邮件主题（「应聘Java工程师-张伟」）里取，绝不把主题里的任意片段当姓名。 */
  var NAME_BAD = /大学|学院|学校|专业|学历|硕士|博士|本科|研究生|工程师|经理|主管|总监|专员|实习|应届|简历|求职|应聘|投递|申请|个人|作品|附件|岗位|招聘|技术|科学|工程|管理|计算机|电子|通信|自动化|机械|材料|统计|数学|物理|化学|经济|金融|贸易|会计|营销|英语|法学|新闻|设计|艺术|信息|系统|平台|方案|解决|模板|示例|文档|表格|名单/;
  function nameOk(n) {
    /* 与简历解析共用同一套判定（干扰词 + 姓氏表），两边结果才一致 */
    if (global.Resume && global.Resume.nameOk) return global.Resume.nameOk(n);
    var s = String(n || '').replace(/[^\u4e00-\u9fa5]+/g, '');
    if (!/^[\u4e00-\u9fa5]{2,4}$/.test(s)) return '';
    if (NAME_BAD.test(s)) return '';
    return s;
  }
  function nameFromFile(fn) {
    var base = String(fn || '').replace(/\.[a-z0-9]+$/i, '');
    var segs = base.split(/[-_—–·\s（）()\[\]【】]+/).filter(Boolean);
    for (var i = 0; i < segs.length; i++) {
      var n = nameOk(segs[i].replace(/的?个人简历|简历/g, '').replace(/[的了]+$/, ''));
      if (n) return n;
    }
    var m = base.match(/([\u4e00-\u9fa5]{2,4})的?简历/);
    return (m && nameOk(m[1])) || '';
  }
  function nameFromSubject(subject) {
    var segs = String(subject || '').split(/[-_—–·\s（）()\[\]【】|｜,，:：]+/).filter(Boolean);
    for (var i = 0; i < segs.length; i++) {
      var n = nameOk(segs[i].replace(/^(应聘|求职|投递|申请|简历)+/, ''));
      if (n) return n;
    }
    return '';
  }
  /* 排重口径：同渠道（邮箱）+ 同姓名，且手机号或邮箱一致即认为是同一个人；
     老数据没有联系方式时退化为「同渠道 + 同姓名」。命中则覆盖，不再新增。 */
  /* 排重口径：同渠道（邮箱）+ 同姓名，且手机号或邮箱一致即认为是同一个人；
     老数据没有联系方式时退化为「同渠道 + 同姓名」。命中则覆盖，不再新增。
     注意：简历池是服务端分页的，本地 store 只有当前页，所以本地没命中时要再查一次云端。 */
  function findExisting(name, phone, email) {
    var nm = normName(name), ph = normPhone(phone), em = String(email || '').toLowerCase();
    if (!nm) return Promise.resolve(null);
    function pick(rows) {
      for (var i = 0; i < (rows || []).length; i++) {
        var c = rows[i];
        if (c.channel !== '邮箱') continue;
        if (normName(c.name) !== nm) continue;
        var cph = normPhone(c.phone), cem = String(c.email || '').toLowerCase();
        if (ph && cph && ph === cph) return c;
        if (em && cem && em === cem) return c;
        if (!cph && !cem) return c;
      }
      return null;
    }
    var local = pick(S.get().candidates);
    if (local) return Promise.resolve(local);
    if (!global.DB || !global.DB.list) return Promise.resolve(null);
    return global.DB.list('candidates', { limit: 20, where: { name: name } })
      .then(function (rows) { return pick(rows); }, function () { return null; });
  }

  function open() {
    var c = cfg();
    var st = S.get();
    var jobs = st.jobs || [];
    var state = { mails: [], picked: {}, jobOf: {}, tab: 'resume' };

    var h = host();
    h.innerHTML = ''
      + '<div class="modal-mask"><div class="modal wide" role="dialog" aria-modal="true">'
      + '<div class="mh">从邮箱导入简历<span class="sub" style="font-weight:400;margin-left:8px">收件箱附件自动解析入库</span></div>'
      + '<div class="mb">'
      + '<div class="mbox-help">'
      + '<b>使用方法</b>'
      + '<span>填写邮箱账号与客户端授权码，先「测试连接」确认可登录，再「同步收件箱」拉取带简历附件的邮件。</span>'
      + '<span class="sub">授权码在邮箱网页版「设置 → POP3/SMTP/IMAP」中开启并生成，不是网页登录密码；邮箱读取经平台托管接口完成，无需在本机安装任何程序。</span>'
      + '<span class="sub">邮箱账号与授权码记在本机浏览器里，下次打开自动带出；换人使用点「清除本机凭据」即可。</span>'
      + '<span class="sub">同步结果按「简历投递 / 其他」分组，广告、登录提醒、报表等归入「其他」，需要你勾选后才会导入；同一渠道下姓名 + 手机号/邮箱相同的候选人会被覆盖更新。</span>'
      + '</div>'
      + '<div class="row"><div class="field"><label>邮箱账号</label>'
      + '<input type="text" id="mb-user" placeholder="hr@126.com" value="' + esc(c.user || '') + '"></div>'
      + '<div class="field"><label>客户端授权码</label>'
      + '<input type="password" id="mb-code" placeholder="16 位授权码（非网页登录密码）" value="' + esc(c.code || '') + '"></div></div>'
      + '<div class="row"><div class="field"><label>同步范围</label>'
      + '<select id="mb-limit"><option value="10">最近 10 封</option><option value="20" selected>最近 20 封</option>'
      + '<option value="40">最近 40 封</option><option value="60">最近 60 封</option></select></div>'
      + '<div class="field"><label>过滤</label>'
      + '<label class="sub" style="display:flex;align-items:center;gap:6px;padding-top:8px">'
      + '<input type="checkbox" id="mb-unseen"> 仅未读邮件</label></div></div>'
      + '<div class="row tight" style="margin:4px 0 12px">'
      + '<button class="btn" id="mb-test">测试连接</button>'
      + '<button class="btn primary" id="mb-sync">同步收件箱</button>'
      + '<label class="sub" style="display:flex;align-items:center;gap:6px;margin-left:auto">'
      + '<input type="checkbox" id="mb-remember" checked> 记住在本机（下次自动带出）</label>'
      + '<button class="btn ghost sm" type="button" id="mb-forget">清除本机凭据</button></div>'
      + '<div id="mb-msg" class="tip"></div>'
      + '<div id="mb-tabs" class="seg" style="margin-top:10px;display:none">'
      + '<button type="button" data-tab="resume" class="on">简历投递（0）</button>'
      + '<button type="button" data-tab="other">其他（0）</button></div>'
      + '<div id="mb-bar" class="mail-bar" style="display:none"></div>'
      + '<div id="mb-list"></div>'
      + '</div>'
      + '<div class="mf"><button class="btn" id="mb-close">关闭</button>'
      + '<button class="btn primary" id="mb-import">导入选中（0）</button></div>'
      + '</div></div>';

    var mask = h.querySelector('.modal-mask');
    var msg = h.querySelector('#mb-msg');
    var listBox = h.querySelector('#mb-list');
    var importBtn = h.querySelector('#mb-import');
    var tabsBox = h.querySelector('#mb-tabs');
    var barBox = h.querySelector('#mb-bar');

    function readCfg() {
      return {
        user: h.querySelector('#mb-user').value.trim(),
        code: h.querySelector('#mb-code').value.trim()
      };
    }
    function api() { return global.PlatformApi; }
    function errText(e) {
      if (!e) return '操作失败';
      if (e.layer === 'network') return e.message || '网络不可用，请检查网络后重试';
      if (e.layer === 'token') return e.message || '获取访问令牌失败，请稍后重试';
      return e.message || '操作失败';
    }
    /* 正文按块取：平台托管接口会把响应体写进调用日志，单次响应不能太大，
       所以「同步收件箱」只拿元数据，导入时再逐条分块取正文（最多 3 块 / 12000 字）。 */
    var FETCH_CHARS = 6000, FETCH_TOTAL = 12000, FETCH_ROUNDS = 3;

    function fetchText(c2, m, att) {
      var got = '', off = 0, round = 0;
      function step() {
        if (round > 0 && (!off || got.length >= FETCH_TOTAL || round >= FETCH_ROUNDS)) {
          return Promise.resolve({ text: got.slice(0, FETCH_TOTAL) });
        }
        return api().invoke('/api/mailbox/fetch', 'POST', {
          user: c2.user, authcode: c2.code, uid: m.uid, filename: att.filename,
          offset: off, maxChars: FETCH_CHARS
        }).then(function (d) {
          round++;
          got += (d.text || '');
          off = d.text ? (Number(d.nextOffset) || 0) : 0;
          return step();
        });
      }
      return step();
    }

    /* 原件留档：附件原文字节走 /fetch?part=base64 分块取回（单块 36000 字符 ≈ 27KB 原文，
       受服务端 48KB 响应预算约束）。原件上限 3MB：一块 36000 字符，3MB 原文约 115 块，
       所以按钮上要显示进度，不能让人干等。 */
    var RESUME_MAX = 3 * 1024 * 1024, B64_CHUNK = 36000, B64_ROUNDS = 130;

    function loadBlob(c2, m, att, onProgress) {
      var got = '', off = 0, round = 0, total = 0;
      function step() {
        return api().invoke('/api/mailbox/fetch', 'POST', {
          user: c2.user, authcode: c2.code, uid: m.uid, filename: att.filename,
          part: 'base64', offset: off, maxChars: B64_CHUNK
        }).then(function (d) {
          round++;
          if (!total && d.total) total = Number(d.total) || 0;
          got += (d.base64 || '');
          off = d.base64 ? (Number(d.nextOffset) || 0) : 0;
          if (onProgress && total) onProgress(got.length, total);
          if (off > 0 && round < B64_ROUNDS) return step();
          return got;
        });
      }
      return step();
    }

    function persist() {
      if (h.querySelector('#mb-remember').checked) saveCfg(readCfg());
      else saveCfg(null);
    }
    function tip(text, kind) {
      msg.className = 'tip' + (kind === 'err' ? ' err' : kind === 'ok' ? ' ok' : '');
      msg.textContent = text || '';
    }

    function groups() {
      var g = { resume: [], other: [] };
      state.mails.forEach(function (m) {
        m.kind = kindOf(m);
        g[m.kind].push(m);
      });
      return g;
    }

    function renderTabs() {
      var g = groups();
      tabsBox.style.display = '';
      tabsBox.querySelectorAll('[data-tab]').forEach(function (b) {
        var t = b.getAttribute('data-tab');
        b.textContent = (t === 'resume' ? '简历投递' : '其他') + '（' + g[t].length + '）';
        if (state.tab === t) b.classList.add('on'); else b.classList.remove('on');
      });
      return g;
    }

    function renderList() {
      var sn = seen();
      var g = renderTabs();
      var rows = g[state.tab] || [];
      if (!rows.length) {
        barBox.style.display = 'none';
        listBox.innerHTML = '<div class="mail-empty">'
          + (state.mails.length ? '这一组没有邮件' : '还没有同步结果') + '</div>';
        countPicked();
        return;
      }
      var pickedHere = 0;
      rows.forEach(function (m) { if (state.picked[m.uid + '|' + (pickAtt(m) || {}).filename]) pickedHere++; });
      barBox.style.display = '';
      barBox.innerHTML = '<label style="display:flex;align-items:center;gap:6px;cursor:pointer">'
        + '<input type="checkbox" id="mb-all"' + (pickedHere === rows.length ? ' checked' : '') + '> 全选本组'
        + '</label><span class="sub">共 ' + rows.length + ' 封，已选 ' + pickedHere + ' 封</span>';

      var html = '<div class="mail-list">';
      rows.forEach(function (m) {
        var att = pickAtt(m);
        var key = m.uid + '|' + att.filename;
        var dup = !!sn[key];
        var ok = (att.textLen || 0) > 20;
        var checked = !!state.picked[key];
        html += '<div class="mail-row' + (dup ? ' dup' : '') + '">'
          + '<label class="mr-head"><input type="checkbox" data-k="' + esc(key) + '"' + (checked ? ' checked' : '') + '>'
          + '<span class="mr-main"><span class="b">' + esc(m.subject || '(无主题)') + '</span>'
          + '<span class="sub">' + esc(m.from) + ' · ' + esc(m.date) + '</span></span>'
          + (dup ? '<span class="tag">已导入</span>'
                : (m.kind === 'other' ? '<span class="tag warn">非简历</span>'
                : (ok ? '' : '<span class="tag warn">无文字</span>')))
          + '</label>'
          + '<div class="mr-body"><span class="sub mono">' + esc(att.filename) + '</span>'
          + '<span class="sub">· ' + ((att.size || 0) / 1024).toFixed(0) + 'KB · 解析 ' + (att.textLen || 0) + ' 字</span>'
          + '<select data-job="' + esc(key) + '" class="mr-job">'
          + '<option value="">选择岗位</option>'
          + jobs.map(function (j) {
            return '<option value="' + j.id + '"' + (state.jobOf[key] === j.id ? ' selected' : '') + '>'
              + esc(j.title) + (j.dept ? '（' + esc(j.dept) + '）' : '') + '</option>';
          }).join('')
          + '</select></div></div>';
      });
      html += '</div>';
      listBox.innerHTML = html;

      var all = barBox.querySelector('#mb-all');
      if (all) all.addEventListener('change', function () {
        rows.forEach(function (m) {
          var k = m.uid + '|' + pickAtt(m).filename;
          state.picked[k] = all.checked;
        });
        renderList();
      });
      listBox.querySelectorAll('[data-k]').forEach(function (cb) {
        cb.addEventListener('change', function () {
          state.picked[cb.getAttribute('data-k')] = cb.checked;
          renderList();
        });
      });
      listBox.querySelectorAll('[data-job]').forEach(function (sel) {
        sel.addEventListener('change', function () {
          state.jobOf[sel.getAttribute('data-job')] = sel.value;
        });
      });
      countPicked();
    }

    function countPicked() {
      var n = 0;
      Object.keys(state.picked).forEach(function (k) { if (state.picked[k]) n++; });
      importBtn.textContent = '导入选中（' + n + '）';
      importBtn.disabled = n === 0;
    }

    tabsBox.querySelectorAll('[data-tab]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.tab = b.getAttribute('data-tab');
        renderList();
      });
    });

    function doSync() {
      var c2 = readCfg();
      if (!c2.user || !c2.code) { tip('请填写邮箱账号与客户端授权码', 'err'); return; }
      persist();
      tip('正在连接邮箱并解析附件，请稍候…');
      h.querySelector('#mb-sync').disabled = true;
      api().invoke('/api/mailbox/list', 'POST', {
        user: c2.user, authcode: c2.code,
        limit: Number(h.querySelector('#mb-limit').value),
        unseenOnly: h.querySelector('#mb-unseen').checked
      }).then(function (r) {
        h.querySelector('#mb-sync').disabled = false;
        state.mails = (r.mails || []).filter(function (m) { return m.attachments && m.attachments.length; });
        state.picked = {};
        var g = groups();
        state.mails.forEach(function (m) {
          var att = pickAtt(m);
          state.jobOf[m.uid + '|' + att.filename] = guessJob(m.subject, jobs) || (jobs[0] ? jobs[0].id : '');
        });
        if (!g.resume.length && g.other.length) state.tab = 'other';
        renderList();
        tip('共找到 ' + state.mails.length + ' 封带附件的邮件：简历投递 ' + g.resume.length
          + ' 封、其他 ' + g.other.length + ' 封；勾选需要导入的邮件，广告/提醒类都在「其他」里'
          + (r.truncated ? '（邮件较多，本次只列出较新的一批）' : ''), 'ok');
      }).catch(function (e) {
        h.querySelector('#mb-sync').disabled = false;
        tip(errText(e), 'err');
      });
    }

    h.querySelector('#mb-forget').addEventListener('click', function () {
      saveCfg(null);
      h.querySelector('#mb-user').value = '';
      h.querySelector('#mb-code').value = '';
      tip('已清除本机保存的邮箱凭据', 'ok');
    });


    h.querySelector('#mb-test').addEventListener('click', function () {
      var c2 = readCfg();
      if (!c2.user || !c2.code) { tip('请先填写邮箱账号与客户端授权码', 'err'); return; }
      persist();
      tip('正在测试连接…');
      var btn = h.querySelector('#mb-test');
      btn.disabled = true;
      api().invoke('/api/mailbox/test', 'POST', { user: c2.user, authcode: c2.code })
        .then(function (d) { btn.disabled = false; tip(d.message || '连接成功', 'ok'); })
        .catch(function (e) { btn.disabled = false; tip(errText(e), 'err'); });
    });

    h.querySelector('#mb-sync').addEventListener('click', doSync);

    importBtn.addEventListener('click', function () {
      var keys = Object.keys(state.picked).filter(function (k) { return state.picked[k]; });
      if (!keys.length) return;
      var c2 = readCfg();
      if (!c2.user || !c2.code) { tip('请先填写邮箱账号与客户端授权码', 'err'); return; }
      persist();
      var picked = [];
      state.mails.forEach(function (m) {
        var att = pickAtt(m);
        var key = m.uid + '|' + att.filename;
        if (state.picked[key]) picked.push({ m: m, att: att, key: key });
      });
      importBtn.disabled = true;
      importBtn.textContent = '导入中…';

      var idx = 0, added = 0, updated = 0, filtered = 0, withFile = 0, oversize = 0, skipped = 0, lastErr = '';
      var filteredNames = [];
      function finishAll() {
        renderList();
        var parts = [];
        if (added) parts.push('新增 ' + added + ' 位');
        if (updated) parts.push('覆盖更新 ' + updated + ' 位');
        if (filtered) parts.push('筛除 ' + filtered + ' 位（已淘汰/已入职' + (filteredNames.length ? '：' + filteredNames.join('、') : '') + '）');
        if (!parts.length) parts.push('没有可导入的候选人');
        var extra = skipped ? '，跳过 ' + skipped + ' 条（无文字、未选岗位或已淘汰/已入职）' : '';
        var f = (withFile ? '（含原件 ' + withFile + ' 份）' : '')
          + (oversize ? '，' + oversize + ' 份原件超过 3MB 未留档（正文已入库，可让本人补发小体积简历）' : '');
        var why = ((added || updated) || !lastErr) ? '' : '：' + lastErr;
        tip('导入完成：' + parts.join('、') + f + extra + why, (added || updated || filtered) ? 'ok' : 'err');
        importBtn.textContent = '导入选中（0）';
      }
      function next() {
        if (idx >= picked.length) { finishAll(); return; }
        var it = picked[idx++];
        var jobId = state.jobOf[it.key] || '';
        if (!jobId) { skipped++; next(); return; }
        importBtn.textContent = '导入中（' + idx + '/' + picked.length + '）…';

        var blobP = null;
        function getFile() {
          if (blobP) return blobP;
          var size = Number(it.att.size) || 0;
          /* 超过 3MB 不留档：原件要经 48KB 响应预算分块取回，再大就是上百次调用 */
          if (!size || size > RESUME_MAX) { if (size > RESUME_MAX) oversize++; return Promise.resolve(null); }
          blobP = loadBlob(c2, it.m, it.att, function (gotLen, totalLen) {
            var pct = Math.min(99, Math.round(gotLen / totalLen * 100));
            importBtn.textContent = '取原件 ' + pct + '%（' + idx + '/' + picked.length + '）…';
          }).then(function (b64) {
            return b64 ? fileOf(b64, it.att.filename) : null;
          }, function () { return null; });
          return blobP;
        }

        function addCandidate(finalText) {
          if (!finalText || finalText.replace(/\s/g, '').length < 20) { skipped++; next(); return; }
          var p = global.Resume.parse(finalText);
          var job = S.jobById(jobId) || {};
          /* 姓名优先级：附件名 > 邮件主题 > 简历正文解析（PDF 文字顺序乱，解析最不可靠） */
          var name = nameFromFile(it.att.filename) || nameFromSubject(it.m.subject) || p.name || '邮箱候选人';
          var phone = phoneOf(finalText), mail = emailOf(it.m.from);
          var patch = {
            name: name,
            jobId: jobId,
            jobTitle: job.title || '',
            edu: p.edu || '',
            years: p.years == null ? null : p.years,
            school: p.school || '',
            major: p.major || '',
            skills: p.skills || [],
            projects: p.projects || [],
            resumeText: finalText,
            fileName: it.att.filename,
            phone: phone,
            email: mail,
            channel: '邮箱',
            note: '来自邮箱：' + (it.m.subject || '')
          };
          findExisting(name, phone, mail).then(function (hit) {
            var cand;
            if (hit && (hit.stage === '已淘汰' || hit.stage === '已入职')) {
              /* 已淘汰 / 已入职属于终态档案：再次投递不覆盖、不复活，直接筛除 */
              filtered++;
              filteredNames.push((name || '未命名') + '（' + hit.stage + '）');
              markSeen(it.key);
              skipped++;
              next();
              return;
            }
            if (hit) {
              /* 命中的人可能不在本地 store（简历池是服务端分页、只留当前页），
                 那种情况下 S.updateCandidate 找不到对象会静默不写，必须直接落云端 */
              if (S.candidateById(hit.id)) {
                cand = S.updateCandidate(hit.id, patch) || hit;
              } else {
                cand = hit;
                if (global.DB && global.DB.update) {
                  global.DB.update('candidates', hit.id, patch).catch(function () {});
                }
              }
              updated++;
            } else {
              patch.stage = '待筛选';
              cand = S.addCandidate(patch);
              added++;
              /* 新简历首次录入：拿到真实 id 后调大模型按投递岗位评分 */
              if (cand && cand.id && global.AI && global.AI.scoreCandidate) {
                var cid0 = cand.id;
                (global.DB && global.DB.waitRealId ? global.DB.waitRealId(cid0, 60000) : Promise.resolve(cid0))
                  .then(function (real) { global.AI.scoreCandidate(real || cid0, { quiet: true }); }, function () { });
              }
            }
            markSeen(it.key);
            getFile().then(function (f) {
              /* 原件取不到（超过 3MB 或取块失败）：老候选人保持原样，新候选人把文件名清掉，
                 否则详情页会挂一个点不开的文件 */
              if (!f || !cand) {
                if (cand && !f && !hit && cand.fileName) S.updateCandidate(cand.id, { fileName: '' });
                next();
                return;
              }
              importBtn.textContent = '保存原件（' + idx + '/' + picked.length + '）…';
              var saved = (global.HR && global.HR.saveResumeFile) ? global.HR.saveResumeFile(cand.id, f) : null;
              Promise.resolve(saved).then(function (ok) {
                if (ok) withFile++;
                next();
              }, function () { next(); });
            });
          }, function () { skipped++; next(); });
        }

        fetchText(c2, it.m, it.att).then(function (r) {
          var text = r.text || '';
          if (text.replace(/\s/g, '').length >= 20) { addCandidate(text); return; }
          /* 正文抽不出：把原件取回浏览器再解析一次（PDF 里的文字层兜底） */
          getFile().then(function (f) {
            if (!f || !global.PdfText) { skipped++; next(); return; }
            global.PdfText.extractFile(f).then(function (x) {
              addCandidate(x.text || '');
            }, function () { skipped++; next(); });
          });
        }).catch(function (e) {
          lastErr = errText(e);
          skipped++;
          next();
        });
      }
      next();
    });

    h.querySelector('#mb-close').addEventListener('click', function () { h.innerHTML = ''; });
    mask.addEventListener('click', function (ev) { if (ev.target === mask) h.innerHTML = ''; });
  }

  global.Mailbox = { open: open };
})(window);
