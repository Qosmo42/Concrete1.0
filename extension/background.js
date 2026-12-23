/* 扩展后台：把微应用下发的动作翻译成 CDP 操作
 *
 * 信封（与 src/js/bridge.js 对齐）：
 *   成功      { ok:true,  code:'OK', data }
 *   需要人工  { ok:false, code:'NEED_HUMAN', reason:'login|slider|sms|live|risk|other', waitUrl, operatorActions[] }
 *   需要登录  { ok:false, code:'AUTH_REQUIRED', reason, operatorActions:['去登录'] }
 *   其它失败  { ok:false, code:'...', reason }
 *
 * 设计要点（移植自 boss-agent-cli）：
 *  - 每次调用都有界，绝不长时间挂起；
 *  - 命中登录/验证/风控立刻停下并返回 NEED_HUMAN，附带给人看的 operatorActions；
 *  - 写操作前先探测页面状态，不猜、不盲点；
 *  - 长任务拆成 taskId + 进度事件，可查询、可取消。
 */
import { adapterOf, classify, ADAPTERS } from './adapters.js';
import { BOSS_API, classifyCode, buildFetchScript, pickJobs, pickGeeks } from './boss-api.js';

const VERSION = '0.1.0';
const ATTACHED = new Set();
const TASKS = new Map();          /* taskId → task */
let TOKEN = '';
let ACCOUNT = '';

/* ---------------- CDP 基础 ---------------- */
async function attach(tabId) {
  if (ATTACHED.has(tabId)) return;
  try {
    await chrome.debugger.attach({ tabId }, '1.3');
  } catch (e) {
    const msg = String(e && e.message || e);
    if (!/already attached/i.test(msg)) throw e;
  }
  ATTACHED.add(tabId);
}

async function cdp(tabId, method, params) {
  await attach(tabId);
  return chrome.debugger.sendCommand({ tabId }, method, params || {});
}

