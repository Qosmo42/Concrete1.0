/* 面试流程（两轮）：一面 → 二面 → 二面，含简历锁定、HR 指派、评价与回池
 *
 * 数据落点：云表 ri_interview_rounds，一条 = 某候选人的某一轮面试。
 *   candidateId / candidateName / jobId / jobTitle
 *   roundNo(Number) / roundName          1 一面 / 2 二面 / 3 二面
 *   interviewers(String, JSON 数组)      本轮指派的全部面试官
 *   leadInterviewer(String)              主面试官：由他汇总填写本轮评价
 *   status(String)                       待进行 | 待评价 | 已通过 | 未通过 | 已终止
 *   result(String)                       通过 | 未通过 | 空
 *   score(Number) / comment(String)      百分制分数 + 文字评价
 *   reviewer / reviewedAt                填评价的人与时间
 *   scheduledAt(String ISO) / operator
 *
 * 规则（与需求一致）：
 *   · 团队负责人、面试官均可发起一面；二面只能由 HR 指派面试官；
 *   · 每轮可指派多位面试官，只需其中一位（主面试官）汇总填写评价；
 *   · 简历被纳入流程后锁定（已选 / 面试中），锁定期间不能被其他人再选；
 *   · 任一轮未通过 → 简历自动回池（解除锁定），已产生的各轮评价全部保留可查；
 *   · 二面通过 → 面试全部通过，等待 HR 发起录用审核；
 *   · 只有 HR（含 admin）可以强制解锁。
 */
