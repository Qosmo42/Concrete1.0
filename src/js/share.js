/* 跨设备传递：面试任务码 / 作答回执码（纯文本，可复制或存为文件） */
(function (global) {
  'use strict';
  var S = global.Store;

  function enc(obj) {
    var json = JSON.stringify(obj);
    var b64 = btoa(unescape(encodeURIComponent(json)));
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function dec(str) {
    var s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    var json = decodeURIComponent(escape(atob(s)));
    return JSON.parse(json);
  }

  function taskPayload(ses) {
    return {
      v: 1, k: 'task',
      c: ses.code,
      j: ses.jobTitle,
      cn: (ses.candidate && ses.candidate.name) || '',
      ce: (ses.candidate && ses.candidate.edu) || '',
      cy: ses.candidate && ses.candidate.years != null ? ses.candidate.years : null,
      sk: (ses.candidate && ses.candidate.skills) || [],
      ct: Date.now(),
      q: (ses.questions || []).map(function (q) {
        return { i: q.id, t: q.text, d: q.dim, h: q.hint || '' };
      })
    };
  }

  function receiptPayload(ses) {
    var qs = ses.questions || [];
    var map = {};
    (ses.answers || []).forEach(function (a) { map[a.qid] = a; });
    return {
      v: 1, k: 'rct',
      c: ses.code, j: ses.jobTitle,
      cn: (ses.candidate && ses.candidate.name) || '',
      sk: (ses.candidate && ses.candidate.skills) || [],
      st: ses.startedAt || null,
      et: ses.submittedAt || Date.now(),
      q: qs.map(function (q) { return { i: q.id, t: q.text, d: q.dim, h: q.hint || '' }; }),
      a: qs.map(function (q, idx) {
        var a = map[q.id] || {};
        return { i: q.id, t: a.text || '', m: a.mode || 'text', s: a.seconds || 0 };
      })
    };
  }

  function taskCode(ses) { return 'T1.' + enc(taskPayload(ses)); }
  function receiptCode(ses) { return 'R1.' + enc(receiptPayload(ses)); }

  function taskFile(ses) {
    return JSON.stringify({ type: 'interview-task', version: 1, payload: taskPayload(ses) }, null, 2);
  }
  function receiptFile(ses) {
    return JSON.stringify({ type: 'interview-receipt', version: 1, payload: receiptPayload(ses) }, null, 2);
  }

  /* 从任意文本中解析出任务/回执：支持 JSON、T1/R1 码、完整邀请链接 */
  function parseAny(text) {
    var raw = String(text || '').trim();
    if (!raw) return null;

    /* 完整邀请链接：取出 d= 参数（可能被浏览器再编码一次） */
    var mu = raw.match(/[?&]d=([^&\s#"']+)/);
    if (mu) {
      var dv = mu[1];
      for (var n = 0; n < 2; n++) {
        var pu = parseToken(dv);
        if (pu) return pu;
        try { dv = decodeURIComponent(dv); } catch (e0) { break; }
      }
    }
    return parseToken(raw);
  }

  function parseToken(raw) {
    if (!raw) return null;

    if (raw.charAt(0) === '{') {
      try {
        var o = JSON.parse(raw);
        var p = o && o.payload ? o.payload : o;
        if (p && p.k === 'task') return { kind: 'task', payload: p };
        if (p && p.k === 'rct') return { kind: 'receipt', payload: p };
      } catch (e) { /* 继续按编码解析 */ }
    }

    var m = String(raw).match(/(T1|R1)\.([A-Za-z0-9_-]{8,})/);
    if (!m) return null;
    try {
      var p2 = dec(m[2]);
      if (!p2 || !p2.k) return null;
      return { kind: p2.k === 'rct' ? 'receipt' : 'task', payload: p2 };
    } catch (e2) { return null; }
  }

  function normQuestions(list) {
    return (list || []).map(function (q, i) {
      return {
        id: q.i || ('q_' + i),
        text: q.t || '',
        dim: q.d || '专业能力',
        hint: q.h || global.QuestionBank.hintFor(q.d || '专业能力'),
        focus: []
      };
    });
  }

  /* 会话只存 candidateId：按姓名+岗位找候选人，没有就建一条档案 */
  function candFor(name, jobTitle, skills) {
    var st = S.get(), hit = null;
    (st.candidates || []).forEach(function (c) {
      if (hit) return;
      if ((c.name || '') === name && (!jobTitle || c.jobTitle === jobTitle)) hit = c;
    });
    if (hit) return hit;
    return S.addCandidate({
      name: name, jobTitle: jobTitle || '应聘岗位', channel: '其他', stage: '待一面',
      edu: '', years: null, skills: skills || [], projects: [], resumeText: '', fileName: ''
    });
  }

  /* 候选人侧：导入任务，落到本机状态，返回 session */
  function importTask(payload) {
    if (!payload || payload.k !== 'task' || !payload.c) return null;
    var exist = S.sessionByCode(payload.c);
    if (exist) return exist;
    var cand = candFor(payload.cn || '候选人', payload.j || '应聘岗位', payload.sk || []);
    var ses = S.addSession({
      code: payload.c,
      jobId: cand.jobId || '',
      jobTitle: payload.j || '应聘岗位',
      candidateId: cand.id,
      questions: normQuestions(payload.q),
      answers: [],
      status: '待作答',
      imported: true,
      startedAt: Date.now()
    });
    S.decorate(ses);
    return ses;
  }

  /* 人力侧：导入回执，写入作答并生成评价，返回 {session, created} */
  function importReceipt(payload) {
    if (!payload || payload.k !== 'rct' || !payload.c) return null;
    var ses = S.sessionByCode(payload.c);
    var created = false;
    if (!ses) {
      var cand2 = candFor(payload.cn || '候选人', payload.j || '应聘岗位', payload.sk || []);
      ses = S.addSession({
        code: payload.c,
        jobId: cand2.jobId || '',
        jobTitle: payload.j || '应聘岗位',
        candidateId: cand2.id,
        questions: normQuestions(payload.q),
        answers: [],
        status: '待作答',
        imported: true
      });
      S.decorate(ses);
      created = true;
    }
    if (!ses.questions || !ses.questions.length) ses.questions = normQuestions(payload.q);

    var byId = {};
    (payload.a || []).forEach(function (a) { byId[a.i] = a; });
    ses.answers = ses.questions.map(function (q, idx) {
      var a = byId[q.id] || (payload.a || [])[idx] || {};
      return { qid: q.id, text: a.t || '', mode: a.m || 'text', seconds: a.s || 0, updatedAt: payload.et || Date.now() };
    });

    ses.submittedAt = payload.et || Date.now();
    ses.startedAt = payload.st || ses.startedAt || null;
    ses.status = '已提交';
    /* 评价由人力侧打开评价页时生成并落评价表，候选人侧不产生评分 */
    S.updateSession(ses.id, {
      answers: ses.answers, submittedAt: ses.submittedAt,
      startedAt: ses.startedAt, status: '已提交'
    });
    return { session: ses, created: created };
  }

  global.Share = {
    taskCode: taskCode, receiptCode: receiptCode,
    taskFile: taskFile, receiptFile: receiptFile,
    parseAny: parseAny, importTask: importTask, importReceipt: importReceipt
  };
})(window);
