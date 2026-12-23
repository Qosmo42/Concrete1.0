/* 简历池：简历入库、筛选、候选人详情（阶段推进 / 面试 / 评价 / offer） */
(function (global) {
  'use strict';
  var S = global.Store, U = global.UI;
  var HR = global.HR = global.HR || {};
  function e(s) { return S.esc(s); }


  /* 简历正文展示：优先用真实换行；被 PDF 解析压成一行的长文按小标题补断行（只影响展示） */
  var HEAD_STRONG = /(个人信息|基本信息|教育背景|教育经历|工作经历|实习经历|项目经历|科研经历|校园经历|实践经历|自我评价|获奖情况|荣誉证书|研究成果)/g;
  var HEAD_WEAK = /(专业技能|技能特长|技能|语言|学历|证书)(?=\s*[:：])/g;
  function resumeHtml(text) {
    var t = String(text || '').replace(/\r\n?/g, '\n');
    if (t.indexOf('\n') === -1 && t.length > 200) {
      t = t.replace(HEAD_STRONG, function (m, _p, off) { return off > 0 ? '\n' + m : m; });
      t = t.replace(HEAD_WEAK, function (m, _p, off) { return off > 0 ? '\n' + m : m; });
    }
    return S.nl2br(t);
  }

  /* 原件上限：平台侧实测单次请求体约 20MB、单字段可回读 20MB base64，1MB 是早先的保守猜测。
     这里按「原件 5MB」控制（base64 约 6.7MB），再大仍只保留可解析的正文。 */
  var RESUME_MAX = 5 * 1024 * 1024;

  /* 原件没写进去就把文件名清掉，否则详情页会显示一个点不开的文件 */
  function rollbackFile(candId) {
    var c = S.candidateById(candId);
    if (!c || !c.fileName) return;
    S.updateCandidate(candId, { fileName: '' });
  }

  /* 简历原件留档：入库后写入 ri_resume_files，详情页可预览 / 下载 / 打印 */
  /* 简历原件留档：入库后写入 ri_resume_files，详情页可预览 / 下载 / 打印。
     返回 Promise<boolean>，true 表示原件已写进云端；邮箱导入等批量入口据此统计。 */
  function saveResume(candId, file) {
    if (!file || !candId || !window.DB || !window.DB.saveResumeFile) return Promise.resolve(false);
    if (file.size && file.size > RESUME_MAX) {
      U.toast('简历原件超过 5MB，未保存原文件；简历正文已保留', 'warn');
      rollbackFile(candId);
      return Promise.resolve(false);
    }
    return new Promise(function (resolve) {
      var fr = new FileReader();
      fr.onload = function () {
        var s = String(fr.result || '');
        var i = s.indexOf(',');
        var b64 = i === -1 ? '' : s.slice(i + 1);
        if (!b64) { rollbackFile(candId); resolve(false); return; }
        window.DB.saveResumeFile(candId, {
          candidateId: candId,
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          sizeBytes: file.size,
          data: b64,
          uploadedAt: new Date().toISOString()
        }).then(function () { resolve(true); }, function (err) {
          U.toast('简历原件保存失败：' + ((err && err.message) || '云端拒绝') + '；简历正文已保留', 'warn');
          rollbackFile(candId);
          resolve(false);
        });
      };
      fr.onerror = function () {
        U.toast('读取简历文件失败；简历正文已保留', 'warn');
        rollbackFile(candId);
        resolve(false);
      };
      fr.readAsDataURL(file);
    });
  }
  var flt = { kw: '', jobId: '', stage: '', channel: '', sort: 'name' };
  var showForm = false;
  var form = null;
  var outsideBound = false;   /* 「其它引入方式」下拉的空白处收起监听只挂一次 */

  function blankForm() {
    return {
      name: '', jobId: '', channel: '内推', edu: '', years: '', school: '', major: '',
      skills: '', projects: '', phone: '', email: '', note: '', resumeText: '', fileName: ''
    };
  }

  function stageBar(c) {
    var reached = S.reachedStages(c);
    var rej = c.stage === '已淘汰';
    var h = '<div class="stage-bar">';
    S.STAGES.forEach(function (s, i) {
      var cls = '';
      if (reached.indexOf(s) !== -1) cls = (c.stage === s) ? 'cur' : 'done';
      if (rej && reached.indexOf(s) !== -1 && i === reached.length - 1) cls = 'done';
      h += '<span class="sb ' + cls + '"><i>' + (cls === 'done' ? '✓' : (i + 1)) + '</i>' + s + '</span>';
      if (i < S.STAGES.length - 1) h += '<span class="ln"></span>';
    });
    if (rej) h += '<span class="ln"></span><span class="sb rej"><i>✕</i>已淘汰</span>';
    return h + '</div>';
  }
  HR.stageBar = stageBar;

  /* AI 问数结果：卡片只展示人才画像五维（与岗位无关）；
     人岗匹配度与评分明细属于面试记录，发起面试后在本轮详情里看。 */
  function aiRevOf(c) {
    try { return (S.reviewByCandidate && S.reviewByCandidate(c.id)) || null; } catch (e) { return null; }
  }
  function aiDims(rv) {
    var d = (rv && rv.dimensionScores) || [];
    return d.filter(function (x) { return x && x.score != null; }).slice(0, 5);
  }
  function scoreCls(s) { return s >= 80 ? 'ok' : (s >= 60 ? 'warn' : 'bad'); }
  /* 画像综合分：优先用报告给的 talentScore，缺失时取五维均值 */
  function dimAvg(rv, d) {
    var dims = d || aiDims(rv);
    if (!dims.length) return null;
    if (rv && rv.talentScore != null) return Math.round(rv.talentScore);
    return Math.round(dims.reduce(function (a, x) { return a + x.score; }, 0) / dims.length);
  }
  /* 卡片上只用两个字（横向条留给标签和分数），全名仍在 title 里 */
  function dimShort(name) {
    var s = String(name || '');
    if (/硬性|学历/.test(s)) return '硬性';
    if (/专业/.test(s)) return '专业';
    if (/经历|厚度/.test(s)) return '经历';
    if (/成果/.test(s)) return '成果';
    if (/成长/.test(s)) return '成长';
    if (/技能/.test(s)) return '技能';
    if (/项目/.test(s)) return '项目';
    if (/行业|业务/.test(s)) return '行业';
    return s.slice(0, 2);
  }
  /* 三国志式横向五维条：一行一维，标签 + 进度条 + 分数（满格 100 分，80/60 分档上色） */
  function dimPanel(rv) {
    var d = aiDims(rv);
    if (!d.length) return '';
    var tip = d.map(function (x) { return x.name + ' ' + x.score; }).join('　');
    return '<div class="dims5" title="' + e(tip) + '">'
      + d.map(function (x) {
        var v = Math.max(0, Math.min(100, Number(x.score) || 0));
        return '<div class="d5-row">'
          + '<span class="d5-k">' + e(dimShort(x.name)) + '</span>'
          + '<span class="d5-track"><i class="' + scoreCls(v) + '" style="width:' + v + '%"></i></span>'
          + '<b class="d5-v' + (v >= 80 ? ' ok' : '') + '">' + v + '</b>'
          + '</div>';
      }).join('')
      + '</div>';
  }
  /* 卡片头部的 AI 标记：只显示「综合评分」——五维（与岗位无关）的平均分，分数直接落在方块里。
     人岗匹配度属于具体岗位口径，不进简历列表，明细在面试记录里看。 */
  function aiTagOf(rv) {
    var sc = dimAvg(rv);
    if (sc == null) return '<span class="tag gray" title="还没做过 AI 评分">未评分</span>';
    return '<span class="tag ai" title="综合评分：专业功底、经历厚度、成果含金量、成长性、稳定可信 五项的平均分">AI评分<b>' + sc + '</b></span>';
  }
  HR._aiCard = { dims: aiDims, panel: dimPanel, avg: dimAvg, short: dimShort, tag: aiTagOf, cls: scoreCls };

  /* 简历 AI 评分（按投递岗位，录入时由大模型给出）：80 分合格 */
  var AI_SCORE_PASS = 80;
  function aiScoreOf(c) {
    var v = c && c.aiScore;
    if (v == null || v === '') return null;
    var n = Number(v);
    return isFinite(n) ? Math.round(n) : null;
  }
  HR.aiScoreOf = aiScoreOf;
  function aiScoreBadge(c) {
    var sc = aiScoreOf(c);
    if (sc == null) return '';
    var ok = sc >= AI_SCORE_PASS;
    return '<span class="ai-score ' + (ok ? 'ok' : 'bad') + '" aria-label="AI 岗位评分 ' + sc + ' 分'
      + (ok ? '，合格' : '，未达标') + '" title="AI 岗位评分 ' + sc + ' 分 · '
      + (ok ? '合格（≥80）' : '未达 80 分线')
      + (c.aiReason ? '：' + e(c.aiReason) : '') + '">'
      + '<em class="ai-src">AI 评分</em><b>' + sc + '</b><i>' + (ok ? '合格' : '未达标') + '</i></span>';
  }

  /* 【AI 问数】入口：在进入问数页之前选岗位，随后新 tab 直接出报告 */
  function askWithJob(c, jobs) {
    var list = (jobs || []).filter(function (j) { return j.status !== '已关闭'; });
    if (!list.length) { U.toast('还没有可评估的岗位，请先登记岗位', 'warn'); return; }
    var cur = c.jobId || list[0].id;
    var opts = list.map(function (j) {
      return '<option value="' + e(j.id) + '"' + (j.id === cur ? ' selected' : '') + '>'
        + e(j.title || '未命名岗位') + (j.dept ? '（' + e(j.dept) + '）' : '') + '</option>';
    }).join('');
    var picked = cur;
    U.modal({
      title: '选择评估岗位',
      html: '<div class="ai-pick"><select class="input" id="ai-pick-job">' + opts + '</select></div>',
      okText: '开始问数',
      onOk: function () {
        var url = location.pathname + location.search + '#/hr/ai?cand=' + encodeURIComponent(c.id)
          + '&job=' + encodeURIComponent(picked) + '&auto=1';
        var w = window.open(url, '_blank');
        if (w) { try { w.focus(); } catch (e0) { } }
        else U.toast('浏览器拦截了新标签页，请允许本站打开新窗口后重试', 'warn');
      }
    });
    var sel = document.getElementById('ai-pick-job');
    if (sel) sel.addEventListener('change', function () { picked = sel.value; });
  }

  /* ---------------- 列表 ---------------- */
  /* 简历池走服务端筛选 + 分页：候选人上千条时也不会一次搬到浏览器 */
  var PAGE = 12;
  var page = 1;

  function candWhere() {
    var w = {};
    if (flt.jobId) w.jobId = flt.jobId;
    if (flt.stage) w.stage = flt.stage;
    if (flt.channel) w.channel = flt.channel;
    if (flt.kw) {
      w.$or = [
        { name: { $contains: flt.kw } },
        { jobTitle: { $contains: flt.kw } },
        { skills: { $contains: flt.kw } },
        { school: { $contains: flt.kw } },
        { major: { $contains: flt.kw } }
      ];
    }
    return w;
  }

  /* 排序：默认按姓名首字母（中文按拼音），录入时间倒序，AI 评分从高到低、未评分垫底。
     首字母排序需要跨页统一排序，所以先取回当前筛选下的候选人，再在本地排序分页。 */
  var nameCollator = (typeof Intl !== 'undefined' && Intl.Collator)
    ? new Intl.Collator('zh-Hans-CN', { sensitivity: 'base', numeric: true })
    : null;
  function cmpCandName(a, b) {
    var an = String((a && a.name) || ''), bn = String((b && b.name) || '');
    return nameCollator ? nameCollator.compare(an, bn) : an.localeCompare(bn);
  }
  function sortCands(list, by) {
    var arr = (list || []).slice();
    function byTime(a, b) { return (Number(b && b.createdAt) || 0) - (Number(a && a.createdAt) || 0); }
    if (by === 'time') {
      arr.sort(function (a, b) { return byTime(a, b) || cmpCandName(a, b); });
    } else if (by === 'score') {
      arr.sort(function (a, b) {
        var as = aiScoreOf(a), bs = aiScoreOf(b);
        if (as == null && bs == null) return cmpCandName(a, b) || byTime(a, b);
        if (as == null) return 1;
        if (bs == null) return -1;
        return (bs - as) || cmpCandName(a, b) || byTime(a, b);
      });
    } else {
      arr.sort(function (a, b) { return cmpCandName(a, b) || byTime(a, b); });
    }
    return arr;
  }
  HR._sortCands = sortCands;
  var sortedList = null;

  /* opts.keep：搜索框触发的重取。不要先把整页换成「正在读取」——那会把搜索框从 DOM 里摘掉，
     正在输入（尤其输入法合成）会被打断；等数据回来直接重绘，再把光标放回原位。
     数据回来时用户可能已在打下一个词，那就等它上屏再重绘。 */
  function reload(mount, opts) {
    var keep = !!(opts && opts.keep);
    if (!keep) mount.innerHTML = '<div class="card"><div class="card-b"><div class="sub">正在读取简历库…</div></div></div>';
    return S.scope('candidates', { where: candWhere(), size: 1000, skip: 0 })
      .then(function () {
        sortedList = sortCands(S.get().candidates || [], flt.sort);
        if (!keep || !(U.isComposing && U.isComposing())) { drawList(mount); return; }
        var drawn = false;
        function go() {
          if (drawn) return;
          drawn = true;
          document.removeEventListener('compositionend', go, true);
          drawList(mount);
        }
        document.addEventListener('compositionend', go, true);
        setTimeout(go, 1200);      /* 输入法被取消或焦点移走时的兜底，避免列表不刷新 */
      })
      .catch(function (err) {
        mount.innerHTML = '<div class="empty"><p>简历库读取失败</p><div class="sub">'
          + e((err && err.message) || '网络异常') + '</div>'
          + '<div class="mt16"><button class="btn primary" id="c-retry">重试</button></div></div>';
        var b = mount.querySelector('#c-retry');
        if (b) b.addEventListener('click', function () { reload(mount); });
      });
  }

  HR.candidates = function (mount) {
    var st = S.get();
    if (!form) form = blankForm();
    if (!form.jobId && st.jobs.length) form.jobId = st.jobs[0].id;
    /* 每次进入都按当前筛选重取一次。
       原先用 st._candLoaded 做「只加载一次」的闩锁，但 store 是所有 scope 共用的一份：
       访问过详情页 / 面试记录后 st.candidates 被覆盖成空、meta.total 归零，闩锁却还是 true，
       于是再进简历池永不重取，表现为「全部 0 / 没有符合条件的候选人」。
       服务端筛选 + 分页本来就不贵，直接每次重取。 */
    return reload(mount);
  };

  function drawList(mount) {
    var st = S.get();
    var all = sortedList || st.candidates || [];
    var counts = st.stageCounts || {};
    var total = all.length;
    var pages = Math.max(1, Math.ceil(total / PAGE));
    if (page > pages) page = pages;
    var list = all.slice((page - 1) * PAGE, page * PAGE);

    var html = '<div class="page-head"><div><h2>简历池</h2></div>'
      + '<div class="flex">'
      + '<button class="btn" id="c-analytics" data-go="#/hr/analytics">' + U.icon('chart') + '渠道分析</button>'
      /* 主按钮「录入候选人」放最右并加重；右侧小箭头下拉里放其它引入方式（鼠标移上去即展开） */
      + '<div class="btn-split" id="c-entry">'
      + '<button class="btn primary split-main" id="c-new">'
      + U.icon(showForm ? 'chev' : 'plus') + (showForm ? '收起录入' : '录入候选人') + '</button>'
      + '<button class="btn primary caret" id="c-more" type="button"'
      + ' aria-haspopup="true" aria-expanded="false" title="其它引入方式">' + U.icon('chev') + '</button>'
      + '<div class="menu" id="c-import">'
      + '<button type="button" data-imp="mail">' + U.icon('inbox') + '<span>邮箱导入</span></button>'
      + '<button type="button" data-imp="zip">' + U.icon('upload') + '<span>压缩包批量导入</span></button>'
      + '<button type="button" data-imp="inbox">' + U.icon('dl') + '<span>BOSS 收件箱</span></button>'
      + '<button type="button" data-imp="search">' + U.icon('users') + '<span>BOSS 搜简历</span></button>'
      + '</div></div></div></div>';

    /* 有任务卡在人工处理时，页头下方提示一条，点了去平台页接力 */
    var waitN = (global.Platforms && global.Platforms.waitingCount) ? global.Platforms.waitingCount() : 0;
    if (waitN) {
      html += '<div class="notice danger mb16">' + U.icon('warn')
        + '<div><b>' + waitN + ' 个平台任务卡在人工处理</b>'
        + '<div class="sub">登录、滑块、活体这类需要你在浏览器窗口里点一下，处理完任务会自动继续</div>'
        + '<div class="mt8"><button class="btn sm primary" data-go="#/hr/platforms">去处理</button></div></div></div>';
    }

    if (showForm) html += formHtml(st);

    html += '<div class="card"><div class="toolbar compact">'
      + '<input type="text" id="c-kw" placeholder="搜索姓名 / 技能 / 学校" value="' + e(flt.kw) + '">'
      + '<select id="c-job"><option value="">全部岗位</option>'
      + st.jobs.map(function (j) { return '<option value="' + j.id + '"' + (flt.jobId === j.id ? ' selected' : '') + '>' + e(j.title) + '</option>'; }).join('')
      + '</select>'
      + '<select id="c-ch"><option value="">全部渠道</option>'
      + S.CHANNELS.map(function (c) { return '<option' + (flt.channel === c ? ' selected' : '') + '>' + c + '</option>'; }).join('')
      + '</select>'
      + '<select id="c-sort" title="排序方式">'
      + '<option value="name"' + (flt.sort === 'name' ? ' selected' : '') + '>首字母</option>'
      + '<option value="time"' + (flt.sort === 'time' ? ' selected' : '') + '>录入时间</option>'
      + '<option value="score"' + (flt.sort === 'score' ? ' selected' : '') + '>AI 评分</option>'
      + '</select>'
      + '<span class="cnt">' + total + ' 人</span>'
      + '<div class="seg" id="c-stage">'
      + '<button class="' + (flt.stage === '' ? 'on' : '') + '" data-s="">全部 ' + total + '</button>'
      + S.STAGES.map(function (s) {
        return '<button class="' + (flt.stage === s ? 'on' : '') + '" data-s="' + s + '">' + s + ' ' + (counts[s] || 0) + '</button>';
      }).join('')
      + '<button class="' + (flt.stage === '已淘汰' ? 'on' : '') + '" data-s="已淘汰">已淘汰 ' + (counts['已淘汰'] || 0) + '</button>'
      + '</div>'
      + '</div>';

    if (!list.length) {
      html += '<div class="empty">' + U.icon('empty') + '<p>没有符合条件的候选人</p>'
        + '<div class="sub">调整筛选条件，或录入新的简历</div></div>';
    } else {
      var lockMap = (global.Flow && global.Flow.lockMap) ? global.Flow.lockMap() : {};
      html += '<div class="cand-grid">' + list.map(function (c) {
        var lock = lockMap[c.id] || '';
        var rv = aiRevOf(c);
        /* 历史/导入数据的 jobTitle 可能为空但 jobId 有效，按 id 现查岗位名，
           不要直接退化成「未关联岗位」把岗位信息丢掉。 */
        var jobT = c.jobTitle || ((S.jobById(c.jobId) || {}).title) || '未关联岗位';
        var dims = aiDims(rv);
        return '<div class="cand-card-i' + (dims.length ? ' has-dims' : '') + '" data-cand="' + c.id + '">'
          + aiScoreBadge(c)
          /* 阶段与 AI 评分紧跟姓名靠左排，右上整块空出来留给五维条 */
          + '<div class="top"><div class="nm">' + e(c.name) + '</div>'
          + '<div class="ctags">' + HR.stageTag(c.stage) + aiTagOf(rv)
          + (lock ? global.Flow.badge(lock) : '') + '</div></div>'
          + '<div class="meta">' + e(jobT) + '　·　' + e(c.channel)
          + (c.years != null ? '　·　' + c.years + ' 年' : '')
          + (c.edu ? '　·　' + e(c.edu) : '') + '</div>'
          + '<div class="tags">' + (c.skills || []).slice(0, 4).map(function (s) { return '<span class="tag">' + e(s) + '</span>'; }).join('')
          + ((c.skills || []).length > 4 ? '<span class="tag gray">+' + (c.skills.length - 4) + '</span>' : '') + '</div>'
          /* 五维条占右列从首行到底部（align-self:start，标题行右侧不留空） */
          + dimPanel(rv)
          + '<div class="foot"><span>入库 ' + S.fmtDate(c.createdAt) + '</span>'
          + '<span class="flex" style="gap:8px">'
          + (lock ? '<span class="sub">' + (lock === '面试中' ? '流程中，不可再选'
            : lock === '已录用' ? '已录用，不可再选' : '已锁定，不可再选') + '</span>'
            : '<button class="btn sm" data-fl-start="' + c.id + '">选面</button>')
          + '</span></div></div>';
      }).join('') + '</div>';
    }

    if (pages > 1) {
      html += '<div class="pager"><button class="btn sm" id="c-prev"' + (page <= 1 ? ' disabled' : '') + '>上一页</button>'
        + '<span class="pg">第 ' + page + ' / ' + pages + ' 页</span>'
        + '<button class="btn sm" id="c-next"' + (page >= pages ? ' disabled' : '') + '>下一页</button></div>';
    }
    html += '</div>';

    mount.innerHTML = html;


    /* 其它引入方式：收在「录入候选人」右侧的下拉里（邮箱导入 / BOSS 收件箱 / BOSS 搜简历）。
       鼠标悬停由 CSS 展开；点小箭头给触屏用，点页面其它地方收起。 */
    var moreBtn = mount.querySelector('#c-more');
    var entry = mount.querySelector('#c-entry');
    if (moreBtn) moreBtn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      var open = !entry.classList.contains('open');
      entry.classList.toggle('open', open);
      moreBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    mount.querySelectorAll('#c-import [data-imp]').forEach(function (b) {
      b.addEventListener('click', function () {
        entry.classList.remove('open');
        moreBtn.setAttribute('aria-expanded', 'false');
        var kind = b.getAttribute('data-imp');
        if (kind === 'mail') { global.Mailbox.open(); return; }
        if (kind === 'zip') {
          if (!global.BatchImport) { global.UI.toast('批量导入模块未加载，请刷新后重试', 'warn'); return; }
          global.BatchImport.open({ onDone: function () { reload(mount); } });
          return;
        }
        if (!global.Platforms) { global.UI.toast('平台模块未加载，请刷新后重试', 'warn'); return; }
        global.Platforms.openSync(mount, kind === 'search' ? '搜索' : '收件夹', function () { reload(mount); });
      });
    });
    /* 点空白处收起：整页只挂一个委托监听，重复渲染不会累积 */
    if (!outsideBound) {
      outsideBound = true;
      document.addEventListener('click', function (ev) {
        var wrap = document.querySelector('#c-entry');
        if (!wrap || wrap.contains(ev.target)) return;
        wrap.classList.remove('open');
        var mb = wrap.querySelector('#c-more');
        if (mb) mb.setAttribute('aria-expanded', 'false');
      });
    }
    mount.querySelector('#c-new').addEventListener('click', function () {
      showForm = !showForm;
      if (showForm) form = blankForm();
      drawList(mount);
    });
    mount.querySelectorAll('#c-stage button').forEach(function (b) {
      b.addEventListener('click', function () {
        flt.stage = b.getAttribute('data-s'); page = 1; reload(mount);
      });
    });
    mount.querySelector('#c-job').addEventListener('change', function (ev) {
      flt.jobId = ev.target.value; page = 1; reload(mount);
    });
    mount.querySelector('#c-ch').addEventListener('change', function (ev) {
      flt.channel = ev.target.value; page = 1; reload(mount);
    });
    mount.querySelector('#c-sort').addEventListener('change', function (ev) {
      flt.sort = ev.target.value; page = 1; reload(mount);
    });
    U.searchInput(mount.querySelector('#c-kw'), 320, function (v, pos) {
      flt.kw = v;
      page = 1;
      reload(mount, { keep: true }).then(function () {
        U.setCaret(mount.querySelector('#c-kw'), pos);
      });
    });
    var prev = mount.querySelector('#c-prev');
    if (prev) prev.addEventListener('click', function () { if (page > 1) { page--; reload(mount); } });
    var next = mount.querySelector('#c-next');
    if (next) next.addEventListener('click', function () { if (page < pages) { page++; reload(mount); } });

    mount.querySelectorAll('[data-cand]').forEach(function (el) {
      el.addEventListener('click', function () { global.App.go('#/hr/candidates/' + el.getAttribute('data-cand')); });
    });
    /* 卡片上的「选面」：直接发起一面（锁定校验在 Flow.start 内做） */
    mount.querySelectorAll('[data-fl-start]').forEach(function (b) {
      b.addEventListener('click', function (ev) {
        ev.stopPropagation();
        var cid = b.getAttribute('data-fl-start');
        var c = (S.get().candidates || []).filter(function (x) { return x.id === cid; })[0];
        if (c && global.Flow) global.Flow.start(c, function () { reload(mount); });
      });
    });
    mount.querySelectorAll('[data-go]').forEach(function (el) {
      el.addEventListener('click', function () { global.App.go(el.getAttribute('data-go')); });
    });

    if (showForm) bindForm(mount);
  }

  /* ---------------- 录入表单 ---------------- */
  function formHtml(st) {
    return '<div class="card mb16"><div class="card-h"><h3>' + U.icon('user') + '录入候选人简历</h3>'
      + '</div><div class="card-b">'
      + '<div class="uploader" id="cf-zone">'
      + '<div class="up-ico">' + U.icon('upload') + '</div>'
      + '<div class="up-body"><div class="up-t">拖拽简历到此处，或点击选择文件</div>'
      + '<div class="up-s">PDF / Word(.docx) / TXT，单份 ≤10MB（原件 5MB 以内留档，更大的只保留解析文本）</div></div>'
      + '<button class="btn sm" type="button" id="cf-pick">选择文件</button>'
      + '<input type="file" id="cf-file" accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" style="display:none">'
      + '</div>'
      + '<div id="cf-chip">' + (form.fileName ? '<div class="file-chip">' + U.icon('file')
        + '<span class="nm">' + e(form.fileName) + '</span><span class="x" id="cf-clear">移除</span></div>' : '') + '</div>'
      + '<div id="cf-progress"></div>'
      + '<div class="row mt12"><div class="field"><label>姓名 / 代号<span class="req">*</span></label>'
      + '<input type="text" id="cf-name" value="' + e(form.name) + '" placeholder="如：C-0105"></div>'
      + '<div class="field"><label>应聘岗位<span class="req">*</span></label><select id="cf-job">'
      + st.jobs.map(function (j) { return '<option value="' + j.id + '"' + (form.jobId === j.id ? ' selected' : '') + '>' + e(j.title) + '</option>'; }).join('')
      + '</select></div>'
      + '<div class="field"><label>简历来源渠道</label><select id="cf-ch">'
      + S.CHANNELS.map(function (c) { return '<option' + (form.channel === c ? ' selected' : '') + '>' + c + '</option>'; }).join('')
      + '</select></div></div>'
      + '<div class="row"><div class="field"><label>学历</label><input type="text" id="cf-edu" value="' + e(form.edu) + '" placeholder="如：硕士"></div>'
      + '<div class="field"><label>工作年限</label><input type="text" id="cf-years" value="' + e(form.years) + '" placeholder="如：4"></div>'
      + '<div class="field"><label>学校</label><input type="text" id="cf-school" value="' + e(form.school) + '" placeholder="如：某重点高校"></div>'
      + '<div class="field"><label>专业</label><input type="text" id="cf-major" value="' + e(form.major) + '" placeholder="如：计算机科学与技术"></div></div>'
      + '<div class="field"><label>技能关键词</label><input type="text" id="cf-skills" value="' + e(form.skills) + '" placeholder="用顿号分隔，如：Python、机器学习、Spark"></div>'
      + '<div class="field"><label>项目经历</label><input type="text" id="cf-projects" value="' + e(form.projects) + '" placeholder="用顿号分隔，如：用户行为预测模型"></div>'
      + '<div class="row"><div class="field"><label>联系电话</label><input type="text" id="cf-phone" value="' + e(form.phone) + '" placeholder="可选"></div>'
      + '<div class="field"><label>邮箱</label><input type="text" id="cf-email" value="' + e(form.email) + '" placeholder="可选"></div></div>'
      + '<div class="field"><label>简历正文<span class="req">*</span></label>'
      + '<textarea id="cf-resume" style="min-height:120px" placeholder="粘贴简历全文：教育背景、工作经历、项目经历、技能清单……">' + e(form.resumeText) + '</textarea></div>'
      + '<div class="field"><label>备注</label><input type="text" id="cf-note" value="' + e(form.note) + '" placeholder="如：内推人、期望薪资、可到岗时间"></div>'
      + '<div class="flex" style="justify-content:flex-end"><button class="btn" id="cf-cancel">取消</button>'
      + '<button class="btn primary" id="cf-save">' + U.icon('check') + '保存入库</button></div>'
      + '</div></div>';
  }

  function readForm(mount) {
    function v(id) { var el = mount.querySelector(id); return el ? el.value.trim() : ''; }
    form.name = v('#cf-name');
    form.jobId = v('#cf-job');
    form.channel = v('#cf-ch');
    form.edu = v('#cf-edu');
    form.years = v('#cf-years');
    form.school = v('#cf-school');
    form.major = v('#cf-major');
    form.skills = v('#cf-skills');
    form.projects = v('#cf-projects');
    form.phone = v('#cf-phone');
    form.email = v('#cf-email');
    form.resumeText = v('#cf-resume');
    form.note = v('#cf-note');
  }

  function bindForm(mount) {
    var fileInput = mount.querySelector('#cf-file');
    var zone = mount.querySelector('#cf-zone');
    zone.addEventListener('click', function () { fileInput.click(); });
    mount.querySelector('#cf-pick').addEventListener('click', function (ev) { ev.stopPropagation(); fileInput.click(); });
    ['dragenter', 'dragover'].forEach(function (k) {
      zone.addEventListener(k, function (ev) { ev.preventDefault(); zone.classList.add('drag'); });
    });
    ['dragleave', 'drop'].forEach(function (k) {
      zone.addEventListener(k, function (ev) { ev.preventDefault(); zone.classList.remove('drag'); });
    });
    zone.addEventListener('drop', function (ev) {
      var f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
      if (f) handle(f);
    });
    fileInput.addEventListener('change', function () {
      if (fileInput.files && fileInput.files[0]) handle(fileInput.files[0]);
    });

    function handle(f) {
      if (f.size > 10 * 1024 * 1024) { U.toast('文件超过 10MB', 'err'); return; }
      readForm(mount);
      form.fileName = f.name;
      form._file = f;          /* 原件留到入库后再存 resume_files */
      var prog = mount.querySelector('#cf-progress');
      prog.innerHTML = '<div class="parse-bar"><i id="cf-pb"></i></div>';
      global.PdfText.extractFile(f, function (pct) {
        var bar = mount.querySelector('#cf-pb');
        if (bar) bar.style.width = Math.max(4, pct) + '%';
      }).then(function (r) {
        form.resumeText = r.text || '';
        var p = global.Resume.parse(form.resumeText);
        if (!form.name && p.name) form.name = p.name;
        if (!form.edu && p.edu) form.edu = p.edu;
        if (!form.years && p.years != null) form.years = String(p.years);
        if (!form.school && p.school) form.school = p.school;
        if (!form.major && p.major) form.major = p.major;
        if (!form.skills && p.skills && p.skills.length) form.skills = p.skills.join('、');
        if (!form.projects && p.projects && p.projects.length) form.projects = p.projects.join('、');
        if (!form.resumeText) U.toast('未读取到文字内容，请改为粘贴文本', 'err');
        else U.toast('简历已解析', 'ok');
        HR.candidates(mount);
      }).catch(function (err) {
        U.toast(err.message || '解析失败', 'err');
      });
    }

    var clr = mount.querySelector('#cf-clear');
    if (clr) clr.addEventListener('click', function () { readForm(mount); form.fileName = ''; HR.candidates(mount); });
    mount.querySelector('#cf-cancel').addEventListener('click', function () {
      showForm = false; form = blankForm(); HR.candidates(mount);
    });
    mount.querySelector('#cf-save').addEventListener('click', function () {
      readForm(mount);
      if (!form.name) { U.toast('请填写候选人姓名或代号'); return; }
      if (!form.jobId) { U.toast('请选择应聘岗位'); return; }
      if (form.resumeText.replace(/\s/g, '').length < 10) { U.toast('请上传或粘贴简历内容'); return; }
      var job = S.jobById(form.jobId) || {};
      var pendingFile = form._file;
      var p = global.Resume.parse(form.resumeText);
      var skills = form.skills ? form.skills.split(/[,，;；、\n]/).map(function (x) { return x.trim(); }).filter(Boolean) : (p.skills || []);
      var projects = form.projects ? form.projects.split(/[,，;；、\n]/).map(function (x) { return x.trim(); }).filter(Boolean) : (p.projects || []);
      var c = S.addCandidate({
        name: form.name,
        jobId: form.jobId,
        jobTitle: job.title || '',
        channel: form.channel,
        edu: form.edu || p.edu || '',
        years: form.years === '' ? (p.years == null ? null : p.years) : Number(form.years),
        school: form.school || p.school || '',
        major: form.major || p.major || '',
        skills: skills,
        projects: projects,
        resumeText: form.resumeText,
        fileName: form.fileName,
        phone: form.phone,
        email: form.email,
        note: form.note,
        stage: '待筛选'
      });
      showForm = false; form = blankForm(); flt.stage = '';
      if (pendingFile) saveResume(c.id, pendingFile);
      U.toast('候选人已入库', 'ok');
      /* 简历首次录入：等拿到真实 id（临时 id 打分后存不住）再调大模型按投递岗位评分 */
      global.DB.waitRealId(c.id).then(function (real) {
        if (global.AI && global.AI.scoreCandidate) global.AI.scoreCandidate(real || c.id);
      }, function () { });
      /* 等云端分配真实 id 再跳详情：拿临时 id 跳过去会显示「候选人不存在或已删除」 */
      global.DB.waitRealId(c.id).then(function (real) {
        global.App.go('#/hr/candidates/' + (real || c.id));
      }, function () { global.App.go('#/hr/candidates/' + c.id); });
    });
  }

  /* ---------------- 候选人详情 ---------------- */
  HR.candidateDetail = function (mount, id) {
    var st = S.get();
    /* 详情页只装了这一位候选人，优先用 scope 灌进来的单条记录 */
    var c = (st.candidate && st.candidate.id === id) ? st.candidate : S.candidateById(id);
    if (!c && window.DB && window.DB.isTemp && window.DB.isTemp(id)) {
      /* 手上还是临时 id（刚保存、云端刚换回真实 id）：等解析出来再跳一次，别急着报不存在 */
      mount.innerHTML = '<div class="empty">' + U.icon('empty') + '<p>正在载入候选人…</p></div>';
      window.DB.waitRealId(id, 3000).then(function (real) {
        if (real && real !== id) global.App.go('#/hr/candidates/' + encodeURIComponent(real));
        else notFound();
      }, notFound);
      return;
    }
    if (!c) { notFound(); return; }
    function notFound() {
      mount.innerHTML = '<div class="empty">' + U.icon('empty') + '<p>候选人不存在或已删除</p>'
        + '<div class="mt16"><button class="btn primary" data-go="#/hr/candidates">返回简历池</button></div></div>';
      mount.querySelector('[data-go]').addEventListener('click', function () { global.App.go('#/hr/candidates'); });
    }
    var job = S.jobById(c.jobId) || { skills: [] };
    var match = global.Resume.match(c.skills || [], job.skills || []);
    var rv = S.reviewByCandidate(c.id);
    var score = rv && rv.score != null ? Math.round(Number(rv.score)) : null;
    var band = score == null ? null : global.Evaluator.band(score);
    var ivs = st.interviews.filter(function (x) { return x.candidateId === c.id; })
      .sort(function (a, b) { return a.at - b.at; });
    var offer = S.offerByCandidate(c.id);
    var mySessions = st.sessions.filter(function (s) { return s.candidateId === c.id; })
      .sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    /* 人岗匹配过的候选人：维度分优先取已回填的 AI 评价，未回填时用本机报告缓存 */
    var aiRev = S.reviewByCandidate(c.id);
    var aiDims = (aiRev && aiRev.dimensionScores && aiRev.dimensionScores.length >= 3)
      ? aiRev.dimensionScores
      : ((global.AI && global.AI.dimsOf) ? global.AI.dimsOf(c.id) : []);
    var aiDimsFrom = (aiRev && aiRev.dimensionScores && aiRev.dimensionScores.length >= 3) ? '已回填' : '本机报告';
    /* 匹配度（本岗位独立评分）：已回填取评价，未回填取本机报告缓存 */
    var aiMatch = (aiRev && aiRev.score != null)
      ? { score: aiRev.score, tier: ((String(aiRev.summary || '').match(/(强烈推荐|推荐|待定|不推荐)/) || [])[1] || ''),
        talentScore: aiRev.talentScore, riskItems: aiRev.riskItems, eligible: aiRev.eligible }
      : ((global.AI && global.AI.matchOf) ? global.AI.matchOf(c.id) : null);
    var aiTalent = (aiMatch && aiMatch.talentScore != null) ? Math.round(Number(aiMatch.talentScore)) : null;
    if (aiTalent == null && aiDims.length >= 3) {
      aiTalent = Math.round(aiDims.reduce(function (a, d) { return a + (Number(d.score) || 0); }, 0) / aiDims.length);
    }
    /* 80 分资格线（仅 AI 打分尺度）：匹配度与画像综合分都过线才算有资格进下一轮 */
    var aiEligible = aiMatch && aiMatch.score != null && Number(aiMatch.score) >= 80 && aiTalent != null && aiTalent >= 80;
    /* 风险分析：分级条目优先，退回旧版文本列表 */
    var aiRisks = (aiRev && aiRev.riskItems && aiRev.riskItems.length) ? aiRev.riskItems
      : ((aiMatch && aiMatch.riskItems && aiMatch.riskItems.length) ? aiMatch.riskItems
        : ((aiRev && aiRev.risks) || []).map(function (t) {
          var s = String(t);
          var lv = (s.match(/^\s*(高|中|低)/) || [])[1] || '中';
          return { level: lv, title: s.replace(/^\s*(高|中|低)\s*[·｜|]\s*/, '').slice(0, 80) };
        }));
    var nextStage = null;
    if (c.stage !== '已淘汰' && S.STAGE_IDX[c.stage] != null && S.STAGE_IDX[c.stage] < S.STAGES.length - 1) {
      nextStage = S.STAGES[S.STAGE_IDX[c.stage] + 1];
    }

    var extReady = !!(global.Platforms && global.Platforms.extOnline && global.Platforms.extOnline());
    var html = '<div class="page-head"><div>'
      + '<div class="flex" style="gap:10px;margin-bottom:6px"><button class="btn sm" data-go="#/hr/candidates">'
      + U.icon('chev') + '简历池</button><span class="sub">' + e(c.jobTitle) + '</span></div>'
      + '<h2>' + e(c.name) + '　' + HR.stageTag(c.stage) + '</h2>'
      + '<p>' + e(c.channel) + ' 渠道 · 入库 ' + S.fmtDate(c.createdAt)
      + '　·　最近更新 ' + S.fmtDate(c.updatedAt) + '</p></div>'
      + '<div class="flex wrap">'
      + '<button class="btn ai-entry" id="d-ai">' + U.icon('spark') + 'AI 问数</button>'
      + (String(c.channel || '') === 'BOSS直聘'
        ? '<button class="btn" id="d-fetch-resume"' + (extReady ? '' : ' disabled title="浏览器扩展未连接"') + '>'
          + U.icon('dl') + '同步在线简历</button>'
        : '')
      + (c.stage !== '已入职' && c.stage !== '待入职' && c.stage !== '已淘汰'
        ? '<button class="btn primary" id="d-iv">' + U.icon('plus') + '发起面试</button>'
        : (c.stage === '待入职' || c.stage === '已入职'
          ? '<button class="btn" disabled title="已进入录用阶段，简历已锁定">' + U.icon('check') + '已录用 · 已锁定</button>' : ''))
      + (nextStage ? '<button class="btn" id="d-adv">推进到「' + e(nextStage) + '」</button>' : '')
      + (c.stage !== '已淘汰' ? '<button class="btn danger" id="d-rej">淘汰</button>' : '<button class="btn" id="d-restore">恢复流程</button>')
      + '<button class="btn" id="d-del">' + U.icon('empty') + '删除</button>'
      + '</div></div>'

      + '<div class="card mb16"><div class="card-b">' + stageBar(c)
      + (S.rejectNote(c) ? '<div class="notice danger mt12">' + U.icon('warn') + '<div>淘汰原因：' + e(S.rejectNote(c)) + '</div></div>' : '')
      + '</div></div>'

      /* 两轮面试流程：状态、面试官、各轮评价与操作入口 */
      + (global.Flow ? global.Flow.panel(c) : '')

      /* 录用审批：两轮全通过后由 HR 生成拟录用人员审批表 */
      + (global.Approval ? global.Approval.panel(c) : '')

      + '<div class="split">'
      + '<div class="grid" style="gap:16px">'

      /* 基本信息 */
      + '<div class="card"><div class="card-h"><h3>基本信息</h3>'
      + '<span class="hint">岗位技能命中 ' + match.rate + '%</span></div><div class="card-b">'
      + '<div class="kv">'
      + '<div class="k">应聘岗位</div><div class="v">' + e(c.jobTitle || '—') + (job.dept ? ' <span class="sub">' + e(job.dept) + '</span>' : '') + '</div>'
      + '<div class="k">学历 / 年限</div><div class="v">' + e(c.edu || '—') + (c.years != null ? '　·　' + c.years + ' 年经验' : '') + '</div>'
      + '<div class="k">学校 / 专业</div><div class="v">' + e(c.school || '—') + (c.major ? '　·　' + e(c.major) : '') + '</div>'
      + '<div class="k">联系方式</div><div class="v">' + (c.phone || c.email ? e([c.phone, c.email].filter(Boolean).join('　·　')) : '—') + '</div>'
      + '<div class="k">简历来源</div><div class="v">' + e(c.channel) + '</div>'
      + '<div class="k">备注</div><div class="v">' + e(c.note || '—') + '</div>'
      + '</div>'
      + '<div class="mt12"><div class="sub mb8">技能标签</div><div class="flex wrap">'
      + (c.skills || []).map(function (s) {
        var hit = (job.skills || []).indexOf(s) !== -1;
        return '<span class="tag ' + (hit ? 'ok' : '') + '">' + e(s) + '</span>';
      }).join('') + '</div></div>'
      + '</div></div>'

      /* 面试与评价 */
      + '<div class="card"><div class="card-h"><h3>面试与评价</h3>'
      + '<span class="hint">' + mySessions.length + ' 场</span></div><div class="card-b tight">'
      + (mySessions.length ? '<table class="tb"><thead><tr><th>面试码</th><th>状态</th><th class="num">得分</th><th>时间</th><th></th></tr></thead><tbody>'
        + mySessions.map(function (s) {
          var rv = S.reviewOf(s);
          var sc = rv ? S.finalScore(s) : null;
          var b = sc == null ? null : global.Evaluator.band(sc);
          return '<tr><td class="mono">' + e(s.code) + '</td><td>'
            + '<span class="tag ' + (rv ? 'ok' : s.status === '待作答' ? 'warn' : '') + '">'
            + e(rv ? '已评价' : s.status) + '</span></td>'
            + '<td class="num">' + (sc == null ? '<span class="sub">—</span>'
              : '<b class="mono" style="color:' + (b.cls === 'ok' ? '#2e7d5b' : b.cls === 'warn' ? '#b7791f' : '#b3261e') + '">' + sc + '</b>') + '</td>'
            + '<td class="sub">' + S.fmtDate(s.createdAt) + '</td>'
            + '<td><button class="btn sm" data-eval="' + s.id + '">' + (rv ? '查看' : '评价') + '</button></td></tr>';
        }).join('') + '</tbody></table>'
        : '<div class="empty">' + U.icon('empty') + '<p>还没有面试记录</p>'
        + '<div class="sub">点击右上角「发起面试」生成面试码</div></div>')
      + '</div></div>'

      /* 简历正文：有原件时直接内嵌原件（PDF/图片）；没有原件时退回解析正文 */
      + '<div class="card"><div class="card-h"><h3>简历正文</h3>'
      + (c.fileName
        ? '<div class="flex" style="gap:6px;align-items:center"><span class="hint">' + e(c.fileName) + '</span>'
          + '<button class="btn sm" id="rv-open">预览</button>'
          + '<button class="btn sm" id="rv-dl">下载</button>'
          + '<button class="btn sm" id="rv-print">打印</button></div>'
        : '')
      + '</div>'
      + '<div class="card-b">'
      + '<div class="rv-inline" id="rv-inline"' + (c.fileName ? '' : ' hidden') + '></div>'
      + '<div class="resume-text" id="rv-text"' + (c.fileName ? ' hidden' : '') + '>'
      + (c.resumeText ? resumeHtml(c.resumeText) : '<span class="sub">未录入简历正文</span>') + '</div>'
      + '</div></div>'

      + '</div>'

      /* 右栏 */
      + '<div class="grid" style="gap:16px">'
      + (function () {
        var sc = aiScoreOf(c);
        var ok = sc != null && sc >= AI_SCORE_PASS;
        return '<div class="card"><div class="card-h"><h3>AI 岗位评分</h3>'
          + '<span class="hint">' + e(c.aiScoreJob || c.jobTitle || '按投递岗位') + '</span>'
          + '<button class="btn sm" id="ai-rescore">' + (sc == null ? '开始评分' : '重新评分') + '</button></div>'
          + '<div class="card-b">'
          + (sc == null
            ? '<div class="sub">还没有 AI 评分。简历首次录入时会自动评一次；也可以点右上角「开始评分」。</div>'
            : '<div class="flex" style="align-items:baseline;gap:8px">'
              + '<b style="font-size:30px;line-height:1;color:' + (ok ? '#2e7d5b' : '#b3261e') + '">' + sc + '</b>'
              + '<span class="sub">/ 100</span>'
              + (ok ? '<span class="tag ok">合格 · 建议推进一面</span>' : '<span class="tag warn">未达 80 分线</span>')
              + '</div>'
              + (c.aiReason ? '<div class="small" style="margin-top:10px;line-height:1.8">' + e(c.aiReason) + '</div>' : '')
              + (c.aiScoredAt ? '<div class="sub" style="margin-top:8px">评分时间 ' + S.fmtDateTime(c.aiScoredAt) + '</div>' : ''))
          + '</div></div>';
      })()
      + (aiDims.length >= 3
        ? '<div class="card"><div class="card-h"><h3>人才画像</h3>'
          + '<span class="hint">与岗位无关 · ' + e(aiDimsFrom) + '</span></div>'
          + '<div class="card-b"><div class="radar-wrap">' + radarSvg(aiDims) + '</div>'
          + '<div class="flex" style="justify-content:center;align-items:baseline;gap:8px;margin-top:6px">'
          + '<span class="sub">综合</span>'
          + '<b style="font-size:24px;line-height:1;color:' + (aiTalent >= 80 ? '#2e7d5b' : '#1b3a6b') + '">' + (aiTalent == null ? '—' : aiTalent) + '</b>'
          + '<span class="sub">/ 100</span>'
          + (aiTalent == null ? '' : (aiTalent >= 80
              ? '<span class="tag ok">达 80 分线</span>' : '<span class="tag warn">未达 80 分线</span>')) + '</div>'
          + '<div class="sub" style="text-align:center;margin-top:6px">五维只评价候选人本身，不随岗位变化；单项 80 分为该维度达标线</div>'
          + '</div></div>'
        : '')
      + (aiMatch && aiMatch.score != null
        ? '<div class="card"><div class="card-h"><h3>AI 匹配度</h3><span class="hint">本岗位 · 100 分制</span></div>'
          + '<div class="card-b">'
          + '<div class="flex" style="align-items:baseline;gap:8px">'
          + '<b style="font-size:30px;line-height:1;color:' + (Number(aiMatch.score) >= 80 ? '#2e7d5b' : '#b3261e') + '">' + Math.round(Number(aiMatch.score)) + '</b>'
          + '<span class="sub">/ 100</span>'
          + (aiMatch.tier ? '<span class="tag">' + e(aiMatch.tier) + '</span>' : '')
          + (aiEligible ? '<span class="tag ok">有资格进下一轮</span>' : '<span class="tag warn">未达 80 分线</span>')
          + '</div>'
          + '<div class="sub mt8">按岗位 JD 独立评分（硬性门槛 / 必备技能覆盖 / 场景相似度 / 职责层级 / 风险与稳定性），与人才画像互不推导。</div>'
          + '</div></div>'
        : '')
      + (aiRisks.length
        ? '<div class="card"><div class="card-h"><h3>AI 风险分析</h3>'
          + '<span class="hint">' + aiRisks.length + ' 条 · 分级</span></div><div class="card-b">'
          + aiRisks.map(function (rk) {
            var col = rk.level === '高' ? '#b3261e' : (rk.level === '中' ? '#b7791f' : '#5b6572');
            return '<div style="padding:9px 0;border-bottom:1px solid #f0f3f8">'
              + '<div class="flex" style="gap:8px;align-items:center">'
              + '<span style="font-size:11px;color:#fff;background:' + col + ';border-radius:4px;padding:1px 7px">' + e(rk.level || '中') + '</span>'
              + '<b style="font-size:13px;color:#22272e">' + e(rk.title || '') + '</b></div>'
              + (rk.evidence ? '<div class="sub" style="margin-top:4px">' + e(rk.evidence) + '</div>' : '')
              + (rk.verify ? '<div class="sub" style="margin-top:2px">面试验证：' + e(rk.verify) + '</div>' : '')
              + '</div>';
          }).join('')
          + '</div></div>'
        : '')
      + '<div class="card"><div class="card-h"><h3>面试安排</h3>'
      + '<button class="btn ghost sm" data-go="#/hr/interviews">排期</button></div><div class="card-b tight">'
      + (ivs.length ? ivs.map(function (x) {
        return '<div class="sch-row" style="padding:10px 14px"><div class="tm">' + S.fmtDate(x.at).slice(5) + '</div>'
          + '<div class="tx"><div class="b">' + e(x.round) + ' <span class="tag ' + (x.status === '已完成' ? 'ok' : x.status === '已取消' ? 'gray' : 'warn') + '">' + e(x.status) + '</span></div>'
          + '<div class="sub">' + S.fmtDateTime(x.at) + ' · ' + e(x.interviewer || '待定') + ' · ' + e(x.mode) + '</div></div></div>';
      }).join('') : '<div class="empty" style="padding:26px 14px"><p>暂无面试安排</p></div>')
      + '</div></div>'

      + '<div class="card"><div class="card-h"><h3>录用与入职</h3></div><div class="card-b">'
      + (offer ? offerBlock(offer) :
        (c.stage === '待入职' || c.stage === '已入职'
          ? '<button class="btn primary block" data-go="#/hr/offers">' + U.icon('file') + '去生成录用通知书</button>'
          + '<div class="sub mt8">需先完成「录用审批」并标记为已通过。</div>'
          : '<p class="small muted" style="margin:0">该候选人还没走到录用阶段，暂不能生成录用通知书。</p>'
          + (nextStage && nextStage !== '待入职' ? '<button class="btn block mt12" id="d-adv2">推进到「' + e(nextStage) + '」</button>' : '')))
      + '</div></div>'

      + '<div class="card"><div class="card-h"><h3>阶段轨迹</h3></div><div class="card-b">'
      + '<div class="timeline">' + (c.stageHistory || []).slice().reverse().map(function (h, i) {
        return '<div class="tl-item' + (i === 0 ? ' now' : '') + '"><div class="h">' + e(h.stage) + '</div>'
          + '<div class="t">' + S.fmtDateTime(h.at) + '</div>'
          + (h.note ? '<div class="n">' + e(h.note) + '</div>' : '') + '</div>';
      }).join('') + '</div></div></div>'

      + '</div></div>';

    mount.innerHTML = html;

    if (global.Flow) global.Flow.bindPanel(mount, c, function () { HR.candidateDetail(mount, c.id); });
    if (global.Approval) global.Approval.bindActions(mount, function () { HR.candidateDetail(mount, c.id); });

    mount.querySelectorAll('[data-go]').forEach(function (b) {
      b.addEventListener('click', function () { global.App.go(b.getAttribute('data-go')); });
    });
    mount.querySelectorAll('[data-eval]').forEach(function (b) {
      b.addEventListener('click', function () { global.App.go('#/hr/eval/' + b.getAttribute('data-eval')); });
    });
    var ivBtn = mount.querySelector('#d-iv');
    if (ivBtn) ivBtn.addEventListener('click', function () {
      /* 发起面试走两轮流程：一面由团队负责人/面试官发起，二面由 HR 指派 */
      if (global.Flow) global.Flow.start(c, function () { HR.candidateDetail(mount, c.id); });
      else { global.HR.startDraftForCandidate(c.id); global.App.go('#/hr/new'); }
    });
    function adv(stage) {
      S.moveStage(c.id, stage, '人力手动推进');
      U.toast('已推进到「' + stage + '」', 'ok');
      HR.candidateDetail(mount, c.id);
    }
    var advBtn = mount.querySelector('#d-adv');
    if (advBtn) advBtn.addEventListener('click', function () { adv(nextStage); });
    var adv2 = mount.querySelector('#d-adv2');
    if (adv2) adv2.addEventListener('click', function () { adv(nextStage); });
    var rejBtn = mount.querySelector('#d-rej');
    if (rejBtn) rejBtn.addEventListener('click', function () {
      U.modal({
        title: '淘汰候选人',
        html: '<div class="field"><label>淘汰原因</label><input type="text" id="rj" placeholder="如：经验年限不满足岗位要求"></div>',
        okText: '确认淘汰',
        onOk: function () {
          var el = document.getElementById('rj');
          var reason = el ? el.value.trim() : '';
          S.rejectCandidate(c.id, reason || '未填写原因');
          U.toast('已标记淘汰', 'ok');
          HR.candidateDetail(mount, c.id);
        }
      });
      setTimeout(function () {
        var el = document.getElementById('rj');
        if (el) el.focus();
      }, 60);
    });
    var restore = mount.querySelector('#d-restore');
    if (restore) restore.addEventListener('click', function () {
      S.moveStage(c.id, '待筛选', '恢复流程');
      HR.candidateDetail(mount, c.id);
    });
    mount.querySelector('#d-del').addEventListener('click', function () {
      U.confirm({
        title: '删除候选人',
        text: '只删除该候选人的档案记录，面试轮次、面试安排、offer 等关联记录保留；删除后不可恢复。',
        okText: '删除',
        onOk: function () {
          S.removeCandidate(c.id);
          U.toast('已删除', 'ok');
          global.App.go('#/hr/candidates');
        }
      });
    });
    /* 【AI 问数】：先选岗位 → 新 tab 打开后直接开始分析 */
    var aiBtn = mount.querySelector('#d-ai');
    if (aiBtn) aiBtn.addEventListener('click', function () { askWithJob(c, st.jobs || []); });

    /* AI 岗位评分：手动重新评分 */
    var rescore = mount.querySelector('#ai-rescore');
    if (rescore) rescore.addEventListener('click', function () {
      if (!global.AI || !global.AI.scoreCandidate) { U.toast('AI 模块未加载，请刷新页面重试', 'warn'); return; }
      rescore.disabled = true;
      var old = rescore.textContent;
      rescore.textContent = '评分中…';
      global.AI.scoreCandidate(c.id).then(function (r) {
        U.toast(r ? ('AI 评分完成：' + r.score + ' 分') : 'AI 评分未完成', r ? 'ok' : 'warn');
        HR.candidateDetail(mount, c.id);
      }, function () { rescore.disabled = false; rescore.textContent = old; });
    });

    /* 同步在线简历：BOSS 简历是 canvas，扩展截图后存 resume_files（channel 为 BOSS直聘时可用） */
    var frBtn = mount.querySelector('#d-fetch-resume');
    if (frBtn) frBtn.addEventListener('click', function () {
      if (!global.RIBridge || !global.Platforms || !global.Platforms.extOnline() ) {
        U.toast('浏览器扩展未连接：到「BOSS 收件箱」弹窗右上「配置」里配对扩展并登录', 'warn');
        return;
      }
      frBtn.disabled = true;
      frBtn.textContent = '同步中…';
      global.RIBridge.call('resume.fetch', { platform: 'boss', name: c.name }, 60000).then(function (res) {
        if (res.code === 'NEED_HUMAN') {
          U.toast((res.operatorActions || ['需要你在浏览器里处理'])[0], 'warn');
          return null;
        }
        if (!res.ok || !res.data || !res.data.dataUrl) {
          U.toast(res.reason || '同步失败', 'warn');
          return null;
        }
        var durl = String(res.data.dataUrl || '');
        var b64 = durl.indexOf(',') >= 0 ? durl.slice(durl.indexOf(',') + 1) : durl;
        var fname = (c.name || '候选人') + '-在线简历.png';
        if (!window.DB || !window.DB.saveResumeFile) { U.toast('数据层不可用', 'warn'); return null; }
        return window.DB.saveResumeFile(c.id, {
          fileName: fname, mimeType: 'image/png',
          sizeBytes: Math.round(b64.length * 3 / 4), data: b64, uploadedAt: Date.now()
        }).then(function () {
          c.fileName = fname;
          var saved = S.updateCandidate(c.id, { fileName: fname });
          if (!saved && window.DB && window.DB.update) {
            try { window.DB.update('candidates', c.id, { fileName: fname }); } catch (e0) { }
          }
          U.toast('已保存在线简历截图', 'ok');
          global.HR.candidateDetail(mount, c.id);
        });
      }).catch(function (err) {
        U.toast((err && err.message) || '同步失败', 'warn');
      }).then(function () {
        frBtn.disabled = false;
        frBtn.textContent = '同步在线简历';
      });
    });
    /* 简历原件：预览 / 下载 / 打印（原文件存在 ri_resume_files） */
    var rvOpen = mount.querySelector('#rv-open');
    var rvDl = mount.querySelector('#rv-dl');
    var rvPrint = mount.querySelector('#rv-print');
    if (rvOpen || rvDl || rvPrint) {
      var rvUrl = null, rvFile = null, rvMissing = false;
      var withFile = function (cb, quiet) {
        if (rvUrl || rvMissing) { cb(rvUrl, rvFile); return; }
        if (!window.DB || !window.DB.resumeFile) { if (!quiet) U.toast('简历原件不可用', 'warn'); return; }
        if (!quiet) U.toast('正在读取简历原件…');
        window.DB.resumeFile(c.id).then(function (f) {
          /* 历史批量导入的候选人只有解析正文、没留存原件（resume_files 无行）：
             把缺失状态回调出去，预览退回显示简历正文，不让按钮变成死路。 */
          if (!f || !f.data) { rvFile = f || null; rvMissing = true; cb(null, rvFile); return; }
          var bin = atob(f.data);
          var buf = new Uint8Array(bin.length);
          for (var i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
          rvFile = f;
          rvUrl = URL.createObjectURL(new Blob([buf], { type: f.mimeType || 'application/pdf' }));
          cb(rvUrl, rvFile);
        }).catch(function () { if (!quiet) U.toast('读取简历原件失败', 'warn'); });
      };
      /* 预览在站内大弹窗打开，不新开标签页 */
      var preview = function (u, f) {
        if (!u) {
          var txt = String(c.resumeText || '').trim();
          U.modal({
            title: '简历正文' + (c.name ? ' · ' + c.name : ''), wide: true, doc: true,
            cancelText: null, okText: '关闭',
            html: '<div class="notice mb12">' + U.icon('warn')
              + '<div>该候选人未留档简历原件（历史批量导入只保存了正文），以下为解析出的简历正文。</div></div>'
              + (txt
                ? '<div class="resume-text" style="background:#fff;max-height:70vh;overflow:auto;padding:20px 24px">' + resumeHtml(txt) + '</div>'
                : '<p class="small muted">该候选人没有简历正文。</p>')
          });
          return;
        }
        var isImg = String((f && f.mimeType) || '').indexOf('image/') === 0;
        U.modal({
          title: (f && f.fileName) || '简历原件', wide: true, doc: true,
          cancelText: null, okText: '关闭',
          html: isImg
            ? '<img class="rv-prev" alt="简历原件" src="' + u + '">'
            : '<iframe class="rv-prev" title="简历原件" src="' + u + '"></iframe>'
        });
      };
      if (rvOpen) rvOpen.addEventListener('click', function () { withFile(preview); });
      if (rvDl) rvDl.addEventListener('click', function () {
        withFile(function (u, f) {
          if (!u) { U.toast('没有找到简历原件（历史批量导入未留档原件）', 'warn'); return; }
          var a = document.createElement('a');
          a.href = u;
          a.download = (f && f.fileName) || c.fileName || '简历原件';
          document.body.appendChild(a);
          a.click();
          a.remove();
        });
      });
      if (rvPrint) rvPrint.addEventListener('click', function () {
        /* 打印用隐藏 iframe 直接调 print，同样不开新窗口 */
        withFile(function (u) {
          if (!u) { U.toast('没有找到简历原件（历史批量导入未留档原件）', 'warn'); return; }
          var fr = document.createElement('iframe');
          fr.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
          fr.onload = function () {
            setTimeout(function () {
              try { fr.contentWindow.focus(); fr.contentWindow.print(); } catch (e0) { U.toast('打印失败，可先预览再手动打印', 'warn'); }
              setTimeout(function () { fr.remove(); }, 60000);
            }, 300);
          };
          fr.src = u;
          document.body.appendChild(fr);
        });
      });
      /* 简历正文窗口内直接内嵌原件（PDF 用 iframe，图片用 img）；没有原件则保留解析正文 */
      var rvInline = mount.querySelector('#rv-inline');
      var rvText = mount.querySelector('#rv-text');
      if (rvInline && c.fileName) {
        withFile(function (u, f) {
          if (!u) {
            rvInline.hidden = true;
            if (rvText) rvText.hidden = false;
            return;
          }
          var isImg = String((f && f.mimeType) || '').indexOf('image/') === 0;
          rvInline.innerHTML = isImg
            ? '<img class="rv-prev" alt="简历原件" src="' + u + '">'
            : '<iframe class="rv-prev" title="简历原件" src="' + u + '"></iframe>';
          rvInline.hidden = false;
          if (rvText) rvText.hidden = true;
        }, true);
      }
    }
  };

  /* 五维能力雷达图（内联 SVG，无外部依赖） */
  function shortDim(name) {
    var s = String(name || '');
    /* 人才画像五维（与岗位无关）：名字固定，长名在这里缩短以便画雷达图 */
    if (/专业功底|^专业/.test(s)) return '专业功底';
    if (/经历厚度|^经历/.test(s)) return '经历厚度';
    if (/成果/.test(s)) return '成果含金量';
    if (/成长/.test(s)) return '成长性';
    if (/稳定|可信/.test(s)) return '稳定可信';
    /* 旧报告（岗位相关五维）仍能画 */
    if (/硬性|学历/.test(s)) return '硬性条件';
    if (/技能/.test(s)) return '专业技能';
    if (/项目/.test(s)) return '项目经验';
    if (/行业|业务/.test(s)) return '行业理解';
    return s.slice(0, 5);
  }

  function radarSvg(dims) {
    var n = (dims || []).length;
    if (n < 3) return '';
    var W = 300, H = 244, cx = W / 2, cy = H / 2 + 4, R = 82;
    function pt(i, r) {
      var a = -Math.PI / 2 + i * 2 * Math.PI / n;
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
    }
    function poly(k) {
      return dims.map(function (_, i) {
        var p = pt(i, R * k);
        return p[0].toFixed(1) + ',' + p[1].toFixed(1);
      }).join(' ');
    }
    var rings = [0.25, 0.5, 0.75, 1].map(function (k) {
      return '<polygon points="' + poly(k) + '" fill="none" stroke="#e6ebf4" stroke-width="1"/>';
    }).join('');
    var axes = dims.map(function (_, i) {
      var p = pt(i, R);
      return '<line x1="' + cx + '" y1="' + cy + '" x2="' + p[0].toFixed(1) + '" y2="' + p[1].toFixed(1) + '" stroke="#eef2f8"/>';
    }).join('');
    function at(d, i) { return pt(i, R * Math.max(0.05, Math.min(100, Number(d.score) || 0) / 100)); }
    var data = dims.map(function (d, i) { var p = at(d, i); return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ');
    var dots = dims.map(function (d, i) {
      var p = at(d, i);
      return '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="2.8" fill="#2f6fd0"/>';
    }).join('');
    var labels = dims.map(function (d, i) {
      var p = pt(i, R + 22);
      var anchor = Math.abs(p[0] - cx) < 14 ? 'middle' : (p[0] > cx ? 'start' : 'end');
      return '<text x="' + p[0].toFixed(1) + '" y="' + (p[1] + 2).toFixed(1) + '" text-anchor="' + anchor
        + '" font-size="11" fill="#5b6572">' + e(shortDim(d.name)) + '</text>'
        + '<text x="' + p[0].toFixed(1) + '" y="' + (p[1] + 14).toFixed(1) + '" text-anchor="' + anchor
        + '" font-size="11" font-weight="600" fill="#1b3a6b">' + (Number(d.score) || 0) + '</text>';
    }).join('');
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" class="radar-svg">'
      + rings + axes
      + '<polygon points="' + data + '" fill="rgba(47,111,208,.16)" stroke="#2f6fd0" stroke-width="1.8"/>'
      + dots + labels + '</svg>';
  }

  function offerBlock(o) {
    var st = String(o.status || '草稿') === '草拟' ? '草稿' : String(o.status || '草稿');
    var cls = st === '已接受' ? 'ok' : st === '已拒绝' ? 'danger' : st === '已发出' ? 'warn' : 'gray';
    return '<div class="kv">'
      + '<div class="k">通知书</div><div class="v"><span class="tag ' + cls + '">' + e(st) + '</span>'
      + (o.onboardStatus === '已入职' ? ' <span class="tag ok">已入职</span>' : '') + '</div>'
      + '<div class="k">薪酬</div><div class="v">' + (o.salary == null ? '—' : Number(o.salary).toLocaleString() + ' 元/月 × ' + (o.months || 12) + ' 薪') + '</div>'
      + '<div class="k">回传截止</div><div class="v">' + (o.replyDeadline ? S.fmtDate(o.replyDeadline) : '—') + '</div>'
      + '<div class="k">报到日期</div><div class="v">' + S.fmtDate(o.onboardDate) + '</div>'
      + '</div><button class="btn block mt12" data-go="#/hr/offers">去录用与入职管理</button>';
  }

  HR.saveResumeFile = saveResume;
  HR._resetCandForm = function () { form = null; showForm = false; };
})(window);
