import { social } from './social.js';
import { assets } from './assets.js';
import { session } from './session.js';
import { flight } from './flight.js';
import { labelVehicles, levelName } from './vehicles.js';

export const categories = {
  通用: ['基础信息', '账户相关', '统计信息'],
  地点与出行: ['区域与管辖', '量子航行', '交通与停靠'],
  日常玩法: ['合约任务', '购物交易', '奖励提示'],
  物品与资产: ['本地库存', '物品操作', '穿戴装备', '载具终端', '保险理赔', '舰船改装', '机库与货梯'],
  通知与社交: ['HUD 通知', '小队', '载具频道', '玩家关联', '医疗提示'],
  人物与载具: ['致命碰撞', '载具损毁', '角色死亡', '角色状态', '载具控制'],
  运行与诊断: ['服务器与网络', '加载性能', '硬件与渲染', '游戏崩溃', '错误与警告', '未识别'],
  其他记录: ['截图', '竞技场', '系统与调试'],
};
const utf8 = new TextDecoder('utf-8', { ignoreBOM: true });
const strict = new TextDecoder('utf-8', { fatal: true });
// 只有包含替换字符的行需要二次验证。保留绝对文件字节下标（0 基）。
function damaged(bytes, start) {
  const indices = [];
  for (let i = 0; i < bytes.length; ) {
    const a = bytes[i];
    if (a < 128) {
      i++;
      continue;
    }
    const width = a < 194 ? 0 : a < 224 ? 2 : a < 240 ? 3 : a < 245 ? 4 : 0;
    if (width && i + width <= bytes.length) {
      try {
        strict.decode(bytes.subarray(i, i + width));
        i += width;
        continue;
      } catch {
        /* 单字节标记 */
      }
    }
    indices.push(start + i++);
  }
  return indices;
}

export class LogBuffer {
  lines = [];
  rest = new Uint8Array();
  offset = 0;
  last = 0;
  push(chunk, final = false) {
    if (this.rest.length) {
      const combined = new Uint8Array(this.rest.length + chunk.length);
      combined.set(this.rest);
      combined.set(chunk, this.rest.length);
      chunk = combined;
    }
    let begin = 0;
    while (begin < chunk.length) {
      let end = chunk.indexOf(10, begin);
      if (end < 0) {
        if (!final) break;
        end = chunk.length;
      }
      const bytes = chunk.subarray(begin, end - (chunk[end - 1] === 13 ? 1 : 0));
      const raw = utf8.decode(bytes);
      const match = /^\uFEFF?<([0-9]{4}-\d\d-\d\dT[^>]+)>\s?/.exec(raw);
      const stamp = match ? Date.parse(match[1]) : NaN;
      if (Number.isFinite(stamp)) this.last = stamp;
      const s = match ? raw.slice(match[0].length) : raw.replace(/^\uFEFF/, '');
      const tags = /^(?:\[SPAM \d+\])?\[(Notice|Warning|Error|Fatal|Debug|Info|Always)\]\s*<([^>]+)>/.exec(s);
      const offset = this.offset + begin;
      this.lines.push({
        n: this.lines.length + 1,
        t: this.last,
        stamped: Number.isFinite(stamp),
        offset,
        raw,
        s,
        tag: tags?.[2] || '',
        level: tags?.[1] || '',
        badBytes: raw.includes('\uFFFD') ? damaged(bytes, offset) : [],
      });
      begin = Math.min(end + 1, chunk.length);
    }
    this.offset += begin;
    this.rest = chunk.slice(begin);
    return this.lines;
  }
}

