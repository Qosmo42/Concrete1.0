// 这里只标记显示优先级，损毁和死亡不等于程序报错，不影响「仅异常」。
export const isCritical = (event) => ['destroy', 'death', 'fatal'].includes(event?.kind);
export const criticalCategory = (cat) => ['载具损毁', '角色死亡', '致命碰撞'].includes(cat);

const glyphs = {
  sun: 'M16.3 12a4.3 4.3 0 11-8.6 0 4.3 4.3 0 018.6 0M12 2v2M12 20v2M2 12h2M20 12h2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42',
  moon: 'M20.8 14.3A9 9 0 019.7 3.2 9 9 0 1020.8 14.3Z',
  down: 'M6 9l6 6 6-6',
  up: 'M6 15l6-6 6 6',
  right: 'M9 6l6 6-6 6',
  back: 'M20 12H4m7-7-7 7 7 7',
  x: 'M6 6l12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14',
  check: 'M4 12l5 5L20 6',
  file: 'M14 3H5v18h14V8l-5-5v5h5M9 12h6m-6 4h6',
  folder: 'M3 6V4h6l3 3h9v3H6L3 20V6m0 14h16l3-10',
  refresh: 'M20 10a8 8 0 10-1 7m1-13v6h-6',
  search: 'M17 10a7 7 0 11-14 0 7 7 0 0114 0m-2 5 6 6',
  sliders: 'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10M7 4h4v4H7zM13 10h4v4h-4zM7 16h4v4H7z',
  asc: 'M6 20V4m-4 4 4-4 4 4m3-2h3m-3 6h5m-5 6h8',
  desc: 'M6 4v16m-4-4 4 4 4-4m3-10h8m-8 6h5m-5 6h3',
  copy: 'M8 8h12v13H8zM4 16V3h11',
  export: 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  stack: 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5',
  code: 'M7 7l-5 5 5 5m10-10 5 5-5 5M14 3l-4 18',
  clock: 'M21 12a9 9 0 11-18 0 9 9 0 0118 0M12 6v6l4 2',
  panel: 'M3 4h18v16H3zM15 4v16',
  launch: 'M14 4l7-1-1 7-8 8-6-6zM6 12l-4-1 4-4 5-1m1 12 1 4 4-4 1-5M7 17l-4 4m12-12h.1',
  user: 'M16 8a4 4 0 11-8 0 4 4 0 018 0M4 21v-2c0-7 16-7 16 0v2',
  chart: 'M4 19v-7m5 7V5m6 14V9m5 10V3',
  pin: 'M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 0114 0M14 10a2 2 0 11-4 0 2 2 0 014 0',
  nav: 'M3 11l18-8-8 18-2-8z',
  train: 'M5 17V7q0-4 4-4h6q4 0 4 4v10H5zm0-6h14m-7-8v8M7 21l3-4m7 4-3-4M9 14h.1M15 14h.1',
  task: 'M9 5H5v16h14V5h-4M9 3h6v4H9zM8 13l3 3 5-5',
  bag: 'M5 8h14l2 13H3zM9 10V6a3 3 0 016 0v4',
  star: 'M12 2l3 7 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1z',
  box: 'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M8 5l9 5',
  move: 'M3 8h17m-5-5 5 5-5 5m6 3H4m5 5-5-5 3-3',
  shirt: 'M8 3a4 4 0 008 0l6 4-3 5-2-1v10H7V11l-2 1-3-5z',
  ship: 'M2 18l10-16 10 16-10-4zM9 20l3-2 3 2',
  shield: 'M12 2l8 3v7c0 5-8 10-8 10S4 17 4 12V5zM8 11l3 3 5-5',
  tool: 'M20 5l-5 4-2-2 4-5a6 6 0 00-7 8L3 17a3 3 0 004 4l7-7a6 6 0 006-9',
  hangar: 'M3 20V8l9-5 9 5v12M7 20V10h10v10M7 13h10m-10 3h10',
  bell: 'M5 15V9a7 7 0 0114 0v6l2 2H3zm5 5h4',
  people: 'M13 8a4 4 0 11-8 0 4 4 0 018 0M2 20c0-7 14-7 14 0m1-15c5 0 5 6 0 6m1 4q4 0 4 5',
  radio: 'M10 12a2 2 0 104 0 2 2 0 10-4 0M7 7q-5 5 0 10m10-10q5 5 0 10M4 4q-7 8 0 16M20 4q7 8 0 16',
  health: 'M2 12h5l3-9 4 18 3-9h5',
  warning: 'M12 3 2 20h20zM12 9v5m0 3h.1',
  burst: 'M10 3l4 5 7-2-3 7 4 5-7-1-4 5-1-6-8-1 6-5z',
  target: 'M20 12a8 8 0 11-16 0 8 8 0 0116 0M12 2v5m0 10v5M2 12h5m10 0h5',
  server: 'M3 4h18v6H3zM3 14h18v6H3zM7 7h.1M7 17h.1',
  cpu: 'M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
  camera: 'M2 7h5l2-3h6l2 3h5v13H2zM16 13a4 4 0 11-8 0 4 4 0 018 0',
  end: 'M12 2v10M7 6a8.5 8.5 0 1010 0',
  link: 'M10 8l4-4a4 4 0 016 6l-4 4M8 10l-4 4a4 4 0 006 6l4-4M9 15l6-6',
  eye: 'M2 12q10-15 20 0-10 15-20 0M15 12a3 3 0 11-6 0 3 3 0 016 0',
};
export function icon(key) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${glyphs[key] || glyphs.file}"/></svg>`;
}
export const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
export const fmt = (n) => n.toLocaleString('en-US');
export const catIcons =
  'launch user chart pin nav train task bag star box move shirt ship shield tool hangar bell people radio link health warning burst target health ship server chart cpu warning warning code camera target code'.split(
    ' ',
  );
export function markup(text, words) {
  if (!words.length) return esc(text);
  const keys = words
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const re = new RegExp('(' + keys.join('|') + ')', 'ig');
  return String(text)
    .split(re)
    .map((part, i) => (i % 2 ? `<mark>${esc(part)}</mark>` : esc(part)))
    .join('');
}
export function fileName(path) {
  return path?.split(/[\\/]/).pop() || '';
}
export function short(path, len = 29) {
  return path?.length > len
    ? `${path.slice(0, Math.floor(len * 0.38))}…${path.slice(-Math.ceil(len * 0.62))}`
    : path;
}
export const button = (act, svg, text = '', attrs = '') =>
  `<button data-act="${act}" ${attrs}>${svg ? icon(svg) : ''}${esc(text)}</button>`;
