// 只使用社区文件中的整车型号，不把同名的装甲、涂装或 _short 简称当作车名。
export function parseVehicleNames(entries) {
  const names = new Map();
  for (const line of entries) {
    const match = /^\s*vehicle_Name([\w-]+)(?:,[^=]*)?\s*=\s*(.+)$/i.exec(line);
    if (!match || /_short$/i.test(match[1])) continue;
    const key = match[1].toLowerCase();
    const parts = match[2]
      .split(/(?:\\r)?\\n|[\r\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!parts.length || parts[0].startsWith('@')) continue;
    const zh = parts.find((s) => /\p{Script=Han}/u.test(s));
    const en = parts.find((s) => s !== zh && /[A-Za-z]/.test(s));
    if ((zh || en) && (!names.has(key) || (zh && en))) names.set(key, { zh, en });
  }
  return names;
}

// 日志类名与本地化键不同的已知型号。特殊改型没有独立词条时只标出基础型号，
// 不根据 Stealth / Exec 等内部后缀推断它是哪一个销售或兑换版本。
const aliases = new Map([
  ['anvl_c8r_pisces', 'anvl_c8r_pisces_rescue'],
  ['anvl_c8x_pisces', 'anvl_c8x_pisces_expedition'],
  ['argo_mpuv_1t', 'argo_mpuv_tractor'],
  ['rsi_ursa', 'rsi_ursa_rover'],
]);

export function vehicleName(id, names) {
  if (!id) return {};
  const key = id.toLowerCase();
  const get = (k) => names.get(k) || names.get(aliases.get(k));
  const exact = get(key);
  if (exact) return exact;
  const base = key.replace(/_\d+$/, '');
  if (get(base)) return get(base);
  const family = base
    .replace(/(?:_gs)?(?:_pu)?_ai(?:_|$).*/, '')
    .replace(/_(?:exec_)?(?:stealth|military)$/, '');
  const result = get(family);
  return result ? { ...result, base: true } : {};
}

// 0 不是满血，1 是失能（soft death），2 是解体。未见的枚举原样留在技术字段。
export function damageState(from, to) {
  if (from === '0' && to === '1') return ['载具瘫痪', '载具已失去行动能力，但主体结构仍在，俗称“软死亡”。'];
  if (from === '0' && to === '2') return ['直接解体', '载具被直接摧毁，结构已解体。'];
  if (from === '1' && to === '2') return ['瘫痪后解体', '载具先失去行动能力，随后彻底解体。'];
  if (to === '1') return ['载具瘫痪', '载具失去行动能力，尚未解体。'];
  if (to === '2') return ['载具解体', '载具已彻底解体。'];
  return ['载具损毁', to ? '日志记录了尚未识别的损毁等级。' : '日志未记录具体损毁等级。'];
}

export function levelName(level) {
  return { 0: '未瘫痪', 1: '已瘫痪', 2: '已解体' }[level] || '未知状态';
}

export function responsible(f) {
  const who = f.责任来源;
  if (!who || /^(?:0+|none|unknown|<unknown>|null|invalid|-1)$/i.test(who)) return '';
  return who;
}

export function labelVehicles(events, names) {
  for (const e of events) {
    const f = e.f;
    if (!f.载具 && e.kind !== 'destroy') continue;
    const { zh, en, base } = vehicleName(f.载具, names);
    if (zh) f.名称 = zh;
    if (en) f.英文名 = en;
    if (base) f.名称匹配 = '基础型号';
    const label = [zh, en].filter(Boolean).join(' / ') || f.载具?.replace(/_/g, ' ') || '未知载具';
    if (e.kind === 'destroy') {
      const who = responsible(f);
      e.text = [label, f.损毁状态, f.原因说明, who && `来源：${who}`].filter(Boolean).join(' · ');
    } else if (zh || en) {
      if (e.kind === 'control') e.text = label;
      if (e.kind === 'arrive') e.text = [label, f.归属].filter(Boolean).join(' · ');
      if (e.kind === 'fatal') e.text = [label, f.区域, f.撞击实体].filter(Boolean).join(' · ');
      if (e.kind === 'route' && !f.起点 && !f.目标ID && !f.目标 && !f.燃料估算) e.text = label;
      if (e.kind === 'channel') e.text = e.text.replace(f.载具, () => label);
    }
  }
}
