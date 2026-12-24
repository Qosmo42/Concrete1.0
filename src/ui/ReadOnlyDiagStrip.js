/**
 * 网上柳州 · 玩家安全只读诊断条（ReadOnlyDiagStrip）
 *
 * - 严格只读，不含任何修改游戏状态、数值、传送或透视入口，生产环境对所有玩家安全开放；
 * - 按 F8 键切换显隐；点击「复制排错信息」可将坐标、FPS、延迟、画质、版本与近期报错一键复制，
 *   极大降低玩家反馈卡墙/掉帧问题时的复现成本；
 * - 100% 按需懒加载，遵循 ui-tokens.css Anime Neo-Pop 硬轮廓视觉规范。
 */

const STYLE_ID = 'lz-diag-strip-style';
const EL_ID = 'lz-readonly-diag-strip';

const CSS = `
#${EL_ID} {
  position: fixed;
  bottom: 54px;
  left: 50%;
  transform: translateX(-50%);
  z-index: var(--lz-z-topbar, 25);
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: calc(100vw - 24px);
  padding: 4px 9px;
  border-radius: var(--lz-r-md, 12px);
  background: var(--lz-white, #ffffff);
  color: var(--lz-ink, #14181f);
  border: 2px solid var(--lz-ink, #14181f);
  box-shadow: var(--lz-shadow-ink, 3px 3px 0 #14181f);
  font-family: var(--font-mono, ui-monospace, monospace);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  user-select: text;
}
#${EL_ID}[hidden] { display: none !important; }
.lzdiag-tag {
  padding: 1px 6px;
  border-radius: 5px;
  background: var(--lz-lime, #ccf73a);
  color: var(--lz-ink, #14181f);
  font-family: var(--font-display, sans-serif);
  font-weight: 900;
  font-size: 10.5px;
  letter-spacing: 0.06em;
  user-select: none;
}
.lzdiag-text {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.lzdiag-btn {
  all: unset;
  cursor: pointer;
  padding: 2px 8px;
  border-radius: 6px;
  background: var(--lz-surface-soft, #eef2f7);
  color: var(--lz-ink, #14181f);
  border: 1.5px solid var(--lz-ink, #14181f);
  font-family: var(--font-ui, sans-serif);
  font-size: 11px;
  font-weight: 800;
  white-space: nowrap;
  user-select: none;
}
.lzdiag-btn:hover { background: var(--lz-lime, #ccf73a); }
`;

function copySafe(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    return navigator.clipboard.writeText(text).then(() => true).catch(() => false);
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return Promise.resolve(ok);
  } catch {
    return Promise.resolve(false);
  }
}

export function createReadOnlyDiagStrip({ getSnapshot, hud = null }) {
  if (!document.getElementById(STYLE_ID)) {
    const st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = CSS;
    document.head.appendChild(st);
  }

  const el = document.createElement('div');
  el.id = EL_ID;
  el.hidden = true;
  el.innerHTML = `
    <span class="lzdiag-tag">DIAG</span>
    <span class="lzdiag-text" data-text>--</span>
    <button type="button" class="lzdiag-btn" data-copy>复制排错信息</button>
    <button type="button" class="lzdiag-btn" data-close title="关闭 (F8)">×</button>
  `;
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
  document.body.appendChild(el);

  const textEl = el.querySelector('[data-text]');
  let visible = false;
  let timer = null;

  function buildReport() {
    const snap = typeof getSnapshot === 'function' ? getSnapshot() : {};
    const errors = window.__LZ_ERROR_TELEMETRY_HANDLE__?.getRecentErrors?.() || [];
    return {
      schema: 'liuzhou-online-player-diag-v1',
      capturedAt: new Date().toISOString(),
      ...snap,
      recentErrors: errors.slice(-8).map((e) => ({ ts: e.ts, source: e.source, message: e.message })),
    };
  }

  function refresh() {
    if (!visible) return;
    const s = typeof getSnapshot === 'function' ? getSnapshot() : {};
    const pos = s.pos || { x: 0, y: 0, z: 0 };
    const pingText = s.online ? `${s.rttMs}ms` : '单机';
    textEl.textContent = `${s.fps ?? 0} FPS · ${pingText} · (${pos.x}, ${pos.y}, ${pos.z}) · ${s.mode || 'foot'} · ${s.quality || 'high'} · ${s.version || 'dev'}`;
  }

  function open() {
    if (visible) return true;
    visible = true;
    el.hidden = false;
    refresh();
    timer = window.setInterval(refresh, 400);
    return true;
  }

  function close() {
    if (!visible) return false;
    visible = false;
    el.hidden = true;
    if (timer !== null) {
      window.clearInterval(timer);
      timer = null;
    }
    return false;
  }

  function toggle() {
    return visible ? close() : open();
  }

  el.querySelector('[data-copy]').addEventListener('click', () => {
    const report = buildReport();
    copySafe(JSON.stringify(report, null, 2)).then((ok) => {
      hud?.toast?.(ok ? '已复制排错信息，可发给开发者快速定位问题' : '复制失败，请检查剪贴板权限', 2800);
    });
  });

  el.querySelector('[data-close]').addEventListener('click', () => close());

  function dispose() {
    close();
    el.remove();
  }

  return {
    get isOpen() { return visible; },
    open,
    close,
    toggle,
    buildReport,
    dispose,
  };
}
