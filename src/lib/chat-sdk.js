/**
 * 大模型对话接入（OpenAI 兼容 /v1/chat/completions）。
 *
 * 默认直连 LLM_DIRECT_BASE（可用 window.RECRUIT_LLM_BASE 覆盖，例如自建网关
 * http://127.0.0.1:7992/v1）；部署到非 localhost 环境时走同源 /llm/v1 代理，
 * 由 server/cloudserver.py 转发到上游。模型默认 deepseek-v4.1-flash。
 *
 * 要点：
 * - 基址不依赖 Cloud.init 的 serverURL，由常量或页面全局配置给出；
 * - 会话由本地维护：sessionId 本地生成，消息历史存 localStorage；
 * - 服务端不提供附件上传接口，uploadAttachments 返回空数组（简历正文已在提示词里）；
 * - 流式解析按 OpenAI 的 SSE `data: {...}` 帧，思考字段是 delta.reasoning。
 *
 * 引入方式：整文件放在 src/lib/，由业务脚本以 ESM 方式 import。
 */
const LLM_DIRECT_BASE = (typeof window !== 'undefined' && window.RECRUIT_LLM_BASE) || 'http://127.0.0.1:7992/v1';
/* 部署在公网时浏览器不能直连内网网关（Local Network Access 会被拦截），
 * 由同源 cloudserver.py 的 /llm/v1 代理转发；本地 localhost 预览仍直连。 */
function llmBase() {
  try {
    if (typeof location !== 'undefined' && location && /^https?:$/.test(location.protocol)
      && location.origin && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) {
      return location.origin + '/llm/v1';
    }
  } catch (e) { /* ignore */ }
  return LLM_DIRECT_BASE;
}
const LLM_MODEL = 'deepseek-v4.1-flash';
/* 视觉理解模型：用于图片简历 OCR 与含图材料分析 */
const LLM_VL_MODEL = (typeof window !== 'undefined' && window.RECRUIT_AI_VL_MODEL) || 'qwen3-vl-30b-awq';
/* 凭据由调用方传入（ai.js 读 window.RECRUIT_AI_KEY）；默认值只是兜底。
 * 静态页面没有服务端可代持凭据，不要把真实 Key 提交进仓库。 */
const LLM_DEFAULT_KEY = (typeof window !== 'undefined' && window.RECRUIT_AI_KEY) || '';

const SESSION_SLOT_PREFIX = 'aichat:session';
const HIST_PREFIX = 'aichat:hist:';
const HIST_MAX = 12;        /* 最多保留最近 12 条消息（6 轮问答），避免 localStorage 膨胀 */
const HIST_CLIP = 4000;     /* 单条消息截断长度 */

let API_KEY = '';
let chatReady = false;
let baseUrl = llmBase();
let model = LLM_MODEL;

/** 失败对象：`retryable` 只对 503 为 true，其余一律不重试。 */
function fail(message, retryable) {
  return Object.assign(new Error(message), { retryable: Boolean(retryable) });
}

function requireReady() {
  if (!chatReady) {
    throw fail('聊天通道未初始化：先 initChat({ apiKey })，再调用本文件的方法', false);
  }
}

function currentOpenId() {
  try {
    if (typeof window !== 'undefined' && window.Cloud && window.Cloud.openId) {
      return window.Cloud.openId() || '';
    }
  } catch (e) { /* ignore */ }
  return '';
}

/**
 * 初始化。原签名 `initChat({ apiKey, init })` 保留：`init` 不再使用（院内直连不需要
 * 从云开发基址推导）。`base` / `model` 可选，便于测试覆盖。
 */
export function initChat({ apiKey, init, base, model: m } = {}) {
  const key = String(apiKey || '').trim() || LLM_DEFAULT_KEY;
  if (!key) throw fail('缺少 APIKey：聊天通道的凭据由开发者提供，不能留空', false);
  API_KEY = key;
  if (base) baseUrl = String(base).replace(/\/+$/, '');
  if (m) model = String(m);
  chatReady = true;
}

export function isChatReady() {
  return chatReady;
}

/** 推导出的基址，仅供排查用；业务代码不要拿它再拼路径。 */
export function chatBaseUrl() {
  requireReady();
  return baseUrl;
}

function sessionSlotKey() {
  const openId = currentOpenId() || 'local';
  return `${SESSION_SLOT_PREFIX}:${openId}`;
}

export function getSessionId() {
  try { return localStorage.getItem(sessionSlotKey()) || ''; } catch (e) { return ''; }
}

export function clearSessionId() {
  const sid = getSessionId();
  try { localStorage.removeItem(sessionSlotKey()); } catch (e) { /* ignore */ }
  /* 只清当前槽位对应会话的历史，不影响其它会话（如 jobGen 的独立会话） */
  if (sid) { try { localStorage.removeItem(HIST_PREFIX + sid); } catch (e) { /* ignore */ } }
}