export function span(ms) {
  if (!Number.isFinite(ms) || ms < 0) return '未记录';
  const secs = Math.floor(ms / 1000),
    h = Math.floor(secs / 3600),
    m = Math.floor(secs / 60) % 60;
  return (h ? h + ' 小时 ' : '') + (m ? m + ' 分 ' : '') + (secs % 60) + ' 秒';
}
export function stamp(t, utc = false) {
  if (!t) return '未记录';
  const d = new Date(t);
  return new Date(t - (utc ? 0 : d.getTimezoneOffset() * 60000)).toISOString().slice(0, 23).replace('T', ' ');
}
function totals(c) {
  const rows = c.events,
    pick = (k) => rows.filter((e) => e.kind === k),
    one = (k) => rows.find((e) => e.kind === k);
  const a = c.lines.find((l) => l.stamped)?.t,
    b = c.lines.at(-1).t;
  const login = one('login'),
    loads = pick('load'),
    vehicles = pick('destroy'),
    deaths = pick('death');
  const own = (v) => Boolean(v && (v === c.me || v === c.pid));
  const count = (fn) => String(rows.filter(fn).length);
  const loc = rows.filter((e) => e.cats.includes('本地库存') && e.f.地点).at(-1)?.f.地点;
  const levels = vehicles.reduce((r, e) => {
    const k = e.f.后等级 || '未知';
    r[k] = (r[k] || 0) + 1;
    return r;
  }, {});
  const f = {
    角色: c.me || '未记录',
    日志覆盖: span(a ? b - a : NaN),
    登录时长: login ? span(b - login.t) : '未记录',
    最近库存: loc || '未记录',
    加载次数: loads.length,
    '加入 PU': pick('pu').length,
    离线开局: pick('arena').length,
    击杀: c.me ? deaths.filter((e) => own(e.f.凶手) && !own(e.f.受害者)).length : '未记录',
    死亡: c.me ? deaths.filter((e) => own(e.f.受害者) && e.f.自杀 !== '是').length : '未记录',
    自杀: c.me ? deaths.filter((e) => own(e.f.受害者) && e.f.自杀 === '是').length : '未记录',
    载具损毁: vehicles.length,
    唯一载具: new Set(vehicles.map((e) => e.f.实体ID || e.f.载具 || e.n)).size,
    损毁等级:
      Object.entries(levels)
        .map(([k, v]) => `${levelName(k)} × ${v}`)
        .join(' · ') || '0 次',
    本人造成损毁: c.me ? vehicles.filter((e) => own(e.f.责任来源) || own(e.f.责任人ID)).length : '未记录',
    合约结束: pick('endmission').length,
    购物: pick('shop').length,
    管理请求: pick('inventory').length,
    物品操作: count((e) => e.cats.includes('物品操作')),
    截图: pick('shot').length,
    性能报告: pick('profile').length,
    'HUD 通知': count((e) => e.cats.includes('HUD 通知')),
    退出状态: one('crash') ? '崩溃' : one('quit')?.title || '未记录',
  };
  const periods = [];
  for (let i = 0; i < loads.length; i++) {
    const start = loads[i];
    if (!/\bPU\b|宇宙|Stanton|Persistent/i.test(`${start.title} ${start.f.模式}`)) continue;
    const end = rows.find(
      (e) => e.n > start.n && ['load', 'quit', 'crash', 'pu', 'disconnect', 'popup'].includes(e.kind),
    );
    periods.push([start.t, end?.t || b, !!end]);
  }
  f['PU 游玩'] = periods.length ? span(periods.reduce((n, [s, e]) => n + Math.max(0, e - s), 0)) : '未记录';
  const at = one('start') || rows[0];
  f.前端加载 = loads.filter((e) => e.f.模式 === '主菜单').length;
  f['PU 加载'] = loads.filter((e) => e.f.模式 === 'PU').length;
  f.加载耗时 = loads.map((e) => e.f.模式 + ' ' + e.f.耗时).join(' / ') || '未记录';
  f.分片数量 =
    new Set(
      pick('pu')
        .map((e) => e.f.Shard)
        .filter(Boolean),
    ).size || '未记录';
  f.购物成功 = pick('shop').filter((e) => e.f.结果 === '成功').length;
  f.本人造成软死亡 = c.me
    ? vehicles.filter((e) => (own(e.f.责任来源) || own(e.f.责任人ID)) && e.f.后等级 === '1').length
    : '未记录';
  f.本人造成解体 = c.me
    ? vehicles.filter((e) => (own(e.f.责任来源) || own(e.f.责任人ID)) && e.f.后等级 === '2').length
    : '未记录';
  c.add(
    c.lines.at(-1),
    'statistics',
    '统计信息',
    '会话统计',
    `${f.日志覆盖} · ${loads.length} 次加载 · ${f.截图} 张截图`,
    f,
    {
      periods,
      login: login?.t,
      begin: a,
      finish: b,
      mine: !!login,
      lines: [...new Set([at.n, login?.n, rows.at(-1).n].filter(Boolean))],
    },
  );
}