(function (global) {
  'use strict';

  var S = global.Store, U = global.UI;
  var ROUND_NAMES = ['一面', '二面'];

  function e(s) { return S.esc(s); }
  function A() { return global.AppAuth; }
  function isHR() { return !!(A() && A().isHR()); }
  function me() { var s = A() && A().current(); return s ? s.u : ''; }

  var Flow = global.Flow = {};

  /* ---------------- 轮次读取 ---------------- */
  Flow.byCandidate = function (candId) {
    if (!candId) return Promise.resolve([]);
    return global.DB.list('rounds', {
      where: { candidateId: candId }, order: { key: 'roundNo', asc: true }, limit: 20
    }).then(sortRounds, function () { return []; });
  };

  /* 按创建时间排序：简历回池后重新纳入流程会再产生一轮「一面」，
     只按 roundNo 排会把新一轮排到旧轮次前面，状态推导就乱了。 */
  function sortRounds(rows) {
    return (rows || []).slice().sort(function (a, b) {
      var x = a.createdAt || 0, y = b.createdAt || 0;
      if (x !== y) return x - y;
      return (a.roundNo || 0) - (b.roundNo || 0);
    });
  }

  /* 轮次显示名一律由 roundNo 派生：历史记录里存的是旧的中文轮次名，
     显示时统一成「一面/二面/二面」，不改写库里已有记录 */
  function label(r) {
    var n = (r && r.roundNo) || 0;
    return ROUND_NAMES[n - 1] || (r && r.roundName) || (n ? '第' + n + '轮' : '');
  }
  Flow.label = label;

  /* 本地已有轮次（scope 里带下来的），没有就现查 */
  Flow.local = function (candId) {
    var all = (S.get().rounds || []).filter(function (r) { return r.candidateId === candId; });
    return all.length ? sortRounds(all) : null;
  };

  /* ---------------- 状态推导 ---------------- */
  /* 返回 { lock:'已选'|'面试中'|'', roundNo, pending, last } */
  Flow.state = function (rounds) {
    var rs = sortRounds(rounds);
    var out = { lock: '', roundNo: 0, pending: '', last: rs.length ? rs[rs.length - 1] : null, rounds: rs };
    if (!rs.length) return out;

    /* 只看「最近一次未通过之后」的轮次：简历回池后重新选面，等于开始新一轮流程，
       历史轮次与评价保留但不再参与状态推导。 */
    var lastRej = -1;
    rs.forEach(function (r, i) { if (r.result === '未通过') lastRej = i; });
    var cur = lastRej >= 0 ? rs.slice(lastRej + 1) : rs;
    if (!cur.length) {
      out.pending = 'rejected';
      out.roundNo = rs[lastRej].roundNo || 0;
      out.last = rs[lastRej];
      return out;
    }

    var open = null;
    cur.forEach(function (r) { if (!r.result) open = r; });
    if (open) {
      out.roundNo = open.roundNo || 0;
      out.last = open;
      /* 发起/指派后即等待面试官填评价；已取消的轮次不算占用 */
      out.pending = (open.status === '已取消' || open.status === '已终止') ? 'cancelled' : 'review';
      if (out.pending !== 'cancelled') out.lock = '面试中';
      return out;
    }

    var last = cur[cur.length - 1];
    out.roundNo = last.roundNo || 0;
    out.last = last;
    if (last.result === '通过') {
      if ((last.roundNo || 0) >= 2) { out.pending = 'passed'; return out; }
      out.pending = 'assign';
      out.lock = '面试中';
      return out;
    }
    out.pending = 'cancelled';
    return out;
  };

  Flow.lockOf = function (rounds) { return Flow.state(rounds).lock; };

  /* 已录用（含已入职）的简历同样锁定：走到录用阶段后不再参与面试选人。
     录用审批被驳回时候选人会被退回「待筛选」，届时自动解除该锁定。 */
  var HIRED_STAGES = ['待入职', '已入职'];

  Flow.hiredOf = function (cand) {
    var c = cand;
    if (!c || typeof c === 'string') {
      var id = typeof c === 'string' ? c : '';
      c = (S.get().candidates || []).filter(function (x) { return x.id === id; })[0];
    }
    return !!(c && HIRED_STAGES.indexOf(c.stage) !== -1);
  };

  Flow.badge = function (lock) {
    if (lock === '面试中') return '<span class="tag warn">面试中</span>';
    if (lock === '已选') return '<span class="tag ok">已选</span>';
    if (lock === '已录用') return '<span class="tag ok">已录用</span>';
    return '';
  };

  /* ---------------- 候选人是否可被纳入流程 ---------------- */
  /* 返回 Promise<{ok, lock, reason}> */
  Flow.canStart = function (candId) {
    if (Flow.hiredOf(candId)) {
      return Promise.resolve({ ok: false, lock: '已录用', state: null });
    }
    var local = Flow.local(candId);
    if (local) {
      var st = Flow.state(local);
      return Promise.resolve({ ok: !st.lock, lock: st.lock, state: st });
    }
    return Flow.byCandidate(candId).then(function (rs) {
      var st = Flow.state(rs);
      return { ok: !st.lock, lock: st.lock, state: st };
    });
  };

  /* ---------------- 选面试官 ---------------- */
  /* 面试官池：用户填过/选过的面试官姓名持久化到 localStorage，下次直接勾选 */
  var IV_POOL_KEY = 'ri.interviewer.pool';
  function poolNames() {
    var out = [];
    try {
      var a = JSON.parse(global.localStorage.getItem(IV_POOL_KEY) || '[]');
      if (a && a.length) {
        a.forEach(function (n) { n = String(n || '').trim(); if (n && out.indexOf(n) === -1) out.push(n); });
      }
    } catch (e0) { }
    Object.keys(global._interviewerPool || {}).forEach(function (n) {
      if (n && out.indexOf(n) === -1) out.push(n);
    });
    return out;
  }
  function rememberInterviewers(names) {
    var list = poolNames();
    var add = [];
    (names || []).forEach(function (n) {
      n = String(n || '').trim();
      if (!n) return;
      if (list.indexOf(n) === -1) { list.push(n); add.push(n); }
      global._interviewerPool = global._interviewerPool || {};
      global._interviewerPool[n] = 1;
    });
    if (add.length) {
      try { global.localStorage.setItem(IV_POOL_KEY, JSON.stringify(list)); } catch (e0) { }
    }
    return list;
  }
  Flow.ivPool = poolNames;
  Flow._rememberInterviewers = rememberInterviewers;

  function userOptions(selected) {
    var rows = (global._authUsers || []).filter(function (u) {
      return u && u.status === 'active' && u.role !== 'admin';
    });
    var sel = selected || [];
    var pool = poolNames();
    var names = [];
    rows.forEach(function (u) { var n = String(u.username || '').trim(); if (n && names.indexOf(n) === -1) names.push(n); });
    pool.forEach(function (n) { if (names.indexOf(n) === -1) names.push(n); });
    sel.forEach(function (n) { n = String(n || '').trim(); if (n && names.indexOf(n) === -1) names.push(n); });
    var html = '';
    if (names.length) {
      html += '<div class="fl-pick">' + names.map(function (n) {
        var on = sel.indexOf(n) !== -1;
        var acc = rows.filter(function (u) { return u.username === n; })[0];
        return '<label class="fl-chip' + (on ? ' on' : '') + '">'
          + '<input type="checkbox" value="' + e(n) + '"' + (on ? ' checked' : '') + '>'
          + e(n) + (acc ? '<span class="sub">' + e(A().roleLabel(acc.role)) + (acc.team ? ' · ' + e(acc.team) : '') + '</span>' : '') + '</label>';
      }).join('') + '</div>';
    }
    /* 始终保留手填入口：填过的名字会进面试官池，下次直接勾选 */
    html += '<input type="text" id="fl-iv-text" placeholder="没有？直接填面试官姓名（多个用顿号分隔）"'
      + ' value="" style="margin-top:8px">';
    return html;
  }

  function loadUsers() {
    if (!A()) return Promise.resolve([]);
    return A().list().then(function (rows) { global._authUsers = rows; return rows; })
      .catch(function () { global._authUsers = []; return []; });
  }
  /* 轮次写完之后把该候选人的 rounds 拉回 store 再重渲染：
     否则详情页/简历池的「已选 / 面试中」锁定标注要等下一次路由切换才出现 */
  function refreshRounds(candId, done) {
    var finish = function (rows) {
      var st = global.Store && global.Store.get();
      if (st && st.rounds && candId) {
        st.rounds = st.rounds.filter(function (x) { return x.candidateId !== candId; })
          .concat(rows || []);
      }
      done && done();
    };
    if (!candId || !global.DB || !global.DB.list) { done && done(); return; }
    global.DB.list('rounds', { where: { candidateId: candId }, limit: 20 })
      .then(finish, function () { done && done(); });
  }

  function readPicked() {
    var box = document.getElementById('fl-iv-box');
    if (!box) return [];
    var out = [];
    box.querySelectorAll('input[type=checkbox]').forEach(function (cb) { if (cb.checked) out.push(cb.value); });
    var ta = box.querySelector('#fl-iv-text');
    if (ta) {
      String(ta.value || '').split(/[,，、\s]+/).map(function (s) { return s.trim(); }).filter(Boolean)
        .forEach(function (n) { if (out.indexOf(n) === -1) out.push(n); });
    }
    rememberInterviewers(out);
    return out;
  }

  /* 指派弹窗：选多位面试官 + 指定主面试官 */
  function pickDialog(opts) {
    var list = opts.interviewers || [];
    var lead = opts.lead || (list[0] || '');
    U.modal({
      title: opts.title,
      wide: true,
      html: '<div class="field"><label>面试官（可多选，至少 1 位）<span class="req">*</span></label>'
        + '<div id="fl-iv-box">' + userOptions(list) + '</div></div>'
        + '<div class="field"><label>主面试官（负责汇总填写本轮评价）</label>'
        + '<select id="fl-lead"><option value="">由第一位面试官填写</option></select></div>'
        + (opts.note ? '<div class="sub">' + e(opts.note) + '</div>' : ''),
      okText: opts.okText || '确认',
      onOk: function () {
        var picked = readPicked();
        if (!picked.length) { U.toast('请至少选择一位面试官', 'warn'); return; }
        var leadEl = document.getElementById('fl-lead');
        var l = (leadEl && leadEl.value) || picked[0];
        if (picked.indexOf(l) === -1) l = picked[0];
        opts.onOk(picked, l);
      }
    });
    /* 勾选变化时同步主面试官下拉 */
    var box = document.getElementById('fl-iv-box');
    var leadSel = document.getElementById('fl-lead');
    function sync() {
      var picked = readPicked();
      leadSel.innerHTML = '<option value="">由第一位面试官填写</option>'
        + picked.map(function (u) { return '<option value="' + e(u) + '"' + (u === lead ? ' selected' : '') + '>' + e(u) + '</option>'; }).join('');
      if (picked.indexOf(lead) === -1) lead = picked[0] || '';
      leadSel.value = lead || '';
    }
    if (box) {
      box.addEventListener('change', sync);
      sync();
    }
  }

  /* ---------------- 发起一面 ---------------- */
  Flow.start = function (cand, done) {
    var c = cand;
    if (!c || !c.id) return;
    Flow.canStart(c.id).then(function (ck) {
      if (!ck.ok) {
        U.toast('该简历已' + (ck.lock || '锁定') + '，不能再选面试', 'warn');
        return;
      }
      loadUsers().then(function () {
        pickDialog({
          title: '发起一面 · ' + (c.name || ''),
          note: '发起后该简历标注「已选」并锁定，其他人不能再选；一面通过后由 HR 指派二面面试官。',
          okText: '发起一面',
          onOk: function (picked, lead) {
            global.DB.create('rounds', {
              candidateId: c.id,
              candidateName: c.name || '',
              jobId: c.jobId || '',
              jobTitle: c.jobTitle || '',
              roundNo: 1,
              roundName: ROUND_NAMES[0],
              interviewers: picked,
              leadInterviewer: lead,
              status: '待进行',
              result: '',
              scheduledAt: new Date().toISOString(),
              operator: me()
            }).then(function () {
              /* 发起一面后候选人必须进入「待一面」：否则按阶段筛「待一面」时看不到人，
                 看板/漏斗的计数也停在「待筛选」。阶段只前进不回退（已到后面的阶段就不动）。 */
              var cc = S.candidateById(c.id);
              if (cc && S.STAGE_IDX[cc.stage] != null && S.STAGE_IDX[cc.stage] < S.STAGE_IDX['待一面']) {
                S.moveStage(cc.id, '待一面', '已发起一面（面试官：' + ((picked && picked.length ? picked.join('、') : '待定')) + '）');
              }
              U.toast('一面已发起，简历已锁定', 'ok');
              refreshRounds(c.id, done);
            }).catch(function (ex) { U.toast((ex && ex.message) || '发起失败', 'warn'); });
          }
        });
      });
    });
  };

  /* ---------------- HR 指派下一轮 ---------------- */
  Flow.assign = function (cand, roundNo, done) {
    if (!isHR()) { U.toast('只有 HR 可以指派下一轮面试官', 'warn'); return; }
    loadUsers().then(function () {
      pickDialog({
        title: '指派' + ROUND_NAMES[roundNo - 1] + '面试官 · ' + (cand.name || ''),
        note: '仅 HR 可指派。可指派多位面试官，由主面试官汇总填写本轮评价。',
        okText: '确认指派',
        onOk: function (picked, lead) {
          global.DB.create('rounds', {
            candidateId: cand.id,
            candidateName: cand.name || '',
            jobId: cand.jobId || '',
            jobTitle: cand.jobTitle || '',
            roundNo: roundNo,
            roundName: ROUND_NAMES[roundNo - 1],
            interviewers: picked,
            leadInterviewer: lead,
            status: '待进行',
            result: '',
            scheduledAt: new Date().toISOString(),
            operator: me()
          }).then(function () {
            /* 指派二面（或更高轮次）时同理推进阶段，保持「待一面 → 待二面」和流程一致 */
            var target = roundNo >= 2 ? '待二面' : '待一面';
            var cc = S.candidateById(cand.id);
            if (cc && S.STAGE_IDX[cc.stage] != null && S.STAGE_IDX[cc.stage] < S.STAGE_IDX[target]) {
              S.moveStage(cc.id, target, '已指派' + ROUND_NAMES[roundNo - 1] + '面试官');
            }
            U.toast(ROUND_NAMES[roundNo - 1] + '面试官已指派', 'ok');
            refreshRounds(cand.id, done);
          }).catch(function (ex) { U.toast((ex && ex.message) || '指派失败', 'warn'); });
        }
      });
    });
  };

  /* ---------------- 填写本轮评价 ---------------- */
  Flow.review = function (round, done) {
    var r = round;
    if (!r) return;
    var who = me();
    var canFill = r.leadInterviewer === who || isHR();
    if (!canFill) { U.toast('本轮评价由主面试官填写，其他人只能查看', 'warn'); return; }
    U.modal({
      title: label(r) + '评价 · ' + (r.candidateName || ''),
      wide: true,
      html: '<div class="sub mb8">面试官：' + e((r.interviewers || []).join('、') || '—')
        + '　·　主面试官：' + e(r.leadInterviewer || '—') + '</div>'
        + (r.roundNo === 1
          ? '<div class="sub mb8">笔试：<b>' + e(Flow.writtenText(r) || '未录入') + '</b>'
            + (Flow.canWrite(r) ? '　<button class="btn sm" type="button" id="fl-wbtn">' + (Flow.writtenText(r) ? '修改笔试成绩' : '录入笔试成绩') + '</button>' : '')
            + '</div>'
          : '')
        + '<div class="row"><div class="field"><label>评分（百分制）<span class="req">*</span></label>'
        + '<input type="number" id="fl-score" min="0" max="100" value="' + (r.score != null ? r.score : 80) + '"></div>'
        + '<div class="field"><label>本轮结论<span class="req">*</span></label>'
        + '<select id="fl-result"><option value="通过">通过，进入下一轮</option><option value="未通过">不通过，简历回池</option></select></div></div>'
        + '<div class="field"><label>文字评价<span class="req">*</span></label>'
        + '<textarea id="fl-comment" rows="5" placeholder="专业能力、沟通表达、与岗位匹配度、风险点…">' + e(r.comment || '') + '</textarea></div>'
        + (r.roundNo >= 2 ? '<div class="sub">二面通过即视为面试全部通过，候选人进入「待入职」阶段。</div>' : ''),
      okText: '提交评价',
      onOk: function () {
        var sc = Number((document.getElementById('fl-score') || {}).value);
        var res = (document.getElementById('fl-result') || {}).value || '通过';
        var cm = ((document.getElementById('fl-comment') || {}).value || '').trim();
        if (isNaN(sc) || sc < 0 || sc > 100) { U.toast('评分需在 0-100 之间', 'warn'); return; }
        if (!cm) { U.toast('请填写文字评价', 'warn'); return; }
        global.DB.update('rounds', r.id, {
          status: res === '通过' ? '已通过' : '未通过',
          result: res,
          score: sc,
          comment: cm,
          reviewer: who,
          reviewedAt: new Date().toISOString()
        }).then(function () {
          if (res === '未通过') {
            U.toast('本轮未通过，简历已回到简历池', 'ok');
          } else if (r.roundNo >= 2) {
            U.toast('二面通过，面试全部通过', 'ok');
            var c = S.candidateById(r.candidateId);
            if (c && c.stage !== '待入职' && c.stage !== '已入职') {
              S.moveStage(c.id, '待入职', '两轮面试全部通过');
            }
          } else {
            U.toast('本轮通过，等待 HR 指派' + ROUND_NAMES[r.roundNo] + '面试官', 'ok');
          }
          refreshRounds(r.candidateId, done);
        }).catch(function (ex) { U.toast((ex && ex.message) || '提交失败', 'warn'); });
      }
    });
    /* 评价弹窗里可直接补录笔试成绩：先关掉当前弹窗，录入完再回到评价 */
    setTimeout(function () {
      var wb = document.getElementById('fl-wbtn');
      if (!wb) return;
      wb.addEventListener('click', function () {
        var masks = document.querySelectorAll('#modal-host .modal-mask');
        if (masks.length) masks[masks.length - 1].remove();
        Flow.written(r, function () { Flow.review(r, done); });
      });
    }, 0);
  };

  /* ---------------- 笔试成绩（记在一面轮次上） ----------------
   * 笔试不是独立轮次：成绩挂在 roundNo=1 的轮次记录上，用 writtenScore / writtenExempt 两个字段。
   * 录入人：HR、本轮主面试官或该轮其他面试官。免笔试的候选人只标 writtenExempt，不填分数。
   */
  Flow.canWrite = function (r) {
    if (!r) return false;
    if (isHR()) return true;
    var who = me();
    if (!who) return false;
    if (r.leadInterviewer === who) return true;
    return (r.interviewers || []).indexOf(who) !== -1;
  };

  Flow.writtenText = function (r) {
    if (!r) return '';
    if (r.writtenExempt === true) return '免笔试';
    if (r.writtenScore != null && r.writtenScore !== '') return '笔试 ' + r.writtenScore + ' 分';
    return '';
  };

  Flow.written = function (round, done) {
    var r = round;
    if (!r) return;
    if (!Flow.canWrite(r)) { U.toast('只有 HR 或本轮面试官可以录入笔试成绩', 'warn'); return; }
    var ex = r.writtenExempt === true;
    U.modal({
      title: '笔试成绩 · ' + (r.candidateName || ''),
      html: '<div class="sub mb8">笔试成绩记在一面轮次上，填写面试评价和生成录用审批表时会自动带出。</div>'
        + '<label style="display:flex;align-items:center;gap:8px;font-size:13px;margin-bottom:10px">'
        + '<input type="checkbox" id="fl-wex"' + (ex ? ' checked' : '') + '>该候选人免笔试</label>'
        + '<div class="field"><label>笔试成绩（百分制）</label>'
        + '<input type="number" id="fl-wsc" min="0" max="100" placeholder="0–100" value="'
        + (r.writtenScore != null ? r.writtenScore : '') + '"' + (ex ? ' disabled' : '') + '></div>',
      okText: '保存',
      onOk: function () {
        var isEx = !!(document.getElementById('fl-wex') || {}).checked;
        var raw = ((document.getElementById('fl-wsc') || {}).value || '').trim();
        var sc = raw === '' ? null : Number(raw);
        if (!isEx && (sc == null || isNaN(sc) || sc < 0 || sc > 100)) {
          U.toast('请填写 0-100 的笔试成绩，或勾选免笔试', 'warn');
          return false;
        }
        global.DB.update('rounds', r.id, {
          writtenScore: isEx ? null : sc,
          writtenExempt: isEx
        }).then(function () {
          U.toast(isEx ? '已标记免笔试' : '笔试成绩已保存', 'ok');
          refreshRounds(r.candidateId, done);
        }).catch(function (ex2) { U.toast((ex2 && ex2.message) || '保存失败', 'warn'); });
      }
    });
    /* 勾选免笔试时禁用分数框，取消勾选时恢复 */
    setTimeout(function () {
      var ck = document.getElementById('fl-wex');
      if (ck) ck.addEventListener('change', function () {
        var sc = document.getElementById('fl-wsc');
        if (sc) { sc.disabled = ck.checked; if (ck.checked) sc.value = ''; }
      });
    }, 0);
  };

  /* ---------------- 终止面试流程（回简历池） ---------------- */
  Flow.unlock = function (cand, rounds, done) {
    if (!isHR()) { U.toast('只有 HR 可以终止面试流程', 'warn'); return; }
    U.confirm({
      title: '终止面试流程',
      text: '将结束该候选人当前未结束的面试轮次，简历回到简历池可被重新选择。已填写的评价会保留。',
      okText: '终止并回池',
      onOk: function () {
        var open = (rounds || []).filter(function (r) { return !r.result; });
        Promise.all(open.map(function (r) {
          return global.DB.update('rounds', r.id, { status: '已终止', result: '已终止' });
        })).then(function () {
          U.toast('已终止，简历回到简历池', 'ok');
          refreshRounds(cand.id, done);
        }).catch(function (ex) { U.toast((ex && ex.message) || '解锁失败', 'warn'); });
      }
    });
  };

  /* ---------------- 面试过程记录（面试记录详情页的纵向节点） ----------------
   * 只呈现库里真实存在的时间与操作人：没发生的节点标 pending、时间为空就显示「—」，
   * 不臆造时间戳。返回 [{key,title,at,who,state,note}]，state: done|ok|bad|skip|pending
   */
  Flow.nodes = function (round) {
    var r = round || {};
    var toMs = function (v) {
      if (!v) return 0;
      if (typeof v === 'number') return v;
      var t = new Date(v).getTime();
      return isNaN(t) ? 0 : t;
    };
    var created = toMs(r.createdAt);
    var sched = toMs(r.scheduledAt);
    var reviewed = toMs(r.reviewedAt);
    var ivs = (r.interviewers || []).filter(Boolean);
    var nm = label(r);
    var concl = r.result || '';
    var terminated = concl === '已终止' || r.status === '已终止';
    var out = [];

    out.push({
      key: 'start', title: (nm || '本轮面试') + '发起', at: created, who: r.operator || '', state: 'done',
      note: '面试官：' + (ivs.join('、') || '—')
        + (r.leadInterviewer ? '（主面试官 ' + r.leadInterviewer + '，负责汇总填写本轮评价）' : '')
    });

    /* scheduledAt 与发起同一次操作时（相差 1 分钟内）不单列，避免两条同时间的重复记录 */
    if (sched && (!created || Math.abs(sched - created) > 60000)) {
      out.push({ key: 'schedule', title: '安排面试时间', at: sched, who: r.operator || '', state: 'done', note: '' });
    }

    /* 笔试成绩记在一面轮次上：录了才出节点，免笔试也出（标注免笔试） */
    if ((r.roundNo || 0) === 1) {
      var wtxt = Flow.writtenText(r);
      if (wtxt) out.push({ key: 'written', title: '笔试成绩', at: 0, who: '', state: 'done', note: wtxt });
    }

    out.push({
      key: 'review', title: '本轮面试评价', at: reviewed, who: r.reviewer || '',
      state: reviewed ? 'done' : (terminated ? 'skip' : 'pending'),
      note: reviewed
        ? '评分 ' + (r.score != null ? r.score : '—') + ' 分' + (r.comment ? '　·　' + r.comment : '')
        : (terminated ? '流程已终止，未填写评价' : '等待主面试官填写')
    });

    out.push({
      key: 'result', title: '本轮结论', at: concl ? reviewed : 0, who: concl ? (r.reviewer || '') : '',
      state: concl === '通过' ? 'ok' : concl === '未通过' ? 'bad' : concl ? 'skip' : 'pending',
      note: concl || (r.status || '待进行')
    });

    /* 后续流转由本轮结论派生，本身没有独立时间戳 */
    var next, nextState;
    if (concl === '通过') {
      nextState = 'done';
      next = (r.roundNo || 0) >= 2
        ? '两轮面试全部通过，等待 HR 发起录用审核'
        : '等待 HR 指派「' + (ROUND_NAMES[r.roundNo] || '下一轮') + '」面试官';
    } else if (concl === '未通过') {
      nextState = 'bad';
      next = '简历回到简历池，可重新纳入流程';
    } else if (terminated) {
      nextState = 'skip';
      next = '面试流程已终止，简历回到简历池';
    } else {
      nextState = 'pending';
      next = '待本轮评价提交后推进';
    }
    out.push({ key: 'next', title: '后续流转', at: 0, who: '', state: nextState, note: next });

    return out;
  };

  /* ---------------- 详情页面板 ---------------- */
  Flow.panel = function (c) {
    var rs = Flow.local(c.id) || [];
    var st = Flow.state(rs);
    var hr = isHR();
    var who = me();
    var hired = Flow.hiredOf(c);

    var head = '<div class="card-h"><h3>面试流程 · 两轮</h3>'
      + '<span class="hint">' + (hired ? '已录用 · 已锁定' : (st.lock ? st.lock : (st.pending === 'passed' ? '全部通过' : st.pending === 'rejected' ? '未通过 · 已回池' : '未进入流程'))) + '</span></div>';

    var body = '<div class="card-b">';
    body += '<div class="tl-flow">';
    [1, 2, 3].forEach(function (n) {
      var r = null;
      rs.forEach(function (x) { if (x.roundNo === n) r = x; });
      var cls = !r ? 'todo' : (r.result === '通过' ? 'ok' : r.result === '未通过' ? 'bad' : 'now');
      var stl = !r ? '未开始' : (r.result === '通过' ? '通过' : r.result === '未通过' ? '未通过'
        : (r.result === '已终止' || r.result === '已取消') ? '已终止' : (r.status === '待评价' ? '待填评价' : '待进行'));
      body += '<div class="fl-step ' + cls + '">'
        + '<div class="fl-h"><b>' + ROUND_NAMES[n - 1] + '</b><span class="tag ' + (cls === 'ok' ? 'ok' : cls === 'bad' ? 'danger' : cls === 'now' ? 'warn' : 'gray') + '">' + stl + '</span></div>';
      if (r) {
        body += '<div class="sub">面试官：' + e((r.interviewers || []).join('、') || '—')
          + (r.leadInterviewer ? '（主：' + e(r.leadInterviewer) + '）' : '') + '</div>';
        if (r.score != null) {
          body += '<div class="fl-sc"><b class="mono">' + r.score + '</b><span class="sub">/ 100</span>'
            + (r.reviewer ? '<span class="sub">　·　' + e(r.reviewer) + ' 评价</span>' : '') + '</div>';
        }
        if (r.comment) body += '<div class="fl-cm">' + e(r.comment) + '</div>';
        if (r.roundNo === 1) {
          var wt = Flow.writtenText(r);
          body += '<div class="fl-wr"><span class="sub">' + (wt ? e(wt) : '笔试成绩未录入') + '</span>'
            + (Flow.canWrite(r) ? '<button class="btn sm" data-fl-written="' + r.id + '">' + (wt ? '修改笔试' : '录入笔试') + '</button>' : '')
            + '</div>';
        }
        var canFill = !r.result && (r.leadInterviewer === who || hr);
        if (canFill) body += '<button class="btn sm primary mt8" data-fl-review="' + r.id + '">填写评价</button>';
      } else {
        if (n === 1 && !st.lock && st.pending !== 'passed') {
          body += '<div class="sub">团队负责人、面试官均可发起一面</div>';
        } else if (n > 1 && st.pending === 'assign' && st.roundNo === n - 1) {
          body += hr
            ? '<button class="btn sm primary mt8" data-fl-assign="' + n + '">指派面试官</button>'
            : '<div class="sub">等待 HR 指派' + ROUND_NAMES[n - 1] + '面试官</div>';
        } else {
          body += '<div class="sub">' + (n > 1 ? '需上一轮通过后由 HR 指派' : '未发起') + '</div>';
        }
      }
      body += '</div>';
    });
    body += '</div>';

    /* 回池重来后的历史轮次：数据保留，后面的面试官能查到之前各轮评价 */
    var all = st.rounds || [];
    var lastRej = -1;
    all.forEach(function (x, i) { if (x.result === '未通过') lastRej = i; });
    var hist = lastRej >= 0 ? all.slice(0, lastRej + 1) : [];
    if (hist.length) {
      body += '<div class="fl-hist mt12"><div class="sub mb8">历史面试评价（回池重来前，共 ' + hist.length + ' 轮）</div>';
      hist.forEach(function (h) {
        body += '<div class="fl-hist-row"><b>' + e(label(h) || '—') + '</b>'
          + '<span class="tag ' + (h.result === '通过' ? 'ok' : h.result === '未通过' ? 'danger' : 'gray') + '">' + e(h.result || h.status || '—') + '</span>'
          + (h.score != null ? '<b class="mono">' + h.score + '</b>' : '')
          + '<span class="sub">' + e((h.interviewers || []).join('、') || '—') + (h.reviewer ? ' · ' + e(h.reviewer) + ' 评价' : '')
          + (Flow.writtenText(h) ? ' · ' + e(Flow.writtenText(h)) : '') + '</span></div>'
          + (h.comment ? '<div class="fl-cm">' + e(h.comment) + '</div>' : '');
      });
      body += '</div>';
    }

    if (!hired && !st.lock && st.pending !== 'passed') {
      body += '<button class="btn primary mt12" id="fl-start">' + U.icon('plus') + '纳入面试流程（发起一面）</button>';
    }
    if (!hired && st.lock && hr) {
      body += '<button class="btn ghost sm mt8" id="fl-unlock">终止面试流程</button>';
    }
    if (hired) {
      body += '<div class="notice mt12">' + U.icon('check') + '<div>该候选人已进入录用阶段，简历已锁定，不能再被选中进入面试。录用审批被驳回时会自动退回简历池并解除锁定。</div></div>';
    }
    if (st.pending === 'rejected') {
      body += '<div class="notice mt12">' + U.icon('warn') + '<div>该候选人有一轮未通过，简历已回到简历池，可重新纳入流程。历史评价保留在上方。</div></div>';
    }
    body += '</div>';
    return '<div class="card mb16">' + head + body + '</div>';
  };

  Flow.bindPanel = function (mount, c, rerender) {
    var rs = Flow.local(c.id) || [];
    var sb = mount.querySelector('#fl-start');
    if (sb) sb.addEventListener('click', function () { Flow.start(c, rerender); });
    var ub = mount.querySelector('#fl-unlock');
    if (ub) ub.addEventListener('click', function () { Flow.unlock(c, rs, rerender); });
    mount.querySelectorAll('[data-fl-assign]').forEach(function (b) {
      b.addEventListener('click', function () { Flow.assign(c, Number(b.getAttribute('data-fl-assign')), rerender); });
    });
    mount.querySelectorAll('[data-fl-review]').forEach(function (b) {
      b.addEventListener('click', function () {
        var r = rs.filter(function (x) { return x.id === b.getAttribute('data-fl-review'); })[0];
        Flow.review(r, rerender);
      });
    });
    mount.querySelectorAll('[data-fl-written]').forEach(function (b) {
      b.addEventListener('click', function () {
        var r = rs.filter(function (x) { return x.id === b.getAttribute('data-fl-written'); })[0];
        Flow.written(r, rerender);
      });
    });
  };

  /* ---------------- 面试流程页 ---------------- */
  /* hideHead：并入「面试记录」页时由外层渲染页头，这里只出内容 */
  Flow.page = function (mount, hideHead) {
    /* 并进「面试记录」时由外层出页头；容器上记一下，内部重绘（填评价/指派后）也照旧不出页头 */
    if (hideHead === undefined && mount && mount.dataset) hideHead = mount.dataset.hideHead === '1';
    if (mount && mount.dataset) mount.dataset.hideHead = hideHead ? '1' : '';
    var rounds = S.get().rounds || [];
    var cands = S.get().candidates || [];
    var byId = {};
    cands.forEach(function (c) { byId[c.id] = c; });

    var groups = { review: [], assign: [], running: [], passed: [], rejected: [] };
    var seen = {};
    rounds.forEach(function (r) {
      if (!r.candidateId) return;
      var list = rounds.filter(function (x) { return x.candidateId === r.candidateId; });
      if (seen[r.candidateId]) return;
      seen[r.candidateId] = 1;
      var st = Flow.state(list);
      if (groups[st.pending]) groups[st.pending].push({ cand: byId[r.candidateId] || { id: r.candidateId, name: r.candidateName, jobTitle: r.jobTitle }, st: st });
    });

    var html = (hideHead ? '' : '<div class="page-head"><div><h2>面试流程</h2>'
      + '<p>一面由团队负责人/面试官发起，二面由 HR 指派；每轮可多位面试官，由主面试官汇总评价</p></div></div>')
      + '<div class="grid k4 mb16">'
      + kpi('待填评价', groups.review.length, '面试官处理')
      + kpi('待指派下一轮', groups.assign.length, isHR() ? 'HR 处理' : '等待 HR')
      + kpi('面试全部通过', groups.passed.length, '已进入录用')
      + kpi('未通过已回池', groups.rejected.length, '可重新选面')
      + '</div>';

    function section(title, arr, empty) {
      var h = '<div class="card mb16"><div class="card-h"><h3>' + title + '</h3><span class="hint">' + arr.length + ' 人</span></div><div class="card-b tight">';
      if (!arr.length) return h + '<div class="empty" style="padding:26px 14px"><p>' + empty + '</p></div></div></div>';
      h += '<table class="tb"><thead><tr><th>候选人</th><th>岗位</th><th>当前轮次</th><th>面试官</th><th></th></tr></thead><tbody>';
      arr.forEach(function (it) {
        var st = it.st, last = st.last || {};
        h += '<tr><td><b>' + e(it.cand.name || '—') + '</b></td>'
          + '<td class="sub">' + e(it.cand.jobTitle || '—') + '</td>'
          + '<td>' + e(label(last) || '—') + ' <span class="tag ' + (st.pending === 'review' ? 'warn' : st.pending === 'assign' ? 'danger' : st.pending === 'passed' ? 'ok' : '') + '">'
          + (st.pending === 'review' ? '待填评价' : st.pending === 'assign' ? '待指派' : st.pending === 'passed' ? '全部通过' : st.pending === 'rejected' ? '未通过' : '进行中') + '</span></td>'
          + '<td class="sub">' + e(((last.interviewers || []).join('、')) || '—')
          + (Flow.writtenText(last) ? '　·　' + e(Flow.writtenText(last)) : '') + '</td>'
          + '<td style="white-space:nowrap"><button class="btn sm" data-go="#/hr/candidates/' + it.cand.id + '">查看</button>'
          + (st.pending === 'review' ? ' <button class="btn sm primary" data-fl-review2="' + last.id + '">填评价</button>' : '')
          + (st.pending === 'assign' && isHR() ? ' <button class="btn sm primary" data-fl-assign2="' + it.cand.id + '" data-rn="' + (st.roundNo + 1) + '">指派面试官</button>' : '')
          + (st.pending === 'passed' && global.Approval ? global.Approval.actionHtml(it.cand.id) : '')
          + '</td></tr>';
      });
      return h + '</tbody></table></div></div>';
    }

    html += section('待填评价', groups.review, '没有待填写的面试评价');
    html += section('等待 HR 指派下一轮', groups.assign, '没有等待指派的候选人');
    html += section('面试全部通过', groups.passed, '还没有两轮全通过的候选人');
    html += section('未通过 · 已回池', groups.rejected, '没有被淘汰回池的候选人');

    mount.innerHTML = html;

    mount.querySelectorAll('[data-go]').forEach(function (b) {
      b.addEventListener('click', function () { global.App.go(b.getAttribute('data-go')); });
    });
    mount.querySelectorAll('[data-fl-review2]').forEach(function (b) {
      b.addEventListener('click', function () {
        var r = rounds.filter(function (x) { return x.id === b.getAttribute('data-fl-review2'); })[0];
        Flow.review(r, function () { Flow.page(mount); });
      });
    });
    mount.querySelectorAll('[data-fl-assign2]').forEach(function (b) {
      b.addEventListener('click', function () {
        var cid = b.getAttribute('data-fl-assign2');
        var c = byId[cid] || { id: cid, name: '' };
        Flow.assign(c, Number(b.getAttribute('data-rn')), function () { Flow.page(mount); });
      });
    });
    if (global.Approval) global.Approval.bindActions(mount, function () { Flow.page(mount); });
  };

  function kpi(lab, val, foot) {
    return '<div class="kpi"><div class="lab">' + lab + '</div><div class="val">' + val + '<small>人</small></div>'
      + '<div class="foot">' + foot + '</div></div>';
  }

  /* 供简历池列表用的锁定映射：{candId: '已选'|'面试中'|'已录用'} */
  Flow.lockMap = function () {
    var map = {}, byCand = {};
    (S.get().rounds || []).forEach(function (r) {
      (byCand[r.candidateId] = byCand[r.candidateId] || []).push(r);
    });
    Object.keys(byCand).forEach(function (cid) {
      var l = Flow.lockOf(byCand[cid]);
      if (l) map[cid] = l;
    });
    /* 已录用 / 已入职：与面试锁定同级，优先显示为「已录用」 */
    (S.get().candidates || []).forEach(function (c) {
      if (Flow.hiredOf(c)) map[c.id] = '已录用';
    });
    return map;
  };
})(window);
