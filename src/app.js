import { categories, stamp, span } from './engine.js';
import { parseQuery, indexData, filterData, project, values, serialize } from './query.js';
import { icon, catIcons, esc, markup, button, fileName, short, fmt, isCritical } from './ui.js';
import { showDetails } from './details.js';
import { responsible } from './vehicles.js';

const $ = (s) => document.querySelector(s),
  $$ = (s) => [...document.querySelectorAll(s)];
for (const i of $$('i[data-i]')) i.outerHTML = icon(i.dataset.i);
const q = $('#q'),
  list = $('#list'),
  inspector = $('#inspector'),
  menu = $('#menu'),
  narrow = matchMedia('(max-width:875px)');
const bridge = window.chrome.webview,
  worker = new Worker('./worker.js', { type: 'module' });
const send = (cmd, extra = {}) => bridge.postMessage({ cmd, ...extra });
const allCats = Object.values(categories).flat();
const glyph = new Map(allCats.map((k, i) => [k, catIcons[i]]));
const colors = [
  'tone-neutral',
  'tone-blue',
  'tone-violet',
  'tone-sand',
  'tone-iris',
  'tone-sky',
  'tone-neutral',
  'tone-iris',
];
const tones = new Map(Object.values(categories).flatMap((cats, i) => cats.map((k) => [k, colors[i]])));
const state = {
  mode: 'summary',
  q: '',
  mine: false,
  bad: false,
  cats: null,
  filters: [],
  from: null,
  to: null,
  utc: false,
  reverse: false,
  context: null,
};
const file = { path: '', mode: '', generation: 0, live: false, active: '', paths: [], archives: [], size: 0 };
const modes = { current: '当前日志', archive: '历史归档', snapshot: '外部快照' };
let index = indexData([], []),
  hits = [],
  rows = [],
  words = [],
  chosen = null,
  rawN = 0,
  selectedGroup = false,
  focusIndex = -1,
  prevPage = null;
let open = new Set(),
  collapsed = new Set(),
  unseen = new Set(),
  pending = false,
  followTail = true,
  loading = true;
let unit = 48,
  toastId,
  frame,
  searchTimer,
  detailsLimit = 8;
const when = (t) => stamp(t, state.utc),
  isRaw = () => state.mode === 'raw';
