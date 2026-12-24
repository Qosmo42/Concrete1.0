/* R91 仙子挑战：活动窗口、星期对应、2 小时门槛、金色抽奖与概率边界 */
(async () => {
  const ff = window.__ff;
  const F = await import('app://local/core/fairy-event.js');
  const P = await import('app://local/data/plants.js');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };
  const realNow = Date.now;
  const fake = new Date(2026, 4, 4, 10, 30, 0, 0).getTime(); // 2026-05-04 周一
  const qa = (data = {}) => {
    const base = {
      garden: { collection: data.collection || [], fairyEvent: { draws: data.draws || {} } },
      sessions: data.sessions || [],
    };
    return base;
  };
  try {
    // ---------- 纯计算 ----------
    const pool = [
      { speciesId: 'spring_玫瑰', count: 1 },
      { speciesId: 'summer_白莲', count: 1 },
    ];
    const sessions = [{ kind: 'focus', start: fake - 125 * 60000, end: fake, min: 125, completed: true }];
    const d0 = qa({ collection: pool, sessions });
    const st = F.fairyEventState(d0, fake);
    check('state-active-may', st.active && st.phase === 'active', st.phase);
    check('state-monday', st.weekday === 1 && st.day.flower === '铁线莲', st.weekday + '/' + st.day.flower);
    check('state-minutes', st.minutes >= 125 && st.qualified, st.minutes);
    check('state-can-draw', st.canDraw, st.canDraw);
    check('state-seven-days', st.week.length === 7, st.week.length);
    check('state-window-dates', new Date(st.window.start).getMonth() === 4 && new Date(st.window.end).getMonth() === 8, st.window);

    // 3% 边界：0.97–1 出当天仙子
    const fairy = F.drawFairyEvent(JSON.parse(JSON.stringify(d0)), { now: fake, rand: () => 0.985 });
    check('draw-fairy-kind', fairy.ok && fairy.kind === 'fairy' && fairy.plant && fairy.plant.id === 'fairy_TinyTAN-RM·铁线莲', fairy.kind + '/' + (fairy.plant && fairy.plant.id));
    // 18% 花草边界 0.70–0.88
    const flower = F.drawFairyEvent(JSON.parse(JSON.stringify(d0)), { now: fake, rand: (() => { let i = 0; return () => (i++ === 0 ? 0.75 : 0); })() });
    check('draw-flower-kind', flower.ok && flower.kind === 'flower', flower.kind + '/' + (flower.plant && flower.plant.id));
    // 9% 树木边界 0.88–0.97，但池里没有当季树木 -> 空
    const treeMiss = F.drawFairyEvent(JSON.parse(JSON.stringify(d0)), { now: fake, rand: () => 0.90 });
    check('draw-tree-empty-pool', treeMiss.ok && treeMiss.kind === 'none' && treeMiss.wanted === 'tree', treeMiss.kind + '/' + treeMiss.wanted);
    // 70% 空
    const d2 = JSON.parse(JSON.stringify(d0));
    const none = F.drawFairyEvent(d2, { now: fake, rand: () => 0.1 });
    check('draw-none-kind', none.ok && none.kind === 'none', none.kind);
    // 同一天第二次拒绝
    const again = F.drawFairyEvent(d2, { now: fake, rand: () => 0.99 });
    check('draw-once-per-day', again.ok === false && again.reason === 'drawn', again.reason);
    // 非对应窗口
    const ended = F.fairyEventState(qa({ collection: pool }), new Date(2026, 9, 1).getTime());
    check('state-ended-oct', ended.phase === 'ended' && !ended.canDraw, ended.phase);

    // ---------- UI ----------
    Date.now = () => fake;
    const base = ff.store.get();
    ff.store.replace({
      ...base,
      garden: {
        ...base.garden,
        collection: [
          { speciesId: 'spring_玫瑰', firstAt: fake, lastAt: fake, totalMin: 0, count: 1 },
          { speciesId: 'spring_樱花', firstAt: fake, lastAt: fake, totalMin: 0, count: 1 },
        ],
        fairyEvent: { draws: {} },
      },
      sessions: [{ kind: 'focus', start: fake - 125 * 60000, end: fake, min: 125, completed: true }],
    });
    ff.registry.activate('forest');
    await sleep(700);
    const qaHost = document.getElementById('dialog-host');
    if (qaHost && !qaHost.hidden) { qaHost.hidden = true; qaHost.innerHTML = ''; }
    const entry = document.querySelector('[data-ref="challengeBtn"]');
    check('ui-entry', !!entry, !!entry);
    entry.click();
    await sleep(500);
    const hostInfo = (() => {
      const host = document.getElementById('dialog-host');
      const first = host && host.firstElementChild;
      return {
        center: !!document.querySelector('.challenge-center-dialog'),
        gift: !!document.querySelector('.daily-gift-dialog'),
        hidden: host && host.hidden,
        cls: first && String(first.className),
        len: host && host.innerHTML.length,
      };
    })();
    check('ui-dialog-open', hostInfo.center, hostInfo);
    const card = document.querySelector('.challenge-fairy-card');
    check('ui-card', !!card, !!card);
    check('ui-card-active', card && card.dataset.fairyState === 'active', card && card.dataset.fairyState);
    check('ui-card-minutes', card && Number(card.dataset.fairyMinutes) >= 120, card && card.dataset.fairyMinutes);
    const btn = card && card.querySelector('.fairy-draw-btn');
    check('ui-gold-button', !!btn && /金色抽奖/.test(btn.textContent) && !btn.disabled, btn && btn.textContent + '/' + btn.disabled);
    check('ui-seven-tiles', card && card.querySelectorAll('.fairy-day').length === 7, card && card.querySelectorAll('.fairy-day').length);
    check('ui-today-tile', card && !!card.querySelector('.fairy-day.is-today[data-weekday="1"]'), card && card.querySelector('.fairy-day.is-today')?.dataset.weekday);

    const before = (p) => {
      const hit = (ff.store.get().garden.collection || []).find((x) => x.speciesId === p);
      return hit ? hit.count : 0;
    };
    check('ui-collection-before', before('fairy_TinyTAN-RM·铁线莲') === 0, before('fairy_TinyTAN-RM·铁线莲'));
    const oldRandom = Math.random;
    Math.random = () => 0.99;
    if (btn) btn.click();
    await sleep(700);
    Math.random = oldRandom;
    const dlg = document.querySelector('.fairy-result-dialog');
    check('ui-result-dialog', !!dlg, !!dlg);
    check('ui-result-fairy', dlg && /铁线莲/.test(dlg.textContent), dlg && dlg.textContent.slice(0, 80));
    check('ui-collection-plus', before('fairy_TinyTAN-RM·铁线莲') === 1, before('fairy_TinyTAN-RM·铁线莲'));
    if (dlg) dlg.querySelector('.btn-primary').click();
    await sleep(600);
    const card2 = document.querySelector('.challenge-fairy-card');
    const btn2 = card2 && card2.querySelector('.fairy-draw-btn');
    check('ui-drawn-state', card2 && card2.dataset.fairyDrawn === '1', card2 && card2.dataset.fairyDrawn);
    check('ui-button-disabled', btn2 && btn2.disabled && /今日已抽/.test(btn2.textContent), btn2 && btn2.textContent + '/' + btn2.disabled);

    // 挑战中心关闭，避免影响后续
    const close = document.querySelector('.challenge-center-dialog .challenge-close');
    if (close) close.click();
    out.ok = out.errors.length === 0;
  } catch (e) {
    out.errors.push({ name: 'exception', detail: String(e && e.stack || e) });
  } finally {
    Date.now = realNow;
  }
  console.log('EVAL_RESULT ' + JSON.stringify(out));
})();
