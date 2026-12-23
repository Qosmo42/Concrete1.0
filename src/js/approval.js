/* 录用审批：拟录用人员审批表
 *
 * 数据落点：云表 ri_approvals，一条 = 某候选人的一张审批单（一人一条，重复提交覆盖同一条）。
 *
 * 业务口径（与 docs/interview-flow-plan.md 一致）：
 *   · 两轮面试全部通过（Flow.state.pending === 'passed'）后，由 HR/admin 发起；
 *   · 模板里系统没有的字段（性别、年龄、第一学历、笔试分、心理测评、工资）在表单里补录；
 *   · 审批的实质动作在 OA，系统内只做状态标记（待审批 / 已通过 / 已驳回），时间与操作人留痕；
 *   · 标记「已驳回」→ 候选人回简历池、解锁，可重新发起一面；历史面试与审批记录全部保留；
 *   · 审批表按模板渲染：19 列 + 5 个签字位 + 4 条口径说明，可下载、可打印（站内隐藏 iframe）。
 */
(function (global) {
  'use strict';

  var S = global.Store, U = global.UI;

  function e(v) { return S.esc(v == null ? '' : String(v)); }
  function A() { return global.AppAuth; }
  function isHR() { return !!(A() && A().isHR()); }
  function isLead() { return !!(A() && A().isLead && A().isLead()); }
  /* 审批表里有基本工资与试用期工资测算：面试官只该看到「进入了录用流程」，
     单据本身（含薪酬）只对 HR/admin 与团队负责人开放 */
  function canDoc() { return isHR() || isLead(); }
  function me() { var s = A() && A().current(); return s ? s.u : ''; }
  function nowIso() { return new Date().toISOString(); }

  var Approval = global.Approval = {};

  var ROUND_NAMES = ['一面', '二面'];
  var STATUS = ['待审批', '已通过', '已驳回'];
  var ZONES = ['健康区', '观察区', '易感区', '风险区'];
  var LEVELS = ['强烈推荐', '比较推荐', '推荐', '可考虑', '不建议录用'];
  Approval.STATUS = STATUS;
  Approval.ZONES = ZONES;
  Approval.LEVELS = LEVELS;

  /* ---------------- 模板结构（照抄 xlsx） ---------------- */
  var COLS = [
    { k: 'no', t: '序号', c: true },
    { k: 'deptTeam', t: '招聘部门/团队' },
    { k: 'candidateName', t: '姓名', c: true },
    { k: 'gender', t: '性别', c: true },
    { k: 'age', t: '年龄', c: true },
    { k: 'eduTop', t: '最高学历', c: true },
    { k: 'schoolTopCell', t: '最高学历院校及专业' },
    { k: 'schoolFirstCell', t: '第一学历院校及专业' },
    { k: 'years', t: '工作年限', c: true },
    { k: 'jobTitle', t: '应聘岗位' },
    { k: 'examScore', t: '笔试（≥80分）', c: true },
    { k: 'round1Score', t: '一面（≥80分）', c: true },
    { k: 'round2Score', t: '二面（≥80分）', c: true },
    { k: 'evalSummary', t: '面试评价' },
    { k: 'psychoCell', t: '心理测评情况' },
    { k: 'baseSalary', t: '基本工资（元）', c: true },
    { k: 'probationSalary', t: '试用期月度工资测算', c: true },
    { k: 'note', t: '备注' }
  ];
  var SCORE_COLS = { examScore: 1, round1Score: 1, round2Score: 1 };
  var NOTES = [
    '1、面试流程：笔试→第一轮面试→第二轮面试→心理测试→综合评价→确定初步录用人选。',
    '2、面试、笔试均采用百分制评价，测评得分在80分及以上为通过。',
    '3、心理测试结果区间分为健康区、观察区、易感区、风险区，测试结果处于观察区、易感区，供用人部门审慎参考，处于风险区的不建议录用。',
    '4、入职定薪参照《示例研究院薪酬管理办法》，转正正式定级定薪。'
  ];

  /* ---------------- 读取 ---------------- */
  function sortDesc(rows) {
    return (rows || []).slice().sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
  }

  Approval.local = function (candId) {
    var rows = (S.get().approvals || []).filter(function (a) { return a.candidateId === candId; });
    return sortDesc(rows)[0] || null;
  };

  Approval.byCandidate = function (candId) {
    if (!candId) return Promise.resolve(null);
    return global.DB.list('approvals', { where: { candidateId: candId }, limit: 5 })
      .then(function (rows) { return sortDesc(rows)[0] || null; }, function () { return null; });
  };

  Approval.all = function () { return sortDesc(S.get().approvals || []); };

  /* 写完审批单要把这一位候选人的记录拉回 store 再重渲染，
     否则面板要等下一次路由切换才显示「待审批 / 已通过」 */
  function refresh(candId, done) {
    var fin = function (rows) {
      var st = global.Store && global.Store.get();
      if (st && candId) {
        st.approvals = (st.approvals || []).filter(function (x) { return x.candidateId !== candId; })
          .concat(rows || []);
      }
      done && done();
    };
    if (!candId || !global.DB || !global.DB.list) { done && done(); return; }
    global.DB.list('approvals', { where: { candidateId: candId }, limit: 5 })
      .then(fin, function () { done && done(); });
  }
  Approval.refresh = refresh;

  /* ---------------- 轮次 → 审批表字段 ---------------- */
  /* 当前这一次流程的轮次：简历回池后重新选面会再产生同号轮次，
     「最后一次未通过之后」的才是本轮审批要看的两轮。 */
  function cycleRounds(rs) {
    var list = (rs || []).slice().sort(function (a, b) {
      var x = a.createdAt || 0, y = b.createdAt || 0;
      if (x !== y) return x - y;
      return (a.roundNo || 0) - (b.roundNo || 0);
    });
    var lastRej = -1;
    list.forEach(function (r, i) { if (r.result === '未通过') lastRej = i; });
    return lastRej >= 0 ? list.slice(lastRej + 1) : list;
  }
  Approval.cycleRounds = cycleRounds;

  function roundOf(list, n) {
    var hit = null;
    list.forEach(function (r) { if ((r.roundNo || 0) === n) hit = r; });
    return hit;
  }

  /* 面试评价汇总：一位主面试官一段，格式与模板一致「姓名（一面通过）：正文」 */
  function summaryOf(list) {
    var out = [];
    [1, 2].forEach(function (n) {
      var r = roundOf(list, n);
      if (!r) return;
      var who = r.leadInterviewer || ((r.interviewers || [])[0] || '');
      var name = ROUND_NAMES[n - 1] || (r.roundName || ('第' + n + '轮'));
      var head = (who ? who + '（' : '（') + name + '通过）：';
      if (r.comment) out.push(head + r.comment);
    });
    return out.join('\n');
  }
  Approval.summaryOf = summaryOf;

  /* 候选人的岗位部门/团队快照：模板是「部门/团队」一个单元格 */
  function deptTeamOf(c) {
    var job = S.jobById(c && c.jobId) || {};
    return [job.dept, job.team].filter(Boolean).join('/');
  }
  Approval.deptTeamOf = deptTeamOf;

  /* 表单自动带出的初值（不含补录项） */
  Approval.draftOf = function (c, rs) {
    var list = cycleRounds(rs);
    var r1 = roundOf(list, 1), r2 = roundOf(list, 2), r3 = roundOf(list, 3);
    return {
      candidateId: c.id,
      candidateName: c.name || '',
      jobId: c.jobId || '',
      jobTitle: c.jobTitle || '',
      deptTeam: deptTeamOf(c),
      eduTop: c.edu || '',
      schoolTop: c.school || '',
      majorTop: c.major || '',
      years: c.years == null ? null : Number(c.years),
      /* 笔试成绩录在一面轮次上，生成审批表时自动带出（免笔试留空） */
      examScore: r1 && r1.writtenScore != null && r1.writtenScore !== '' ? Number(r1.writtenScore) : null,
      round1Score: r1 && r1.score != null ? Number(r1.score) : null,
      round2Score: r2 && r2.score != null ? Number(r2.score) : null,
      round3Score: r3 && r3.score != null ? Number(r3.score) : null,
      evalSummary: summaryOf(list)
    };
  };

  /* ---------------- 保存（一人一条，重复提交覆盖） ---------------- */
  var saving = false;

  Approval.save = function (c, payload) {
    if (saving) return Promise.resolve(null);
    saving = true;
    function done() { saving = false; }
    var base = { candidateId: c.id, candidateName: c.name || '', jobId: c.jobId || '', jobTitle: c.jobTitle || '' };
    var fields = {};
    Object.keys(payload || {}).forEach(function (k) { fields[k] = payload[k]; });
    Object.keys(base).forEach(function (k) { fields[k] = base[k]; });

    return Approval.byCandidate(c.id).then(function (old) {
      if (old) {
        /* 上一轮被驳回后重新发起：状态回到「待审批」，旧的标记时间与驳回原因作废，
           否则新单据一出生就是「已驳回 + 上个月的决定时间」 */
        if (old.status === '已驳回') {
          fields.status = '待审批';
          fields.decidedBy = '';
          fields.decidedAt = null;
          fields.rejectReason = '';
        }
        return global.DB.update('approvals', old.id, fields).then(function () { return old.id; });
      }
      fields.status = '待审批';
      fields.createdBy = me();
      return global.DB.create('approvals', fields);
    }).then(function (id) {
      if (c.stage !== '待入职' && c.stage !== '已入职') {
        S.moveStage(c.id, '待入职', '已生成拟录用审批表');
      }
      return id;
    }).then(function (id) {
      return new Promise(function (res) {
        refresh(c.id, function () { done(); res(id); });
      });
    }, function (ex) { done(); throw ex; });
  };

  /* ---------------- 状态标记 ---------------- */
  Approval.decide = function (a, status, done) {
    if (!isHR()) { U.toast('只有 HR 可以标记审批结论', 'warn'); return; }
    if (!a || !a.id) { U.toast('审批单还没保存', 'warn'); return; }
    if (status === '已驳回') {
      U.modal({
        title: '标记为已驳回',
        html: '<div class="sub mb8">标记后候选人回到简历池并解锁，历史面试与审批记录保留；系统标记不代替 OA 结论。</div>'
          + '<div class="field"><label>驳回原因（选填，便于后续复查）</label>'
          + '<input type="text" id="ap-reason" placeholder="如：编制冻结 / 薪酬不匹配"></div>',
        okText: '确认驳回',
        onOk: function () {
          var el = document.getElementById('ap-reason');
          apply(a, '已驳回', el ? String(el.value || '').trim() : '', done);
        }
      });
      return;
    }
    apply(a, status, '', done);
  };

  function apply(a, status, reason, done) {
    global.DB.update('approvals', a.id, {
      status: status,
      decidedBy: me(),
      decidedAt: nowIso(),
      rejectReason: reason || ''
    }).then(function () {
      var c = S.candidateById(a.candidateId);
      if (status === '已通过' && c && c.stage !== '待入职' && c.stage !== '已入职') {
        S.moveStage(c.id, '待入职', '录用审批通过');
      }
      if (status === '已驳回' && c && c.stage !== '待筛选' && c.stage !== '已入职') {
        S.moveStage(c.id, '待筛选', '录用审批驳回，退回简历池');
      }
      U.toast(status === '已驳回' ? '已标记驳回，候选人回到简历池' : '已标记为审批通过', 'ok');
      refresh(a.candidateId, done);
    }).catch(function (ex) { U.toast((ex && ex.message) || '标记失败', 'warn'); });
  }

  /* ---------------- 表单（T2） ---------------- */
  function numOrNull(v) {
    var s = String(v == null ? '' : v).trim();
    if (s === '') return { ok: true, v: null };
    var n = Number(s);
    if (isNaN(n)) return { ok: false };
    return { ok: true, v: n };
  }

  Approval.form = function (c, done) {
    if (!isHR()) { U.toast('只有 HR 可以生成录用审批表', 'warn'); return; }
    var rs = (global.Flow && global.Flow.local(c.id)) || [];
    var draft = Approval.draftOf(c, rs);
    var old = Approval.local(c.id);
    var v = function (k, dft) { return old && old[k] != null && old[k] !== '' ? old[k] : (draft[k] != null ? draft[k] : dft); };

    function sel(id, list, cur, dft) {
      return '<select id="' + id + '">' + (dft == null ? '' : '<option value="">' + e(dft) + '</option>')
        + list.map(function (o) { return '<option value="' + e(o) + '"' + (String(cur || '') === o ? ' selected' : '') + '>' + e(o) + '</option>'; }).join('')
        + '</select>';
    }
    function inp(id, val, ph, type) {
      return '<input type="' + (type || 'text') + '" id="' + id + '" value="' + e(val == null ? '' : val) + '"'
        + (ph ? ' placeholder="' + e(ph) + '"' : '') + '>';
    }

    var auto = '<div class="ap-auto">'
      + '<div><span>候选人</span><b>' + e(c.name || '—') + '</b></div>'
      + '<div><span>应聘岗位</span><b>' + e(c.jobTitle || '—') + '</b></div>'
      + '<div><span>部门/团队</span><b>' + e(draft.deptTeam || '—') + '</b></div>'
      + '<div><span>最高学历</span><b>' + e(c.edu || '—') + '</b></div>'
      + '<div><span>院校/专业</span><b>' + e([c.school, c.major].filter(Boolean).join(' · ') || '—') + '</b></div>'
      + '<div><span>工作年限</span><b>' + (c.years == null ? '—' : e(c.years) + ' 年') + '</b></div>'
      + '<div><span>笔试 / 一面 / 二面</span><b class="mono">'
      + [draft.examScore, draft.round1Score, draft.round2Score].map(function (x) { return x == null ? '—' : x; }).join(' / ')
      + '</b></div>'
      + '</div>';

    var html = auto
      + '<div class="sub mb8">以上由面试流程自动带出；下面 6 项模板要求但系统没有，请补录。</div>'
      + '<div class="row">'
      + '<div class="field"><label>性别</label>' + sel('ap-gender', ['男', '女'], v('gender'), '未填写') + '</div>'
      + '<div class="field"><label>年龄</label>' + inp('ap-age', v('age'), '16–70', 'number') + '</div>'
      + '<div class="field"><label>笔试分数（无笔试可留空）</label>' + inp('ap-exam', v('examScore'), '0–100', 'number') + '</div>'
      + '</div>'
      + '<div class="row">'
      + '<div class="field"><label>第一学历院校</label>' + inp('ap-sf', v('schoolFirst'), '如：示例大学') + '</div>'
      + '<div class="field"><label>第一学历专业</label>' + inp('ap-mf', v('majorFirst'), '如：机械设计制造及其自动化') + '</div>'
      + '</div>'
      + '<div class="row">'
      + '<div class="field"><label>心理测评区间</label>' + sel('ap-zone', ZONES, v('psychoZone'), '未测评') + '</div>'
      + '<div class="field"><label>测评推荐等级</label>' + sel('ap-level', LEVELS, v('psychoLevel'), '未填写') + '</div>'
      + '</div>'
      + '<div class="row">'
      + '<div class="field"><label>基本工资（元）</label>' + inp('ap-base', v('baseSalary'), '如：2600', 'number') + '</div>'
      + '<div class="field"><label>试用期月度工资测算</label>' + inp('ap-prob', v('probationSalary'), '如：13043', 'number') + '</div>'
      + '</div>'
      + '<div class="field"><label>面试评价汇总（可编辑）</label>'
      + '<textarea id="ap-eval" rows="6">' + e(v('evalSummary')) + '</textarea></div>'
      + '<div class="field"><label>备注</label>' + inp('ap-note', v('note'), '如：(测算年薪基准20W，签订3年合同)') + '</div>'
      + '<div id="ap-warn"></div>'
      + (old ? '<div class="sub">该候选人已有审批单（状态：' + e(old.status || '待审批') + '），提交将覆盖这一条。</div>' : '');

    U.modal({
      title: (old ? '编辑' : '生成') + '拟录用人员审批表 · ' + (c.name || ''),
      wide: true,
      html: html,
      okText: old ? '保存' : '生成审批表',
      onOk: function () {
        var g = function (id) { var el = document.getElementById(id); return el ? String(el.value || '').trim() : ''; };
        var age = numOrNull(g('ap-age'));
        var exam = numOrNull(g('ap-exam'));
        var base = numOrNull(g('ap-base'));
        var prob = numOrNull(g('ap-prob'));
        if (!age.ok || !exam.ok || !base.ok || !prob.ok) { U.toast('年龄、笔试分、工资金额需填数字', 'warn'); return false; }
        if (age.v != null && (age.v < 16 || age.v > 70)) { U.toast('年龄需在 16–70 之间', 'warn'); return false; }
        if (exam.v != null && (exam.v < 0 || exam.v > 100)) { U.toast('笔试分数需在 0–100 之间', 'warn'); return false; }
        if (base.v != null && base.v <= 0) { U.toast('基本工资需大于 0', 'warn'); return false; }
        if (prob.v != null && prob.v <= 0) { U.toast('试用期月度工资测算需大于 0', 'warn'); return false; }

        var payload = {
          deptTeam: draft.deptTeam,
          gender: g('ap-gender'),
          age: age.v,
          eduTop: c.edu || '',
          schoolTop: c.school || '',
          majorTop: c.major || '',
          schoolFirst: g('ap-sf'),
          majorFirst: g('ap-mf'),
          years: c.years == null ? null : Number(c.years),
          examScore: exam.v,
          round1Score: draft.round1Score,
          round2Score: draft.round2Score,
          round3Score: draft.round3Score,
          evalSummary: g('ap-eval'),
          psychoZone: g('ap-zone'),
          psychoLevel: g('ap-level'),
          baseSalary: base.v,
          probationSalary: prob.v,
          note: g('ap-note')
        };
        Approval.save(c, payload).then(function () {
          U.toast(old ? '审批表已更新' : '审批表已生成，等待审批标记', 'ok');
          done && done();
        }).catch(function (ex) { U.toast((ex && ex.message) || '保存失败', 'warn'); });
      }
    });

    /* 分数低于 80 或心理测评风险区：提示但不阻断（口径见计划 §九） */
    var box = document.getElementById('ap-warn');
    function warn() {
      if (!box) return;
      var msgs = [];
      [[draft.round1Score, '一面'], [draft.round2Score, '二面']].forEach(function (it) {
        if (it[0] != null && Number(it[0]) < 80) msgs.push(it[1] + '分数 ' + it[0] + ' 分，低于 80 分通过线，请确认。');
      });
      var zone = (document.getElementById('ap-zone') || {}).value;
      if (zone === '风险区') msgs.push('心理测评处于风险区，按口径不建议录用（可保存，审批栏会标红）。');
      box.innerHTML = msgs.length ? '<div class="notice danger mt8">' + U.icon('warn') + '<div>'
        + msgs.map(e).join('<br>') + '</div></div>' : '';
    }
    var z = document.getElementById('ap-zone');
    if (z) z.addEventListener('change', warn);
    warn();
  };

  /* ---------------- 渲染审批表（T3） ---------------- */
  Approval.cellText = function (a, k, i) { return cellText(a, k, i || 0); };
  function cellText(a, k, i) {
    if (k === 'no') return String(i + 1);
    if (k === 'schoolTopCell') return [a.schoolTop, a.majorTop].filter(Boolean).join('\n');
    if (k === 'schoolFirstCell') return [a.schoolFirst, a.majorFirst].filter(Boolean).join('\n');
    if (k === 'psychoCell') {
      return [a.psychoZone ? '处于【' + a.psychoZone + '】' : '',
        a.psychoLevel ? '测评推荐等级：' + a.psychoLevel : ''].filter(Boolean).join('\n');
    }
    var v = a[k];
    /* 分数列没填时显式写「—」：打印件上空白分不清是「没考」还是「漏填」 */
    if (SCORE_COLS[k]) return (v == null || v === '') ? '—' : String(v);
    if (v == null || v === '') return '';
    return String(v);
  }


  /* 一页多人：一行一人；单人也走同一条路径，避免两套渲染 */
  Approval.sheetBody = function (rows) {
    rows = rows || [];
    var body = '<h1>拟录用人员审批表</h1>'
      + '<table class="doc-tb"><thead><tr>'
      + COLS.map(function (c) { return '<th>' + e(c.t) + '</th>'; }).join('')
      + '</tr></thead><tbody>'
      + (rows.length ? rows.map(function (a, i) {
        return '<tr>' + COLS.map(function (c) {
          var t = cellText(a, c.k, i);
          return '<td class="' + (c.c ? 'c' : 'pm') + '">' + e(t).replace(/\n/g, '<br>') + '</td>';
        }).join('') + '</tr>';
      }).join('') : '<tr>' + COLS.map(function (c) { return '<td class="c">&nbsp;</td>'; }).join('') + '</tr>')
      + '</tbody></table>'
      + '<div class="doc-sign">'
      + '<span>制表/人才发展中心：' + e(rows.length ? (rows[0].createdBy || '') : '') + '</span>'
      + '<span>招聘部门/团队：' + e(rows.length ? (rows[0].deptTeam || '') : '') + '</span>'
      + '<span>协管领导：</span><span>分管院领导：</span><span>执行院长：</span>'
      + '</div>'
      + '<div class="doc-notes">' + NOTES.map(function (t) { return '<div>' + e(t) + '</div>'; }).join('') + '</div>'
      + '<div class="doc-foot">说明：本表「一面 / 二面」对应模板中的「第一轮面试 / 第二轮面试」；'
      + '面试、笔试均采用百分制，80 分及以上为通过。系统标记时间仅为过程留痕，审批结论以 OA 为准。</div>';
    return body;
  };

  Approval.sheet = function (rows) {
    return U.docWrap('拟录用人员审批表', Approval.sheetBody(rows), true);
  };

  function fname(rows) {
    var a = rows[0] || {};
    var d = new Date();
    var stamp = d.getFullYear() + ('0' + (d.getMonth() + 1)).slice(-2) + ('0' + d.getDate()).slice(-2);
    var who = rows.length === 1 ? ('-' + (a.candidateName || '候选人')) : ('-' + rows.length + '人');
    return '拟录用人员审批表' + who + '-' + stamp + '.html';
  }

  Approval.download = function (rows) {
    rows = rows || [];
    if (!rows.length) { U.toast('没有可导出的审批单', 'warn'); return; }
    U.saveDoc(fname(rows), Approval.sheet(rows));
    U.toast('已下载，可用浏览器打开后打印或另存 PDF', 'ok');
  };

  Approval.print = function (rows) {
    rows = rows || [];
    if (!rows.length) { U.toast('没有可打印的审批单', 'warn'); return; }
    U.printDoc(Approval.sheet(rows));
  };

  /* ---------------- 详情页面板 ---------------- */
  Approval.panel = function (c) {
    var rs = (global.Flow && global.Flow.local(c.id)) || [];
    var st = global.Flow ? global.Flow.state(rs) : { pending: '', lock: '' };
    var a = Approval.local(c.id);
    var hr = isHR();
    var passed = st.pending === 'passed';

    var tag = !a ? '' : (a.status === '已通过' ? '<span class="tag ok">审批已通过</span>'
      : a.status === '已驳回' ? '<span class="tag danger">审批已驳回</span>'
        : '<span class="tag warn">待审批</span>');
    var risky = a && a.psychoZone === '风险区';

    var html = '<div class="card mb16"><div class="card-h"><h3>录用审批</h3>'
      + '<span class="hint">' + (a ? '拟录用人员审批表' : (passed ? '两轮面试已全部通过' : '两轮面试通过后可发起')) + '</span></div>'
      + '<div class="card-b">';

    if (a) {
      html += '<div class="kv">'
        + '<div class="k">招聘部门/团队</div><div class="v">' + e(a.deptTeam || '—') + '</div>'
        + '<div class="k">审批状态</div><div class="v">' + tag
        + (risky ? ' <span class="tag danger">心理测评风险区</span>' : '') + '</div>'
        + '<div class="k">制表</div><div class="v">' + e(a.createdBy || '—') + '　·　' + S.fmtDateTime(a.createdAt || 0) + '</div>'
        + '<div class="k">系统标记</div><div class="v">'
        + (a.decidedAt ? e(a.decidedBy || '—') + '　·　' + S.fmtDateTime(a.decidedAt) : '尚未标记')
        + (a.rejectReason ? '<div class="sub">驳回原因：' + e(a.rejectReason) + '</div>' : '') + '</div>'
        + '<div class="k">两轮分数</div><div class="v mono">'
        + [a.round1Score, a.round2Score].map(function (x) { return x == null ? '—' : x; }).join(' / ')
        + '<span class="sub">　一面 / 二面</span></div>'
        + '</div>';
      html += '<div class="flex wrap mt12" style="gap:8px">'
        + (canDoc() ? '<button class="btn sm primary" data-ap-view="' + a.id + '">查看审批表</button>' : '')
        + (hr ? '<button class="btn sm" data-ap-edit="' + c.id + '">编辑</button>' : '')
        + (canDoc() ? '<button class="btn sm" data-ap-dl="' + a.id + '">下载</button>' : '')
        + (canDoc() ? '<button class="btn sm" data-ap-print="' + a.id + '">打印</button>' : '')
        + (hr && a.status !== '已通过' ? '<button class="btn sm ok" data-ap-pass="' + a.id + '">标记已通过</button>' : '')
        + (hr && a.status !== '已驳回' ? '<button class="btn sm danger" data-ap-reject="' + a.id + '">标记已驳回</button>' : '')
        + (hr && a.status === '已通过' && global.Offers ? global.Offers.entryHtml(c.id) : '')
        + '</div>';
      if (a.status === '已驳回') {
        html += '<div class="notice mt12">' + U.icon('warn') + '<div>审批已驳回，候选人已回到简历池并解锁。'
          + '可重新纳入面试流程（重新发起一面），历史面试与审批记录保留。</div></div>'
          + (hr && passed ? '<button class="btn mt12" data-ap-restart="' + c.id + '">重新纳入面试流程</button>' : '');
      } else if (a.status === '待审批') {
        html += '<div class="sub mt8">审批的实质动作在 OA；这里的标记只做进度留痕，以 OA 结论为准。</div>';
      }
      if (!canDoc()) {
        html += '<div class="sub mt8">审批单与薪酬信息仅 HR 与团队负责人可见，面试官只看流程状态。</div>';
      }
    } else if (passed) {
      html += '<div class="tl-flow" style="grid-template-columns:1fr">'
        + '<div class="fl-step ok"><div class="fl-h"><b>两轮面试全部通过</b><span class="tag ok">可发起录用审批</span></div>'
        + '<div class="sub">生成「拟录用人员审批表」后走线下/OA 审批；驳回则该候选人回简历池。</div></div></div>';
      html += hr
        ? '<button class="btn primary mt12" data-ap-open="' + c.id + '">' + U.icon('file') + '进入录用审核（生成审批表）</button>'
        : '<div class="sub mt12">等待 HR 发起录用审核。</div>';
    } else {
      html += '<p class="small muted" style="margin:0">两轮面试全部通过后可生成拟录用人员审批表。</p>';
    }
    html += '</div></div>';
    return html;
  };

  /* ---------------- 操作绑定（详情页面板 / 面试流程页共用） ---------------- */
  function rowsById(id) {
    var a = Approval.local(id);
    if (a) return [a];
    var all = Approval.all().filter(function (x) { return x.id === id; });
    return all;
  }

  Approval.bindActions = function (mount, rerender) {
    var done = rerender || function () { };
    mount.querySelectorAll('[data-ap-open]').forEach(function (b) {
      b.addEventListener('click', function () {
        var c = S.candidateById(b.getAttribute('data-ap-open'));
        if (c) Approval.form(c, done);
      });
    });
    mount.querySelectorAll('[data-ap-edit]').forEach(function (b) {
      b.addEventListener('click', function () {
        var c = S.candidateById(b.getAttribute('data-ap-edit'));
        if (c) Approval.form(c, done);
      });
    });
    mount.querySelectorAll('[data-ap-view]').forEach(function (b) {
      b.addEventListener('click', function () {
        var rows = rowsById(b.getAttribute('data-ap-view'));
        if (!rows.length) { U.toast('审批单不存在', 'warn'); return; }
        U.modal({
          title: '拟录用人员审批表 · ' + (rows[0].candidateName || ''),
          doc: true,
          html: '<iframe class="ap-frame" srcdoc="' + e(Approval.sheet(rows)) + '"></iframe>',
          okText: '打印',
          cancelText: '关闭',
          onOk: function () { Approval.print(rows); }
        });
      });
    });
    mount.querySelectorAll('[data-ap-dl]').forEach(function (b) {
      b.addEventListener('click', function () { Approval.download(rowsById(b.getAttribute('data-ap-dl'))); });
    });
    mount.querySelectorAll('[data-ap-print]').forEach(function (b) {
      b.addEventListener('click', function () { Approval.print(rowsById(b.getAttribute('data-ap-print'))); });
    });
    mount.querySelectorAll('[data-ap-pass]').forEach(function (b) {
      b.addEventListener('click', function () {
        var rows = rowsById(b.getAttribute('data-ap-pass'));
        if (rows.length) Approval.decide(rows[0], '已通过', done);
      });
    });
    mount.querySelectorAll('[data-ap-reject]').forEach(function (b) {
      b.addEventListener('click', function () {
        var rows = rowsById(b.getAttribute('data-ap-reject'));
        if (rows.length) Approval.decide(rows[0], '已驳回', done);
      });
    });
    mount.querySelectorAll('[data-ap-restart]').forEach(function (b) {
      b.addEventListener('click', function () {
        var c = S.candidateById(b.getAttribute('data-ap-restart'));
        if (c && global.Flow) global.Flow.start(c, done);
      });
    });
    if (global.Offers && global.Offers.bindEntry) global.Offers.bindEntry(mount, done);
  };

  /* 面试流程页「面试全部通过」那一列的按钮 */
  Approval.actionHtml = function (candId) {
    var a = Approval.local(candId);
    if (a) {
      var tag = a.status === '已通过' ? '<span class="tag ok">审批已通过</span>'
        : a.status === '已驳回' ? '<span class="tag danger">审批已驳回</span>' : '<span class="tag warn">待审批</span>';
      return ' ' + tag + (canDoc() ? ' <button class="btn sm" data-ap-view="' + a.id + '">审批表</button>' : '')
        /* 驳回即回池：流程页也要能一键重新纳入，不用绕回详情页 */
        + (a.status === '已驳回' && isHR()
          ? ' <button class="btn sm" data-ap-restart="' + candId + '">重新纳入流程</button>' : '');
    }
    if (!isHR()) return '';
    return ' <button class="btn sm primary" data-ap-open="' + candId + '">进入录用审核</button>';
  };

  /* 页头操作按钮：并进「Offer 管理」时由外层页头渲染，与「面试记录」一样靠右上 */
  Approval.headActions = function () {
    var list = Approval.all();
    return '<button class="btn" id="ap-dl-all"' + (list.length ? '' : ' disabled') + '>' + U.icon('dl') + '导出本页审批表</button>';
  };
  Approval.bindHead = function (root) {
    var dl = (root || document).querySelector('#ap-dl-all');
    if (dl) dl.addEventListener('click', function () { Approval.download(Approval.all()); });
  };

  /* ---------------- 录用审核页 ---------------- */
  Approval.page = function (mount, hideHead) {
    /* 并进「Offer 管理」时由外层出页头；容器上记一下，内部重绘（审批标记后）也照旧不出页头 */
    if (hideHead === undefined && mount && mount.dataset) hideHead = mount.dataset.hideHead === '1';
    if (mount && mount.dataset) mount.dataset.hideHead = hideHead ? '1' : '';
    var list = Approval.all();
    var pending = list.filter(function (a) { return !a.status || a.status === '待审批'; });
    var passed = list.filter(function (a) { return a.status === '已通过'; });
    var rejected = list.filter(function (a) { return a.status === '已驳回'; });

    /* 两轮全通过但还没生成审批单的：直接在这里补发起，不用回简历池翻 */
    var rounds = S.get().rounds || [];
    var has = {};
    list.forEach(function (a) { has[a.candidateId] = 1; });
    var byCand = {};
    rounds.forEach(function (r) { (byCand[r.candidateId] = byCand[r.candidateId] || []).push(r); });
    var todo = [];
    Object.keys(byCand).forEach(function (cid) {
      if (has[cid]) return;
      if (!global.Flow) return;
      if (global.Flow.state(byCand[cid]).pending !== 'passed') return;
      var c = S.candidateById(cid);
      if (c) todo.push(c);
    });

    var dlBtn = Approval.headActions();
    var html = (hideHead
      ? ''
      : '<div class="page-head"><div><h2>录用审批</h2>'
        + '<p>两轮面试通过后生成拟录用人员审批表，走线下/OA 签字；系统内只做状态标记</p></div>'
        + '<div class="flex">' + dlBtn + '</div></div>')
      + '<div class="grid k4 mb16">'
      + kpi('待审批', pending.length, '已生成，等 OA 结论')
      + kpi('审批已通过', passed.length, passed.length ? '可生成录用通知书' : '暂无')
      + kpi('已驳回', rejected.length, '已回简历池')
      + kpi('待发起', todo.length, '两轮全通过，未生成审批表')
      + '</div>';

    if (todo.length) {
      html += '<div class="card mb16"><div class="card-h"><h3>待发起录用审核</h3><span class="hint">' + todo.length + ' 人</span></div>'
        + '<div class="card-b tight"><table class="tb"><thead><tr><th>候选人</th><th>岗位</th><th>部门/团队</th><th>二面通过</th><th></th></tr></thead><tbody>'
        + todo.map(function (c) {
          return '<tr><td><b>' + e(c.name || '—') + '</b></td>'
            + '<td class="sub">' + e(c.jobTitle || '—') + '</td>'
            + '<td class="sub">' + e(Approval.deptTeamOf(c) || '—') + '</td>'
            + '<td class="sub">' + S.fmtDate(c.updatedAt || c.createdAt) + '</td>'
            + '<td><button class="btn sm primary" data-ap-open="' + c.id + '">进入录用审核</button></td></tr>';
        }).join('') + '</tbody></table></div></div>';
    }

    html += '<div class="card"><div class="card-h"><h3>审批单</h3><span class="hint">' + list.length + ' 张</span></div>';
    if (!list.length) {
      html += '<div class="empty">' + U.icon('empty') + '<p>还没有拟录用人员审批表</p>'
        + '<div class="sub">两轮面试全部通过后，在候选人详情或面试流程页点「进入录用审核」生成</div></div>';
    } else {
      html += '<div class="card-b tight"><table class="tb"><thead><tr>'
        + '<th>候选人</th><th>岗位</th><th>部门/团队</th><th class="num">待遇</th><th>状态</th><th>制表</th><th>系统标记</th><th></th>'
        + '</tr></thead><tbody>'
        + list.map(function (a) {
          var tag = a.status === '已通过' ? 'ok' : a.status === '已驳回' ? 'danger' : 'warn';
          return '<tr>'
            + '<td><b>' + e(a.candidateName || '—') + '</b></td>'
            + '<td class="sub">' + e(a.jobTitle || '—') + '</td>'
            + '<td class="sub">' + e(a.deptTeam || '—') + '</td>'
            + '<td class="num mono sub">' + (a.baseSalary == null ? '—' : a.baseSalary) + '</td>'
            + '<td><span class="tag ' + tag + '">' + e(a.status || '待审批') + '</span>'
            + (a.psychoZone === '风险区' ? ' <span class="tag danger">风险区</span>' : '') + '</td>'
            + '<td class="sub">' + S.fmtDate(a.createdAt) + '</td>'
            + '<td class="sub">' + (a.decidedAt ? S.fmtDate(a.decidedAt) : '—') + '</td>'
            + '<td style="white-space:nowrap"><div class="flex" style="gap:6px">'
            + '<button class="btn sm" data-ap-view="' + a.id + '">查看</button>'
            + '<button class="btn sm" data-ap-dl="' + a.id + '">下载</button>'
            + '<button class="btn sm" data-ap-print="' + a.id + '">打印</button>'
            + (isHR() && a.status !== '已通过' ? '<button class="btn sm ok" data-ap-pass="' + a.id + '">通过</button>' : '')
            + (isHR() && a.status !== '已驳回' ? '<button class="btn sm danger" data-ap-reject="' + a.id + '">驳回</button>' : '')
            + (isHR() ? '<button class="btn sm" data-ap-edit="' + a.candidateId + '">编辑</button>' : '')
            + '<button class="btn sm" data-go="#/hr/candidates/' + e(a.candidateId) + '">候选人</button>'
            + '</div></td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    html += '</div>';

    mount.innerHTML = html;

    mount.querySelectorAll('[data-go]').forEach(function (b) {
      b.addEventListener('click', function () { global.App.go(b.getAttribute('data-go')); });
    });
    var dl = mount.querySelector('#ap-dl-all');
    if (dl) dl.addEventListener('click', function () { Approval.download(Approval.all()); });
    Approval.bindActions(mount, function () { Approval.page(mount); });
    /* 并进「Offer 管理」时，操作按钮在页头那个位置，重绘后要同步一遍 */
    if (hideHead && global.HR && global.HR.refreshOffersHead) global.HR.refreshOffersHead();
  };

  function kpi(lab, val, foot) {
    return '<div class="kpi"><div class="lab">' + lab + '</div><div class="val">' + val + '<small>人</small></div>'
      + '<div class="foot">' + foot + '</div></div>';
  }
})(window);
