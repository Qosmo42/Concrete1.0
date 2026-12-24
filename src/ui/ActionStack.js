// 桌面底栏由不同界面分别管理。仅在这些界面换行、收起或恢复时更新占用空间，避免每帧读布局。
export function observeActions(elements) {
  if (typeof ResizeObserver === 'undefined') return () => {};
  const vars = new Map();
  const css = document.body.style;
  for (const [key, element] of Object.entries(elements)) {
    if (element) vars.set(element, '--lz-row-' + key);
  }
  const observer = new ResizeObserver((entries) => {
    for (const entry of entries) {
      const key = vars.get(entry.target);
      const h = entry.borderBoxSize?.[0]?.blockSize ?? entry.target.offsetHeight;
      const value = Math.ceil(h) + 'px';
      if (key && css.getPropertyValue(key) !== value) css.setProperty(key, value);
    }
  });
  for (const el of vars.keys()) observer.observe(el);
  return () => {
    observer.disconnect();
    for (const key of vars.values()) css.removeProperty(key);
  };
}

export const ACTION_STACK = `
body:not(.lz-touch-active){
  --lz-left:14px;
  --lz-right:14px;
  --lz-free:calc(100vw - var(--lz-left) - var(--lz-right));
  --lz-center:calc(var(--lz-left) + var(--lz-free) / 2);
  --lz-after-keys:max(66px, calc(32px + var(--lz-row-keys,34px)));
  --lz-after-tip:var(--lz-after-keys);
  --lz-after-ride:var(--lz-after-tip);
}
body:not(.lz-touch-active)[data-hud-tip="1"]{
  --lz-after-tip:calc(var(--lz-after-keys) + var(--lz-row-tip,46px) + 11px);
}
body:not(.lz-touch-active)[data-mp-ridebar="1"]{
  --lz-after-ride:calc(var(--lz-after-tip) + var(--lz-row-ride,44px) + 11px);
}
body:not(.lz-touch-active)[data-vehicle-keys="1"]{
  --lz-right:334px;
}
body:not(.lz-touch-active)[data-mp-chat-open="1"]{
  --lz-left:min(378px,calc(32vw + 36px));
}
body:not(.lz-touch-active) #lz-mp-hud .lz-mp-chat-wrap{
  width:min(340px,32vw);
  bottom:max(84px,var(--lz-after-keys));
}
/* 好友操作区在多人靠近时变为两行，给指南保留独立滚动区。 */
body:not(.lz-touch-active) #lz-day1-card .d1-panel{
  box-sizing:border-box;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;
  max-height:max(60px,calc(100vh - 162px - var(--lz-after-ride) - var(--lz-row-nearby,0px)));
}
body:not(.lz-touch-active) #lz-day1-card .d1-head{position:sticky;top:0;z-index:1}
body:not(.lz-touch-active) #hud-keys,
body:not(.lz-touch-active) #interact-tip,
body:not(.lz-touch-active) #lz-mp-hud .lz-mp-ride-bar,
body:not(.lz-touch-active) #lz-mp-hud .lz-mp-nearby{
  width:max-content;max-width:var(--lz-free);box-sizing:border-box;
  left:var(--lz-center);
}
body:not(.lz-touch-active) #interact-tip{bottom:var(--lz-after-keys)}
body:not(.lz-touch-active) #lz-mp-hud .lz-mp-ride-bar{
  bottom:var(--lz-after-tip);transition:none;
}
body:not(.lz-touch-active) #lz-mp-hud .lz-mp-nearby{
  bottom:var(--lz-after-ride);transition:none;
}
/* 较宽的窗口能让驾驶键居中，靠近窄屏时沿仪表左缘收拢。 */
@media(min-width:1060px){
  body:not(.lz-touch-active)[data-vehicle-keys="1"]:not([data-mp-chat-open="1"]){
    --lz-left:clamp(14px,100vw - 1090px,334px);
  }
}
@media(max-width:1060px){
  body:not(.lz-touch-active)[data-vehicle-keys="1"]{--lz-right:245px}
  body:not(.lz-touch-active) #speedometer .spd-chips{
    max-width:208px;flex-wrap:wrap;justify-content:flex-end;gap:5px;
  }
}
@media(max-width:850px){
  body:not(.lz-touch-active) #hud-keys{gap:6px;padding-inline:8px;border-radius:12px}
  body:not(.lz-touch-active) #hud-keys .ctrl-item{font-size:10.5px;gap:3px}
  body:not(.lz-touch-active) .ctrl-item kbd{padding-inline:4px;min-width:16px}
}
`;
