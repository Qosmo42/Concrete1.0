/* 面试评价引擎：规则化、可解释、百分制 */
(function (global) {
  'use strict';

  var MARKERS = ['首先', '其次', '再次', '然后', '最后', '第一', '第二', '第三', '一方面', '另一方面',
    '因为', '所以', '因此', '但是', '不过', '同时', '另外', '例如', '比如', '具体', '当时',
    '最终', '结果', '总结', '复盘', '综上', '如果', '我会', '我的做法', '数据', '提升', '下降'];

  var STAR = {
    s: ['当时', '背景', '项目', '团队', '公司', '业务', '场景', '问题', '需求'],
    t: ['目标', '任务', '负责', '要求', '需要', '指标', '期望', '计划'],
    a: ['我', '做法', '方案', '实现', '推动', '协调', '排查', '设计', '搭建', '优化', '落地', '拆解'],
    r: ['结果', '最终', '提升', '降低', '完成', '达成', '上线', '交付', '节省', '增长', '下降', '%', '％', '倍']
  };

  var LAZY = ['不知道', '不清楚', '没想过', '没什么', '没有经验', '随便', '都行'];

  function clean(t) { return String(t || '').replace(/\s/g, ''); }
  function len(t) { return clean(t).length; }

  function hitCount(text, list) {
    var n = 0;
    list.forEach(function (w) { if (text.indexOf(w) !== -1) n++; });
    return n;
  }

  function hasNum(text) { return /[0-9０-９]/.test(text) && /(?:%|％|倍|万|千|人|天|小时|分钟|条|个|分|元|提升|降低|下降|增长)/.test(text) || /[0-9０-９]+\s*(?:%|％)/.test(text); }

  function band(score) {
    if (score >= 85) return { label: '优秀', cls: 'ok' };
    if (score >= 75) return { label: '良好', cls: 'ok' };
    if (score >= 65) return { label: '一般', cls: 'warn' };
    return { label: '待观察', cls: 'danger' };
  }

  function round(x) { return Math.max(0, Math.min(100, Math.round(x))); }

  function evaluate(session) {
    var qs = session.questions || [];
    var ansMap = {};
    (session.answers || []).forEach(function (a) { ansMap[a.qid] = a; });

    var jobSkills = (session.jobSkills && session.jobSkills.length)
      ? session.jobSkills.slice()
      : (session.candidate && session.candidate.skills ? session.candidate.skills.slice() : []);

    var resumeTerms = [];
    if (session.candidate) {
      resumeTerms = (session.candidate.skills || []).concat(session.candidate.projects || []);
    }
    resumeTerms = resumeTerms.filter(function (x, i, a) { return x && a.indexOf(x) === i; });

    function hitTerm(text, term) {
      var t = String(text || '').toLowerCase();
      var s = String(term || '').toLowerCase().trim();
      if (!s) return false;
      if (t.indexOf(s) !== -1) return true;
      // 项目名常带「项目/系统」后缀，用核心片段再匹配一次
      var core = s.replace(/(项目|系统|平台|模型|模块|看板)$/, '');
      if (core.length >= 3 && t.indexOf(core) !== -1) return true;
      return false;
    }

    var allText = '';
    var perQuestion = [];
    var answered = 0, totalChars = 0, markerSum = 0, lenScoreSum = 0;
    var starSum = 0, starCount = 0, numHits = 0, lazyHits = 0;
    var skillHitAnswers = 0;
    var resumeHitAnswers = 0;
    var dimStat = {};

    qs.forEach(function (q, i) {
      var a = ansMap[q.id] || {};
      var text = String(a.text || '');
      var L = len(text);
      var empty = L < 2;
      var markers = hitCount(text, MARKERS);
      var st = {
        s: hitCount(text, STAR.s) > 0,
        t: hitCount(text, STAR.t) > 0,
        a: hitCount(text, STAR.a) > 0,
        r: hitCount(text, STAR.r) > 0
      };
      var starCov = (st.s ? 1 : 0) + (st.t ? 1 : 0) + (st.a ? 1 : 0) + (st.r ? 1 : 0);
      var skillsHit = jobSkills.filter(function (s) {
        return text.toLowerCase().indexOf(String(s).toLowerCase()) !== -1;
      });
      var resHit = resumeTerms.filter(function (s) { return hitTerm(text, s); });
      var lazy = hitCount(text, LAZY) > 0 && L < 120;

      if (!empty) {
        answered++;
        totalChars += L;
        markerSum += Math.min(1, markers / 5);
        lenScoreSum += Math.min(1, L / 200);
        starSum += starCov / 4; starCount++;
        if (hasNum(text)) numHits++;
        if (skillsHit.length) skillHitAnswers++;
        if (resHit.length) resumeHitAnswers++;
        if (lazy) lazyHits++;
      }

      var qScore;
      if (empty) qScore = 0;
      else {
        qScore = 34 * Math.min(1, L / 200)
          + 26 * Math.min(1, markers / 5)
          + 20 * (starCov / 4)
          + 14 * Math.min(1, skillsHit.length / 2)
          + 6 * (resHit.length ? 1 : 0);
        if (L < 25) qScore = Math.min(qScore, 32);
        if (lazy) qScore = Math.min(qScore, 28);
      }

      var d = dimStat[q.dim] || (dimStat[q.dim] = { sum: 0, n: 0 });
      d.sum += qScore; d.n++;

      perQuestion.push({
        qid: q.id, index: i + 1, dim: q.dim, question: q.text,
        answer: text, chars: L, empty: empty, markers: markers,
        skills: skillsHit, resumeHits: resHit, star: st, starCov: starCov,
        score: round(qScore), lazy: lazy
      });
      allText += ' ' + text;
    });

    var n = qs.length || 1;
    var answeredRate = answered / n;
    var avgLen = answered ? totalChars / answered : 0;
    var markerRate = answered ? markerSum / answered : 0;
    var lenRate = answered ? lenScoreSum / answered : 0;
    var starRate = starCount ? starSum / starCount : 0;
    var numRate = answered ? numHits / answered : 0;

    // 岗位技能覆盖：按岗位要求计，覆盖 60% 即视为达标
    var coveredSkills = jobSkills.filter(function (s) {
      return allText.toLowerCase().indexOf(String(s).toLowerCase()) !== -1;
    });
    var skillDenom = Math.max(2, Math.ceil(jobSkills.length * 0.6));
    var skillCoverage = jobSkills.length ? Math.min(1, coveredSkills.length / skillDenom) : 0;
    var skillDepth = answered ? Math.min(1, (skillHitAnswers / answered) * 1.15) : 0;
    var resumeHitsAll = resumeTerms.filter(function (s) { return hitTerm(allText, s); });
    var resumeDenom = Math.max(2, Math.ceil(resumeTerms.length * 0.5));
    var resumeCoverage = resumeTerms.length ? Math.min(1, resumeHitsAll.length / resumeDenom) : 0.6;

    // 动机与稳定性：求职动机 / 稳定性题目单独看
    var motiveText = '';
    perQuestion.forEach(function (p) {
      if (p.dim === '求职动机' || p.dim === '稳定性与规划') motiveText += ' ' + p.answer;
    });
    var motiveHits = hitCount(motiveText, ['岗位', '匹配', '经验', '成长', '长期', '规划', '学习', '团队', '业务', '贡献', '稳定', '负责']);
    var motiveBase = Math.min(1, motiveHits / 5);
    var motiveLen = Math.min(1, len(motiveText) / 220);

    var dims = [
      {
        key: '专业匹配', weight: 0.30,
        score: round(100 * (0.58 * skillCoverage + 0.32 * skillDepth + 0.10 * resumeCoverage)),
        note: jobSkills.length
          ? '覆盖岗位技能 ' + coveredSkills.length + '/' + jobSkills.length + ' 项'
          : '未设置岗位技能标签，按作答内容评估'
      },
      {
        key: '表达与逻辑', weight: 0.25,
        score: round(100 * (0.45 * lenRate + 0.55 * markerRate)),
        note: '平均作答 ' + Math.round(avgLen) + ' 字'
      },
      {
        key: '经历相关性', weight: 0.20,
        score: round(100 * (0.45 * resumeCoverage + 0.35 * starRate + 0.20 * numRate)),
        note: '简历要素复现率 ' + Math.round(resumeCoverage * 100) + '%'
      },
      {
        key: '问题解决', weight: 0.15,
        score: round(100 * (0.70 * starRate + 0.30 * lenRate)),
        note: '情境—任务—行动—结果完整度 ' + Math.round(starRate * 100) + '%'
      },
      {
        key: '动机与稳定性', weight: 0.10,
        score: round(100 * (0.6 * motiveBase + 0.4 * motiveLen)),
        note: '基于求职动机与规划类回答'
      }
    ];

    var raw = dims.reduce(function (s, d) { return s + d.score * d.weight; }, 0);
    // 完成度系数：未作答按缺失计
    var score = raw * (0.72 + 0.28 * answeredRate);
    if (answered === 0) score = 0;
    if (answered > 0 && avgLen < 20) score = Math.min(score, 45);
    if (lazyHits > 0) score -= Math.min(8, lazyHits * 3);
    if (answered > 0) score = Math.max(score, 5);
    score = round(score);

    var b = band(score);

    /* ---------- 文字评价 ---------- */
    var sorted = dims.slice().sort(function (x, y) { return (y.score * y.weight) - (x.score * x.weight); });
    var top = sorted.slice(0, 2).filter(function (d) { return d.score >= 65; });
    var low = sorted.slice(-2).filter(function (d) { return d.score < 70; });

    var summary = '本次面试共 ' + n + ' 题，实际作答 ' + answered + ' 题，累计作答 ' + totalChars + ' 字，综合得分 '
      + score + ' 分（' + b.label + '）。';
    if (top.length) {
      summary += '相对突出的维度是' + top.map(function (d) { return d.key + '（' + d.score + ' 分）'; }).join('、') + '。';
    }
    if (low.length) {
      summary += '相对薄弱的维度是' + low.map(function (d) { return d.key + '（' + d.score + ' 分）'; }).join('、') + '，建议在后续环节补充验证。';
    }
    if (answered < n) {
      summary += '本次有 ' + (n - answered) + ' 题未作答，评价完整度受影响。';
    }

    var strengths = [];
    if (coveredSkills.length) {
      strengths.push('作答中覆盖了岗位要求的' + coveredSkills.slice(0, 5).join('、') + '等 ' + coveredSkills.length + ' 项技能关键词。');
    }
    if (markerRate >= 0.5) {
      strengths.push('表达具备一定的分层结构，多数回答能先交代背景再展开做法。');
    }
    if (starRate >= 0.55) {
      strengths.push('项目类回答包含较完整的情境、任务、行动与结果要素，叙述可追溯。');
    }
    if (numRate >= 0.5) {
      strengths.push('多处使用数据或量化指标说明结果（量化回答占 ' + Math.round(numRate * 100) + '%）。');
    }
    if (motiveBase >= 0.6) {
      strengths.push('对岗位职责与个人规划的表述较为具体，动机陈述有依据。');
    }
    if (!strengths.length) {
      strengths.push('暂未形成可提炼的明确优势，建议结合人工面谈确认。');
    }

    var missing = jobSkills.filter(function (s) { return coveredSkills.indexOf(s) === -1; });
    var risks = [];
    if (missing.length) {
      risks.push('岗位要求中的' + missing.slice(0, 5).join('、') + '在作答中未体现，专业深度需要当面追问。');
    }
    if (answered < n) {
      var blanks = perQuestion.filter(function (p) { return p.empty; }).map(function (p) { return '第' + p.index + '题'; });
      risks.push(blanks.join('、') + '未作答，无法判断该维度。');
    }
    if (numRate < 0.4) {
      risks.push('结果描述以定性表述为主，缺少可核验的量化结果，经历真实性需进一步核对。');
    }
    if (avgLen > 0 && avgLen < 60) {
      risks.push('平均作答仅 ' + Math.round(avgLen) + ' 字，回答较简略，可能存在准备不足或参与意愿不强。');
    }
    if (lazyHits > 0) {
      risks.push('有 ' + lazyHits + ' 题出现「不知道／没有经验」等回避性表述，需重点复核。');
    }
    if (dims[4].score < 60) {
      risks.push('职业规划与稳定性表述较笼统，建议了解真实求职动机与到岗时间。');
    }
    if (!risks.length) risks.push('未发现明显风险点，建议按常规流程进入下一环节。');

    var probes = [];
    if (missing.length) {
      probes.push('请候选人补充说明「' + missing[0] + '」的一次具体实践，包括他本人承担的部分。');
    }
    if (numRate < 0.5) {
      probes.push('请就简历中的关键项目追问可量化结果（规模、耗时、指标变化）。');
    }
    var shortOnes = perQuestion.filter(function (p) { return !p.empty && p.chars < 60; });
    if (shortOnes.length) {
      probes.push('第 ' + shortOnes.map(function (p) { return p.index; }).join('、') + ' 题回答偏短，建议现场还原细节。');
    }
    if (starRate < 0.5) {
      probes.push('请用「背景—任务—行动—结果」重新讲述一个完整案例，确认其实际参与程度。');
    }
    if (!probes.length) probes.push('可按岗位核心能力再做一轮深挖，重点验证方法论的迁移能力。');

    return {
      score: score,
      band: b.label,
      bandCls: b.cls,
      dims: dims,
      metrics: {
        total: n, answered: answered, answeredRate: Math.round(answeredRate * 100),
        totalChars: totalChars, avgLen: Math.round(avgLen),
        coveredSkills: coveredSkills, missingSkills: missing,
        starRate: Math.round(starRate * 100), numRate: Math.round(numRate * 100),
        resumeCoverage: Math.round(resumeCoverage * 100)
      },
      summary: summary,
      strengths: strengths,
      risks: risks,
      probes: probes,
      perQuestion: perQuestion,
      generatedAt: Date.now()
    };
  }

  global.Evaluator = { evaluate: evaluate, band: band };
})(window);