const time = (t) => (t ? when(t).slice(11) : '—');
const sel = () => (isRaw() ? index.lines[rawN - 1] : chosen);
function notify(text, error = false) {
  const box = $('#toast');
  box.className = error ? 'danger' : '';
  box.textContent = text;
  box.hidden = false;
  clearTimeout(toastId);
  toastId = setTimeout(() => (box.hidden = true), error ? 6800 : 2200);
}
function labelFile() {
  const path = file.path,
    source = file.active,
    name = fileName(path);
  $('#branch').title = (source || '选择游戏目录') + ' · 管理安装路径';
  $('#branch').innerHTML =
    `<b>${esc(fileName(source) || '游戏目录')}</b><small>${esc(short(source?.slice(0, -fileName(source).length - 1), 30))}</small>${icon('down')}`;
  $('#file').title = path || '选择日志';
  $('#file').innerHTML =
    icon(file.mode === 'archive' ? 'clock' : 'file') +
    `<em>${modes[file.mode] || '日志文件'}</em><b>${esc(name)}</b>` +
    icon('down');
  $('#live').setAttribute('aria-checked', file.live);
  $('#live').disabled = !path;
  $('#status').className = file.live ? 'live' : '';
  $('#status').textContent = loading ? '正在读取' : file.live ? '正在监听' : modes[file.mode] || '未打开';
  $('#size').textContent = index.lines.length
    ? `${fmt(index.lines.length)} 行  ·  ${(file.size / 1048576).toFixed(2)} MB  ·  ${state.utc ? 'UTC' : '本地时间'}`
    : '';
}
function resetFilters() {
  Object.assign(state, {
    q: '',
    cats: null,
    filters: [],
    mine: false,
    bad: false,
    from: null,
    to: null,
    context: null,
  });
  q.value = '';
  prevPage = null;
  collapsed.clear();
}
bridge.addEventListener('message', ({ data: m }) => {
  switch (m.type) {
    case 'branches':
      Object.assign(file, { paths: m.paths, active: m.active, archives: [] });
      labelFile();
      break;
    case 'archives':
      file.archives = m.files;
      if (menu.open && menu.dataset.name === 'files') fileChoices();
      break;
    case 'file': {
      worker.postMessage({ type: 'names', entries: m.names });
      const same = file.path === m.path && file.mode === m.mode;
      if (!same) {
        clearTimeout(searchTimer);
        state.mode = 'summary';
        resetFilters();
        open.clear();
        chosen = null;
        rawN = 0;
        followTail = true;
        list.scrollTop = 0;
        inspector.hidden = narrow.matches;
      }
      unseen.clear();
      Object.assign(file, { path: m.path, generation: m.generation, mode: m.mode, live: m.live, size: 0 });
      loading = true;
      pending = true;
      labelFile();
      if (!same) {
        index = indexData([], []);
        inspector.scrollTop = 0;
        $('#side').scrollTop = 0;
        render();
      }
      break;
    }
    case 'bytes':
      if (m.generation === file.generation)
        worker.postMessage({ ...m, live: file.live, file: fileName(file.path) });
      break;
    case 'follow':
      file.live = m.live;
      labelFile();
      if (file.live) notify('已开始跟随');
      break;
    case 'notices':
      popup(
        'notices',
        title(`SC 日志分析器 · v${m.version}`) +
          '<p class="subtle">项目许可与第三方声明</p><pre class="rawcopy" tabindex="0"></pre>',
        680,
      );
      menu.querySelector('pre').textContent = m.text;
      break;
    case 'notice':
      notify(m.text);
      break;
    case 'error':
      notify(m.text, true);
      break;
    case 'unavailable':
    case 'empty': {
      if (loading || !index.lines.length) {
        index = indexData([], []);
        chosen = null;
        loading = false;
        render();
        empty(m.text);
      }
      $('#status').textContent = m.text;
      break;
    }
    case 'preview':
      if (chosen?.f.路径 === m.relative && $('#preview')) {
        $('#preview').innerHTML = m.preview
          ? `<img src="data:image/jpeg;base64,${m.preview}" alt="截图预览"><div class="actrow">${button('openImage', 'eye', '打开图片')}${button('openFolder', 'folder', '定位文件')}</div>`
          : '截图目录中未找到该图片';
      }
      break;
  }
});
worker.onerror = (e) => {
  notify(e.message || '解析模块加载失败', true);
};
worker.onmessage = ({ data: m }) => {
  if (m.generation !== file.generation) return;
  if (m.error) {
    empty('无法解析此文件');
    notify(m.error, true);
    return;
  }
  const old = index,
    anchor = currentAnchor(),
    insTop = inspector.scrollTop;
  const append = !m.reset,
    rotated = m.reset && !pending && old.lines.length;
  if (rotated) {
    chosen = null;
    prevPage = null;
    rawN = 0;
    state.context = null;
    open.clear();
    unseen.clear();
    notify('日志已轮转');
  }
  const lines = append ? old.lines.concat(m.lines) : m.lines;
  index = indexData(m.events, lines);
  loading = false;
  pending = false;
  file.size = m.size;
  if (chosen) chosen = index.events.find((e) => e.id === chosen.id) || null;
  rawN = Math.min(rawN, lines.length);
  labelFile();
  render();
  if (append && file.live && !state.context && !prevPage) {
    if (
      followTail &&
      (isRaw() || index.events.some((e) => e.kind !== 'statistics' && e.n > old.lines.length))
    )
      toTail();
    else {
      if (isRaw())
        for (const l of hits) {
          if (l.n > old.lines.length) unseen.add(l.n);
        }
      else {
        const existing = new Set(old.events.map((e) => e.id));
        for (const e of hits) if (!existing.has(e.id) && e.kind !== 'statistics') unseen.add(e.group);
      }
      restoreAnchor(anchor);
      unread();
    }
  } else if (!rotated) restoreAnchor(anchor);
  inspector.scrollTop = insTop;
};
function empty(text) {
  const none = $('#empty');
  none.hidden = false;
  none.innerHTML =
    icon('search') +
    `<p>${esc(text)}</p>` +
    (index.events.length
      ? button('clear', 'refresh', '清除条件')
      : loading
        ? ''
        : button('browse', 'folder', '打开日志文件'));
}
function unread() {
  const el = $('#unread');
  el.hidden = !unseen.size;
  el.innerHTML = icon(state.reverse ? 'up' : 'down') + `新增 ${unseen.size} 条`;
}
function toTail() {
  followTail = true;
  list.scrollTop = state.reverse ? 0 : list.scrollHeight;
  unseen.clear();
  unread();
}
function detectTail() {
  followTail = state.reverse
    ? list.scrollTop < 12
    : list.scrollHeight - list.clientHeight - list.scrollTop < 15;
  if (followTail) {
    unseen.clear();
    unread();
  }
}
list.addEventListener('wheel', () => requestAnimationFrame(detectTail));
list.addEventListener('pointerdown', () => {
  followTail = false;
});
list.addEventListener('pointerup', (e) => {
  if (e.target === list) detectTail();
});
function currentAnchor() {
  const row = rows[Math.floor(list.scrollTop / unit)];
  return row ? { n: row.l?.n || row.e?.n, id: row.e?.id, dy: list.scrollTop % unit } : null;
}
function restoreAnchor(a) {
  if (!a) return;
  const i = findRow(a.id, a.n);
  if (i >= 0) list.scrollTop = i * unit + a.dy;
}
function findRow(id, n) {
  let i = rows.findIndex((r) =>
    r.l ? r.l.n === n : r.type === 'event' && (r.e.id === id || (!id && r.e.lines.includes(n))),
  );
  if (i < 0)
    i = rows.findIndex(
      (r) => r.type === 'group' && r.items.some((x) => x.id === id || (!id && x.lines.includes(n))),
    );
  return i;
}
function showRow(i, center = true) {
  if (i < 0) return;
  const y = i * unit;
  if (center || list.scrollTop > y || list.scrollTop + list.clientHeight < y + unit)
    list.scrollTop = Math.max(0, y - (list.clientHeight - unit) * 0.45);
  draw();
}
function sidebar() {
  const side = $('#side'),
    scroll = side.scrollTop;
  const allBtn = button('all', 'grid', '全部事件', `class="cat ${state.cats === null ? 'on' : ''}"`).replace(
    '</button>',
    `<small>${fmt(index.events.length)}</small></button>`,
  );
  const fast = `<div class="fast">${button('mine', 'user', '与我有关', `title="仅与我有关" class="${state.mine ? 'on' : ''}"`)}${button('bad', 'warning', '仅异常', `class="${state.bad ? 'on' : ''}"`)}</div>`;
  const cats = Object.entries(categories)
    .map(
      ([name, names]) =>
        `<div class="catgroup">${name}</div>` +
        names
          .map((cat) => {
            const count = index.counts.get(cat) || 0,
              on = state.cats?.has(cat);
            return `<button class="cat${on ? ' on' : ''}${count ? '' : ' zero'}" aria-pressed="${!!on}" data-act="cat" data-cat="${cat}">${icon(glyph.get(cat))}${cat}<small>${fmt(count)}</small></button>`;
          })
          .join(''),
    )
    .join('');
  side.innerHTML =
    `<div class="cattop flex"><h3>事件分类</h3><span class="grow"></span>${button('none', '', '清空', 'class="ghost"')}</div>` +
    allBtn +
    fast +
    cats;
  side.scrollTop = scroll;
  if (menu.open && menu.dataset.name === 'categories') {
    const top = menu.scrollTop;
    menu.innerHTML =
      title('事件分类 · 多选') +
      `<div class="flex">${allBtn}${button('none', '', '清空')}</div>` +
      fast +
      `<div class="menuCats">${cats}</div>`;
    menu.scrollTop = top;
  }
  $('#chooseCats span').textContent = state.cats ? `${state.cats.size} 类` : '全部类别';
}
const chip = (act, text, attr = '') =>
  `<button data-act="${act}" ${attr} title="${esc(text)}">${esc(short(text, 36))}${icon('x')}</button>`;