function saveSessionId(id) {
  if (!id) return;
  try { localStorage.setItem(sessionSlotKey(), String(id)); } catch (e) { /* ignore */ }
}

function newSessionId() {
  return 'llm-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

function readHistory(sid) {
  if (!sid) return [];
  try {
    const raw = localStorage.getItem(HIST_PREFIX + sid);
    const a = raw ? JSON.parse(raw) : [];
    return Array.isArray(a) ? a : [];
  } catch (e) { return []; }
}

function writeHistory(sid, messages) {
  if (!sid) return;
  try {
    const keep = messages.slice(-HIST_MAX).map((m) => ({
      role: m.role,
      content: String(m.content || '').slice(0, HIST_CLIP)
    }));
    localStorage.setItem(HIST_PREFIX + sid, JSON.stringify(keep));
  } catch (e) { /* 存储满就放弃历史，不影响本轮结果 */ }
}

function chatHeaders(extra) {
  return Object.assign({ Authorization: `Bearer ${API_KEY}` }, extra || {});
}

/**
 * 发一轮对话：走 OpenAI 兼容的流式 /v1/chat/completions。
 * 返回 `{ outcome, sessionId, text, reasoning, clarifications, runId, assistantMessageId, error }`；
 * outcome 语义与原实现一致：completed / error / interrupted。
 */
export async function sendMessage(options = {}) {
  requireReady();
  const {
    content,
    datasourceIds,        /* 院内服务没有附件概念，参数保留但忽略 */
    signal,
    onDelta,
    onReasoning,
    onSession,
    onClarifications,
    onCompleted,
    onError
  } = options;

  if (!content || !String(content).trim()) {
    throw fail('content 不能为空：新建会话与附件轮都必须先有一句真实提问', false);
  }

  let sid = getSessionId();
  if (!sid) {
    sid = newSessionId();
    saveSessionId(sid);
    if (onSession) { try { onSession(sid, ''); } catch (e) { /* ignore */ } }
  }

  const history = readHistory(sid);
  const messages = history.concat([{ role: 'user', content: String(content) }]);

  let resp;
  try {
    resp = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: chatHeaders({ 'Content-Type': 'application/json', Accept: 'text/event-stream' }),
      body: JSON.stringify({
        model,
        messages,
        stream: true,
        max_tokens: 8192
      }),
      signal
    });
  } catch (e) {
    const msg = (e && e.message) || '网络请求失败';
    return { outcome: 'interrupted', sessionId: sid, text: '', reasoning: '', clarifications: [],
      error: fail(msg, true), retryable: true };
  }

  if (resp.status === 401) throw fail('AI 能力凭据无效，请联系应用维护方', false);
  if (resp.status === 403) throw fail('AI 能力凭据无权访问该模型，请联系应用维护方', false);
  if (resp.status === 400) {
    const payload = await resp.json().catch(() => ({}));
    throw fail(payload.msg || (payload.error && payload.error.message) || '请求不合法', false);
  }
  if (resp.status === 503) throw fail('AI 服务暂不可用，请稍后重试', true);
  if (!resp.ok) throw fail('AI 服务返回异常状态', false);

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';
  let reasoning = '';
  let terminal = null;
  let errorReason = '';
  let pending = 0;

  const flush = () => {
    pending = 0;
    if (text && onDelta) onDelta(text);
  };
  const schedule = () => {
    if (pending) return;
    pending = (typeof requestAnimationFrame === 'function')
      ? requestAnimationFrame(flush)
      : setTimeout(flush, 16);
  };
  const cancel = () => {
    if (!pending) return;
    if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(pending);
    else clearTimeout(pending);
    pending = 0;
  };

  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).replace(/\r$/, '');
      buffer = buffer.slice(nl + 1);
      if (!line) continue;
      if (line.indexOf('data:') !== 0) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') continue;
      let ev;
      try { ev = JSON.parse(data); } catch (e) { continue; }
      if (ev.error) {
        terminal = 'error';
        errorReason = (ev.error && (ev.error.message || ev.error.msg)) || '本轮失败';
        if (onError) { try { onError(errorReason); } catch (e2) { /* ignore */ } }
        continue;
      }
      const ch = ev.choices && ev.choices[0];
      if (!ch) continue;
      const d = ch.delta || {};
      if (d.content) { text += d.content; schedule(); }
      if (d.reasoning) { reasoning += d.reasoning; if (onReasoning) { try { onReasoning(reasoning); } catch (e3) { /* ignore */ } } }
      if (ch.finish_reason) { terminal = 'completed'; }
    }
  }
  cancel();
  if (text && onDelta) onDelta(text);

  if (terminal === null) {
    return { outcome: 'interrupted', sessionId: sid, text, reasoning, clarifications: [],
      error: fail('连接中断，回答可能不完整', true), retryable: true };
  }
  if (terminal === 'error') {
    return { outcome: 'error', sessionId: sid, text, reasoning, clarifications: [],
      error: fail(errorReason, false) };
  }

  /* 完整一轮写入历史：本轮提问 + 模型回答 */
  writeHistory(sid, history.concat([
    { role: 'user', content: String(content) },
    { role: 'assistant', content: text }
  ]));
  if (onClarifications) { /* 院内服务无澄清事件，保持接口形状 */ }
  return {
    outcome: 'completed',
    sessionId: sid,
    text,
    reasoning,
    clarifications: []
  };
}