function build(lines, seq, file, names) {
  const identify =
    lines.find((l) => l.tag === 'AccountLoginCharacterStatus_Character' && /STATE_CURRENT/.test(l.s)) ||
    lines.find((l) => l.tag === 'AccountLoginCharacterStatus_Character');
  const me = identify?.s.match(/\bname\s+(\S+)/i)?.[1] || '',
    pid = identify?.s.match(/\bgeid\s+(\d+)/i)?.[1] || '';
  const events = [],
    used = new Set();
  const c = {
    lines,
    me,
    pid,
    events,
    used,
    add(l, kind, cat, title, text, f = {}, options = {}) {
      const e = {
        kind,
        cats: Array.isArray(cat) ? cat : [cat],
        title,
        text,
        f,
        lines: [l.n],
        t: l.t,
        n: l.n,
        ...options,
      };
      events.push(e);
      used.add(l.n);
      return e;
    },
    link(e, l) {
      if (e.lines.at(-1) !== l.n) e.lines.push(l.n);
      used.add(l.n);
    },
  };
  // 没有对应游戏事件的物理行仅保留在原文，不生成兜底事件，也不参与类别计数。
  for (const parse of [social, assets, session, flight]) parse(c);
  if (!events.length) return events;
  labelVehicles(events, names);
  events.sort((a, b) => a.n - b.n);
  totals(c);
  const start = events.find((e) => e.kind === 'start')?.f || {};
  const serial = new Map();
  for (const e of events) {
    e.lines = [...new Set(e.lines)].sort((a, b) => a - b);
    e.cats = [...new Set(e.cats.map((cat) => (cat === 'HUD通知' ? 'HUD 通知' : cat)))];
    const key = e.kind === 'statistics' ? `stats-${seq}` : `${e.n}-${e.kind}`;
    const num = serial.get(key) || 0;
    serial.set(key, num + 1);
    e.id = key + ':' + num;
    e.group = e.group ? `${seq}|${e.group}` : e.id;
    e.f = Object.fromEntries(
      Object.entries(e.f)
        .filter(([, v]) => v !== undefined && v !== null && v !== '')
        .map(([k, v]) => [k, String(v)]),
    );
    e.text = String(e.text || '');
    e.meta = { 会话: String(seq), 文件: file, 分支: start.分支, 构建: start.构建, 版本: start.版本 };
    if (e.mine == null) {
      e.mine =
        Object.values(e.f).some((x) => x === me || x === pid) ||
        /^(login|shot|shop|inventory|pu|claim|asop|arena|popup|quit|crash)$/.test(e.kind);
    }
  }
  return events;
}

export function analyze(lines, file = 'Game.log', names = new Map()) {
  const events = [];
  let begin = 0,
    seq = 0,
    seen = false;
  for (let i = 0; i <= lines.length; i++) {
    const mark = lines[i]?.s.startsWith('BackupNameAttachment=');
    if (i === lines.length || (mark && seen)) {
      if (i > begin) for (const e of build(lines.slice(begin, i), ++seq, file, names)) events.push(e);
      begin = i;
    }
    if (mark) seen = true;
  }
  return events.sort((a, b) => a.t - b.t || a.n - b.n);
}
