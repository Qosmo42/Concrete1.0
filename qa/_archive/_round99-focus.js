/* R99 专注页两张新背景：草塘小坑 / 雪原坡对齐植物，整窗截图拼成一张 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry, store } = window.__ff;
  const io = window.ff;
  const s = store.get();
  const now = Date.now();
  store.replace({
    ...s,
    settings: { ...(s.settings || {}), theme: 'light' },
    garden: {
      ...(s.garden || {}),
      current: {
        speciesId: 'spring_玫瑰', plantedAt: now - 3 * 3600000, minutes: 96, growMin: 180,
        deadlineAt: now + 3 * 3600000, taskTitle: '整理花园与仓库的额度逻辑', taskTag: '工作',
        mode: 'daily', sessions: 1,
      },
    },
  }, 'r99focus');
  document.documentElement.classList.remove('theme-dark');
  registry.activate('focus');
  await sleep(1600);
  const fm = window.__ff.focusMode;
  if (fm && !fm.isOpen()) fm.open();
  await sleep(2600);

  async function pick(key) {
    const btn = document.querySelector('.fm-scene-opt[data-scene="' + key + '"]');
    if (!btn) return false;
    btn.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    await sleep(1800);
    return document.querySelector('.focus-mode').dataset.scene === key;
  }

  const shots = [];
  for (const key of ['pond', 'snow']) {
    const ok = await pick(key);
    await sleep(1200);
    const shot = await io.capturePage();
    const art = document.querySelector('.fm-art-stack');
    const ar = art ? art.getBoundingClientRect() : null;
    const img = [...document.querySelectorAll('.fm-art')].find((n) => n.classList.contains('is-on')) || document.querySelector('.fm-art');
    const ir = img ? img.getBoundingClientRect() : null;
    shots.push({ key, ok, dataUrl: shot.dataUrl, w: shot.width, h: shot.height,
      art: ar && [Math.round(ar.left), Math.round(ar.top), Math.round(ar.right), Math.round(ar.bottom)],
      img: ir && [Math.round(ir.left), Math.round(ir.top), Math.round(ir.right), Math.round(ir.bottom)] });
  }

  const pad = 18;
  const band = 66;
  const k = shots[0].w / window.innerWidth;
  const cw = shots[0].w;
  const ch = shots[0].h;
  const st = document.createElement('canvas');
  st.width = cw + pad * 2;
  st.height = (ch + band) * shots.length + pad * 2;
  const sx = st.getContext('2d');
  sx.fillStyle = '#f6f3ea'; sx.fillRect(0, 0, st.width, st.height);
  let y = pad;
  const names = { pond: '草塘暖阳 · 种植处加了小水坑', snow: '雪原初雪 · 发光雪坡对齐植物脚下' };
  for (const c of shots) {
    sx.fillStyle = '#1d2a1f';
    sx.font = 'bold 30px "Microsoft YaHei"';
    sx.fillText(names[c.key] || c.key, pad + 4, y + 30);
    sx.fillStyle = '#4f5f52';
    sx.font = '20px "Microsoft YaHei"';
    sx.fillText('场景 ' + c.key + (c.ok ? ' · 已切换' : ' · 切换失败') + '　｜　' + c.w + '×' + c.h, pad + 4, y + 58);
    y += band;
    const im = new Image();
    await new Promise((res) => { im.onload = res; im.src = c.dataUrl; });
    sx.drawImage(im, pad, y, cw, ch);
    y += ch + pad;
  }
  const saved = await io.savePng({ dataUrl: st.toDataURL('image/png'), name: 'probe99-focus-2.png' });
  return {
    ok: shots.every((c) => c.ok),
    checks: shots.map((c) => ({ name: '切到 ' + c.key, pass: c.ok })),
    shots: shots.map((c) => ({ key: c.key, art: c.art, img: c.img })),
    k,
    saved: saved && saved.ok ? saved.bytes : JSON.stringify(saved),
  };
})()
