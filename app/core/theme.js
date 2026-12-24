// 主题：light / dark / auto。auto 跟随 Windows 的浅色/深色设置。
// 启动时先把解析后的主题写到 <html data-theme>，CSS 再按这个属性切换整套颜色。
const MODES = ['light', 'dark', 'auto'];
const CACHE_KEY = 'yantu.theme.resolved';
const MODE_KEY = 'yantu.theme.mode';

let currentMode = 'light';
let mediaBound = false;

export function normalizeTheme(value) {
  return MODES.includes(value) ? value : 'light';
}

function systemDark() {
  try {
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  } catch (e) {
    return false;
  }
}

function resolvedOf(mode) {
  if (mode === 'auto') return systemDark() ? 'dark' : 'light';
  return mode === 'dark' ? 'dark' : 'light';
}

function bindSystemWatcher() {
  if (mediaBound || !window.matchMedia) return;
  mediaBound = true;
  try {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => { if (currentMode === 'auto') applyTheme('auto'); };
    if (typeof mq.addEventListener === 'function') mq.addEventListener('change', onChange);
    else if (typeof mq.addListener === 'function') mq.addListener(onChange);
  } catch (e) { /* 忽略：跟随系统失败就停在当前主题 */ }
}

/** 应用主题：mode 是设置里的原值，界面实际用解析后的 light/dark */
export function applyTheme(value) {
  const mode = normalizeTheme(value);
  const resolved = resolvedOf(mode);
  currentMode = mode;
  document.documentElement.dataset.theme = resolved;
  document.documentElement.style.colorScheme = resolved;
  try { localStorage.setItem(CACHE_KEY, resolved); } catch (e) { /* 忽略 */ }
  try { localStorage.setItem(MODE_KEY, mode); } catch (e) { /* 忽略 */ }
  // 通知主进程换窗口底色：深色主题下最小化恢复才不会白闪一下
  try { if (window.ff && typeof window.ff.setTheme === 'function') window.ff.setTheme(resolved); } catch (e) { /* 忽略 */ }
  bindSystemWatcher();
  return resolved;
}

export function currentTheme() {
  return { mode: currentMode, resolved: document.documentElement.dataset.theme || 'light' };
}