function chips() {
  const arr = [];
  if (prevPage) arr.push(button('return', 'back', state.context ? '返回筛选' : '返回事件'));
  if (state.context)
    arr.push(`<span class="nowrap">上下文　${time(state.context.a)} — ${time(state.context.b)}</span>`);
  else if (!prevPage) {
    if (state.mine) arr.push(chip('mine', '仅与我有关'));
    if (state.bad) arr.push(chip('bad', '仅异常'));
    if (state.cats?.size === 0) arr.push(chip('all', '未选类别'));
    if (state.cats) for (const cat of state.cats) arr.push(chip('cat', cat, `data-cat="${cat}"`));
    state.filters.forEach(({ key, value, exact }, i) =>
      arr.push(chip('removeFilter', key + (exact ? ' = ' : ' : ') + value, `data-idx="${i}"`)),
    );
    if (state.from || state.to)
      arr.push(
        chip(
          'removeDates',
          `${state.from ? when(state.from) : '起始'} → ${state.to ? when(state.to) : '末尾'}`,
        ),
      );
    if (arr.length) arr.push(button('clear', '', '清除全部', 'class="clear"'));
  }
  $('#chips').innerHTML = arr.join('');
  $('#chips').hidden = !arr.length;
  $('#filter').classList.toggle('on', !!(state.filters.length || state.from || state.to));
}
function render(keepSide = false) {
  const parsed = parseQuery(state.context ? '' : state.q);
  words = [
    ...new Set([
      ...parsed.words,
      ...[...parsed.terms.values()].flat().map((x) => x.value),
      ...state.filters.map((x) => x.value),
    ]),
  ].filter(Boolean);
  hits = filterData(index, { ...state, raw: isRaw() });
  focusIndex = hits.indexOf(sel());
  if (focusIndex < 0 && !state.context) {
    if (isRaw()) rawN = 0;
    else chosen = null;
  }
  if (!keepSide) sidebar();
  chips();
  for (const b of $$('.tabs button')) b.setAttribute('aria-selected', b.dataset.act === state.mode);
  $('#sort').disabled = isRaw();
  $('#sort').innerHTML =
    icon(state.reverse && !isRaw() ? 'desc' : 'asc') +
    (isRaw() ? '文件顺序' : state.reverse ? '最新优先' : '时间升序');
  $('#zone').innerHTML = icon('clock') + (state.utc ? 'UTC' : '本地时间');
  $('#match').innerHTML =
    `匹配 <strong>${fmt(hits.length)}</strong> ` +
    (isRaw() ? '行' : `条事件 · ${fmt(new Set(hits.map((e) => e.group)).size)} 组`);
  const a = index.lines[0]?.t,
    b = index.lines.at(-1)?.t;
  $('#range').textContent = a
    ? `${when(a).slice(0, 19)} — ${when(b).slice(when(a).slice(0, 10) === when(b).slice(0, 10) ? 11 : 5, 19)}`
    : '';
  $('#empty').hidden = !!hits.length;
  if (!hits.length) {
    empty(loading ? '正在解析日志…' : index.lines.length ? '没有匹配的记录' : '暂无日志记录');
    if (
      !isRaw() &&
      !loading &&
      index.lines.length &&
      !state.cats &&
      !state.mine &&
      !state.bad &&
      !state.filters.length
    ) {
      const matches = filterData(index, { ...state, raw: true });
      if (matches.length)
        $('#empty').innerHTML =
          icon('search') +
          `<p>没有匹配的游戏事件</p>` +
          button('raw', 'code', `查看原始日志 · ${fmt(matches.length)} 行`);
    }
  }
  q.closest('label').classList.toggle('searching', !!state.q);
  rebuild();
  details();
  unread();
}
function rebuild() {
  rows = project(
    index,
    hits,
    state.mode,
    open,
    collapsed,
    !!(state.q || state.filters.length || state.from || state.to || state.context),
  );
  unit = isRaw() ? 28 : parseInt(getComputedStyle(document.documentElement).getPropertyValue('--row'));
  $('#spacer').style.height = rows.length * unit + 'px';
  draw();
}
const typeIcons = {
  quit: 'end',
  crash: 'warning',
  load: 'clock',
  profile: 'chart',
  start: 'launch',
  popup: 'warning',
  hardware: 'cpu',
  pu: 'server',
  disconnect: 'radio',
  inventoryzone: 'pin',
  actor: 'health',
  channel: 'radio',
};
const typeColors = {
  start: 'tone-blue',
  login: 'tone-iris',
  load: 'tone-neutral',
  pu: 'tone-sky',
  hardware: 'tone-neutral',
  profile: 'tone-blue',
  quit: 'tone-neutral',
  shot: 'tone-violet',
};
function damageRow(e) {
  const f = e.f,
    name = f.名称 || f.英文名 || f.载具?.replaceAll('_', ' ') || '未知载具';
  const english = f.名称 && f.英文名 ? f.英文名 : '';
  const who = responsible(f);
  const source = !who ? '未记录' : /^AIModule_/i.test(who) ? '自动控制模块' : who;
  const secondary = english || (f.载具 !== name ? f.载具 : '');
  const id = f.实体ID;
  return `<span class="body damage-body" title="${esc(e.text)}">
    <span class="vehicle" title="${esc([name, english, f.载具].filter(Boolean).join('\n'))}">
      <span class="zh clip">${markup(name, words)}</span>${secondary ? `<span class="en clip">${markup(secondary, words)}</span>` : ''}
    </span>
    <span class="damage-note"><span class="clip cause">${markup(f.原因说明 || '原因未记录', words)}</span>
      <span class="clip source" title="${esc(who || '未记录')}">来源　${markup(source, words)}</span>
    </span>
    ${id ? `<span class="vehicle-serial" title="实体 ID：${esc(id)}"><span class="clip">${markup(id, words)}</span></span>` : ''}
  </span>`;
}
function rowHtml(r, i) {
  if (r.l) {
    const l = r.l;
    return `<div role="listitem" class="rawline${index.sources.get(l.n)?.some(isCritical) ? ' critical' : ''}${l.n === rawN ? ' selected' : ''}${l.badBytes.length ? ' issue' : ''}" data-index="${i}"><button title="字节 ${l.offset}" ${index.sources.has(l.n) ? 'data-act="source"' : 'class="plain-number" tabindex="-1"'} data-n="${l.n}">${l.n}</button><code>${markup(l.raw, words)}</code></div>`;
  }
  const { e, step } = r,
    isGroup = r.type === 'group';
  const cat = e.cats.find((k) => k !== 'HUD 通知' && k !== '玩家关联') || e.cats[0];
  const selected =
    chosen &&
    (isGroup
      ? chosen.group === e.group && (selectedGroup || !r.expanded)
      : chosen === e && !step && (!selectedGroup || state.mode === 'detail'));
  const expand = isGroup || (!step && e.steps?.length),
    active = isGroup ? r.expanded : open.has('steps:' + e.id);
  const damage = !isGroup && !step && e.kind === 'destroy';
  const critical = isCritical(e);
  const tone =
    critical || e.kind === 'crash'
      ? 'red'
      : e.bad && !isGroup
        ? 'warm'
        : typeColors[e.kind] || tones.get(cat) || 'tone-neutral';
  let txt = step?.text ?? r.text ?? e.text;
  const title = damage
    ? e.f.损毁状态
    : step && e.kind === 'load'
      ? '加载阶段'
      : (step?.title ?? r.title ?? e.title);
  const more =
    !step &&
    !isGroup &&
    (e.kind === 'shop' ||
      (e.kind === 'inventory' && e.f.操作 !== '查询') ||
      e.kind === 'route' ||
      txt.length > 49);
  if (step && e.kind === 'load') txt = step.title + ' · ' + txt;
  const t = time(step ? index.lines[step.n - 1].t : e.t);
  return `<div role="listitem" class="row${critical ? ' critical' : ''} ${damage ? 'damage' : ''}${selected ? ' selected' : ''}${r.child || step ? ' sub' : ''}${e.bad && !isGroup ? ' issue' : ''}" data-index="${i}" data-line="${e.n}" style="--tone:var(--${tone})">
    ${expand ? button('fold', active ? 'down' : 'right', '', `class="fold" title="${active ? '收起' : '展开'}" aria-expanded="${!!active}"`) : '<span></span>'}
    <time title="${esc(when(e.t))}">${t.slice(0, 8)}<small>${t.slice(8)}</small></time>
    <span class="node" title="${esc(e.cats.join(' / '))}">${r.child || step ? '' : icon(typeIcons[e.kind] || glyph.get(cat))}</span>
    <b title="${esc(damage ? e.f.损毁说明 : title)}">${markup(title, words)}</b>${damage ? damageRow(e) : `<span class="body ${more ? 'two' : ''}" title="${esc(txt)}">${markup(txt, words)}${more && e.kind === 'inventory' ? `<small>请求 #${esc(e.f.请求编号)}　${esc(e.f.地点 || e.f.物品类名)}</small>` : ''}</span>`}
    ${isGroup ? `<span class="count ${r.all.length !== r.items.length ? 'hit' : ''}">${r.count}</span>` : ''}</div>`;
}
function draw() {
  const begin = Math.max(0, Math.floor(list.scrollTop / unit) - 6),
    end = Math.min(rows.length, begin + Math.ceil(list.clientHeight / unit) + 14);
  const host = $('#rows');
  host.style.transform = `translateY(${begin * unit}px)`;
  host.innerHTML = rows
    .slice(begin, end)
    .map((r, i) => rowHtml(r, begin + i))
    .join('');
  $('#counter').textContent = (focusIndex < 0 ? '' : `${focusIndex + 1} / `) + fmt(hits.length);
}
list.addEventListener('scroll', () => {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(draw);
});
new ResizeObserver(() => {
  const anchor = currentAnchor();
  rebuild();
  restoreAnchor(anchor);
}).observe(list);
narrow.addEventListener('change', () => {
  inspector.hidden = narrow.matches && !sel();
});
inspector.hidden = narrow.matches;
function details() {
  if (inspector.hidden) return;
  showDetails(inspector, {
    index,
    chosen: isRaw() ? null : chosen,
    raw: isRaw() ? sel() : null,
    selectedGroup,
    words,
    when,
    time,
    limit: detailsLimit,
    send,
  });
}
function select(e, group = false, scroll = true) {
  if (!e) return;
  if (isRaw()) rawN = e.n;
  else chosen = e;
  selectedGroup = group;
  focusIndex = hits.indexOf(e);
  detailsLimit = 8;
  inspector.hidden = false;
  inspector.scrollTop = 0;
  details();
  if (scroll) showRow(findRow(e.id, e.n), false);
  draw();
}
function jumpItem(e) {
  if (!e) return;
  if (state.mode === 'summary' && index.groups.get(e.group).length > 1) {
    if (!state.q && !state.filters.length && !state.from && !state.to && !state.context) open.add(e.group);
    collapsed.delete(e.group);
    rebuild();
  }
  select(e, false, false);
  showRow(findRow(e.id, e.n));
}
function next(dir) {
  if (hits.length)
    jumpItem(
      hits[
        focusIndex < 0 ? (dir === 1 ? 0 : hits.length - 1) : (focusIndex + dir + hits.length) % hits.length
      ],
    );
}
function filterChanged() {
  collapsed.clear();
  list.scrollTop = 0;
  unseen.clear();
  followTail = false;
  chosen = null;
  rawN = 0;
  if (narrow.matches) inspector.hidden = true;
  inspector.scrollTop = 0;
  render();
}
function changeMode(mode) {
  if (q.value !== state.q && !state.context) search();
  if (mode === state.mode) return;
  if (prevPage && !state.context && mode !== 'raw') {
    back();
    if (mode !== state.mode) changeMode(mode);
    return;
  }
  const anchor = currentAnchor();
  if (isRaw() && rawN) chosen = index.sources.get(rawN)?.[0] || null;
  if (mode === 'raw' && chosen) rawN = chosen.n;
  state.mode = mode;
  selectedGroup = false;
  render();
  restoreAnchor(anchor);
  if (sel()) showRow(findRow(sel().id, sel().n), false);
}
function remember() {
  if (!prevPage)
    prevPage = {
      state: { ...state },
      anchor: currentAnchor(),
      chosen,
      rawN,
      selectedGroup,
      hidden: inspector.hidden,
      scroll: inspector.scrollTop,
      open,
      collapsed,
    };
  open = new Set(open);
  collapsed = new Set();
}
function back() {
  if (!prevPage) return;
  const p = prevPage;
  prevPage = null;
  Object.assign(state, p.state);
  q.value = state.q;
  chosen = index.events.find((e) => e.id === p.chosen?.id) || null;
  rawN = p.rawN;
  selectedGroup = p.selectedGroup;
  open = p.open;
  collapsed = p.collapsed;
  inspector.hidden = p.hidden;
  render();
  restoreAnchor(p.anchor);
  inspector.scrollTop = p.scroll;
}
function jumpLine(n) {
  if (!index.lines[n - 1]) return notify('行号超出文件范围');
  remember();
  Object.assign(state, {
    mode: 'raw',
    q: '',
    cats: null,
    from: null,
    to: null,
    mine: false,
    bad: false,
    filters: [],
    context: null,
  });
  q.value = '';
  rawN = n;
  render();
  select(index.lines[n - 1], false, false);
  showRow(n - 1);
}
function context(e) {
  if (!e) return;
  remember();
  state.context = { a: e.t - 120000, b: e.t + 30000 };
  state.mode = 'detail';
  q.value = '';
  state.q = '';
  state.filters = [];
  chosen = e;
  selectedGroup = false;
  render();
  showRow(findRow(e.id, e.n));
}
function gotoEvent(e) {
  if (!e) return;
  if (isRaw() || !hits.includes(e)) context(e);
  else jumpItem(e);
}

