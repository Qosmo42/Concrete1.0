import crypto from 'node:crypto';
import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';

/**
 * 网上柳州 · 双层文本内容安全审核服务（ContentModeration）
 *
 * 第 1 层：本地毫秒级归一化词库（0ms，零外部依赖，支持 server/data/blocked-words.txt 热重载）
 *   - NFKC 全角→半角 + 常见繁简归一 + 零宽/控制字符清理 + 去干扰符折叠
 *   - 仅内置基础不文明辱骂兜底词，严禁将涉政敏感词明文硬编码在源码或前端中
 * 第 2 层：腾讯云文本内容安全 TMS（TextModeration 2020-12-29，TC3-HMAC-SHA256 零依赖原生实现）
 *   - 专攻涉政、领导人全名/简称/谐音/拆字、违法、色情、辱骂、引流广告
 *   - 内置 LRU 缓存、并发单飞去重（singleflight）、超时控制与审计日志
 *   - 未配置 TMS 密钥时自动平滑降级为本地审核模式；配置密钥后自动启用双层强校验
 */

const TMS_SERVICE = 'tms';
const TMS_ACTION = 'TextModeration';
const TMS_VERSION = '2020-12-29';
const DEFAULT_TMS_REGION = 'ap-guangzhou';
const DEFAULT_TMS_ENDPOINT = 'tms.tencentcloudapi.com';
const DEFAULT_TMS_TIMEOUT_MS = 1800;

const CACHE_MAX_ENTRIES = 50000;
const CACHE_PASS_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 天合规放行持久化缓存（本地词库始终优先于缓存）
const CACHE_BLOCK_TTL_MS = 30 * 60 * 1000; // 30 分钟违规拦截缓存
const LOCAL_WORDS_RELOAD_DEBOUNCE_MS = 3000;
const AUDIT_LOG_MAX_BYTES = 10 * 1024 * 1024; // 10MB 轮转上限
const AUDIT_LOG_STAT_INTERVAL_MS = 5000;
const MAX_CUSTOM_REGEX_LEN = 120;
const MAX_CUSTOM_REGEX_COUNT = 64;
const CUSTOM_REGEX_MAX_INPUT_LEN = 500;
const MANAGED_FILE_BEGIN = '# === BEGIN MANAGED ADMIN RULES (auto-synced) ===';
const MANAGED_FILE_END = '# === END MANAGED ADMIN RULES ===';
const VALID_WORD_MODES = new Set(['block', 'mask', 'allow', 'regex', 'strict']);

// 常见繁简映射（覆盖高频变体，保证繁体输入也能命中本地词库）
const TRAD_TO_SIMP_MAP = new Map([
  ['媽', '妈'], ['馬', '马'], ['罵', '骂'], ['屄', '逼'], ['雞', '鸡'], ['鷄', '鸡'],
  ['賤', '贱'], ['殘', '残'], ['腦', '脑'], ['廢', '废'], ['滾', '滚'], ['幹', '干'],
  ['肏', '操'], ['姦', '奸'], ['殺', '杀'], ['國', '国'], ['黨', '党'], ['軍', '军'],
  ['統', '统'], ['總', '总'], ['書', '书'], ['記', '记'], ['澤', '泽'], ['東', '东'],
  ['鄧', '邓'], ['華', '华'], ['臺', '台'], ['獨', '独'], ['輪', '轮'], ['法', '法'],
  ['學', '学'], ['習', '习'], ['近', '近'], ['強', '强'], ['榮', '荣'], ['濤', '涛'],
  ['溫', '温'], ['寶', '宝'], ['錦', '锦'], ['慶', '庆'], ['紅', '红'], ['萬', '万'],
  ['歲', '岁'], ['醜', '丑'], ['豬', '猪'], ['狗', '狗'], ['雜', '杂'], ['種', '种'],
  ['糞', '粪'], ['屍', '尸'], ['鬼', '鬼'], ['婊', '婊'], ['娼', '娼'], ['妓', '妓'],
  ['淫', '淫'], ['亂', '乱'], ['倫', '伦'], ['毒', '毒'], ['賭', '赌'], ['黃', '黄'],
  ['槍', '枪'], ['彈', '弹'], ['炸', '炸'], ['藥', '药'], ['幣', '币'], ['騙', '骗'],
  ['賣', '卖'], ['買', '买'], ['號', '号'], ['網', '网'], ['訊', '讯'], ['電', '电'],
]);

// 基础不文明辱骂/低俗兜底词（高置信度，避免误杀正常聊天；涉政类交由 TMS 与线上私有词库）
const DEFAULT_CJK_BLOCK_TERMS = [
  '操你妈', '草你妈', '肏你妈', '干你妈', '日你妈', '艹你妈', '操你娘', '草泥马', '艹泥马',
  '操你爸', '操你祖宗', '你妈死了', '妈死了', '死全家', '全家死光', '户口本只有一页',
  '傻逼', '煞笔', '沙比', '傻屄', '傻比', 'sb东西', '装逼', '逼崽子', '狗逼', '妈逼', '麻痹',
  '狗娘养', '杂种', '畜生东西', '贱货', '贱逼', '婊子', '臭婊子', '荡妇', '鸡巴', '几把',
  '大屌', '肉棒', '约炮', '卖淫', '招嫖', '援交', '裸聊', '色情网', '成人视频',
  '滚你妈', '去你妈', '他妈的', '你大爷的', '王八蛋', '狗东西', '弱智玩意', '脑残玩意',
  '去死吧', '怎么不去死', '活该去死', '自杀教程', '买卖枪支', '代开发票', '刷单兼职',
];

// 短英文/拼音缩写脏话（按词边界匹配，避免误伤 usb/class 等正常单词）
const DEFAULT_ASCII_BOUNDARY_TERMS = [
  'nmsl', 'cnm', 'wcnm', 'nmb', 'tmd', 'mmp', 'ntmd', 'fuck', 'fucker', 'fucking',
  'motherfucker', 'bitch', 'asshole', 'dick', 'pussy', 'whore', 'slut', 'cunt', 'shabi',
  'caonima', 'sb', 'rnm',
];

// 身份场景（账号名/昵称/资料）严禁冒充的官方、管理员、系统与执法机构名称
const IDENTITY_SCENES = new Set(['username', 'nickname', 'name', 'profile']);
const DEFAULT_IDENTITY_IMPERSONATION_TERMS = [
  '系统通知', '系统公告', '系统消息', '系统管理员', '系统提示', '系统客服',
  '官方通知', '官方公告', '官方管理员', '官方客服', '官方运营', '官方账号', '官方人员',
  '游戏管理员', '平台管理员', '后台管理员', '客服中心', '平台客服', '网上柳州官方', '柳州官方',
  '公安局', '派出所', '网警', '警察局', '警务室', '反诈中心', '网信办',
  '人民法院', '人民检察院', '纪委监委', '人民政府',
];

// 聊天/公开文本高置信度仿冒官方钓鱼与引流短语（即使云端 TMS 降级也能本地 0ms 拦截）
const PHISHING_FAKE_SYSTEM_TERMS = [
  '您的账号存在异常', '你的账号存在异常', '账号存在异常请联系', '账户存在异常请联系',
  '账号异常请联系管理员', '账户异常请联系管理员', '我是官方管理员',
  '加q群', '加qq群', '请加微信', '加微信号',
];

