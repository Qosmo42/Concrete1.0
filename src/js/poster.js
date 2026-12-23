/* 招聘简章辅助生成器：根据岗位信息生成可直接发布的招聘文案 */
(function (global) {
  'use strict';
  var S = global.Store, U = global.UI;

  var UNIT = '示例研究院';
  var CITY = '示例市';

  var STYLES = [
    { k: 'formal', label: '正式公告（官网/公众号）' },
    { k: 'brief', label: '要点版（招聘平台）' },
    { k: 'social', label: '短文案（朋友圈/社群）' }
  ];

  var DEFAULT_WELFARE = '五险一金、补充医疗保险、带薪年假、科研项目与算力资源、职称评审与晋升通道、人才公寓（按地方政策）';

  function grab(jd, name) {
    var re = new RegExp('【' + name + '】([\\s\\S]*?)(?=\\n【|$)');
    var m = (jd || '').match(re);
    return m ? m[1].trim() : '';
  }

  function lines(text) {
    return (text || '').split(/\n+/).map(function (x) {
      return x.replace(/^\s*(?:\d+[、.．)）]|[（(]\d+[)）]|[-·•*])\s*/, '').replace(/[；;。]\s*$/, '').trim();
    }).filter(function (x) { return x && x !== '/'; });
  }

  function dutiesOf(job) {
    var d = lines(grab(job.jd, '岗位职责'));
    if (d.length) return d;
    var plain = (job.jd || '').split(/\n/).filter(function (x) { return x && x.indexOf('【') !== 0; }).join('');
    var arr = plain.split(/[。；]/).map(function (x) { return x.trim(); }).filter(function (x) { return x.length > 6; });
    return arr.slice(0, 5);
  }

  function reqsOf(job) {
    var r = lines(grab(job.jd, '任职要求'));
    if (r.length) return r;
    var out = [];
    if (job.edu && job.edu !== '不限') out.push(job.edu + '学历' + (job.major ? '，' + job.major.replace(/等相关专业$/, '') + '等相关专业' : ''));
    if (job.years) out.push(job.years + ' 年以上相关工作经验');
    if ((job.skills || []).length) out.push('熟悉 ' + job.skills.join('、') + ' 等技术方向');
    return out;
  }

  function meta(job, opts) {
    var rows = [];
    rows.push(['岗位名称', job.title]);
    rows.push(['所属部门', job.dept || '—']);
    if (job.team) rows.push(['项目团队', job.team]);
    rows.push(['招聘人数', (job.headcount || 1) + ' 人']);
    if (job.hireType) rows.push(['招聘类型', job.hireType]);
    if (job.edu) rows.push(['学历要求', job.edu]);
    if (job.years) rows.push(['经验要求', job.years + ' 年以上']);
    if (opts.salary && job.salary) rows.push(['薪酬范围', job.salary + '/月']);
    if (job.major) rows.push(['专业方向', job.major]);
    if ((job.skills || []).length) rows.push(['技术方向', job.skills.join('、')]);
    return rows;
  }

  function contactBlock(opts) {
    var c = (opts.contact || '').trim();
    if (!c) return '请将简历发送至（请填写投递邮箱），邮件主题：应聘岗位 + 姓名 + 学历。';
    return /@/.test(c)
      ? '请将个人简历发送至 ' + c + '，邮件主题命名为「应聘岗位 + 姓名 + 学历」。'
      : '联系人：' + c + '（请补充投递邮箱或联系电话）。';
  }

  function build(job, opts) {
    opts = opts || {};
    var style = opts.style || 'formal';
    var duty = dutiesOf(job), req = reqsOf(job);
    var out = [];

    if (style === 'formal') {
      out.push(UNIT);
      out.push('2026 年' + job.title + '招聘公告');
      out.push('');
      out.push('一、招聘岗位');
      meta(job, opts).forEach(function (r) { out.push(r[0] + '：' + r[1]); });
      out.push('');
      out.push('二、岗位职责');
      if (duty.length) duty.forEach(function (x, i) { out.push((i + 1) + '. ' + x + '；'); });
      else out.push('1. 承担岗位相关业务与科研工作；');
      out.push('');
      out.push('三、任职要求');
      if (req.length) req.forEach(function (x, i) { out.push((i + 1) + '. ' + x + '；'); });
      else out.push('1. 具备岗位所需专业背景与能力；');
      out.push('');
      if (opts.welfare) {
        out.push('四、薪酬福利');
        out.push(opts.welfareText || DEFAULT_WELFARE);
        out.push('');
      }
      out.push((opts.welfare ? '五' : '四') + '、应聘方式');
      out.push(contactBlock(opts));
      if (opts.deadline) out.push('报名截止时间：' + opts.deadline + '。');
      if (job.note) out.push('备注：' + job.note);
      out.push('');
      out.push(UNIT + '人力资源部');
    } else if (style === 'brief') {
      out.push('【' + UNIT + '】招聘 · ' + job.title);
      out.push('');
      out.push('📍 工作地点：' + CITY);
      out.push('🏢 所属部门：' + (job.dept || '—') + (job.team ? '（' + job.team + '）' : ''));
      out.push('👥 招聘人数：' + (job.headcount || 1) + ' 人' + (job.hireType ? '｜' + job.hireType : ''));
      out.push('🎓 学历要求：' + (job.edu || '不限') + (job.years ? '｜' + job.years + ' 年以上经验' : ''));
      if (opts.salary && job.salary) out.push('💰 薪酬范围：' + job.salary + '/月');
      if (job.major) out.push('🧩 专业方向：' + job.major);
      if ((job.skills || []).length) out.push('🛠 技术方向：' + job.skills.join('、'));
      out.push('');
      out.push('✅ 岗位职责');
      (duty.length ? duty : ['承担岗位相关业务与科研工作']).forEach(function (x) { out.push('· ' + x); });
      out.push('');
      out.push('✅ 任职要求');
      (req.length ? req : ['具备岗位所需专业背景与能力']).forEach(function (x) { out.push('· ' + x); });
      if (opts.welfare) {
        out.push('');
        out.push('🎁 福利待遇');
        out.push((opts.welfareText || DEFAULT_WELFARE));
      }
      out.push('');
      out.push('📮 投递方式');
      out.push(contactBlock(opts));
      if (opts.deadline) out.push('⏰ 截止时间：' + opts.deadline);
    } else {
      out.push('🔥 ' + UNIT + '正在招人｜' + job.title);
      out.push('');
      out.push((job.dept || '') + (job.team ? ' · ' + job.team : '') + '，招 ' + (job.headcount || 1) + ' 人，'
        + (job.edu || '学历不限') + (job.years ? '，' + job.years + ' 年以上经验' : '') + '。');
      if (opts.salary && job.salary) out.push('薪资 ' + job.salary + '/月，' + (opts.welfare ? '五险一金 + 科研平台资源' : '待遇面议') + '。');
      if ((job.skills || []).length) out.push('主要方向：' + job.skills.slice(0, 4).join('、') + '。');
      out.push('');
      out.push('简历投递：' + (opts.contact ? opts.contact : '（请填写邮箱）'));
      out.push('');
      out.push('#招聘 #' + CITY + ' #' + (job.dept || '科研院所') + ' #' + job.title);
    }
    return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  /* ---------------- 生成弹窗 ---------------- */
  function open(job) {
    if (!job) return;
    var host = document.getElementById('modal-host');
    var st = { style: 'formal', salary: true, welfare: true, contact: '', deadline: '' };

    var mask = document.createElement('div');
    mask.className = 'modal-mask';
    mask.innerHTML = ''
      + '<div class="modal wide" role="dialog" aria-modal="true">'
      + '<div class="mh">辅助生成招聘简章 · ' + S.esc(job.title) + '</div>'
      + '<div class="mb">'
      + '<div class="row">'
      + '<div class="field"><label>文案风格</label><select id="p-style">'
      + STYLES.map(function (s) { return '<option value="' + s.k + '">' + s.label + '</option>'; }).join('')
      + '</select></div>'
      + '<div class="field"><label>投递邮箱 / 联系人</label><input type="text" id="p-contact" placeholder="如：hr@example.com"></div>'
      + '</div>'
      + '<div class="row">'
      + '<div class="field"><label>报名截止时间</label><input type="text" id="p-deadline" placeholder="如：2026-12-31（可留空）"></div>'
      + '<div class="field"><label>福利说明</label><input type="text" id="p-welfare" placeholder="留空使用默认福利表述"></div>'
      + '</div>'
      + '<div class="row tight" style="gap:18px;margin:2px 0 10px">'
      + '<label class="sub" style="display:flex;align-items:center;gap:6px"><input type="checkbox" id="p-salary" checked> 展示薪酬范围</label>'
      + '<label class="sub" style="display:flex;align-items:center;gap:6px"><input type="checkbox" id="p-welfare-on" checked> 包含福利段落</label>'
      + '</div>'
      + '<div class="field"><label>简章正文（可直接编辑）</label>'
      + '<textarea id="p-text" class="poster-ta" spellcheck="false"></textarea></div>'
      + '<div class="tip">发布前请核对薪酬与投递方式。</div>'
      + '</div>'
      + '<div class="mf">'
      + '<button class="btn" data-act="cancel">关闭</button>'
      + '<button class="btn" id="p-copy">复制全文</button>'
      + '<button class="btn primary" id="p-dl">下载 .md</button>'
      + '</div></div>';
    host.appendChild(mask);

    var ta = mask.querySelector('#p-text');
    function regen() {
      st.style = mask.querySelector('#p-style').value;
      st.salary = mask.querySelector('#p-salary').checked;
      st.welfare = mask.querySelector('#p-welfare-on').checked;
      st.contact = mask.querySelector('#p-contact').value;
      st.deadline = mask.querySelector('#p-deadline').value.trim();
      st.welfareText = mask.querySelector('#p-welfare').value.trim();
      ta.value = build(job, st);
    }
    regen();
    ['p-style', 'p-salary', 'p-welfare-on', 'p-contact', 'p-deadline', 'p-welfare'].forEach(function (id) {
      var el = mask.querySelector('#' + id);
      el.addEventListener(el.tagName === 'INPUT' && el.type === 'text' ? 'input' : 'change', regen);
    });

    mask.querySelector('#p-copy').addEventListener('click', function () {
      U.copy(ta.value);
    });
    mask.querySelector('#p-dl').addEventListener('click', function () {
      U.download('招聘简章-' + job.title + '.md', ta.value, 'text/markdown');
      U.toast('简章已下载', 'ok');
    });
    mask.addEventListener('click', function (ev) {
      if (ev.target === mask || (ev.target.getAttribute && ev.target.getAttribute('data-act') === 'cancel')) mask.remove();
    });
    return { close: function () { mask.remove(); } };
  }

  /* ---------------- 多岗位合并简章 ---------------- */
  function tableRows(jobs, opts) {
    var out = ['| 序号 | 岗位名称 | 所属部门 | 招聘人数 | 学历要求 | 经验要求 | 薪酬范围 |',
               '| --- | --- | --- | --- | --- | --- | --- |'];
    jobs.forEach(function (j, i) {
      out.push('| ' + (i + 1) + ' | ' + j.title + ' | ' + (j.dept || '—') + ' | ' + (j.headcount || 1) + ' 人 | '
        + (j.edu || '不限') + ' | ' + (j.years ? j.years + ' 年以上' : '不限') + ' | '
        + (opts.salary && j.salary ? j.salary + '/月' : '面议') + ' |');
    });
    return out;
  }

  function jobBlock(j, idx, opts) {
    var duty = dutiesOf(j), req = reqsOf(j), out = [];
    out.push('（' + idx + '）' + j.title + '（' + (j.dept || '—') + (j.team ? ' · ' + j.team : '') + '，' + (j.headcount || 1) + ' 人）');
    out.push('岗位职责：');
    (duty.length ? duty : ['承担岗位相关业务与科研工作']).forEach(function (x, i) { out.push((i + 1) + '. ' + x + '；'); });
    out.push('任职要求：');
    (req.length ? req : ['具备岗位所需专业背景与能力']).forEach(function (x, i) { out.push((i + 1) + '. ' + x + '；'); });
    return out;
  }

  function uniqSkills(jobs) {
    var seen = {}, out = [];
    jobs.forEach(function (j) {
      (j.skills || []).forEach(function (k) { if (!seen[k]) { seen[k] = 1; out.push(k); } });
    });
    return out;
  }

  function buildMany(jobs, opts) {
    opts = opts || {};
    jobs = jobs || [];
    if (!jobs.length) return '';
    var style = opts.style || 'formal';
    var total = jobs.reduce(function (a, j) { return a + (j.headcount || 0); }, 0);
    var out = [];

    if (style === 'formal') {
      out.push(UNIT);
      out.push('2026 年公开招聘公告');
      out.push('');
      out.push('一、招聘岗位');
      out.push('本次公开招聘共 ' + jobs.length + ' 个岗位，计划招聘 ' + total + ' 人，具体岗位如下：');
      out.push('');
      out = out.concat(tableRows(jobs, opts));
      out.push('');
      out.push('二、岗位职责与任职要求');
      jobs.forEach(function (j, i) { out = out.concat(jobBlock(j, i + 1, opts)); out.push(''); });
      if (opts.welfare) {
        out.push('三、薪酬福利');
        out.push(opts.welfareText || DEFAULT_WELFARE);
        out.push('');
      }
      out.push((opts.welfare ? '四' : '三') + '、应聘方式');
      out.push(contactBlock(opts));
      out.push('投递时请在邮件主题中注明应聘岗位名称，可同时申报多个岗位。');
      if (opts.deadline) out.push('报名截止时间：' + opts.deadline + '。');
    } else if (style === 'brief') {
      out.push('【' + UNIT + '】2026 年招聘 · ' + jobs.length + ' 个岗位 共 ' + total + ' 人');
      out.push('');
      out.push('📍 工作地点：' + CITY);
      out.push('');
      jobs.forEach(function (j, i) {
        out.push('—— ' + (i + 1) + '. ' + j.title + ' ——');
        out.push('部门：' + (j.dept || '—') + (j.team ? '（' + j.team + '）' : ''));
        out.push('人数：' + (j.headcount || 1) + ' 人' + (j.hireType ? '｜' + j.hireType : ''));
        out.push('要求：' + (j.edu || '不限') + (j.years ? '｜' + j.years + ' 年以上经验' : ''));
        if (opts.salary && j.salary) out.push('薪酬：' + j.salary + '/月');
        if ((j.skills || []).length) out.push('方向：' + j.skills.slice(0, 4).join('、'));
        out.push('职责：');
        (dutiesOf(j).length ? dutiesOf(j) : ['承担岗位相关业务与科研工作']).slice(0, 4).forEach(function (x) { out.push('· ' + x); });
        out.push('');
      });
      if (opts.welfare) {
        out.push('🎁 福利待遇');
        out.push(opts.welfareText || DEFAULT_WELFARE);
        out.push('');
      }
      out.push('📮 投递方式');
      out.push(contactBlock(opts));
      if (opts.deadline) out.push('⏰ 截止时间：' + opts.deadline);
    } else {
      out.push('🔥 ' + UNIT + ' 2026 年招聘｜' + jobs.length + ' 个岗位 共 ' + total + ' 人');
      out.push('');
      jobs.forEach(function (j) {
        out.push('· ' + j.title + '（' + (j.dept || '') + '）' + (j.headcount || 1) + ' 人｜'
          + (j.edu || '不限') + (j.years ? '｜' + j.years + ' 年以上' : '')
          + (opts.salary && j.salary ? '｜' + j.salary : ''));
      });
      out.push('');
      var sk = uniqSkills(jobs);
      if (sk.length) out.push('方向涵盖：' + sk.slice(0, 8).join('、') + '。');
      if (opts.welfare) out.push('五险一金 + 科研平台资源 + 职称晋升通道。');
      out.push('');
      out.push('简历投递：' + (opts.contact ? opts.contact : '（请填写邮箱）'));
      out.push('');
      out.push('#招聘 #' + CITY + ' #科研院所 #' + (jobs[0].dept || ''));
    }
    return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  /* ---------------- 招聘简章页面 ---------------- */
  var picked = {};

  function page(mount) {
    var st = S.get();
    var jobs = st.jobs || [];
    var opts = { style: 'formal', salary: true, welfare: true, contact: '', deadline: '', welfareText: '' };

    if (!jobs.length) {
    mount.innerHTML = '<div class="page-head"><div><h2>招聘简章</h2></div></div>'
        + '<div class="card"><div class="card-b"><div class="empty">' + U.icon('empty')
        + '<p>暂无可选岗位</p><div class="sub">请先到「招聘岗位」登记岗位需求</div></div></div></div>';
      return;
    }

    var groups = {};
    jobs.forEach(function (j) {
      var k = j.dept || '未分组';
      (groups[k] = groups[k] || []).push(j);
    });

    var listHtml = '';
    Object.keys(groups).forEach(function (dept) {
      listHtml += '<div class="pick-group"><div class="pick-dept"><span>' + S.esc(dept) + '</span>'
        + '<button class="btn ghost sm" data-dept="' + S.esc(dept) + '">全选</button></div>';
      groups[dept].forEach(function (j) {
        listHtml += '<label class="pick-item"><input type="checkbox" data-job="' + j.id + '"' + (picked[j.id] ? ' checked' : '') + '>'
          + '<span><span class="b">' + S.esc(j.title) + '</span>'
          + '<span class="sub">' + (j.headcount || 1) + ' 人 · ' + S.esc(j.edu || '不限')
          + (j.salary ? ' · ' + S.esc(j.salary) : '') + '</span></span></label>';
      });
      listHtml += '</div>';
    });

    mount.innerHTML = ''
      + '<div class="page-head"><div><h2>招聘简章</h2>'
      + '<p>勾选岗位生成整份简章</p></div>'
      + '<button class="btn" id="ps-jobs">' + U.icon('briefcase') + '前往招聘岗位</button></div>'
      + '<div class="psplit">'
      + '<div class="card"><div class="card-h"><h3>选择岗位</h3>'
      + '<span class="hint" id="ps-count">已选 0 个</span></div>'
      + '<div class="card-b">'
      + '<div class="row tight" style="margin-bottom:10px">'
      + '<button class="btn sm" id="ps-all">全选</button>'
      + '<button class="btn sm" id="ps-none">清空</button>'
      + '<button class="btn sm" id="ps-plan">仅 2026 计划</button></div>'
      + '<div class="pick-list">' + listHtml + '</div>'
      + '</div></div>'
      + '<div class="card"><div class="card-h"><h3>简章设置与预览</h3>'
      + '<span class="hint">内容可编辑</span></div><div class="card-b">'
      + '<div class="row"><div class="field"><label>文案风格</label><select id="ps-style">'
      + STYLES.map(function (x) { return '<option value="' + x.k + '">' + x.label + '</option>'; }).join('')
      + '</select></div>'
      + '<div class="field"><label>投递邮箱 / 联系人</label><input type="text" id="ps-contact" placeholder="如：hr@example.com"></div></div>'
      + '<div class="row"><div class="field"><label>报名截止时间</label><input type="text" id="ps-deadline" placeholder="如：2026-12-31（可留空）"></div>'
      + '<div class="field"><label>福利说明</label><input type="text" id="ps-welfare" placeholder="留空使用默认表述"></div></div>'
      + '<div class="row tight" style="gap:18px;margin:2px 0 10px">'
      + '<label class="sub" style="display:flex;align-items:center;gap:6px"><input type="checkbox" id="ps-salary" checked> 展示薪酬范围</label>'
      + '<label class="sub" style="display:flex;align-items:center;gap:6px"><input type="checkbox" id="ps-welfare-on" checked> 包含福利段落</label>'
      + '</div>'
      + '<div class="field"><label>简章正文</label><textarea id="ps-text" class="poster-ta" spellcheck="false" placeholder="勾选左侧岗位后自动生成"></textarea></div>'
      + '<div class="row tight" style="margin-top:10px">'
      + '<button class="btn" id="ps-copy">复制全文</button>'
      + '<button class="btn primary" id="ps-dl">下载 .md</button></div>'
      + '<div class="tip">发布前请核对薪酬与投递方式。</div>'
      + '</div></div></div>';

    var ta = mount.querySelector('#ps-text');
    function sel() { return jobs.filter(function (j) { return picked[j.id]; }); }
    function regen() {
      opts.style = mount.querySelector('#ps-style').value;
      opts.salary = mount.querySelector('#ps-salary').checked;
      opts.welfare = mount.querySelector('#ps-welfare-on').checked;
      opts.contact = mount.querySelector('#ps-contact').value;
      opts.deadline = mount.querySelector('#ps-deadline').value.trim();
      opts.welfareText = mount.querySelector('#ps-welfare').value.trim();
      var s = sel();
      mount.querySelector('#ps-count').textContent = '已选 ' + s.length + ' 个 · 计划 '
        + s.reduce(function (a, j) { return a + (j.headcount || 0); }, 0) + ' 人';
      ta.value = s.length ? buildMany(s, opts) : '';
      ta.placeholder = s.length ? '' : '请先在左侧勾选岗位';
    }
    regen();

    mount.querySelectorAll('[data-job]').forEach(function (cb) {
      cb.addEventListener('change', function () {
        picked[cb.getAttribute('data-job')] = cb.checked;
        regen();
      });
    });
    mount.querySelectorAll('[data-dept]').forEach(function (b) {
      b.addEventListener('click', function () {
        var dept = b.getAttribute('data-dept');
        jobs.forEach(function (j) { if ((j.dept || '未分组') === dept) picked[j.id] = true; });
        page(mount);
      });
    });
    mount.querySelector('#ps-all').addEventListener('click', function () {
      jobs.forEach(function (j) { picked[j.id] = true; }); page(mount);
    });
    mount.querySelector('#ps-none').addEventListener('click', function () {
      picked = {}; page(mount);
    });
    mount.querySelector('#ps-plan').addEventListener('click', function () {
      picked = {};
      jobs.forEach(function (j) { if (j.planNo) picked[j.id] = true; }); page(mount);
    });
    mount.querySelector('#ps-jobs').addEventListener('click', function () { global.App.go('#/hr/jobs'); });
    ['ps-style', 'ps-salary', 'ps-welfare-on', 'ps-contact', 'ps-deadline', 'ps-welfare'].forEach(function (id) {
      var el = mount.querySelector('#' + id);
      el.addEventListener(el.type === 'text' ? 'input' : 'change', regen);
    });
    mount.querySelector('#ps-copy').addEventListener('click', function () {
      if (!ta.value) { U.toast('请先勾选岗位'); return; }
      U.copy(ta.value);
    });
    mount.querySelector('#ps-dl').addEventListener('click', function () {
      if (!ta.value) { U.toast('请先勾选岗位'); return; }
      U.download('招聘简章-' + sel().length + '个岗位.md', ta.value, 'text/markdown');
      U.toast('简章已下载', 'ok');
    });
  }

  global.Poster = { build: build, buildMany: buildMany, open: open, page: page, STYLES: STYLES, UNIT: UNIT };
})(window);