// 原生 dialog 提供键盘焦点与 Esc。筛选草稿只在应用时生效。
const title = (t) =>
  `<nav><h2>${esc(t)}</h2><span class="grow"></span>${button('close', 'x', '', 'class="ghost" title="关闭"')}</nav>`;
function popup(name, html, width = 410) {
  menu.dataset.name = name;
  menu.style.width = width + 'px';
  menu.innerHTML = html;
  menu.showModal();
  menu.scrollTop = 0;
  menu.querySelector('[autofocus]')?.focus();
}
function fileChoices() {
  const find = $('#historyQ');
  if (!find) return;
  const term = find.value.toLowerCase();
  const names = file.archives.filter((a) => (a.date + ' ' + fileName(a.path)).toLowerCase().includes(term));
  $('#historyCount').textContent = `历史归档 · ${names.length}`;
  $('#archives').innerHTML =
    names
      .map(
        (a) =>
          `<button data-act="archive" data-path="${esc(a.path)}" class="${a.path === file.path && file.mode === 'archive' ? 'on' : ''}" title="${esc(a.path)}">${icon('file')}<small style="flex:none">${a.date}</small><span>${esc(fileName(a.path))}</span></button>`,
      )
      .join('') || '<p class="instructions">没有匹配的归档</p>';
}
function chooseFile() {
  popup(
    'files',
    title('选择日志') +
      button(
        'current',
        'radio',
        '当前日志　Game.log',
        `class="menuItem ${file.mode === 'current' ? 'on' : ''}" ${file.active ? '' : 'disabled'}`,
      ) +
      button('browse', 'folder', '打开外部快照…', 'class="menuItem"') +
      `<label class="field" id="historyCount" for="historyQ">历史归档</label><input id="historyQ" autofocus placeholder="按日期、时间或构建号查找" type="search"><div class="options" id="archives" style="max-height:48vh"></div>`,
    565,
  );
  fileChoices();
}
function branches() {
  popup(
    'branches',
    title('游戏安装路径') +
      file.paths
        .map((p) =>
          button(
            'branch',
            'folder',
            short(p, 55),
            `class="menuItem ${p === file.active ? 'on' : ''}" data-path="${esc(p)}" title="${esc(p)}"`,
          ),
        )
        .join('') +
      button('folder', 'plus', '选择游戏目录…', 'class="menuItem"'),
    510,
  );
}
let draft = [];
const dateValue = (t) => (t ? when(t).replace(' ', 'T') : '');
function fieldEditor() {
  draft = state.filters.slice();
  popup(
    'filters',
    title('筛选') +
      `<div class="flex"><button data-act="draftMine" class="${state.mine ? 'on' : ''}">${icon('user')}仅与我有关</button><button data-act="draftBad" class="${state.bad ? 'on' : ''}">${icon('warning')}仅异常</button></div>
    <div class="timelineDates"><label><span class="field">开始时间 · ${state.utc ? 'UTC' : '本地'}</span><input id="from" type="datetime-local" step="0.001" value="${dateValue(state.from)}"></label><label><span class="field">结束时间 · 含毫秒</span><input id="to" type="datetime-local" step="0.001" value="${dateValue(state.to)}"></label></div>
    <div class="rowActions">${button('last5', '', '最后 5 分钟')}${button('last30', '', '最后 30 分钟')}${button('allTime', '', '不限时间')}</div>
    <div class="field">字段条件 · 同字段满足其一，不同字段同时满足</div><div class="flex"><select id="fieldKey" style="width:125px">${[...index.keys].map((k) => `<option>${esc(k)}</option>`).join('')}</select><select id="op" style="width:85px"><option value="has">包含</option><option value="is">等于</option></select><input type="search" id="fieldValue" placeholder="输入或在下方选值" autofocus style="flex:1">${button('addField', 'plus', '', 'title="添加条件"')}</div>
    <div id="options" class="options" style="max-height:140px"></div><div class="chosen"></div><p class="danger" id="problem"></p>
    <div class="rowActions">${button('clear', '', '重置')}<span class="grow"></span>${button('close', '', '取消')}${button('apply', '', '应用筛选', 'class="accent"')}</div>`,
    530,
  );
  $('#fieldKey').value = '玩家';
  options();
}
function options() {
  const k = $('#fieldKey').value,
    keyword = $('#fieldValue').value.toLowerCase();
  const opts = new Map(),
    vehicleLabels = new Map();
  if (!['原文', '行号'].includes(k))
    for (const e of index.events) {
      if (k === '载具' && e.f.载具) {
        const v = e.f.载具;
        const label = [e.f.名称, e.f.英文名].filter(Boolean).join(' / ');
        if (![v, label].some((s) => s.toLowerCase().includes(keyword))) continue;
        if (label) vehicleLabels.set(v, label);
        opts.set(v, (opts.get(v) || 0) + 1);
        continue;
      }
      for (const v of new Set(values(e, k, index.lines)))
        if (v && v.toLowerCase().includes(keyword)) opts.set(v, (opts.get(v) || 0) + 1);
    }
  $('#options').innerHTML = [...opts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 250)
    .map(
      ([val, n]) =>
        `<button data-act="pick" data-val="${esc(val)}" title="${esc(val)}" class="${draft.some((f) => f.key === k && f.value === val) ? 'on' : ''}"><span class="clip">${esc(vehicleLabels.get(val) || val)}</span><span class="grow"></span><small>${n}</small></button>`,
    )
    .join('');
  $('.chosen').innerHTML = draft
    .map((d, i) => chip('removeDraft', d.key + (d.exact ? ' = ' : ' : ') + d.value, `data-idx="${i}"`))
    .join('');
}
function addField(choice) {
  const key = $('#fieldKey').value,
    value = choice || $('#fieldValue').value.trim();
  if (!value) return;
  const exact = !!choice || $('#op').value === 'is';
  const pos = draft.findIndex((x) => x.key === key && x.value === value && x.exact === exact);
  if (pos < 0) draft.push({ key, value, exact });
  else if (choice) draft.splice(pos, 1);
  $('#fieldValue').value = '';
  options();
}
function apply() {
  const parse = (id) => ($(id).value ? Date.parse($(id).value + (state.utc ? 'Z' : '')) : null);
  const from = parse('#from'),
    to = parse('#to');
  if (!$('#from').validity.valid || !$('#to').validity.valid || (from && to && from > to)) {
    $('#problem').textContent = '请检查起止日期和时间';
    return;
  }
  addField();
  const next = {
    from,
    to,
    filters: draft,
    mine: !!menu.querySelector('[data-act=draftMine].on'),
    bad: !!menu.querySelector('[data-act=draftBad].on'),
  };
  menu.close();
  Object.assign(state, next);
  filterChanged();
}
function changeCat(cat) {
  const cats = new Set(state.cats || []);
  if (cats.has(cat)) cats.delete(cat);
  else cats.add(cat);
  state.cats = cats.size ? cats : null;
  filterChanged();
}
function openOutput(save) {
  if (!hits.length) return notify('当前没有可输出的记录');
  const row = sel(),
    group = !isRaw() && row ? index.groups.get(row.group) : null;
  popup(
    save ? 'export' : 'copyMenu',
    title(save ? '导出' : '复制') +
      `<label class="field" for="scope">范围</label><select id="scope">
    ${row ? `<option value="one">当前${isRaw() ? '行' : '事件'}</option>` : ''}
    ${group?.length > 1 ? `<option value="group" ${selectedGroup ? 'selected' : ''}>完整分组 · ${group.length} 条</option>` : ''}
    <option value="hits" ${save ? 'selected' : ''}>当前筛选结果 · ${hits.length} ${isRaw() ? '行' : '条事件'}</option></select>
    ${save ? '<label class="field" for="format">格式</label><select id="format"><option value="txt">文本 · TXT</option><option value="csv">表格 · CSV</option><option value="json">结构化记录 · JSON</option></select>' : ''}
    ${!isRaw() ? '<label class="field"><input id="mask" type="checkbox"> 分享摘要 · 隐藏身份、原文与具体时间</label>' : '<p class="instructions">原始行可能含有私人信息。</p>'}
    <div class="rowActions">${button('close', '', '取消')}${button('output', save ? 'export' : 'copy', save ? '选择保存位置' : '复制到剪贴板', 'class="accent"')}</div>`,
  );
}
function output() {
  const save = menu.dataset.name === 'export',
    scope = $('#scope').value,
    ext = $('#format')?.value || 'txt';
  let items = scope === 'one' ? [sel()] : scope === 'group' ? index.groups.get(sel()?.group) : hits;
  if (scope === 'group' && state.reverse && items) items = [...items].sort((a, b) => b.t - a.t || a.n - b.n);
  const masked = $('#mask')?.checked;
  menu.close();
  if (!items?.[0]) return notify('所选记录已变化，请重新选择');
  send(save ? 'save' : 'copy', { ext, text: serialize(items, isRaw(), ext, masked, state.utc) });
}
function askLine() {
  if (!index.lines.length) return notify('尚未打开日志');
  popup(
    'goto',
    title('跳至原文行') +
      `<input type="number" id="line" min="1" max="${index.lines.length}" placeholder="1 — ${index.lines.length}" autofocus><div class="rowActions">${button('go', '', '跳转', 'class="accent"')}</div>`,
    300,
  );
}
function closeDetail() {
  if (sel() && !narrow.matches) {
    chosen = null;
    selectedGroup = false;
    rawN = 0;
    details();
    draw();
  } else inspector.hidden = true;
}
function handle(act, btn) {
  const d = btn.dataset,
    n = Number(d.n),
    idx = Number(d.idx);
  if (
    prevPage &&
    ['mine', 'bad', 'cat', 'none', 'all', 'filters', 'categories', 'addExact', 'clear'].includes(act)
  )
    back();
  switch (act) {
    case 'notices':
      send('notices');
      break;
    case 'summary':
    case 'detail':
    case 'raw':
      changeMode(act);
      break;
    case 'branches':
      branches();
      break;
    case 'files':
      chooseFile();
      break;
    case 'archive':
    case 'branch':
    case 'current':
    case 'folder':
    case 'browse':
    case 'follow':
    case 'refresh':
      menu.close();
      send(act, { path: d.path });
      break;
    case 'zone':
      state.utc = !state.utc;
      labelFile();
      render();
      break;
    case 'sort':
      state.reverse = !state.reverse;
      render();
      list.scrollTop = 0;
      followTail = state.reverse;
      break;
    case 'mine':
    case 'bad':
      state[act] = !state[act];
      filterChanged();
      break;
    case 'cat':
      changeCat(d.cat);
      break;
    case 'all':
    case 'none':
      state.cats = act === 'all' ? null : new Set();
      filterChanged();
      break;
    case 'clear':
      menu.close();
      resetFilters();
      filterChanged();
      break;
    case 'categories':
      popup('categories', '', 570);
      sidebar();
      break;
    case 'filters':
      fieldEditor();
      break;
    case 'removeFilter':
      state.filters.splice(idx, 1);
      filterChanged();
      break;
    case 'removeDates':
      state.from = null;
      state.to = null;
      filterChanged();
      break;
    case 'draftMine':
    case 'draftBad':
      btn.classList.toggle('on');
      break;
    case 'allTime':
      $('#from').value = $('#to').value = '';
      break;
    case 'last5':
    case 'last30': {
      const end = index.lines.at(-1)?.t;
      if (end) {
        $('#to').value = dateValue(end);
        $('#from').value = dateValue(end - (act === 'last5' ? 5 : 30) * 60000);
      }
      break;
    }
    case 'removeDraft':
      draft.splice(idx, 1);
      options();
      break;
    case 'apply':
      apply();
      break;
    case 'pick':
      addField(d.val);
      break;
    case 'addField':
      addField();
      $('#fieldValue').focus();
      break;
    case 'addExact': {
      if (isRaw()) state.mode = 'summary';
      const key = ['角色', '队长', '分享人', '邀请人', '受害者', '凶手', '责任来源'].includes(d.key)
        ? '玩家'
        : d.key;
      if (!state.filters.some((v) => v.key === key && v.value === d.val))
        state.filters.push({ key, value: d.val, exact: true });
      filterChanged();
      break;
    }
    case 'next':
    case 'prev':
      next(act === 'next' ? 1 : -1);
      break;
    case 'inspector':
      inspector.hidden = !inspector.hidden;
      if (!inspector.hidden) details();
      break;
    case 'close':
      menu.close();
      break;
    case 'closeDetail':
      closeDetail();
      break;
    case 'overview':
      chosen = null;
      rawN = 0;
      selectedGroup = false;
      details();
      draw();
      break;
    case 'hide':
      inspector.hidden = true;
      break;
    case 'event':
      gotoEvent(index.events.find((e) => e.id === d.id));
      break;
    case 'source': {
      const e = index.sources.get(n)?.[0];
      if (e) {
        if (prevPage) back();
        if (isRaw()) changeMode('summary');
        gotoEvent(e);
      } else notify('此行没有对应事件');
      break;
    }
    case 'goto':
      askLine();
      break;
    case 'go': {
      const v = Number($('#line').value);
      if (!index.lines[v - 1]) {
        $('#line').setCustomValidity('请输入有效行号');
        $('#line').reportValidity();
        break;
      }
      menu.close();
      jumpLine(v);
      break;
    }
    case 'locate':
      jumpLine(n);
      break;
    case 'more': {
      const top = inspector.scrollTop;
      detailsLimit += 50;
      details();
      inspector.scrollTop = top;
      break;
    }
    case 'return':
      back();
      break;
    case 'context':
      context(isRaw() ? index.sources.get(rawN)?.[0] : chosen);
      break;
    case 'latest':
      toTail();
      break;
    case 'copyMenu':
    case 'export':
      openOutput(act === 'export');
      break;
    case 'copyOne':
      if (sel()) send('copy', { text: serialize([sel()], isRaw(), 'txt', false, state.utc) });
      break;
    case 'copyRaw':
      send('copy', { text: index.lines[n - 1].raw });
      break;
    case 'output':
      output();
      break;
    case 'openImage':
    case 'openFolder':
      send('image', { path: chosen.f.路径, action: act === 'openImage' ? 'open' : 'folder' });
      break;
    case 'fold': {
      const r = rows[+btn.closest('[data-index]').dataset.index];
      const key = r.type === 'group' ? r.e.group : 'steps:' + r.e.id;
      const searching = state.q || state.filters.length || state.from || state.to || state.context;
      if (r.type === 'group' && searching) {
        if (r.expanded) collapsed.add(key);
        else collapsed.delete(key);
      } else if (open.has(key)) open.delete(key);
      else open.add(key);
      rebuild();
      break;
    }
  }
}
document.addEventListener('click', (ev) => {
  const btn = ev.target.closest('[data-act]');
  if (btn) {
    if (ev.target.closest('label.searchbox')) ev.preventDefault();
    handle(btn.dataset.act, btn);
    return;
  }
  if (ev.target === menu) {
    const r = menu.getBoundingClientRect();
    if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom)
      menu.close();
    return;
  }
  const el = ev.target.closest('[data-index]');
  if (!el || getSelection()?.toString()) return;
  const row = rows[Number(el.dataset.index)];
  if (row.step) {
    jumpLine(row.step.n);
    return;
  }
  select(row.l || row.e, row.type === 'group', false);
});
function search() {
  clearTimeout(searchTimer);
  const v = q.value;
  if (prevPage && state.context) {
    back();
    q.value = v;
  }
  state.q = v;
  filterChanged();
}
q.oninput = () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(search, 85);
};
menu.oninput = (e) => {
  if (e.target.id === 'historyQ') fileChoices();
  if (e.target.id === 'fieldValue') options();
  if (e.target.id === 'line') e.target.setCustomValidity('');
};
menu.onchange = (e) => {
  if (e.target.id === 'fieldKey') {
    $('#fieldValue').value = '';
    options();
  }
};
document.addEventListener('keydown', (ev) => {
  if (ev.isComposing) return;
  const k = ev.key.toLowerCase();
  if (menu.open) {
    if (k === 'escape') {
      menu.close();
      ev.preventDefault();
      return;
    }
    if (k === 'enter' && ev.target.tagName === 'INPUT') {
      ev.preventDefault();
      const name = menu.dataset.name;
      if (name === 'goto') handle('go', menu);
      else if (name === 'filters') apply();
      else if (name === 'files') $('#archives button')?.click();
    }
    return;
  }
  if (ev.ctrlKey && k === 'f') {
    q.focus();
    q.select();
  } else if (ev.ctrlKey && k === 'g') askLine();
  else if (ev.ctrlKey && k === 'o') send('browse');
  else if (ev.ctrlKey && k === 'c' && sel() && !getSelection().toString() && ev.target !== q)
    handle('copyOne', list);
  else if (k === 'f1') send('notices');
  else if (k === 'f5') send('refresh');
  else if (k === 'f3' || (k === 'enter' && ev.target === q)) {
    if (q.value !== state.q) search();
    next(ev.shiftKey ? -1 : 1);
  } else if (k === 'escape') {
    if (prevPage) back();
    else if (!inspector.hidden && (sel() || narrow.matches)) closeDetail();
    else if (q.value) {
      q.value = '';
      search();
    } else if (!inspector.hidden) inspector.hidden = true;
    else q.blur();
  } else if (ev.target !== q && (k === 'arrowdown' || k === 'arrowup')) next(k === 'arrowdown' ? 1 : -1);
  else if (k === 'end' && ev.target !== q) toTail();
  else if (['pageup', 'pagedown', 'home'].includes(k) && ev.target !== q) {
    followTail = false;
    requestAnimationFrame(detectTail);
    return;
  } else return;
  ev.preventDefault();
});
for (const name of ['dragover', 'drop', 'dragleave'])
  window.addEventListener(name, (ev) => {
    ev.preventDefault();
    $('#drop').hidden = name !== 'dragover';
    if (name === 'drop' && ev.dataTransfer.files.length) {
      menu.close();
      bridge.postMessageWithAdditionalObjects({ cmd: 'drop' }, [ev.dataTransfer.files[0]]);
    }
  });
render();
send('ready');