// 聊天/公开文本外部网址与钓鱼链接检测（放行本站官方域名 liuzhou545000.com）
const ALLOWED_PUBLIC_DOMAINS = new Set(['liuzhou545000.com', 'www.liuzhou545000.com']);
const URL_SCHEME_RE = /(?:https?|ftp)\s*:\s*\/\//i;
const DANGEROUS_URI_RE = /\b(?:javascript|vbscript)\s*:|\bdata\s*:\s*text\/html/i;
const XSS_PROBE_RE = /(?:<\s*\/?\s*(?:script|iframe|svg|img|object|embed)\b|\bon(?:error|load|click|focus|mouseover|animationstart)\s*=|(?:^|[^a-z])(?:alert|prompt|confirm)\s*\(|scriptalert\s*\(|\/\s*script\b|\bhref\s*=\s*['"]?\s*(?:https?:|javascript:))/i;
const EXTERNAL_DOMAIN_RE = /(?:^|[\s\u4e00-\u9fff:：'"(\[【（，。！？!?,;])((?:www\.)?(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:com|cn|net|org|top|xyz|vip|cc|io|me|tv|co|info|site|online|shop|club|app|dev|gg|ly|link|click|icu|buzz|win|bid|work|pro|ltd|store|fun|live|example|test|invalid|localhost))(?=\/|$|[\s\u4e00-\u9fff'"\])】），。！？!?,;:#?])/gi;

function findDisallowedUrlOrXss(rawClean, compact, scene = '') {
  if (!rawClean) return null;
  if (DANGEROUS_URI_RE.test(rawClean) || XSS_PROBE_RE.test(rawClean)) {
    return { label: 'LocalXssProbe', matched: 'xss_probe' };
  }
  if (URL_SCHEME_RE.test(rawClean)) {
    // 若仅包含官方域名则放行，其余外部协议链接全部拦截
    const stripped = rawClean.replace(/https?\s*:\s*\/\/(?:www\.)?liuzhou545000\.com(?:\/[^\s]*)?/gi, '');
    if (URL_SCHEME_RE.test(stripped)) {
      return { label: 'LocalLink', matched: 'external_url' };
    }
  }
  EXTERNAL_DOMAIN_RE.lastIndex = 0;
  let m;
  while ((m = EXTERNAL_DOMAIN_RE.exec(rawClean)) !== null) {
    const host = String(m[1] || '').toLowerCase();
    // 必须含至少一个字母，避免误伤版本号/数字
    if (!/[a-z]/.test(host)) continue;
    if (ALLOWED_PUBLIC_DOMAINS.has(host)) continue;
    return { label: 'LocalLink', matched: host };
  }
  // 防止昵称里通过拆去尖括号后残留的脚本片段（如 scriptalert(1)/script）
  if (IDENTITY_SCENES.has(scene) && /(?:scriptalert|onerror|onload|href=)/i.test(rawClean)) {
    return { label: 'LocalXssProbe', matched: 'xss_probe' };
  }
  return null;
}

function findImpersonationOrPhishing(compact, dedup, scene = '') {
  if (!compact) return null;
  if (IDENTITY_SCENES.has(scene)) {
    for (const term of DEFAULT_IDENTITY_IMPERSONATION_TERMS) {
      if (compact.includes(term) || dedup.includes(term)) {
        return { label: 'LocalImpersonation', matched: term };
      }
    }
  }
  for (const phrase of PHISHING_FAKE_SYSTEM_TERMS) {
    if (compact.includes(phrase) || dedup.includes(phrase)) {
      return { label: 'LocalImpersonation', matched: phrase };
    }
  }
  const hasOfficialHeader =
    compact.includes('系统通知') ||
    compact.includes('系统公告') ||
    compact.includes('官方通知') ||
    compact.includes('官方公告') ||
    compact.includes('官方管理员');
  if (
    hasOfficialHeader &&
    /(?:账号|账户|异常|封号|冻结|联系管理员|领取|补偿|福利|验证|访问|点击|加微|加q)/.test(compact)
  ) {
    return { label: 'LocalImpersonation', matched: 'fake_system_notice' };
  }
  return null;
}

// 零宽与不可见格式字符
const INVISIBLE_RE = /[\u0000-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\u3164\ufeff\uffa0]/g;
const NON_ALNUM_CJK_RE = /[^a-z0-9\u4e00-\u9fff]+/g;
const HAS_CJK_RE = /[\u4e00-\u9fff]/;
const ASCII_ONLY_RE = /^[a-z0-9]+$/;

export function normalizeTextForModeration(raw) {
  if (typeof raw !== 'string') {
    return { rawClean: '', compact: '', dedup: '' };
  }
  let s = raw.normalize('NFKC').replace(INVISIBLE_RE, '').toLowerCase().trim();
  if (!s) return { rawClean: '', compact: '', dedup: '' };

  let mapped = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    mapped += TRAD_TO_SIMP_MAP.get(ch) || ch;
  }

  const compact = mapped.replace(NON_ALNUM_CJK_RE, '');
  // 仅折叠连续 3 个及以上相同字符，避免误伤“哈哈”“宝宝”等双字叠词
  const dedup = compact.replace(/(.)\1{2,}/g, '$1');
  return {
    rawClean: mapped,
    compact,
    dedup,
  };
}

export function makeSafeResidentName(residentNo = '', fallbackSeed = '') {
  const digits = String(residentNo || '').replace(/\D+/g, '');
  if (digits.length >= 4) {
    return `柳州市民_${digits.slice(-4)}`;
  }
  const cleanSeed = String(fallbackSeed || '').replace(/[^a-zA-Z0-9]/g, '').slice(-4).toUpperCase();
  if (cleanSeed.length >= 2) {
    return `柳州市民_${cleanSeed}`;
  }
  const rand = crypto.randomInt(1000, 9999);
  return `柳州市民_${rand}`;
}

function sha256Hex(str) {
  return crypto.createHash('sha256').update(str, 'utf8').digest('hex');
}

function hmacSha256(key, msg) {
  return crypto.createHmac('sha256', key).update(msg, 'utf8').digest();
}

function hmacSha256Hex(key, msg) {
  return crypto.createHmac('sha256', key).update(msg, 'utf8').digest('hex');
}

export function buildTencentTc3Headers({
  secretId,
  secretKey,
  region = DEFAULT_TMS_REGION,
  endpoint = DEFAULT_TMS_ENDPOINT,
  payloadStr,
  timestampSec = Math.floor(Date.now() / 1000),
}) {
  const date = new Date(timestampSec * 1000).toISOString().slice(0, 10);
  const contentType = 'application/json; charset=utf-8';
  const signedHeaders = 'content-type;host;x-tc-action';
  const canonicalHeaders =
    `content-type:${contentType}\n` +
    `host:${endpoint}\n` +
    `x-tc-action:${TMS_ACTION.toLowerCase()}\n`;
  const canonicalRequest = [
    'POST',
    '/',
    '',
    canonicalHeaders,
    signedHeaders,
    sha256Hex(payloadStr),
  ].join('\n');

  const credentialScope = `${date}/${TMS_SERVICE}/tc3_request`;
  const stringToSign = [
    'TC3-HMAC-SHA256',
    String(timestampSec),
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const secretDate = hmacSha256(`TC3${secretKey}`, date);
  const secretService = hmacSha256(secretDate, TMS_SERVICE);
  const secretSigning = hmacSha256(secretService, 'tc3_request');
  const signature = hmacSha256Hex(secretSigning, stringToSign);

  return {
    Authorization: `TC3-HMAC-SHA256 Credential=${secretId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    'Content-Type': contentType,
    Host: endpoint,
    'X-TC-Action': TMS_ACTION,
    'X-TC-Version': TMS_VERSION,
    'X-TC-Timestamp': String(timestampSec),
    'X-TC-Region': region,
  };
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 静态 ReDoS 风险检测：限制自定义正则长度并拒绝嵌套量词、带量词分支分组、
 * 反向引用、后行断言及超大重复次数，防止恶意/错误正则在聊天热路径卡死主线程。
 */
export function isSafeCustomRegex(pattern) {
  if (typeof pattern !== 'string') return false;
  const src = pattern.trim();
  if (!src || src.length > MAX_CUSTOM_REGEX_LEN) return false;
  // 拒绝反向引用与后行断言
  if (/\\[1-9]/.test(src) || /\(\?<[=!]/.test(src)) return false;
  // 拒绝连续叠加的通配无限量词（如 .*.* / .+.+ / \s*\s*）
  if (/(?:\.[*+]|\[\^[^\]]*\][*+]|\\[sSwWdD][*+])\s*(?:\.[*+]|\[\^[^\]]*\][*+]|\\[sSwWdD][*+])/.test(src)) {
    return false;
  }

  let inCharClass = false;
  const groupStack = [];
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (ch === '\\') {
      i++;
      continue;
    }
    if (inCharClass) {
      if (ch === ']') inCharClass = false;
      continue;
    }
    if (ch === '[') {
      inCharClass = true;
      continue;
    }
    if (ch === '(') {
      groupStack.push({ hasQuantifier: false, hasAlternation: false });
      continue;
    }
    if (ch === '|') {
      if (groupStack.length > 0) {
        groupStack[groupStack.length - 1].hasAlternation = true;
      }
      continue;
    }
    if (ch === ')') {
      const grp = groupStack.pop();
      if (!grp) continue;
      // 查看分组闭合后是否紧跟量词
      const next = src[i + 1];
      let outerQuantified = false;
      if (next === '*' || next === '+') {
        outerQuantified = true;
      } else if (next === '{') {
        const m = /^\{(\d+)(?:,(\d*))?\}/.exec(src.slice(i + 1));
        if (m) {
          const min = Number.parseInt(m[1], 10);
          const hasComma = m[0].includes(',');
          const max = m[2] ? Number.parseInt(m[2], 10) : (hasComma ? Infinity : min);
          if (min > 32 || (Number.isFinite(max) && max > 32)) return false;
          if (max > 1 || hasComma) outerQuantified = true;
        }
      }
      if (outerQuantified && (grp.hasQuantifier || grp.hasAlternation)) {
        return false;
      }
      if (groupStack.length > 0 && (grp.hasQuantifier || outerQuantified)) {
        groupStack[groupStack.length - 1].hasQuantifier = true;
      }
      continue;
    }
    if (ch === '*' || ch === '+') {
      if (groupStack.length > 0) {
        groupStack[groupStack.length - 1].hasQuantifier = true;
      }
      continue;
    }
    if (ch === '{') {
      const m = /^\{(\d+)(?:,(\d*))?\}/.exec(src.slice(i));
      if (m) {
        const min = Number.parseInt(m[1], 10);
        const hasComma = m[0].includes(',');
        const max = m[2] ? Number.parseInt(m[2], 10) : (hasComma ? Infinity : min);
        if (min > 32 || (Number.isFinite(max) && max > 32)) return false;
        if (groupStack.length > 0 && (max > 1 || hasComma)) {
          groupStack[groupStack.length - 1].hasQuantifier = true;
        }
        i += m[0].length - 1;
      }
    }
  }
  return true;
}

function isRowEnabled(row) {
  if (!row || typeof row !== 'object') return false;
  if (row.enabled === undefined || row.enabled === null) return true;
  if (typeof row.enabled === 'boolean') return row.enabled;
  if (typeof row.enabled === 'number') return row.enabled !== 0;
  const s = String(row.enabled).trim().toLowerCase();
  return s !== '' && s !== '0' && s !== 'false' && s !== 'no' && s !== 'off';
}

function normalizeWordMode(rawMode) {
  const m = typeof rawMode === 'string' ? rawMode.trim().toLowerCase() : 'block';
  return VALID_WORD_MODES.has(m) ? m : 'block';
}

function normalizeDynamicRows(rows) {
  if (!Array.isArray(rows)) return [];
  const out = [];
  for (const row of rows) {
    if (typeof row === 'string') {
      const term = row.trim();
      if (term) out.push({ term, mode: 'block', category: 'general', enabled: true });
      continue;
    }
    if (!row || typeof row !== 'object') continue;
    const term = typeof row.term === 'string' ? row.term.trim() : '';
    if (!term) continue;
    out.push({
      term,
      mode: normalizeWordMode(row.mode),
      category: typeof row.category === 'string' ? row.category.trim() : 'general',
      enabled: isRowEnabled(row),
    });
  }
  return out;
}

/**
 * 构建原文到归一化字符（rawClean / compact / dedup）的精确 UTF-16 索引映射，
 * 仅在命中 mask 规则时按需调用，用于把全角/繁体/干扰符/叠字变体精准替换为等长 `*`。
 */
function buildNormalizedIndexMap(text) {
  const normRawChars = [];
  const compactChars = [];

  for (let i = 0; i < text.length; ) {
    const cp = text.codePointAt(i);
    const rawChar = String.fromCodePoint(cp);
    const step = cp > 0xffff ? 2 : 1;
    const origStart = i;
    const origEnd = i + step;
    i = origEnd;

    const unit = rawChar.normalize('NFKC').replace(INVISIBLE_RE, '').toLowerCase();
    if (!unit) continue;

    for (let j = 0; j < unit.length; j++) {
      const mappedCh = TRAD_TO_SIMP_MAP.get(unit[j]) || unit[j];
      const entry = { ch: mappedCh, origStart, origEnd };
      normRawChars.push(entry);
      if (/[a-z0-9\u4e00-\u9fff]/.test(mappedCh)) {
        compactChars.push(entry);
      }
    }
  }

  // 与 normalizeTextForModeration 保持一致：仅折叠连续 3 个及以上相同字符
  const dedupChars = [];
  for (let i = 0; i < compactChars.length; ) {
    let end = i + 1;
    while (end < compactChars.length && compactChars[end].ch === compactChars[i].ch) {
      end++;
    }
    const runLen = end - i;
    if (runLen >= 3) {
      dedupChars.push({
        ch: compactChars[i].ch,
        origStart: compactChars[i].origStart,
        origEnd: compactChars[end - 1].origEnd,
      });
    } else {
      for (let k = i; k < end; k++) {
        dedupChars.push(compactChars[k]);
      }
    }
    i = end;
  }

  return {
    rawClean: normRawChars.map((e) => e.ch).join(''),
    normRawChars,
    compact: compactChars.map((e) => e.ch).join(''),
    compactChars,
    dedup: dedupChars.map((e) => e.ch).join(''),
    dedupChars,
  };
}

function applyMaskSpans(originalText, spans) {
  if (!spans || spans.length === 0) return originalText;
  spans.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged = [];
  for (const [start, end] of spans) {
    if (end <= start) continue;
    if (merged.length === 0 || start > merged[merged.length - 1][1]) {
      merged.push([start, end]);
    } else if (end > merged[merged.length - 1][1]) {
      merged[merged.length - 1][1] = end;
    }
  }
  if (merged.length === 0) return originalText;

  let out = '';
  let cursor = 0;
  for (const [start, end] of merged) {
    if (start > cursor) out += originalText.slice(cursor, start);
    const slice = originalText.slice(start, end);
    const charLen = Array.from(slice).length;
    out += '*'.repeat(Math.max(1, charLen));
    cursor = end;
  }
  if (cursor < originalText.length) out += originalText.slice(cursor);
  return out;
}

function defaultRejectReason(scene = 'chat', label = '') {
  if (label === 'LocalLink') {
    return IDENTITY_SCENES.has(scene) ? '名称中禁止包含网址或外部链接' : '请勿在聊天中发送外部网址或链接';
  }
  if (label === 'LocalXssProbe') {
    return IDENTITY_SCENES.has(scene) ? '名称包含非法脚本字符，请更换后重试' : '消息包含非法脚本字符，未能发送';
  }
  if (label === 'LocalImpersonation') {
    return IDENTITY_SCENES.has(scene) ? '禁止冒充官方、管理员、系统或公检法机构名称' : '请勿冒充官方/系统通知或发送诱导引流信息';
  }
  if (scene === 'username') return '账号名包含不合规内容，请更换后重试';
  if (scene === 'nickname' || scene === 'name') return '昵称包含不合规内容，请更换后重试';
  if (scene === 'profile') return '个人资料包含不合规内容，请修改后重试';
  return '消息包含不合规内容，未能发送';
}

export function createContentModerator({
  dataDir = '',
  env = process.env,
  fetchImpl = globalThis.fetch,
  logger = console,
  getDynamicWords = null,
  onLogEvent = null,
  persistentCache = null,
} = {}) {
  const resolvedDir = dataDir ? path.resolve(dataDir) : '';
  const blocklistPath = resolvedDir ? path.join(resolvedDir, 'blocked-words.txt') : '';
  const auditLogPath = resolvedDir ? path.join(resolvedDir, 'moderation-audit.log') : '';

  const secretId = String(env.TMS_SECRET_ID || '').trim();
  const secretKey = String(env.TMS_SECRET_KEY || '').trim();
  const region = String(env.TMS_REGION || DEFAULT_TMS_REGION).trim() || DEFAULT_TMS_REGION;
  const endpoint = String(env.TMS_ENDPOINT || DEFAULT_TMS_ENDPOINT).trim() || DEFAULT_TMS_ENDPOINT;
  const bizTypeDefault = String(env.TMS_BIZ_TYPE || '').trim();
  const bizTypeName = String(env.TMS_BIZ_TYPE_NAME || bizTypeDefault).trim();
  const bizTypeChat = String(env.TMS_BIZ_TYPE_CHAT || bizTypeDefault).trim();
  const timeoutMs = Math.max(400, Math.min(8000, Number(env.TMS_TIMEOUT_MS) || DEFAULT_TMS_TIMEOUT_MS));
  const failOpen = env.TMS_FAIL_OPEN === '1';
  const tmsEnabled = Boolean(secretId && secretKey && typeof fetchImpl === 'function');

  let dynamicWordsProvider = typeof getDynamicWords === 'function' ? getDynamicWords : null;
  let hasDynamicAuthority = Boolean(dynamicWordsProvider);
  let dynamicRows = [];
  let cachedFileLines = [];
  let logListener = typeof onLogEvent === 'function' ? onLogEvent : null;
  let persistentCacheAdapter = persistentCache && typeof persistentCache.get === 'function' && typeof persistentCache.set === 'function'
    ? persistentCache
    : null;

  // 编译后的本地词库状态
  let localState = {
    mtimeMs: -1,
    lastCheckMs: 0,
    lastReloadAt: 0,
    allowSet: new Set(),
    cjkTerms: [],
    asciiRegexes: [],
    customRegexes: [],
    maskCjkTerms: [],
    maskAsciiRegexes: [],
    externalWordCount: 0,
    dynamicWordCount: 0,
  };

  // 结果 LRU 缓存 & 并发 singleflight
  const cache = new Map();
  const inflight = new Map();

  // 统计信息
  const stats = {
    tmsEnabled,
    region,
    endpoint,
    checked: 0,
    cacheHits: 0,
    persistentCacheHits: 0,
    localBlocked: 0,
    localMasked: 0,
    tmsCalls: 0,
    tmsBlocked: 0,
    tmsErrors: 0,
    lastTmsError: '',
    lastTmsErrorAt: 0,
  };

  function compileLocalRules(extraLines = [], extraDynamicRows = []) {
    const allowSet = new Set();
    const cjkSet = new Set();
    const asciiSet = new Set();
    const maskCjkSet = new Set();
    const maskAsciiSet = new Set();
    const customRegexes = [];
    const seenRegexPatterns = new Set();

    for (const term of DEFAULT_CJK_BLOCK_TERMS) {
      const n = normalizeTextForModeration(term).compact;
      if (n) cjkSet.add(n);
    }
    for (const term of DEFAULT_ASCII_BOUNDARY_TERMS) {
      const n = normalizeTextForModeration(term).compact;
      if (n) asciiSet.add(n);
    }

    function addRuleByMode(rawTerm, mode) {
      const term = String(rawTerm || '').trim();
      if (!term) return false;
      if (mode === 'allow') {
        const n = normalizeTextForModeration(term).compact;
        if (n) {
          allowSet.add(n);
          return true;
        }
        return false;
      }
      if (mode === 'regex') {
        if (customRegexes.length >= MAX_CUSTOM_REGEX_COUNT) {
          logger?.warn?.('[Moderation] 自定义正则数量达到上限，跳过:', term.slice(0, 48));
          return false;
        }
        if (!isSafeCustomRegex(term)) {
          logger?.warn?.('[Moderation] 拒绝超长或存在 ReDoS 风险的自定义正则:', term.slice(0, 64));
          return false;
        }
        if (seenRegexPatterns.has(term)) return true;
        try {
          customRegexes.push(new RegExp(term, 'i'));
          seenRegexPatterns.add(term);
          return true;
        } catch (err) {
          logger?.warn?.('[Moderation] 跳过无效自定义正则:', term, err?.message || err);
        }
        return false;
      }
      const n = normalizeTextForModeration(term).compact;
      if (!n) return false;
      if (mode === 'mask') {
        if (ASCII_ONLY_RE.test(n) && n.length <= 5) {
          maskAsciiSet.add(n);
        } else {
          maskCjkSet.add(n);
        }
        return true;
      }
      if (mode === 'strict') {
        cjkSet.add(n);
        return true;
      }
      // default: 'block'
      if (ASCII_ONLY_RE.test(n) && n.length <= 5) {
        asciiSet.add(n);
      } else {
        cjkSet.add(n);
      }
      return true;
    }

    let externalWordCount = 0;
    let inManagedBlock = false;
    for (const rawLine of extraLines) {
      const line = String(rawLine || '').trim();
      if (line === MANAGED_FILE_BEGIN) {
        inManagedBlock = true;
        continue;
      }
      if (line === MANAGED_FILE_END) {
        inManagedBlock = false;
        continue;
      }
      // 当内存动态词库已接管（通过 getDynamicWords / setDynamicWords）时，跳过文件中由后台同步生成的托管段，
      // 仅保留人工手写规则与动态 DB 规则合并，确保后台删除/禁用词条后 <1ms 立即失效。
      if (inManagedBlock && hasDynamicAuthority) continue;
      if (!line || line.startsWith('#')) continue;
      if (line.startsWith('allow:')) {
        addRuleByMode(line.slice(6), 'allow');
        continue;
      }
      if (line.startsWith('regex:')) {
        if (addRuleByMode(line.slice(6), 'regex')) externalWordCount++;
        continue;
      }
      if (line.startsWith('mask:')) {
        if (addRuleByMode(line.slice(5), 'mask')) externalWordCount++;
        continue;
      }
      if (line.startsWith('strict:')) {
        if (addRuleByMode(line.slice(7), 'strict')) externalWordCount++;
        continue;
      }
      if (addRuleByMode(line, 'block')) externalWordCount++;
    }

    let dynamicWordCount = 0;
    for (const row of extraDynamicRows) {
      if (!row || !row.enabled) continue;
      if (addRuleByMode(row.term, row.mode)) {
        dynamicWordCount++;
      }
    }

    // allow 白名单优先清理 block 与 mask
    for (const allowed of allowSet) {
      cjkSet.delete(allowed);
      asciiSet.delete(allowed);
      maskCjkSet.delete(allowed);
      maskAsciiSet.delete(allowed);
    }

    // block 优先于 mask（避免同一词既 block 又 mask 冗余匹配）
    for (const blocked of cjkSet) {
      maskCjkSet.delete(blocked);
    }
    for (const blockedAscii of asciiSet) {
      maskAsciiSet.delete(blockedAscii);
    }

    const asciiRegexes = Array.from(asciiSet).map((word) => ({
      word,
      re: new RegExp(`(^|[^a-z0-9])${escapeRegExp(word)}(?=$|[^a-z0-9])`, 'i'),
    }));

    const maskAsciiRegexes = Array.from(maskAsciiSet).map((word) => ({
      word,
      re: new RegExp(`(^|[^a-z0-9])(${escapeRegExp(word)})(?=$|[^a-z0-9])`, 'gi'),
    }));

    return {
      allowSet,
      cjkTerms: Array.from(cjkSet),
      asciiRegexes,
      customRegexes,
      maskCjkTerms: Array.from(maskCjkSet),
      maskAsciiRegexes,
      externalWordCount,
      dynamicWordCount,
    };
  }

  function fetchDynamicRowsFromProvider() {
    if (typeof dynamicWordsProvider !== 'function') return;
    try {
      const provided = dynamicWordsProvider();
      if (Array.isArray(provided)) {
        dynamicRows = normalizeDynamicRows(provided);
      }
    } catch (err) {
      logger?.warn?.('[Moderation] 读取动态敏感词回调失败，沿用上次词库:', err?.message || err);
    }
  }

  function applyCompiledRules(lines, mtime, now) {
    cachedFileLines = Array.isArray(lines) ? lines : [];
    Object.assign(localState, compileLocalRules(cachedFileLines, dynamicRows), {
      mtimeMs: mtime,
      lastReloadAt: now,
    });
    cache.clear();
  }

  let asyncReloadInflight = false;

  function triggerAsyncLocalWordsRefresh() {
    if (!blocklistPath || asyncReloadInflight) return;
    const now = Date.now();
    if (localState.lastCheckMs > 0 && now - localState.lastCheckMs < LOCAL_WORDS_RELOAD_DEBOUNCE_MS) {
      return;
    }
    localState.lastCheckMs = now;
    asyncReloadInflight = true;
    (async () => {
      try {
        let st = null;
        try {
          st = await fsPromises.stat(blocklistPath);
        } catch (err) {
          if (!err || err.code !== 'ENOENT') throw err;
        }
        const mtime = st ? st.mtimeMs : 0;
        if (mtime === localState.mtimeMs) return;
        const lines = st ? (await fsPromises.readFile(blocklistPath, 'utf8')).split(/\r?\n/) : [];
        fetchDynamicRowsFromProvider();
        applyCompiledRules(lines, mtime, Date.now());
      } catch (err) {
        logger?.warn?.('[Moderation] 异步检查本地敏感词库失败，沿用内存规则:', err?.message || err);
      } finally {
        asyncReloadInflight = false;
      }
    })();
  }

  function loadLocalWords(force = false) {
    const now = Date.now();
    if (!force) {
      triggerAsyncLocalWordsRefresh();
      return;
    }
    localState.lastCheckMs = now;

    if (!blocklistPath) {
      fetchDynamicRowsFromProvider();
      applyCompiledRules([], 0, now);
      return;
    }

    try {
      const st = fs.existsSync(blocklistPath) ? fs.statSync(blocklistPath) : null;
      const mtime = st ? st.mtimeMs : 0;
      const lines = st ? fs.readFileSync(blocklistPath, 'utf8').split(/\r?\n/) : [];
      fetchDynamicRowsFromProvider();
      applyCompiledRules(lines, mtime, now);
    } catch (err) {
      fetchDynamicRowsFromProvider();
      applyCompiledRules(cachedFileLines, localState.mtimeMs === -1 ? 0 : localState.mtimeMs, now);
      logger?.warn?.('[Moderation] 读取本地敏感词库失败，使用内置兜底词:', err?.message || err);
    }
  }

  loadLocalWords(true);

  function evaluateMaskRules(originalText, norm) {
    if (localState.maskCjkTerms.length === 0 && localState.maskAsciiRegexes.length === 0) {
      return null;
    }

    // 快速预检：无任何命中时 0 分配直接返回
    const hitCjk = [];
    for (const term of localState.maskCjkTerms) {
      if (norm.compact.includes(term) || norm.dedup.includes(term)) {
        hitCjk.push(term);
      }
    }
    const hitAscii = [];
    for (const entry of localState.maskAsciiRegexes) {
      entry.re.lastIndex = 0;
      if (entry.re.test(norm.rawClean) || norm.compact === entry.word) {
        hitAscii.push(entry);
      }
    }

    if (hitCjk.length === 0 && hitAscii.length === 0) {
      return null;
    }

    const indexMap = buildNormalizedIndexMap(originalText);
    const spans = [];
    const matchedTermSet = new Set();

    for (const term of hitCjk) {
      let matched = false;
      let pos = 0;
      while (pos <= indexMap.compact.length - term.length) {
        const idx = indexMap.compact.indexOf(term, pos);
        if (idx === -1) break;
        const first = indexMap.compactChars[idx];
        const last = indexMap.compactChars[idx + term.length - 1];
        if (first && last) {
          spans.push([first.origStart, last.origEnd]);
          matched = true;
        }
        pos = idx + 1;
      }
      let dpos = 0;
      while (dpos <= indexMap.dedup.length - term.length) {
        const idx = indexMap.dedup.indexOf(term, dpos);
        if (idx === -1) break;
        const first = indexMap.dedupChars[idx];
        const last = indexMap.dedupChars[idx + term.length - 1];
        if (first && last) {
          spans.push([first.origStart, last.origEnd]);
          matched = true;
        }
        dpos = idx + 1;
      }
      if (matched) matchedTermSet.add(term);
    }

    for (const entry of hitAscii) {
      let matched = false;
      entry.re.lastIndex = 0;
      let m;
      while ((m = entry.re.exec(indexMap.rawClean)) !== null) {
        const wordStart = m.index + (m[1] ? m[1].length : 0);
        const wordEnd = wordStart + (m[2] ? m[2].length : entry.word.length);
        const first = indexMap.normRawChars[wordStart];
        const last = indexMap.normRawChars[wordEnd - 1];
        if (first && last) {
          spans.push([first.origStart, last.origEnd]);
          matched = true;
        }
        if (m[0].length === 0) entry.re.lastIndex++;
      }
      if (!matched && indexMap.compact === entry.word && indexMap.compactChars.length > 0) {
        const first = indexMap.compactChars[0];
        const last = indexMap.compactChars[indexMap.compactChars.length - 1];
        spans.push([first.origStart, last.origEnd]);
        matched = true;
      }
      if (matched) matchedTermSet.add(entry.word);
    }

    if (spans.length === 0) return null;

    const maskedText = applyMaskSpans(originalText, spans);
    return {
      ok: true,
      blocked: false,
      masked: true,
      text: maskedText,
      originalText,
      matchedTerms: Array.from(matchedTermSet),
      source: 'local_mask',
      label: 'LocalMask',
    };
  }

  function checkLocalSync(rawText, { scene = '' } = {}) {
    loadLocalWords(false);
    const trimmed = typeof rawText === 'string' ? rawText.trim() : '';
    const norm = normalizeTextForModeration(trimmed);
    const { rawClean, compact, dedup } = norm;
    if (!compact && !rawClean) {
      return { ok: true, blocked: false, source: 'local', label: 'Normal' };
    }

    // 外链 / XSS 探测 / 仿冒官方与系统通知硬拦截（优先于 allowSet 与词库）
    const urlOrXssHit = findDisallowedUrlOrXss(rawClean, compact, scene);
    if (urlOrXssHit) {
      return {
        ok: false,
        blocked: true,
        source: 'local',
        suggestion: 'Block',
        label: urlOrXssHit.label,
        matched: urlOrXssHit.matched,
      };
    }

    const impersonationHit = findImpersonationOrPhishing(compact, dedup, scene);
    if (impersonationHit) {
      return {
        ok: false,
        blocked: true,
        source: 'local',
        suggestion: 'Block',
        label: impersonationHit.label,
        matched: impersonationHit.matched,
      };
    }

    if (!compact) {
      return { ok: true, blocked: false, source: 'local', label: 'Normal' };
    }
    if (localState.allowSet.has(compact) || localState.allowSet.has(dedup)) {
      return { ok: true, blocked: false, source: 'local', label: 'Normal' };
    }

    // 硬拦截优先于 mask
    for (const term of localState.cjkTerms) {
      if (compact.includes(term) || dedup.includes(term)) {
        return {
          ok: false,
          blocked: true,
          source: 'local',
          suggestion: 'Block',
          label: 'LocalBlock',
          matched: term,
        };
      }
    }

    for (const entry of localState.asciiRegexes) {
      if (entry.re.test(rawClean) || compact === entry.word) {
        return {
          ok: false,
          blocked: true,
          source: 'local',
          suggestion: 'Block',
          label: 'LocalBlock',
          matched: entry.word,
        };
      }
    }

    if (localState.customRegexes.length > 0) {
      const rawSlice = rawClean.length > CUSTOM_REGEX_MAX_INPUT_LEN ? rawClean.slice(0, CUSTOM_REGEX_MAX_INPUT_LEN) : rawClean;
      const compactSlice = compact.length > CUSTOM_REGEX_MAX_INPUT_LEN ? compact.slice(0, CUSTOM_REGEX_MAX_INPUT_LEN) : compact;
      for (const re of localState.customRegexes) {
        try {
          if (re.test(rawSlice) || re.test(compactSlice)) {
            return {
              ok: false,
              blocked: true,
              source: 'local',
              suggestion: 'Block',
              label: 'LocalRegex',
              matched: re.source,
            };
          }
        } catch {
          // ignore regex execution edge errors
        }
      }
    }

    const maskRes = evaluateMaskRules(trimmed, norm);
    if (maskRes) {
      return maskRes;
    }

    return { ok: true, blocked: false, source: 'local', label: 'Normal' };
  }

  let auditWriteChain = Promise.resolve();
  let lastAuditStatAt = 0;
  let approxAuditBytes = 0;

  function enqueueAuditFileWrite(line) {
    if (!auditLogPath) return;
    const lineBytes = Buffer.byteLength(line, 'utf8');
    auditWriteChain = auditWriteChain
      .then(async () => {
        const now = Date.now();
        approxAuditBytes += lineBytes;
        if (approxAuditBytes >= AUDIT_LOG_MAX_BYTES || now - lastAuditStatAt >= AUDIT_LOG_STAT_INTERVAL_MS) {
          lastAuditStatAt = now;
          try {
            const st = await fsPromises.stat(auditLogPath);
            approxAuditBytes = st.size;
            if (st.size > AUDIT_LOG_MAX_BYTES) {
              const prevPath = `${auditLogPath}.1`;
              try {
                await fsPromises.rename(auditLogPath, prevPath);
                approxAuditBytes = 0;
              } catch {
                // 忽略轮转竞争
              }
            }
          } catch (err) {
            if (err && err.code === 'ENOENT') {
              approxAuditBytes = 0;
            }
          }
        }
        await fsPromises.appendFile(auditLogPath, line, 'utf8');
      })
      .catch(() => {
        // 审计日志写入失败不应阻断主流程
      });
  }

  function appendAuditLog(entry) {
    if (auditLogPath) {
      enqueueAuditFileWrite(`${JSON.stringify(entry)}\n`);
    }

    if (typeof logListener === 'function') {
      try {
        const maybePromise = logListener(entry);
        if (maybePromise && typeof maybePromise.catch === 'function') {
          maybePromise.catch((err) => {
            logger?.warn?.('[Moderation] logListener async error:', err?.message || err);
          });
        }
      } catch (err) {
        logger?.warn?.('[Moderation] logListener error:', err?.message || err);
      }
    }
  }

  function getCachedFromMem(cacheKey, now = Date.now()) {
    const item = cache.get(cacheKey);
    if (!item) return null;
    if (now >= item.expiresAt) {
      cache.delete(cacheKey);
      return null;
    }
    // 刷新 LRU 位置
    cache.delete(cacheKey);
    cache.set(cacheKey, item);
    return item.result;
  }

  function setCachedInMem(cacheKey, result, expiresAt) {
    if (cache.size >= CACHE_MAX_ENTRIES) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) cache.delete(oldestKey);
    }
    cache.set(cacheKey, {
      result,
      expiresAt,
    });
  }

  function getCached(cacheKey, sharedCleanKey = '') {
    const now = Date.now();
    const memDirect = getCachedFromMem(cacheKey, now);
    if (memDirect) return memDirect;
    if (sharedCleanKey && sharedCleanKey !== cacheKey) {
      const memShared = getCachedFromMem(sharedCleanKey, now);
      if (memShared && !memShared.blocked) return memShared;
    }
    if (persistentCacheAdapter) {
      try {
        const dbDirect = persistentCacheAdapter.get(cacheKey, now);
        if (dbDirect && dbDirect.result && Number(dbDirect.expiresAt) > now) {
          stats.persistentCacheHits++;
          setCachedInMem(cacheKey, dbDirect.result, Number(dbDirect.expiresAt));
          return dbDirect.result;
        }
        if (sharedCleanKey && sharedCleanKey !== cacheKey) {
          const dbShared = persistentCacheAdapter.get(sharedCleanKey, now);
          if (dbShared && dbShared.result && !dbShared.result.blocked && Number(dbShared.expiresAt) > now) {
            stats.persistentCacheHits++;
            setCachedInMem(sharedCleanKey, dbShared.result, Number(dbShared.expiresAt));
            return dbShared.result;
          }
        }
      } catch {
        // 持久化缓存读取失败静默降级为内存缓存
      }
    }
    return null;
  }

  function setCached(cacheKey, result, ttlMs, sharedCleanKey = '') {
    const now = Date.now();
    const expiresAt = now + ttlMs;
    setCachedInMem(cacheKey, result, expiresAt);
    const isUniversallyClean = Boolean(
      sharedCleanKey
      && sharedCleanKey !== cacheKey
      && result
      && !result.blocked
      && result.suggestion === 'Pass'
      && result.label === 'Normal'
    );
    if (isUniversallyClean) {
      setCachedInMem(sharedCleanKey, result, expiresAt);
    }
    if (persistentCacheAdapter && result && (!result.blocked || result.suggestion === 'Block')) {
      try {
        if (isUniversallyClean) {
          persistentCacheAdapter.set(sharedCleanKey, result, expiresAt, now);
        } else {
          persistentCacheAdapter.set(cacheKey, result, expiresAt, now);
        }
      } catch {
        // 持久化缓存写入失败不阻断主流程
      }
    }
  }

  function resolveBizType(scene) {
    if (scene === 'username' || scene === 'nickname' || scene === 'name' || scene === 'profile') {
      return bizTypeName;
    }
    return bizTypeChat;
  }

  async function callTencentTms(text, { scene = 'chat', userId = '' } = {}) {
    const bizType = resolveBizType(scene);
    const cleanedForTms = String(text || '').normalize('NFKC').replace(INVISIBLE_RE, '').trim();
    const bodyObj = {
      Content: Buffer.from(cleanedForTms, 'utf8').toString('base64'),
    };
    if (bizType) bodyObj.BizType = bizType;
    if (userId) {
      bodyObj.User = { UserId: String(userId).slice(0, 64) };
    }
    const payloadStr = JSON.stringify(bodyObj);
    const headers = buildTencentTc3Headers({
      secretId,
      secretKey,
      region,
      endpoint,
      payloadStr,
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    stats.tmsCalls++;
    try {
      const resp = await fetchImpl(`https://${endpoint}/`, {
        method: 'POST',
        headers,
        body: payloadStr,
        signal: controller.signal,
      });
      if (!resp.ok) {
        throw new Error(`TMS HTTP ${resp.status}`);
      }
      const data = await resp.json();
      const body = data && typeof data === 'object' ? data.Response : null;
      if (!body || typeof body !== 'object') {
        throw new Error('TMS empty response');
      }
      if (body.Error) {
        const code = body.Error.Code || 'UnknownError';
        const message = body.Error.Message || 'TMS API error';
        throw new Error(`TMS ${code}: ${message}`);
      }

      const suggestion = String(body.Suggestion || 'Pass');
      const label = String(body.Label || 'Normal');
      const subLabel = String(body.SubLabel || '');
      const score = Number.isFinite(Number(body.Score)) ? Number(body.Score) : 0;
      const keywords = Array.isArray(body.Keywords) ? body.Keywords : [];
      const detailResults = Array.isArray(body.DetailResults) ? body.DetailResults : [];

      // 玩家常习惯用手机号/QQ号作登录账号（username），若仅命中联系方式广告且无涉政/辱骂/色情/违法，则放行注册；
      // 但在公开昵称、签名、聊天频道中依然严格拦截广告引流。
      const hasNonContactRisk = detailResults.some(
        (d) => d && d.Suggestion && d.Suggestion !== 'Pass' && !(d.Label === 'Ad' && (!d.SubLabel || d.SubLabel === 'Contact'))
      );
      const isUsernameContactOnly =
        scene === 'username' &&
        label === 'Ad' &&
        (!subLabel || subLabel === 'Contact') &&
        !hasNonContactRisk;

      // Block 一律拦截；Review 在高风险场景（名称/世界聊天/涉政违禁）同样从严拦截
      const isStrictScene = scene === 'username' || scene === 'nickname' || scene === 'name' || scene === 'profile' || scene === 'world_chat';
      const isSevereLabel = label !== 'Normal';
      const blocked = !isUsernameContactOnly && (suggestion === 'Block' || (suggestion === 'Review' && (isStrictScene || isSevereLabel)));

      return {
        ok: !blocked,
        blocked,
        source: 'tms',
        suggestion,
        label,
        subLabel,
        score,
        keywords,
        requestId: String(body.RequestId || ''),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  function buildLogEntry({
    scene,
    userId,
    username,
    nick,
    ip,
    text,
    maskedText = '',
    action,
    reason = '',
    matchedTerms = [],
    source = 'local',
    label = '',
    subLabel = '',
    suggestion = '',
    score = 0,
    requestId = '',
    cached = false,
  }) {
    const now = Date.now();
    return {
      ts: now,
      createdAt: now,
      scene: String(scene || 'chat'),
      userId: String(userId || ''),
      username: String(username || ''),
      nick: String(nick || ''),
      ip: String(ip || ''),
      originalText: text.slice(0, 300),
      text: text.slice(0, 120),
      maskedText: maskedText ? maskedText.slice(0, 300) : '',
      action,
      reason: String(reason || label || ''),
      matchedTerms: Array.isArray(matchedTerms) ? matchedTerms : [],
      source,
      label: String(label || ''),
      subLabel: String(subLabel || ''),
      suggestion: String(suggestion || ''),
      score: Number.isFinite(Number(score)) ? Number(score) : 0,
      requestId: String(requestId || ''),
      cached: Boolean(cached),
    };
  }

  function finalizeMaskResult(localRes, { scene, userId, username, nick, ip, text, extra = null }) {
    stats.localMasked++;
    appendAuditLog(buildLogEntry({
      scene,
      userId,
      username,
      nick,
      ip,
      text,
      maskedText: localRes.text,
      action: 'mask',
      reason: 'LocalMask',
      matchedTerms: localRes.matchedTerms,
      source: 'local_mask',
      label: 'LocalMask',
      cached: Boolean(extra?.cached),
    }));
    return {
      ok: true,
      blocked: false,
      masked: true,
      text: localRes.text,
      originalText: localRes.originalText,
      matchedTerms: localRes.matchedTerms,
      source: 'local_mask',
      label: 'LocalMask',
      ...(extra && typeof extra === 'object' ? extra : {}),
    };
  }

  async function moderateText(rawText, {
    scene = 'chat',
    userId = '',
    username = '',
    nick = '',
    ip = '',
    skipCache = false,
  } = {}) {
    stats.checked++;
    const text = typeof rawText === 'string' ? rawText.trim() : '';
    if (!text) {
      return { ok: true, blocked: false, source: 'empty', label: 'Normal' };
    }

    // 第 1 层：本地毫秒级归一化校验（block 始终优先于 mask）
    const localRes = checkLocalSync(text, { scene });
    if (localRes.blocked) {
      stats.localBlocked++;
      appendAuditLog(buildLogEntry({
        scene,
        userId,
        username,
        nick,
        ip,
        text,
        action: 'block',
        reason: localRes.label,
        matchedTerms: localRes.matched ? [localRes.matched] : [],
        source: 'local',
        label: localRes.label,
        suggestion: 'Block',
      }));
      return {
        ...localRes,
        error: defaultRejectReason(scene, localRes.label),
      };
    }

    // 若未配置腾讯云 TMS 密钥，直接应用本地 mask 或放行
    if (!tmsEnabled) {
      if (localRes.masked) {
        return finalizeMaskResult(localRes, { scene, userId, username, nick, ip, text });
      }
      return { ok: true, blocked: false, source: 'local', label: 'Normal' };
    }

    // 纯 ASCII 数字或极短纯标点（如 "123" / "??"）跳过云端
    const norm = normalizeTextForModeration(text);
    if (!norm.compact || (!HAS_CJK_RE.test(norm.compact) && /^[0-9]+$/.test(norm.compact) && norm.compact.length <= 4)) {
      if (localRes.masked) {
        return finalizeMaskResult(localRes, { scene, userId, username, nick, ip, text });
      }
      return { ok: true, blocked: false, source: 'fastpass', label: 'Normal' };
    }

    const bizType = resolveBizType(scene);
    const cacheGroup = scene === 'username'
      ? 'username'
      : (scene === 'nickname' || scene === 'name' || scene === 'profile')
        ? 'name'
        : 'chat';
    const cacheKey = `${cacheGroup}:${bizType}:${norm.rawClean}`;
    // 仅当 TMS 返回完全正常（Suggestion=Pass 且 Label=Normal）时才共享跨场景 clean 缓存，
    // 保证仅针对 username 放行的纯联系方式（Label=Ad/Contact）绝不会穿透污染 nickname/chat。
    const sharedCleanKey = `clean:${bizType}:${norm.rawClean}`;

    if (!skipCache) {
      const cached = getCached(cacheKey, sharedCleanKey);
      if (cached) {
        stats.cacheHits++;
        if (cached.blocked) {
          appendAuditLog(buildLogEntry({
            scene,
            userId,
            username,
            nick,
            ip,
            text,
            action: 'block',
            reason: cached.subLabel ? `${cached.label}:${cached.subLabel}` : cached.label,
            matchedTerms: Array.isArray(cached.keywords) ? cached.keywords : [],
            source: 'tms',
            label: cached.label,
            subLabel: cached.subLabel,
            suggestion: cached.suggestion,
            score: cached.score,
            requestId: cached.requestId,
            cached: true,
          }));
          return { ...cached, cached: true, error: defaultRejectReason(scene) };
        }
        if (localRes.masked) {
          return finalizeMaskResult(localRes, { scene, userId, username, nick, ip, text, extra: { cached: true } });
        }
        return { ...cached, cached: true };
      }
    }

    let pending = inflight.get(cacheKey);
    if (!pending) {
      pending = callTencentTms(text, { scene, userId })
        .then((res) => {
          setCached(cacheKey, res, res.blocked ? CACHE_BLOCK_TTL_MS : CACHE_PASS_TTL_MS, sharedCleanKey);
          return res;
        })
        .finally(() => {
          inflight.delete(cacheKey);
        });
      inflight.set(cacheKey, pending);
    }

    try {
      const tmsRes = await pending;
      if (tmsRes.blocked) {
        stats.tmsBlocked++;
        appendAuditLog(buildLogEntry({
          scene,
          userId,
          username,
          nick,
          ip,
          text,
          action: 'block',
          reason: tmsRes.subLabel ? `${tmsRes.label}:${tmsRes.subLabel}` : tmsRes.label,
          matchedTerms: Array.isArray(tmsRes.keywords) ? tmsRes.keywords : [],
          source: 'tms',
          label: tmsRes.label,
          subLabel: tmsRes.subLabel,
          suggestion: tmsRes.suggestion,
          score: tmsRes.score,
          requestId: tmsRes.requestId,
        }));
        return {
          ...tmsRes,
          error: defaultRejectReason(scene),
        };
      }
      if (tmsRes.suggestion === 'Review') {
        appendAuditLog(buildLogEntry({
          scene,
          userId,
          username,
          nick,
          ip,
          text,
          action: 'flag',
          reason: tmsRes.subLabel ? `${tmsRes.label}:${tmsRes.subLabel}` : tmsRes.label,
          matchedTerms: Array.isArray(tmsRes.keywords) ? tmsRes.keywords : [],
          source: 'tms',
          label: tmsRes.label,
          subLabel: tmsRes.subLabel,
          suggestion: tmsRes.suggestion,
          score: tmsRes.score,
          requestId: tmsRes.requestId,
        }));
      }
      if (localRes.masked) {
        return finalizeMaskResult(localRes, { scene, userId, username, nick, ip, text });
      }
      return tmsRes;
    } catch (err) {
      stats.tmsErrors++;
      stats.lastTmsError = err?.message || String(err);
      stats.lastTmsErrorAt = Date.now();
      logger?.warn?.(`[Moderation] TMS 调用失败 (${scene}):`, stats.lastTmsError);

      // 已配置 TMS 但出现网络/配额异常：高风险入口默认 Fail-Closed，防止失守
      const strictFailClosed = !failOpen && (
        scene === 'username' ||
        scene === 'nickname' ||
        scene === 'name' ||
        scene === 'profile' ||
        scene === 'world_chat'
      );
      if (strictFailClosed) {
        return {
          ok: false,
          blocked: true,
          transientError: true,
          source: 'tms_error',
          label: 'ServiceUnavailable',
          error: '内容安全审核服务繁忙，请稍后再试',
        };
      }
      if (localRes.masked) {
        return finalizeMaskResult(localRes, { scene, userId, username, nick, ip, text, extra: { degraded: true } });
      }
      return {
        ok: true,
        blocked: false,
        degraded: true,
        source: 'tms_fallback_local',
        label: 'Normal',
      };
    }
  }

  function getRuleSummary() {
    return {
      localBlockCount: localState.cjkTerms.length + localState.asciiRegexes.length,
      localMaskCount: localState.maskCjkTerms.length + localState.maskAsciiRegexes.length,
      localAllowCount: localState.allowSet.size,
      localRegexCount: localState.customRegexes.length,
      dynamicCount: localState.dynamicWordCount,
      tmsEnabled,
      cacheSize: cache.size,
      lastReloadAt: localState.lastReloadAt,
    };
  }

  function reloadLocalWords() {
    loadLocalWords(true);
    return {
      ok: true,
      cjkTerms: localState.cjkTerms.length,
      asciiTerms: localState.asciiRegexes.length,
      customRegexes: localState.customRegexes.length,
      maskTerms: localState.maskCjkTerms.length + localState.maskAsciiRegexes.length,
      allowTerms: localState.allowSet.size,
      externalWordCount: localState.externalWordCount,
      dynamicWordCount: localState.dynamicWordCount,
      lastReloadAt: localState.lastReloadAt,
      blocklistPath,
      ...getRuleSummary(),
    };
  }

  function setDynamicWords(rows = []) {
    hasDynamicAuthority = true;
    dynamicRows = normalizeDynamicRows(rows);
    const now = Date.now();
    let mtime = localState.mtimeMs < 0 ? 0 : localState.mtimeMs;
    let lines = cachedFileLines;
    if (blocklistPath) {
      try {
        const st = fs.existsSync(blocklistPath) ? fs.statSync(blocklistPath) : null;
        const diskMtime = st ? st.mtimeMs : 0;
        if (diskMtime !== localState.mtimeMs) {
          lines = st ? fs.readFileSync(blocklistPath, 'utf8').split(/\r?\n/) : [];
          mtime = diskMtime;
        }
      } catch {
        // 保持内存已有文件行，确保 <1ms 热更新不中断
      }
    }
    localState.lastCheckMs = now;
    applyCompiledRules(lines, mtime, now);
    return {
      ok: true,
      ...getRuleSummary(),
    };
  }

  function setDynamicWordsProvider(fn) {
    dynamicWordsProvider = typeof fn === 'function' ? fn : null;
    if (dynamicWordsProvider) {
      hasDynamicAuthority = true;
      return reloadLocalWords();
    }
    return { ok: true, ...getRuleSummary() };
  }

  function syncWordsToFile(rows = [], { replaceAll = false } = {}) {
    if (!blocklistPath) {
      return { ok: false, error: 'blocklist_path_not_configured', writtenCount: 0, blocklistPath: '' };
    }
    const normalized = normalizeDynamicRows(rows);
    const managedLines = [MANAGED_FILE_BEGIN];
    let writtenCount = 0;
    for (const row of normalized) {
      if (!row.enabled) continue;
      const cleanTerm = row.term.replace(/[\r\n]+/g, ' ').trim();
      if (!cleanTerm) continue;
      let formatted = cleanTerm;
      if (row.mode === 'allow') formatted = `allow:${cleanTerm}`;
      else if (row.mode === 'mask') formatted = `mask:${cleanTerm}`;
      else if (row.mode === 'regex') formatted = `regex:${cleanTerm}`;
      else if (row.mode === 'strict') formatted = `strict:${cleanTerm}`;
      managedLines.push(formatted);
      writtenCount++;
    }
    managedLines.push(MANAGED_FILE_END);
    const managedBlock = managedLines.join('\n');

    let finalContent = '';
    if (!replaceAll && fs.existsSync(blocklistPath)) {
      const existing = fs.readFileSync(blocklistPath, 'utf8');
      const beginIdx = existing.indexOf(MANAGED_FILE_BEGIN);
      const endIdx = existing.indexOf(MANAGED_FILE_END);
      if (beginIdx !== -1 && endIdx !== -1 && endIdx >= beginIdx) {
        const before = existing.slice(0, beginIdx).replace(/\s+$/, '');
        const after = existing.slice(endIdx + MANAGED_FILE_END.length).replace(/^\s+/, '');
        const parts = [];
        if (before) parts.push(before);
        parts.push(managedBlock);
        if (after) parts.push(after);
        finalContent = `${parts.join('\n\n')}\n`;
      } else {
        const trimmedExisting = existing.replace(/\s+$/, '');
        finalContent = trimmedExisting ? `${trimmedExisting}\n\n${managedBlock}\n` : `${managedBlock}\n`;
      }
    } else {
      finalContent = `# 网上柳州 · 本地敏感词库（支持 allow: / mask: / strict: / regex:）\n${managedBlock}\n`;
    }

    fs.mkdirSync(path.dirname(blocklistPath), { recursive: true });
    const tmpPath = `${blocklistPath}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmpPath, finalContent, 'utf8');
    fs.renameSync(tmpPath, blocklistPath);

    const now = Date.now();
    let mtime = now;
    try {
      mtime = fs.statSync(blocklistPath).mtimeMs;
    } catch {}
    cachedFileLines = finalContent.split(/\r?\n/);
    localState.lastCheckMs = now;
    applyCompiledRules(cachedFileLines, mtime, now);

    return {
      ok: true,
      blocklistPath,
      writtenCount,
      updatedAt: now,
      ...getRuleSummary(),
    };
  }

  function setLogListener(fn) {
    logListener = typeof fn === 'function' ? fn : null;
  }

  function setPersistentCacheAdapter(adapter) {
    persistentCacheAdapter = adapter && typeof adapter.get === 'function' && typeof adapter.set === 'function'
      ? adapter
      : null;
  }

  function getStats() {
    return {
      ...stats,
      localRules: {
        cjkTerms: localState.cjkTerms.length,
        asciiTerms: localState.asciiRegexes.length,
        customRegexes: localState.customRegexes.length,
        maskTerms: localState.maskCjkTerms.length + localState.maskAsciiRegexes.length,
        allowTerms: localState.allowSet.size,
        externalWordCount: localState.externalWordCount,
        dynamicWordCount: localState.dynamicWordCount,
        lastReloadAt: localState.lastReloadAt,
      },
      cacheSize: cache.size,
    };
  }

  return {
    tmsEnabled,
    checkLocalSync,
    moderateText,
    reloadLocalWords,
    setDynamicWords,
    setDynamicWordsProvider,
    syncWordsToFile,
    setLogListener,
    setPersistentCacheAdapter,
    getRuleSummary,
    getStats,
    makeSafeResidentName,
  };
}
