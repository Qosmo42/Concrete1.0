/* 数据访问层（DB）：把 8 张云表的读写收在一处
 *
 * 设计要点
 * 1. 只取当前屏幕需要的记录、只取需要的字段（select），列表分页；
 * 2. 写入按「一条记录」提交，不再整状态回写；
 * 3. 行 ↔ 应用对象在这里做一次映射：日期统一转毫秒，结构化字段统一 JSON 编解码，
 *    页面层拿到的对象形状与 1.1.x 完全一致，视图代码不用关心云端格式；
 * 4. 表名一律取 Cloud.CLASSES（回执给出的完整类名）。
 */
(function (global) {

  /* cloud.js 是 <script type="module">，比本文件（普通 script）晚执行：
     bootCloud() 轮询到 window.Cloud 之后才会调用 DB 的任何方法，
     所以这里必须每次「用的时候现取」，绝不能在文件顶层缓存。 */
  function CF() {
    var c = global.Cloud;
    if (!c) throw new Error('云数据服务尚未连接');
    return c;
  }

  'use strict';

  var DB = global.DB = {};

  /* ---------------- 字段映射 ---------------- */
  /* 日期字段：云端 ISO 8601 字符串 ↔ 页面毫秒数 */
  var DATE_FIELDS = {
    jobs: ['openedAt', 'createdAt'],
    candidates: ['createdAt', 'offerIssuedAt', 'offerDeadline', 'updatedAt'],
    sessions: ['startedAt', 'submittedAt', 'createdAt'],
    reviews: ['reviewedAt', 'createdAt'],
    interviews: ['at', 'createdAt'],
    offers: ['sendAt', 'replyAt', 'onboardDate', 'replyDeadline', 'onboardedAt', 'createdAt'],
    approvals: ['decidedAt', 'createdAt'],
    offerContacts: ['createdAt'],
    employees: ['onboardDate', 'createdAt'],
    platforms: ['lastCheckAt', 'lastSeenAt', 'createdAt'],
    /* updatedAt 是平台系统保留字段，写它会整条被拒；系统值由 fromRow 补回，不进白名单 */
    jobPublishes: ['publishedAt', 'waitingSince', 'claimedAt', 'leaseUntil', 'createdAt'],
    resumeSyncs: ['startedAt', 'finishedAt', 'waitingSince', 'claimedAt', 'leaseUntil', 'createdAt'],
    /* uploadedAt 线上是 String：写毫秒会被平台判 schema mismatch，必须走 ISO */
    resumeFiles: ['uploadedAt'],
    rounds: ['scheduledAt', 'reviewedAt', 'createdAt']
  };
  /* JSON 字段：云端字符串 ↔ 页面数组/对象 */
  var JSON_FIELDS = {
    jobs: ['skills'],
    candidates: ['skills', 'projects', 'stageHistory'],
    sessions: ['questions', 'answers'],
    reviews: ['dimensionScores', 'strengths', 'risks', 'matchItems', 'riskItems'],
    interviews: [],
    employees: [],
    platforms: [],
    jobPublishes: [],
    resumeSyncs: ['filters', 'items'],
    rounds: ['interviewers'],
    offers: ['checklist']
  };

  /* 各表允许写入的字段（白名单，避免把 UI 状态写进云端） */
  var WRITABLE = {
    /* 注意：owner 是平台保留字段，不能用；岗位负责人写入 ownerName */
    jobs: ['title', 'dept', 'jobCode', 'headcount', 'edu', 'years', 'skills', 'jd', 'status', 'openedAt',
      'team', 'hireType', 'salary', 'ownerName', 'publisher', 'major'],
    candidates: ['name', 'phone', 'email', 'jobId', 'jobTitle', 'channel', 'stage', 'stageHistory',
      'years', 'edu', 'school', 'major', 'skills', 'projects', 'resumeSummary', 'resumeText',
      'fileName', 'interviewPlan', 'offerStatus', 'offerPosition', 'offerSalary', 'offerLevel',
      'offerNote', 'offerIssuedAt', 'offerDeadline',
      'aiScore', 'aiReason', 'aiScoredAt', 'aiScoreJob'],
    sessions: ['code', 'candidateId', 'jobId', 'jobTitle', 'questions', 'answers', 'status',
      'startedAt', 'submittedAt', 'durationSec'],
    reviews: ['sessionId', 'candidateId', 'jobId', 'score', 'summary', 'strengths', 'risks',
      'suggestion', 'dimensionScores', 'matchItems', 'riskItems', 'talentScore', 'reviewer', 'reviewedAt'],
    interviews: ['candidateId', 'candidateName', 'jobId', 'jobTitle', 'round', 'at', 'duration',
      'mode', 'location', 'interviewer', 'status', 'note'],
    offers: ['candidateId', 'candidateName', 'jobId', 'jobTitle', 'salary', 'months', 'level',
      'status', 'sendAt', 'replyAt', 'onboardDate', 'onboardStatus', 'note',
      /* 录用通知书与入职跟踪（回执 revision 11 新增 8 个字段） */
      'approvalId', 'replyDeadline', 'mailTo', 'mailSubject', 'mailBody', 'checklist', 'onboardedAt', 'operator'],
    /* 拟录用人员审批单（回执 revision 11 建表）；createdAt 由平台系统字段提供，不入白名单 */
    approvals: ['candidateId', 'candidateName', 'jobId', 'jobTitle', 'deptTeam',
      'gender', 'eduTop', 'schoolTop', 'majorTop', 'schoolFirst', 'majorFirst',
      'age', 'years', 'examScore', 'round1Score', 'round2Score', 'round3Score',
      'evalSummary', 'psychoZone', 'psychoLevel', 'baseSalary', 'probationSalary',
      'note', 'status', 'decidedBy', 'decidedAt', 'rejectReason', 'createdBy'],
    employees: ['candidateId', 'name', 'dept', 'jobId', 'mentor', 'onboardDate', 'phone', 'email', 'status'],
    resumeFiles: ['candidateId', 'fileName', 'mimeType', 'sizeBytes', 'data', 'uploadedAt'],
    /* 两轮面试流程：一条 = 某候选人某一轮（roundNo 1/2/3） */
    rounds: ['candidateId', 'candidateName', 'jobId', 'jobTitle', 'roundNo', 'roundName',
      'interviewers', 'leadInterviewer', 'status', 'result', 'score', 'comment',
      'reviewer', 'reviewedAt', 'scheduledAt', 'operator',
      /* 笔试成绩记在一面轮次上（回执 revision 16 新增两个字段） */
      'writtenScore', 'writtenExempt'],
    /* 招聘平台绑定：一条 = 一个平台的一种连接方式（CDP 端口 / 浏览器扩展） */
    platforms: ['name', 'label', 'connectMode', 'cdpEndpoint', 'extensionToken', 'account',
      'loginState', 'enabled', 'lastCheckAt', 'lastSeenAt', 'windowLabel', 'note'],
    /* 岗位发布任务：一个岗位 × 一个平台 一条，带「等待人工」接力字段 */
    jobPublishes: ['jobId', 'jobTitle', 'platformId', 'platform', 'platformLabel', 'status',
      'waitReason', 'waitUrl', 'waitingSince', 'claimedBy', 'claimedAt', 'leaseUntil', 'attempts',
      'platformJobId', 'url', 'message', 'operator', 'publishedAt'],
    /* 简历同步 / 平台搜索任务：一次运行一条，结果列表在 items(JSON)，同样带接力字段 */
    resumeSyncs: ['platformId', 'platform', 'platformLabel', 'mode', 'keyword', 'city', 'filters',
      'status', 'waitReason', 'waitUrl', 'waitingSince', 'claimedBy', 'claimedAt', 'leaseUntil', 'attempts',
      'found', 'imported', 'skipped', 'message', 'items', 'operator', 'startedAt', 'finishedAt'],
    /* 落款联系人：云端共享一份（不按登录用户切分），发录用通知书时选一位 */
    offerContacts: ['name', 'title', 'phone', 'email', 'org', 'note', 'isDefault', 'sortNo', 'createdBy']
  };

  function toMs(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return v;
    var t = new Date(v).getTime();
    return isNaN(t) ? null : t;
  }

  function toIso(v) {
    if (v == null || v === '') return null;
    var t = typeof v === 'number' ? v : new Date(v).getTime();
    if (isNaN(t)) return null;
    return new Date(t).toISOString();
  }

  function parseJson(v, dft) {
    if (v == null || v === '') return dft;
    if (typeof v !== 'string') return v;
    try { return JSON.parse(v); } catch (e) { return dft; }
  }

  function stringify(v) {
    if (v == null) return null;
    if (typeof v === 'string') return v;
    try { return JSON.stringify(v); } catch (e) { return null; }
  }

  /* Parse.Object → 普通对象。
   *
   * q.find() / q.first() 回来的是 Parse.Object 实例，业务字段存在 attributes 里、
   * 通过原型 getter 暴露，**不是自有可枚举属性**。直接 Object.keys(row) 只能拿到
   * id / className / _objCount / createdAt，于是「记录读到了、字段全丢」：
   * 列表显示 ?、—、undefined，按 stage 的计数却正常（过滤走服务端）。
   * 统一在这里展开一次，后面所有视图拿到的形状不变。
   */
  function rawOf(row) {
    if (!row) return row;
    if (typeof row.toJSON === 'function' && typeof row.get === 'function') {
      var src = null;
      try { src = row.toJSON(); } catch (e) { src = null; }
      if (!src || typeof src !== 'object') {
        /* 兜底：toJSON() 因 _obj 为 null 抛错时退回 attributes。
           注意 attributes 是**冻结**对象（且每次取都是新副本）：
           直接往上写 id 在严格模式下抛 TypeError、非严格下静默失败，
           所以先拷成普通对象，再补 id。 */
        src = {};
        try {
          if (row.attributes && typeof row.attributes === 'object') src = row.attributes;
        } catch (e2) { src = {}; }
      }
      var j = {};
      Object.keys(src).forEach(function (k) { j[k] = src[k]; });
      /* Parse.Object 的 objectId 挂在实例的 `id` 上，不在 attributes 里。
         不补的话页面 `j.id.slice(-6)` 直接炸「Cannot read properties of undefined」。 */
      var rowId = j.id || j.objectId || row.id || row.objectId;
      j.id = rowId;
      j.objectId = j.objectId || rowId;
      return j;
    }
    return row;
  }

  /* 行 → 页面对象 */
  function fromRow(kind, row) {
    if (!row) return null;
    var raw = rawOf(row);
    var o = { id: raw.id || raw.objectId };
    var dates = DATE_FIELDS[kind] || [], jsons = JSON_FIELDS[kind] || [];
    Object.keys(raw).forEach(function (k) {
      if (k === 'id' || k === 'objectId' || k === 'createdAt' || k === 'updatedAt') return;
      o[k] = raw[k];
    });
    dates.forEach(function (k) { if (k in o) o[k] = toMs(o[k]); });
    jsons.forEach(function (k) {
      if (!(k in o)) return;
      var parsed = parseJson(o[k], k === 'dimensionScores' ? null : []);
      /* 历史数据里 reviews.risks/strengths 存的是纯文本而非 JSON 数组：包成一条，避免整段丢失。
         只对这两个字段生效，不能波及 skills 等本来就走逗号拆分的字段。 */
      if (kind === 'reviews' && (k === 'risks' || k === 'strengths')
        && Array.isArray(parsed) && !parsed.length && typeof o[k] === 'string' && o[k].trim()) {
        parsed = [o[k].trim()];
      }
      o[k] = parsed;
    });
    /* 兜底：历史数据里 skills 可能是逗号串（先被 JSON 解析成 [] 的也要还原） */
    if (kind === 'jobs' || kind === 'candidates') {
      var splitSkills = function (v) { return String(v).split(/[,，、\s]+/).filter(Boolean); };
      if (typeof o.skills === 'string') o.skills = splitSkills(o.skills);
      else if (Array.isArray(o.skills) && !o.skills.length && typeof raw.skills === 'string' && raw.skills.trim()) {
        o.skills = splitSkills(raw.skills);
      }
    }
    if (raw.createdAt && !o.createdAt) o.createdAt = new Date(raw.createdAt).getTime();
    /* updatedAt 是 Parse 系统字段，上面被跳过；这里补回来，否则「最近更新/更新时间」永远是空 */
    if (raw.updatedAt && !o.updatedAt) o.updatedAt = new Date(raw.updatedAt).getTime();
    return o;
  }

  /* 页面对象 → 行字段（只取白名单） */
  /* 平台保留字段改名映射：页面/历史数据里可能还是旧名，写入时自动映射 */
  var ALIAS = {
    jobs: { ownerName: 'owner' }   /* owner 是平台保留字段，线上建的是 ownerName */
  };

  function toRow(kind, obj, only) {
    var allow = WRITABLE[kind] || [];
    var dates = DATE_FIELDS[kind] || [], jsons = JSON_FIELDS[kind] || [];
    var alias = ALIAS[kind] || {};
    var out = {};
    allow.forEach(function (k) {
      /* only 里可能出现旧字段名（如 owner）：命中别名来源时也要放行，否则「只改负责人」会被静默丢掉 */
      if (only && only.indexOf(k) === -1 && !(alias[k] && only.indexOf(alias[k]) !== -1)) return;
      var srcKey = k;
      if (!(k in obj)) {
        if (alias[k] && (alias[k] in obj)) srcKey = alias[k];
        else return;
      }
      var v = obj[srcKey];
      if (dates.indexOf(k) !== -1) { out[k] = toIso(v); return; }
      if (jsons.indexOf(k) !== -1) { out[k] = stringify(v); return; }
      if (typeof v === 'number' || typeof v === 'boolean') { out[k] = v; return; }
      out[k] = v == null ? null : String(v);
    });
    return out;
  }

  DB.fromRow = fromRow;
  DB.toRow = toRow;
  DB.toIso = toIso;
  DB.toMs = toMs;

  /* ---------------- 查询构造 ---------------- */
  function cls(kind) {
    var c = CF().CLASSES && CF().CLASSES[kind];
    if (!c) throw new Error('未知数据表：' + kind);
    return c;
  }

  function escRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  function applyOne(q, key, v) {
    var P = CF().Parse;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      Object.keys(v).forEach(function (op) {
        var val = v[op];
        if (op === '$in') q.containedIn(key, val);
        else if (op === '$nin') q.notContainedIn(key, val);
        else if (op === '$ne') q.notEqualTo(key, val);
        else if (op === '$gt') q.greaterThan(key, val);
        else if (op === '$gte') q.greaterThanOrEqualTo(key, val);
        else if (op === '$lt') q.lessThan(key, val);
        else if (op === '$lte') q.lessThanOrEqualTo(key, val);
        else if (op === '$exists') { if (val) q.exists(key); else q.doesNotExist(key); }
        else if (op === '$contains') q.matches(key, escRe(val), 'i');
        else if (op === '$startsWith') q.startsWith(key, val);
        else if (op === '$regex') q.matches(key, val, 'i');
      });
      return;
    }
    if (Array.isArray(v)) { q.containedIn(key, v); return; }
    if (v === null) { q.doesNotExist(key); return; }
    q.equalTo(key, v);
  }

  /* ---------------- 团队数据边界（团队负责人） ----------------
   * 团队负责人只看本团队岗位的招聘数据：岗位按 team 过滤，其余表按 jobId 落在本团队岗位集合内。
   * jobIds 由 DB.scope 在装载前先查一次岗位填好；未就绪时按空集合处理 ——
   * 宁可少看到数据，也不能把别的团队数据漏出去。 */
  DB._team = null;
  DB.setTeam = function (t) {
    if (!t) { DB._team = null; return; }
    /* jobsOnly：只把边界用在岗位表上，其余表不设边界。
       面试官要能看本团队岗位页面，但简历池、面试与评价仍是全量可见，所以用这个模式。 */
    /* jobsOnly 模式下即使团队为空也保留边界：岗位查不到，其余表照常全量 */
    if (!t.team && !t.jobsOnly) { DB._team = null; return; }
    DB._team = { team: t.team || '', jobIds: t.jobIds || null, jobsOnly: !!t.jobsOnly };
  };

  var TEAM_SCOPED = { candidates: 1, interviews: 1, reviews: 1, sessions: 1, offers: 1, employees: 1, rounds: 1, approvals: 1 };

  function applyTeam(kind, where) {
    var t = DB._team;
    if (!t) return where;
    if (kind === 'jobs') { where.team = t.team; return where; }
    if (t.jobsOnly) return where;
    if (!TEAM_SCOPED[kind]) return where;
    var ids = t.jobIds || [];
    if (where.jobId === undefined) { where.jobId = { $in: ids }; return where; }
    var cur = where.jobId;
    if (typeof cur === 'string') { if (ids.indexOf(cur) === -1) where.jobId = { $in: [] }; }
    else if (cur && typeof cur === 'object' && cur.$in) {
      where.jobId = { $in: cur.$in.filter(function (x) { return ids.indexOf(x) !== -1; }) };
    }
    return where;
  }

  function build(kind, opts) {
    opts = opts || {};
    var P = CF().Parse;
    var where = {};
    Object.keys(opts.where || {}).forEach(function (k) { where[k] = opts.where[k]; });
    where = applyTeam(kind, where);
    var base = {};
    Object.keys(where).forEach(function (k) { if (k !== '$or' && k !== '$and') base[k] = where[k]; });

    var q;
    if (where.$or && where.$or.length) {
      var branches = where.$or.map(function (b) {
        var w = {};
        Object.keys(base).forEach(function (k) { w[k] = base[k]; });
        Object.keys(b).forEach(function (k) { w[k] = b[k]; });
        return build(kind, { where: w });
      });
      q = P.Query.or.apply(P.Query, branches);
    } else {
      q = new P.Query(cls(kind));
      Object.keys(base).forEach(function (k) { applyOne(q, k, base[k]); });
    }
    (opts.select || []).forEach(function (f) { q.select(f); });
    if (opts.order) {
      if (opts.order.asc) q.ascending(opts.order.key); else q.descending(opts.order.key);
    }
    q.limit(Math.min(opts.limit || 50, 1000));
    if (opts.skip) q.skip(opts.skip);
    return q;
  }

  /* 列表：返回页面对象数组 */
  DB.list = function (kind, opts) {
    var q = build(kind, opts);
    return CF().run(function () { return q.find(); }).then(function (rows) {
      return (rows || []).map(function (r) { return fromRow(kind, r); });
    });
  };

  /* 计数：服务端 count，不搬数据 */
  DB.count = function (kind, where) {
    var q = build(kind, { where: where, limit: 1 });
    return CF().run(function () { return q.count(); });
  };

  /* 单条 */
  DB.get = function (kind, id, select) {
    if (!id) return Promise.resolve(null);
    var q = build(kind, { where: { objectId: id }, select: select, limit: 1 });
    return CF().run(function () { return q.first(); }).then(function (r) { return fromRow(kind, r); });
  };

  /* 分页扫描（统计用，字段极少，有上限） */
  DB.scan = function (kind, opts) {
    opts = opts || {};
    var pageSize = Math.min(opts.pageSize || 500, 1000);
    var max = opts.max || 2000;
    var rows = [], skip = 0;

    function step() {
      var q = build(kind, {
        where: opts.where, select: opts.select,
        order: opts.order || { key: 'createdAt', asc: true },
        limit: pageSize, skip: skip
      });
      return CF().run(function () { return q.find(); }).then(function (batch) {
        batch = batch || [];
        batch.forEach(function (r) { rows.push(fromRow(kind, r)); });
        skip += batch.length;
        if (batch.length < pageSize || rows.length >= max) {
          return { rows: rows.slice(0, max), truncated: rows.length >= max };
        }
        return step();
      });
    }
    return step();
  };

  /* ---------------- 写入 ---------------- */
  var pending = {};   /* 本地临时 id → Promise<真实 objectId> */

  DB.isTemp = function (id) { return /^(cand|job|ses|rev|iv|off|emp)_/.test(String(id || '')); };

  DB.create = function (kind, obj) {
    var fields = toRow(kind, obj);
    var p = CF().saveRecord(cls(kind), null, fields).then(function (id) {
      if (obj && obj.id) pending[obj.id] = Promise.resolve(id);
      return id;
    });
    if (obj && obj.id) pending[obj.id] = p;
    return p;
  };

  DB.update = function (kind, id, patch) {
    var fields = toRow(kind, patch, patch ? Object.keys(patch) : null);
    if (!Object.keys(fields).length) return Promise.resolve(id);
    return DB.resolve(id).then(function (real) {
      if (!real) return null;
      return CF().saveRecord(cls(kind), real, fields);
    });
  };

  DB.remove = function (kind, id) {
    return DB.resolve(id).then(function (real) {
      if (!real) return null;
      return CF().destroyRecord(cls(kind), real);
    });
  };

  /* 本地新建记录的 id 在写入完成前是临时的，这里统一解析成真实 id */
  DB.resolve = function (id) {
    if (!id) return Promise.resolve(null);
    if (pending[id]) return pending[id];
    return Promise.resolve(id);
  };

  /* 等到真实 id 再继续：新建记录的入库是排队异步的，刚创建时 pending 里还没登记，
     直接 resolve 会拿到临时 id，把子表数据挂到不存在的候选人上。 */
  function waitRealId(id, ms) {
    var end = Date.now() + (ms || 15000);
    function step() {
      if (!DB.isTemp(id)) return Promise.resolve(id);
      var p = pending[id];
      if (p) {
        return p.then(function (real) {
          if (real && !DB.isTemp(real)) return real;
          return step();
        }, function () { return id; });
      }
      if (Date.now() > end) return Promise.resolve(id);   /* 兜底：不把用户卡死在这 */
      return new Promise(function (r) { setTimeout(r, 200); }).then(step);
    }
    return step();
  }
  DB.waitRealId = waitRealId;

  /* 简历原件（单独表，按需取，不进候选人列表） */
  DB.resumeFile = function (candidateId) {
    var q = build('resumeFiles', { where: { candidateId: candidateId }, limit: 1 });
    return CF().run(function () { return q.first(); }).then(function (r) { return fromRow('resumeFiles', r); });
  };

  DB.saveResumeFile = function (candidateId, file) {
    /* 候选人刚创建时 id 还是临时的（cand_xxx）：原件必须挂到真实 id，否则详情页永远查不到 */
    return waitRealId(candidateId).then(function (realId) {
      var cid = realId || candidateId;
      var q = build('resumeFiles', { where: { candidateId: cid }, limit: 1 });
      return CF().run(function () { return q.first(); }).then(function (row) {
        var fields = toRow('resumeFiles', file);
        fields.candidateId = cid;
        return CF().saveRecord(cls('resumeFiles'), row ? row.id : null, fields);
      });
    });
  };

  /* ---------------- 统计（服务端计数 + 极小字段扫描） ---------------- */
  var STAGES = ['待筛选', '待一面', '待二面', '待发Offer', '待入职', '已入职'];

  DB.aggregate = function (jobId) {
    var where = jobId ? { jobId: jobId } : {};
    var out = {
      total: 0, scanned: 0, truncated: false, byStage: {}, byChannel: {},
      monthNew: 0, active: 0, hired: 0, rejected: 0
    };
    var monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);

    return DB.count('candidates', where).then(function (n) {
      out.total = n || 0;
      /* 只取 4 个标量字段，上限 2000 条；超出时页面会标注「基于最近 N 条」 */
      return DB.scan('candidates', {
        where: where, select: ['stage', 'channel', 'stageHistory', 'createdAt'],
        order: { key: 'createdAt', asc: false }, max: 2000
      });
    }).then(function (res) {
      out.scanned = res.rows.length;
      out.truncated = res.truncated || out.total > res.rows.length;
      STAGES.forEach(function (s) { out.byStage[s] = 0; });

      res.rows.forEach(function (c) {
        var reached = (global.Store && global.Store.reachedStages)
          ? global.Store.reachedStages(c) : [c.stage];
        reached.forEach(function (s) { if (s in out.byStage) out.byStage[s]++; });
        if (c.stage === '已入职') out.hired++;
        if (c.stage === '已淘汰') out.rejected++;
        if (c.stage !== '已淘汰' && c.stage !== '已入职') out.active++;
        if ((c.createdAt || 0) >= monthStart.getTime()) out.monthNew++;

        var k = c.channel || '其他';
        if (!out.byChannel[k]) out.byChannel[k] = { channel: k, total: 0, interviewed: 0, offered: 0, onboarded: 0 };
        var b = out.byChannel[k];
        b.total++;
        if (reached.indexOf('待一面') !== -1) b.interviewed++;
        if (reached.indexOf('待入职') !== -1) b.offered++;
        if (reached.indexOf('已入职') !== -1) b.onboarded++;
      });

      out.channels = Object.keys(out.byChannel).map(function (k) {
        var o = out.byChannel[k];
        o.ivRate = o.total ? Math.round(o.interviewed / o.total * 100) : 0;
        o.ofRate = o.interviewed ? Math.round(o.offered / o.interviewed * 100) : 0;
        o.obRate = o.offered ? Math.round(o.onboarded / o.offered * 100) : 0;
        return o;
      }).sort(function (a, b) { return b.total - a.total; });

      out.funnel = STAGES.map(function (s) { return { stage: s, count: out.byStage[s] || 0 }; });
      return out;
    });
  };

  /* ---------------- 按屏幕装载数据（scope） ---------------- */
  var LIGHT_CAND = ['name', 'jobId', 'jobTitle', 'stage', 'channel', 'phone', 'edu', 'years', 'skills', 'createdAt', 'fileName'];
  var LIGHT_JOB = ['title', 'dept', 'status', 'headcount', 'skills', 'years', 'edu'];

  function pageOpts(p) {
    p = p || {};
    var size = Math.min(Math.max(Number(p.size) || 20, 5), 100);
    return { limit: size, skip: Math.max(0, (Number(p.page) || 1) - 1) * size, size: size, page: Number(p.page) || 1 };
  }
  DB.pageOpts = pageOpts;

  /* 每个路由要装载什么，集中在这里，页面层不写查询 */
  DB.scope = function (route, params) {
    params = params || {};
    var out = {};
    var jobsP = function () {
      return DB.list('jobs', { order: { key: 'createdAt', asc: false }, limit: 200 })
        .then(function (r) { out.jobs = r; });
    };

    switch (route) {
      case 'dashboard':
        return Promise.all([
          jobsP(),
          DB.aggregate(''),
          DB.list('interviews', { where: { status: '待进行' }, order: { key: 'at', asc: true }, limit: 100 })
            .then(function (r) { out.interviews = r; }),
          DB.list('sessions', { where: { status: { $ne: '待作答' } }, order: { key: 'submittedAt', asc: false }, limit: 40 })
            .then(function (r) {
              out.sessions = r;
              var sids = r.map(function (x) { return x.id; });
              /* 不再按 session.candidateId 补查候选人：候选人已由本 scope 末尾那条
                 LIGHT_CAND 查询整体装入 out.candidates，这里再查一次只会把它覆盖成
                 子集（历史数据的 candidateId 是 cand_* 临时 id，匹配不到就是 []），
                 而 Promise.all 里谁后返回谁生效 → 工作台「简历库候选人」随机变 0 人。 */
              return sids.length ? DB.list('reviews', { where: { sessionId: { $in: sids } }, limit: 200 })
                .then(function (rv) { out.reviews = rv; }) : Promise.resolve(null);
            }),
          DB.list('offers', { where: { status: { $in: ['草拟', '已发出', '已接受'] } }, order: { key: 'createdAt', asc: false }, limit: 60 })
            .then(function (r) { out.offers = r; }),
          DB.scan('candidates', {
            select: ['name', 'jobTitle', 'stage', 'stageHistory'],
            order: { key: 'updatedAt', asc: false }, max: 20, pageSize: 20
          }).then(function (r) { out.feedCandidates = r.rows; }),
          DB.list('candidates', { select: LIGHT_CAND, order: { key: 'updatedAt', asc: false }, limit: 300 })
            .then(function (r) { out.candidates = r; })
        ]).then(function () { return out; });

      /* 招聘平台管理：平台绑定 + 最近发布记录 + 最近同步任务 */
      case 'platforms':
        return Promise.all([
          jobsP(),
          /* 新表可能还没建：查不到就当没有，不能让整页数据加载失败 */
          DB.list('platforms', { order: { key: 'createdAt', asc: true }, limit: 50 })
            .then(function (r) { out.platforms = r; }, function () { out.platforms = []; }),
          DB.list('jobPublishes', { order: { key: 'updatedAt', asc: false }, limit: 200 })
            .then(function (r) { out.jobPublishes = r; }, function () { out.jobPublishes = []; }),
          DB.list('resumeSyncs', { order: { key: 'createdAt', asc: false }, limit: 60 })
            .then(function (r) { out.resumeSyncs = r; }, function () { out.resumeSyncs = []; })
        ]).then(function () { return out; });

      case 'jobs':
        return Promise.all([
          jobsP().then(function () { return DB.aggregate(''); }).then(function (agg) { out.agg = agg; }),
          /* 岗位列表要显示「收到简历」并用它做筛选：只取轻量字段（上限 300，超出按最近 300 位统计） */
          DB.list('candidates', { select: LIGHT_CAND, order: { key: 'updatedAt', asc: false }, limit: 300 })
            .then(function (r) { out.candidates = r; }, function () { out.candidates = []; }),
          DB.list('platforms', { limit: 50 }).then(function (r) { out.platforms = r; }, function () { out.platforms = []; }),
          DB.list('jobPublishes', { order: { key: 'updatedAt', asc: false }, limit: 300 })
            .then(function (r) { out.jobPublishes = r; }, function () { out.jobPublishes = []; })
        ]).then(function () { return out; });

      case 'candidates':
        return Promise.all([
          jobsP(),
          /* 简历池页头要用：可选的同步平台 + 最近同步任务 */
          DB.list('platforms', { limit: 50 }).then(function (r) { out.platforms = r; }, function () { out.platforms = []; }),
          DB.list('resumeSyncs', { order: { key: 'createdAt', asc: false }, limit: 20 })
            .then(function (r) { out.resumeSyncs = r; }, function () { out.resumeSyncs = []; }),
          DB.list('candidates', {
            where: params.where || {},
            order: params.order || { key: 'updatedAt', asc: false },
            limit: params.size || 20, skip: params.skip || 0
          }).then(function (r) {
            out.candidates = r;
            /* 只取当前这一页候选人的评价，用于卡片打分 */
            var ids = r.map(function (x) { return x.id; });
            if (!ids.length) { out.reviews = []; return null; }
            return Promise.all([
              DB.list('reviews', { where: { candidateId: { $in: ids } }, limit: 200 })
                .then(function (rv) { out.reviews = rv; }),
              /* 面试轮次：简历池要标注「已选 / 面试中」并拦截重复选面 */
              DB.list('rounds', { where: { candidateId: { $in: ids } }, limit: 300 })
                .then(function (rs) { out.rounds = rs; }, function () { out.rounds = []; })
            ]);
          }),
          DB.count('candidates', params.where || {}).then(function (n) { out.candTotal = n || 0; }),
          /* 阶段计数走服务端 count，客户端不搬全量数据 */
          Promise.all(STAGES.concat(['已淘汰']).map(function (s) {
            return DB.count('candidates', { stage: s }).then(function (n) { return n || 0; });
          })).then(function (arr) {
            out.stageCounts = {};
            STAGES.concat(['已淘汰']).forEach(function (s, i) { out.stageCounts[s] = arr[i]; });
          })
        ]).then(function () { return out; });

      case 'candidate':
        return Promise.all([
          DB.get('candidates', params.id).then(function (c) { out.candidate = c; }),
          jobsP(),
          DB.list('sessions', { where: { candidateId: params.id }, order: { key: 'createdAt', asc: false }, limit: 20 })
            .then(function (r) { out.sessions = r; }),
          DB.list('reviews', { where: { candidateId: params.id }, limit: 20 })
            .then(function (r) { out.reviews = r; }),
          DB.list('interviews', { where: { candidateId: params.id }, order: { key: 'at', asc: false }, limit: 20 })
            .then(function (r) { out.interviews = r; }),
          DB.list('offers', { where: { candidateId: params.id }, limit: 5 })
            .then(function (r) { out.offers = r; }),
          /* 两轮面试流程：一轮一条，历史评价全部保留 */
          DB.list('rounds', { where: { candidateId: params.id }, order: { key: 'roundNo', asc: true }, limit: 20 })
            .then(function (r) { out.rounds = r; }, function () { out.rounds = []; }),
          /* 录用审批单：一人一条（新表可能还没建，查不到就当没有） */
          DB.list('approvals', { where: { candidateId: params.id }, limit: 5 })
            .then(function (r) { out.approvals = r; }, function () { out.approvals = []; })
        ]).then(function () { return out; });

      case 'sessions':
        /* sessions 与 rounds 两条链路各自补候选人，合并时去重，避免互相覆盖 */
        var addCands = function (cs) {
          var have = {};
          (out.candidates || []).forEach(function (c) { have[c.id] = 1; });
          out.candidates = (out.candidates || []).concat((cs || []).filter(function (c) { return !have[c.id]; }));
        };
        /* 评价有多个来源（答题会话 / 轮次候选人 / AI 初筛），必须合并而不是整体覆盖：
           Promise.all 里谁后返回谁生效，整体赋值会把先到的那批冲掉。 */
        var addReviews = function (rv) {
          var have = {};
          (out.reviews || []).forEach(function (x) { have[x.id] = 1; });
          out.reviews = (out.reviews || []).concat((rv || []).filter(function (x) { return !have[x.id]; }));
        };
        return Promise.all([
          jobsP(),
          /* 列表不取 answers 正文（体积最大），只取进度需要的 questions */
          DB.list('sessions', {
            where: params.where || {},
            order: params.order || { key: 'createdAt', asc: false },
            limit: params.size || 100, skip: params.skip || 0
          }).then(function (r) {
            out.sessions = r;
            var sids = r.map(function (x) { return x.id; });
            var cids = [];
            r.forEach(function (x) { if (x.candidateId && cids.indexOf(x.candidateId) === -1) cids.push(x.candidateId); });
            return Promise.all([
              sids.length
                ? DB.list('reviews', { where: { sessionId: { $in: sids } }, limit: 200 }).then(addReviews)
                : Promise.resolve(null),
              /* AI 问数回填的初筛评价 sessionId 为空，按候选人再取一次，否则面试记录里看不到五维与匹配度明细 */
              cids.length
                ? DB.list('reviews', { where: { candidateId: { $in: cids } }, limit: 400 })
                  .then(addReviews, function () { return null; })
                : Promise.resolve(null),
              cids.length
                ? DB.list('candidates', { where: { objectId: { $in: cids } }, select: LIGHT_CAND, limit: 200 })
                  .then(addCands)
                : Promise.resolve(null)
            ]);
          }),
          DB.count('sessions', params.where || {}).then(function (n) { out.sesTotal = n || 0; }),
          /* 「面试记录」同一页还要跟踪每个候选人的两轮流程，这里一并装载 */
          DB.list('rounds', { order: { key: 'roundNo', asc: true }, limit: 400 })
            .then(function (r) {
              out.rounds = r;
              /* 轮次上只有姓名/岗位快照，记录详情要看候选人原始信息，按 candidateId 补一批 */
              var ids = [];
              r.forEach(function (x) { if (x.candidateId && ids.indexOf(x.candidateId) === -1) ids.push(x.candidateId); });
              if (!ids.length) return null;
              return Promise.all([
                DB.list('candidates', { where: { objectId: { $in: ids } }, select: LIGHT_CAND, limit: 400 })
                  .then(addCands, function () { return null; }),
                /* 轮次候选人的全部评价（含 AI 初筛那条 sessionId 为空的行）：记录详情要展示五维与匹配度明细 */
                DB.list('reviews', { where: { candidateId: { $in: ids } }, limit: 400 })
                  .then(addReviews, function () { return null; })
              ]);
            }, function () { out.rounds = []; }),
          DB.list('approvals', { order: { key: 'createdAt', asc: false }, limit: 200 })
            .then(function (r) { out.approvals = r; }, function () { out.approvals = []; })
        ]).then(function () { return out; });

      case 'session':
        return Promise.all([
          DB.get('sessions', params.id).then(function (s) { out.session = s; }),
          DB.list('reviews', { where: { sessionId: params.id }, limit: 1 })
            .then(function (r) { out.reviews = r; })
        ]).then(function () {
          if (!out.session) return out;
          return DB.get('candidates', out.session.candidateId).then(function (c) {
            out.candidate = c;
            return out;
          });
        });

      case 'interviews':
        return Promise.all([
          jobsP(),
          DB.list('interviews', {
            where: params.where || {}, order: { key: 'at', asc: true }, limit: 200
          }).then(function (r) { out.interviews = r; }),
          DB.list('candidates', { select: LIGHT_CAND, order: { key: 'createdAt', asc: false }, limit: 60 })
            .then(function (r) { out.candidates = r; }),
          /* 面试安排页要按轮次画日历（含待填评价的轮次） */
          DB.list('rounds', { order: { key: 'roundNo', asc: true }, limit: 400 })
            .then(function (r) { out.rounds = r; }, function () { out.rounds = []; })
        ]).then(function () { return out; });

      case 'offers':
        return Promise.all([
          jobsP(),
          DB.list('offers', { order: { key: 'createdAt', asc: false }, limit: 200 })
            .then(function (r) { out.offers = r; }),
          DB.list('approvals', { order: { key: 'createdAt', asc: false }, limit: 200 })
            .then(function (r) { out.approvals = r; }, function () { out.approvals = []; }),
          /* Offer 管理同一页要渲染审批单上的两轮分数 */
          DB.list('rounds', { order: { key: 'roundNo', asc: true }, limit: 400 })
            .then(function (r) { out.rounds = r; }, function () { out.rounds = []; }),
          DB.list('candidates', { select: LIGHT_CAND, order: { key: 'createdAt', asc: false }, limit: 60 })
            .then(function (r) { out.candidates = r; }),
          /* 落款联系人：录取用与入职页时一并装好，发通知书直接选（云端共享一份） */
          DB.list('offerContacts', { order: { key: 'sortNo', asc: true }, limit: 50 })
            .then(function (r) { out.contacts = r; }, function () { out.contacts = []; })
        ]).then(function () { return out; });

      /* 录用审核页：审批单 + 两轮全通过但还没生成审批单的候选人 */
      case 'approvals':
        return Promise.all([
          jobsP(),
          DB.list('approvals', { order: { key: 'createdAt', asc: false }, limit: 200 })
            .then(function (r) { out.approvals = r; }, function () { out.approvals = []; }),
          DB.list('rounds', { order: { key: 'roundNo', asc: true }, limit: 400 })
            .then(function (r) { out.rounds = r; }, function () { out.rounds = []; }),
          DB.list('candidates', { select: LIGHT_CAND, order: { key: 'updatedAt', asc: false }, limit: 300 })
            .then(function (r) { out.candidates = r; })
        ]).then(function () { return out; });

      case 'employees':
        return DB.list('employees', { order: { key: 'onboardDate', asc: false }, limit: 200 })
          .then(function (r) { out.employees = r; return out; });

      case 'funnel':
      case 'channels':
      case 'analytics':
        return Promise.all([
          jobsP(),
          DB.aggregate(params.jobId || '').then(function (a) { out.agg = a; }),
          DB.list('candidates', { select: LIGHT_CAND, order: { key: 'createdAt', asc: false }, limit: 300 })
            .then(function (r) { out.candidates = r; }),
          DB.list('sessions', { order: { key: 'createdAt', asc: false }, limit: 200 })
            .then(function (r) {
              out.sessions = r;
              var sids = r.map(function (x) { return x.id; });
              if (!sids.length) return null;
              return DB.list('reviews', { where: { sessionId: { $in: sids } }, limit: 300 })
                .then(function (rv) { out.reviews = rv; });
            }),
          DB.list('offers', { order: { key: 'createdAt', asc: false }, limit: 200 })
            .then(function (r) { out.offers = r; })
        ]).then(function () { return out; });

      /* 面试流程页：待填评价 / 待指派下一轮 / 进行中 / 全部通过 */
      case 'flow':
        return Promise.all([
          jobsP(),
          DB.list('rounds', { order: { key: 'roundNo', asc: true }, limit: 400 })
            .then(function (r) { out.rounds = r; }, function () { out.rounds = []; }),
          DB.list('approvals', { order: { key: 'createdAt', asc: false }, limit: 200 })
            .then(function (r) { out.approvals = r; }, function () { out.approvals = []; }),
          DB.list('candidates', { select: LIGHT_CAND, order: { key: 'updatedAt', asc: false }, limit: 300 })
            .then(function (r) { out.candidates = r; })
        ]).then(function () { return out; });

      case 'newSession':
        return Promise.all([
          jobsP(),
          DB.list('candidates', { select: LIGHT_CAND, order: { key: 'createdAt', asc: false }, limit: 60 })
            .then(function (r) { out.candidates = r; }),
          DB.list('sessions', { select: ['code'], limit: 200 }).then(function (r) { out.codes = r.map(function (x) { return x.code; }); })
        ]).then(function () { return out; });

      default:
        return jobsP().then(function () { return out; });
    }
  };
  /* 单元测试钩子：直接校验字段映射（运行时无副作用） */
  DB._toRow = toRow;
  DB._fromRow = fromRow;
})(window);
