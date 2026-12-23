/* HR 工作台视图（第一段：总览、招聘岗位） */
(function (global) {
  'use strict';
  var S = global.Store, U = global.UI;
  var HR = global.HR = global.HR || {};

  function e(s) { return S.esc(s); }

  var STATUS_CLS = { '待作答': 'warn', '已提交': '', '已评价': 'ok' };

  function statusTag(s) {
    return '<span class="tag ' + (STATUS_CLS[s] || 'gray') + '">' + e(s) + '</span>';
  }

  function scoreCell(ses) {
    if (ses.evaluation) {
      var sc = S.finalScore(ses);
      var b = global.Evaluator.band(sc);
      var revised = ses.reviewScore !== null && ses.reviewScore !== undefined && String(ses.reviewScore).trim() !== '';
      return '<span class="b mono" style="color:' + (b.cls === 'ok' ? '#2e7d5b' : b.cls === 'warn' ? '#b7791f' : '#b3261e') + '">' + sc + '</span>'
        + '<span class="sub"> / ' + b.label + '</span>'
        + (revised ? ' <span class="tag gray">已复核</span>' : '');
    }
    return '<span class="sub">待评价</span>';
  }

  function codeChip(code) {
    return '<span class="mono" style="letter-spacing:1.5px;font-weight:600;color:#1B3A6B">' + e(code) + '</span>';
  }

  function emptyBox(title, sub, actionHtml) {
    return '<div class="empty">' + U.icon('empty') + '<p>' + e(title) + '</p>'
      + (sub ? '<div class="sub">' + e(sub) + '</div>' : '')
      + (actionHtml ? '<div class="mt16">' + actionHtml + '</div>' : '') + '</div>';
  }

  /* 总览（招聘看板）由 analytics.js 提供 */

  /* ---------------- 招聘岗位 ---------------- */
  var jobsMenuBound = false;   /* 岗位页下拉的空白处收起监听只挂一次 */
  /* 岗位列表筛选：模式（全部 / 收过简历 / 还没人投）+ 部门 + 学历 + 关键词 */
  var jobFlt = { mode: 'all', dept: '', edu: '', kw: '' };

  /* 筛选谓词：页面与单测共用一份，避免两处口径分叉 */
  function jobMatch(j, flt, candN) {
    flt = flt || {};
    var n = (candN || {})[j.id] || 0;
    if (flt.mode === 'has' && !n) return false;
    if (flt.mode === 'none' && n) return false;
    if (flt.dept && (j.dept || '') !== flt.dept) return false;
    if (flt.edu && (j.edu || '') !== flt.edu) return false;
    var kw = String(flt.kw || '').trim().toLowerCase();
    if (!kw) return true;
    return [j.title, j.dept, j.team, j.ownerName, j.publisher, j.major, (j.skills || []).join(' ')]
      .join(' ').toLowerCase().indexOf(kw) !== -1;
  }
  HR._jobMatch = jobMatch;

  /* 岗位表单「项目团队」的候选：已有岗位用过的团队名 + 当前账号绑定的团队，
     保证 HR 填的团队名与团队负责人账号的绑定值能对上（applyTeam 按字符串精确匹配）。 */
  function teamOptions(cur) {
    var seen = {}, out = [];
    function push(v) {
      var t = String(v || '').trim();
      if (!t || seen[t]) return;
      seen[t] = 1; out.push(t);
    }
    push(cur);
    var au = (global.AppAuth && global.AppAuth.current) ? global.AppAuth.current() : null;
    if (au && au.team) push(au.team);
    ((S.get() || {}).jobs || []).forEach(function (j) { push(j.team); });
    return out.map(function (t) { return '<option value="' + e(t) + '"></option>'; }).join('');
  }

  HR.jobs = function (mount) {
    var st = S.get();
    var all = st.jobs || [];
    /* 全账号共享同一个岗位池，所有登录账号都可发布/编辑岗位（jobs.edit 已对所有角色放开） */
    var canEdit = !!(global.AppAuth && global.AppAuth.can && global.AppAuth.can('jobs.edit'));
    var canPoster = !!(global.AppAuth && global.AppAuth.can && global.AppAuth.can('poster'));
    var au = (global.AppAuth && global.AppAuth.current) ? global.AppAuth.current() : null;

    /* 每个岗位收了多少简历：既做「收过简历 / 还没人投」，也做行内计数 */
    var candN = {};
    (st.candidates || []).forEach(function (c) { if (c.jobId) candN[c.jobId] = (candN[c.jobId] || 0) + 1; });
    /* 岗位路由只装最近 300 位候选人，超出时在页头标注口径 */
    var loadedCand = (st.candidates || []).length;
    var capped = ((st.agg && st.agg.total) || loadedCand) > loadedCand;

    var jobs = all.filter(function (j) { return jobMatch(j, jobFlt, candN); });

    function uniq(arr) {
      var seen = {}, out = [];
      arr.forEach(function (v) { if (v && !seen[v]) { seen[v] = 1; out.push(v); } });
      return out.sort();
    }
    var withCand = all.filter(function (j) { return candN[j.id]; }).length;
    var planN = jobs.reduce(function (a, j) { return a + (j.headcount || 0); }, 0);
    var depts = uniq(all.map(function (j) { return j.dept || ''; }));
    var edus = uniq(all.map(function (j) { return j.edu || ''; }));
    var modes = [['all', '全部', all.length], ['has', '收过简历', withCand], ['none', '还没人投', all.length - withCand]];

    var html = '<div class="page-head"><div><h2>招聘岗位</h2>'
      + '<p>技能关键词建议 3~6 个；可用 Excel 招聘计划批量导入</p></div>'
      + '<div class="flex">'
      /* 导入招聘计划提到「生成招聘简章」之前，与新建岗位并列，不再藏在折叠菜单里 */
      + (canEdit ? '<button class="btn" id="j-import">' + U.icon('upload') + '导入招聘计划</button>' : '')
      + (canPoster ? '<button class="btn" id="j-poster">' + U.icon('file') + '生成招聘简章</button>' : '')
      + (canEdit ? '<button class="btn primary" id="j-new">' + U.icon('plus') + '新建岗位</button>' : '')
      + '</div></div></div>'
      + '<div class="card"><div class="card-h"><h3>岗位需求</h3><span class="hint">显示 ' + jobs.length + ' / ' + all.length
      + ' 个 · 计划 ' + planN + ' 人' + (capped ? '　·「收到简历」按最近 ' + loadedCand + ' 位候选人统计' : '') + '</span></div>'
      + (all.length
        ? '<div class="toolbar compact">'
          + '<input type="text" id="j-kw" placeholder="搜索岗位 / 部门 / 团队 / 技能" value="' + e(jobFlt.kw) + '">'
          + '<select id="j-dept"><option value="">全部部门</option>' + depts.map(function (d) {
            return '<option' + (jobFlt.dept === d ? ' selected' : '') + '>' + e(d) + '</option>';
          }).join('') + '</select>'
          + '<select id="j-edu"><option value="">全部学历</option>' + edus.map(function (d) {
            return '<option' + (jobFlt.edu === d ? ' selected' : '') + '>' + e(d) + '</option>';
          }).join('') + '</select>'
          + '<span class="cnt">' + jobs.length + ' / ' + all.length + ' 个</span>'
          + '<div class="seg">' + modes.map(function (m) {
            return '<button class="' + (jobFlt.mode === m[0] ? 'on' : '') + '" data-jmode="' + m[0] + '">'
              + m[1] + ' ' + m[2] + '</button>';
          }).join('') + '</div>'
          + '</div>'
        : '')
      + '<div class="card-b tight">';

    if (!all.length) {
      html += emptyBox('暂无岗位', '先登记一个岗位需求，再上传简历出题');
    } else if (!jobs.length) {
      html += emptyBox('没有符合条件的岗位', '换个关键词，或把部门、学历放宽一点试试', '<button class="btn" id="j-clear">清空筛选</button>');
    } else {
      html += '<table class="tb"><thead><tr><th>岗位</th><th>部门</th><th class="num">人数</th><th>学历</th><th>经验</th><th>技能关键词</th><th class="num">收到简历</th><th></th></tr></thead><tbody>';
      jobs.forEach(function (j) {
        var pubs = (S.publishesOfJob ? S.publishesOfJob(j.id) : []);
        var pubOk = pubs.filter(function (x) { return x.status === '已完成' || x.status === '已发布'; }).length;
        var pubWait = pubs.filter(function (x) { return x.status === '等待人工'; }).length;
        var nCand = candN[j.id] || 0;
        html += '<tr>'
          + '<td><div class="b">' + e(j.title) + (j.planNo ? ' <span class="tag">2026计划</span>' : '') + '</div>'
          + '<div class="sub mono">' + e(j.id.slice(-6).toUpperCase()) + ((j.ownerName || (typeof j.owner === 'string' ? j.owner : '')) ? ' · ' + e(j.ownerName || j.owner) : '') + ' · 发布人 ' + e(j.publisher || '—') + '</div></td>'
          + '<td>' + e(j.dept || '—') + (j.team ? '<div class="sub">' + e(j.team) + '</div>' : '') + '</td>'
          + '<td class="num">' + (j.headcount || 0) + '</td>'
          + '<td>' + e(j.edu || '—') + '</td>'
          + '<td class="num">' + (j.years != null ? j.years + ' 年' : '—') + '</td>'
          + '<td>' + (j.skills || []).slice(0, 3).map(function (s) { return '<span class="tag">' + e(s) + '</span>'; }).join(' ')
          + ((j.skills || []).length > 3 ? ' <span class="sub">+' + (j.skills.length - 3) + '</span>' : '') + '</td>'
          + '<td class="num">' + (nCand ? '<b class="mono">' + nCand + '</b>' : '<span class="sub">0</span>') + '</td>'
          + '<td style="white-space:nowrap">'
          + (canEdit ? '<button class="btn sm" data-edit="' + j.id + '">编辑</button> ' : '')
          + '<button class="btn sm" data-use="' + j.id + '">发起面试</button> '
          + '<button class="btn sm primary" data-copyjob="' + j.id + '">复制发布文案</button>'
          + (canEdit ? ' <button class="btn sm danger" data-deljob="' + j.id + '">删除</button>' : '')
          + (pubs.length ? ' <span class="sub">' + (pubOk ? pubOk + '/' : '') + pubs.length + ' 平台</span>' : '')
          + (pubWait ? ' <span class="tag danger" title="需要人工处理">待人工 ' + pubWait + '</span>' : '')
          + '</td></tr>';
      });
      html += '</tbody></table>';
    }
    html += '</div></div>';

    mount.innerHTML = html;

    /* 筛选：关键词防抖（重绘后回填焦点）+ 下拉即筛 + 模式页签 */
    /* 关键词搜索：中文输入法上屏后再搜，重绘后恢复光标（详见 UI.searchInput） */
    U.searchInput(mount.querySelector('#j-kw'), 320, function (v, pos) {
      jobFlt.kw = v;
      HR.jobs(mount);
      U.setCaret(mount.querySelector('#j-kw'), pos);
    });
    var dSel = mount.querySelector('#j-dept');
    if (dSel) dSel.addEventListener('change', function (ev) { jobFlt.dept = ev.target.value; HR.jobs(mount); });
    var eSel = mount.querySelector('#j-edu');
    if (eSel) eSel.addEventListener('change', function (ev) { jobFlt.edu = ev.target.value; HR.jobs(mount); });
    mount.querySelectorAll('[data-jmode]').forEach(function (b) {
      b.addEventListener('click', function () { jobFlt.mode = b.getAttribute('data-jmode'); HR.jobs(mount); });
    });
    var clr = mount.querySelector('#j-clear');
    if (clr) clr.addEventListener('click', function () {
      jobFlt = { mode: 'all', dept: '', edu: '', kw: '' };
      HR.jobs(mount);
    });

    var newBtn = mount.querySelector('#j-new');
    if (newBtn) newBtn.addEventListener('click', function () { openJobForm(mount, ''); });
    var impBtn = mount.querySelector('#j-import');
    if (impBtn) impBtn.addEventListener('click', function () {
      if (!global.PlanImport) { U.toast('导入模块未加载，请刷新后重试', 'warn'); return; }
      global.PlanImport.open(function () { HR.jobs(mount); });
    });

    var jp = mount.querySelector('#j-poster');
    if (jp) jp.addEventListener('click', function () { global.App.go('#/hr/poster'); });
    mount.querySelectorAll('[data-edit]').forEach(function (b) {
      b.addEventListener('click', function () { openJobForm(mount, b.getAttribute('data-edit')); });
    });
    mount.querySelectorAll('[data-use]').forEach(function (b) {
      b.addEventListener('click', function () {
        global.HR.startDraft(b.getAttribute('data-use'));
        global.App.go('#/hr/new');
      });
    });

    /* 删除岗位：仅 HR（admin/hr）可见，二次确认后移除岗位本身，简历与面试记录保留 */
    mount.querySelectorAll('[data-deljob]').forEach(function (b) {
      b.addEventListener('click', function () {
        var j = S.jobById(b.getAttribute('data-deljob'));
        if (!j) return;
        var n = (S.get().candidates || []).filter(function (c) { return c.jobId === j.id; }).length;
        U.confirm({
          title: '删除招聘岗位',
          text: '确定删除「' + j.title + '」？' + (n ? '该岗位下已有 ' + n + ' 份简历，删除后简历与面试记录仍保留，但不再归属此岗位。' : '') + '删除后不可恢复。',
          okText: '删除',
          onOk: function () {
            S.removeJob(j.id);
            U.toast('已删除岗位');
            HR.jobs(mount);
          }
        });
      });
    });

    /* 发布辅助（复制文案）：入口在岗位行上，不设平台页跳转按钮 */
    mount.querySelectorAll('[data-copyjob]').forEach(function (b) {
      b.addEventListener('click', function () {
        var j = S.jobById(b.getAttribute('data-copyjob'));
        if (!j) return;
        if (!global.Platforms || !global.Platforms.openPublishAssist) {
          global.UI.toast('平台模块未加载，请刷新后重试', 'warn');
          return;
        }
        global.Platforms.openPublishAssist(mount, j);
      });
    });
  };

  /* ---------------- 岗位表单（弹窗） ---------------- */
  function jobFormHtml(job) {
    var edus = ['不限', '大专及以上', '本科及以上', '硕士及以上', '博士'];
    var eduVal = job ? job.edu : '本科及以上';
    var au = (global.AppAuth && global.AppAuth.current) ? global.AppAuth.current() : null;
    var pubVal = job ? (job.publisher || '') : (au && au.u ? au.u : '');
    return '<div class="field"><label>一句话岗位需求（AI 自动生成下面的全部内容）</label>'
      + '<div class="flex" style="gap:8px">'
      + '<input type="text" id="f-need" placeholder="如：招一个做数据平台的后端，会 Python 和向量库，3 年以上">'
      + '<button class="btn primary" id="j-gen" type="button" style="white-space:nowrap">' + U.icon('spark') + 'AI 生成</button>'
      + '</div>'
      + '<div class="tip" id="j-gen-tip">用一句话说清「招什么人、做什么、要什么技能」，生成后仍可逐项手动修改</div></div>'
      + '<div style="height:1px;background:#eef1f6;margin:2px 0 14px"></div>'
      + '<div class="field"><label>岗位名称<span class="req">*</span></label>'
      + '<input type="text" id="f-title" placeholder="如：算法工程师" value="' + (job ? e(job.title) : '') + '"></div>'
      + '<div class="row"><div class="field"><label>项目团队</label>'
      + '<input type="text" id="f-dept" placeholder="如：数据智能中心" value="' + (job ? e(job.dept) : '') + '"></div>'
      + '<div class="field"><label>招聘人数</label>'
      + '<input type="number" id="f-headcount" min="1" max="99" value="' + (job ? job.headcount : 1) + '"></div></div>'
      + '<div class="row"><div class="field"><label>学历要求</label>'
      + '<select id="f-edu">' + edus.map(function (o) {
        return '<option' + (eduVal === o ? ' selected' : '') + '>' + o + '</option>';
      }).join('') + '</select></div>'
      + '<div class="field"><label>经验要求（年）</label>'
      + '<input type="number" id="f-years" min="0" max="40" value="' + (job && job.years != null ? job.years : 3) + '"></div></div>'
      + '<div class="row"><div class="field"><label>部门/团队</label>'
      + '<input type="text" id="f-team" list="f-team-list" placeholder="如：示例项目" value="' + (job ? e(job.team || '') : '') + '">'
      + '<datalist id="f-team-list">' + teamOptions(job ? job.team : '') + '</datalist>'
      + '<div class="sub">用于岗位归属与报表统计</div></div>'
      + '<div class="field"><label>招聘类型</label>'
      + '<input type="text" id="f-hiretype" placeholder="如：社招/校招/实习" value="' + (job ? e(job.hireType || '') : '') + '"></div></div>'
      + '<div class="row"><div class="field"><label>月薪范围</label>'
      + '<input type="text" id="f-salary" placeholder="如：14K-21K" value="' + (job ? e(job.salary || '') : '') + '"></div>'
      + '<div class="field"><label>提报人</label>'
      + '<input type="text" id="f-owner" placeholder="如：孙威蔚" value="' + (job ? e(job.ownerName || (typeof job.owner === 'string' ? job.owner : '') || '') : '') + '"></div></div>'
      + '<div class="field"><label>发布人</label>'
      + '<input type="text" id="f-publisher" placeholder="默认当前登录账号" value="' + e(pubVal) + '"></div>'
      + '<div class="field"><label>专业范围</label>'
      + '<input type="text" id="f-major" placeholder="如：计算机、软件工程、人工智能等相关专业" value="' + (job ? e(job.major || '') : '') + '"></div>'
      + '<div class="field"><label>技能关键词<span class="req">*</span></label>'
      + '<input type="text" id="f-skills" placeholder="用逗号分隔，如：Python, 机器学习, 数据仓库" value="' + (job ? e((job.skills || []).join(', ')) : '') + '">'
      + '<div class="tip">用于简历条件匹配、面试题生成与专业匹配度评分</div></div>'
      + '<div class="field"><label>岗位职责 / 任职要求</label>'
      + '<textarea id="f-jd" rows="6" placeholder="粘贴岗位说明书正文，可用于补充关键词">' + (job ? e(job.jd) : '') + '</textarea></div>';
  }

  function fillJobForm(j) {
    function set(sel, v) {
      if (v == null || v === '') return;
      var el = document.querySelector('#modal-host ' + sel);
      if (el) el.value = v;
    }
    set('#f-title', j.title);
    set('#f-dept', j.dept);
    set('#f-headcount', j.headcount);
    set('#f-years', j.years);
    set('#f-skills', (j.skills || []).join(', '));
    set('#f-major', j.major);
    set('#f-hiretype', j.hireType);
    set('#f-salary', j.salary);
    set('#f-publisher', j.publisher);
    set('#f-team', j.team);
    set('#f-jd', j.jd);
    var edu = document.querySelector('#modal-host #f-edu');
    if (edu && j.edu) edu.value = j.edu;
  }

  function openJobForm(mount, jobId) {
    /* 所有登录账号均可发布/编辑岗位（全账号共享同一个岗位池） */
    if (!(global.AppAuth && global.AppAuth.can && global.AppAuth.can('jobs.edit'))) {
      U.toast('当前账号没有发布岗位的权限', 'warn');
      return;
    }
    var job = jobId ? S.jobById(jobId) : null;
    U.modal({
      title: job ? '编辑岗位' : '新建岗位',
      wide: true,
      html: jobFormHtml(job),
      okText: job ? '保存修改' : '保存岗位',
      onOk: function () { return saveJobForm(job ? job.id : '', mount); }
    });

    /* 一句话需求 → AI 生成岗位结构（固定会话，见 ai.js 的 jobGen） */
    var genBtn = document.querySelector('#modal-host #j-gen');
    if (!genBtn) return;
    genBtn.addEventListener('click', function () {
      var needEl = document.querySelector('#modal-host #f-need');
      var tipEl = document.querySelector('#modal-host #j-gen-tip');
      var need = (needEl.value || '').trim();
      if (need.length < 4) { U.toast('先用一句话说清要招什么人', 'warn'); needEl.focus(); return; }
      if (!global.AI || !global.AI.jobGen) { U.toast('AI 模块未加载，请刷新后重试', 'warn'); return; }
      if (!global.AI.available()) { U.toast('云端未连接或 AI 通道未配置，无法生成', 'warn'); return; }
      genBtn.disabled = true;
      var label = genBtn.textContent;
      genBtn.textContent = '生成中…';
      if (tipEl) tipEl.textContent = '正在按需求生成岗位名称、职责与技能要求…';
      global.AI.jobGen(need, function (txt) {
        if (tipEl) tipEl.textContent = '正在生成… 已接收 ' + String(txt || '').length + ' 字';
      }).then(function (j) {
        fillJobForm(j);
        var sid = global.AI.jobGenSid ? global.AI.jobGenSid() : '';
        if (tipEl) {
          tipEl.textContent = '已生成：' + (j.title || '') + '　·　' + (j.skills || []).length + ' 个技能关键词'
            + (sid ? '　·　会话 ' + sid.slice(0, 8) : '');
        }
        U.toast('已按需求生成岗位信息，请核对后保存', 'ok');
      }).catch(function (err) {
        if (tipEl) tipEl.textContent = '生成失败，可再点一次「AI 生成」，或直接手动填写';
        U.toast((err && err.message) || '生成失败', 'warn');
      }).then(function () {
        genBtn.disabled = false;
        genBtn.textContent = label;
      });
    });
  }

  function saveJobForm(id, mount) {
    function q(sel) { return document.querySelector('#modal-host ' + sel); }
    var skills = (q('#f-skills').value || '').split(/[,，;；、\n]/)
      .map(function (x) { return x.trim(); }).filter(Boolean);
    var f = {
      title: (q('#f-title').value || '').trim(),
      dept: (q('#f-dept').value || '').trim(),
      headcount: parseInt(q('#f-headcount').value, 10) || 1,
      edu: q('#f-edu').value,
      years: parseInt(q('#f-years').value, 10) || 0,
      skills: skills,
      jd: (q('#f-jd').value || '').trim(),
      team: (q('#f-team').value || '').trim(),
      hireType: (q('#f-hiretype').value || '').trim(),
      salary: (q('#f-salary').value || '').trim(),
      ownerName: (q('#f-owner').value || '').trim(),
      publisher: (q('#f-publisher') ? (q('#f-publisher').value || '').trim() : ''),
      major: (q('#f-major').value || '').trim()
    };
    if (!f.publisher) {
      var au = (global.AppAuth && global.AppAuth.current) ? global.AppAuth.current() : null;
      f.publisher = au && au.u ? au.u : '';
    }
    if (!f.title) { U.toast('请填写岗位名称'); q('#f-title').focus(); return false; }
    if (!f.skills.length && f.jd) f.skills = global.Resume.extractSkills(f.jd).slice(0, 8);
    if (!f.skills.length) { U.toast('请至少填写一个技能关键词'); q('#f-skills').focus(); return false; }
    if (id) { S.updateJob(id, f); U.toast('岗位已更新', 'ok'); }
    else { S.addJob(f); U.toast('岗位已保存', 'ok'); }
    HR.jobs(mount);
    return true;
  }

  /* ---------------- 新建面试向导 ---------------- */
  var draft = null;

  HR.startDraft = function (jobId) {
    draft = {
      step: 1, jobId: jobId || null, count: 8, candidateId: null,
      resumeText: '', parsed: null, fileName: '', busy: false, warning: '',
      name: '', years: '', edu: '', skills: '', projects: '',
      questions: [], code: null, sessionId: null
    };
  };

  /* 从简历库某位候选人直接发起面试 */
  HR.startDraftForCandidate = function (candId) {
    var c = S.candidateById(candId);
    if (!c) { HR.startDraft(null); return; }
    HR.startDraft(c.jobId);
    draft.candidateId = c.id;
    draft.resumeText = c.resumeText || '';
    draft.fileName = c.fileName || '';
    draft.name = c.name || '';
    draft.edu = c.edu || '';
    draft.years = c.years == null ? '' : String(c.years);
    draft.skills = (c.skills || []).slice();
    draft.projects = (c.projects || []).slice();
    draft.step = 2;
  };

  function ensureDraft() {
    if (!draft) HR.startDraft(null);
    if (!draft.jobId) {
      var jobs = S.get().jobs;
      if (jobs.length) draft.jobId = jobs[0].id;
    }
    return draft;
  }

  function stepBar(step) {
    var names = ['选择岗位', '录入简历', '确认题目', '生成面试码'];
    var h = '<div class="steps">';
    names.forEach(function (n, i) {
      var idx = i + 1;
      var cls = step === idx ? 'on' : (step > idx ? 'done' : '');
      h += '<div class="step ' + cls + '"><span class="n">' + (step > idx ? '✓' : idx) + '</span>' + n + '</div>';
      if (idx < names.length) h += '<span class="bar"></span>';
    });
    return h + '</div>';
  }

  HR.newSession = function (mount) {
    var d = ensureDraft();
    if (d.code) { renderDone(mount, d); return; }

    mount.innerHTML = '<div class="page-head"><div><h2>新建面试</h2>'
      + '</div></div>'
      + stepBar(d.step)
      + '<div class="card"><div class="card-b" id="step-body"></div></div>';

    var body = mount.querySelector('#step-body');
    if (d.step === 1) renderStep1(body, mount, d);
    else if (d.step === 2) renderStep2(body, mount, d);
    else renderStep3(body, mount, d);
  };

  function renderStep1(body, mount, d) {
    var jobs = S.get().jobs;
    if (!jobs.length) {
      body.innerHTML = '<div class="empty">' + U.icon('empty') + '<p>还没有岗位需求</p>'
        + '<div class="sub">登记岗位后才能按需求生成面试题</div>'
        + '<div class="mt16"><button class="btn primary" data-go="#/hr/jobs">去登记岗位</button></div></div>';
      body.addEventListener('click', function (ev) {
        var t = ev.target.closest('[data-go]');
        if (t) global.App.go(t.getAttribute('data-go'));
      });
      return;
    }

    body.innerHTML = '<h3 class="mb12" style="font-size:14px">1. 选择本次面试的岗位</h3>'
      + jobs.map(function (j) {
        var on = d.jobId === j.id;
        return '<label class="q-item" style="display:block;cursor:pointer;' + (on ? 'border-color:#1B3A6B;background:#f6f9fe' : '') + '" data-dim="' + e(j.title) + '">'
          + '<div class="flex" style="gap:10px;align-items:flex-start">'
          + '<input type="radio" name="jobpick" value="' + j.id + '"' + (on ? ' checked' : '') + ' style="width:auto;height:auto;margin-top:4px">'
          + '<div style="flex:1"><div class="flex between"><div class="b" style="font-size:14px">' + e(j.title) + '</div>'
          + '<span class="sub mono">' + e(j.dept || '') + '</span></div>'
          + '<div class="mt8">' + (j.skills || []).map(function (s) { return '<span class="tag">' + e(s) + '</span>'; }).join(' ') + '</div>'
          + '<div class="sub mt8">' + e(j.edu || '学历不限') + ' · ' + (j.years != null ? j.years + ' 年经验' : '经验不限') + ' · 招聘 ' + (j.headcount || 1) + ' 人</div>'
          + '</div></div></label>';
      }).join('')
      + '<hr class="sep">'
      + candPicker(d)
      + '<hr class="sep">'
      + '<div class="row"><div class="field"><label>本次生成题目数量</label>'
      + '<select id="f-count">' + [5, 6, 7, 8, 9, 10].map(function (n) {
        return '<option value="' + n + '"' + (d.count === n ? ' selected' : '') + '>' + n + ' 题' + (n === 8 ? '（推荐）' : '') + '</option>';
      }).join('') + '</select></div>'
      + '<div class="field"><label>覆盖维度</label><input type="text" value="求职动机 / 专业能力 / 项目经历 / 问题解决 / 协作沟通 / 稳定性与规划" disabled></div></div>'
      + '<div class="flex mt12" style="justify-content:flex-end"><button class="btn primary" id="n-next">下一步：录入简历' + U.icon('arrow') + '</button></div>';

    body.querySelectorAll('input[name=jobpick]').forEach(function (r) {
      r.addEventListener('change', function () { d.jobId = r.value; renderStep1(body, mount, d); });
    });
    body.querySelector('#f-count').addEventListener('change', function (ev) { d.count = parseInt(ev.target.value, 10) || 8; });
    var pick = body.querySelector('#f-cand');
    if (pick) {
      pick.addEventListener('change', function () {
        var c = S.candidateById(pick.value);
        if (!c) {
          d.candidateId = null;
        } else {
          d.candidateId = c.id;
          d.resumeText = c.resumeText || '';
          d.fileName = c.fileName || '';
          d.parsed = null;
          d.name = c.name || '';
          d.edu = c.edu || '';
          d.years = c.years == null ? '' : String(c.years);
          d.skills = (c.skills || []).slice();
          d.projects = (c.projects || []).slice();
        }
        renderStep1(body, mount, d);
      });
    }
    var unlink = body.querySelector('#f-unlink');
    if (unlink) unlink.addEventListener('click', function () {
      d.candidateId = null; d.resumeText = ''; d.parsed = null; d.fileName = '';
      renderStep1(body, mount, d);
    });
    body.querySelector('#n-next').addEventListener('click', function () {
      if (!d.jobId) { U.toast('请先选择岗位'); return; }
      d.step = 2; HR.newSession(mount);
    });
  }

  /* 简历库候选人选择器 */
  function candPicker(d) {
    var list = S.get().candidates.filter(function (c) {
      return c.jobId === d.jobId && c.stage !== '已淘汰' && c.stage !== '已入职';
    });
    var cur = d.candidateId ? S.candidateById(d.candidateId) : null;
    var h = '<h3 class="mb12" style="font-size:14px">从简历库选择候选人<span class="sub" style="font-weight:400;margin-left:8px">可选，选择后自动带入简历，面试记录将归档到该候选人</span></h3>';
    if (!list.length) {
      h += '<div class="notice info">' + U.icon('info') + '<div>该岗位简历库暂无在流程中的候选人，可直接在下一步上传或粘贴简历；'
        + '也可以先到 <a href="#/hr/candidates">简历池</a> 批量录入。</div></div>';
      return h;
    }
    h += '<div class="flex" style="gap:10px;flex-wrap:wrap;align-items:center">'
      + '<select id="f-cand" style="flex:1;min-width:260px"><option value="">不关联简历库（直接录入新简历）</option>'
      + list.map(function (c) {
        return '<option value="' + c.id + '"' + (d.candidateId === c.id ? ' selected' : '') + '>'
          + e(c.name) + ' · ' + e(c.channel) + ' · ' + e(c.stage)
          + (c.years != null ? ' · ' + c.years + ' 年' : '') + '</option>';
      }).join('') + '</select>';
    if (cur) {
      h += '<span class="tag ok">已关联 ' + e(cur.name) + '</span>'
        + '<button class="btn sm" id="f-unlink">解除关联</button>';
    }
    h += '</div>';
    if (cur) {
      h += '<div class="notice ok mt12">' + U.icon('check') + '<div>简历已带入下一步，可直接生成面试题；'
        + '面试创建后，该候选人阶段将推进到「待一面」，作答与评价会显示在候选人详情页。</div></div>';
    }
    return h;
  }

  function renderStep2(body, mount, d) {
    var job = S.jobById(d.jobId) || {};
    var p = d.parsed;

    body.innerHTML = '<div class="flex between mb12" style="align-items:flex-start"><div>'
      + '<h3 style="font-size:14px">2. 录入候选人简历</h3>'
      + '<div class="sub mt4">应聘岗位 <b>' + e(job.title || '—') + '</b>'
      + (job.skills && job.skills.length ? '　·　' + e(job.skills.slice(0, 4).join(' / ')) : '') + '</div>'
      + (d.candidateId ? '<div class="mt8"><span class="tag ok">简历库候选人 ' + e((S.candidateById(d.candidateId) || {}).name || '') + '</span></div>' : '')
      + '</div></div>'

      + '<div class="uploader" id="drop-zone">'
      + '<div class="up-ico">' + U.icon('upload') + '</div>'
      + '<div class="up-body"><div class="up-t">拖拽简历到此处，或点击选择文件</div>'
      + '<div class="up-s">支持 PDF、Word（.docx）、TXT、Markdown，单份不超过 10MB</div></div>'
      + '<button class="btn sm" type="button" id="up-pick">选择文件</button>'
      + '<input type="file" id="f-file" accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" style="display:none">'
      + '</div>'
      + '<div id="file-chip">' + (d.fileName ? '<div class="file-chip">' + U.icon('file') + '<span class="nm">' + e(d.fileName) + '</span><span class="x" id="f-clear">移除</span></div>' : '') + '</div>'
      + '<div id="parse-progress"></div>'

      + '<div class="or-line"><span>或直接粘贴简历文本</span></div>'
      + '<div class="flex between mb8"><label style="font-size:12.5px;font-weight:600;color:#3d4a5c">简历正文</label>'
      + '<span class="sub" id="char-count">' + (d.resumeText ? d.resumeText.replace(/\s/g, '').length : 0) + ' 字</span></div>'
      + '<textarea id="f-resume" placeholder="粘贴简历全文，例如教育背景、工作经历、项目经历、技能清单……" style="min-height:150px">' + e(d.resumeText) + '</textarea>'
      + '<div class="flex mt12" style="gap:10px;align-items:center"><button class="btn" id="n-parse">' + U.icon('file') + '解析简历</button>'
      + '<span class="sub" id="parse-status">' + (d.busy ? '正在解析…' : '') + '</span></div>'
      + (d.warning ? '<div class="notice warn mt12">' + U.icon('warn') + '<div>' + e(d.warning) + '</div></div>' : '')
      + '<div id="parsed-box">' + (p ? parsedBox(p, job) : '') + '</div>'

      + '<hr class="sep">'
      + '<div class="flex between"><button class="btn" id="n-back">上一步</button>'
      + '<button class="btn primary" id="n-next">生成面试题' + U.icon('arrow') + '</button></div>';

    var ta = body.querySelector('#f-resume');
    var cc = body.querySelector('#char-count');
    ta.addEventListener('input', function () {
      d.resumeText = ta.value;
      cc.textContent = ta.value.replace(/\s/g, '').length + ' 字';
    });

    var fileInput = body.querySelector('#f-file');
    var zone = body.querySelector('#drop-zone');
    zone.addEventListener('click', function () { fileInput.click(); });
    body.querySelector('#up-pick').addEventListener('click', function (ev) {
      ev.stopPropagation();
      fileInput.click();
    });
    var clearBtn = body.querySelector('#f-clear');
    if (clearBtn) clearBtn.addEventListener('click', function () {
      d.fileName = ''; d.warning = '';
      HR.newSession(mount);
    });
    ['dragenter', 'dragover'].forEach(function (k) {
      zone.addEventListener(k, function (ev) { ev.preventDefault(); zone.classList.add('drag'); });
    });
    ['dragleave', 'drop'].forEach(function (k) {
      zone.addEventListener(k, function (ev) { ev.preventDefault(); zone.classList.remove('drag'); });
    });
    zone.addEventListener('drop', function (ev) {
      var f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
      if (f) handleFile(f);
    });
    fileInput.addEventListener('change', function () {
      if (fileInput.files && fileInput.files[0]) handleFile(fileInput.files[0]);
    });

    function handleFile(f) {
      if (f.size > 10 * 1024 * 1024) { U.toast('文件超过 10MB，请压缩后再试', 'err'); return; }
      d.busy = true; d.fileName = f.name; d.warning = '';
      var status = body.querySelector('#parse-status');
      if (status) status.textContent = '正在读取并解析 ' + f.name + '…';
      var holder = body.querySelector('#parse-progress');
      if (holder) holder.innerHTML = '<div class="parse-bar"><i id="pb"></i></div>';
      global.PdfText.extractFile(f, function (pct) {
        var bar = body.querySelector('#pb');
        if (bar) bar.style.width = Math.max(4, pct) + '%';
        if (status) status.textContent = '正在解析 ' + f.name + '（' + pct + '%）';
      }).then(function (r) {
        d.busy = false;
        d.resumeText = r.text || '';
        d.warning = r.warning || '';
        if (!d.resumeText) {
          d.warning = '未读取到文字内容，请检查文件或改为粘贴文本。';
          HR.newSession(mount);
          return;
        }
        d.parsed = global.Resume.parse(d.resumeText);
        applyParsed(d);
        U.toast('简历已解析', 'ok');
        HR.newSession(mount);
      }).catch(function (err) {
        d.busy = false;
        U.toast(err.message || '解析失败', 'err');
        if (status) status.textContent = '';
      });
    }

    body.querySelector('#n-parse').addEventListener('click', function () {
      if (ta.value.replace(/\s/g, '').length < 10) { U.toast('请先粘贴简历内容'); return; }
      d.resumeText = ta.value;
      d.parsed = global.Resume.parse(d.resumeText);
      applyParsed(d);
      HR.newSession(mount);
      U.toast('简历已解析', 'ok');
    });

    body.querySelector('#n-back').addEventListener('click', function () { d.step = 1; HR.newSession(mount); });

    body.querySelector('#n-next').addEventListener('click', function () {
      d.resumeText = ta.value;
      if (d.resumeText.replace(/\s/g, '').length < 20) { U.toast('请先上传或粘贴简历内容'); return; }
      if (!d.parsed) { d.parsed = global.Resume.parse(d.resumeText); applyParsed(d); }
      syncParsedFromForm(body, d);
      generateQuestions(d);
      d.step = 3;
      HR.newSession(mount);
    });

    var pb = body.querySelector('#parsed-box');
    if (pb) {
      pb.addEventListener('input', function (ev) {
        var f = ev.target.getAttribute('data-f');
        if (!f) return;
        if (f === 'skills' || f === 'projects') {
          d[f] = ev.target.value.split(/[,，;；、\n]/).map(function (x) { return x.trim(); }).filter(Boolean);
        } else {
          d[f] = ev.target.value;
        }
      });
    }
  }

  function applyParsed(d) {
    var p = d.parsed || {};
    d.name = p.name || '';
    d.phone = p.phone || '';
    d.email = p.email || '';
    d.city = p.city || '';
    d.title = p.title || '';
    d.edu = p.edu || '';
    d.years = p.years == null ? '' : String(p.years);
    d.skills = (p.skills || []).slice(0, 12);
    d.projects = (p.projects || []).slice(0, 4);
  }

  function syncParsedFromForm(body, d) {
    var nm = body.querySelector('[data-f=name]'), yrs = body.querySelector('[data-f=years]'),
      edu = body.querySelector('[data-f=edu]'), sk = body.querySelector('[data-f=skills]'),
      pj = body.querySelector('[data-f=projects]'), ph = body.querySelector('[data-f=phone]'),
      em = body.querySelector('[data-f=email]'), ct = body.querySelector('[data-f=city]'),
      ti = body.querySelector('[data-f=title]');
    if (nm) d.name = nm.value.trim();
    if (yrs) d.years = yrs.value.trim();
    if (edu) d.edu = edu.value.trim();
    if (ph) d.phone = ph.value.trim();
    if (em) d.email = em.value.trim();
    if (ct) d.city = ct.value.trim();
    if (ti) d.title = ti.value.trim();
    if (sk) d.skills = sk.value.split(/[,，;；、\n]/).map(function (x) { return x.trim(); }).filter(Boolean);
    if (pj) d.projects = pj.value.split(/[,，;；、\n]/).map(function (x) { return x.trim(); }).filter(Boolean);
  }

  function parsedBox(p, job) {
    var m = global.Resume.match(p.skills, job.skills || []);
    var rateCls = m.rate >= 70 ? 'ok' : m.rate >= 40 ? 'warn' : 'danger';
    return '<div class="parse-card">'
      + '<div class="pc-head">'
      + '<div class="pc-title">' + U.icon('file') + '<span>解析结果</span><em>各项可直接修改</em></div>'
      + '<div class="pc-rate"><b>' + m.rate + '%</b><span class="tag ' + rateCls + '">岗位命中</span></div>'
      + '</div>'
      + '<div class="pc-body">'
      + '<div class="row"><div class="field"><label>姓名 / 代号</label><input type="text" data-f="name" value="' + e(p.name || '') + '" placeholder="如：C-0101"></div>'
      + '<div class="field"><label>手机号</label><input type="text" data-f="phone" value="' + e(p.phone || '') + '" placeholder="如：13800000000"></div></div>'
      + '<div class="row"><div class="field"><label>邮箱</label><input type="text" data-f="email" value="' + e(p.email || '') + '" placeholder="如：name@example.com"></div>'
      + '<div class="field"><label>城市</label><input type="text" data-f="city" value="' + e(p.city || '') + '" placeholder="如：北京"></div></div>'
      + '<div class="row"><div class="field"><label>学历</label><input type="text" data-f="edu" value="' + e(p.edu || '') + '" placeholder="如：硕士"></div>'
      + '<div class="field"><label>工作年限</label><input type="text" data-f="years" value="' + e(p.years == null ? '' : p.years) + '" placeholder="如：4"></div></div>'
      + '<div class="row"><div class="field"><label>学校 / 专业</label><input type="text" value="' + e((p.school || '') + (p.major ? ' · ' + p.major : '')) + '" disabled></div>'
      + '<div class="field"><label>当前职位</label><input type="text" data-f="title" value="' + e(p.title || '') + '" placeholder="如：算法工程师"></div></div>'
      + '<div class="field"><label>识别到的技能</label><input type="text" data-f="skills" value="' + e((p.skills || []).join('、')) + '"></div>'
      + '<div class="field" style="margin-bottom:10px"><label>识别到的项目</label><input type="text" data-f="projects" value="' + e((p.projects || []).join('、')) + '" placeholder="如：用户行为预测模型、实时特征平台"></div>'
      + (((p.certs && p.certs.length) || p.salary || p.age)
        ? '<div class="pc-match" style="margin-bottom:10px"><span class="pc-lab">证书 / 语言</span>'
        + ((p.certs && p.certs.length) ? p.certs.map(function (s) { return '<span class="tag gray">' + e(s) + '</span>'; }).join('') : '<span class="sub">无</span>')
        + (p.age ? '<span class="pc-lab" style="margin-left:8px">年龄</span><span class="sub">' + p.age + ' 岁</span>' : '')
        + (p.salary ? '<span class="pc-lab" style="margin-left:8px">期望薪资</span><span class="sub">' + e(p.salary) + '</span>' : '')
        + '</div>' : '')
      + '<div class="pc-match"><span class="pc-lab">岗位命中</span>'
      + (m.hit.length ? m.hit.map(function (s) { return '<span class="tag ok">' + e(s) + '</span>'; }).join('') : '<span class="sub">暂无</span>')
      + '<span class="pc-lab" style="margin-left:8px">待确认</span>'
      + (m.miss.length ? m.miss.map(function (s) { return '<span class="tag gray">' + e(s) + '</span>'; }).join('') : '<span class="sub">无</span>')
      + '</div></div></div>';
  }

  function generateQuestions(d) {
    var job = S.jobById(d.jobId) || { title: '该岗位', skills: [] };
    d.questions = global.QuestionBank.build(job, {
      skills: d.skills, projects: d.projects, years: d.years, edu: d.edu
    }, d.count);
  }

  function renderStep3(body, mount, d) {
    var dims = global.QuestionBank.DIMS;

    body.innerHTML = '<div class="flex between mb12"><div><h3 style="font-size:14px">3. 确认面试题</h3>'
      + '<div class="sub mt8">共 ' + d.questions.length + ' 题，可修改措辞、调整维度或删除；题目将逐题展示给候选人</div></div>'
      + '<div class="flex"><select id="f-count" style="width:auto">' + [5, 6, 7, 8, 9, 10].map(function (n) {
        return '<option value="' + n + '"' + (d.count === n ? ' selected' : '') + '>' + n + ' 题</option>';
      }).join('') + '</select><button class="btn sm" id="n-regen">重新生成</button></div></div>'
      + '<div id="qlist"></div>'
      + '<button class="btn block mt8" id="n-add">' + U.icon('plus') + '添加自定义题目</button>'
      + '<hr class="sep">'
      + '<div class="flex between"><button class="btn" id="n-back">上一步</button>'
      + '<button class="btn primary" id="n-create">生成面试码' + U.icon('arrow') + '</button></div>';

    function paintQuestions() {
      var host = body.querySelector('#qlist');
      host.innerHTML = d.questions.map(function (q, i) {
        return '<div class="q-item" data-dim="' + e(q.dim) + '" data-qi="' + i + '">'
          + '<div class="qh"><span class="idx">' + (i + 1) + '</span>'
          + '<div style="flex:1"><textarea data-role="qtext" placeholder="输入题目内容">' + e(q.text) + '</textarea></div></div>'
          + '<div class="qfoot"><div class="flex"><select data-role="qdim" style="width:auto;height:26px;font-size:12px;padding:0 6px">'
          + dims.map(function (x) { return '<option' + (x === q.dim ? ' selected' : '') + '>' + x + '</option>'; }).join('')
          + '</select><span class="sub">' + e(q.hint || '') + '</span></div>'
          + '<button class="btn ghost sm" data-role="qdel" style="color:#b3261e">删除</button></div>'
          + '</div>';
      }).join('');
    }
    paintQuestions();

    body.querySelector('#qlist').addEventListener('input', function (ev) {
      var wrap = ev.target.closest('.q-item');
      if (!wrap) return;
      var i = parseInt(wrap.getAttribute('data-qi'), 10);
      if (ev.target.getAttribute('data-role') === 'qtext') d.questions[i].text = ev.target.value;
    });
    body.querySelector('#qlist').addEventListener('change', function (ev) {
      var wrap = ev.target.closest('.q-item');
      if (!wrap) return;
      var i = parseInt(wrap.getAttribute('data-qi'), 10);
      if (ev.target.getAttribute('data-role') === 'qdim') {
        d.questions[i].dim = ev.target.value;
        d.questions[i].hint = global.QuestionBank.hintFor(ev.target.value);
        paintQuestions();
      }
    });
    body.querySelector('#qlist').addEventListener('click', function (ev) {
      var del = ev.target.closest('[data-role=qdel]');
      if (!del) return;
      var wrap = del.closest('.q-item');
      var i = parseInt(wrap.getAttribute('data-qi'), 10);
      if (d.questions.length <= 3) { U.toast('至少保留 3 道题'); return; }
      d.questions.splice(i, 1);
      paintQuestions();
    });

    body.querySelector('#n-add').addEventListener('click', function () {
      if (d.questions.length >= 15) { U.toast('最多 15 道题'); return; }
      d.questions.push(global.QuestionBank.blankQuestion(d.questions.length));
      paintQuestions();
    });

    body.querySelector('#f-count').addEventListener('change', function (ev) { d.count = parseInt(ev.target.value, 10) || 8; });

    body.querySelector('#n-regen').addEventListener('click', function () {
      U.confirm({
        title: '重新生成题目',
        text: '将用岗位需求与简历信息重新生成题目，当前已编辑的题目会被替换。',
        okText: '重新生成',
        onOk: function () { generateQuestions(d); paintQuestions(); U.toast('已重新生成', 'ok'); }
      });
    });

    body.querySelector('#n-back').addEventListener('click', function () { d.step = 2; HR.newSession(mount); });

    body.querySelector('#n-create').addEventListener('click', function () {
      var bad = d.questions.filter(function (q) { return !q.text.trim(); });
      if (bad.length) { U.toast('还有 ' + bad.length + ' 道题为空，请填写或删除'); return; }
      var job2 = S.jobById(d.jobId) || {};
      /* 会话只存 candidateId：简历与候选人信息统一归档在候选人表 */
      var candId = d.candidateId;
      if (!candId) {
        var nc = S.addCandidate({
          name: d.name || '未命名候选人',
          phone: d.phone || '',
          email: d.email || '',
          jobId: d.jobId,
          jobTitle: job2.title || '未命名岗位',
          channel: '其他',
          stage: '待一面',
          edu: d.edu || '',
          school: (d.parsed && d.parsed.school) || '',
          major: (d.parsed && d.parsed.major) || '',
          years: d.years === '' ? null : Number(d.years),
          skills: d.skills || [],
          projects: d.projects || [],
          resumeSummary: [d.city, d.title, ((d.parsed && d.parsed.certs) || []).join('/')]
            .filter(Boolean).join(' · '),
          resumeText: d.resumeText,
          fileName: d.fileName || ''
        });
        candId = nc.id;
      }
      var ses = S.addSession({
        jobId: d.jobId,
        jobTitle: job2.title || '未命名岗位',
        candidateId: candId,
        questions: d.questions.map(function (q) {
          return { id: q.id, text: q.text, dim: q.dim, hint: q.hint, focus: q.focus || [] };
        }),
        answers: [],
        status: '待作答'
      });
      S.decorate(ses);
      var cand = S.candidateById(candId);
      if (cand) {
        S.updateCandidate(cand.id, {
          resumeText: d.resumeText || cand.resumeText,
          fileName: d.fileName || cand.fileName,
          edu: d.edu || cand.edu,
          years: d.years === '' ? cand.years : Number(d.years),
          skills: (d.skills && d.skills.length) ? d.skills : cand.skills,
          projects: (d.projects && d.projects.length) ? d.projects : cand.projects
        });
        if (S.STAGE_IDX[cand.stage] != null && S.STAGE_IDX[cand.stage] < S.STAGE_IDX['待一面']) {
          S.moveStage(cand.id, '待一面', '已发起面试（面试码 ' + ses.code + '）');
        }
      }
      d.code = ses.code; d.sessionId = ses.id;
      HR.newSession(mount);
    });
  }

  function renderDone(mount, d) {
    var ses = S.sessionById(d.sessionId);
    if (!ses) { d.code = null; HR.newSession(mount); return; }
    var taskCode = global.Share.taskCode(ses);
    var link = taskLink(ses);
    mount.innerHTML = '<div class="page-head"><div><h2>面试已创建</h2>'
      + '<p>把邀请链接发给候选人，对方在自己的电脑或手机上打开即可作答</p></div></div>'
      + '<div class="card" style="max-width:720px"><div class="card-b">'
      + '<div class="notice ok mb16">' + U.icon('check') + '<div>面试任务已生成，共 ' + ses.questions.length + ' 题，当前状态：待作答。</div></div>'
      + '<div class="small muted mb8">面试码</div>'
      + '<div class="code-box">' + e(ses.code) + '</div>'
      + '<div class="row mt16"><div class="field"><label>候选人</label><input type="text" value="' + e(S.candOf(ses).name) + '" disabled></div>'
      + '<div class="field"><label>应聘岗位</label><input type="text" value="' + e(ses.jobTitle) + '" disabled></div></div>'
      + '<div class="flex wrap mt8">'
      + '<button class="btn" id="d-copy">' + U.icon('copy') + '复制面试码与说明</button>'
      + '<button class="btn primary" id="d-share">' + U.icon('user') + '分享给候选人（跨设备）</button>'
      + '<button class="btn" id="d-copy-link">' + U.icon('copy') + '复制邀请链接（跨设备推荐）</button>'
      + '<button class="btn" id="d-open">打开作答界面</button>'
      + '<button class="btn" id="d-records">查看面试记录</button>'
      + '</div>'
      + '<div class="notice info mt16">' + U.icon('info') + '<div>邀请链接已内置岗位与题目：候选人换电脑或手机打开链接即可直接作答，无需输入面试码。'
      + '若聊天工具截断了长链接，改用「分享给候选人（跨设备）」发送任务码。作答内容不含评分，评价仅在人力工作台可见。</div></div>'
      + '</div></div>';

    var text = '【面试邀请】\n应聘岗位：' + ses.jobTitle + '\n面试码：' + ses.code
      + '\n题目数量：' + ses.questions.length + ' 题（预计 ' + Math.max(5, Math.round(ses.questions.length * 2.5)) + ' 分钟）'
      + '\n\n作答链接（推荐，点开即可作答）：\n' + link
      + '\n\n如链接被截断，可打开「招聘面试官」微应用 → 候选人作答，粘贴下面的任务码：\n' + taskCode
      + '\n\n作答支持键盘输入与语音输入，请尽量结合具体项目经历说明。本次面试仅用于岗位匹配度评估，作答内容仅招聘工作人员可见。';
    mount.querySelector('#d-copy').addEventListener('click', function () { U.copy(text); });
    mount.querySelector('#d-share').addEventListener('click', function () { shareTask(ses); });
    mount.querySelector('#d-copy-link').addEventListener('click', function () { U.copy(link); });
    mount.querySelector('#d-open').addEventListener('click', function () { global.App.go('#/candidate?code=' + ses.code); });
    mount.querySelector('#d-records').addEventListener('click', function () { global.App.go('#/hr/sessions'); });
    draft = null;
  }

  /* 跨设备分享：任务码 + 任务文件 */
  /* 生成候选人可直接打开作答的邀请链接（兼容 http/https/file 及带查询串的部署地址） */
  function pageBase() {
    var href = String(location.href || '');
    var i = href.indexOf('#');
    if (i !== -1) href = href.slice(0, i);
    href = href.replace(/[?#]+$/, '');
    if (!href) href = 'index.html';
    return href;
  }

  function taskLink(ses) {
    return pageBase() + '#/candidate?code=' + ses.code
      + '&d=' + encodeURIComponent(global.Share.taskCode(ses));
  }

  function shareTask(ses) {
    var code = global.Share.taskCode(ses);
    var link = taskLink(ses);
    U.modal({
      title: '把面试任务发给候选人',
      html: '<div class="small muted" style="line-height:1.9;margin-bottom:8px">方式一：把<b>邀请链接</b>发给候选人，对方在任意电脑或手机的浏览器里打开即可直接作答。'
        + '<br>方式二：对方已打开本应用时，把下面的<b>任务码</b>粘贴到「换电脑 / 手机作答」框中载入。</div>'
        + '<div class="flex" style="gap:8px"><input type="text" id="st-link" readonly value="' + e(link) + '" style="flex:1;font-size:11.5px">'
        + '<button class="btn primary" id="st-link-copy">复制链接</button></div>'
        + '<div class="link-hint">' + U.icon('info') + '<span>链接长度 ' + link.length + ' 字符'
        + (link.length > 1500 ? '，较长，部分聊天工具会截断：建议改用下方「下载任务文件」发送。' : '，可直接通过微信 / 邮件发送。') + '</span></div>'
        + '<textarea id="st-code" readonly style="min-height:110px;font-size:11px;font-family:var(--mono);line-height:1.6;margin-top:10px">' + e(code) + '</textarea>'
        + '<div class="flex wrap mt8"><button class="btn" id="st-copy">' + U.icon('copy') + '复制任务码</button>'
        + '<button class="btn" id="st-dl">' + U.icon('dl') + '下载任务文件</button></div>'
        + '<div class="notice info mt12">' + U.icon('info') + '<div>任务码只含岗位、题目与候选人姓名，不含评价；候选人作答完成后会得到「作答回执」，需在「面试记录」中导入。</div></div>',
      okText: '完成',
      cancelText: null
    });
    document.getElementById('st-copy').addEventListener('click', function () { U.copy(code); });
    document.getElementById('st-link-copy').addEventListener('click', function () { U.copy(link); });
    document.getElementById('st-dl').addEventListener('click', function () {
      U.download('面试任务_' + ses.code + '.json', global.Share.taskFile(ses), 'application/json');
      U.toast('任务文件已下载', 'ok');
    });
  }

  /* ---------------- 面试记录 ----------------
   * 主体是「面试记录」列表：一条 = 某候选人某一轮面试，点进去看这一轮走过的节点
   * （发起 / 安排 / 评价 / 结论 / 后续流转，带时间与操作人）。
   * 「答题记录」留作第二个页签：作答会话与评价留档，仍在原会话表里。
   */
  var recFilter = { status: '全部', kw: '' };
  function statusCounts(rows, fn, keys) {
    var o = { '全部': rows.length };
    keys.forEach(function (k) { o[k] = 0; });
    rows.forEach(function (r) { var k = fn(r); if (o[k] == null) o[k] = 0; o[k]++; });
    return o;
  }
  var sessTab = 'list';
  var filterState = { status: '全部', kw: '' };   /* 答题记录表格的筛选（与面试记录筛选各自独立） */

  function roundStatus(r) {
    if (r.result === '通过') return '已通过';
    if (r.result === '未通过') return '未通过';
    if (r.result === '已终止' || r.status === '已终止') return '已终止';
    return r.status === '待评价' ? '待评价' : '待进行';
  }
  function recTag(st) {
    if (st === '已通过') return 'ok';
    if (st === '未通过') return 'danger';
    if (st === '已终止') return 'gray';
    return st === '待评价' ? 'warn' : '';
  }
  function isTerminated(r) { return r.result === '已终止' || r.status === '已终止'; }
  function amHR() { return !!(global.AppAuth && global.AppAuth.isHR && global.AppAuth.isHR()); }
  /* 节点状态 → tag 文本/配色（详情页时间线用） */
  var NODE_ST = { done: ['已完成', ''], ok: ['通过', 'ok'], bad: ['未通过', 'danger'], skip: ['已终止', 'gray'], pending: ['待处理', 'warn'] };
  function meName() {
    var s = global.AppAuth && global.AppAuth.current && global.AppAuth.current();
    return s ? (s.u || '') : '';
  }

  HR.sessions = function (mount) {
    var tabs = [['list', '面试记录'], ['table', '答题记录']];
    mount.innerHTML = '<div class="page-head"><div><h2>面试记录</h2>'
      + '<p>按轮次记录面试过程：谁发起、谁面试、谁评价、结论与后续流转；点开一条看这一轮走过的节点</p></div>'
      /* 回执导入只跟「答题记录」有关，面试记录页签下不显示 */
      + '<div class="flex">' + (sessTab === 'table'
        ? '<button class="btn" id="s-import">' + U.icon('upload') + '导入候选人回执</button>' : '') + '</div></div>'
      + '<div class="tabs">' + tabs.map(function (t) {
        return '<button type="button" class="' + (sessTab === t[0] ? 'on' : '') + '" data-tab="' + t[0] + '">' + t[1] + '</button>';
      }).join('') + '</div>'
      + '<div id="s-body"></div>';

    var body = mount.querySelector('#s-body');
    if (sessTab === 'table') sessionsTable(body);
    else recList(body);

    mount.querySelectorAll('[data-tab]').forEach(function (b) {
      b.addEventListener('click', function () { sessTab = b.getAttribute('data-tab'); HR.sessions(mount); });
    });
    var imp = mount.querySelector('#s-import');
    if (imp) imp.addEventListener('click', function () { importReceiptDialog(mount); });
  };

  /* 面试记录列表：KPI（按候选人）+ 我的待办 + 轮次记录表 */
  function recList(host) {
    var all = (S.get().rounds || []).slice();
    var hr = amHR(), me = meName();
    var Flow = global.Flow;

    /* 按候选人归组，推导「待填评价 / 待指派 / 全部通过 / 未通过回池」四个数 */
    var byCand = {}, order = [];
    all.forEach(function (r) {
      if (!r.candidateId) return;
      if (!byCand[r.candidateId]) { byCand[r.candidateId] = []; order.push(r.candidateId); }
      byCand[r.candidateId].push(r);
    });
    var groups = { review: [], assign: [], passed: [], rejected: [] };
    order.forEach(function (cid) {
      var st = Flow ? Flow.state(byCand[cid]) : null;
      if (st && groups[st.pending]) groups[st.pending].push({ candId: cid, st: st });
    });

    /* 面试官只看自己被指派的轮次（与面试安排口径一致）；HR 看全部 */
    var mine = all.filter(function (r) {
      if (hr) return true;
      return r.leadInterviewer === me || (r.interviewers || []).indexOf(me) !== -1;
    });

    var counts = statusCounts(mine, roundStatus, ['待进行', '待评价', '已通过', '未通过', '已终止']);

    var kw = recFilter.kw.toLowerCase();
    var list = mine.filter(function (r) {
      if (recFilter.status !== '全部' && roundStatus(r) !== recFilter.status) return false;
      if (kw) {
        var c = S.candidateById(r.candidateId) || {};
        return ((r.candidateName || c.name || '') + (r.jobTitle || c.jobTitle || '')
          + (r.interviewers || []).join('')).toLowerCase().indexOf(kw) !== -1;
      }
      return true;
    }).sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });

    var html = '<div class="grid k4 mb16">'
      + '<div class="kpi"><div class="lab">待填评价</div><div class="val">' + groups.review.length + '<small>人</small></div><div class="foot">面试官处理</div></div>'
      + '<div class="kpi"><div class="lab">待指派下一轮</div><div class="val">' + groups.assign.length + '<small>人</small></div><div class="foot">' + (hr ? 'HR 处理' : '等待 HR') + '</div></div>'
      + '<div class="kpi"><div class="lab">面试全部通过</div><div class="val">' + groups.passed.length + '<small>人</small></div><div class="foot">已进入录用</div></div>'
      + '<div class="kpi"><div class="lab">未通过已回池</div><div class="val">' + groups.rejected.length + '<small>人</small></div><div class="foot">可重新选面</div></div>'
      + '</div>';

    /* 我的待办：我作为主面试官待填的轮次 + HR 待指派的下一轮 */
    var todo = [];
    all.forEach(function (r) {
      if (r.result || isTerminated(r)) return;
      if (r.leadInterviewer !== me) return;
      todo.push({
        kind: 'review', id: r.id,
        main: (r.candidateName || '—') + ' · ' + (Flow ? Flow.label(r) : '本轮'),
        sub: '本轮评价待你填写' + (r.jobTitle ? ' · ' + r.jobTitle : '')
      });
    });
    if (hr) {
      groups.assign.forEach(function (g) {
        var last = (g.st && g.st.last) || {};
        todo.push({
          kind: 'assign', candId: g.candId, roundNo: (g.st.roundNo || 0) + 1,
          main: ((last.candidateName || (S.candidateById(g.candId) || {}).name || '—')
            + ' · ' + (Flow ? (Flow.label({ roundNo: (g.st.roundNo || 0) + 1 }) || '下一轮') : '下一轮') + '待指派'),
          sub: '上一轮已通过，等待指派面试官' + (last.jobTitle ? ' · ' + last.jobTitle : '')
        });
      });
    }

    html += '<div class="card mb16"><div class="card-h"><h3>我的待办</h3>'
      + '<span class="hint">' + todo.length + ' 项</span></div><div class="card-b tight">';
    if (!todo.length) {
      html += '<div class="empty" style="padding:26px 14px"><p>没有需要你处理的面试事项</p>'
        + '<div class="sub">待填写的评价、等待指派的下一轮都会出现在这里</div></div>';
    } else {
      html += '<div class="todo-list">' + todo.slice(0, 5).map(function (x) {
        return '<div class="todo-item" data-todo="' + x.kind + '"'
          + (x.kind === 'review' ? ' data-rid="' + x.id + '"' : ' data-cid="' + x.candId + '" data-rn="' + x.roundNo + '"') + '>'
          + '<span class="tag' + (x.kind === 'review' ? ' warn' : '') + '">' + (x.kind === 'review' ? '待评价' : '待指派') + '</span>'
          + '<div class="tx"><div class="b">' + e(x.main) + '</div><div class="sub">' + e(x.sub) + '</div></div>'
          + U.icon('chev') + '</div>';
      }).join('') + '</div>';
    }
    html += '</div></div>';

    html += '<div class="card"><div class="card-h" style="flex-wrap:wrap">'
      + '<div class="seg">' + ['全部', '待进行', '待评价', '已通过', '未通过', '已终止'].map(function (k) {
        return '<button class="' + (recFilter.status === k ? 'on' : '') + '" data-f="' + k + '">'
          + k + '（' + (counts[k] || 0) + '）</button>';
      }).join('') + '</div>'
      + '<input type="text" id="s-kw" placeholder="搜索候选人 / 岗位 / 面试官" value="' + e(recFilter.kw) + '" style="width:240px;height:30px">'
      + '</div><div class="card-b tight">';

    if (!list.length) {
      html += '<div class="empty">' + U.icon('empty') + '<p>没有符合条件的面试记录</p>'
        + '<div class="sub">在「面试安排」里纳入面试流程后，这里会按轮次记录面试过程</div></div>';
    } else {
      html += '<table class="tb"><thead><tr><th>轮次</th><th>候选人</th><th>应聘岗位</th>'
        + '<th>面试官</th><th class="num">评分</th><th>状态</th><th>发起时间</th><th></th></tr></thead><tbody>';
      list.forEach(function (r) {
        var st = roundStatus(r);
        var c = S.candidateById(r.candidateId) || {};
        var ivs = (r.interviewers || []).filter(Boolean);
        html += '<tr class="rec-row" data-rec="' + r.id + '">'
          + '<td><b>' + e(Flow ? Flow.label(r) : '—') + '</b></td>'
          + '<td><div class="b">' + e(r.candidateName || c.name || '—')
          + (S.reviewByCandidate && S.reviewByCandidate(r.candidateId) ? ' <span class="tag ai" title="做过 AI 问数，明细见本轮详情">AI</span>' : '')
          + '</div>'
          + '<div class="sub">' + e(c.edu || '') + (c.years != null ? ' · ' + c.years + ' 年' : '') + '</div></td>'
          + '<td class="sub">' + e(r.jobTitle || c.jobTitle || '—') + '</td>'
          + '<td class="sub">' + e(ivs.join('、') || '—')
          + (r.leadInterviewer ? '<div class="sub">主：' + e(r.leadInterviewer) + '</div>' : '') + '</td>'
          + '<td class="num">' + (r.score != null ? '<b class="mono">' + r.score + '</b>' : '<span class="sub">—</span>') + '</td>'
          + '<td><span class="tag ' + recTag(st) + '">' + st + '</span></td>'
          + '<td class="sub">' + (r.createdAt ? S.fmtDateTime(r.createdAt) : '—') + '</td>'
          + '<td style="white-space:nowrap"><button class="btn sm" data-rec2="' + r.id + '">查看</button></td></tr>';
      });
      html += '</tbody></table>';
    }
    html += '</div></div>';

    host.innerHTML = html;

    host.querySelectorAll('[data-f]').forEach(function (b) {
      b.addEventListener('click', function (ev) {
        ev.stopPropagation();
        recFilter.status = b.getAttribute('data-f');
        recList(host);
      });
    });
    /* 关键词搜索：中文输入法上屏后再搜，重绘后恢复光标 */
    U.searchInput(host.querySelector('#s-kw'), 340, function (v, pos) {
      recFilter.kw = v;
      recList(host);
      U.setCaret(host.querySelector('#s-kw'), pos);
    });
    host.querySelectorAll('[data-rec]').forEach(function (tr) {
      tr.addEventListener('click', function () { global.App.go('#/hr/sessions/' + tr.getAttribute('data-rec')); });
    });
    host.querySelectorAll('[data-rec2]').forEach(function (b) {
      b.addEventListener('click', function (ev) {
        ev.stopPropagation();
        global.App.go('#/hr/sessions/' + b.getAttribute('data-rec2'));
      });
    });
    host.querySelectorAll('[data-todo]').forEach(function (n) {
      n.addEventListener('click', function () {
        var kind = n.getAttribute('data-todo');
        if (kind === 'review') {
          var rid = n.getAttribute('data-rid');
          var r = all.filter(function (x) { return x.id === rid; })[0];
          if (r && Flow) Flow.review(r, function () { recList(host); });
        } else {
          var cid = n.getAttribute('data-cid');
          var cand = S.candidateById(cid) || { id: cid, name: '' };
          var rn = Number(n.getAttribute('data-rn'));
          if (Flow) Flow.assign(cand, rn, function () { recList(host); });
        }
      });
    });
  }

  /* 面试记录详情：这一轮的纵向过程节点 + 本轮信息 + 操作 */
  /* AI 问数回填的初筛评估：作为本轮面试记录的一部分展示
     五维（人才画像，与岗位无关）+ 人岗匹配评分明细 + 风险 + 结论。
     数据来自 reviews 里 reviewer=AI 人岗匹配 的那条（S.reviewByCandidate）。 */
  function scoreTag(v) {
    var cls = v >= 80 ? 'ok' : (v >= 60 ? 'warn' : 'danger');
    return '<span class="tag ' + cls + '">' + v + '</span>';
  }
  function aiReviewHtml(rv, candId) {
    if (!rv) {
      return '<div class="card mt16"><div class="card-h"><h3>AI 问数 · 初筛评估</h3><span class="hint">尚未做</span></div>'
        + '<div class="card-b"><p class="small muted" style="margin:0">这位候选人还没做过 AI 问数。'
        + '在候选人详情页点「AI 问数」生成人岗匹配报告后，五维画像与匹配度评分明细会显示在这里。</p>'
        + (candId ? '<div class="mt12"><button class="btn sm" data-go="#/hr/candidates/' + e(candId) + '">去候选人详情</button></div>' : '')
        + '</div></div>';
    }
    var dims = (rv.dimensionScores || []).filter(function (x) { return x && x.score != null; });
    var items = (rv.matchItems || []).filter(function (x) { return x && x.score != null; });
    var risks = (rv.riskItems || []) || [];
    var tier = (String(rv.summary || '').match(/(强烈推荐|推荐|待定|不推荐)/) || [])[1] || '';
    var h = '<div class="card mt16"><div class="card-h"><h3>AI 问数 · 初筛评估</h3>'
      + '<span class="hint">' + (rv.reviewedAt ? S.fmtDateTime(rv.reviewedAt) : '') + '</span></div>'
      + '<div class="card-b">'
      + '<div class="ai-rev-kpi">'
      + '<div class="big">' + (rv.score == null ? '—' : rv.score) + '<small>分 · 人岗匹配</small></div>'
      + (tier ? '<div class="sub">等级 <b>' + e(tier) + '</b></div>' : '')
      + '<div class="sub">画像综合 <b class="mono">' + (rv.talentScore == null ? '—' : Math.round(rv.talentScore)) + '</b>'
      + '（五维均值，80 分为单项达标线）</div>'
      + '</div>';
    if (rv.summary) h += '<div class="fl-cm">' + e(rv.summary) + '</div>';
    if (dims.length) {
      h += '<div class="ai-rev-sec"><h4>人才画像 · 五维（与岗位无关）</h4>'
        + '<table class="tb"><thead><tr><th>维度</th><th class="num">得分</th><th>达标</th></tr></thead><tbody>'
        + dims.map(function (d) {
          return '<tr><td class="b">' + e(d.name) + '</td>'
            + '<td class="num mono">' + d.score + '</td>'
            + '<td>' + (d.level ? '<span class="tag ' + (d.score >= 80 ? 'ok' : d.score >= 60 ? 'warn' : 'danger') + '">' + e(d.level) + '</span>'
              : scoreTag(d.score)) + '</td></tr>';
        }).join('')
        + '</tbody></table></div>';
    }
    if (items.length) {
      h += '<div class="ai-rev-sec"><h4>人岗匹配 · 评分项</h4>'
        + '<table class="tb"><thead><tr><th>评分项</th><th class="num">权重</th><th class="num">得分</th></tr></thead><tbody>'
        + items.map(function (x) {
          return '<tr><td class="b">' + e(x.name) + '</td>'
            + '<td class="num mono sub">' + (x.weight == null ? '—' : x.weight + '%') + '</td>'
            + '<td class="num">' + scoreTag(x.score) + '</td></tr>';
        }).join('')
        + '</tbody></table></div>';
    }
    if (risks.length) {
      h += '<div class="ai-rev-sec"><h4>风险与验证动作</h4>'
        + '<table class="tb"><thead><tr><th>严重度</th><th>风险点</th><th>依据</th><th>验证动作</th></tr></thead><tbody>'
        + risks.map(function (x) {
          var cls = x.level === '高' ? 'danger' : x.level === '低' ? 'ok' : 'warn';
          return '<tr><td><span class="tag ' + cls + '">' + e(x.level || '中') + '</span></td>'
            + '<td class="b">' + e(x.title || '') + '</td>'
            + '<td class="sub">' + e(x.evidence || '—') + '</td>'
            + '<td class="sub">' + e(x.verify || '—') + '</td></tr>';
        }).join('')
        + '</tbody></table></div>';
    }
    if ((rv.strengths || []).length) {
      h += '<div class="ai-rev-sec"><h4>加分项</h4><ul class="small" style="margin:0;padding-left:18px;line-height:1.9">'
        + rv.strengths.map(function (x) { return '<li>' + e(x) + '</li>'; }).join('')
        + '</ul></div>';
    }
    if (rv.suggestion) {
      h += '<div class="ai-rev-sec"><h4>下一步建议</h4><div class="fl-cm">' + e(rv.suggestion) + '</div></div>';
    }
    h += '<div class="mt12">' + (candId
      ? '<button class="btn sm" data-go="#/hr/candidates/' + e(candId) + '">查看完整报告 / 重新问数</button>' : '') + '</div>';
    h += '</div></div>';
    return h;
  }
  HR._aiReview = aiReviewHtml;

  HR.sessionDetail = function (mount, id) {
    var rounds = S.get().rounds || [];
    var r = rounds.filter(function (x) { return x.id === id; })[0];
    function back() { global.App.go('#/hr/sessions'); }
    if (!r) {
      mount.innerHTML = '<div class="card"><div class="card-b"><p>这条面试记录不存在或已删除。</p>'
        + '<button class="btn sm mt8" id="s-back">返回面试记录</button></div></div>';
      mount.querySelector('#s-back').addEventListener('click', back);
      return;
    }

    var Flow = global.Flow, hr = amHR(), me = meName();
    var cand = S.candidateById(r.candidateId) || {};
    var nm = r.candidateName || cand.name || '—';
    var job = r.jobTitle || cand.jobTitle || '—';
    var st = roundStatus(r);
    var nodes = Flow ? Flow.nodes(r) : [];
    var canFill = !r.result && !isTerminated(r) && (r.leadInterviewer === me || hr);
    var canAssign = r.result === '通过' && (r.roundNo || 0) < 2 && hr;
    var passedAll = r.result === '通过' && (r.roundNo || 0) >= 2;

    /* AI 问数回填的初筛结果（五维 + 匹配度明细），作为本轮面试记录的一部分 */
    var aiRv = (S.reviewByCandidate && S.reviewByCandidate(r.candidateId)) || null;

    var timeline = nodes.map(function (n) {
      return '<div class="tl-item ' + (n.state || '') + '">'
        + '<div class="h">' + e(n.title)
        + (n.state && n.state !== 'done' && NODE_ST[n.state]
          ? '<span class="tag ' + NODE_ST[n.state][1] + '">' + NODE_ST[n.state][0] + '</span>' : '')
        + '</div>'
        + '<div class="t">' + (n.at ? S.fmtDateTime(n.at) : '—')
        + (n.who ? '　·　操作人 ' + e(n.who) : '') + '</div>'
        + (n.note ? '<div class="n">' + e(n.note) + '</div>' : '')
        + '</div>';
    }).join('');

    function kv(k, v) { return '<div class="k">' + k + '</div><div class="v">' + v + '</div>'; }

    mount.innerHTML = '<div class="page-head"><div>'
      + '<div class="rec-head mb8"><button class="btn ghost sm" id="s-back">← 面试记录</button></div>'
      + '<h2>' + e(Flow ? Flow.label(r) : '面试记录') + ' · ' + e(nm)
      + ' <span class="tag ' + recTag(st) + '">' + st + '</span></h2>'
      + '<p>' + e(job) + '　·　面试官 ' + e((r.interviewers || []).join('、') || '—')
      + (r.leadInterviewer ? '（主 ' + e(r.leadInterviewer) + '）' : '') + '</p></div>'
      + '<div class="flex">'
      + (r.candidateId ? '<button class="btn" data-cand="1">' + U.icon('user') + '候选人详情</button>' : '')
      + (canFill ? '<button class="btn primary" data-rev="1">' + U.icon('chart') + '填写本轮评价</button>' : '')
      + (canAssign ? '<button class="btn primary" data-asg="1">' + U.icon('plus') + '指派' + (Flow ? (Flow.label({ roundNo: (r.roundNo || 0) + 1 }) || '下一轮') : '下一轮') + '</button>' : '')
      + (passedAll && global.Approval ? global.Approval.actionHtml(r.candidateId) : '')
      + '</div></div>'
      + '<div class="split">'
      + '<div class="card"><div class="card-h"><h3>面试过程记录</h3><span class="hint">' + nodes.length + ' 个节点</span></div>'
      + '<div class="card-b"><div class="timeline">' + timeline + '</div></div></div>'
      + '<div class="card"><div class="card-h"><h3>本轮信息</h3></div><div class="card-b">'
      + '<div class="kv">'
      + kv('候选人', e(nm) + (cand.phone ? '　<span class="sub">' + e(cand.phone) + '</span>' : ''))
      + kv('应聘岗位', e(job))
      + kv('本轮轮次', e(Flow ? Flow.label(r) : '—'))
      + kv('面试官', e((r.interviewers || []).join('、') || '—'))
      + kv('主面试官', e(r.leadInterviewer || '—'))
      + kv('本轮评分', r.score != null ? '<b class="mono">' + r.score + '</b> / 100' : '—')
      + kv('发起', (r.createdAt ? S.fmtDateTime(r.createdAt) : '—') + (r.operator ? '　<span class="sub">' + e(r.operator) + '</span>' : ''))
      + kv('评价', r.reviewedAt ? S.fmtDateTime(r.reviewedAt) + (r.reviewer ? '　<span class="sub">' + e(r.reviewer) + '</span>' : '') : '—')
      + kv('候选人阶段', e(cand.stage || '—'))
      + '</div>'
      + (r.comment ? '<div class="fl-cm mt12">' + e(r.comment) + '</div>' : '')
      + '</div></div></div>'
      + aiReviewHtml(aiRv, r.candidateId);

    function rerender() { HR.sessionDetail(mount, r.id); }
    mount.querySelector('#s-back').addEventListener('click', back);
    var cb = mount.querySelector('[data-cand]');
    if (cb) cb.addEventListener('click', function () { global.App.go('#/hr/candidates/' + r.candidateId); });
    var rb = mount.querySelector('[data-rev]');
    if (rb) rb.addEventListener('click', function () { if (Flow) Flow.review(r, rerender); });
    var ab = mount.querySelector('[data-asg]');
    if (ab) ab.addEventListener('click', function () {
      if (!Flow) return;
      Flow.assign({ id: r.candidateId, name: nm, jobId: r.jobId, jobTitle: job }, (r.roundNo || 0) + 1, rerender);
    });
    if (global.Approval) global.Approval.bindActions(mount, rerender);
    mount.querySelectorAll('[data-go]').forEach(function (b) {
      b.addEventListener('click', function () { global.App.go(b.getAttribute('data-go')); });
    });
  };

  /* 答题会话表格：只渲染内容区，筛选/搜索在本容器内重绘 */
  function sessionsTable(mount) {
    var all = S.get().sessions.slice().sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    var list = all.filter(function (s) {
      var rv = S.reviewOf(s);
      if (filterState.status === '待评价') {
        if (s.status === '待作答' || rv) return false;
      } else if (filterState.status !== '全部' && s.status !== filterState.status) return false;
      if (filterState.kw) {
        var k = filterState.kw.toLowerCase();
        return ((S.candOf(s).name || '') + s.jobTitle + s.code).toLowerCase().indexOf(k) !== -1;
      }
      return true;
    });

    var counts = statusCounts(all, function (s) {
      if (s.status === '待作答') return '待作答';
      if (S.reviewOf(s)) return '已评价';
      return '待评价';
    }, ['待作答', '待评价', '已评价']);

    mount.innerHTML = '<div class="card"><div class="card-h" style="flex-wrap:wrap">'
      + '<div class="seg">' + ['全部', '待作答', '待评价', '已评价'].map(function (k) {
        return '<button class="' + (filterState.status === k ? 'on' : '') + '" data-f="' + k + '">' + k + '（' + (counts[k] || 0) + '）</button>';
      }).join('') + '</div>'
      + '<input type="text" id="s-kw" placeholder="搜索候选人 / 岗位 / 面试码" value="' + e(filterState.kw) + '" style="width:260px;height:30px">'
      + '</div><div class="card-b tight" id="s-table"></div></div>';

    var host = mount.querySelector('#s-table');
    if (!list.length) {
      host.innerHTML = '<div class="empty">' + U.icon('empty') + '<p>没有符合条件的记录</p><div class="sub">调整筛选条件或新建面试</div></div>';
    } else {
      var h = '<table class="tb"><thead><tr><th>面试码</th><th>候选人</th><th>应聘岗位</th><th>作答进度</th><th>状态</th><th class="num">得分</th><th>提交时间</th><th></th></tr></thead><tbody>';
      list.forEach(function (s) {
        var ans = (s.answers || []).filter(function (a) { return (a.text || '').trim(); }).length;
        var rv = S.reviewOf(s);
        var cand = S.candOf(s);
        var fs = rv ? S.finalScore(s) : null;
        h += '<tr>'
          + '<td><span class="mono b" style="color:#1B3A6B;letter-spacing:1px">' + e(s.code) + '</span></td>'
          + '<td><div class="b">' + e(cand.name) + '</div><div class="sub">' + e(cand.edu || '') + (cand.years != null ? ' · ' + cand.years + ' 年' : '') + '</div></td>'
          + '<td>' + e(s.jobTitle) + '</td>'
          + '<td class="mono">' + ans + ' / ' + (s.questions || []).length + '</td>'
          + '<td><span class="tag ' + (s.status === '待作答' ? 'warn' : (rv ? 'ok' : '')) + '">'
          + e(s.status === '待作答' ? '待作答' : (rv ? '已评价' : '待评价')) + '</span></td>'
          + '<td class="num">' + (rv
            ? '<b class="mono">' + fs + '</b><span class="sub"> ' + e(global.Evaluator.band(fs).label) + '</span>'
              + (rv.systemScore != null && rv.systemScore !== fs ? '<div class="sub">系统 ' + rv.systemScore + ' · 已复核</div>' : '')
            : '<span class="sub">—</span>') + '</td>'
          + '<td class="sub">' + (s.submittedAt ? S.fmtDateTime(s.submittedAt) : '—') + '</td>'
          + '<td style="white-space:nowrap"><button class="btn sm" data-open="' + s.id + '">' + (rv ? '查看评价' : (s.status === '待作答' ? '查看详情' : '生成评价')) + '</button>'
          + '<button class="btn sm danger" data-del="' + s.id + '" style="margin-left:6px">删除</button></td>'
          + '</tr>';
      });
      host.innerHTML = h + '</tbody></table>';
    }

    mount.querySelectorAll('[data-f]').forEach(function (b) {
      b.addEventListener('click', function () { filterState.status = b.getAttribute('data-f'); sessionsTable(mount); });
    });
    /* 关键词搜索：中文输入法上屏后再搜，重绘后恢复光标 */
    U.searchInput(mount.querySelector('#s-kw'), 340, function (v, pos) {
      filterState.kw = v;
      sessionsTable(mount);
      U.setCaret(mount.querySelector('#s-kw'), pos);
    });
    mount.querySelectorAll('[data-open]').forEach(function (b) {
      b.addEventListener('click', function () { global.App.go('#/hr/eval/' + b.getAttribute('data-open')); });
    });
    mount.querySelectorAll('[data-del]').forEach(function (b) {
      b.addEventListener('click', function () {
        U.confirm({
          title: '删除面试记录', text: '删除后该面试码失效，评价记录一并移除，且不可恢复。', okText: '删除',
          onOk: function () { S.removeSession(b.getAttribute('data-del')); U.toast('已删除'); sessionsTable(mount); }
        });
      });
    });
  }

  /* ---------------- Offer 管理：录用审批 + 通知书/入职 合一 ---------------- */
  var offerTab = 'approval';   /* approval | offer */

  HR.offersHub = function (mount, tab) {
    if (tab === 'approval' || tab === 'offer') offerTab = tab;
    var tabs = [['approval', '录用审批'], ['offer', '通知书与入职']];
    mount.innerHTML = '<div class="page-head"><div><h2>Offer 管理</h2>'
      + '<p>两轮面试通过 → 发起录用审批 → 审批通过后生成录用通知书 → 跟踪回复与入职</p></div>'
      /* 子页面的操作按钮统一放这里，跟「面试记录」一样靠右上，不再在页签下面独占一行 */
      + '<div class="flex" id="of-hub-actions"></div></div>'
      + '<div class="tabs">' + tabs.map(function (t) {
        return '<button type="button" class="' + (offerTab === t[0] ? 'on' : '') + '" data-otab="' + t[0] + '">' + t[1] + '</button>';
      }).join('') + '</div>'
      + '<div id="of-hub-body"></div>';

    var body = mount.querySelector('#of-hub-body');
    if (offerTab === 'approval' && global.Approval) global.Approval.page(body, true);
    else if (global.HR.offers) global.HR.offers(body, true);
    else body.innerHTML = '<div class="empty"><p>Offer 模块未加载</p></div>';

    fillOffersHead(body);

    mount.querySelectorAll('[data-otab]').forEach(function (b) {
      b.addEventListener('click', function () { HR.offersHub(mount, b.getAttribute('data-otab')); });
    });
  };

  /* 把当前页签的操作按钮画进 Offer 管理的页头，并绑事件；子页面内部重绘后也会回调这里 */
  function fillOffersHead(body) {
    var slot = document.getElementById('of-hub-actions');
    if (!slot) return;
    slot.innerHTML = offerTab === 'approval'
      ? (global.Approval && global.Approval.headActions ? global.Approval.headActions() : '')
      : (HR.offersHeadActions ? HR.offersHeadActions() : '');
    if (offerTab === 'approval') {
      if (global.Approval && global.Approval.bindHead) global.Approval.bindHead(slot);
    } else if (HR.offersBindHead) {
      HR.offersBindHead(slot, body || document.getElementById('of-hub-body'));
    }
  }
  HR.refreshOffersHead = function () { fillOffersHead(document.getElementById('of-hub-body')); };

  /* 导入候选人作答回执 */
  function importReceiptDialog(mount) {
    var buf = '';
    U.modal({
      title: '导入候选人作答回执',
      html: '<div class="small muted" style="line-height:1.9;margin-bottom:8px">把候选人发来的回执码粘贴到下方，或选择对方下载的回执文件（.json / .txt）。导入后系统按作答内容生成评价。</div>'
        + '<textarea id="ir-code" placeholder="粘贴 R1 开头的回执码，或回执文件内容" style="min-height:110px;font-size:11px;font-family:var(--mono)"></textarea>'
        + '<div class="flex mt8"><button class="btn" id="ir-pick">选择回执文件</button>'
        + '<input type="file" id="ir-file" accept=".json,.txt" style="display:none"></div>',
      okText: '导入并生成评价',
      onOk: function () {
        var parsed = global.Share.parseAny(buf);
        if (!parsed) { U.toast('回执无法识别，请确认内容完整（以 R1 开头）', 'err'); return; }
        if (parsed.kind !== 'receipt') { U.toast('这是面试任务码，请让候选人作答后提交回执', 'err'); return; }
        var r = global.Share.importReceipt(parsed.payload);
        if (!r) { U.toast('回执内容不完整', 'err'); return; }
        U.toast(r.created ? '已导入回执并生成评价' : '已更新该场面试并生成评价', 'ok');
        global.App.go('#/hr/eval/' + r.session.id);
      }
    });
    var ta = document.getElementById('ir-code');
    ta.addEventListener('input', function () { buf = ta.value; });
    ta.addEventListener('paste', function () { setTimeout(function () { buf = ta.value; }, 30); });
    var file = document.getElementById('ir-file');
    document.getElementById('ir-pick').addEventListener('click', function () { file.click(); });
    file.addEventListener('change', function () {
      var f = file.files && file.files[0];
      if (!f) return;
      var fr = new FileReader();
      fr.onload = function () {
        buf = String(fr.result || '');
        if (ta) ta.value = buf;
        U.toast('文件已读取，点击「导入并生成评价」继续', 'ok');
      };
      fr.readAsText(f, 'utf-8');
    });
  }

  /* ---------------- 评价详情 ---------------- */
  HR.evalDetail = function (mount, id) {
    var ses = S.sessionById(id);
    if (!ses) {
      mount.innerHTML = '<div class="card"><div class="card-b"><p>记录不存在或已删除。</p>'
        + '<button class="btn sm mt8" data-go="#/hr/sessions">返回列表</button></div></div>';
      mount.querySelector('[data-go]').addEventListener('click', function () { global.App.go('#/hr/sessions'); });
      return;
    }
    var cand = S.candOf(ses);
    /* 评价不再挂在会话行上：系统分由作答文本确定性重算，采用分/人工意见存评价表 */
    var ev = null;
    if (ses.status !== '待作答' && (ses.answers || []).length) {
      ev = ses.evaluation = global.Evaluator.evaluate(ses);
    }
    var rv = S.reviewOf(ses);
    if (ev && !rv) {
      rv = S.addReview({
        sessionId: ses.id,
        candidateId: ses.candidateId || '',
        jobId: ses.jobId || '',
        score: ev.score,
        systemScore: ev.score,
        summary: ev.summary,
        strengths: ev.strengths,
        risks: ev.risks,
        probes: ev.probes,
        suggestion: (ev.probes || []).join('；'),
        dimensionScores: ev.dims,
        note: '',
        reviewer: '人力',
        reviewedAt: Date.now()
      });
      ses.review = rv;
      if (ses.status === '已提交') S.updateSession(ses.id, { status: '已评价' });
    }
    if (!ev) {
      mount.innerHTML = '<div class="page-head"><div><h2>尚未作答</h2><p>候选人还未提交作答，暂无评价</p></div>'
        + '<button class="btn" data-go="#/hr/sessions">返回列表</button></div>'
        + '<div class="card"><div class="card-b">'
        + '<div class="small muted mb8">面试码</div><div class="code-box">' + e(ses.code) + '</div>'
        + '<div class="mt16 small muted">候选人：' + e(cand.name) + '　岗位：' + e(ses.jobTitle) + '　题量：' + (ses.questions || []).length + '</div>'
        + '<div class="flex mt16"><button class="btn primary" data-open-cand="' + e(ses.code) + '">打开候选人作答界面</button>'
        + '<button class="btn" data-copy-code="' + e(ses.code) + '">复制面试码</button></div>'
        + '</div></div>';
      mount.querySelector('[data-go]').addEventListener('click', function () { global.App.go('#/hr/sessions'); });
      mount.querySelector('[data-open-cand]').addEventListener('click', function (ev2) {
        global.App.go('#/candidate?code=' + ev2.currentTarget.getAttribute('data-open-cand'));
      });
      mount.querySelector('[data-copy-code]').addEventListener('click', function (ev2) {
        U.copy(ev2.currentTarget.getAttribute('data-copy-code'));
      });
      return;
    }

    var m = ev.metrics;
    var final = S.finalScore(ses);
    var fb = global.Evaluator.band(final);
    var revised = rv && rv.systemScore != null && Number(rv.score) !== Number(rv.systemScore);
    var dimHtml = ev.dims.map(function (d) {
      return '<div class="dim-row"><span class="nm">' + e(d.key) + '</span>'
        + '<span class="track"><i class="fill" style="width:' + d.score + '%"></i></span>'
        + '<span class="sc">' + d.score + ' <span class="sub">/ ' + Math.round(d.weight * 100) + '%</span></span></div>'
        + '<div class="sub" style="margin:-6px 0 10px 106px">' + e(d.note) + '</div>';
    }).join('');

    var qaHtml = ev.perQuestion.map(function (p) {
      var st = p.star;
      var flags = ['情境', '任务', '行动', '结果'].map(function (n, i) {
        var on = [st.s, st.t, st.a, st.r][i];
        return '<span class="tag ' + (on ? 'ok' : 'gray') + '">' + n + (on ? '✓' : '—') + '</span>';
      }).join(' ');
      return '<div class="qa-block"><div class="h"><span class="q">第 ' + p.index + ' 题 · ' + e(p.dim)
        + '</span><span class="tag ' + (p.score >= 70 ? 'ok' : p.score >= 50 ? 'warn' : 'danger') + '">' + p.score + ' 分</span></div>'
        + '<div class="b" style="background:#fcfdff;font-weight:600;color:#1f2a3a">' + e(p.question) + '</div>'
        + '<div class="b">' + (p.empty ? '<span class="empty-a">（未作答）</span>' : e(p.answer)) + '</div>'
        + '<div class="f"><span>字数 <b>' + p.chars + '</b></span><span>结构要素 <b>' + p.markers + '</b></span>'
        + '<span>' + flags + '</span>'
        + (p.skills.length ? '<span>命中技能 <b>' + e(p.skills.join('、')) + '</b></span>' : '')
        + '</div></div>';
    }).join('');

    mount.innerHTML = '<div class="page-head"><div><h2>面试评价</h2>'
      + '<p>' + e(cand.name) + ' · 应聘 ' + e(ses.jobTitle) + ' · 面试码 ' + e(ses.code) + ' · 提交于 ' + S.fmtDateTime(ses.submittedAt) + '</p></div>'
      + '<div class="flex"><button class="btn" data-go="#/hr/sessions">返回列表</button>'
      + '<button class="btn" id="e-md">' + U.icon('dl') + '导出评价报告</button>'
      + '<button class="btn primary" id="e-copy">复制摘要</button></div></div>'

      + '<div class="split">'
      + '<div class="grid" style="gap:16px">'
      + '<div class="card"><div class="card-h"><h3>综合评价</h3><span class="tag ' + fb.cls + ' lg">' + e(fb.label) + '</span></div>'
      + '<div class="card-b">'
      + '<div class="flex" style="gap:22px;align-items:flex-start">' + U.ring(final)
      + '<div style="flex:1">'
      + '<div class="small muted">' + (revised ? '最终采用得分（百分制）' : '综合得分（百分制）') + '</div>'
      + '<div style="font-size:15px;font-weight:600;margin:4px 0 10px">' + e(fb.label)
      + '　<span class="sub">作答 ' + m.answered + '/' + m.total + ' 题 · ' + m.totalChars + ' 字</span></div>'
      + '<div class="small" style="color:#3d4a5c;line-height:1.8">系统评分 <b class="mono">' + ev.score + '</b> 分（' + e(ev.band) + '）'
      + (revised ? '　·　人工复核 <b class="mono">' + final + '</b> 分，报告按复核分采用' : '　·　尚未人工复核')
      + '</div>'
      + '<div class="small" style="color:#3d4a5c;line-height:1.8;margin-top:6px">' + e(ev.summary) + '</div>'
      + '</div></div>'
      + '<hr class="sep">' + dimHtml
      + '</div></div>'

      + '<div class="card"><div class="card-h"><h3>文字评价</h3><span class="hint">规则引擎生成 · 人工复核</span></div><div class="card-b">'
      + '<div class="small b" style="color:#2e7d5b;margin-bottom:6px">优势</div>'
      + '<ul class="small" style="margin:0 0 14px;padding-left:18px;color:#3d4a5c;line-height:1.9">'
      + ev.strengths.map(function (s) { return '<li>' + e(s) + '</li>'; }).join('') + '</ul>'
      + '<div class="small b" style="color:#b3261e;margin-bottom:6px">关注点与风险</div>'
      + '<ul class="small" style="margin:0 0 14px;padding-left:18px;color:#3d4a5c;line-height:1.9">'
      + ev.risks.map(function (s) { return '<li>' + e(s) + '</li>'; }).join('') + '</ul>'
      + '<div class="small b" style="color:#1B3A6B;margin-bottom:6px">建议追问</div>'
      + '<ul class="small" style="margin:0;padding-left:18px;color:#3d4a5c;line-height:1.9">'
      + ev.probes.map(function (s) { return '<li>' + e(s) + '</li>'; }).join('') + '</ul>'
      + '</div></div>'
      + '</div>'

      + '<div class="grid" style="gap:16px">'
      + '<div class="card"><div class="card-h"><h3>候选人信息</h3></div><div class="card-b">'
      + '<table class="tb" style="font-size:12.5px"><tbody>'
      + '<tr><td class="muted" style="width:88px">姓名/代号</td><td>' + e(cand.name) + '</td></tr>'
      + '<tr><td class="muted">学历</td><td>' + e(cand.edu || '—') + '</td></tr>'
      + '<tr><td class="muted">工作年限</td><td>' + (cand.years != null ? cand.years + ' 年' : '—') + '</td></tr>'
      + '<tr><td class="muted">技能</td><td>' + ((cand.skills || []).map(function (s) { return '<span class="tag">' + e(s) + '</span>'; }).join(' ') || '—') + '</td></tr>'
      + '<tr><td class="muted">项目</td><td>' + ((cand.projects || []).join('、') || '—') + '</td></tr>'
      + '<tr><td class="muted">面试码</td><td class="mono b">' + e(ses.code) + '</td></tr>'
      + '</tbody></table>'
      + '<div class="mt12 small"><span class="muted">岗位技能命中：</span>' + m.coveredSkills.map(function (s) { return '<span class="tag ok">' + e(s) + '</span>'; }).join(' ')
      + (m.missingSkills.length ? '　<span class="muted">未覆盖：</span>' + m.missingSkills.map(function (s) { return '<span class="tag gray">' + e(s) + '</span>'; }).join(' ') : '') + '</div>'
      + '</div></div>'

      + '<div class="card"><div class="card-h"><h3>人工复核</h3>' + (revised ? '<span class="tag ok">已复核</span>' : '<span class="hint">可选</span>') + '</div><div class="card-b">'
      + '<div class="field"><label>复核分（0-100，留空则采用系统分 ' + ev.score + '）</label>'
      + '<input type="number" id="review-score" min="0" max="100" step="1" placeholder="' + ev.score + '" value="'
      + (revised ? e(rv.score) : '') + '" style="max-width:160px"></div>'
      + '<div class="sub mb8">留空则采用系统分。</div>'
      + '<textarea id="review-note" placeholder="填写面试官判断、需进一步核实的点，随报告一并导出" style="min-height:104px">' + e((rv && rv.note) || '') + '</textarea>'
      + '<button class="btn block mt8" id="save-note">保存复核结果</button>'
      + '</div></div>'
      + '</div></div>'

      + '<div class="card mt16"><div class="card-h"><h3>逐题作答与评分</h3><span class="hint">共 ' + ev.perQuestion.length + ' 题</span></div>'
      + '<div class="card-b">' + qaHtml + '</div></div>';

    mount.querySelector('[data-go]').addEventListener('click', function () { global.App.go('#/hr/sessions'); });
    mount.querySelector('#e-md').addEventListener('click', function () { exportReport(ses); });
    mount.querySelector('#e-copy').addEventListener('click', function () {
      U.copy('面试评价｜' + cand.name + '｜' + ses.jobTitle + '\n最终得分：' + final + ' 分（' + fb.label + '）'
        + (revised ? '［系统分 ' + ev.score + '，人工复核 ' + final + '］' : '') + '\n'
        + ev.summary + '\n优势：' + ev.strengths.join('；') + '\n关注点：' + ev.risks.join('；') + '\n建议追问：' + ev.probes.join('；'));
    });
    mount.querySelector('#save-note').addEventListener('click', function () {
      var raw = (mount.querySelector('#review-score').value || '').trim();
      var patch = { note: mount.querySelector('#review-note').value };
      if (raw === '') {
        patch.score = ev.score;
      } else {
        var n = Number(raw);
        if (isNaN(n) || n < 0 || n > 100) { U.toast('复核分需为 0-100 之间的数字', 'err'); return; }
        patch.score = Math.round(n);
      }
      patch.systemScore = ev.score;
      patch.reviewer = '人力';
      patch.reviewedAt = Date.now();
      if (rv) S.updateReview(rv.id, patch);
      else S.addReview({ sessionId: ses.id, candidateId: ses.candidateId || '', jobId: ses.jobId || '',
        summary: ev.summary, strengths: ev.strengths, risks: ev.risks, probes: ev.probes,
        suggestion: (ev.probes || []).join('；'), dimensionScores: ev.dims, score: patch.score,
        systemScore: ev.score, note: patch.note, reviewer: '人力', reviewedAt: Date.now() });
      U.toast(raw === '' ? '已清除复核分，按系统分采用' : '复核结果已保存', 'ok');
      HR.evalDetail(mount, ses.id);
    });
  };

  function exportReport(ses) {
    var ev = ses.evaluation || global.Evaluator.evaluate(ses);
    var rv = S.reviewOf(ses);
    var cand = S.candOf(ses);
    var final = S.finalScore(ses);
    var fb = global.Evaluator.band(final);
    var revised = rv && rv.systemScore != null && Number(rv.score) !== Number(rv.systemScore);
    var lines = [];
    lines.push('# 面试评价报告', '');
    lines.push('| 项目 | 内容 |', '| --- | --- |');
    lines.push('| 候选人 | ' + cand.name + ' |');
    lines.push('| 应聘岗位 | ' + ses.jobTitle + ' |');
    lines.push('| 面试码 | ' + ses.code + ' |');
    lines.push('| 学历 / 年限 | ' + (cand.edu || '—') + ' / ' + (cand.years != null ? cand.years + ' 年' : '—') + ' |');
    lines.push('| 题量 / 已答 | ' + ev.metrics.total + ' / ' + ev.metrics.answered + ' |');
    lines.push('| 提交时间 | ' + S.fmtDateTime(ses.submittedAt) + ' |');
    lines.push('| 报告生成 | ' + S.fmtDateTime(Date.now()) + ' |', '');
    lines.push('## 一、综合评价', '');
    lines.push('**最终得分：' + final + ' / 100（' + fb.label + '）**', '');
    lines.push('系统评分 ' + ev.score + ' 分（' + ev.band + '）'
      + (revised ? '；人工复核分 ' + final + ' 分。' : '；系统评分。'), '');
    lines.push(ev.summary, '');
    lines.push('| 维度 | 得分 | 权重 | 说明 |', '| --- | --- | --- | --- |');
    ev.dims.forEach(function (d) {
      lines.push('| ' + d.key + ' | ' + d.score + ' | ' + Math.round(d.weight * 100) + '% | ' + d.note + ' |');
    });
    lines.push('', '## 二、文字评价', '', '### 优势', '');
    ev.strengths.forEach(function (s) { lines.push('- ' + s); });
    lines.push('', '### 关注点与风险', '');
    ev.risks.forEach(function (s) { lines.push('- ' + s); });
    lines.push('', '### 建议追问', '');
    ev.probes.forEach(function (s) { lines.push('- ' + s); });
    lines.push('', '## 三、逐题记录', '');
    ev.perQuestion.forEach(function (p) {
      lines.push('### 第 ' + p.index + ' 题（' + p.dim + '）· ' + p.score + ' 分', '');
      lines.push('**题目：** ' + p.question, '');
      lines.push('**作答：** ' + (p.empty ? '（未作答）' : p.answer.replace(/\n/g, ' ')), '');
      lines.push('> 字数 ' + p.chars + ' · 结构要素 ' + p.markers + ' · 命中技能 ' + (p.skills.join('、') || '无'), '');
    });
    if ((rv && rv.note) || revised) {
      lines.push('## 四、人工复核', '');
      if (revised) lines.push('- 复核分：' + final + ' 分（系统分 ' + ev.score + ' 分）');
      if (rv && rv.note) lines.push('', rv.note);
      lines.push('');
    }
    lines.push('---', '', '本报告由「招聘面试官」规则引擎自动生成，仅供参考。');

    var fname = '面试评价报告_' + cand.name + '_' + ses.jobTitle + '_'
      + S.fmtDate(Date.now()).replace(/-/g, '') + '.md';
    U.download(fname, lines.join('\n'), 'text/markdown');
    U.toast('报告已导出', 'ok');
  }

  HR._exportReport = exportReport;
})(window);
