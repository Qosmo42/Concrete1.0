/* R98 专注页空态：清空当天记录 → 空态文案应在时钟正上方居中；返回几何 + 整窗截图 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry, store } = window.__ff;
  const io = window.ff;
  const s = store.get();
  const d0 = new Date();
  const todayKey = d0.getFullYear() + '-' + String(d0.getMonth() + 1).padStart(2, '0') + '-' + String(d0.getDate()).padStart(2, '0');
  store.replace({
    ...s,
    settings: { ...(s.settings || {}), theme: 'light' },
    garden: { ...(s.garden || {}), decor: [], layout: {}, slots: {} },
    focus: { ...(s.focus || {}), sessions: (s.focus && s.focus.sessions || []).filter((x) => x.dateKey !== todayKey) },
  }, 'focusempty98');
  document.documentElement.classList.remove('theme-dark');
  registry.activate('focus');
  await sleep(1500);
  const fm = window.__ff.focusMode;
  if (fm && !fm.isOpen()) fm.open();
  await sleep(2500);

  const stage = document.querySelector('.fm-stage');
  const line = document.querySelector('.fm-empty-line');
  const clock = document.querySelector('.fm-clock');
  const r = stage ? stage.getBoundingClientRect() : null;
  const lr = line ? line.getBoundingClientRect() : null;
  const cr = clock ? clock.getBoundingClientRect() : null;
  const shot = await io.capturePage();
  if (shot && shot.ok) await io.savePng({ dataUrl: shot.dataUrl, name: 'focus98-empty.png' });
  return {
    ok: true, checks: [],
    stage: r && [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
    line: lr && [Math.round(lr.left), Math.round(lr.top), Math.round(lr.right), Math.round(lr.bottom)],
    clock: cr && [Math.round(cr.top), Math.round(cr.bottom)],
    text: line ? line.textContent.trim() : '',
    shot: shot && [shot.width, shot.height],
  };
})()
