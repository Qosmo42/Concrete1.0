/* 招聘看板与数据分析：漏斗、渠道转化、待办与周期指标 */
(function (global) {
  'use strict';
  var S = global.Store, U = global.UI;
  var HR = global.HR = global.HR || {};

  function e(s) { return S.esc(s); }

  var STAGE_CLS = {
    '待筛选': 'gray', '待一面': '', '待二面': '', '待发Offer': 'warn',
    '待入职': 'ok', '已入职': 'ok', '已淘汰': 'danger'
  };

  function stageTag(stage) {
    return '<span class="tag ' + (STAGE_CLS[stage] || 'gray') + '">' + e(stage) + '</span>';
  }
  HR.stageTag = stageTag;

  /* ---------------- 漏斗 ---------------- */
  function funnelHtml(rows, opts) {
    opts = opts || {};
    var max = rows.length ? rows[0].count : 0;
    if (!max) {
      return '<div class="empty">' + U.icon('empty') + '<p>暂无候选人数据</p>'
        + '</div>';
    }
    var h = '<div class="funnel">';
    rows.forEach(function (r, i) {
      var prev = i === 0 ? null : rows[i - 1];
      var pct = max ? Math.max(2, Math.round(r.count / max * 100)) : 0;
      var rate = prev && prev.count ? Math.round(r.count / prev.count * 100) : null;
      var drop = prev ? prev.count - r.count : 0;
      h += '<div class="fn-row">'
        + '<div class="fn-lab">' + e(r.stage) + '</div>'
        + '<div class="fn-track"><i class="fn-fill s' + i + '" style="width:' + pct + '%"></i>'
        + '<span class="fn-num mono' + (pct >= 90 ? ' on-fill' : '') + '">' + r.count + '</span></div>'
        + '<div class="fn-rate">' + (rate == null ? '<span class="sub">—</span>'
          : '<b class="mono">' + rate + '%</b><span class="sub">转化</span>'
            + (drop > 0 ? '<span class="sub">· 流失 ' + drop + '</span>' : '')) + '</div>'
        + '</div>';
    });
    h += '</div>';
    if (opts.foot) h += '<div class="fn-foot">' + opts.foot + '</div>';
    return h;
  }

  /* ---------------- 看板 ---------------- */
  HR.dashboard = function (mount) {
    var st = S.get();
    var now = Date.now(), today = S.dayStart(now);
    var hiring = st.jobs.filter(function (j) { return (j.status || '招聘中') === '招聘中'; });
    var monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
    var newCands = st.candidates.filter(function (c) { return (c.createdAt || 0) >= monthStart.getTime(); });
    var active = st.candidates.filter(function (c) { return c.stage !== '已淘汰' && c.stage !== '已入职'; });
    var pendingEval = st.sessions.filter(function (s) { return s.status !== '待作答' && !S.reviewOf(s); });
    var todayIv = st.interviews.filter(function (x) {
      return x.status === '待进行' && S.dayStart(x.at) === today;
    }).sort(function (a, b) { return a.at - b.at; });
    var waitingOffer = st.offers.filter(function (o) { return o.status === '已发出'; });
    var waitingOnboard = st.offers.filter(function (o) { return o.status === '已接受' && o.onboardStatus !== '已入职'; });

    var rows = S.funnel(null);
    var chs = S.channelStats(null).slice(0, 5);

    /* 今日待办 / 渠道转化先算好内容，再一次性拼版面 */
    var todo = [];
    todayIv.forEach(function (x) {
      todo.push({
        t: '面试', cls: 'tag',
        main: x.candidateName + ' · ' + x.round + '（' + x.jobTitle + '）',
        sub: new Date(x.at).getHours() + ':' + (new Date(x.at).getMinutes() < 10 ? '0' : '') + new Date(x.at).getMinutes()
          + ' · ' + x.interviewer + ' · ' + x.mode,
        go: '#/hr/interviews'
      });
    });
    pendingEval.forEach(function (s) {
      todo.push({
        t: '待评价', cls: 'tag warn',
        main: S.candOf(s).name + ' · ' + s.jobTitle,
        sub: '已提交作答，等待生成评价',
        go: '#/hr/eval/' + s.id
      });
    });
    waitingOffer.forEach(function (o) {
      todo.push({
        t: '待回复', cls: 'tag warn',
        main: o.candidateName + ' · ' + o.jobTitle,
        sub: 'offer 已发出，等待候选人答复',
        go: '#/hr/offers'
      });
    });
    waitingOnboard.forEach(function (o) {
      todo.push({
        t: '待入职', cls: 'tag ok',
        main: o.candidateName + ' · ' + o.jobTitle,
        sub: '预计入职 ' + S.fmtDate(o.onboardDate),
        go: '#/hr/offers'
      });
    });

    var todoHtml = !todo.length
      ? '<div class="empty">' + U.icon('check') + '<p>今日没有待办</p>'
        + '<div class="sub">面试、评价、offer 与入职事项都会在这里提醒</div></div>'
      : '<div class="todo-list">' + todo.slice(0, 6).map(function (x) {
        return '<div class="todo-item" data-go="' + x.go + '">'
          + '<span class="' + x.cls + '">' + e(x.t) + '</span>'
          + '<div class="tx"><div class="b">' + e(x.main) + '</div><div class="sub">' + e(x.sub) + '</div></div>'
          + U.icon('chev') + '</div>';
      }).join('') + '</div>';

    var chHtml = chs.length
      ? '<table class="tb"><thead><tr><th>渠道</th><th class="num">简历</th><th class="num">入面试</th>'
        + '<th class="num">录用</th><th class="num">入职</th></tr></thead><tbody>'
        + chs.map(function (c) {
          return '<tr><td>' + e(c.channel) + '</td><td class="num">' + c.total + '</td>'
            + '<td class="num">' + c.interviewed + '</td><td class="num">' + c.offered + '</td>'
            + '<td class="num">' + c.onboarded + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<div class="empty"><p>暂无渠道数据</p></div>';

    var html = ''
      + '<div class="page-head"><div><h2>招聘看板</h2>'
      + '</div>'
      + '<div class="flex">'
      + (global.AppAuth && global.AppAuth.can('users')
        ? '<button class="btn" data-go="#/hr/users">' + U.icon('users') + '用户管理</button>' : '')
      + '<button class="btn" data-go="#/hr/candidates">' + U.icon('user') + '录入候选人</button>'
      + '<button class="btn primary" data-go="#/hr/new">' + U.icon('plus') + '新建面试</button></div></div>'

      /* 左列：四项数值统计折成两行 + 招聘漏斗（卡片撑满，条形纵向均分）；右列：今日待办置顶 + 渠道转化 */
      + '<div class="dash">'
      + '<div class="dash-l">'
      + '<div class="grid k2">'
      + '<div class="kpi"><div class="lab">在招岗位</div><div class="val">' + hiring.length + '<small>个</small></div>'
      + '<div class="foot">共登记 ' + st.jobs.length + ' 个岗位需求</div></div>'
      + '<div class="kpi"><div class="lab">简历库候选人</div><div class="val">' + st.candidates.length + '<small>人</small></div>'
      + '<div class="foot">本月新增 ' + newCands.length + ' 人 · 在流程中 ' + active.length + ' 人</div></div>'
      + '<div class="kpi"><div class="lab">今日面试</div><div class="val">' + todayIv.length + '<small>场</small></div>'
      + '<div class="foot">待评价 ' + pendingEval.length + ' 份 · 待进行 '
      + st.interviews.filter(function (x) { return x.status === '待进行'; }).length + ' 场</div></div>'
      + '<div class="kpi"><div class="lab">已入职</div><div class="val">'
      + st.candidates.filter(function (c) { return c.stage === '已入职'; }).length + '<small>人</small></div>'
      + '<div class="foot">待发/待回 offer ' + waitingOffer.length + ' 份 · 待入职 ' + waitingOnboard.length + ' 人</div></div>'
      + '</div>'

      + '<div class="card dash-funnel"><div class="card-h"><h3>招聘漏斗</h3></div>'
      + '<div class="card-b">' + funnelHtml(rows, {
        foot: '整体简历→入职转化 <b class="mono">' + (rows[0].count ? Math.round(rows[5].count / rows[0].count * 100) : 0) + '%</b>'
          + '　·　简历→面试 <b class="mono">' + (rows[0].count ? Math.round(rows[1].count / rows[0].count * 100) : 0) + '%</b>'
      }) + '</div></div>'
      + '</div>'

      + '<div class="dash-r">'
      + '<div class="card"><div class="card-h"><h3>今日待办</h3><span class="hint">' + S.fmtDate(now) + '</span></div>'
      + '<div class="card-b tight">' + todoHtml + '</div></div>'
      + '<div class="card"><div class="card-h"><h3>渠道转化</h3></div>'
      + '<div class="card-b tight">' + chHtml + '</div></div>'
      + '</div></div>'

      + '<div class="card mt16"><div class="card-h"><h3>最近动态</h3><span class="hint">候选人阶段变化</span></div>'
      + '<div class="card-b tight" id="feed"></div></div>';

    mount.innerHTML = html;

    /* 最近动态 */
    var feed = [];
    st.candidates.forEach(function (c) {
      (c.stageHistory || []).forEach(function (h) {
        feed.push({ at: h.at, name: c.name, stage: h.stage, note: h.note, job: c.jobTitle, id: c.id });
      });
    });
    feed.sort(function (a, b) { return b.at - a.at; });
    var feedHost = mount.querySelector('#feed');
    if (!feed.length) {
      feedHost.innerHTML = '<div class="empty"><p>暂无动态</p></div>';
    } else {
      feedHost.innerHTML = '<div class="feed">' + feed.slice(0, 8).map(function (f) {
        return '<div class="feed-item" data-cand="' + f.id + '">'
          + '<span class="dot"></span>'
          + '<div class="tx"><div class="b"><b>' + e(f.name) + '</b> ' + stageTag(f.stage)
          + ' <span class="sub">' + e(f.job) + '</span></div>'
          + '<div class="sub">' + e(f.note || '阶段更新') + '</div></div>'
          + '<span class="sub mono">' + S.fmtDateTime(f.at) + '</span></div>';
      }).join('') + '</div>';
    }

    mount.addEventListener('click', function (ev) {
      var t = ev.target.closest('[data-go],[data-cand]');
      if (!t) return;
      if (t.hasAttribute('data-go')) global.App.go(t.getAttribute('data-go'));
      else global.App.go('#/hr/candidates/' + t.getAttribute('data-cand'));
    });
  };

  /* ---------------- 数据分析 ---------------- */
  var anaState = { jobId: '' };

  HR.analytics = function (mount) {
    var st = S.get();
    var jobId = anaState.jobId;
    var list = st.candidates.filter(function (c) { return !jobId || c.jobId === jobId; });
    var rows = S.funnel(jobId);

    var onboarded = list.filter(function (c) { return c.stage === '已入职'; });
    var cycles = onboarded.map(S.cycleDays).filter(function (x) { return x != null; });
    var avgCycle = cycles.length ? Math.round(cycles.reduce(function (a, b) { return a + b; }, 0) / cycles.length) : null;

    var scores = [];
    list.forEach(function (c) {
      var rv = S.reviewByCandidate(c.id);
      if (rv && rv.score != null) scores.push(Number(rv.score));
    });
    var avgScore = scores.length ? Math.round(scores.reduce(function (a, b) { return a + b; }, 0) / scores.length) : null;

    var offers = st.offers.filter(function (o) { return !jobId || o.jobId === jobId; });
    var accepted = offers.filter(function (o) { return o.status === '已接受'; }).length;
    var replied = offers.filter(function (o) { return o.status === '已接受' || o.status === '已拒绝'; }).length;
    var acceptRate = replied ? Math.round(accepted / replied * 100) : null;

    var rejected = list.filter(function (c) { return c.stage === '已淘汰'; });
    var reasonMap = {};
    rejected.forEach(function (c) {
      var k = (S.rejectNote(c) || '未填写原因').slice(0, 22);
      reasonMap[k] = (reasonMap[k] || 0) + 1;
    });
    var reasons = Object.keys(reasonMap).map(function (k) { return { k: k, n: reasonMap[k] }; })
      .sort(function (a, b) { return b.n - a.n; }).slice(0, 6);

    /* 各阶段平均停留天数 */
    var dwell = [];
    S.STAGES.forEach(function (s, i) {
      var spans = [];
      list.forEach(function (c) {
        var hist = (c.stageHistory || []).filter(function (h) { return S.STAGE_IDX[h.stage] != null; });
        var at = null, next = null;
        hist.forEach(function (h) {
          if (h.stage === s && at == null) at = h.at;
          if (S.STAGE_IDX[h.stage] > i && next == null) next = h.at;
        });
        if (at != null) spans.push(S.daysBetween(at, next || Date.now()));
      });
      dwell.push({ stage: s, days: spans.length ? Math.round(spans.reduce(function (a, b) { return a + b; }, 0) / spans.length) : null, n: spans.length });
    });

    var html = ''
      + '<div class="page-head"><div><h2>数据分析</h2>'
      + '</div>'
      + '<div class="flex"><select id="a-job" style="width:200px">'
      + '<option value="">全部岗位</option>'
      + st.jobs.map(function (j) {
        return '<option value="' + j.id + '"' + (jobId === j.id ? ' selected' : '') + '>' + e(j.title) + '</option>';
      }).join('') + '</select>'
      + '<button class="btn" id="a-export">' + U.icon('dl') + '导出分析报告</button></div></div>'

      + '<div class="grid k4 mb16">'
      + '<div class="kpi"><div class="lab">平均招聘周期</div><div class="val">' + (avgCycle == null ? '—' : avgCycle) + '<small>' + (avgCycle == null ? '' : '天') + '</small></div>'
      + '<div class="foot">' + (avgCycle == null ? '暂无入职样本' : '基于 ' + cycles.length + ' 位已入职候选人（入库→入职）') + '</div></div>'
      + '<div class="kpi"><div class="lab">平均面试得分</div><div class="val">' + (avgScore == null ? '—' : avgScore) + '<small>' + (avgScore == null ? '' : '分') + '</small></div>'
      + '<div class="foot">' + (avgScore == null ? '暂无已评价记录' : '基于 ' + scores.length + ' 份评价（百分制）') + '</div></div>'
      + '<div class="kpi"><div class="lab">Offer 接受率</div><div class="val">' + (acceptRate == null ? '—' : acceptRate) + '<small>' + (acceptRate == null ? '' : '%') + '</small></div>'
      + '<div class="foot">已回复 ' + replied + ' 份，接受 ' + accepted + ' 份</div></div>'
      + '<div class="kpi"><div class="lab">简历→入职转化</div><div class="val">' + (rows[0].count ? Math.round(rows[5].count / rows[0].count * 100) : 0) + '<small>%</small></div>'
      + '<div class="foot">简历 ' + rows[0].count + ' → 入职 ' + rows[5].count + '</div></div>'
      + '</div>'

      + '<div class="split">'
      + '<div class="card"><div class="card-h"><h3>阶段漏斗</h3><span class="hint">' + (jobId ? e((S.jobById(jobId) || {}).title || '') : '全部岗位') + '</span></div>'
      + '<div class="card-b">' + funnelHtml(rows) + '</div></div>'
      + '<div class="card"><div class="card-h"><h3>阶段平均停留</h3><span class="hint">单位：天</span></div><div class="card-b">'
      + '<div class="bars">' + dwell.map(function (d) {
        var max = Math.max.apply(null, dwell.map(function (x) { return x.days || 0; }).concat([1]));
        return '<div class="bar-row"><span class="bl">' + e(d.stage) + '</span>'
          + '<span class="bt"><i style="width:' + (d.days == null ? 0 : Math.max(3, Math.round(d.days / max * 100))) + '%"></i></span>'
          + '<span class="bv mono">' + (d.days == null ? '—' : d.days) + '</span></div>';
      }).join('') + '</div>'
      + '</div></div></div>'

      + '<div class="split mt16">'
      + '<div class="card"><div class="card-h"><h3>淘汰原因分布</h3><span class="hint">共 ' + rejected.length + ' 人</span></div><div class="card-b">'
      + (reasons.length ? '<div class="bars">' + reasons.map(function (r) {
        var max = reasons[0].n || 1;
        return '<div class="bar-row"><span class="bl" style="flex:0 0 150px;width:150px">' + e(r.k) + '</span>'
          + '<span class="bt"><i class="rd" style="width:' + Math.max(4, Math.round(r.n / max * 100)) + '%"></i></span>'
          + '<span class="bv mono">' + r.n + '</span></div>';
      }).join('') + '</div>' : '<div class="empty"><p>暂无淘汰记录</p></div>')
      + '</div></div>'
      + '<div class="card"><div class="card-h"><h3>岗位招聘进度</h3></div><div class="card-b tight">'
      + (st.jobs.length ? '<table class="tb"><thead><tr><th>岗位</th><th class="num">需求</th><th class="num">在流程</th><th class="num">已入职</th><th>缺口</th></tr></thead><tbody>'
        + st.jobs.map(function (j) {
          var cs = st.candidates.filter(function (c) { return c.jobId === j.id; });
          var inFlow = cs.filter(function (c) { return c.stage !== '已淘汰' && c.stage !== '已入职'; }).length;
          var on = cs.filter(function (c) { return c.stage === '已入职'; }).length;
          var gap = Math.max(0, (j.headcount || 1) - on);
          return '<tr><td><b>' + e(j.title) + '</b><div class="sub">' + e(j.dept || '') + '</div></td>'
            + '<td class="num">' + (j.headcount || 1) + '</td><td class="num">' + inFlow + '</td>'
            + '<td class="num">' + on + '</td>'
            + '<td>' + (gap ? '<span class="tag warn">缺 ' + gap + ' 人</span>' : '<span class="tag ok">已满编</span>') + '</td></tr>';
        }).join('') + '</tbody></table>'
        : '<div class="empty"><p>暂无岗位</p></div>')
      + '</div></div></div>';

    mount.innerHTML = html;

    mount.querySelector('#a-job').addEventListener('change', function (ev) {
      anaState.jobId = ev.target.value;
      HR.analytics(mount);
    });
    mount.querySelector('#a-export').addEventListener('click', function () {
      exportAnalytics(jobId);
    });
  };

  function exportAnalytics(jobId) {
    var rows = S.funnel(jobId);
    var st = S.get();
    var list = st.candidates.filter(function (c) { return !jobId || c.jobId === jobId; });
    var jobName = jobId ? ((S.jobById(jobId) || {}).title || '') : '全部岗位';
    var lines = ['# 招聘分析报告', ''];
    lines.push('| 项目 | 内容 |', '| --- | --- |');
    lines.push('| 统计范围 | ' + jobName + ' |');
    lines.push('| 候选人总数 | ' + list.length + ' |');
    lines.push('| 生成时间 | ' + S.fmtDateTime(Date.now()) + ' |', '');
    lines.push('## 一、阶段漏斗', '');
    lines.push('| 阶段 | 人数 | 相对上一阶段转化 |', '| --- | --- | --- |');
    rows.forEach(function (r, i) {
      var rate = i === 0 ? '—' : (rows[i - 1].count ? Math.round(r.count / rows[i - 1].count * 100) + '%' : '—');
      lines.push('| ' + r.stage + ' | ' + r.count + ' | ' + rate + ' |');
    });
    lines.push('', '## 二、候选人明细', '');
    lines.push('| 候选人 | 岗位 | 渠道 | 当前阶段 | 入库日期 |', '| --- | --- | --- | --- | --- |');
    list.forEach(function (c) {
      lines.push('| ' + c.name + ' | ' + c.jobTitle + ' | ' + c.channel + ' | ' + c.stage + ' | ' + S.fmtDate(c.createdAt) + ' |');
    });
    lines.push('', '---', '', '本报告由「招聘全流程管理」自动生成。');
    U.download('招聘分析报告_' + jobName + '_' + S.fmtDate(Date.now()).replace(/-/g, '') + '.md', lines.join('\n'), 'text/markdown');
    U.toast('分析报告已导出', 'ok');
  }


  HR._funnelHtml = funnelHtml;
})(window);
