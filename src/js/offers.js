/* Offer 与入职：录用通知书（模板生成 / 发邮件 / 下载打印）+ 回复与报到跟踪 + 入职台账
 *
 * 数据落点：云表 ri_offers，一条 = 某候选人的一份录用通知与入职跟踪记录。
 *   approvalId        关联的录用审批单（approvals）
 *   replyDeadline     回传截止日期（默认审批通过 + 7 天）
 *   mailTo/Subject/Body  发出时的收件人与正文快照
 *   checklist         入职材料勾选（JSON 数组）
 *   onboardedAt       实际入职时间（ISO），与 onboardDate（约定报到日期）区分
 *
 * 通知书正文 = 固定长文案（照抄 docx 模板）+ 4 个占位符（姓名、岗位、回传截止日、落款日期），
 * 回传邮箱与落款联系人/电话取「落款联系人」列表里选中的那一位（contacts.js），
 * 列表存在云表 ri_offer_contacts，人事共用一份，可维护多位并设默认。
 */
(function (global) {
  'use strict';

  var S = global.Store, U = global.UI;
  var HR = global.HR = global.HR || {};
  var Offers = global.Offers = {};

  function e(v) { return S.esc(v == null ? '' : String(v)); }
  function A() { return global.AppAuth; }
  function isHR() { return !!(A() && A().isHR()); }
  /* 通知书的发出、接受/拒绝、报到与入职台账都是人事动作：团队负责人只读（AC-27.1），
     面试官连页面都进不来（路由守卫按 offers 档）。 */
  function denyWrite() { U.toast('只有 HR 可以操作录用通知书与入职', 'warn'); }
  function me() { var s = A() && A().current(); return s ? s.u : ''; }
  function nowIso() { return new Date().toISOString(); }

  var STATUS = ['草稿', '已发出', '已接受', '已拒绝'];
  var ONBOARD = ['待入职', '已入职', '放弃'];
  Offers.STATUS = STATUS;

  /* 存量数据里的「草拟」按「草稿」显示，不改库 */
  function stOf(o) {
    var s = o && o.status ? String(o.status) : '草稿';
    return s === '草拟' ? '草稿' : s;
  }
  function stCls(s) { return s === '已接受' ? 'ok' : s === '已拒绝' ? 'danger' : s === '已发出' ? 'warn' : 'gray'; }

  /* ---------------- 通知书的固定内容 ---------------- */
  /* 落款联系人（回传邮箱 / 联系人 / 电话 / 落款单位）在 contacts.js：云端共享一份列表，
     发通知书时选一位。这里只做「拿不到模块时不炸」的兜底，正常路径永远走 OfferContacts。 */
  function contacts() { return global.OfferContacts || null; }
  var FALLBACK_CT = { name: '张老师', title: '人事办', phone: '000-0000-0000', email: 'hr@example.com', org: '示例研究院' };
  function pickCt(id) {
    var C = contacts();
    return (C && C.pick(id)) || FALLBACK_CT;
  }
  var CHECKS = [
    '身份证原件及复印件 5 份',
    '高等教育各阶段毕业证、学位证原件及复印件各 2 份',
    '纸质版简历 2 份',
    '离职证明（全职）/ 工作证明（兼职）原件及复印件 1 份',
    '职称证书、职业资格证书（如有）原件及复印件各 1 份',
    '近期免冠 1 寸白底彩色证件照 5 份',
    '入职体检报告原件（三甲医院出具，入职时间前一个月内）',
    '工资卡复印件',
    '电子材料已打包（姓名+部门）发送至 hr@example.com'
  ];
  Offers.CHECKS = CHECKS;

  var WELCOME = [
    '示例研究院（以下简称"研究院"）是一家聚焦数据要素与人工智能领域的研发机构，坐落于示例市高新区。',
    '研究院致力于数据基础设施、数据安全与行业智能化方向的研究与产品落地，拥有开放的技术平台与跨学科团队。',
    '研究院使命：用数据技术赋能产业升级',
    '研究院愿景：成为数据智能领域有影响力的创新机构',
    '研究院价值观：创新、协作、务实、精进',
    '示例研究院有着完善的人才培养机制与广阔的职业发展空间，期待你在这里施展才华，与团队共同成长。'
  ];

  var GUIDE = [
    '请您于报到当日携带以下全部材料前往 人事部（1 号楼 2 层） 办理入职手续。',
    '入职材料清单：',
    '1、身份证原件及复印件5份；',
    '2、高等教育各阶段毕业证、学位证原件及复印件各2份；',
    '3、纸质版简历2份；',
    '4、全职人员单位离职证明原件及复印件1份，兼职人员单位工作证明原件及复印件1份；',
    '5、职称证书（如有）、职业资格证书（如有）原件及复印件各1份；',
    '6、近期免冠1寸白底彩色证件照5份；',
    '7、入职体检报告原件（三甲医院出具，体检时间为入职时间前一个月内，体检项目含内科、外科、肝功能、DR胸片、血常规、心电图。）',
    '8、工资卡复印件。',
    '请将证件、证书（学历学位证书、职称证书、职业资格证书、技能等级证书等）扫描电子文档（PDF格式）、简历、入职信息登记表、人员信息表、2寸白底证件照电子档（JPG格式 3.5*5.3cm；用于工牌制作）、最高学历的学信网验证、学籍信息等材料入职前打包（文件命名：姓名+部门）发送至指定邮箱hr@example.com。',
    '入职时间一般为每周一、每周三上午9:30 - 10:30，如有特殊情况，请提前联系。当月15日之后入职，来不及办理当月社保新增，一般在次月进行新增。',
    '(注明：若您提供的上述资料与您之前在应聘我院过程中提供的相关信息不符，或者在报到之前有违诚实守信、遵纪守法等情形，我单位有权不与您建立劳动关系。)'
  ];

  var ARCHIVE = [
    '党员关系的转移',
    '接收单位：中共示例研究院委员会',
    '党组织代码：000000000000',
    '党组织名称：中共示例研究院委员会',
    '',
    '团员关系的转移',
    '团组织名称：示例研究院团总支',
    '',
    '档案的接收',
    '档案接收单位：示例研究院',
    '档案接收地址：示例市示例区示例路1号',
    '邮编：000000',
    '电话：000-0000-0000',
    '接收人：王芳'
  ];

  function fmtCn(ms) {
    if (ms == null || ms === '') return '';
    var d = new Date(typeof ms === 'number' ? ms : String(ms));
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }
  Offers.fmtCn = fmtCn;

  function plusDays(ms, n) {
    return ms + n * 86400000;
  }
  Offers.plusDays = plusDays;

  /* 4 个占位符：姓名、岗位、回传截止日、落款日期；落款联系人由 opts.contact 指定（缺省取默认那位） */
  Offers.build = function (opts) {
    var o = opts || {};
    var ct = (o.contact && (o.contact.name || o.contact.email)) ? o.contact : pickCt(o.contactId);
    var name = String(o.name || '').trim();
    var post = String(o.jobTitle || '').trim();
    var dl = fmtCn(o.replyDeadline);
    var sign = fmtCn(o.signDate || Date.now());
    var lines = [];
    var lines = [];
    lines.push('录 用 通 知 书');
    lines.push('');
    lines.push('尊敬的 ' + (name || '____') + '：');
    lines.push('');
    lines.push('我们很高兴的通知您，您已通过我院的面试考核，现拟录用您担任  ' + (post || '____') + '  岗位。');
    lines.push('入职需提供资料详见“入职须知”。');
    lines.push('我们希望您能仔细阅读相关内容后，在下方签字确认，并于 ' + dl + ' 前将签字版回传至邮箱（'
      + ct.email + '），逾期视为您自动放弃入职邀请，本通知失效。如有疑问，请向我院人事办垂询（'
      + ct.name + '，' + ct.phone + '）。特别提示：本通知书的生效是以您向我院提供的信息全面、真实为前提。'
      + '您对本通知书的确认并不表示双方劳动关系的建立，只有在您按照本通知书的要求报到、'
      + '按照入职须知中提供的入职材料真实有效的前提下，才具备签订劳动合同的条件，'
      + '双方劳动关系的建立以及具体的权利义务最终以我院与您签订的劳动合同为准。');
    lines.push('');
    lines.push(ct.org || '示例研究院');
    lines.push(sign);
    lines.push('');
    lines.push('本人已仔细阅读示例研究院的录用通知书，理解并接受上述内容。同时，我将遵照研究院要求，于_____年___月___日到研究院报到。');
    lines.push('报到地址：示例市示例区示例路1号1号楼2层。');
    lines.push('签名/身份证号：');
    lines.push('日期：');
    lines.push('');
    lines.push('入 职 欢 迎 信');
    lines.push('');
    WELCOME.forEach(function (t) { lines.push(t); });
    lines.push('');
    lines.push('入 职 须 知');
    lines.push('');
    GUIDE.forEach(function (t) { lines.push(t); });
    lines.push('');
    lines.push('入 职 须 知');
    lines.push('');
    ARCHIVE.forEach(function (t) { lines.push(t); });
    return lines.join('\n');
  };

  Offers.subject = function (opts) {
    var o = opts || {};
    return '录用通知书 · 示例研究院 · ' + (o.name || '') + '（' + (o.jobTitle || '') + '）';
  };

  /* ---------------- 文书渲染与输出 ---------------- */
  function docBody(text) {
    var parts = String(text || '').split('\n');
    var out = '', seen = false;
    parts.forEach(function (t) {
      var s = t.trim();
      /* 通知书标题（正文第一行）用 h1；欢迎信与两段入职须知各自另起一页 */
      if (/^录\s*用\s*通\s*知\s*书$/.test(s)) {
        out += '<h1>录 用 通 知 书</h1>';
        seen = true;
        return;
      }
      if (s === '入 职 欢 迎 信' || s === '入 职 须 知') {
        if (seen) out += '<div class="doc-pg"></div>';
        seen = true;
        out += '<h2>' + e(s) + '</h2>';
        return;
      }
      if (s === '') { out += '<p class="doc-gap">&nbsp;</p>'; return; }
      out += '<p>' + e(t) + '</p>';
    });
    return out;
  }
  Offers.docHtml = function (o, text) {
    var title = '录用通知书 · ' + ((o && o.candidateName) || '');
    return U.docWrap(title, docBody(text), false);
  };

  Offers.print = function (o) {
    U.printDoc(Offers.docHtml(o, o.mailBody || Offers.build({
      name: o.candidateName, jobTitle: o.jobTitle, replyDeadline: o.replyDeadline
    })));
  };

  Offers.download = function (o) {
    var stamp = new Date();
    var name = '录用通知书-' + (o.candidateName || '候选人') + '-'
      + stamp.getFullYear() + ('0' + (stamp.getMonth() + 1)).slice(-2) + ('0' + stamp.getDate()).slice(-2) + '.html';
    U.saveDoc(name, Offers.docHtml(o, o.mailBody || Offers.build({
      name: o.candidateName, jobTitle: o.jobTitle, replyDeadline: o.replyDeadline
    })));
    U.toast('已下载，可用浏览器打开后打印或另存 PDF', 'ok');
  };

  /* ---------------- 生成 / 保存草稿 ---------------- */
  function approvalOf(candId) {
    return global.Approval ? global.Approval.local(candId) : null;
  }
  function approvedOf(candId) {
    var a = approvalOf(candId);
    return a && a.status === '已通过' ? a : null;
  }

  Offers.generate = function (candId, done) {
    if (!isHR()) { U.toast('只有 HR 可以生成录用通知书', 'warn'); return; }
    var c = S.candidateById(candId);
    if (!c) { U.toast('候选人不存在', 'warn'); return; }
    var ap = approvedOf(candId);
    if (!ap) { U.toast('该候选人的录用审批还没标记「已通过」', 'warn'); return; }
    var old = S.offerByCandidate(candId);
    var deadline = (old && old.replyDeadline) || plusDays(Date.now(), 7);
    var post = (old && old.jobTitle) || c.jobTitle || ap.jobTitle || '';
    var C = contacts();
    /* 先确保联系人列表已装（从审批页进来的路径没有 DB.scope 预装），再生成正文 */
    (C && C.ensure ? function (next) { C.ensure(next); } : function (next) { next(); })(function () {
      var text = Offers.build({ name: c.name, jobTitle: post, replyDeadline: deadline });
      openEditor(old, c, ap, {
        to: (old && old.mailTo) || c.email || '',
        subject: (old && old.mailSubject) || Offers.subject({ name: c.name, jobTitle: post }),
        body: (old && old.mailBody) || text,
        deadline: deadline,
        done: done
      });
    });
  };

  /* 编辑器 = 预览 + 可微调 + 发送（AC-21.2 / AC-22.1） */
  function ctInfo(ct) {
    return '回传邮箱 ' + e(ct.email) + '　·　联系人 ' + e(ct.name) + '　·　' + e(ct.phone)
      + '<br>发信使用本机记住的邮箱账号与授权码';
  }

  /* 下拉选项：云端列表 > 兜底一位；正文里那位若还没保存到云端，先给它一个临时选项 */
  function ctOptions(sel) {
    var C = contacts();
    var rows = C ? C.list() : [FALLBACK_CT];
    var out = [];
    rows.forEach(function (x) {
      var id = x.id || '';
      out.push('<option value="' + e(id) + '"' + (sel && (sel.id || '') === id ? ' selected' : '') + '>'
        + e(x.name) + (x.title ? '（' + e(x.title) + '）' : '') + ' · ' + e(x.phone) + '</option>');
    });
    if (sel && !sel.id) {
      out.unshift('<option value="" selected>' + e(sel.name) + ' · ' + e(sel.phone) + '（未保存）</option>');
    }
    return out.join('');
  }

  function modalEl() {
    var host = global.document && global.document.getElementById('modal-host');
    if (!host) return null;
    return host.lastElementChild;
  }

  function openEditor(o, c, ap, opts) {
    var C = contacts();
    var post = (ap && ap.jobTitle) || c.jobTitle || '';
    var ctNow = (C && C.matchBody(opts.body)) || pickCt('');
    var html = '<div class="row">'
      + '<div class="field"><label>收件人邮箱<span class="req">*</span></label>'
      + '<input type="text" id="of-to" value="' + e(opts.to) + '" placeholder="如：candidate@example.com"></div>'
      + '<div class="field"><label>回传截止日期</label>'
      + '<input type="date" id="of-dl" value="' + isoDate(opts.deadline) + '"></div>'
      + '</div>'
      + '<div class="row">'
      + '<div class="field"><label>落款联系人<span class="req">*</span></label>'
      + '<select id="of-ct" data-prev="' + e(ctNow.id || '') + '">' + ctOptions(ctNow) + '</select></div>'
      + '<div class="field"><label>正文里将写入</label><div class="sub" id="of-ct-info">' + ctInfo(ctNow) + '</div></div>'
      + '</div>'
      + '<div class="field"><label>邮件主题</label>'
      + '<input type="text" id="of-sub" value="' + e(opts.subject) + '"></div>'
      + '<div class="field"><label>通知书正文（可直接微调，保存的是这一份快照）</label>'
      + '<textarea id="of-body" rows="16" class="mono">' + e(opts.body) + '</textarea></div>';

    U.modal({
      title: '录用通知书 · ' + (c.name || ''),
      wide: true,
      html: html,
      okText: '保存草稿',
      cancelText: '关闭',
      onOk: function () {
        var v = function (id) { var el = document.getElementById(id); return el ? String(el.value || '') : ''; };
        var to = v('of-to').trim();
        var sub = v('of-sub').trim() || Offers.subject({ name: c.name, jobTitle: c.jobTitle });
        var body = v('of-body');
        var dl = v('of-dl');
        if (!body.trim()) { U.toast('通知书正文不能为空', 'warn'); return false; }
        var payload = {
          candidateId: c.id, candidateName: c.name || '',
          jobId: c.jobId || '', jobTitle: (ap && ap.jobTitle) || c.jobTitle || '',
          approvalId: (ap && ap.id) || '',
          replyDeadline: dl ? new Date(dl + 'T00:00:00').getTime() : null,
          mailTo: to, mailSubject: sub, mailBody: body,
          operator: me()
        };
        if (o) {
          S.updateOffer(o.id, payload);
        } else {
          payload.salary = (ap && ap.baseSalary) || null;
          payload.status = '草稿';
          payload.onboardStatus = '待入职';
          payload.months = 12;
          S.addOffer(payload);
          if (c.stage !== '待入职' && c.stage !== '已入职') S.moveStage(c.id, '待入职', '已生成录用通知书');
        }
        U.toast('通知书草稿已保存', 'ok');
        opts.done && opts.done();
        setTimeout(function () { sendFlow(S.offerByCandidate(c.id), c, opts.done); }, 60);
      }
    });

    bindCtSwitch();

    /* 换联系人：正文没手改过就整篇重出，手改过只替换那三处（落款单位行一起换），措辞一概不动 */
    function bindCtSwitch() {
      var box = modalEl();
      var sel = box && box.querySelector ? box.querySelector('#of-ct') : null;
      if (!sel || !sel.addEventListener) return;
      sel.addEventListener('change', function () {
        var prev = pickCt(sel.getAttribute('data-prev') || '');
        var next = pickCt(sel.value);
        var ta = document.getElementById('of-body');
        var dlEl = document.getElementById('of-dl');
        if (ta) {
          var dl = dlEl && dlEl.value ? new Date(dlEl.value + 'T00:00:00').getTime() : opts.deadline;
          var gen = Offers.build({ name: c.name, jobTitle: post, replyDeadline: dl, contact: prev });
          if (!ta.value.trim() || ta.value.replace(/\s+/g, '') === gen.replace(/\s+/g, '')) {
            ta.value = Offers.build({ name: c.name, jobTitle: post, replyDeadline: dl, contact: next });
          } else if (C && C.retext) {
            ta.value = C.retext(ta.value, prev, next);
          }
        }
        sel.setAttribute('data-prev', next.id || '');
        var info = document.getElementById('of-ct-info');
        if (info) info.innerHTML = ctInfo(next);
      });
    }
  }

  function isoDate(ms) {
    if (ms == null || ms === '') return '';
    var d = new Date(typeof ms === 'number' ? ms : String(ms));
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  Offers.isoDate = isoDate;

  /* 保存后紧接着问「现在发送 / 稍后」：省掉回列表再找一遍 */
  function sendFlow(o, c, done) {
    if (!o) return;
    var to = o.mailTo || c.email || '';
    U.modal({
      title: '发送录用通知书',
      html: '<div class="sub mb8">收件人：' + (to ? e(to) : '<b style="color:#b3261e">候选人没有邮箱，请先补邮箱</b>') + '</div>'
        + '<div class="sub">正文与主题已保存为快照，可稍后在列表里再次发送或修改。</div>',
      okText: to ? '立即发送' : '去补邮箱',
      cancelText: '稍后发送',
      onOk: function () {
        if (!to) { U.toast('请先在候选人资料里补邮箱', 'warn'); return; }
        Offers.send(o, done);
      }
    });
  }

  /* ---------------- 发信 ---------------- */
  function mailCfg() {
    try {
      var raw = global.localStorage && global.localStorage.getItem('ri.mailbox.cfg');
      if (raw) return JSON.parse(raw) || {};
    } catch (err) { }
    return {};
  }
  Offers.mailCfg = mailCfg;

  Offers.send = function (o, done) {
    if (!o) return;
    if (!isHR()) { denyWrite(); return; }
    var mc = mailCfg();
    if (!mc.user || !mc.code) {
      U.toast('还没配置发件邮箱：请先在「简历池 → 邮箱导入」里填账号与授权码', 'warn');
      return;
    }
    if (!o.mailTo) { U.toast('缺少收件人邮箱', 'warn'); return; }
    var c = S.candidateById(o.candidateId) || {};
    var text = o.mailBody || Offers.build({ name: c.name || o.candidateName, jobTitle: o.jobTitle, replyDeadline: o.replyDeadline });
    var C = contacts();
    var ct = (C && C.matchBody(text)) || pickCt('');
    var payload = {
      user: mc.user,
      authcode: mc.code,
      to: o.mailTo,
      subject: o.mailSubject || Offers.subject({ name: c.name || o.candidateName, jobTitle: o.jobTitle }),
      text: text,
      fromName: ct.org || '示例研究院'
    };
    U.toast('正在发送…');
    global.PlatformApi.invoke('/api/mailbox/send', 'POST', payload).then(function (d) {
      if (!d || d.ok === false) throw new Error((d && d.error) || '发送失败');
      S.updateOffer(o.id, {
        status: '已发出', sendAt: Date.now(), mailTo: o.mailTo,
        mailSubject: payload.subject, mailBody: payload.text, operator: me()
      });
      U.toast('通知书已发送到 ' + o.mailTo, 'ok');
      done && done();
    }).catch(function (ex) {
      U.toast((ex && ex.message) || '发送失败，草稿已保留', 'warn');
    });
  };

  /* ---------------- 回复与报到 ---------------- */
  function markReply(o, status, done) {
    if (!isHR()) { denyWrite(); return; }
    var payload = { status: status, replyAt: Date.now(), operator: me() };
    if (status === '已接受') payload.onboardStatus = '待入职';
    if (status === '已拒绝') payload.onboardStatus = '放弃';
    S.updateOffer(o.id, payload);
    if (status === '已拒绝') {
      var c = S.candidateById(o.candidateId);
      if (c && c.stage !== '已淘汰') S.rejectCandidate(o.candidateId, '候选人拒绝录用通知');
    }
    U.toast(status === '已接受' ? '已记录候选人接受' : '已记录候选人拒绝', 'ok');
    done && done();
  }
  Offers.markReply = markReply;

  function editOnboardDate(o, done) {
    if (!isHR()) { denyWrite(); return; }
    U.modal({
      title: '约定报到日期 · ' + (o.candidateName || ''),
      html: '<div class="field"><label>约定报到日期</label>'
        + '<input type="date" id="of-od" value="' + isoDate(o.onboardDate) + '"></div>'
        + '<div class="sub">用于到期提醒；实际到岗时间在「标记已入职」时记录。</div>',
      okText: '保存',
      onOk: function () {
        var el = document.getElementById('of-od');
        var v = el ? String(el.value || '') : '';
        S.updateOffer(o.id, { onboardDate: v ? new Date(v + 'T00:00:00').getTime() : null, operator: me() });
        U.toast('已保存报到日期', 'ok');
        done && done();
      }
    });
  }

  /* ---------------- 入职清单与台账 ---------------- */
  function checklistOf(o) {
    var raw = o && o.checklist;
    if (Array.isArray(raw) && raw.length) {
      if (typeof raw[0] === 'object') return raw;
      return CHECKS.map(function (t, i) { return { k: t, done: raw.indexOf(i) !== -1 || raw.indexOf(t) !== -1 }; });
    }
    return CHECKS.map(function (t) { return { k: t, done: false }; });
  }
  Offers.checklistOf = checklistOf;

  function openChecklist(o, done) {
    if (!isHR()) { denyWrite(); return; }
    var list = checklistOf(o);
    U.modal({
      title: '入职材料清单 · ' + (o.candidateName || ''),
      wide: true,
      html: '<div class="sub mb8">按模板 8 项材料 + 电子材料投递，逐项勾选；勾选状态随记录保存。</div>'
        + '<div class="ap-checks">' + list.map(function (it, i) {
          return '<label class="ap-check"><input type="checkbox" data-ck="' + i + '"' + (it.done ? ' checked' : '') + '>'
            + '<span>' + e(it.k) + '</span></label>';
        }).join('') + '</div>',
      okText: '保存清单',
      onOk: function () {
        var out = [];
        document.querySelectorAll('[data-ck]').forEach(function (cb) {
          var i = Number(cb.getAttribute('data-ck'));
          out.push({ k: list[i].k, done: !!cb.checked });
        });
        S.updateOffer(o.id, { checklist: out, operator: me() });
        U.toast('入职材料清单已保存（' + out.filter(function (x) { return x.done; }).length + '/' + out.length + '）', 'ok');
        done && done();
      }
    });
  }

  function markOnboard(o, done) {
    if (!isHR()) { denyWrite(); return; }
    var c = S.candidateById(o.candidateId) || { name: o.candidateName || '' };
    var job = S.jobById(c.jobId || o.jobId) || {};
    S.updateOffer(o.id, { onboardStatus: '已入职', onboardedAt: Date.now(), operator: me() });
    if (o.candidateId) S.moveStage(o.candidateId, '已入职', '已入职报到');
    /* 台账去重：同一候选人只写一条。
       这里必须查云端 —— offers 页的 scope 不装载 employees，读 store 永远是空数组，
       台账里已手工登记的候选人会被再写一条。 */
    function finish(exists) {
      if (!exists) {
        S.addEmployee({
          candidateId: o.candidateId || '',
          name: c.name || o.candidateName || '',
          dept: job.dept || '',
          jobId: c.jobId || o.jobId || '',
          onboardDate: o.onboardDate || Date.now(),
          phone: c.phone || '',
          email: c.email || '',
          status: '在职'
        });
      }
      U.toast(exists ? '已标记入职（员工台账已有记录）' : '已标记入职并写入员工台账', 'ok');
      done && done();
    }
    if (o.candidateId && global.DB && global.DB.list) {
      global.DB.list('employees', { where: { candidateId: o.candidateId }, limit: 1 })
        .then(function (rows) { finish(!!(rows && rows.length)); }, function () { finish(false); });
    } else {
      finish(false);
    }
  }

  /* ---------------- 落款联系人 ---------------- */
  /* 打开「落款联系人」列表管理（云端共享一份，可维护多位并设默认）。入口只对 HR/admin 渲染。 */
  Offers.settings = function (done) {
    var C = contacts();
    if (C && C.manage) C.manage(done);
    else U.toast('落款联系人列表不可用，请刷新后重试', 'warn');
  };
  /* ---------------- 审批面板里的入口 ---------------- */
  Offers.entryHtml = function (candId) {
    var o = S.offerByCandidate(candId);
    if (o) {
      var s = stOf(o);
      return '<button class="btn sm" data-of-print="' + o.id + '">通知书</button>'
        + ' <span class="tag ' + stCls(s) + '">' + e(s) + '</span>';
    }
    return '<button class="btn sm primary" data-of-new="' + candId + '">生成录用通知书</button>';
  };

  Offers.bindEntry = function (mount, rerender) {
    var done = rerender || function () { };
    mount.querySelectorAll('[data-of-new]').forEach(function (b) {
      b.addEventListener('click', function () { Offers.generate(b.getAttribute('data-of-new'), done); });
    });
    mount.querySelectorAll('[data-of-print]').forEach(function (b) {
      b.addEventListener('click', function () {
        var o = S.offerById(b.getAttribute('data-of-print'));
        if (o) { done(); global.App.go('#/hr/offers'); }
      });
    });
  };

  /* 页头操作按钮：并进「Offer 管理」时由外层页头渲染（跟面试记录页一样靠右上） */
  HR.offersHeadActions = function () {
    return isHR() ? '<button class="btn" id="of-set">' + U.icon('doc') + '落款联系人</button>' : '';
  };
  HR.offersBindHead = function (slot, body) {
    var b = (slot || document).querySelector('#of-set');
    if (!b) return;
    b.addEventListener('click', function () {
      Offers.settings(function () {
        if (body) HR.offers(body, true);
        else if (global.HR && global.HR.refreshOffersHead) global.HR.refreshOffersHead();
      });
    });
  };

  /* ---------------- 列表页 ---------------- */
  HR.offers = function (mount, hideHead) {
    /* 并进「Offer 管理」时由外层出页头；容器上记一下，内部重绘也照旧不出页头 */
    if (hideHead === undefined && mount && mount.dataset) hideHead = mount.dataset.hideHead === '1';
    if (mount && mount.dataset) mount.dataset.hideHead = hideHead ? '1' : '';
    var st = S.get();
    var list = (st.offers || []).slice().sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    var by = { '草稿': 0, '已发出': 0, '已接受': 0, '已拒绝': 0 };
    list.forEach(function (o) { var s = stOf(o); by[s] = (by[s] || 0) + 1; });
    var onboarded = list.filter(function (o) { return o.onboardStatus === '已入职'; }).length;
    var now = Date.now();
    var overdue = list.filter(function (o) {
      var s = stOf(o);
      return s === '已发出' && o.replyDeadline && o.replyDeadline < now;
    }).length;

    /* 审批已通过但还没生成通知书的：顶部补一个入口 */
    var todo = [];
    (S.get().approvals || []).forEach(function (a) {
      if (a.status !== '已通过') return;
      if (S.offerByCandidate(a.candidateId)) return;
      var c = S.candidateById(a.candidateId);
      if (c) todo.push({ cand: c, ap: a });
    });

    var setBtn = HR.offersHeadActions();
    var html = (hideHead
      ? ''
      : '<div class="page-head"><div><h2>录用与入职</h2>'
        + '<p>审批通过后生成录用通知书，发邮件给候选人，跟踪回复与报到</p></div>'
        + '<div class="flex">' + setBtn + '</div></div>')

      + '<div class="grid k4 mb16">'
      + kpi('待生成', todo.length, '审批已通过')
      + kpi('已发出', by['已发出'], overdue ? (overdue + ' 份待跟催') : '等待候选人回复')
      + kpi('已接受', by['已接受'], '接受率 ' + (list.length ? Math.round(by['已接受'] / list.length * 100) : 0) + '%')
      + kpi('已入职', onboarded, '已写入员工台账')
      + '</div>';

    if (todo.length) {
      html += '<div class="card mb16"><div class="card-h"><h3>待生成录用通知书</h3><span class="hint">' + todo.length + ' 人</span></div>'
        + '<div class="card-b tight"><table class="tb"><thead><tr><th>候选人</th><th>岗位</th><th class="num">基本工资</th><th>审批标记</th><th></th></tr></thead><tbody>'
        + todo.map(function (it) {
          return '<tr><td><b>' + e(it.cand.name || '—') + '</b></td>'
            + '<td class="sub">' + e(it.ap.jobTitle || it.cand.jobTitle || '—') + '</td>'
            + '<td class="num mono sub">' + (it.ap.baseSalary == null ? '—' : it.ap.baseSalary) + '</td>'
            + '<td class="sub">' + S.fmtDate(it.ap.decidedAt) + '</td>'
            + '<td><button class="btn sm primary" data-of-new="' + it.cand.id + '">生成通知书</button></td></tr>';
        }).join('') + '</tbody></table></div></div>';
    }

    html += '<div class="card"><div class="card-h"><h3>录用通知与入职跟踪</h3><span class="hint">' + list.length + ' 份</span></div>';
    if (!list.length) {
      html += '<div class="empty">' + U.icon('empty') + '<p>还没有录用通知书</p>'
        + '<div class="sub">候选人的录用审批标记「已通过」后，在这里生成通知书并发送</div></div>';
    } else {
      html += '<div class="card-b tight"><table class="tb"><thead><tr>'
        + '<th>候选人</th><th>岗位</th><th class="num">基本工资</th><th>通知书</th><th>回传截止</th>'
        + '<th>报到日期</th><th>入职</th><th></th></tr></thead><tbody>'
        + list.map(function (o) {
          var c = S.candidateById(o.candidateId) || { name: o.candidateName || '已删除' };
          var s = stOf(o);
          var late = s === '已发出' && o.replyDeadline && o.replyDeadline < now;
          var cl = checklistOf(o).filter(function (x) { return x.done; }).length;
          return '<tr>'
            + '<td><div class="b">' + e(c.name || '—') + '</div>'
            + '<div class="sub">' + e(o.mailTo || c.email || '未填邮箱') + '</div></td>'
            + '<td class="sub">' + e(o.jobTitle || c.jobTitle || '—') + '</td>'
            + '<td class="num mono">' + (o.salary == null ? '—' : Number(o.salary).toLocaleString()) + '</td>'
            + '<td><span class="tag ' + stCls(s) + '">' + e(s) + '</span>'
            + (late ? ' <span class="tag danger">待跟催</span>' : '') + '</td>'
            + '<td class="sub">' + (o.replyDeadline ? S.fmtDate(o.replyDeadline) : '—') + '</td>'
            + '<td class="sub">' + (o.onboardDate ? S.fmtDate(o.onboardDate) : '—') + '</td>'
            + '<td>' + (o.onboardStatus === '已入职' ? '<span class="tag ok">已入职</span>'
              : o.onboardStatus === '放弃' ? '<span class="tag danger">放弃</span>'
                : '<span class="sub">' + e(o.onboardStatus || '待入职') + '</span>'
                  + (cl ? ' <span class="sub">清单 ' + cl + '/' + CHECKS.length + '</span>' : '')) + '</td>'
            + '<td style="white-space:nowrap"><div class="flex" style="gap:6px">'
            + (isHR() ? '<button class="btn sm" data-of-edit="' + o.id + '">正文</button>' : '')
            + (isHR() && (s === '草稿' || s === '已发出')
              ? '<button class="btn sm primary" data-of-send="' + o.id + '">' + (s === '草稿' ? '发送' : '重发') + '</button>' : '')
            + (isHR() && s === '已发出' ? '<button class="btn sm ok" data-of-acc="' + o.id + '">接受</button>'
              + '<button class="btn sm danger" data-of-rej="' + o.id + '">拒绝</button>' : '')
            + '<button class="btn sm" data-of-dl="' + o.id + '">下载</button>'
            + '<button class="btn sm" data-of-print2="' + o.id + '">打印</button>'
            + (isHR() && (s === '已接受' || s === '已发出') ? '<button class="btn sm" data-of-date="' + o.id + '">报到日</button>' : '')
            + (isHR() && s === '已接受' ? '<button class="btn sm" data-of-ck="' + o.id + '">材料清单</button>' : '')
            + (isHR() && s === '已接受' && o.onboardStatus !== '已入职'
              ? '<button class="btn sm primary" data-of-on="' + o.id + '">标记入职</button>' : '')
            + '</div></td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    html += '</div>';

    mount.innerHTML = html;
    bindPage(mount);
    /* 并进「Offer 管理」时，页头按钮在外层，重绘后同步一遍 */
    if (hideHead && global.HR && global.HR.refreshOffersHead) global.HR.refreshOffersHead();
  };

  function bindPage(mount) {
    var done = function () { HR.offers(mount); };
    var byId = function (id) { return S.offerById(id); };

    /* 只读动作：所有能进这一页的角色都能下载/打印 */
    mount.querySelectorAll('[data-of-dl]').forEach(function (b) {
      b.addEventListener('click', function () { var o = byId(b.getAttribute('data-of-dl')); if (o) Offers.download(o); });
    });
    mount.querySelectorAll('[data-of-print2]').forEach(function (b) {
      b.addEventListener('click', function () { var o = byId(b.getAttribute('data-of-print2')); if (o) Offers.print(o); });
    });

    /* 写操作只对 HR/admin：团队负责人进来是只读视图，连事件都不绑（改 DOM 也点不动） */
    if (!isHR()) {
      var st0 = mount.querySelector('#of-set');
      if (st0) st0.addEventListener('click', function () { Offers.settings(done); });
      return;
    }

    var s = mount.querySelector('#of-set');
    if (s) s.addEventListener('click', function () { Offers.settings(done); });

    mount.querySelectorAll('[data-of-new]').forEach(function (b) {
      b.addEventListener('click', function () { Offers.generate(b.getAttribute('data-of-new'), done); });
    });
    mount.querySelectorAll('[data-of-edit]').forEach(function (b) {
      b.addEventListener('click', function () {
        var o = byId(b.getAttribute('data-of-edit'));
        if (!o) return;
        var c = S.candidateById(o.candidateId) || { name: o.candidateName || '' };
        var ap = global.Approval ? global.Approval.local(o.candidateId) : null;
        openEditor(o, c, ap, {
          to: o.mailTo || c.email || '', subject: o.mailSubject || Offers.subject({ name: c.name, jobTitle: o.jobTitle }),
          body: o.mailBody || Offers.build({ name: c.name, jobTitle: o.jobTitle, replyDeadline: o.replyDeadline }),
          deadline: o.replyDeadline || plusDays(Date.now(), 7), done: done
        });
      });
    });
    mount.querySelectorAll('[data-of-send]').forEach(function (b) {
      b.addEventListener('click', function () {
        var o = byId(b.getAttribute('data-of-send'));
        if (!o) return;
        if (!o.mailBody) {
          var c = S.candidateById(o.candidateId) || { name: o.candidateName || '' };
          S.updateOffer(o.id, {
            mailBody: Offers.build({ name: c.name, jobTitle: o.jobTitle, replyDeadline: o.replyDeadline }),
            mailSubject: o.mailSubject || Offers.subject({ name: c.name, jobTitle: o.jobTitle })
          });
        }
        Offers.send(byId(o.id), done);
      });
    });
    mount.querySelectorAll('[data-of-acc]').forEach(function (b) {
      b.addEventListener('click', function () { markReply(byId(b.getAttribute('data-of-acc')), '已接受', done); });
    });
    mount.querySelectorAll('[data-of-rej]').forEach(function (b) {
      b.addEventListener('click', function () { markReply(byId(b.getAttribute('data-of-rej')), '已拒绝', done); });
    });
    mount.querySelectorAll('[data-of-date]').forEach(function (b) {
      b.addEventListener('click', function () { var o = byId(b.getAttribute('data-of-date')); if (o) editOnboardDate(o, done); });
    });
    mount.querySelectorAll('[data-of-ck]').forEach(function (b) {
      b.addEventListener('click', function () { var o = byId(b.getAttribute('data-of-ck')); if (o) openChecklist(o, done); });
    });
    mount.querySelectorAll('[data-of-on]').forEach(function (b) {
      b.addEventListener('click', function () {
        var o = byId(b.getAttribute('data-of-on'));
        if (!o) return;
        U.confirm({
          title: '标记已入职',
          text: '将记录实际入职时间、把候选人推进到「入职」阶段，并写入员工台账（同一候选人只写一条）。',
          okText: '确认入职',
          onOk: function () { markOnboard(o, done); }
        });
      });
    });
  }

  function kpi(lab, val, foot) {
    return '<div class="kpi"><div class="lab">' + lab + '</div><div class="val">' + val + '<small>' + (lab === '已入职' ? '人' : '份') + '</small></div>'
      + '<div class="foot">' + foot + '</div></div>';
  }
})(window);
