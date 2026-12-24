/* R98 专注页空态截图：没种植物时「今天的地还空着」应在时钟正上方居中 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry, store } = window.__ff;
  const io = window.ff;
  const s = store.get();
  const todayKey = (() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); })();
  store.replace({
    ...s,
    settings: { ...(s.settings || {}), theme: 'light' },
    garden: { ...(s.garden || {}), decor: [], layout: {}, slots: {} },
    focus: { ...(s.focus || {}), sessions: (s.focus && s.focus.sessions || []).filter((x) => x.dateKey !== todayKey) },
  }, 'shotfocus98');
  document.documentElement.classList.remove('theme-dark');
  registry.activate('focus');
  await sleep(2800);

  const stage = document.querySelector('.fm-stage');
  const line = document.querySelector('.fm-empty-line');
  const clock = document.querySelector('.fm-clock');
  const r = stage.getBoundingClientRect();
  const lr = line ? line.getBoundingClientRect() : null;
  const cr = clock ? clock.getBoundingClientRect() : null;
  return { ok: true, checks: [], stage: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
    line: lr && [Math.round(lr.left), Math.round(lr.top), Math.round(lr.right), Math.round(lr.bottom)],
    clock: cr && Math.round(cr.top), text: line && line.textContent.trim() };
})()
