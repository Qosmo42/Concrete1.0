import { icon, esc, button, fmt, markup, isCritical, criticalCategory } from './ui.js';
import { levelName, responsible } from './vehicles.js';
const head = (text, key, extra = '') =>
  `<div class="section-title">${icon(key)}<h2>${text}</h2><span class="grow"></span>${extra}${button('hide', 'x', '', 'class="ghost" title="收起侧栏"')}</div>`;
const block = (name, svg, html, extra = '') =>
  `<div class="segment"><div class="heading"><h3>${icon(svg)}${esc(name)}</h3><span class="grow"></span>${extra}</div>${html}</div>`;
const eventBtn = (e, body, attrs = 'class="jump"') =>
  `<button data-act="event" data-id="${esc(e.id)}" ${attrs}>${body}</button>`;
const kv = (key, value, k = '', words = []) =>
  `<div class="kv"><span>${esc(key)}</span>` +
  (k
    ? `<button class="value" data-act="addExact" title="按${esc(k)}精确筛选" data-key="${esc(k)}" data-val="${esc(value)}">${markup(value, words)}</button>`
    : `<span class="value">${markup(value, words)}</span>`) +
  `</div>`;
const metrics = (items) =>
  `<div class="stats">${items.map(([k, v]) => `<div><strong>${esc(v ?? '—')}</strong><small>${esc(k)}</small></div>`).join('')}</div>`;