/**
 * 单轮一次性问答：不读写会话槽位与消息历史，不复用上下文。
 * 用于简历 AI 评分这类后台小任务（同一账号可以并发评多人，不污染 AI 问数会话）。
 * 返回模型的纯文本回复；失败抛错（错误对象带 retryable）。
 */
export async function chatOnce(prompt, opts = {}) {
  requireReady();
  const content = String(prompt || '').trim();
  if (!content) throw fail('prompt 不能为空', false);
  /* opts.image: data URL（data:image/png;base64,...）；传图时自动使用视觉模型。 */
  const hasImage = typeof opts.image === 'string' && !!opts.image.trim();
  const useModel = opts.model || (hasImage ? LLM_VL_MODEL : model);
  const userContent = hasImage
    ? [{ type: 'text', text: content }, { type: 'image_url', image_url: { url: opts.image.trim() } }]
    : content;
  const messages = Array.isArray(opts.messages) ? opts.messages : [{ role: 'user', content: userContent }];
  let resp;
  try {
    resp = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: chatHeaders({ 'Content-Type': 'application/json', Accept: 'text/event-stream' }),
      body: JSON.stringify({
        model: useModel,
        messages,
        stream: true,
        max_tokens: opts.maxTokens || 2048,
        temperature: opts.temperature == null ? 0.2 : opts.temperature
      }),
      signal: opts.signal
    });
  } catch (e) {
    throw fail((e && e.message) || '网络请求失败', true);
  }
  if (resp.status === 401) throw fail('AI 能力凭据无效，请联系应用维护方', false);
  if (resp.status === 403) throw fail('AI 能力凭据无权访问该模型，请联系应用维护方', false);
  if (resp.status === 400) {
    const payload = await resp.json().catch(() => ({}));
    throw fail(payload.msg || (payload.error && payload.error.message) || '请求不合法', false);
  }
  if (resp.status === 503) throw fail('AI 服务暂不可用，请稍后重试', true);
  if (!resp.ok) throw fail('AI 服务返回异常状态', false);

  const reader = resp.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';
  let terminal = null;
  let errorReason = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).replace(/\r$/, '');
      buffer = buffer.slice(nl + 1);
      if (!line || line.indexOf('data:') !== 0) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') continue;
      let ev;
      try { ev = JSON.parse(data); } catch (e) { continue; }
      if (ev.error) {
        terminal = 'error';
        errorReason = (ev.error && (ev.error.message || ev.error.msg)) || '本轮失败';
        continue;
      }
      const ch = ev.choices && ev.choices[0];
      if (!ch) continue;
      const d = ch.delta || {};
      if (d.content) text += d.content;
      if (ch.finish_reason) terminal = 'completed';
    }
  }
  if (terminal === 'error') throw fail(errorReason, false);
  if (terminal === null) throw fail('AI 回复不完整', true);
  return text;
}

/**
 * 上传附件：院内服务没有附件接口，返回空数组（提示词里带简历正文）。
 * 保留函数签名，避免调用方炸掉。
 */
export async function uploadAttachments(files, sessionId) {
  requireReady();
  const list = Array.from(files || []);
  if (!list.length) throw fail('没有待上传的文件', false);
  return [];
}

/** 消息历史：从本地历史读取。 */
export async function getMessages(sessionId) {
  requireReady();
  const sid = sessionId || getSessionId();
  if (!sid) throw fail('缺少 sessionId', false);
  return { outcome: 'ok', messages: readHistory(sid) };
}

export async function listAchievements() {
  requireReady();
  return [];
}

export async function getAchievement() {
  requireReady();
  return null;
}

export async function downloadAchievement() {
  requireReady();
  throw fail('当前通道不支持成果下载', false);
}

export async function saveAchievement() {
  requireReady();
  throw fail('当前通道不支持成果下载', false);
}

export async function analyzeWithFiles() {
  requireReady();
  throw fail('当前通道不支持带附件分析：请把文件内容放进提问正文', false);
}