async function evalIn(tabId, expression) {
  const r = await cdp(tabId, 'Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r && r.exceptionDetails) throw new Error('页面脚本异常：' + (r.exceptionDetails.text || ''));
  return r && r.result ? r.result.value : null;
}

async function findTab(adapter, createUrl) {
  const tabs = await chrome.tabs.query({});
  const hit = tabs.find((t) => t.url && adapter.domains.some((d) => t.url.includes(d)));
  if (hit) return hit;
  if (!createUrl) return null;
  return chrome.tabs.create({ url: createUrl, active: true });
}

async function focusTab(tab) {
  if (!tab) return false;
  try {
    await chrome.tabs.update(tab.id, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
    return true;
  } catch (e) { return false; }
}

/* ---------------- 信封 ---------------- */
const okEnv = (data) => ({ ok: true, code: 'OK', data: data == null ? null : data });
const humanEnv = (reason, waitUrl, actions) => ({
  ok: false, code: 'NEED_HUMAN', reason: reason || 'other', waitUrl: waitUrl || '',
  operatorActions: actions || []
});
const failEnv = (code, reason, actions) => ({
  ok: false, code: code || 'ERROR', reason: reason || '执行失败', operatorActions: actions || []
});

/* ---------------- 页面状态 ---------------- */
async function pageState(tab) {
  const url = tab.url || '';
  let text = '';
  try {
    text = await evalIn(tab.id, 'document.body ? document.body.innerText.slice(0, 4000) : ""');
  } catch (e) { /* 页面不可读时按 URL 判定 */ }
  const c = classify(url, text);
  return { url, title: tab.title || '', state: c.state, adapter: c.adapter, text: text || '' };
}

const HUMAN_HINT = {
  login: ['去浏览器里登录招聘账号，完成扫码/密码登录', '登录成功后回到微应用点「我已处理，继续」'],
  slider: ['在浏览器窗口里拖动滑块完成人机验证', '验证通过后回到微应用点「我已处理，继续」'],
  sms: ['输入手机收到的验证码完成验证', '完成后回到微应用点「我已处理，继续」'],
  live: ['按提示在手机 App 或小程序完成活体/实名认证', '认证通过后回到微应用点「我已处理，继续」'],
  risk: ['平台提示风控拦截，建议降低操作频率或稍后再试', '处理后在微应用「重新排队」'],
  other: ['请在打开的页面里完成这一步', '完成后回到微应用点「我已处理，继续」']
};

/* 在页面上下文里调招聘平台接口（自带 Cookie 与 __zp_stoken__） */
async function apiCall(tab, api, payload) {
  const raw = await evalIn(tab.id, buildFetchScript(api, payload));
  let r = {};
  try { r = JSON.parse(String(raw || '{}')); } catch (e) { r = {}; }
  if (r.error) return { ok: false, code: 'NETWORK', reason: '接口调用失败：' + r.error };
  if (r.nonJson) return { ok: false, code: 'AUTH_REQUIRED', reason: '接口返回的是页面而不是数据（可能被重定向到登录页）' };
  const json = r.json || {};
  const c = classifyCode(json.code);
  if (c.kind === 'ok') return { ok: true, data: json.zpData == null ? json : json.zpData, code: 'OK' };
  if (c.kind === 'auth') return { ok: false, code: 'AUTH_REQUIRED', reason: c.reason };
  if (c.kind === 'risk') {
    return {
      ok: false, code: 'NEED_HUMAN', reason: 'risk', waitUrl: tab.url || '',
      operatorActions: [c.reason, '在浏览器窗口里完成安全验证后，回到微应用点「我已处理，继续」']
    };
  }
  if (c.kind === 'rate') return { ok: false, code: 'RATE_LIMITED', reason: c.reason };
  return { ok: false, code: 'ERROR', reason: c.reason };
}

function humanFromState(st) {
  const reason = st.state === 'verify' ? 'slider' : (st.state === 'login' ? 'login' : 'other');
  return humanEnv(reason, st.url, HUMAN_HINT[reason] || HUMAN_HINT.other);
}

/* ---------------- 动作实现 ---------------- */

/* 打开登录页并探测；超时不阻塞，直接交回人工 */
async function opLogin(params) {
  const adapter = adapterOf(params.platform);
  if (!adapter) return failEnv('BAD_PLATFORM', '未知平台：' + params.platform);
  const tab = await findTab(adapter, adapter.loginUrl);
  if (!tab) return failEnv('BROWSER_SESSION_NOT_FOUND', '没有可用的浏览器标签页', ['确认 Chrome 已启动且允许扩展运行']);
  await focusTab(tab);
  await new Promise((r) => setTimeout(r, 1500));
  const st = await pageState(await chrome.tabs.get(tab.id));
  if (st.state === 'ok') return okEnv({ loggedIn: true, account: ACCOUNT, url: st.url });
  return humanEnv(st.state === 'verify' ? 'slider' : 'login', st.url, HUMAN_HINT[st.state === 'verify' ? 'slider' : 'login']);
}

/* 页面状态：接力后先调它判断是否已解阻 */
async function opPageState(params) {
  const adapter = adapterOf(params.platform);
  const tab = adapter ? await findTab(adapter, null) : null;
  const target = tab || (params.url ? await chrome.tabs.create({ url: params.url }) : null);
  if (!target) return failEnv('BROWSER_SESSION_NOT_FOUND', '没有找到目标平台的标签页');
  const st = await pageState(await chrome.tabs.get(target.id));
  return okEnv({ state: st.state, url: st.url, title: st.title, ready: st.state === 'ok' });
}

/* 表单填值：BOSS 的职位编辑/发布是同一套 .job-edit-container.edit-job 组件 */
async function fillJobForm(tab, adapter, job) {
  const sel = adapter.sel || {};
  if (!sel.editRoot) return { filled: false, missing: ['edit-root'] };
  const payload = {
    sel: { editRoot: sel.editRoot, formRow: sel.formRow, formRowTitle: sel.formRowTitle, jobName: sel.jobName, jobDesc: sel.jobDesc },
    data: { title: job.title || '', jd: job.jd || '' }
  };
  const script = `(() => {
    const S = ${JSON.stringify(payload.sel)};
    const D = ${JSON.stringify(payload.data)};
    const norm = (v) => (v == null ? '' : String(v)).replace(/\\s+/g, ' ').trim();
    const root = document.querySelector(S.editRoot);
    if (!root) return JSON.stringify({ ok: false, why: 'no-edit-form' });
    const setInput = (el, v) => {
      if (!el || v == null || v === '') return false;
      el.focus(); el.value = v;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    };
    const byLabel = (label, value) => {
      const rows = Array.from(root.querySelectorAll(S.formRow));
      for (const r of rows) {
        const tEl = r.querySelector(S.formRowTitle);
        const t = norm(tEl && tEl.textContent);
        if (!t || !t.includes(label)) continue;
        if (setInput(r.querySelector('input, textarea'), value)) return true;
      }
      return false;
    };
    const done = {};
    done.title = setInput(root.querySelector(S.jobName), D.title) || byLabel('职位名称', D.title);
    done.desc = setInput(root.querySelector(S.jobDesc), D.jd) || byLabel('职位描述', D.jd);
    return JSON.stringify({ ok: true, done, url: location.href });
  })()`;
  const raw = await evalIn(tab.id, script);
  let r = {};
  try { r = JSON.parse(String(raw || '{}')); } catch (e) { r = {}; }
  if (!r.ok) return { filled: false, missing: [r.why || 'edit-form'] };
  return { filled: true, done: r.done || {}, manual: adapter.manualSelects || [], url: r.url || '' };
}
/* 回查：读职位管理列表，按标题匹配（BOSS 用 data-id + 状态文案） */
async function verifyJob(adapter, job) {
  const sel = adapter.sel || {};
  const tab = await findTab(adapter, adapter.jobListUrl);
  if (!tab) return { online: false, reason: '没有职位列表标签页' };
  if ((tab.url || '') !== adapter.jobListUrl) {
    await chrome.tabs.update(tab.id, { url: adapter.jobListUrl });
    await new Promise((r) => setTimeout(r, 2500));
  }
  const st = await pageState(await chrome.tabs.get(tab.id));
  if (st.state !== 'ok') return { online: false, needHuman: st };

  /* 先走接口（比 DOM 稳，还能拿到 encryptJobId） */
  if (adapter.name === 'boss') {
    const r = await apiCall(await chrome.tabs.get(tab.id), BOSS_API.jobList, null);
    if (r.ok) {
      const jobs = pickJobs(r.data);
      const want = String(job.title || '').trim();
      const hit = jobs.find((x) => x.title && (x.title === want || x.title.includes(want) || want.includes(x.title)));
      return {
        online: !!hit, url: st.url, platformJobId: hit ? hit.id : '',
        statusText: hit ? hit.status : '', total: jobs.length, via: 'api'
      };
    }
    if (r.code === 'AUTH_REQUIRED') return { online: false, needHuman: { state: 'login', url: st.url } };
    /* 接口被拦就退回 DOM 读取 */
  }

  if (sel.jobRow) {
    const script = `(() => {
      const S = ${JSON.stringify({ jobRow: sel.jobRow, jobTitle: sel.jobTitle, jobStatus: sel.jobStatus })};
      const norm = (v) => (v == null ? '' : String(v)).replace(/\\s+/g, ' ').trim();
      const rows = Array.from(document.querySelectorAll(S.jobRow)).map((el) => ({
        id: norm(el.getAttribute('data-id')),
        title: norm(el.querySelector(S.jobTitle) && el.querySelector(S.jobTitle).textContent),
        status: norm(el.querySelector(S.jobStatus) && el.querySelector(S.jobStatus).textContent)
      }));
      return JSON.stringify({ url: location.href, rows });
    })()`;
    const raw = await evalIn(tab.id, script);
    let r = {};
    try { r = JSON.parse(String(raw || '{}')); } catch (e) { r = {}; }
    const rows = r.rows || [];
    const want = String(job.title || '').trim();
    const hit = rows.find((x) => x.title && (x.title === want || x.title.includes(want) || want.includes(x.title)));
    return { online: !!hit, url: r.url || st.url, platformJobId: hit ? hit.id : '', statusText: hit ? hit.status : '', total: rows.length };
  }
  const text = st.text || '';
  const title = String(job.title || '').trim();
  return { online: !!title && text.includes(title.slice(0, 8)), url: st.url, platformJobId: '' };
}
async function opJobPublish(params) {
  const adapter = adapterOf(params.platform);
  if (!adapter) return failEnv('BAD_PLATFORM', '未知平台：' + params.platform);
  if (!TOKEN) return failEnv('NOT_BOUND', '扩展还没有绑定到本平台', ['在微应用里复制绑定码，点扩展图标粘贴']);
  const job = params.job || {};

  const tab = await findTab(adapter, adapter.jobCreateUrl || adapter.jobListUrl);
  if (!tab) return failEnv('BROWSER_SESSION_NOT_FOUND', '打不开招聘平台的标签页', HUMAN_HINT.other);
  await focusTab(tab);
  await new Promise((r) => setTimeout(r, 1200));

  const st = await pageState(await chrome.tabs.get(tab.id));
  if (st.state !== 'ok') return humanFromState(st);

  const fill = await fillJobForm(await chrome.tabs.get(tab.id), adapter, job);
  if (!fill.filled) {
    return humanEnv('other', st.url, [
      '没有找到职位发布表单（缺：' + fill.missing.join('/') + '）',
      '请在打开的页面点「发布职位」，微应用会把标题与 JD 预填进去',
      '完成提交后回到微应用点「我已处理，继续」，扩展会自动回查是否上线'
    ]);
  }
  if (fill.manual && fill.manual.length) {
    return humanEnv('other', st.url, [
      '已自动填入：' + Object.keys(fill.done || {}).filter((k) => fill.done[k]).join('、'),
      '请手动选择：' + fill.manual.join(' / '),
      '确认后点「提交」，再回到微应用点「我已处理，继续」'
    ]);
  }

  const submitted = await evalIn(tab.id, `(() => {
    const btn = document.querySelector(${JSON.stringify((adapter.sel && adapter.sel.submit) || '')});
    if (!btn) return 'no-submit';
    btn.click();
    return 'clicked';
  })()`);
  if (submitted !== 'clicked') {
    return humanEnv('other', st.url, ['没有找到提交按钮，请在页面里手动提交', '完成后点「我已处理，继续」']);
  }

  await new Promise((r) => setTimeout(r, 3000));
  const after = await pageState(await chrome.tabs.get(tab.id));
  if (after.state !== 'ok') return humanFromState(after);

  const verify = await verifyJob(adapter, job);
  if (verify.needHuman) return humanFromState(verify.needHuman);
  return okEnv({ published: verify.online, url: verify.url, platformJobId: verify.platformJobId, verify });
}

async function opJobVerify(params) {
  const adapter = adapterOf(params.platform);
  if (!adapter) return failEnv('BAD_PLATFORM', '未知平台：' + params.platform);
  const verify = await verifyJob(adapter, params.job || {});
  if (verify.needHuman) return humanFromState(verify.needHuman);
  return okEnv(verify);
}

/* 职位上下架：需要 encryptJobId；没有就先查列表按标题找 */
async function jobToggle(params, action) {
  const adapter = adapterOf(params.platform);
  if (!adapter) return failEnv('BAD_PLATFORM', '未知平台：' + params.platform);
  if (adapter.name !== 'boss') return failEnv('NO_API', '该平台上下架接口未实现');
  const tab = await findTab(adapter, adapter.jobListUrl);
  if (!tab) return failEnv('BROWSER_SESSION_NOT_FOUND', '没有职位列表标签页');
  const st = await pageState(await chrome.tabs.get(tab.id));
  if (st.state !== 'ok') return humanFromState(st);

  let jobId = String(params.platformJobId || '').trim();
  if (!jobId) {
    const r = await apiCall(await chrome.tabs.get(tab.id), BOSS_API.jobList, null);
    if (!r.ok) return r.code === 'NEED_HUMAN' ? r : failEnv(r.code, r.reason);
    const want = String(params.jobTitle || '').trim();
    const hit = pickJobs(r.data).find((x) => x.title && (x.title === want || x.title.includes(want)));
    if (!hit) return failEnv('JOB_NOT_FOUND', '在线职位里没有找到「' + want + '」');
    jobId = hit.id;
  }

  const api = action === 'offline' ? BOSS_API.jobOffline : BOSS_API.jobOnline;
  const res = await apiCall(await chrome.tabs.get(tab.id), api, { body: { encryptJobId: jobId } });
  if (!res.ok) return res;
  const verify = await verifyJob(adapter, params.job || { title: params.jobTitle || '' });
  return okEnv({
    jobId, action, done: true,
    online: verify.online === true,
    verify: verify
  });
}

/* ---------------- 长任务（收件夹 / 搜索） ---------------- */
let taskSeq = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function emit(name, taskId, data) {
  const tabs = await chrome.tabs.query({});
  /* 应用可能跑在本机（http）或平台域名（https），两处都要认，否则进度事件到不了页面 */
  const appTabs = tabs.filter((t) => t.url && /^https?:\/\/(localhost|127\.0\.0\.1)(?::\d+)?\//.test(t.url));
  const task = TASKS.get(taskId);
  const clientTaskId = (task && task.clientTaskId) || '';
  for (const t of appTabs) {
    try { await chrome.tabs.sendMessage(t.id, { kind: 'ri.evt', name, taskId, clientTaskId, data }); } catch (e) { }
  }
}

function newTask(kind, params) {
  taskSeq += 1;
  const id = 'task_' + Date.now().toString(36) + '_' + taskSeq;
  const task = {
    id, kind, platform: params.platform, params,
    clientTaskId: String(params.clientTaskId || ''),
    status: '运行中', found: 0, imported: 0, message: '', startedAt: Date.now()
  };
  TASKS.set(id, task);
  return task;
}

/* 平台搜索：在「找人才」/web/boss/recommend（或常规搜索）里输入关键词、滚动加载、读卡片
 * 说明：搜索页在同源 iframe 里，直接取 iframe.contentDocument 操作；简历正文是 canvas，另走截图（待接）。 */
async function stepSearch(task) {
  const adapter = adapterOf(task.platform);
  if (!adapter) throw new Error('未知平台');
  const kw = String(task.params.keyword || '').trim();
  if (!kw) { task.status = '失败'; task.message = '缺少搜索关键词'; await emit('task.progress', task.id, { status: '失败', message: task.message }); return false; }
  const max = Math.max(1, Math.min(100, Number((task.params.filters && task.params.filters.max) || task.params.max || 30)));
  const startUrl = adapter.bossRecommendUrl || adapter.searchUrl;

  const tab = await findTab(adapter, startUrl);
  if (!tab) throw new Error('没有可用标签页');
  const cur = tab.url || '';
  if (!cur.includes('/web/boss/recommend') && !cur.includes('/web/chat/search')) {
    await chrome.tabs.update(tab.id, { url: startUrl });
    await new Promise((r) => setTimeout(r, 3000));
  }
  const st = await pageState(await chrome.tabs.get(tab.id));
  if (st.state !== 'ok') {
    task.status = '等待人工';
    await emit('task.progress', task.id, {
      status: '等待人工', reason: st.state === 'verify' ? 'slider' : 'login', url: st.url, message: '打开搜索页时被拦'
    });
    return false;
  }

  const sel = adapter.sel || {};
  const script = `(async () => {
    const KW = ${JSON.stringify(kw)};
    const MAX = ${JSON.stringify(max)};
    const SEL = ${JSON.stringify({ frame: sel.searchFrame2 || '', frame2: sel.searchFrame || '', input: sel.searchInput || 'input.search-input', card: sel.resultCard || 'li.geek-info-card', link: sel.resultLink || 'a[data-contact]', tags: sel.resultTags || '', popups: sel.popups || '' })};
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    if (SEL.popups) document.querySelectorAll(SEL.popups).forEach((e) => e.remove());
    const frame = document.querySelector(SEL.frame) || document.querySelector(SEL.frame2);
    const doc = (frame && frame.contentDocument) ? frame.contentDocument : document;
    const input = doc.querySelector(SEL.input);
    if (!input) return JSON.stringify({ ok: false, why: 'no-search-input', url: location.href });
    input.focus();
    input.value = KW;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', keyCode: 13, which: 13, bubbles: true }));
    await sleep(2500);
    const sc = doc.scrollingElement || doc.documentElement;
    for (let i = 0; i < 4; i++) { sc.scrollTop = sc.scrollHeight; await sleep(1200); }
    const cards = Array.from(doc.querySelectorAll(SEL.card));
    const items = cards.slice(0, MAX).map((c) => {
      const a = c.querySelector(SEL.link);
      const nameEl = c.querySelector('.geek-name, .name');
      const tags = SEL.tags ? Array.from(c.querySelectorAll(SEL.tags)).map((x) => (x.textContent || '').trim()).filter(Boolean).slice(0, 6) : [];
      return {
        name: ((nameEl && nameEl.textContent) || '').trim(),
        link: (a && a.getAttribute('href')) || '',
        tags
      };
    });
    return JSON.stringify({ ok: true, url: location.href, count: cards.length, items });
  })()`;

  const raw = await evalIn(tab.id, script);
  let r = {};
  try { r = JSON.parse(String(raw || '{}')); } catch (e) { r = {}; }
  if (!r.ok) {
    task.status = '等待人工';
    task.message = r.why === 'no-search-input'
      ? '没有找到搜索框（可能需要先点左侧「找人才」，或页面结构与预期不同）'
      : '搜索未能执行';
    await emit('task.progress', task.id, {
      status: '等待人工', reason: 'other', url: r.url || st.url,
      message: task.message,
      operatorActions: ['请在打开的搜索页里手动完成这一次搜索', '完成后回到微应用点「我已处理，继续」']
    });
    return false;
  }

  task.found = Number(r.count || 0);
  task.status = '已完成';
  task.message = '搜索完成：命中 ' + task.found + ' 人（关键词「' + kw + '」）';
  await emit('task.progress', task.id, {
    status: '已完成', found: task.found, imported: task.imported, message: task.message, items: r.items || []
  });
  return false;
}

async function stepInbox(task) {
  const adapter = adapterOf(task.platform);
  if (!adapter) throw new Error('未知平台');
  const tab = await findTab(adapter, adapter.jobListUrl);
  if (!tab) throw new Error('没有可用标签页');
  const st = await pageState(await chrome.tabs.get(tab.id));
  if (st.state !== 'ok') {
    task.status = '等待人工';
    await emit('task.progress', task.id, { status: '等待人工', reason: st.state === 'verify' ? 'slider' : 'login', url: st.url, found: task.found, imported: task.imported });
    return false;
  }
  /* BOSS：先走候选人接口拿列表（附件下载下一步再接） */
  if (adapter.name === 'boss') {
    const r = await apiCall(await chrome.tabs.get(tab.id), BOSS_API.friendList,
      { body: { labelId: 0, page: 1 } });
    if (!r.ok) {
      if (r.code === 'NEED_HUMAN') {
        task.status = '等待人工';
        await emit('task.progress', task.id, { status: '等待人工', reason: 'risk', url: r.waitUrl, message: r.reason });
        return false;
      }
      task.status = '失败';
      task.message = r.reason || r.code;
      await emit('task.progress', task.id, { status: '失败', message: task.message });
      return false;
    }
    const list = pickGeeks(r.data);
    const max = Math.max(1, Number((task.params.filters && task.params.filters.max) || (task.params.max) || 30));
    const items = list.slice(0, max);
    task.found = items.length;
    task.status = '已完成';
    task.message = '已读取候选列表 ' + items.length + ' 条（附件下载待接入）';
    await emit('task.progress', task.id, {
      status: '已完成', found: task.found, imported: task.imported,
      message: task.message, items
    });
    return false;
  }

  /* 其它平台：DOM 兜底（选择器未配置时只数条目） */
  const count = await evalIn(tab.id, 'document.querySelectorAll("[class*=resume],[class*=geek]").length');
  task.found = Number(count || 0);
  task.status = '已完成';
  task.message = '已读取列表（附件下载逻辑待配置选择器）';
  await emit('task.progress', task.id, { status: '已完成', found: task.found, imported: task.imported, message: task.message });
  return false;
}

async function runTask(task) {
  try {
    if (task.kind === 'resume.search') await stepSearch(task);
    else if (task.kind === 'resume.syncInbox') await stepInbox(task);
    else { task.status = '失败'; task.message = '未知任务类型'; }
  } catch (e) {
    task.status = '失败';
    task.message = String(e && e.message || e);
    await emit('task.progress', task.id, { status: '失败', message: task.message });
  }
}

/* 在线简历抓取：点开候选人卡片 → 等 c-resume iframe（或付费墙）→ 截图 iframe 区域
 * 来源：joohw/boss-cli 的 preview + c_resume_capture + boss_paywall_popup（BOSS 简历是 canvas，不能复制文本）
 * 返回 base64，png；OCR 由调用方决定（平台侧大模型 / 外部 OCR） */
const RESUME_WAIT_MAX = 12;

async function opResumeFetch(params) {
  const adapter = adapterOf(params.platform);
  if (!adapter) return failEnv('BAD_PLATFORM', '未知平台：' + params.platform);
  if (adapter.name !== 'boss') return failEnv('NO_API', '在线简历抓取暂只实现 BOSS');
  const tab = await findTab(adapter, adapter.bossRecommendUrl || adapter.searchUrl);
  if (!tab) return failEnv('BROWSER_SESSION_NOT_FOUND', '没有搜索页标签页');
  const st0 = await pageState(await chrome.tabs.get(tab.id));
  if (st0.state !== 'ok') return humanFromState(st0);

  const sel = adapter.sel || {};
  const clickScript = `(() => {
    const name = ${JSON.stringify(String(params.name || ''))};
    const idx = ${JSON.stringify(Number(params.index || 0))};
    const frameSel = ${JSON.stringify(sel.searchFrame2 || '')};
    const cardSel = ${JSON.stringify(sel.resultCard || 'li.geek-info-card')};
    const linkSel = ${JSON.stringify(sel.resultLink || 'a[data-contact]')};
    const popupSel = ${JSON.stringify(sel.popups || '')};
    if (popupSel) document.querySelectorAll(popupSel).forEach((e) => e.remove());
    const f = frameSel ? document.querySelector(frameSel) : null;
    const doc = (f && f.contentDocument) ? f.contentDocument : document;
    const cards = Array.from(doc.querySelectorAll(cardSel));
    if (!cards.length) return JSON.stringify({ ok: false, why: 'no-cards' });
    let card = null;
    if (name) {
      const matches = cards.filter((c) => (c.innerText || '').includes(name));
      /* 同名多人时不猜：抓错简历比抓不到更糟 */
      if (matches.length > 1 && idx <= 0) return JSON.stringify({ ok: false, why: 'duplicate-name', count: matches.length });
      card = matches[0] || null;
    } else if (idx > 0) card = cards[idx - 1];
    if (!card) card = cards[0];
    const a = card.querySelector(linkSel) || card;
    a.click();
    return JSON.stringify({ ok: true, picked: (card.innerText || '').replace(/\s+/g, ' ').slice(0, 60) });
  })()`;
  const rawClick = await evalIn(tab.id, clickScript);
  let clicked = {};
  try { clicked = JSON.parse(String(rawClick || '{}')); } catch (e) { clicked = {}; }
  if (!clicked.ok) {
    if (clicked.why === 'duplicate-name') {
      return humanEnv('other', st0.url, [
        '搜索页有 ' + clicked.count + ' 位同名候选人，无法确定是哪一位',
        '请在浏览器里手动打开目标候选人的简历，然后回到微应用点「我已处理，继续」'
      ]);
    }
    return humanEnv('other', st0.url, [
      '没有找到候选人卡片（' + (clicked.why || 'unknown') + '）',
      '请先在搜索页跑一次搜索，再回来抓简历'
    ]);
  }

  /* 轮询：c-resume iframe / 付费墙 */
  const probe = `(() => {
    const ifr = document.querySelector('iframe[src*="c-resume"]');
    const walls = Array.from(document.querySelectorAll('.boss-popup__wrapper, .boss-dialog__wrapper'));
    const vip = walls.some((w) => /VIP|会员|购买|权益|付费|升级/.test(w.innerText || ''));
    let rect = null;
    if (ifr) {
      const r = ifr.getBoundingClientRect();
      rect = { x: Math.max(0, Math.round(r.left)), y: Math.max(0, Math.round(r.top)), width: Math.round(r.width), height: Math.round(r.height) };
    }
    return JSON.stringify({ iframe: !!ifr, vip, rect, title: document.title });
  })()`;

  let state = null;
  for (let i = 0; i < RESUME_WAIT_MAX; i++) {
    await new Promise((r) => setTimeout(r, 800));
    let p = {};
    try { p = JSON.parse(String(await evalIn(tab.id, probe) || '{}')); } catch (e) { p = {}; }
    state = p;
    if (p.vip) return humanEnv('other', (await chrome.tabs.get(tab.id)).url, [
      '该候选人的在线简历被权益/付费墙拦截',
      '请在浏览器窗口中确认是否可查看，或改用聊天里的附件简历',
      '处理完点「我已处理，继续」'
    ]);
    if (p.iframe && p.rect && p.rect.width > 200) break;
  }
  if (!state || !state.iframe || !state.rect || state.rect.width < 200) {
    return humanEnv('other', (await chrome.tabs.get(tab.id)).url, [
      '没有等到在线简历弹层（c-resume iframe）',
      '请在浏览器里手动点开候选人简历，再回来点「我已处理，继续」'
    ]);
  }

  /* 把视口临时拉高，保证整份简历都在截图范围内 */
  await cdp(tab.id, 'Emulation.setDeviceMetricsOverride', {
    width: Math.max(1200, state.rect.width + 80),
    height: Math.max(900, state.rect.y + state.rect.height + 80),
    deviceScaleFactor: 1, mobile: false
  });
  await new Promise((r) => setTimeout(r, 600));
  let shot = null;
  try {
    shot = await cdp(tab.id, 'Page.captureScreenshot', {
      format: 'png', captureBeyondViewport: true,
      clip: { x: state.rect.x, y: state.rect.y, width: state.rect.width, height: state.rect.height, scale: 1 }
    });
  } catch (e) {
    return failEnv('SHOT_FAILED', '截图失败：' + String(e && e.message || e));
  } finally {
    await cdp(tab.id, 'Emulation.clearDeviceMetricsOverride').catch(() => { });
  }

  /* 关掉弹层，避免挡住后续操作 */
  try {
    await evalIn(tab.id, `(() => {
      const sel = ${JSON.stringify(sel.dialogClose || '')};
      const b = sel ? document.querySelector(sel) : null;
      if (b) { b.click(); return 'closed'; }
      return 'no-close';
    })()`);
  } catch (e) { }

  const data = shot && shot.data ? shot.data : '';
  return okEnv({
    picked: clicked.picked || '',
    dataUrl: data ? ('data:image/png;base64,' + data) : '',
    bytes: Math.round((data.length || 0) * 3 / 4),
    width: state.rect.width, height: state.rect.height
  });
}

async function opResumeSync(params, kind) {
  const adapter = adapterOf(params.platform);
  if (!adapter) return failEnv('BAD_PLATFORM', '未知平台：' + params.platform);
  if (!TOKEN) return failEnv('NOT_BOUND', '扩展还没有绑定到本平台');
  /* 任务种类由调用它的 op 决定：params 里没有 kind，靠默认值会让「搜索」跑成「收件夹同步」 */
  const task = newTask(kind, params);
  setTimeout(() => { runTask(task); }, 0);
  return okEnv({ taskId: task.id, status: task.status });
}

/* ---------------- 诊断（只读，不改业务数据） ----------------
 * diag.probe：注入 devtools hook，枚举 webpack/Vue 线索、表单行与下拉值、可疑全局变量
 * diag.record：临时开 Network，录制一段时间内的 /wapi/ 写请求（URL + body 脱敏），
 *              用来判断"人工做一次，能不能照着重放"
 */
async function opDiagProbe(params) {
  const adapter = adapterOf(params.platform || 'boss');
  if (!adapter) return failEnv('BAD_PLATFORM', '未知平台');
  const tab = await findTab(adapter, params.url || adapter.jobListUrl);
  if (!tab) return failEnv('BROWSER_SESSION_NOT_FOUND', '没有可用标签页');
  const t = await chrome.tabs.get(tab.id);
  const st = await pageState(t);
  if (st.state !== 'ok') return humanFromState(st);

  const script = `(() => {
    const out = { url: location.href, title: document.title };
    /* 1) webpack / 模块联邦线索 */
    out.webpackKeys = Object.keys(window).filter((k) => /webpackChunk|webpackJsonp|remoteEntry|__federation/i.test(k));
    /* 2) Vue / React 根实例线索 */
    const root = document.querySelector('#app') || document.querySelector('[data-v-app]');
    out.framework = {
      vue2: !!(root && root.__vue__),
      vue3: !!(root && (root.__vueParentComponent || root.__vue_app__)),
      devtoolsHook: !!window.__VUE_DEVTOOLS_GLOBAL_HOOK__,
      react: !!(root && Object.keys(root).some((k) => k.indexOf('__react') === 0))
    };
    /* 3) 表单结构（只读，不填不改） */
    const form = document.querySelector('.job-edit-container.edit-job, form');
    if (form) {
      out.formRows = Array.from(form.querySelectorAll('.form-row')).slice(0, 30).map((r) => {
        const tEl = r.querySelector('.title');
        const cEl = r.querySelector('.content');
        return {
          label: ((tEl && tEl.textContent) || '').replace(/\\s+/g, ' ').trim(),
          value: ((cEl && cEl.innerText) || '').replace(/\\s+/g, ' ').trim().slice(0, 50),
          inputs: Array.from(r.querySelectorAll('input, textarea')).map((i) => ({
            name: i.getAttribute('name') || '', type: i.type || '', value: String(i.value || '').slice(0, 40)
          }))
        };
      });
      out.selfSelects = Array.from(form.querySelectorAll('.ui-select-selected-value')).map((x) => (x.textContent || '').trim()).slice(0, 20);
      out.buttons = Array.from(form.querySelectorAll('button')).map((b) => (b.textContent || '').trim()).filter(Boolean).slice(0, 20);
    }
    /* 4) 可疑全局变量（可能的 store / api / 字典） */
    out.hints = Object.keys(window).filter((k) => /store|axios|api|dict|config|INITIAL|job|city|salary/i.test(k)).slice(0, 60);
    return JSON.stringify(out);
  })()`;

  /* 先注入 devtools hook，后续再探测组件树时才有数据 */
  try {
    await cdp(tab.id, 'Page.addScriptToEvaluateOnNewDocument', {
      source: 'window.__RI_PROBE__=1;try{window.__VUE_DEVTOOLS_GLOBAL_HOOK__=window.__VUE_DEVTOOLS_GLOBAL_HOOK__||{enabled:true,emit(){},on(){},once(){},off(){}};}catch(e){}'
    });
  } catch (e) { }

  const raw = await evalIn(tab.id, script);
  let data = {};
  try { data = JSON.parse(String(raw || '{}')); } catch (e) { data = { parseError: String(raw).slice(0, 200) }; }
  return okEnv(data);
}

/* ---------------- 路由 ---------------- */
const OPS = {
  async ping() {
    return okEnv({ version: VERSION, token: TOKEN, account: ACCOUNT, online: true });
  },
  async bind(p) {
    TOKEN = String(p.token || '').trim();
    ACCOUNT = String(p.account || ACCOUNT || '').trim();
    await chrome.storage.local.set({ token: TOKEN, account: ACCOUNT });
    return okEnv({ token: TOKEN });
  },
  async focus(p) {
    const tabs = await chrome.tabs.query({});
    const hit = p.url ? tabs.find((t) => t.url === p.url) : null;
    if (hit) return okEnv({ focused: await focusTab(hit) });
    if (p.url) { const t = await chrome.tabs.create({ url: p.url, active: true }); return okEnv({ focused: true, tabId: t.id }); }
    return failEnv('NO_TARGET', '没有可聚焦的窗口');
  },
  login: opLogin,
  'page.state': opPageState,
  'job.publish': opJobPublish,
  async 'job.offline'(p) { return jobToggle(p, 'offline'); },
  async 'job.online'(p) { return jobToggle(p, 'online'); },
  'job.verify': opJobVerify,
  async 'job.list'(p) {
    const adapter = adapterOf(p.platform);
    if (!adapter) return failEnv('BAD_PLATFORM', '未知平台：' + p.platform);
    const sel = adapter.sel || {};
    if (!sel.jobRow) return failEnv('NO_SELECTOR', '该平台职位列表选择器未配置');
    const tab = await findTab(adapter, adapter.jobListUrl);
    if (!tab) return failEnv('BROWSER_SESSION_NOT_FOUND', '没有职位列表标签页');
    if ((tab.url || '') !== adapter.jobListUrl) {
      await chrome.tabs.update(tab.id, { url: adapter.jobListUrl });
      await new Promise((r) => setTimeout(r, 2500));
    }
    const st = await pageState(await chrome.tabs.get(tab.id));
    if (st.state !== 'ok') return humanFromState(st);
    const script = `(() => {
      const S = ${JSON.stringify({ jobRow: sel.jobRow, jobTitle: sel.jobTitle, jobStatus: sel.jobStatus, jobLabels: sel.jobLabels, jobStats: sel.jobStats, jobTotal: sel.jobTotal })};
      const norm = (v) => (v == null ? '' : String(v)).replace(/\\s+/g, ' ').trim();
      const rows = Array.from(document.querySelectorAll(S.jobRow)).map((el) => ({
        id: norm(el.getAttribute('data-id')),
        title: norm(el.querySelector(S.jobTitle) && el.querySelector(S.jobTitle).textContent),
        status: norm(el.querySelector(S.jobStatus) && el.querySelector(S.jobStatus).textContent),
        labels: Array.from(el.querySelectorAll(S.jobLabels || '')).map((x) => norm(x.textContent)).filter(Boolean),
        stats: Array.from(el.querySelectorAll(S.jobStats || '')).map((x) => norm(x.textContent))
      }));
      const tEl = document.querySelector(S.jobTotal || '');
      return JSON.stringify({ url: location.href, total: norm(tEl && tEl.textContent), rows });
    })()`;
    const raw = await evalIn(tab.id, script);
    let r = {};
    try { r = JSON.parse(String(raw || '{}')); } catch (e) { r = {}; }
    return okEnv({ url: r.url || st.url, total: r.total || '', jobs: r.rows || [] });
  },

  'resume.fetch': opResumeFetch,
  'resume.syncInbox': (p) => opResumeSync(p, 'resume.syncInbox'),
  'resume.search': (p) => opResumeSync(p, 'resume.search'),
  async 'diag.probe'(p) { return opDiagProbe(p); },
  async 'task.status'(p) {
    const t = TASKS.get(p.taskId);
    return t ? okEnv(t) : failEnv('NO_TASK', '任务不存在或已结束');
  },
  async 'task.cancel'(p) {
    const t = TASKS.get(p.taskId);
    if (!t) return failEnv('NO_TASK', '任务不存在');
    t.status = '已取消';
    return okEnv(t);
  }
};

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg) return;
  if (msg.kind === 'ri.hello') { sendResponse({ ok: true }); return; }
  if (msg.kind !== 'ri.req') return;
  const fn = OPS[msg.op];
  if (!fn) { sendResponse(failEnv('NO_OP', '未支持的动作：' + msg.op)); return; }
  Promise.resolve()
    .then(() => fn(msg.params || {}))
    .then((r) => sendResponse(r))
    .catch((e) => sendResponse(failEnv('ERROR', String(e && e.message || e))));
  return true;   /* 异步响应 */
});

chrome.debugger.onDetach.addListener((src) => {
  if (src && src.tabId) ATTACHED.delete(src.tabId);
});

chrome.storage.local.get(['token', 'account']).then((v) => {
  TOKEN = v.token || '';
  ACCOUNT = v.account || '';
});
