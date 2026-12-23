/* 各招聘平台适配器 —— BOSS 直聘的选择器来自开源项目实测源码，其余平台待核对
 *
 * 来源（均为公开仓库，已核对原文）：
 *  - bmbbms/boss-cli-mcp
 *      docs/boss-url-map.md                      页面 URL 对照
 *      src/toolset/jd.ts                         职位列表 / 职位编辑表单选择器
 *      src/toolset/list.ts                       候选人会话列表选择器
 *      src/toolset/normal-search.ts              常规搜索 iframe 与搜索框
 *      src/common/c_resume_capture.ts            在线简历 iframe / 弹层
 *      src/common/boss_page_guards.ts            403 / 验证页 URL 正则
 *      src/toolset/login.ts                      登录只打开页面、不校验
 *  - can4hou6joeng4/boss-agent-cli：错误信封、风控即停、operator_actions 语义
 *
 * 约定：
 *  - `urlRules` 命中 → 直接判定登录/验证页（比文案可靠，优先）；
 *  - `textRules` 是兜底文案判定；
 *  - `sel` 里为空表示尚未核对，对应动作会返回 NEED_HUMAN，不盲猜。
 */

export const ADAPTERS = {
  boss: {
    name: 'boss',
    label: 'BOSS直聘',
    domains: ['zhipin.com'],

    /* --- 页面 URL（来源 bmbbms/boss-cli-mcp 的 boss-url-map.md + Snseam/boss-zhipin-mcp 的 config.py）
       注意：BOSS 存在两代前端路径 /web/chat/*（旧）与 /web/boss/*（新），两套都保留 --- */
    loginUrl: 'https://www.zhipin.com/web/user/?ka=header-login',
    chatListUrl: 'https://www.zhipin.com/web/chat/index',
    recommendUrl: 'https://www.zhipin.com/web/chat/recommend',
    searchUrl: 'https://www.zhipin.com/web/chat/search',
    deepSearchUrl: 'https://www.zhipin.com/web/chat/aiform',
    jobListUrl: 'https://www.zhipin.com/web/chat/job/list',
    bossRecommendUrl: 'https://www.zhipin.com/web/boss/recommend',
    jobCreateUrl: '',                 /* TODO：发布职位入口未在源码中出现，待现场确认（编辑页同构，见下） */

    /* --- 登录 / 验证页判定（来源 boss_page_guards.ts 的 BLOCK_PATH） --- */
    urlRules: {
      verify: [
        /\/web\/common\/(?:403|nonsupport)\.html/i,
        /\/web\/user\/safe\/verify/i,
        /\/web\/passport\/(?:zp\/(?:403|verify|security)\.html|cm\/(?:403|verify|security-check)\.html)/i
      ],
      login: [/\/web\/user\//i, /\/web\/passport\/.*login/i]
    },
    textRules: {
      verify: ['安全验证', '请完成验证', '滑动验证', '身份验证', '账号异常'],
      login: ['登录/注册', '扫码登录']
    },

    /* --- DOM 选择器（来源 jd.ts / list.ts / normal-search.ts / c_resume_capture.ts） --- */
    sel: {
      /* 职位列表页 */
      jobRow: '.job-jobInfo-warp',
      jobTitle: '.job-title a',
      jobStatus: '.job-status-wrapper .status-box',
      jobLabels: '.job-main-info-wrapper .info-labels span',
      jobStats: '.job-about-num-wrapper .inner-box .num',
      jobTotal: '.total-num',
      /* 职位编辑 / 发布表单（同一套组件） */
      editRoot: '.job-edit-container.edit-job',
      formRow: '.form-row',
      formRowTitle: '.title',
      formRowContent: '.content',
      jobName: "input[name='jobName'], .job-name input",
      jobDesc: '.performance-row textarea',
      jobCategory: "input[name='jobCategory'], .job-category-tag-container",
      recruitmentType: '.recruitment-type-wrap .ui-select-selected-value',
      experience: '.job-experience-row .experience-select .ui-select-selected-value',
      skillBox: '.job-skill-content',
      skillTag: '.job-skill-content .job-skill-item, .job-skill-content .skill-tag, .job-skill-content .tag',
      scopeSelect: '.scope-selecter .scope-select .ui-select-selected-value',
      backBtn: '.history-back-container .back-btn > i.iboss-right',
      /* 侧栏（按文案「职位管理」进入职位列表） */
      menuLink: '.menu-list a',
      /* 候选人 / 搜索（来源 list.ts + normal-search.ts + Snseam/scraper.py） */
      geekRow: '.geek-item-wrap',
      geekItem: '.geek-item',
      geekName: '.geek-name',
      /* 常规搜索页：iframe[name=searchFrame]；「找人才」页：菜单 + #searchContent iframe */
      searchFrame: 'iframe[name="searchFrame"]',
      searchFrame2: '#searchContent iframe',
      geekSearchMenu: 'dl.menu-geeksearch',
      searchInput: 'input.search-input',
      resultCard: 'li.geek-info-card, .geek-info-card',
      resultLink: 'a[data-contact]',
      resultTags: ".rcd-tags span, .tag-item, [class*='tag']",
      resultEmpty: '.empty-tips',
      /* 简历弹层（简历是 canvas 渲染，防复制） */
      resumeDialog: 'div.boss-dialog__body, div.dialog-wrap.active, .boss-popup__wrapper',
      resumeCanvas: 'canvas',
      /* 付费/引导类弹窗：动作前先清掉，避免挡住点击 */
      popups: '.boss-layer__wrapper, .boss-popup__wrapper, .c-pay-4-another, .dialog-wrap',
      /* 在线简历 */
      resumeFrame: 'iframe[src*="c-resume"]',
      dialogClose: '.close-btn, .boss-popup__close, .boss-dialog__close, .drawer-close, .icon-close, .btn-quxiao'
    },

    /* 自绘下拉（城市/薪资/学历/经验）不能直接 set value，需要交互点击，先交回人工 */
    manualSelects: ['城市', '薪资', '学历', '经验'],

    /* 节流（来源 Snseam/boss-zhipin-mcp config.py：SLOW_MO=100ms，随机延迟 2-5s，单次≤30） */
    throttle: { slowMo: 100, minDelay: 2000, maxDelay: 5000, maxPerSession: 30 }
  },

};

export function adapterOf(name) {
  return ADAPTERS[name] || null;
}

/* 页面状态判定：URL 规则优先，其次文案兜底 */
export function classify(url, text) {
  const u = String(url || '');
  const t = String(text || '');
  for (const key of Object.keys(ADAPTERS)) {
    const a = ADAPTERS[key];
    if (!a.domains.some((d) => u.includes(d))) continue;
    const hitUrl = (re) => { try { return re.test(u); } catch (e) { return false; } };
    if ((a.urlRules.verify || []).some(hitUrl)) return { state: 'verify', adapter: a };
    if ((a.textRules.verify || []).some((m) => t.includes(m))) return { state: 'verify', adapter: a };
    if ((a.urlRules.login || []).some(hitUrl)) return { state: 'login', adapter: a };
    if ((a.textRules.login || []).some((m) => t.includes(m))) return { state: 'login', adapter: a };
    return { state: 'ok', adapter: a };
  }
  return { state: 'unknown', adapter: null };
}