function overview({ index, when, time }) {
  const { events, lines } = index;
  const stats = events.findLast((e) => e.kind === 'statistics');
  if (!stats) return head('会话概览', 'chart');
  const selected = events.filter((e) => e.meta.会话 === stats.meta.会话);
  const find = (kind) => selected.find((e) => e.kind === kind);
  const { f, begin, finish } = stats,
    show = (t) => time(t).slice(0, 8);
  const crash = find('crash'),
    exit = crash || find('quit');
  const range = Math.max(1, finish - begin + 1),
    bins = Array.from({ length: 48 }, () => []);
  for (const e of selected) {
    if (e.kind === 'statistics') continue;
    const slot = Math.min(47, Math.max(0, Math.floor(((e.t - begin) * 48) / range)));
    if (bins[slot]) bins[slot].push(e);
  }
  const max = Math.max(1, ...bins.map((b) => b.length));
  const bars = bins
    .map((bin) => {
      if (!bin.length) return '<button class="off" disabled></button>';
      const critical = bin.find(isCritical);
      const target = critical || bin[0];
      const color = critical
        ? 'critical'
        : bin.some((e) => e.bad)
          ? 'key'
          : bin.length > max / 3
            ? 'busy'
            : '';
      const hint = `${show(target.t)} · ${bin.length} 项` + (critical ? ` · 定位${critical.title}` : '');
      return eventBtn(
        target,
        '',
        `title="${esc(hint)}" aria-label="${esc(hint)}" style="height:${Math.max(6, Math.sqrt(bin.length / max) * 100)}%" class="${color}"`,
      );
    })
    .join('');
  const profiles = selected.filter((e) => e.kind === 'profile'),
    loads = selected.filter((e) => e.kind === 'load');
  const jump = (e, text) =>
    eventBtn(
      e,
      `<time>${show(e.t)}</time><span class="clip">${esc(text)}</span><span class="grow"></span>${icon('right')}`,
    );
  const overview = head('会话概览', 'chart', eventBtn(stats, '全部统计', 'class="ghost"'));
  const caption = find('start')?.text || '日志时间线';
  const summary = `<div class="segment"><div class="flex"><div class="big">${esc(f.日志覆盖)}</div><span class="grow"></span>${exit ? eventBtn(exit, esc(f.退出状态), `class="pill ${crash ? 'bad' : ''}" style="border:none;min-height:23px"`) : '<span class="subtle">未见退出标记</span>'}</div><div class="subtle">${esc(caption)}</div>
    <div class="plot" title="活动分布 · 点击定位">${bars}</div><div class="axis"><span>${show(begin)}</span><span>${show(finish)}</span></div>
    ${metrics([
      ['进入 PU', f['加入 PU']],
      ['加载', f.加载次数],
      ['截图', f.截图],
    ])}</div>`;
  const shard = selected.filter((e) => e.kind === 'pu').at(-1)?.f.Shard;
  const person = block(
    '角色与位置',
    'user',
    kv('角色', f.角色, f.角色 === '未记录' ? '' : '玩家') +
      kv('登录时间', stats.login ? show(stats.login) : '未记录') +
      kv('最近库存', f.最近库存, f.最近库存 === '未记录' ? '' : '地点') +
      (shard ? kv('分片', shard, 'Shard') : ''),
  );
  const performance = profiles.length
    ? block(
        '关卡性能',
        'health',
        profiles
          .slice(-4)
          .map(
            (e) =>
              `<div class="perf">${eventBtn(e, show(e.t), 'title="查看帧时分布"')}<span>${esc(e.f['整帧 FPS'] || '—')} FPS<b style="width:${Math.min(100, ((+e.f['整帧 FPS'] || 0) / Math.max(1, ...profiles.map((p) => +p.f['整帧 FPS'] || 0))) * 100)}%"></b></span><span>${esc(e.f.GPU耗时 || '—')}<b style="background:var(--plot-alt);width:${Math.min(100, (parseFloat(e.f.GPU耗时) || 0) * 2)}%"></b></span></div>`,
          )
          .join(''),
        '<small class="subtle">整帧 / GPU</small>',
      )
    : '';
  const jumps = block(
    '加载记录',
    'clock',
    loads.map((e) => jump(e, `${e.f.模式} · ${e.f.耗时}`)).join('') || '<small class="subtle">未记录</small>',
  );
  const hw = find('hardware');
  return (
    overview +
    summary +
    person +
    performance +
    jumps +
    (hw
      ? block(
          '运行环境',
          'cpu',
          kv('CPU', hw.f.CPU || '未记录') +
            kv('GPU', hw.f.GPU || '未记录') +
            kv('内存', hw.f.物理内存 || '未记录'),
          eventBtn(hw, '查看', 'class="ghost"'),
        )
      : '')
  );
}
function source(l, words) {
  const bad = l.badBytes.length ? `<p class="danger">异常字节位置：${l.badBytes.join('、')}</p>` : '';
  return `<div class="rawcopy"><button data-act="locate" data-n="${l.n}" title="跳至原文">L${l.n}　+${l.offset} B　↗</button>${bad}${markup(l.raw, words)}</div>`;
}
function hist(e) {
  if (!e.series) return '';
  return block(
    '帧时分布',
    'chart',
    Object.entries(e.series)
      .map(
        ([name, vals]) =>
          `<details ${name === '整帧' ? 'open' : ''}><summary>${name} · ${esc(e.f[name])}</summary>` +
          vals
            .map(
              ([k, v]) =>
                `<div class="bars"><span>${esc(k)}</span><i><b style="width:${Math.max(0, Math.min(100, v || 0))}%"></b></i><span>${v}%</span></div>`,
            )
            .join('') +
          '</details>',
      )
      .join(''),
  );
}
function damageInfo(e, words, when) {
  const f = e.f,
    who = responsible(f);
  const title = f.名称 || f.英文名 || f.载具 || '未知载具';
  const english = f.名称 && f.英文名 ? `<span class="vehicle-en">${markup(f.英文名, words)}</span>` : '';
  const top = `<div class="flex"><span class="state">${markup(f.损毁状态, words)}</span><time class="subtle">${when(e.t)}</time></div>
    <div class="ship-title"><h2>${markup(title, words)}</h2>${english}</div>
    <p class="impact">${markup(f.损毁说明, words)}</p>`;
  const level = (k, v) =>
    v
      ? `<div class="kv"><span>${k}</span><button class="value" data-act="addExact" data-key="${k}" data-val="${esc(v)}">${levelName(v)}（${esc(v)}）</button></div>`
      : '';
  const facts =
    kv('损毁原因', f.原因说明 || '未记录', f.原因说明 ? '原因' : '', words) +
    kv('责任来源', who || '未记录', who ? '责任来源' : '', words) +
    (f.载具 ? kv('型号 ID', f.载具, '载具', words) : '') +
    (f.名称匹配 ? kv('名称匹配', f.名称匹配) : '') +
    (f.实体ID ? kv('实体 ID', f.实体ID, '实体ID', words) : '') +
    (f.区域 ? kv('所在区域', f.区域, '区域', words) : '');
  const technical =
    level('前等级', f.前等级) +
    level('后等级', f.后等级) +
    ['原因', '所有者ID', '驾驶员ID', '责任人ID', '标志', '权限']
      .map((k) => (f[k] ? kv(k === '原因' ? '原因代码' : k, f[k], k, words) : ''))
      .join('') +
    kv('会话', e.meta.会话, '会话') +
    kv('行号', String(e.n), '行号');
  return {
    top,
    fields: block(
      '损毁详情',
      'list',
      facts + `<details class="raw-fields"><summary>日志字段</summary>${technical}</details>`,
    ),
  };
}
export function showDetails(el, info) {
  const { index, chosen: e, raw, words, when, time, limit, send } = info;
  el.classList.toggle('critical', raw ? !!index.sources.get(raw.n)?.some(isCritical) : isCritical(e));
  const overviewBtn = button('overview', 'chart', '', 'class="ghost" title="会话概览"');
  if (raw) {
    const links = index.sources.get(raw.n) || [];
    el.innerHTML =
      head('原始日志', 'code', overviewBtn) +
      block(
        `行 ${raw.n}`,
        'file',
        source(raw, words) +
          `<div class="actrow">${button('copyRaw', 'copy', '复制原文', `data-n="${raw.n}"`)}${links.length ? button('source', 'link', '定位事件', `data-n="${raw.n}"`) : ''}</div>`,
      ) +
      block(
        '行信息',
        'list',
        kv('时间', when(raw.t)) +
          kv('字节偏移', raw.offset) +
          kv('时间戳', raw.stamped ? '原行' : '沿用上条时间') +
          kv('事件标签', raw.tag || '无'),
      );
    return;
  }
  if (!e) {
    el.innerHTML = overview(info);
    return;
  }
  const group = index.groups.get(e.group);
  const damage = e.kind === 'destroy' ? damageInfo(e, words, when) : null;
  const intro =
    damage?.top ||
    `<div class="flex"><h2 class="event-title${e.bad ? ' danger' : ''}">${markup(e.title, words)}</h2></div><time class="subtle">${when(e.t)}</time><p class="bodycopy">${markup(e.text, words)}</p>`;
  const caption = `<div class="segment">${damage ? '' : `<div class="tagline">${e.cats.map((cat) => button('cat', '', cat, `data-cat="${esc(cat)}"${criticalCategory(cat) ? ' class="critical"' : ''}`)).join('')}</div>`}${intro}
    <div class="actrow">${button('context', 'clock', '看上下文')}${button('locate', 'code', '原文', `data-n="${e.n}"`)}${button('copyOne', 'copy', '复制')}</div></div>`;
  let extra = '';
  if (e.kind === 'shot') {
    extra = '<div id="preview">正在查找图片…</div>';
    send('image', { action: 'preview', path: e.f.路径 });
  }
  if (e.kind === 'statistics') {
    extra = block(
      '会话区间',
      'clock',
      kv('开始', when(e.begin)) +
        kv('结束', when(e.finish)) +
        kv('登录', when(e.login)) +
        e.periods
          .map(([s, t, closed], i) =>
            kv(`PU ${i + 1}`, `${time(s)} — ${time(t)}` + (closed ? '' : '（至末行）')),
          )
          .join(''),
    );
  }
  const fields = damage
    ? ''
    : Object.entries(e.f)
        .filter(([k]) => !k.endsWith('帧时'))
        .map(([k, v]) => kv(k, v, k, words))
        .join('');
  const data =
    damage?.fields ||
    block('详细字段', 'list', fields + kv('会话', e.meta.会话, '会话') + kv('行号', String(e.n), '行号'));
  const jump = (x, why = '') =>
    eventBtn(
      x,
      `<time>${time(x.t).slice(0, 8)}</time><span class="clip">${esc(x.kind === 'destroy' ? `${x.f.名称 || x.f.英文名 || x.f.载具} · ${x.f.损毁状态}` : x.title + ' · ' + x.text)}</span>${why ? `<small style="flex:none">${why}</small>` : ''}`,
      `class="jump${isCritical(x) ? ' critical' : ''}${x === e ? ' on' : ''}" title="${esc(x.text)}"`,
    );
  const stages =
    e.kind === 'load' && e.steps?.length
      ? block(
          '加载阶段 · 不累加',
          'clock',
          e.steps
            .slice(0, limit)
            .map(
              (s) =>
                `<button data-act="locate" data-n="${s.n}" class="jump" title="${esc(s.title)}"><span class="clip">${markup(s.title, words)}</span><span class="grow"></span><small style="flex:none">${esc(s.text)}</small></button>`,
            )
            .join('') + (e.steps.length > limit ? button('more', 'down', '显示更多', 'class="ghost"') : ''),
        )
      : '';
  const related =
    group.length > 1
      ? block(
          `同组记录 · ${group.length}`,
          'stack',
          group
            .slice(0, limit)
            .map((x) => jump(x))
            .join('') + (group.length > limit ? button('more', 'down', '显示更多', 'class="ghost"') : ''),
        )
      : '';
  const others = index.events
    .filter(
      (x) => x.group !== e.group && x.meta.会话 === e.meta.会话 && e.f.实体ID && x.f.实体ID === e.f.实体ID,
    )
    .sort((a, b) => Math.abs(e.t - a.t) - Math.abs(e.t - b.t));
  const entity = others.length
    ? block(
        '同一实体',
        'link',
        others
          .slice(0, 8)
          .map((x) => jump(x))
          .join(''),
      )
    : '';
  const lines = e.lines.map((n) => index.lines[n - 1]);
  if (words.length)
    lines.sort(
      (a, b) =>
        Number(words.some((w) => b.raw.toLowerCase().includes(w.toLowerCase()))) -
        Number(words.some((w) => a.raw.toLowerCase().includes(w.toLowerCase()))),
    );
  const rawBlock = block(
    `来源原文 · ${fmt(lines.length)} 行`,
    'code',
    lines
      .slice(0, limit)
      .map((l) => source(l, words))
      .join('') + (lines.length > limit ? button('more', 'down', '显示更多', 'class="ghost"') : ''),
  );
  el.innerHTML =
    head(damage ? '载具损毁' : '事件详情', damage ? 'burst' : 'file', overviewBtn) +
    caption +
    extra +
    hist(e) +
    stages +
    data +
    related +
    entity +
    rawBlock;
}
