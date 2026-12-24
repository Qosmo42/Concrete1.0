import { stamp } from './engine.js';
export const fields = [
  '类别',
  '玩家',
  '载具',
  '损毁状态',
  '物品',
  '地点',
  '操作',
  '原因',
  '结果',
  '商品',
  '合约名',
  '请求编号',
  '错误码',
  'Shard',
  '行号',
  '标签',
  '原文',
];
const aliases = {
  分类: '类别',
  舰船: '载具',
  车型: '载具',
  船名: '载具',
  型号ID: '载具',
  中文名: '名称',
  损毁结果: '损毁状态',
  人物: '玩家',
  物品名: '物品',
  任务: '合约名',
  请求: '请求编号',
  日志: '原文',
  伤害: '伤害类型',
  分片: 'Shard',
  合约: '合约名',
};
const related = {
  玩家: [
    '玩家',
    '玩家ID',
    '角色',
    '队长',
    '分享人',
    '凶手',
    '受害者',
    '责任来源',
    '驾驶员ID',
    '所有者ID',
    '责任人ID',
    '邀请人',
  ],
  载具: ['载具', '名称', '英文名', '所属载具'],
  物品: ['物品', '物品类名', '商品', '零件'],
  地点: ['地点', '地点原名', '起点', '目标', '区域', '管辖方', '地点ID'],
  原因: ['原因', '原因说明'],
  标签: ['事件标签'],
};
const lower = (v) => String(v).toLowerCase();
export function parseQuery(raw) {
  const words = [],
    terms = new Map();
  for (const item of raw.trim().match(/(?:[^\s"“”]+|["“][^"”]*["”]?)+/g) || []) {
    const part = item.replace(/["“”]/g, '');
    const m = /^([\p{L}_][\p{L}\d_ ]{0,28})([:：=])(.+)$/u.exec(part);
    if (
      m &&
      !/^["“]/.test(item) &&
      m[3][0] !== ':' &&
      !m[3].startsWith('\\') &&
      !m[3].startsWith('//') &&
      (!/^[A-Za-z]/.test(m[1]) || /^(?:Shard|GPU|CPU|Vulkan|ID)$/i.test(m[1]))
    ) {
      const field = Object.hasOwn(aliases, m[1]) ? aliases[m[1]] : /^shard$/i.test(m[1]) ? 'Shard' : m[1];
      if (!terms.has(field)) terms.set(field, []);
      terms.get(field).push({
        value: lower(m[3]),
        exact: m[2] === '=' || (/^\d+$/.test(m[3]) && /(ID|编号|行号|码|数量|等级|构建|报价)$/i.test(field)),
      });
    } else if (part) words.push(lower(part));
  }
  return { words, terms };
}
export function values(e, k, lines) {
  if (k === '类别') return e.cats;
  if (e.kind === 'statistics' && ['行号', '原文', '标签'].includes(k)) return [];
  if (k === '行号') return e.lines.map(String);
  if (k === '阶段' && e.kind === 'load') return e.steps.map((s) => s.title);
  if (k === '原文') return e.lines.map((n) => lines[n - 1].raw);
  if (k === '标签') return [e.f.事件标签, ...e.lines.map((n) => lines[n - 1].tag)].filter(Boolean);
  if (k === '标题') return [e.title];
  if (k === 'ID')
    return Object.entries(e.f)
      .filter(([key]) => key.endsWith('ID'))
      .map(([, v]) => v);
  return (Object.hasOwn(related, k) ? related[k] : [k]).flatMap((key) => {
    const value = Object.hasOwn(e.f, key) ? e.f[key] : Object.hasOwn(e.meta, key) ? e.meta[key] : '';
    return value ? [value] : [];
  });
}
export function indexData(events, lines) {
  const counts = new Map(),
    groups = new Map(),
    sources = new Map(),
    keys = new Set(fields);
  for (const e of events) {
    for (const cat of e.cats) counts.set(cat, (counts.get(cat) || 0) + 1);
    if (!groups.has(e.group)) groups.set(e.group, []);
    groups.get(e.group).push(e);
    for (const n of e.lines) {
      if (!sources.has(n)) sources.set(n, []);
      sources.get(n).push(e);
    }
    for (const f of Object.keys({ ...e.f, ...e.meta })) if (f.length < 28) keys.add(f);
    e.search = lower(
      [
        e.title,
        e.text,
        e.cats.join(' '),
        ...Object.values(e.f),
        ...Object.values(e.meta),
        ...(e.steps || []).map((s) => s.title + ' ' + s.text),
        ...(e.kind === 'statistics' ? [] : e.lines.map((n) => lines[n - 1].raw)),
      ].join('\n'),
    );
    e.utc = stamp(e.t, true);
    e.local = stamp(e.t, false);
  }
  return { events, lines, counts, groups, sources, keys };
}
export function filterData(
  index,
  { q = '', cats = null, mine, bad, filters = [], from, to, utc, reverse, raw = false, context = null },
) {
  const { events, lines } = index;
  const parsed = parseQuery(context ? '' : q);
  const constraints = new Map();
  for (const { key, value, exact } of context ? [] : filters) {
    if (!constraints.has(key)) constraints.set(key, []);
    constraints.get(key).push({ value: lower(value), exact });
  }
  for (const [k, v] of parsed.terms) constraints.set(k, [...(constraints.get(k) || []), ...v]);
  const rules = [...constraints];
  // 原文的行号、标签、内容独立于游戏事件。没有事件的行同样能被精确搜索。
  const lineKeys = new Set(['行号', '原文', '标签']);
  const eventRules = raw ? rules.filter(([key]) => !lineKeys.has(key)) : rules;
  const matchFields = (e) =>
    eventRules.every(([key, terms]) => {
      const vs = values(e, key, lines).map(lower);
      return terms.some((term) => vs.some((v) => (term.exact ? v === term.value : v.includes(term.value))));
    });
  const words = parsed.words;
  const time = (t) => (!from || t >= from) && (!to || t <= to);
  function matches(e) {
    if (context) return e.t >= context.a && e.t <= context.b;
    if ((cats && !e.cats.some((k) => cats.has(k))) || (mine && !e.mine) || (bad && !e.bad) || !matchFields(e))
      return false;
    if (raw) return true;
    if (!time(e.t)) return false;
    return words.every((w) => e.search.includes(w) || (utc ? e.utc : e.local).includes(w));
  }
  const matchesList = events.filter(matches);
  if (raw) {
    const lineRules = rules.filter(([key]) => lineKeys.has(key));
    const matchLine = (l) =>
      lineRules.every(([key, terms]) => {
        const target = lower(key === '行号' ? l.n : key === '标签' ? l.tag : l.raw);
        return terms.some((x) => (x.exact ? target === x.value : target.includes(x.value)));
      });
    const allowed =
      !context && (cats || mine || bad || eventRules.length)
        ? new Set(matchesList.flatMap((e) => e.lines))
        : null;
    if (allowed && bad && !cats && !mine && !eventRules.length)
      for (const l of lines) if (/^(Warning|Error|Fatal)$/.test(l.level)) allowed.add(l.n);
    return lines.filter((l) =>
      context
        ? l.t >= context.a && l.t <= context.b
        : (!allowed || allowed.has(l.n)) &&
          matchLine(l) &&
          time(l.t) &&
          words.every((w) => lower(l.raw).includes(w) || stamp(l.t, utc).includes(w)),
    );
  }
  if (reverse) matchesList.sort((a, b) => b.t - a.t || a.n - b.n);
  return matchesList;
}

function describe(all) {
  const first = all[0],
    count = all.length;
  if (first.summary) return first.summary;
  if (first.kind === 'shot') return `${all.at(-1).t - first.t} 毫秒内保存 ${count} 张`;
  if (first.kind === 'inventory') {
    if (first.label === '物品整理')
      return [...new Set(all.map((e) => e.f.操作))]
        .map((k) => `${k} ${all.filter((x) => x.f.操作 === k).length} 次`)
        .join(' · ');
    const names = [...new Set(all.map((e) => e.f.物品 || e.f.地点).filter(Boolean))];
    return [
      ...names.slice(0, 2),
      names.length > 2 ? '等' : '',
      all.every((e) => e.f.结果 === '成功')
        ? '全部成功'
        : `${all.filter((e) => e.f.结果 === '成功').length} 项成功`,
    ]
      .filter(Boolean)
      .join(' · ');
  }
  if (first.kind === 'platform') return `${first.f.平台} · ${all.at(-1).f.平台状态}`;
  return [...new Set(all.map((e) => e.title))].join(' → ') + ' · ' + first.text;
}
export function project(index, hits, mode, open, collapsed, auto) {
  if (mode === 'raw') return hits.map((l) => ({ type: 'raw', l }));
  const buckets = new Map(),
    rows = [];
  for (const e of hits) {
    if (!buckets.has(e.group)) buckets.set(e.group, []);
    buckets.get(e.group).push(e);
  }
  const detail = (e, child = false) => {
    rows.push({ type: 'event', e, child });
    if (open.has('steps:' + e.id) && e.steps?.length)
      for (const step of e.steps) rows.push({ type: 'step', e, step });
  };
  if (mode === 'detail') {
    for (const e of hits) detail(e);
    return rows;
  }
  for (const [key, items] of buckets) {
    const all = index.groups.get(key);
    if (all.length === 1) {
      detail(items[0]);
      continue;
    }
    const first = all[0],
      e = items[0];
    const expanded = auto ? !collapsed.has(key) : open.has(key);
    rows.push({
      type: 'group',
      e,
      all,
      items,
      expanded,
      title: first.label || first.title,
      count:
        items.length === all.length
          ? `${all.length} ${first.unit || '条'}`
          : `命中 ${items.length} / ${all.length}`,
      text: describe(all),
    });
    if (expanded) for (const item of items) detail(item, true);
  }
  return rows;
}

// 分享模式只允许结构化白名单。未知文本、昵称、路径、绝对时间及 ID 不进入输出。
export function serialize(items, raw, ext, masked, utc) {
  const start = items[0]?.t || 0;
  const records = items.map((e) => {
    if (masked) {
      const safe = {
        相对秒数: Math.round((e.t - start) / 100) / 10,
        类别: e.cats.join(' / '),
        事件: /^[\u3400-\u9fff ·]+$/.test(e.title) ? e.title : e.kind,
      };
      if (
        e.kind === 'destroy' &&
        ['直接解体', '载具瘫痪', '瘫痪后解体', '载具解体', '载具损毁'].includes(e.f.损毁状态)
      )
        safe.损毁状态 = e.f.损毁状态;
      for (const k of [
        '数量',
        '目标数量',
        '报价',
        '整帧 FPS',
        'GPU耗时',
        '后等级',
        '前等级',
        '耗时',
        '结果',
        '错误码',
      ]) {
        const v = e.f[k];
        if (
          v &&
          /^(?:[\d.]{1,8}(?: (?:秒|分|ms|FPS))?(?: [\d.]+ 秒)?|成功|失败|完成|已完成|已申请|等待中|待回执)$/.test(
            v,
          )
        )
          safe[k] = v;
      }
      return safe;
    }
    if (raw) return { 行号: e.n, 字节偏移: e.offset, 原文: e.raw };
    return {
      时间: utc ? e.utc + ' UTC' : e.local,
      类别: e.cats.join(' / '),
      事件: e.title,
      内容: e.text,
      字段: e.f,
      来源行: e.lines.join(','),
    };
  });
  if (ext === 'json') return JSON.stringify(records, null, 2);
  const render = (x) => (typeof x === 'object' ? JSON.stringify(x) : String(x ?? ''));
  if (ext === 'csv') {
    const cell = (x) =>
      '"' +
      render(x)
        .replace(/^(?=\s*[=+@-])/g, "'")
        .replaceAll('"', '""') +
      '"';
    const keys = [...new Set(records.flatMap((r) => Object.keys(r)))];
    return [keys, ...records.map((r) => keys.map((k) => r[k]))]
      .map((r) => r.map(cell).join(','))
      .join('\r\n');
  }
  return records
    .map((r) =>
      raw && !masked
        ? r.原文
        : masked
          ? Object.entries(r)
              .map(([k, v]) => k + '：' + v)
              .join('  ')
          : `${r.时间}  ${r.事件}  ${r.内容}  [${r.来源行}]`,
    )
    .join('\r\n');
}
