/* BOSS 直聘招聘者端接口（来源：jackwener/boss-cli 的 constants.py / client.py，已核对原文）
 *
 * 这些接口都在页面上下文里调用（扩展用 chrome.debugger 的 Runtime.evaluate 执行 fetch）：
 * 页面自带 Cookie 与 `__zp_stoken__`（后者由页面 JS 生成，纯 HTTP 拼不出来），
 * 因此不需要自己维护指纹/签名，也不会因为缺 stoken 而全盘失败。
 *
 * 返回码语义（client.py `_handle_response`）：
 *   code = 0        → 成功，数据在 zpData
 *   code = 37       → 会话过期，需重新登录
 *   code = 17 / 19  → 参数错误
 *   code = 121/122  → 被安全系统拦截（需浏览器环境完成验证）→ 交回人工
 *   code = 9        → 触发限流 → 冷却后重试
 */

export const BOSS_BASE = 'https://www.zhipin.com';

export const BOSS_API = {
  /* 招聘者：在线职位列表（回查确认用） */
  jobList: { method: 'GET', path: '/wapi/zpjob/job/chatted/jobList' },
  /* 招聘者：职位上下架 */
  jobOffline: { method: 'POST', path: '/wapi/zpjob/job/offline' },
  jobOnline: { method: 'POST', path: '/wapi/zpjob/job/online' },
  /* 招聘者：候选人（沟通列表 / 搜索 / 详情） */
  friendList: { method: 'POST', path: '/wapi/zprelation/friend/filterByLabel' },
  friendDetail: { method: 'POST', path: '/wapi/zprelation/friend/getBossFriendListV2.json' },
  geekInfo: { method: 'GET', path: '/wapi/zpjob/view/geek/info' },
  searchGeek: { method: 'GET', path: '/wapi/zpitem/web/boss/search/geek/info' }
};

/* 把返回码翻译成信封语义，供 background.js 统一处理 */
export function classifyCode(code) {
  const c = Number(code);
  if (c === 0) return { kind: 'ok' };
  if (c === 37) return { kind: 'auth', reason: '登录态已失效（会话过期）' };
  if (c === 17 || c === 19) return { kind: 'param', reason: '参数错误（code=' + c + '）' };
  if (c === 121 || c === 122) return { kind: 'risk', reason: '被平台安全系统拦截（code=' + c + '），需要你在浏览器里完成安全验证' };
  if (c === 9) return { kind: 'rate', reason: '触发平台限流（code=9），请稍后再试' };
  return { kind: 'error', reason: '接口返回异常（code=' + c + '）' };
}

/* 生成在页面上下文里执行的 fetch 脚本（返回 JSON 字符串） */
export function buildFetchScript(api, payload) {
  const p = payload || {};
  const query = p.query ? ('?' + new URLSearchParams(p.query).toString()) : '';
  const body = p.body ? ('new URLSearchParams(' + JSON.stringify(p.body) + ').toString()') : 'null';
  return `(async () => {
    try {
      const res = await fetch(${JSON.stringify(BOSS_BASE + api.path)} + ${JSON.stringify(query)}, {
        method: ${JSON.stringify(api.method)},
        credentials: 'include',
        headers: {
          'X-Requested-With': 'XMLHttpRequest',
          ${api.method === 'POST' ? "'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8'," : ''}
        },
        ${api.method === 'POST' ? 'body: ' + body + ',' : ''}
      });
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch (e) {
        return JSON.stringify({ status: res.status, nonJson: true, head: text.slice(0, 200) });
      }
      return JSON.stringify({ status: res.status, json });
    } catch (e) {
      return JSON.stringify({ status: 0, error: String(e && e.message || e) });
    }
  })()`;
}

/* 职位列表 / 候选人列表的字段兜底：BOSS 各版本字段名略有差异 */
export function pickJobs(zpData) {
  const d = zpData || {};
  const list = d.jobList || d.jobs || d.chattedJobList || (Array.isArray(d) ? d : []);
  return (Array.isArray(list) ? list : []).map((j) => ({
    id: j.encryptJobId || j.encryptJobID || j.jobId || '',
    title: j.jobName || j.jobTitle || j.positionName || '',
    status: j.jobStatusDesc || j.statusDesc || (j.status != null ? String(j.status) : ''),
    salary: j.salaryDesc || '',
    city: j.address || j.city || ''
  }));
}

export function pickGeeks(zpData) {
  const d = zpData || {};
  const list = d.friendList || d.geekList || d.list || (Array.isArray(d) ? d : []);
  return (Array.isArray(list) ? list : []).map((g) => ({
    id: g.encryptGeekId || g.encryptFriendId || '',
    name: g.geekName || g.name || g.friendName || '',
    job: g.jobName || g.expectPositionName || '',
    securityId: g.securityId || '',
    lastMsg: g.lastMsg || g.lastMessage || ''
  }));
}
