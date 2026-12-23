/* 本地状态与工具 —— 招聘全流程管理（岗位 / 简历库 / 面试 / 评价 / 录用 / 入职） */
(function (global) {
  'use strict';

  /* 纯云端模式：业务数据只存平台云数据面，本机不落任何业务数据。
     历史版本曾用 localStorage 键 recruit_pipeline_state_v2 /
     recruit_interviewer_state_v1，现已废弃，不再读写。 */

  /* 招聘阶段（漏斗顺序） */
  var STAGES = ['待筛选', '待一面', '待二面', '待发Offer', '待入职', '已入职'];
  var STAGE_IDX = {};
  STAGES.forEach(function (s, i) { STAGE_IDX[s] = i; });

  var CHANNELS = ['内推', '猎头', '官网投递', '校园招聘', '招聘会', '其他'];
  var ROUNDS = ['一面', '二面'];
  var MODES = ['现场', '视频', '电话'];
  var OFFER_STATUS = ['草拟', '已发出', '已接受', '已拒绝'];

  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  var CODE_CHARS = 'ACDEFGHJKLMNPQRTUVWXY34679';
  function makeCode(existing) {
    existing = existing || [];
    for (var i = 0; i < 400; i++) {
      var s = '';
      for (var j = 0; j < 6; j++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
      if (existing.indexOf(s) === -1) return s;
    }
    return 'X' + Date.now().toString(36).toUpperCase().slice(-5);
  }

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  function fmtDate(ts) {
    if (!ts) return '—';
    var d = new Date(ts);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function fmtDateTime(ts) {
    if (!ts) return '—';
    var d = new Date(ts);
    return fmtDate(ts) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function fmtClock(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    var m = Math.floor(sec / 60), s = sec % 60;
    return pad(m) + ':' + pad(s);
  }
  function dayStart(ts) {
    var d = new Date(ts || Date.now());
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }
  function daysBetween(a, b) {
    if (!a || !b) return null;
    return Math.max(0, Math.round((dayStart(b) - dayStart(a)) / 86400000));
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function nl2br(s) { return esc(s).replace(/\r\n?|\n/g, '<br>'); }   /* 兼容 CRLF / 纯 CR */

  function emptyState() {
    return { v: 2, jobs: [], candidates: [], sessions: [], interviews: [], offers: [], employees: [], ui: { lastMode: 'hr' } };
  }

  /* ---------------- 示例数据 ---------------- */
  function seed() {
    var st = emptyState();
    var now = Date.now(), D = 86400000;

    var j1 = {
      id: 'job_demo_1',
      title: '算法工程师',
      dept: '数据智能中心',
      headcount: 2,
      edu: '硕士及以上',
      years: 3,
      skills: ['Python', '机器学习', 'Spark', '数据仓库', '模型优化'],
      jd: '负责业务场景下的算法建模与落地：基于 Python 完成特征工程与模型训练，使用 Spark 处理大规模数据，参与数据仓库指标建设，持续优化模型效果与线上性能。要求具备独立完成从数据到上线的完整经验。',
      status: '招聘中',
      createdAt: now - D * 42
    };
    var j2 = {
      id: 'job_demo_2',
      title: '项目管理岗',
      dept: '人才发展中心',
      headcount: 1,
      edu: '本科及以上',
      years: 5,
      skills: ['项目管理', '需求分析', '预算', '跨部门协作', '敏捷'],
      jd: '负责部门级信息化项目的立项、计划、进度与预算管理，组织跨部门需求调研与验收，推动项目按期交付。要求有完整的项目全周期管理经验。',
      status: '招聘中',
      createdAt: now - D * 60
    };
    var j3 = {
      id: 'job_demo_3',
      title: '数据分析师',
      dept: '运营分析部',
      headcount: 1,
      edu: '本科及以上',
      years: 2,
      skills: ['SQL', '统计分析', 'BI', '数据仓库', 'AB测试'],
      jd: '负责业务指标体系搭建与日常经营分析，输出可视化看板与分析结论，支撑运营决策。要求熟悉 SQL 与 BI 工具，具备较强的业务理解与表达能力。',
      status: '招聘中',
      createdAt: now - D * 25
    };
    st.jobs = [j1, j2, j3];

    function mk(o) {
      var c = {
        id: o.id || uid('cand'),
        name: o.name,
        jobId: o.jobId,
        jobTitle: o.jobTitle,
        channel: o.channel || '其他',
        edu: o.edu || '',
        years: o.years == null ? null : o.years,
        school: o.school || '',
        major: o.major || '',
        skills: o.skills || [],
        projects: o.projects || [],
        resumeText: o.resumeText || '',
        fileName: o.fileName || '',
        stage: o.stage || '待筛选',
        stageHistory: o.stageHistory || [],
        owner: o.owner || '人才发展中心',
        phone: o.phone || '',
        email: o.email || '',
        note: o.note || '',
        rejectReason: o.rejectReason || '',
        sessionId: o.sessionId || null,
        offerId: o.offerId || null,
        createdAt: o.createdAt || now,
        updatedAt: o.updatedAt || o.createdAt || now
      };
      return c;
    }

    function hist(entries, base) {
      return entries.map(function (e, i) {
        return { stage: e[0], at: base + i * D * 3, note: e[1] || '' };
      });
    }

    var cands = [
      mk({
        id: 'cand_demo_1', name: 'C-0101', jobId: j1.id, jobTitle: j1.title, channel: '内推',
        edu: '硕士', years: 4, school: '某重点高校', major: '计算机科学与技术',
        skills: ['Python', '机器学习', 'Spark', '数据仓库'], projects: ['用户行为预测模型', '实时特征平台'],
        resumeText: '硕士，计算机科学与技术，四年算法工程经验。主导用户行为预测模型建设，熟悉 Python、机器学习、Spark、数据仓库。',
        stage: '待二面', stageHistory: hist([['待筛选', '内推渠道，岗位命中 4/5'], ['待一面', '一面通过']], now - D * 12),
        createdAt: now - D * 12, updatedAt: now - D * 4
      }),
      mk({
        name: 'C-0102', jobId: j1.id, jobTitle: j1.title, channel: '猎头',
        edu: '硕士', years: 3, school: '某理工高校', major: '软件工程',
        skills: ['Python', '深度学习', '模型优化'], projects: ['图像分类模型'],
        resumeText: '硕士，软件工程，三年深度学习工程经验，熟悉 Python 与模型优化。',
        stage: '待一面', stageHistory: hist([['待筛选', '简历完整，技能命中 3/5']], now - D * 8),
        createdAt: now - D * 8, updatedAt: now - D * 6
      }),
      mk({
        name: 'C-0103', jobId: j1.id, jobTitle: j1.title, channel: '猎头',
        edu: '博士', years: 6, school: '某研究院', major: '模式识别',
        skills: ['机器学习', 'Python', 'Spark', '模型优化', '数据仓库'], projects: ['推荐算法平台'],
        resumeText: '博士，模式识别方向，六年算法经验，负责推荐算法平台建设。',
        stage: '待发Offer', stageHistory: hist([['待筛选', '猎头推荐，背景匹配'], ['待一面', '一面 82 分'], ['待二面', '二面通过']], now - D * 20),
        createdAt: now - D * 20, updatedAt: now - D * 3
      }),
      mk({
        name: 'C-0104', jobId: j1.id, jobTitle: j1.title, channel: '官网投递',
        edu: '本科', years: 2, school: '某高校', major: '信息管理',
        skills: ['Python', 'SQL'], projects: ['报表自动化'],
        resumeText: '本科，信息管理，两年数据开发经验，熟悉 Python 与 SQL。',
        stage: '已淘汰', stageHistory: hist([['待筛选', '经验年限不满足岗位要求']], now - D * 15),
        rejectReason: '经验年限不满足岗位要求', createdAt: now - D * 15, updatedAt: now - D * 14
      }),
      mk({
        name: 'C-0105', jobId: j1.id, jobTitle: j1.title, channel: '校园招聘',
        edu: '硕士', years: 0, school: '某重点高校', major: '统计学',
        skills: ['Python', '统计分析', '机器学习'], projects: ['用户流失预测'],
        resumeText: '应届硕士，统计学专业，实习期间完成用户流失预测课题。',
        stage: '待筛选', stageHistory: hist([['待筛选', '校招简历入库']], now - D * 5),
        createdAt: now - D * 5, updatedAt: now - D * 5
      }),
      mk({
        name: 'C-0201', jobId: j2.id, jobTitle: j2.title, channel: '内推',
        edu: '本科', years: 7, school: '某高校', major: '工商管理',
        skills: ['项目管理', '需求分析', '预算', '跨部门协作'], projects: ['集团门户升级项目'],
        resumeText: '本科，工商管理，七年信息化项目管理经验，主导集团门户升级项目。',
        stage: '待入职', stageHistory: hist([['待筛选', '内推，项目经验完整'], ['待一面', '一面 79 分'], ['待二面', '二面通过'], ['待发Offer', '进入待发Offer']], now - D * 30),
        createdAt: now - D * 30, updatedAt: now - D * 6
      }),
      mk({
        name: 'C-0202', jobId: j2.id, jobTitle: j2.title, channel: '招聘会',
        edu: '本科', years: 5, school: '某高校', major: '项目管理',
        skills: ['项目管理', '敏捷', '进度管理'], projects: ['政务系统实施'],
        resumeText: '本科，五年政务系统实施与项目管理经验。',
        stage: '待二面', stageHistory: hist([['待筛选', '招聘会现场初筛通过'], ['待一面', '一面 71 分']], now - D * 18),
        createdAt: now - D * 18, updatedAt: now - D * 7
      }),
      mk({
        name: 'C-0203', jobId: j2.id, jobTitle: j2.title, channel: '官网投递',
        edu: '大专', years: 4, school: '某职业学院', major: '计算机应用',
        skills: ['项目管理'], projects: [],
        resumeText: '大专，四年项目协调经验。',
        stage: '已淘汰', stageHistory: hist([['待筛选', '学历与岗位要求不符'], ['待一面', '一面未通过']], now - D * 22),
        rejectReason: '一面未通过，项目复杂度经验不足', createdAt: now - D * 22, updatedAt: now - D * 16
      }),
      mk({
        name: 'C-0301', jobId: j3.id, jobTitle: j3.title, channel: '官网投递',
        edu: '本科', years: 3, school: '某财经高校', major: '应用统计',
        skills: ['SQL', '统计分析', 'BI', 'AB测试'], projects: ['经营分析看板'],
        resumeText: '本科，应用统计，三年经营分析经验，负责经营分析看板建设。',
        stage: '已入职', stageHistory: hist([['待筛选', '官网投递，技能命中 4/5'], ['待一面', '一面 84 分'], ['待二面', '二面通过'], ['待入职', '已发offer'], ['已入职', '已办理入职']], now - D * 45),
        createdAt: now - D * 45, updatedAt: now - D * 2
      }),
      mk({
        name: 'C-0302', jobId: j3.id, jobTitle: j3.title, channel: '内推',
        edu: '硕士', years: 2, school: '某高校', major: '数据科学',
        skills: ['SQL', 'Python', 'BI'], projects: ['用户分层模型'],
        resumeText: '硕士，数据科学，两年用户分析经验。',
        stage: '待一面', stageHistory: hist([['待筛选', '内推，技能命中 3/5']], now - D * 4),
        createdAt: now - D * 4, updatedAt: now - D * 4
      }),
      mk({
        name: 'C-0303', jobId: j3.id, jobTitle: j3.title, channel: '猎头',
        edu: '本科', years: 5, school: '某高校', major: '市场营销',
        skills: ['SQL', '统计分析', '数据仓库', 'BI'], projects: ['渠道效果分析'],
        resumeText: '本科，五年商业分析与渠道效果分析经验。',
        stage: '待筛选', stageHistory: hist([['待筛选', '猎头推荐，待筛选']], now - D * 2),
        createdAt: now - D * 2, updatedAt: now - D * 2
      }),
      mk({
        name: 'C-0304', jobId: j3.id, jobTitle: j3.title, channel: '校园招聘',
        edu: '本科', years: 0, school: '某高校', major: '统计学',
        skills: ['SQL', '统计分析'], projects: [],
        resumeText: '应届本科，统计学专业。',
        stage: '待筛选', stageHistory: hist([['待筛选', '校招简历入库']], now - D * 3),
        createdAt: now - D * 3, updatedAt: now - D * 3
      })
    ];
    st.candidates = cands;

    /* 一条已完成评价的示例面试（关联 C-0101） */
    var qs = global.QuestionBank.build(j1, {
      skills: ['Python', '机器学习', 'Spark'],
      projects: ['用户行为预测模型'],
      years: 4,
      edu: '硕士'
    }, 8);
    var demoAnswers = [
      '我从事算法相关工作四年，主要做业务侧的预测与推荐模型。选择算法工程师这个岗位，是因为贵部门的数据规模和落地场景比较完整，我之前的经验可以直接用上，我最匹配的一点是能把模型从离线实验推到线上稳定运行。',
      '在上一家公司我用 Python 搭建了用户流失预测模型，当时业务方只给了三个月的样本，我先做了样本回溯和特征筛选，把可用特征从 120 个收敛到 46 个，最终模型 AUC 提升到 0.81，上线后挽留转化率提升了 12%。',
      '机器学习方面我比较熟悉树模型和深度模型的取舍：样本量小、解释性要求高的时候优先用 GBDT，特征维度高且序列依赖强的时候用深度模型，同时我会用交叉验证和线上 A/B 双重校验，避免离线指标虚高。',
      'Spark 上我做过一段特征加工链路的优化。原来的任务每天要跑 4 小时，我先看了执行计划，发现是多处 shuffle 和重复读取，做了分区裁剪、广播小表、合并小文件三步改造，最后跑到了 50 分钟，资源消耗下降约四成。',
      '简历里我深度参与的是用户行为预测项目，我负责特征体系和模型迭代。最大的难点是行为日志口径不一致，我拉着数据仓库的同学一起把埋点口径对齐，建立了指标校验任务，问题就稳定下来了。',
      '如果上线前三天发现方案有性能问题，我会先确认影响面：是单点接口还是全链路，然后按业务优先级决定是降级还是延期。具体做法是先加监控和压测复现，找到瓶颈点，再评估短期降级方案和长期改造方案，把风险明确同步给业务方。',
      '有一次和业务方在指标定义上意见不一致，他们希望按点击算，我坚持按有效停留算。我没有直接争论，而是把两种口径各跑了一版数据，把差异摆出来，最后一起选了更贴近业务目标的口径，并写进了指标文档。',
      '未来一到三年我希望在算法落地上做深，能独立负责一条业务线的模型体系。如果实际工作内容与预期有差距，我会先和主管沟通清楚原因，把重复性的部分做出效率工具，同时保证交付质量。'
    ];
    var demoSession = {
      id: 'ses_demo_1',
      code: 'A7K2M9',
      jobId: j1.id,
      jobTitle: j1.title,
      jobSkills: j1.skills.slice(),
      candidateId: 'cand_demo_1',
      candidate: {
        name: 'C-0101',
        years: 4,
        edu: '硕士',
        school: '某重点高校',
        major: '计算机科学与技术',
        skills: ['Python', '机器学习', 'Spark', '数据仓库'],
        projects: ['用户行为预测模型', '实时特征平台'],
        resumeText: '硕士，计算机科学与技术，四年算法工程经验。主导用户行为预测模型建设，熟悉 Python、机器学习、Spark、数据仓库。'
      },
      questions: qs,
      answers: demoAnswers.map(function (t, i) {
        return { qid: qs[i].id, text: t, mode: 'text', seconds: 70 + i * 9, updatedAt: now - D };
      }),
      status: '已评价',
      createdAt: now - D * 2,
      submittedAt: now - D,
      isDemo: true
    };
    demoSession.evaluation = global.Evaluator.evaluate(demoSession);
    st.sessions = [demoSession];
    cands[0].sessionId = demoSession.id;

    /* 面试安排 */
    function iv(o) {
      return {
        id: o.id || uid('iv'),
        candidateId: o.candidateId,
        candidateName: o.candidateName,
        jobId: o.jobId,
        jobTitle: o.jobTitle,
        round: o.round || '一面',
        at: o.at,
        duration: o.duration || 45,
        interviewer: o.interviewer || '',
        mode: o.mode || '视频',
        location: o.location || '',
        status: o.status || '待进行',
        note: o.note || '',
        createdAt: o.createdAt || now
      };
    }
    var today = dayStart(now);
    st.interviews = [
      iv({
        candidateId: cands[0].id, candidateName: cands[0].name, jobId: j1.id, jobTitle: j1.title,
        round: '二面', at: today + 10 * 3600000, duration: 45, interviewer: '张明（技术负责人）',
        mode: '视频', location: '线上会议', status: '待进行', note: '重点追问特征工程与线上性能'
      }),
      iv({
        candidateId: cands[2].id, candidateName: cands[2].name, jobId: j1.id, jobTitle: j1.title,
        round: '二面', at: today + 15 * 3600000, duration: 40, interviewer: '李静（中心主任）',
        mode: '现场', location: 'A 座 12 层会议室', status: '待进行'
      }),
      iv({
        candidateId: cands[6].id, candidateName: cands[6].name, jobId: j2.id, jobTitle: j2.title,
        round: '二面', at: today + 3 * 86400000 + 14 * 3600000, duration: 45, interviewer: '王涛（项目总监）',
        mode: '现场', location: 'B 座 5 层小会议室', status: '待进行'
      }),
      iv({
        candidateId: cands[1].id, candidateName: cands[1].name, jobId: j1.id, jobTitle: j1.title,
        round: '一面', at: today - 2 * 86400000 + 10 * 3600000, duration: 40, interviewer: '张明（技术负责人）',
        mode: '视频', location: '线上会议', status: '已完成'
      })
    ];

    /* Offer 与入职 */
    function of(o) {
      return {
        id: o.id || uid('offer'),
        candidateId: o.candidateId,
        candidateName: o.candidateName,
        jobId: o.jobId,
        jobTitle: o.jobTitle,
        level: o.level || '',
        salary: o.salary == null ? null : o.salary,
        months: o.months || 12,
        status: o.status || '草拟',
        sendAt: o.sendAt || null,
        replyAt: o.replyAt || null,
        onboardDate: o.onboardDate || null,
        onboardStatus: o.onboardStatus || '待入职',
        note: o.note || '',
        createdAt: o.createdAt || now
      };
    }
    var off1 = of({
      candidateId: cands[5].id, candidateName: cands[5].name, jobId: j2.id, jobTitle: j2.title,
      level: 'P6 / 项目主管', salary: 22000, months: 14, status: '已发出',
      sendAt: now - D * 5, onboardDate: today + 12 * 86400000, note: '等待候选人回复'
    });
    var off2 = of({
      candidateId: cands[8].id, candidateName: cands[8].name, jobId: j3.id, jobTitle: j3.title,
      level: 'P5 / 数据分析师', salary: 16000, months: 13, status: '已接受',
      sendAt: now - D * 26, replyAt: now - D * 22, onboardDate: now - D * 2, onboardStatus: '已入职'
    });
    st.offers = [off1, off2];
    cands[5].offerId = off1.id;
    cands[8].offerId = off2.id;

    return st;
  }

  var state = null;

  /* 是否已按屏幕装载过数据。渲染必须发生在此之后，
     否则界面会先闪一屏空列表。 */
  var hydrated = false;

  function blank() {
    return {
      v: 3, jobs: [], candidates: [], sessions: [], interviews: [], offers: [], employees: [],
      reviews: [], rounds: [], approvals: [], contacts: [], agg: null, feedCandidates: [], codes: [],
      platforms: [], jobPublishes: [], resumeSyncs: [],
      candidate: null, session: null, meta: { total: 0 }
    };
  }

  function load() {
    if (state) return state;
    /* 纯云端模式：本机不保存业务数据，也不再从 localStorage 恢复。
       未装载前先给空状态占位，真实数据由 scope() 从云端按需灌入。 */
    state = blank();
    return state;
  }

  function get() { return load(); }

  function isHydrated() { return hydrated; }

  /* 云端行是扁平的（只有 candidateId / jobId），视图要的是补全后的会话对象。
     这里统一补：候选人、岗位技能、评价记录。只补内存，不写回云端。 */
  function decorate(ses) {
    if (!ses) return ses;
    var st = get();
    var cand = null;
    if (st.candidate && st.candidate.id === ses.candidateId) cand = st.candidate;
    if (!cand) cand = candidateById(ses.candidateId);
    ses.candidate = cand || { name: '—', skills: [], projects: [] };
    var job = jobById(ses.jobId);
    if (!ses.jobSkills || !ses.jobSkills.length) {
      ses.jobSkills = job && job.skills ? job.skills.slice() : [];
    }
    ses.review = reviewOf(ses);
    return ses;
  }

  function decorateAll() {
    var st = get();
    (st.sessions || []).forEach(decorate);
    if (st.session) decorate(st.session);
  }

  function candOf(ses) { return (ses && ses.candidate) || { name: '—', skills: [], projects: [] }; }

  /* 按屏幕装载：只取当前页面需要的记录与字段（查询写在 db.js） */
  function scope(route, params) {
    var st = load();
    return global.DB.scope(route, params || {}).then(function (data) {
      ['jobs', 'candidates', 'sessions', 'interviews', 'offers', 'employees', 'reviews', 'rounds',
        'approvals', 'platforms', 'jobPublishes', 'resumeSyncs', 'contacts'].forEach(function (k) {
        st[k] = data[k] || [];
      });
      st.agg = data.agg || st.agg;
      st.feedCandidates = data.feedCandidates || [];
      st.codes = data.codes || [];
      st.candidate = data.candidate || null;
      st.session = data.session || null;
      st.meta = { total: data.candTotal != null ? data.candTotal : (data.sesTotal != null ? data.sesTotal : 0) };
      st.stageCounts = data.stageCounts || {};
      hydrated = true;
      decorateAll();
      return st;
    });
  }

  /* ---------------- 写入：按记录排队，一条一条提交 ---------------- */
  var queue = [], flushing = false, writeError = null;

  function onWriteError(fn) { writeError = fn; }

  /* keys 为空表示整对象提交；有值则只提交这些字段 */
  function persist(kind, obj, keys) {
    if (!obj) return obj;
    for (var i = 0; i < queue.length; i++) {
      if (queue[i].obj === obj) {
        if (keys && queue[i].keys) {
          keys.forEach(function (k) { if (queue[i].keys.indexOf(k) === -1) queue[i].keys.push(k); });
        } else { queue[i].keys = null; }
        return obj;
      }
    }
    queue.push({ kind: kind, obj: obj, keys: keys || null });
    if (!flushing) window.setTimeout(flush, 0);
    return obj;
  }

  function flush() {
    if (flushing || !queue.length) return;
    flushing = true;
    var rec = queue.shift();
    var obj = rec.obj;
    var isNew = global.DB.isTemp(obj.id);
    var patch = {};
    var keys = rec.keys || Object.keys(obj);
    keys.forEach(function (k) { if (k.charAt(0) !== '_') patch[k] = obj[k]; });

    var job = isNew
      ? global.DB.create(rec.kind, obj).then(function (id) {
        if (id && obj.id !== id) { var old = obj.id; obj.id = id; remapId(old, id); }
      })
      : global.DB.update(rec.kind, obj.id, patch);

    job.catch(function (err) {
      if (writeError) writeError(err, rec.kind);
    }).then(function () {
      flushing = false;
      if (queue.length) flush();
    });
  }

  /* 兼容旧调用：视图里改完对象调 save()，这里把队列刷出去 */
  function save() { flush(); }

  /* 云端新建后把本地临时 id 换成 objectId，保持同屏引用一致 */
  function remapId(oldId, newId) {
    if (!oldId || !newId || oldId === newId) return;
    var st = load();
    function swap(o) {
      if (!o) return;
      ['id', 'jobId', 'candidateId', 'sessionId', 'offerId'].forEach(function (k) {
        if (o[k] === oldId) o[k] = newId;
      });
    }
    ['jobs', 'candidates', 'sessions', 'interviews', 'offers', 'employees', 'reviews'].forEach(function (kind) {
      (st[kind] || []).forEach(swap);
    });
    if (st.candidate) swap(st.candidate);
    if (st.session) swap(st.session);
  }

  function resolveId(id) { return global.DB.resolve(id); }

  /* 内置示例数据（仅作结构参考，不再用于初始化云端） */
  function seedState() { return seed(); }

  /* ---------------- 岗位 ---------------- */
  function jobById(id) {
    var s = get();
    for (var i = 0; i < s.jobs.length; i++) if (s.jobs[i].id === id) return s.jobs[i];
    return null;
  }

  /* 发布人：取当前登录账号（统一权限后所有人发布岗位，记录创建者） */
  function currentPublisher() {
    try {
      var au = global.AppAuth && global.AppAuth.current ? global.AppAuth.current() : null;
      return au && au.u ? String(au.u) : '';
    } catch (e) { return ''; }
  }

  function addJob(job) {
    var s = get();
    job.id = job.id || uid('job');
    job.createdAt = job.createdAt || Date.now();
    job.status = job.status || '招聘中';
    if (!job.publisher) job.publisher = currentPublisher();
    s.jobs.unshift(job);
    persist('jobs', job);
    return job;
  }

  function updateJob(id, patch) {
    var j = jobById(id);
    if (!j) return null;
    Object.keys(patch).forEach(function (k) { j[k] = patch[k]; });
    persist('jobs', j, Object.keys(patch));
    return j;
  }

  function removeJob(id) {
    var s = get();
    s.jobs = s.jobs.filter(function (j) { return j.id !== id; });
    global.DB.remove('jobs', id);
  }

  /* 批量导入岗位（按 岗位名称+部门 去重） */
  function importJobs(list) {
    var s = get(), added = [], skipped = 0;
    (list || []).forEach(function (src) {
      var dup = false;
      for (var i = 0; i < s.jobs.length; i++) {
        if (s.jobs[i].title === src.title && (s.jobs[i].dept || '') === (src.dept || '')) { dup = true; break; }
      }
      if (dup) { skipped++; return; }
      var j = {};
      Object.keys(src).forEach(function (k) { j[k] = src[k]; });
      j.id = uid('job');
      j.createdAt = Date.now();
      j.status = j.status || '招聘中';
      if (!j.publisher) j.publisher = currentPublisher();
      added.push(j);
    });
    s.jobs = added.concat(s.jobs);
    added.forEach(function (j) { persist('jobs', j); });
    return { added: added.length, skipped: skipped };
  }

  /* ---------------- 候选人（简历库） ---------------- */
  function candidateById(id) {
    var s = get();
    if (s.candidate && s.candidate.id === id) return s.candidate;
    for (var i = 0; i < s.candidates.length; i++) if (s.candidates[i].id === id) return s.candidates[i];
    return null;
  }

  function addCandidate(c) {
    var st = get();
    c.id = c.id || uid('cand');
    c.createdAt = c.createdAt || Date.now();
    c.updatedAt = c.createdAt;
    c.stage = c.stage || '待筛选';
    c.channel = c.channel || '其他';
    c.stageHistory = c.stageHistory && c.stageHistory.length
      ? c.stageHistory
      : [{ stage: c.stage, at: c.createdAt, note: '简历入库' }];
    st.candidates.unshift(c);
    persist('candidates', c);
    return c;
  }

  function updateCandidate(id, patch) {
    var c = candidateById(id);
    if (!c) return null;
    Object.keys(patch).forEach(function (k) { c[k] = patch[k]; });
    c.updatedAt = Date.now();
    var keys = Object.keys(patch);
    if (keys.indexOf('updatedAt') === -1) keys.push('updatedAt');
    persist('candidates', c, keys);
    return c;
  }

  function removeCandidate(id) {
    var st = get();
    st.candidates = st.candidates.filter(function (c) { return c.id !== id; });
    if (st.candidate && st.candidate.id === id) st.candidate = null;
    global.DB.remove('candidates', id);
  }

  /* 推进阶段：写入阶段轨迹 */
  function moveStage(id, stage, note) {
    var c = candidateById(id);
    if (!c) return null;
    c.stage = stage;
    c.stageHistory = c.stageHistory || [];
    c.stageHistory.push({ stage: stage, at: Date.now(), note: note || '' });
    c.updatedAt = Date.now();
    if (stage !== '已淘汰') c.rejectReason = '';
    persist('candidates', c, ['stage', 'stageHistory', 'updatedAt']);
    return c;
  }

  function rejectCandidate(id, reason) {
    var c = candidateById(id);
    if (!c) return null;
    c.stage = '已淘汰';
    c.rejectReason = reason || '';
    c.stageHistory = c.stageHistory || [];
    c.stageHistory.push({ stage: '已淘汰', at: Date.now(), note: reason || '' });
    c.updatedAt = Date.now();
    persist('candidates', c, ['stage', 'stageHistory', 'updatedAt']);
    return c;
  }

  /* 淘汰原因：线上 candidates 表没有 rejectReason 字段（写入被平台拒），云端只留 stageHistory.note */
  function rejectNote(c) {
    if (!c) return '';
    if (c.rejectReason) return c.rejectReason;
    var h = (c.stageHistory || []).filter(function (x) { return x && x.stage === '已淘汰' && x.note; });
    return h.length ? h[h.length - 1].note : '';
  }

  /* 候选人已到达过的阶段（用于漏斗统计） */
  function reachedStages(c) {
    var set = {};
    (c.stageHistory || []).forEach(function (h) {
      if (STAGE_IDX[h.stage] != null) set[h.stage] = true;
    });
    if (c.stage !== '已淘汰' && STAGE_IDX[c.stage] != null) {
      for (var i = 0; i <= STAGE_IDX[c.stage]; i++) set[STAGES[i]] = true;
    }
    return STAGES.filter(function (s) { return set[s]; });
  }

  /* ---------------- 面试场次 ---------------- */
  function sessionById(id) {
    var s = get();
    if (s.session && s.session.id === id) return s.session;
    for (var i = 0; i < s.sessions.length; i++) if (s.sessions[i].id === id) return s.sessions[i];
    return null;
  }

  function sessionByCode(code) {
    var s = get(), c = String(code || '').toUpperCase().replace(/\s/g, '');
    for (var i = 0; i < s.sessions.length; i++) if (s.sessions[i].code === c) return s.sessions[i];
    return null;
  }

  function addSession(ses) {
    var st = get();
    ses.id = ses.id || uid('ses');
    var codes = (st.codes || []).concat(st.sessions.map(function (x) { return x.code; }));
    ses.code = ses.code || makeCode(codes);
    ses.createdAt = ses.createdAt || Date.now();
    st.sessions.unshift(ses);
    persist('sessions', ses);
    return ses;
  }

  function updateSession(id, patch) {
    var t = sessionById(id);
    if (!t) return null;
    Object.keys(patch).forEach(function (k) { t[k] = patch[k]; });
    persist('sessions', t, Object.keys(patch));
    return t;
  }

  function removeSession(id) {
    var st = get();
    st.sessions = st.sessions.filter(function (s) { return s.id !== id; });
    global.DB.remove('sessions', id);
  }

  /* ---------------- 面试评价（独立表，人力可见） ---------------- */
  function reviewOf(ses) {
    if (!ses) return null;
    var st = get();
    for (var i = 0; i < (st.reviews || []).length; i++) {
      if (st.reviews[i].sessionId === ses.id) return st.reviews[i];
    }
    return null;
  }

  /* 按候选人取最新一条评价：候选人表不再冗余 sessionId，列表打分从这里取 */
  /* 是否 AI 初筛记录：reviews 表同时存人工面试评价与 AI 初筛回填，
     简历池的「初筛分」只能取 AI 的，否则会显示成面试分 */
  function isAiReview(r) {
    if (!r) return false;
    if (/^AI/i.test(String(r.reviewer || ''))) return true;
    return /^AI 初筛/.test(String(r.summary || ''));
  }

  function reviewByCandidate(cid) {
    var st = get(), best = null;
    (st.reviews || []).forEach(function (r) {
      if (r.candidateId !== cid || r.score == null) return;
      if (!isAiReview(r)) return;
      if (!best || (r.reviewedAt || 0) > (best.reviewedAt || 0)) best = r;
    });
    return best;
  }

  function addReview(r) {
    var st = get();
    r.id = r.id || uid('rev');
    r.reviewedAt = r.reviewedAt || Date.now();
    st.reviews = st.reviews || [];
    st.reviews.unshift(r);
    persist('reviews', r);
    return r;
  }

  function updateReview(id, patch) {
    var st = get(), t = null;
    for (var i = 0; i < (st.reviews || []).length; i++) if (st.reviews[i].id === id) t = st.reviews[i];
    if (!t) return null;
    Object.keys(patch).forEach(function (k) { t[k] = patch[k]; });
    persist('reviews', t, Object.keys(patch));
    return t;
  }

  function removeReview(id) {
    var st = get();
    st.reviews = (st.reviews || []).filter(function (x) { return x.id !== id; });
    global.DB.remove('reviews', id);
  }


  /* ---------------- 招聘平台 / 岗位发布 / 简历同步（CDP 托管） ---------------- */
  function platforms() { return (get().platforms || []).slice(); }
  function platformById(id) {
    var list = get().platforms || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function addPlatform(p) {
    var s = get();
    p.id = p.id || uid('plt');
    p.createdAt = p.createdAt || Date.now();
    p.loginState = p.loginState || '未登录';
    p.enabled = p.enabled !== false;
    s.platforms.unshift(p);
    persist('platforms', p);
    return p;
  }
  function updatePlatform(id, patch) {
    var p = platformById(id);
    if (!p) return null;
    Object.keys(patch).forEach(function (k) { p[k] = patch[k]; });
    persist('platforms', p, Object.keys(patch));
    return p;
  }
  function removePlatform(id) {
    var s = get();
    s.platforms = (s.platforms || []).filter(function (x) { return x.id !== id; });
    global.DB.remove('platforms', id);
  }
  function publishes() { return (get().jobPublishes || []).slice(); }
  function publishesOfJob(jobId) {
    return publishes().filter(function (x) { return x.jobId === jobId; });
  }
  function addPublish(p) {
    var s = get();
    p.id = p.id || uid('pub');
    p.updatedAt = p.updatedAt || Date.now();
    p.status = p.status || '待发布';
    s.jobPublishes.unshift(p);
    persist('jobPublishes', p);
    return p;
  }
  function updatePublish(id, patch) {
    var s = get(), t = null;
    (s.jobPublishes || []).forEach(function (x) { if (x.id === id) t = x; });
    if (!t) return null;
    Object.keys(patch).forEach(function (k) { t[k] = patch[k]; });
    t.updatedAt = Date.now();
    persist('jobPublishes', t, Object.keys(patch).concat(['updatedAt']));
    return t;
  }

  function syncs() { return (get().resumeSyncs || []).slice(); }
  function addSync(o) {
    var s = get();
    o.id = o.id || uid('sync');
    o.createdAt = o.createdAt || Date.now();
    o.status = o.status || '排队中';
    s.resumeSyncs.unshift(o);
    persist('resumeSyncs', o);
    return o;
  }
  function updateSync(id, patch) {
    var s = get(), t = null;
    (s.resumeSyncs || []).forEach(function (x) { if (x.id === id) t = x; });
    if (!t) return null;
    Object.keys(patch).forEach(function (k) { t[k] = patch[k]; });
    persist('resumeSyncs', t, Object.keys(patch));
    return t;
  }
  function clampScore(v) { return Math.max(0, Math.min(100, Math.round(Number(v)))); }

  /* 采用分：评价表里的 score（人工复核后写回）> 内存中的系统分 */
  function finalScore(ses) {
    if (!ses) return null;
    var rev = reviewOf(ses);
    if (rev && rev.score != null && String(rev.score).trim() !== '' && !isNaN(Number(rev.score))) {
      return clampScore(rev.score);
    }
    if (ses.evaluation && ses.evaluation.score != null) return clampScore(ses.evaluation.score);
    return null;
  }

  /* ---------------- 面试安排 ---------------- */
  function interviewById(id) {
    var s = get();
    for (var i = 0; i < s.interviews.length; i++) if (s.interviews[i].id === id) return s.interviews[i];
    return null;
  }

  function addInterview(iv) {
    var st = get();
    iv.id = iv.id || uid('iv');
    iv.createdAt = iv.createdAt || Date.now();
    iv.status = iv.status || '待进行';
    st.interviews.push(iv);
    persist('interviews', iv);
    return iv;
  }

  function updateInterview(id, patch) {
    var t = interviewById(id);
    if (!t) return null;
    Object.keys(patch).forEach(function (k) { t[k] = patch[k]; });
    persist('interviews', t, Object.keys(patch));
    return t;
  }

  function removeInterview(id) {
    var st = get();
    st.interviews = st.interviews.filter(function (x) { return x.id !== id; });
    global.DB.remove('interviews', id);
  }

  /* ---------------- Offer 与入职 ---------------- */
  function offerById(id) {
    var s = get();
    for (var i = 0; i < s.offers.length; i++) if (s.offers[i].id === id) return s.offers[i];
    return null;
  }

  function offerByCandidate(cid) {
    var s = get();
    for (var i = 0; i < s.offers.length; i++) if (s.offers[i].candidateId === cid) return s.offers[i];
    return null;
  }

  function addOffer(o) {
    var st = get();
    o.id = o.id || uid('off');
    o.createdAt = o.createdAt || Date.now();
    o.status = o.status || '草拟';
    st.offers.unshift(o);
    persist('offers', o);
    return o;
  }

  function updateOffer(id, patch) {
    var t = offerById(id);
    if (!t) return null;
    Object.keys(patch).forEach(function (k) { t[k] = patch[k]; });
    persist('offers', t, Object.keys(patch));
    return t;
  }

  function removeOffer(id) {
    var st = get();
    st.offers = st.offers.filter(function (x) { return x.id !== id; });
    global.DB.remove('offers', id);
  }

  /* ---------------- 录用审批单 ---------------- */
  function approvalById(id) {
    var s = get();
    for (var i = 0; i < (s.approvals || []).length; i++) if (s.approvals[i].id === id) return s.approvals[i];
    return null;
  }

  function approvalByCandidate(cid) {
    var s = get();
    var hit = null;
    (s.approvals || []).forEach(function (a) {
      if (a.candidateId !== cid) return;
      if (!hit || (a.createdAt || 0) > (hit.createdAt || 0)) hit = a;
    });
    return hit;
  }

  function addApproval(a) {
    var st = get();
    st.approvals = st.approvals || [];
    a.id = a.id || uid('apr');
    a.createdAt = a.createdAt || Date.now();
    a.status = a.status || '待审批';
    st.approvals.unshift(a);
    persist('approvals', a);
    return a;
  }

  function updateApproval(id, patch) {
    var t = approvalById(id);
    if (!t) return null;
    Object.keys(patch).forEach(function (k) { t[k] = patch[k]; });
    persist('approvals', t, Object.keys(patch));
    return t;
  }

  function removeApproval(id) {
    var st = get();
    st.approvals = (st.approvals || []).filter(function (x) { return x.id !== id; });
    global.DB.remove('approvals', id);
  }

  /* ---------------- 落款联系人（云端共享一份，见 contacts.js） ---------------- */
  function contactById(id) {
    var s = get();
    for (var i = 0; i < (s.contacts || []).length; i++) if (s.contacts[i].id === id) return s.contacts[i];
    return null;
  }

  function addContact(c) {
    var st = get();
    st.contacts = st.contacts || [];
    c.id = c.id || uid('ct');
    c.createdAt = c.createdAt || Date.now();
    st.contacts.push(c);
    persist('offerContacts', c);
    return c;
  }

  function updateContact(id, patch) {
    var t = contactById(id);
    if (!t) return null;
    Object.keys(patch).forEach(function (k) { t[k] = patch[k]; });
    persist('offerContacts', t, Object.keys(patch));
    return t;
  }

  function removeContact(id) {
    var st = get();
    st.contacts = (st.contacts || []).filter(function (x) { return x.id !== id; });
    global.DB.remove('offerContacts', id);
  }

  /* ---------------- 员工名册 ---------------- */
  function addEmployee(emp) {
    var st = get();
    st.employees = st.employees || [];
    emp.id = emp.id || uid('emp');
    emp.createdAt = emp.createdAt || Date.now();
    st.employees.unshift(emp);
    persist('employees', emp);
    return emp;
  }

  function removeEmployee(id) {
    var st = get();
    st.employees = (st.employees || []).filter(function (x) { return x.id !== id; });
    global.DB.remove('employees', id);
  }

  /* ---------------- 统计（口径来自 db.js 的聚合查询） ---------------- */
  function funnel(jobId) {
    var st = get();
    if (!jobId && st.agg && st.agg.funnel) return st.agg.funnel;
    var list = st.candidates.filter(function (c) { return !jobId || c.jobId === jobId; });
    return STAGES.map(function (s) {
      var n = list.filter(function (c) { return reachedStages(c).indexOf(s) !== -1; }).length;
      return { stage: s, count: n };
    });
  }

  function channelStats(jobId) {
    var st = get();
    if (!jobId && st.agg && st.agg.channels) return st.agg.channels;
    var list = st.candidates.filter(function (c) { return !jobId || c.jobId === jobId; });
    var map = {};
    list.forEach(function (c) {
      var k = c.channel || '其他';
      if (!map[k]) map[k] = { channel: k, total: 0, interviewed: 0, offered: 0, onboarded: 0 };
      var r = reachedStages(c);
      map[k].total++;
      if (r.indexOf('待一面') !== -1) map[k].interviewed++;
      if (r.indexOf('待入职') !== -1) map[k].offered++;
      if (r.indexOf('已入职') !== -1) map[k].onboarded++;
    });
    return Object.keys(map).map(function (k) {
      var o = map[k];
      o.ivRate = o.total ? Math.round(o.interviewed / o.total * 100) : 0;
      o.ofRate = o.interviewed ? Math.round(o.offered / o.interviewed * 100) : 0;
      o.obRate = o.offered ? Math.round(o.onboarded / o.offered * 100) : 0;
      return o;
    }).sort(function (a, b) { return b.total - a.total; });
  }

  /* 招聘周期：入库 → 入职（天） */
  function cycleDays(c) {
    var start = c.createdAt;
    var end = null;
    (c.stageHistory || []).forEach(function (h) { if (h.stage === '已入职') end = h.at; });
    if (!end) return null;
    return daysBetween(start, end);
  }

  global.Store = {
    STAGES: STAGES, STAGE_IDX: STAGE_IDX, CHANNELS: CHANNELS, ROUNDS: ROUNDS,
    MODES: MODES, OFFER_STATUS: OFFER_STATUS,
    get: get, save: save, scope: scope, persist: persist, resolveId: resolveId,
    onWriteError: onWriteError, remapId: remapId, seedState: seedState, isHydrated: isHydrated,
    uid: uid, makeCode: makeCode, esc: esc, nl2br: nl2br,
    fmtDate: fmtDate, fmtDateTime: fmtDateTime, fmtClock: fmtClock,
    dayStart: dayStart, daysBetween: daysBetween,
    finalScore: finalScore, reachedStages: reachedStages, cycleDays: cycleDays,
    jobById: jobById, addJob: addJob, updateJob: updateJob, removeJob: removeJob, importJobs: importJobs,
    candidateById: candidateById, addCandidate: addCandidate, updateCandidate: updateCandidate,
    removeCandidate: removeCandidate, moveStage: moveStage, rejectCandidate: rejectCandidate,
    sessionById: sessionById, sessionByCode: sessionByCode,
    addSession: addSession, updateSession: updateSession, removeSession: removeSession,
    reviewOf: reviewOf, reviewByCandidate: reviewByCandidate, addReview: addReview,
    decorate: decorate, decorateAll: decorateAll, candOf: candOf, updateReview: updateReview, removeReview: removeReview,
    interviewById: interviewById, addInterview: addInterview, updateInterview: updateInterview,
    platforms: platforms, platformById: platformById, addPlatform: addPlatform,
    updatePlatform: updatePlatform, removePlatform: removePlatform,
    publishes: publishes, publishesOfJob: publishesOfJob, addPublish: addPublish, updatePublish: updatePublish,
    syncs: syncs, addSync: addSync, updateSync: updateSync,
    removeInterview: removeInterview,
    offerById: offerById, offerByCandidate: offerByCandidate,
    addOffer: addOffer, updateOffer: updateOffer, removeOffer: removeOffer,
    approvalById: approvalById, approvalByCandidate: approvalByCandidate,
    addApproval: addApproval, updateApproval: updateApproval, removeApproval: removeApproval,
    contactById: contactById, addContact: addContact, updateContact: updateContact, removeContact: removeContact,
    addEmployee: addEmployee, removeEmployee: removeEmployee,
    funnel: funnel, channelStats: channelStats, rejectNote: rejectNote
  };
})(window);
