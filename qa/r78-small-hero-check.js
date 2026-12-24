/* 小窗口小森林：hero 植物必须完整落在场景内，不能被 overflow:hidden 裁掉下半截。 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };
  try {
    const ff = window.__ff;
    ff.registry.activate('forest');
    await sleep(800);
    const art = document.querySelector('.hero-art');
    const img = document.querySelector('.hero-img');
    const page = document.getElementById('page-host');
    const ar = art?.getBoundingClientRect();
    const ir = img?.getBoundingClientRect();
    const pageStyle = page ? getComputedStyle(page) : null;
    check('small-viewport', innerWidth <= 1120, { w: innerWidth, h: innerHeight, dpr: devicePixelRatio });
    check('hero-img-present', Boolean(img), img?.getAttribute('src'));
    check('hero-img-inside-art', Boolean(ar && ir)
      && ir.top >= ar.top - 9 && ir.bottom <= ar.bottom + 0.5, {
      art: ar && { top: ar.top, bottom: ar.bottom, h: ar.height },
      img: ir && { top: ir.top, bottom: ir.bottom, h: ir.height },
    });
    check('hero-img-200', Math.abs((ir?.height || 0) - 200) < 4, ir?.height);
    check('page-scrollable', Boolean(page) && page.scrollHeight > page.clientHeight
      && /auto|scroll/.test(pageStyle?.overflowY || ''), {
      scrollHeight: page?.scrollHeight, clientHeight: page?.clientHeight, overflowY: pageStyle?.overflowY,
    });
    // 花园场景的植物整体也要在场景底边之上，避免小窗口把最下面一排裁掉
    const scene = document.querySelector('.garden-scene');
    const plants = [...document.querySelectorAll('.garden-plant')];
    if (scene && plants.length) {
      const sr = scene.getBoundingClientRect();
      const overflow = plants.filter((p) => {
        const r = p.getBoundingClientRect();
        return r.bottom > sr.bottom + 1 || r.top < sr.top - 1;
      });
      check('garden-plants-inside-scene', overflow.length === 0, {
        count: plants.length, overflow: overflow.length,
        scene: { top: sr.top, bottom: sr.bottom, h: sr.height },
      });
    } else {
      check('garden-plants-inside-scene', true, 'no garden plants in this capture');
    }
    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()
