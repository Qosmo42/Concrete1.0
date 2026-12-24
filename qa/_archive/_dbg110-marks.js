/* 调试叠加：隐藏 CSS 光斑，标出背景圆心（图坐标 966,574）与植物底边 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { store, registry, focusMode } = window.__ff;
  const s0 = store.get();
  const sp = 'winter_猫尾柳';
  const mins = 10;
  try { localStorage.setItem('yantu.focus.scene', 'pond'); } catch (e) {}
  store.replace({
    ...s0,
    settings: { ...(s0.settings || {}), theme: 'light' },
    garden: { ...(s0.garden || {}), current: { speciesId: sp, minutes: mins, growMin: 210, sessions: 3, lastAt: Date.now(), taskTitle: '写论文', taskTag: '学习' }, daily: { date: '2026-12-05', speciesId: sp, harvested: false } },
  }, 'dbg2');
  registry.activate('pomodoro');
  await sleep(1000);
  focusMode.open();
  await sleep(1800);
  const g = document.querySelector('.fm-glow'); if (g) g.style.display = 'none';
  const scene = document.querySelector('.fm-scene.is-on') || document.querySelector('.fm-scene');
  const bed = document.querySelector('.fm-ground-bed');
  const r = scene.getBoundingClientRect();
  const br = bed.getBoundingClientRect();
  const sx = r.width / 1920, sy = r.height / 1080;
  const mark = (x, y, color, label) => {
    const d = document.createElement('div');
    d.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:14px;height:14px;margin:-7px 0 0 -7px;border-radius:50%;background:${color};z-index:99999;box-shadow:0 0 0 2px #fff`;
    document.body.appendChild(d);
    const t = document.createElement('div');
    t.textContent = label;
    t.style.cssText = `position:fixed;left:${x + 10}px;top:${y - 26}px;font:12px/1.2 sans-serif;color:#fff;background:rgba(0,0,0,.65);padding:2px 6px;border-radius:4px;z-index:99999`;
    document.body.appendChild(t);
  };
  mark(r.x + 966 * sx, r.y + 574 * sy, '#ff3b30', 'img disk 574');
  mark(r.x + 966 * sx, r.y + 640 * sy, '#0a84ff', 'target 640');
  mark(br.x + br.width / 2, br.bottom - 2, '#34c759', 'plant base');
  const img = document.querySelector('.fm-art');
  const info = { scene: [r.x, r.y, r.width, r.height], sx: +sx.toFixed(4), sy: +sy.toFixed(4), bed: [br.x, br.y, br.width, br.height], art: img ? [img.getBoundingClientRect().x, img.getBoundingClientRect().y, img.getBoundingClientRect().width, img.getBoundingClientRect().height] : null };
  await new Promise((res) => setTimeout(res, 25000));
  if (g) g.style.display = '';
  focusMode.close();
  await sleep(300);
  store.replace({ settings: s0.settings, garden: s0.garden }, 'dbg2-clear');
  return { ok: true, checks: [{ name: 'dbg', pass: true }], info };
})()
