/* 面试排期：日历式列表、安排面试、状态流转 */
(function (global) {
  'use strict';
  var S = global.Store, U = global.UI;
  var HR = global.HR = global.HR || {};
  function e(s) { return S.esc(s); }

  var flt = { status: '待进行', cand: '' };

  var MODES = ['视频面试', '现场面试', '电话面试'];
  var ROUNDS = S.ROUNDS.concat(['HR 面']);

  function dayKey(ts) {
    var d = new Date(ts);
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function dayLabel(k) {
    var today = dayKey(Date.now());
    var tomorrow = dayKey(Date.now() + 86400000);
    if (k === today) return '今天';
    if (k === tomorrow) return '明天';
    var p = k.split('-');
    var w = ['日', '一', '二', '三', '四', '五', '六'][new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2])).getDay()];
    return Number(p[1]) + '月' + Number(p[2]) + '日 周' + w;  /* 中文习惯不带前导零 */
  }
  function hhmm(ts) {
    var d = new Date(ts);
    return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
  }

  /* ---------------- 面试安排：月历 + 当天安排 ----------------
   * 数据两路合一：两轮流程（rounds，按轮次的发起时间落格）+ 旧「面试日程」（interviews）。
   * 面试官只看自己被指派的场次；HR 可以切「全部 / 只看我的」。
   */
  var calState = null;

  function pad2(n) { return ('0' + n).slice(-2); }

  function calInit() {
    if (calState) return calState;
    var now = new Date();
    calState = { y: now.getFullYear(), m: now.getMonth(), sel: dayKey(Date.now()), mine: true };
    return calState;
  }

  function meName() {
    var A = global.AppAuth;
    var s = A && A.current && A.current();
    return s ? (s.u || s.username || '') : '';
  }
  function amHR() {
    var A = global.AppAuth;
    return !!(A && A.isHR && A.isHR());
  }
  function tagCls(st) {
    if (st === '通过' || st === '已完成') return 'ok';
    if (st === '未通过' || st === '已终止') return 'danger';
    if (st === '待进行') return 'warn';
    return '';
  }

  function calEvents(skip) {
    var st = S.get(), me = meName(), out = [];
    (st.rounds || []).forEach(function (r) {
      var ts = 0;
      if (r.scheduledAt) ts = typeof r.scheduledAt === 'number' ? r.scheduledAt : new Date(r.scheduledAt).getTime();
      if (!ts || isNaN(ts)) ts = r.createdAt || 0;
      if (!ts || isNaN(ts)) return;
      var ivs = r.interviewers || [];
      var c = S.candidateById(r.candidateId) || {};
      out.push({
        kind: 'round', id: r.id, round: r, candId: r.candidateId,
        name: r.candidateName || c.name || '—',
        job: r.jobTitle || c.jobTitle || '',
        title: r.roundName || ('第' + r.roundNo + '轮'),
        ts: ts,
        status: r.result || r.status || '待进行',
        who: [r.leadInterviewer].concat(ivs).filter(Boolean)
          .filter(function (v, i, a) { return a.indexOf(v) === i; }).join('、'),
        mine: r.leadInterviewer === me || ivs.indexOf(me) !== -1
      });
    });
    (st.interviews || []).forEach(function (x) {
      if (!x.at) return;
      var c = S.candidateById(x.candidateId) || {};
      out.push({
        kind: 'iv', id: x.id, iv: x, candId: x.candidateId,
        name: c.name || '—', job: c.jobTitle || '',
        title: x.round || '面试', ts: x.at, status: x.status || '待进行',
        who: x.interviewer || '',
        mine: !!me && String(x.interviewer || '').indexOf(me) !== -1
      });
    });
    /* skip=true 时不按「只看我的」过滤，用于算出被别人占了多少场 */
    if (!skip && (!amHR() || calState.mine)) out = out.filter(function (x) { return x.mine; });
    return out.sort(function (a, b) { return a.ts - b.ts; });
  }

  HR.interviews = function (mount) {
    var cal = calInit();
    var evs = calEvents();
    /* 被别人占的场次（仅统计当前月份，供空态提示） */
    var hiddenN = 0;
    if (amHR() && cal.mine) {
      var pfx = cal.y + '-' + pad2(cal.m + 1) + '-';
      var inMonth = function (x) { return dayKey(x.ts).indexOf(pfx) === 0; };
      hiddenN = Math.max(0, calEvents(true).filter(inMonth).length - evs.filter(inMonth).length);
    }
    var byDay = {};
    evs.forEach(function (x) { var k = dayKey(x.ts); (byDay[k] = byDay[k] || []).push(x); });

    var todayK = dayKey(Date.now());
    var todayN = (byDay[todayK] || []).length;
    var weekN = evs.filter(function (x) { return x.ts >= Date.now() && x.ts <= Date.now() + 7 * 86400000; }).length;
    var reviewN = (S.get().rounds || []).filter(function (r) { return !r.result && r.status !== '已终止'; }).length;
    var passedN = evs.filter(function (x) { return x.status === '通过'; }).length;

    /* 中文习惯：周一到周日，周一为第一天；周六、周日两列整列灰化（仅视觉，不拦排期） */
    var startDow = (new Date(cal.y, cal.m, 1).getDay() + 6) % 7;
    var daysIn = new Date(cal.y, cal.m + 1, 0).getDate();
    var cells = [], i;
    for (i = 0; i < startDow; i++) cells.push(0);
    for (i = 1; i <= daysIn; i++) cells.push(i);
    while (cells.length % 7) cells.push(0);

    var wd = ['一', '二', '三', '四', '五', '六', '日'];
    var grid = '<div class="cal"><div class="cal-h">' + wd.map(function (w, j) {
      return '<div' + (j >= 5 ? ' class="we"' : '') + '>' + w + '</div>';
    }).join('') + '</div><div class="cal-g">';
    cells.forEach(function (d, idx) {
      var we = idx % 7 >= 5;
      if (!d) { grid += '<div class="cal-c off"></div>'; return; }
      var k = cal.y + '-' + pad2(cal.m + 1) + '-' + pad2(d);
      var list = byDay[k] || [];
      grid += '<div class="cal-c' + (we ? ' we' : '') + (k === todayK ? ' today' : '') + (k === cal.sel ? ' sel' : '')
        + (k < todayK ? ' past' : '') + '" data-day="' + k + '">'
        + '<div class="cal-d">' + d + '</div>'
        + list.slice(0, 2).map(function (x) {
          return '<div class="cal-ev ' + (x.kind === 'round' ? 'r' : 'i') + '">' + hhmm(x.ts) + ' ' + e(x.name) + '</div>';
        }).join('')
        + (list.length > 2 ? '<div class="cal-more">+' + (list.length - 2) + '</div>' : '')
        + '</div>';
    });
    grid += '</div></div>';

    var selList = byDay[cal.sel] || [];
    var dayHtml = '<div class="card"><div class="card-h"><h3>' + dayLabel(cal.sel) + '的安排</h3>'
      + '<span class="hint">' + selList.length + ' 场</span></div><div class="card-b tight">'
      + (selList.length ? selList.map(function (x) {
        return '<div class="iv-row">'
          + '<div class="iv-tm">' + hhmm(x.ts) + '</div>'
          + '<div class="iv-main"><div class="b">' + e(x.name) + ' <span class="sub">· ' + e(x.job) + '</span></div>'
          + '<div class="sub">' + e(x.title) + '　·　' + e(x.who || '面试官待定') + '</div></div>'
          + '<span class="tag ' + tagCls(x.status) + '">' + e(x.status) + '</span>'
          + '<div class="iv-act"><button class="btn sm" data-go-cand="' + e(x.candId) + '">查看</button>'
          + (x.kind === 'round' && !x.round.result && x.round.status !== '已终止'
            ? ' <button class="btn sm primary" data-fill="' + e(x.round.id) + '">填评价</button>' : '')
          + (x.kind === 'iv' && x.status === '待进行'
            ? ' <button class="btn sm" data-done="' + e(x.id) + '">标记完成</button>' : '')
          + '</div></div>';
      }).join('')
        : '<div class="empty" style="padding:26px 14px"><p>这天没有面试安排</p><div class="sub">'
          + (hiddenN > 0 ? '本月还有 ' + hiddenN + ' 场没指派给我，取消勾选「只看我的」可查看'
            : '点日历里其它日期，或右上角「纳入面试流程」') + '</div></div>')
      + '</div></div>';

    mount.innerHTML = '<div class="page-head"><div><h2>面试安排</h2>'
      + '<p>按日历看面试安排，点某一天看当天场次；默认只看指派给我的场次，取消勾选可看全部，面试过程记录在右上角「面试记录」</p></div>'
      + '<div class="flex">'
      + '<button class="btn soft eq big" id="iv-rec">' + U.icon('file') + '面试记录</button>'
      + '<button class="btn soft eq" id="iv-new">' + U.icon('plus') + '纳入面试流程</button>'
      + '</div></div>'
      + '<div class="grid k4 mb16">'
      + '<div class="kpi"><div class="lab">今天</div><div class="val">' + todayN + '<small>场</small></div><div class="foot">' + dayLabel(todayK) + '</div></div>'
      + '<div class="kpi"><div class="lab">未来 7 天</div><div class="val">' + weekN + '<small>场</small></div><div class="foot">提前通知候选人</div></div>'
      + '<div class="kpi"><div class="lab">待填评价</div><div class="val">' + reviewN + '<small>轮</small></div><div class="foot">由主面试官填写</div></div>'
      + '<div class="kpi"><div class="lab">已通过</div><div class="val">' + passedN + '<small>轮</small></div><div class="foot">累计通过轮次</div></div>'
      + '</div>'
      + '<div class="card mb16"><div class="card-h">'
      + '<div class="flex"><h3>' + cal.y + ' 年 ' + (cal.m + 1) + ' 月</h3>'
      + (amHR() ? '<label class="cal-mine"><input type="checkbox" id="iv-mine"' + (cal.mine ? ' checked' : '') + '>只看我的</label>' : '')
      + '</div>'
      + '<div class="flex"><button class="btn sm" id="cal-prev">上一月</button>'
      + '<button class="btn sm" id="cal-today">今天</button>'
      + '<button class="btn sm" id="cal-next">下一月</button></div></div>'
      + '<div class="card-b">' + grid + '</div></div>'
      + dayHtml;

    function go(delta) {
      var m = cal.m + delta, y = cal.y;
      if (m < 0) { m = 11; y--; }
      if (m > 11) { m = 0; y++; }
      cal.y = y; cal.m = m;
      var prefix = y + '-' + pad2(m + 1);
      if (cal.sel.indexOf(prefix) !== 0) cal.sel = prefix + '-01';
      HR.interviews(mount);
    }
    mount.querySelector('#cal-prev').addEventListener('click', function () { go(-1); });
    mount.querySelector('#cal-next').addEventListener('click', function () { go(1); });
    mount.querySelector('#cal-today').addEventListener('click', function () {
      var now = new Date();
      cal.y = now.getFullYear(); cal.m = now.getMonth(); cal.sel = dayKey(Date.now());
      HR.interviews(mount);
    });
    mount.querySelectorAll('[data-day]').forEach(function (c) {
      c.addEventListener('click', function () { cal.sel = c.getAttribute('data-day'); HR.interviews(mount); });
    });
    mount.querySelector('#iv-new').addEventListener('click', function () { startFlowFromSchedule(mount); });
    var recBtn = mount.querySelector('#iv-rec');
    if (recBtn) recBtn.addEventListener('click', function () { global.App.go('#/hr/sessions'); });
    var mineBox = mount.querySelector('#iv-mine');
    if (mineBox) mineBox.addEventListener('change', function () {
      cal.mine = mineBox.checked;
      HR.interviews(mount);
    });

    mount.querySelectorAll('[data-go-cand]').forEach(function (b) {
      b.addEventListener('click', function () { global.App.go('#/hr/candidates/' + b.getAttribute('data-go-cand')); });
    });
    mount.querySelectorAll('[data-fill]').forEach(function (b) {
      b.addEventListener('click', function () {
        var rid = b.getAttribute('data-fill');
        var r = (S.get().rounds || []).filter(function (x) { return x.id === rid; })[0];
        if (!r || !global.Flow) return;
        global.Flow.review(r, function () { HR.interviews(mount); });
      });
    });
    mount.querySelectorAll('[data-done]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-done');
        U.confirm({
          title: '标记面试完成',
          text: '将把该场面试标记为已完成。阶段推进仍由两轮面试流程的评价结果决定。',
          okText: '确认完成',
          onOk: function () { S.updateInterview(id, { status: '已完成' }); U.toast('已标记完成', 'ok'); HR.interviews(mount); }
        });
      });
    });
  };

  /* 新建面试统一走两轮流程：一面由团队负责人/面试官发起，二面由 HR 指派，
     不再允许在这里直接建一场脱离流程的日程（否则会绕过简历锁定与评价环节）。 */
  function startFlowFromSchedule(mount) {
    if (!global.Flow) { U.toast('流程模块未加载，请刷新后重试', 'warn'); return; }
    var cands = (S.get().candidates || []).filter(function (c) {
      return c.stage !== '已淘汰' && c.stage !== '待入职' && c.stage !== '已入职';
    });
    if (!cands.length) {
      U.toast('请先在简历池录入简历');
      global.App.go('#/hr/candidates');
      return;
    }
    U.modal({
      title: '纳入面试流程',
      html: '<div class="field"><label>候选人<span class="req">*</span></label>'
        + '<select id="fl-cand">' + cands.map(function (c) {
          return '<option value="' + c.id + '">' + e(c.name) + ' · ' + e(c.jobTitle || '') + '</option>';
        }).join('') + '</select></div>'
        + '<div class="sub">发起一面后简历会标注「已选」并锁定，其他人不能再选；一面通过后由 HR 指派二面面试官。</div>',
      okText: '发起一面',
      onOk: function () {
        var el = document.getElementById('fl-cand');
        var cid = el ? el.value : '';
        var c = cands.filter(function (x) { return x.id === cid; })[0];
        if (!c) { U.toast('请选择候选人', 'warn'); return; }
        global.Flow.start(c, function () { HR.interviews(mount); });
      }
    });
  }

  function newInterview(mount, candId) {
    var st = S.get();
    if (!st.candidates.length) {
      U.toast('请先在简历池录入简历');
      global.App.go('#/hr/candidates');
      return;
    }
    var d = new Date(Date.now() + 86400000);
    d.setHours(10, 0, 0, 0);
    var dateVal = dayKey(d.getTime());
    U.modal({
      title: '安排面试',
      html: '<div class="row"><div class="field"><label>候选人<span class="req">*</span></label><select id="iv-f-cand">'
        + st.candidates.filter(function (c) { return c.stage !== '已淘汰'; }).map(function (c) {
          return '<option value="' + c.id + '"' + ((candId || flt.cand) === c.id ? ' selected' : '') + '>' + e(c.name) + ' · ' + e(c.jobTitle) + '</option>';
        }).join('') + '</select></div>'
        + '<div class="field"><label>面试轮次</label><select id="iv-f-round">'
        + ROUNDS.map(function (r) { return '<option>' + r + '</option>'; }).join('') + '</select></div></div>'
        + '<div class="row"><div class="field"><label>日期</label><input type="date" id="iv-f-date" value="' + dateVal + '"></div>'
        + '<div class="field"><label>时间</label><input type="time" id="iv-f-time" value="10:00"></div></div>'
        + '<div class="row"><div class="field"><label>面试官</label><input type="text" id="iv-f-iv" placeholder="如：张工 / 李经理"></div>'
        + '<div class="field"><label>面试方式</label><select id="iv-f-mode">'
        + MODES.map(function (m) { return '<option>' + m + '</option>'; }).join('') + '</select></div></div>'
        + '<div class="field"><label>备注</label><input type="text" id="iv-f-note" placeholder="如：地点 3F 会议室 / 腾讯会议号"></div>',
      okText: '创建日程',
      onOk: function () {
        function v(id) { var el = document.getElementById(id); return el ? el.value.trim() : ''; }
        var cid = v('iv-f-cand');
        if (!cid) { U.toast('请选择候选人'); return false; }
        var dt = v('iv-f-date') + ' ' + (v('iv-f-time') || '10:00');
        var ts = new Date(dt.replace(/-/g, '/')).getTime();
        if (!ts || isNaN(ts)) { U.toast('日期时间无效'); return false; }
        S.addInterview({
          candidateId: cid,
          round: v('iv-f-round'),
          at: ts,
          interviewer: v('iv-f-iv'),
          mode: v('iv-f-mode'),
          note: v('iv-f-note'),
          status: '待进行'
        });
        U.toast('面试已安排', 'ok');
        HR.interviews(mount);
      }
    });
  }
  HR.newInterview = newInterview;
})(window);
