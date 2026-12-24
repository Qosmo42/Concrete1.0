/* 调试：专注草塘页能否打开并截图 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { steps: [] };
  const { store, registry, focusMode } = window.__ff;
  const io = window.ff;
  const s0 = store.get();
  try { localStorage.setItem('yantu.focus.scene', 'pond'); out.steps.push('ls ok'); } catch (e) { out.steps.push('ls fail ' + e.message); }
  try {
    store.replace({
      ...s0,
      settings: { ...(s0.settings || {}), theme: 'light' },
      garden: {
        ...(s0.garden || {}),
        current: { speciesId: 'spring_樱花', minutes: 40, growMin: 120, sessions: 3, lastAt: Date.now(), taskTitle: '写论文', taskTag: '学习' },
        daily: { date: new Date().toISOString().slice(0, 10), speciesId: 'spring_樱花', harvested: false },
      },
    }, 'dbg');
    out.steps.push('replace ok');
  } catch (e) { out.steps.push('replace fail ' + e.message); }
  try { registry.activate('pomodoro'); out.steps.push('activate ok'); } catch (e) { out.steps.push('activate fail ' + e.message); }
  await sleep(1200);
  try { focusMode.open(); out.steps.push('open ok'); } catch (e) { out.steps.push('open fail ' + e.message); }
  await sleep(2500);
  out.dom = {
    fmScene: !!document.querySelector('.fm-scene'),
    fmArt: !!document.querySelector('.fm-art'),
    fmBg: !!document.querySelector('.fm-bg'),
    rect: (() => { const n = document.querySelector('.fm-scene'); if (!n) return null; const r = n.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); })(),
    bodyClass: document.body.className,
  };
  try {
    const shot = await io.capturePage();
    out.shot = shot && Object.keys(shot);
    out.shotLen = shot && shot.dataUrl ? shot.dataUrl.slice(0, 30) + '|' + shot.dataUrl.length : null;
    if (shot && shot.dataUrl) {
      const r = await io.savePng({ dataUrl: shot.dataUrl, name: 'bg110-pond.png' });
      out.saved = r;
    }
  } catch (e) { out.shotErr = e.message; }
  return out;
})()
