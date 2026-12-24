/* 量：背景圆圈心 vs 立绘可见底边（含透明留白补偿），算偏差 px */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { store, registry, focusMode } = window.__ff;
  const { artBottomGap } = await import('../data/plant-art-gap.js');
  const s0 = store.get();
  try { localStorage.setItem('yantu.focus.scene', 'pond'); } catch (e) {}

  const R = (sel) => {
    const n = document.querySelector(sel);
    if (!n) return null;
    const r = n.getBoundingClientRect();
    return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), bottom: Math.round(r.bottom) };
  };

  // v19b 素材里的圆圈（1920×1080 坐标，已整体下移 33px）
  const CIRCLE = { cx: 952.5, cy: 650.5, halfW: 217.5, halfH: 72.5, natW: 1920, natH: 1080 };

  async function probe(sp, mins) {
    const plant = { speciesId: sp, minutes: mins, growMin: 210, sessions: 3, lastAt: Date.now(), taskTitle: '写论文', taskTag: '学习' };
    store.replace({
      ...s0,
      settings: { ...(s0.settings || {}), theme: 'light' },
      garden: { ...(s0.garden || {}), current: plant, daily: { date: new Date().toISOString().slice(0, 10), speciesId: sp, harvested: false } },
    }, 'meas111-' + sp);
    await sleep(500);
    focusMode.open();
    await sleep(1600);

    const stage = R('.fm-stage');
    const stack = R('.fm-art-stack');
    const glow = R('.fm-glow');
    const art = document.querySelector('.fm-art:not([src=""])') || document.querySelector('.fm-art');
    const src = art ? art.getAttribute('src') : '';
    const gap = src ? artBottomGap(src) : 0;
    const box = stack ? Math.min(stack.w, stack.h) : 0;
    const shift = stack ? parseFloat(getComputedStyle(document.querySelector('.fm-art-shift')).getPropertyValue('--art-shift')) || 0 : 0;
    const visibleBottom = stack ? stack.bottom - gap * box + shift : null;

    // 背景图 cover + object-position: center 58%
    const sc = document.querySelector('.fm-scene.is-on') || document.querySelector('.fm-scene');
    let sceneInfo = null, circleScreen = null;
    if (sc && sc.naturalWidth) {
      const r = sc.getBoundingClientRect();
      const scale = Math.max(r.width / sc.naturalWidth, r.height / sc.naturalHeight);
      const dispW = sc.naturalWidth * scale, dispH = sc.naturalHeight * scale;
      const offX = (dispW - r.width) * 0.5;
      const offY = (dispH - r.height) * 0.58;
      sceneInfo = { rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }, scale: +scale.toFixed(5), offY: Math.round(offY) };
      circleScreen = {
        y: Math.round(r.y - offY + CIRCLE.cy * scale),
        x: Math.round(r.x - offX + CIRCLE.cx * scale),
        top: Math.round(r.y - offY + (CIRCLE.cy - CIRCLE.halfH) * scale),
        bottom: Math.round(r.y - offY + (CIRCLE.cy + CIRCLE.halfH) * scale),
      };
    }

    focusMode.close();
    await sleep(400);
    return {
      sp, mins, src, gap: +gap.toFixed(4), box: Math.round(box), shift: Math.round(shift),
      stackBottom: stack ? stack.bottom : null,
      visibleBottom: visibleBottom === null ? null : Math.round(visibleBottom),
      circle: circleScreen,
      delta: (visibleBottom !== null && circleScreen) ? Math.round(visibleBottom - circleScreen.y) : null,
      stage, glow, sceneInfo,
    };
  }

  const a = await probe('spring_樱花', 40);
  const b = await probe('winter_猫尾柳', 10);
  store.replace({ settings: s0.settings, garden: s0.garden }, 'meas111-clear');
  return { ok: true, checks: [{ name: 'meas111', pass: true }], data: { win: [window.innerWidth, window.innerHeight], a, b } };
})()
