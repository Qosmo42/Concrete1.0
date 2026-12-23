/* 简历解析与技能词典 */
(function (global) {
  'use strict';

  // 技能词典：canonical -> 别名
  var DICT = [
    // 编程与工程
    ['Python', ['python']], ['Java', ['java']], ['Go', ['golang', 'go语言']], ['C++', ['c++', 'cpp']],
    ['C#', ['c#']], ['JavaScript', ['javascript', 'js']], ['TypeScript', ['typescript', 'ts']],
    ['SQL', ['sql']], ['Shell', ['shell脚本', 'bash']], ['Scala', ['scala']], ['R语言', ['r语言']],
    // 数据与算法
    ['机器学习', ['机器学习', 'machine learning']], ['深度学习', ['深度学习', 'deep learning']],
    ['自然语言处理', ['自然语言处理', 'nlp']], ['计算机视觉', ['计算机视觉', 'cv', '图像识别']],
    ['大模型', ['大模型', 'llm', 'large language model', 'aigc']], ['推荐系统', ['推荐系统', '推荐算法']],
    ['数据挖掘', ['数据挖掘', 'data mining']], ['特征工程', ['特征工程']], ['模型优化', ['模型优化', '模型调优']],
    ['统计分析', ['统计分析', '统计学', '假设检验']], ['AB测试', ['ab测试', 'a/b测试', 'ab test']],
    // 数据平台
    ['Spark', ['spark']], ['Hadoop', ['hadoop']], ['Hive', ['hive']], ['Flink', ['flink']],
    ['Kafka', ['kafka']], ['数据仓库', ['数据仓库', '数仓', 'data warehouse']], ['ETL', ['etl']],
    ['数据治理', ['数据治理', '数据质量']], ['BI', ['bi报表', '商业智能', 'tableau', 'power bi']],
    ['ClickHouse', ['clickhouse']], ['Doris', ['doris', 'starrocks']],
    // 研发体系
    ['微服务', ['微服务', 'microservice']], ['云原生', ['云原生', 'cloud native']],
    ['Kubernetes', ['kubernetes', 'k8s']], ['Docker', ['docker', '容器化']],
    ['前端开发', ['前端开发', '前端', 'vue', 'react']], ['后端开发', ['后端开发', '服务端开发']],
    ['性能优化', ['性能优化', '性能调优', '性能瓶颈']], ['高并发', ['高并发', '并发']],
    ['自动化测试', ['自动化测试', '测试用例']], ['运维', ['运维', 'sre']],
    ['网络安全', ['网络安全', '信息安全', '等保']], ['架构设计', ['架构设计', '系统设计']],
    // 项目与管理
    ['项目管理', ['项目管理', '项目经理', 'pmp']], ['敏捷开发', ['敏捷', 'scrum']],
    ['需求分析', ['需求分析', '需求调研']], ['预算管理', ['预算', '成本控制']],
    ['进度管理', ['进度管理', '计划管理', '里程碑']], ['风险管理', ['风险管理', '风险控制']],
    ['跨部门协作', ['跨部门', '跨团队', '协同推进']], ['供应商管理', ['供应商管理', '招标', '采购']],
    ['验收交付', ['验收', '交付管理', '上线交付']],
    // 职能
    ['财务核算', ['财务核算', '总账', '报表编制']], ['审计', ['审计']], ['税务', ['税务']],
    ['招聘', ['招聘', '人才引进']], ['绩效管理', ['绩效管理', 'kpi', 'okr']], ['培训', ['培训体系', '培训管理']],
    ['法务合规', ['法务', '合规', '合同审查']], ['人力资源', ['人力资源', 'hrm', '人事']],
    ['销售', ['销售', '客户开发']], ['客户服务', ['客户服务', '客诉']], ['供应链', ['供应链', '仓储', '物流']],
    // 通用
    ['团队管理', ['团队管理', '带团队', '团队负责人']], ['方案撰写', ['方案撰写', '解决方案', '汇报材料']],
    ['数据分析', ['数据分析', '数据看板', '指标体系']], ['英语能力', ['英语', 'cet-6', '雅思', '托福']],
    ['公文写作', ['公文写作', '文字材料']]
  ];

  function norm(s) { return String(s || '').toLowerCase(); }

  function hasLatin(s) { return /[a-z0-9]/i.test(s); }

  function findTerm(text, term) {
    var t = norm(term), src = norm(text);
    if (hasLatin(t)) {
      var esc = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      var re = new RegExp('(^|[^a-z0-9+#])' + esc + '([^a-z0-9+#]|$)', 'i');
      return re.test(src);
    }
    return src.indexOf(t) !== -1;
  }

  function countTerm(text, term) {
    var t = norm(term), src = norm(text), n = 0, i = 0;
    if (!t) return 0;
    while (true) {
      var p = src.indexOf(t, i);
      if (p === -1) break;
      n++; i = p + t.length;
    }
    return n;
  }

  function extractSkills(text) {
    var out = [];
    if (!text) return out;
    DICT.forEach(function (row) {
      var canon = row[0], aliases = row[1], hit = 0;
      aliases.forEach(function (a) { if (findTerm(text, a)) hit += 1; });
      if (hit > 0) out.push({ name: canon, hits: hit });
    });
    return out.map(function (x) { return x.name; });
  }

  function detectEdu(text) {
    if (/博士|ph\.?d/i.test(text)) return '博士';
    if (/硕士|研究生|master/i.test(text)) return '硕士';
    if (/本科|学士|bachelor/i.test(text)) return '本科';
    if (/大专|专科|高职/.test(text)) return '大专';
    return '';
  }

  function detectYears(text) {
    var patterns = [
      /(\d{1,2})\s*年(?:以上)?(?:的)?(?:工作|相关|开发|算法|项目|从业|行业)?经[验历]/,
      /工作年限[：:\s]*(\d{1,2})/,
      /(\d{1,2})\s*年(?:以上)?经验/,
      /(\d{1,2})\s*years?\s+(?:of\s+)?experience/i
    ];
    for (var i = 0; i < patterns.length; i++) {
      var m = text.match(patterns[i]);
      if (m) {
        var y = parseInt(m[1], 10);
        if (y >= 0 && y <= 45) return y;
      }
    }
    // 用起止年份估算
    var years = text.match(/(20\d{2})\s*[.\-/年]\s*\d{0,2}\s*月?\s*[-–—~至]\s*(20\d{2}|至今|今)/g);
    if (years && years.length) {
      var total = 0;
      years.forEach(function (seg) {
        var m2 = seg.match(/(20\d{2}).*?(20\d{2}|至今|今)/);
        if (!m2) return;
        var a = parseInt(m2[1], 10);
        var b = m2[2] === '至今' || m2[2] === '今' ? new Date().getFullYear() : parseInt(m2[2], 10);
        if (b >= a && b - a < 40) total = Math.max(total, b - a);
      });
      if (total > 0) return total;
    }
    return null;
  }

  function detectSchool(text) {
    var m = text.match(/([\u4e00-\u9fa5]{2,14}(?:大学|学院|学校|研究院))/);
    if (!m) return '';
    return m[1].replace(/^[\u4e00-\u9fa5]{0,3}(?:年|月|日|于|在|就读|毕业于|毕业|的)+/, '')
      .replace(/^(?:年|月|日|于|在|就读|毕业于|毕业|的)+/, '')
      .replace(/^(?:我是|本人是|本人|来自|现就读于|目前就读于|就读于)+/, '');
  }

  function detectMajor(text) {
    var m = text.match(/(?:专业|所学专业)[：:\s]*([\u4e00-\u9fa5A-Za-z（）()]{2,20})/);
    if (m) return m[1].replace(/[，。；、\s].*$/, '');
    var majors = ['计算机科学与技术', '软件工程', '人工智能', '数据科学', '统计学', '数学', '电子信息',
      '通信工程', '自动化', '工商管理', '会计学', '财务管理', '人力资源管理', '信息管理与信息系统',
      '项目管理', '经济学', '法学', '新闻传播'];
    for (var i = 0; i < majors.length; i++) if (text.indexOf(majors[i]) !== -1) return majors[i];
    return '';
  }

  /* 姓名识别的干扰词：栏目名、学历、岗位、专业/学校名都会被误当成姓名 */
  var NAME_STOP = /大学|学院|学校|专业|学历|硕士|博士|本科|研究生|工程师|经理|主管|总监|专员|实习|应届|简历|求职|应聘|投递|申请|个人|技能|能力|评价|兴趣|爱好|荣誉|获奖|证书|培训|项目|经历|背景|信息|联系|简介|概述|成果|课程|成绩|管理|营销|会计|金融|经济|贸易|统计|数学|物理|化学|生物|英语|法学|新闻|设计|艺术|计算机|电子|通信|自动化|机械|材料|土木|建筑|环境|能源|您好|你好|尊敬|负责人|老师|先生|女士|感谢|谢谢|敬礼|附件|期待|希望|公司|贵院|贵司|团队|岗位|工作|经验|出生|年月|日期|民族|籍贯|政治|面貌|身份|证件|地址|现居|婚姻|性别|年龄|身高|体重|备注|说明|方案|解决|模板|示例|文档|表格|名单|的/;

  /* 姓名必须是「姓氏 + 名」：先用姓氏表把「至今 / 总结 / 软件工程 / 教育背景」这类
     从版式碎片里抓到的词挡掉，再看干扰词黑名单。 */
  var SURNAME2 = /^(?:欧阳|司马|上官|诸葛|东方|皇甫|尉迟|公孙|慕容|长孙|宇文|司徒|夏侯|令狐|端木|独孤|南宫|西门|东郭|呼延|申屠|万俟|闻人|赫连|澹台|濮阳|淳于|钟离|轩辕|百里|南门|羊舌|微生|左丘|第五|拓跋|鲜于|司空|司寇|子车|颛孙|壤驷|漆雕|乐正|公羊|公冶|宗政|太史|申徒)/;
  var SURNAME1 = '赵钱孙李周吴郑王冯陈褚卫蒋沈韩杨朱秦尤许何吕施张孔曹严华金魏陶姜戚谢邹喻柏窦章云苏潘葛奚范彭郎鲁韦昌马苗凤花方俞任袁柳鲍史唐费廉岑薛雷贺倪汤滕殷罗毕郝邬安常乐时傅皮卞齐康伍余元顾孟平黄和穆萧尹姚邵湛汪祁毛禹狄米贝明臧计伏成戴谈宋茅庞熊纪舒屈项祝董梁杜阮蓝闵席季麻强贾路娄江童颜郭梅盛林刁钟徐邱骆高夏蔡田樊胡凌霍虞万柯管卢莫房解应宗丁宣邓郁单杭洪包诸左石崔吉龚程邢裴陆荣翁荀羊惠甄曲封芮储靳段富巫乌焦巴牧隗山谷车侯全班仰秋仲伊宫宁仇栾甘厉戎祖武符刘景詹龙叶幸司韶黎薄印宿白怀蒲鄂索咸赖卓蔺屠蒙池乔翟谭劳逄姬申扶堵冉郦雍桑桂牛通边燕冀浦尚农温庄晏柴瞿阎慕连茹艾鱼容向古易慎戈廖庾居衡步都耿满弘匡国文寇广禄阙欧沃利蔚越隆师巩聂晁敖融冷訾辛简饶曾沙鞠丰巢关蒯相查后荆红游竺权盖益桓';

  function okName(n) {
    var s = String(n || '').replace(/^[^\u4e00-\u9fa5]+/, '').replace(/[^\u4e00-\u9fa5]+$/, '');
    if (!/^[\u4e00-\u9fa5]{2,4}$/.test(s)) return '';
    if (NAME_STOP.test(s)) return '';
    if (!SURNAME2.test(s) && SURNAME1.indexOf(s.charAt(0)) === -1) return '';
    return s;
  }

  function detectName(text) {
    var t = String(text || '');
    var lines = t.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
    var head = lines.slice(0, 20);
    var i, j;
    /* 1) 显式「姓名：X」 */
    for (i = 0; i < head.length; i++) {
      var m = head[i].match(/(?:姓名|名字)[：:\s]*([\u4e00-\u9fa5]{2,4})/);
      var n1 = m && okName(m[1]);
      if (n1) return n1;
    }
    /* 2) 电话/邮箱那一行及上下两行里的中文短词（简历头部常见：张三 | 13800001111 | z@x.com） */
    var cIdx = -1;
    for (j = 0; j < head.length; j++) {
      if (/1[3-9]\d{9}|[\w.+-]+@[\w-]+\.[\w.]+|电话|手机|邮箱/.test(head[j])) { cIdx = j; break; }
    }
    if (cIdx >= 0) {
      for (j = Math.max(0, cIdx - 2); j <= Math.min(head.length - 1, cIdx + 2); j++) {
        var segs = head[j].split(/[\s|｜,，·•、/]+/);
        for (var s = 0; s < segs.length; s++) {
          if (/[：:]/.test(segs[s])) continue;   // 「出生年月：2001.03」这类标签行不当姓名
          var n2 = okName(segs[s]);
          if (n2) return n2;
        }
      }
    }
    /* 3) 前几行里独立成行、且不是栏目名的 2-4 个汉字 */
    for (i = 0; i < Math.min(head.length, 12); i++) {
      var n3 = okName(head[i].replace(/[|｜\s].*$/, ''));
      if (n3) return n3;
    }
    /* 4) 自荐信：「我是XX大学…硕士郭伦芳」「我叫郭伦芳」 */
    var re4 = /(?:硕士|博士|本科|研究生|专业)[^\n，。；;,]{0,12}?([\u4e00-\u9fa5]{2,4})/g, m4;
    while ((m4 = re4.exec(t))) {
      var n4 = okName(m4[1]);
      if (n4) return n4;
      re4.lastIndex = m4.index + 1;
    }
    var m5 = t.match(/我叫([\u4e00-\u9fa5]{2,4})/);
    var n5 = m5 && okName(m5[1]);
    if (n5) return n5;
    return '';
  }

  function detectProjects(text) {
    var out = [];
    var src = String(text || '').replace(/^(?:项目经历|项目经验|主要项目|项目名称|工作经历|实习经历)[：:\s]*/gm, '');
    var clauses = src.split(/[，。；;、\n]/);
    var LEAD = /^(?:主要|核心|负责|主导|参与|牵头|搭建|完成|推进|做过|执行|其中|以及|及|和|与|在|于|通过|使用|基于|的|了|：|:|\s|[·•\-])+/;
    clauses.forEach(function (c) {
      if (out.length >= 4) return;
      var s = c.replace(LEAD, '').trim();
      if (!s || s.length > 42) return;
      var m = s.match(/([A-Za-z0-9\u4e00-\u9fa5]{2,16}?(?:项目|系统|平台|模型|模块|看板))/);
      if (!m) return;
      var name = m[1].replace(LEAD, '').trim();
      if (/^(项目经历|项目经验|项目管理|工作经历|实习经历|教育背景)$/.test(name)) return;
      if (name.replace(/项目|系统|平台|模型|模块|看板/g, '').length < 2) return;
      if (out.indexOf(name) === -1) out.push(name);
    });
    if (!out.length) {
      // 从「负责…」「主导…」短语中提取
      var re = /(?:负责|主导|参与|牵头)([\u4e00-\u9fa5A-Za-z0-9]{4,16}?)(?:项目|系统|平台|模型|模块)/g, m2;
      while ((m2 = re.exec(text)) && out.length < 3) {
        var nm = m2[1] + (m2[0].indexOf('项目') > -1 ? '项目' : '');
        if (out.indexOf(nm) === -1) out.push(nm);
      }
    }
    return out;
  }

  function detectCompanies(text) {
    var out = [];
    var re = /([\u4e00-\u9fa5A-Za-z0-9（）()]{2,18}(?:有限公司|集团|研究院|研究所|银行|医院|学校|中心))/g, m;
    while ((m = re.exec(text)) && out.length < 4) {
      var nm = m[1].replace(/^(?:至今|今|在|于|就职于|任职于|入职|工作于)+/, '');
      if (nm.length >= 4 && out.indexOf(nm) === -1) out.push(nm);
    }
    return out;
  }

  function detectPhone(text) {
    var m = text.match(/(?:^|[^\d])(1[3-9]\d{9})(?!\d)/);
    if (m) return m[1];
    m = text.match(/(?:^|[^\d])(0\d{2,3}[-\s]?\d{7,8})(?!\d)/);
    return m ? m[1].replace(/\s/g, '') : '';
  }

  function detectEmail(text) {
    var m = text.match(/[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/);
    return m ? m[0] : '';
  }

  function detectCity(text) {
    var cities = ['北京', '上海', '深圳', '广州', '杭州', '南京', '成都', '武汉', '西安', '合肥',
      '苏州', '天津', '重庆', '长沙', '郑州', '青岛', '厦门', '宁波', '无锡', '济南', '福州',
      '东莞', '佛山', '珠海', '昆明', '大连', '沈阳', '哈尔滨', '长春', '石家庄', '太原', '南昌',
      '贵阳', '南宁', '兰州', '海口'];
    var i, best = '', bestPos = 1e9;
    for (i = 0; i < cities.length; i++) {
      var p = text.indexOf(cities[i]);
      if (p !== -1 && p < bestPos) { best = cities[i]; bestPos = p; }
    }
    return best;
  }

  function detectGender(text) {
    var m = text.match(/性别[：:\s]*([男女])/);
    return m ? m[1] : '';
  }

  function detectBirth(text) {
    var m = text.match(/(19[6-9]\d|200[0-5])\s*年\s*(?:\d{1,2}\s*月)?\s*(?:出生|生)/);
    if (m) return parseInt(m[1], 10);
    m = text.match(/(?:出生年月|出生日期)[：:\s]*(19[6-9]\d|200[0-5])/);
    return m ? parseInt(m[1], 10) : null;
  }

  function detectGraduate(text) {
    var m = text.match(/(20\d{2})\s*年?\s*(?:6|7)\s*月?\s*毕业/) || text.match(/毕业(?:时间|年份)[：:\s]*(20\d{2})/);
    return m ? parseInt(m[1], 10) : null;
  }

  function detectTitle(text) {
    var m = text.match(/(?:职位|岗位|职务|现任|担任)[：:\s]*([\u4e00-\u9fa5A-Za-z/ ]{2,20})/);
    if (m) return m[1].replace(/[，。；、\s].*$/, '').trim();
    var titles = ['算法工程师', '数据分析师', '数据工程师', '产品经理', '项目经理', '研发经理',
      '技术总监', '架构师', '测试工程师', '前端工程师', '后端工程师', '运维工程师', '解决方案经理',
      '人力资源经理', '招聘专员', '财务经理', '会计', '审计师', '销售经理', '市场经理', '法务专员'];
    for (var i = 0; i < titles.length; i++) if (text.indexOf(titles[i]) !== -1) return titles[i];
    return '';
  }

  function detectCerts(text) {
    var pool = ['PMP', '软考', 'CPA', 'CFA', 'ACCA', '法律职业资格', '教师资格', '一级建造师',
      '二级建造师', '中级经济师', '中级会计师', '高级会计师', 'CET-4', 'CET-6', '雅思', '托福',
      '日语N1', '日语N2', 'AWS', '阿里云认证', '华为认证', 'CISP', '注册信息安全工程师'];
    var out = [];
    pool.forEach(function (c) {
      var re = new RegExp(c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      if (re.test(text)) out.push(c);
    });
    return out;
  }

  function detectSalary(text) {
    var m = text.match(/(\d{1,3})\s*[kK千]\s*[-–—~至到]\s*(\d{1,3})\s*[kK千]/);
    if (m) return m[1] + '-' + m[2] + 'K';
    m = text.match(/(?:期望薪资|期望月薪|薪资要求|期望待遇)[：:\s]*([0-9kK千万\-~至到.\s]{2,16})/);
    return m ? m[1].trim() : '';
  }

  function parse(text) {
    var t = String(text || '');
    var skills = extractSkills(t);
    var birth = detectBirth(t);
    return {
      name: detectName(t),
      phone: detectPhone(t),
      email: detectEmail(t),
      city: detectCity(t),
      gender: detectGender(t),
      birth: birth,
      age: birth ? (new Date().getFullYear() - birth) : null,
      graduate: detectGraduate(t),
      edu: detectEdu(t),
      years: detectYears(t),
      school: detectSchool(t),
      major: detectMajor(t),
      title: detectTitle(t),
      salary: detectSalary(t),
      certs: detectCerts(t),
      skills: skills,
      projects: detectProjects(t),
      companies: detectCompanies(t),
      chars: t.replace(/\s/g, '').length
    };
  }

  /* 岗位匹配：命中 / 未命中 */
  function match(skills, jobSkills) {
    var have = (skills || []).map(norm);
    var hit = [], miss = [];
    (jobSkills || []).forEach(function (s) {
      var n = norm(s);
      var ok = have.some(function (h) { return h === n || h.indexOf(n) !== -1 || n.indexOf(h) !== -1; });
      if (ok) hit.push(s); else miss.push(s);
    });
    var rate = (jobSkills && jobSkills.length) ? Math.round(hit.length / jobSkills.length * 100) : 0;
    return { hit: hit, miss: miss, rate: rate };
  }

  global.Resume = {
    DICT: DICT, extractSkills: extractSkills, parse: parse, match: match,
    detectEdu: detectEdu, detectYears: detectYears, nameOk: okName
  };
})(window);
