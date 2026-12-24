/* R92：仙子挑战按周重复 / 当天一次；挑战奖励只发种子包，土地空了再种 */
(async () => {
  const ff = window.__ff;
  const F = await import('app://local/core/fairy-event.js');
  const C = await import('app://local/core/challenge-core.js');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };
  const monday1 = new Date(2026, 4, 4, 10, 30).getTime();
  const monday2 = new Date(2026, 4, 11, 10, 30).getTime();
  const monday3 = new Date(2026, 4, 18, 10, 30).getTime();
  const qaData = () => ({
    garden: {
      collection: [
        { speciesId: 'spring_玫瑰', count: 1 },
        { speciesId: 'summer_白莲', count: 1 },
      ],
      fairyEvent: { draws: {} },
    },
    sessions: [monday1, monday2, monday3].map((t) => ({ kind: 'focus', start: t - 125 * 60000, end: t, min: 125, completed: true })),
  });
  try {
    // 周一抽一次，当天第二次拒绝；下周一同一花再次可抽
    const d = qaData();
    const first = F.drawFairyEvent(d, { now: monday1, rand: () => 0.1 });
    check('weekly-first-ok', first.ok && first.kind === 'none', first.kind);
    const sameDay = F.drawFairyEvent(d, { now: monday1 + 3600000, rand: () => 0.1 });
    check('weekly-same-day-blocked', sameDay.ok === false && sameDay.reason === 'drawn', sameDay.reason);
    const nextWeek = F.fairyEventState(d, monday2);
    check('weekly-next-week-can', nextWeek.canDraw && nextWeek.qualified, nextWeek.canDraw + '/' + nextWeek.qualified);
    const second = F.drawFairyEvent(d, { now: monday2, rand: () => 0.1 });
    check('weekly-next-week-ok', second.ok, second.reason || second.kind);
    const thirdWeek = F.fairyEventState(d, monday3);
    check('weekly-third-week-can', thirdWeek.canDraw, thirdWeek.canDraw);
    check('weekly-draw-keys', Object.keys(d.garden.fairyEvent.draws).length === 2, Object.keys(d.garden.fairyEvent.draws));

    // 种子包：土地空 -> 种下；土地占用 -> busy 且队列不丢
    const seedData = {
      garden: {
        current: null,
        collection: [],
        challenges: {
          pending: [{
            id: 'pk1', kind: 'plant', speciesId: 'spring_玫瑰', challengeId: 'night-owl',
            tierId: '1', periodKey: 'once', recordKey: 'pk1', createdAt: Date.now(),
          }],
        },
      },
    };
    const blocked = C.beginRewardPlant(seedData, 'pk1', Date.now());
    check('seed-core-plant-ok', blocked.ok && seedData.garden.current && seedData.garden.current.mode === 'reward', blocked.reason || seedData.garden.current?.mode);
    check('seed-core-pending-empty', seedData.garden.challenges.pending.length === 0, seedData.garden.challenges.pending.length);
    const again = C.beginRewardPlant({
      garden: {
        current: { speciesId: 'spring_玫瑰' },
        challenges: { pending: [{ id: 'pk2', kind: 'plant', speciesId: 'spring_樱花' }] },
      },
    }, 'pk2', Date.now());
    check('seed-core-busy-kept', again.ok === false && again.reason === 'busy' && again.pending && again.pending.id === 'pk2', again.reason);
    const restData = {
      garden: {
        current: null,
        daily: { date: (() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); })(), harvested: true },
        challenges: { pending: [{ id: 'pk3', kind: 'plant', speciesId: 'spring_樱花' }] },
      },
    };
    const rest = C.beginRewardPlant(restData, 'pk3', Date.now());
    // 2.5.31 起收获不再锁地：daily.harvested=true 也允许立刻种下一株。
    check('seed-core-no-rest-day', rest.ok === true && restData.garden.current && restData.garden.current.speciesId === 'spring_樱花'
      && restData.garden.challenges.pending.length === 0, rest.reason || restData.garden.current?.speciesId);

    // UI：小森林种子包货架
    const base = ff.store.get();
    ff.store.replace({
      ...base,
      garden: {
        ...base.garden,
        current: null,
        daily: null,
        restUntil: 0,
        collection: [],
        challenges: {
          pending: [{
            id: 'pk-ui', kind: 'plant', speciesId: 'spring_玫瑰', challengeId: 'night-owl',
            tierId: '1', periodKey: 'once', recordKey: 'pk-ui', createdAt: Date.now(),
          }],
        },
      },
    });
    ff.registry.activate('forest');
    await sleep(700);
    const host = document.getElementById('dialog-host');
    if (host && !host.hidden) { host.hidden = true; host.innerHTML = ''; }
    const shelf = document.querySelector('[data-ref="seedPackShelf"]');
    check('seed-ui-shelf', !!shelf && !shelf.hidden, shelf && shelf.hidden);
    const pack = shelf && shelf.querySelector('.seed-pack');
    check('seed-ui-pack', !!pack && /种子包/.test(pack.textContent), pack && pack.textContent.trim().slice(0, 80));
    check('seed-ui-pack-label', !!pack && /玫瑰/.test(pack.textContent), pack && pack.textContent.trim().slice(0, 80));
    if (pack) pack.click();
    await sleep(500);
    const after = ff.store.get().garden;
    check('seed-ui-planted', after.current && after.current.speciesId === 'spring_玫瑰' && after.current.mode === 'reward', after.current && after.current.mode);
    check('seed-ui-pending-removed', (after.challenges.pending || []).length === 0, (after.challenges.pending || []).length);
    const grown = document.querySelector('.seed-hero.is-growing');
    check('seed-ui-growing', !!grown && /种子包|开始生长|专注/.test(grown.textContent), !!grown);

    // 背景：四季文件存在且场景层不再用旧 theme_
    const bg = await Promise.all(['spring', 'summer', 'autumn', 'winter'].map((s) => new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve({ s, ok: true, w: img.naturalWidth, h: img.naturalHeight });
      img.onerror = () => resolve({ s, ok: false });
      img.src = 'app://local/assets/focus/bg_' + s + '.webp';
    })));
    check('bg-four-seasons', bg.every((x) => x.ok && x.w === 1920 && x.h === 1080), bg);
    out.ok = out.errors.length === 0;
  } catch (err) {
    out.errors.push({ name: 'exception', detail: String(err && err.stack || err) });
  }
  return out;
})();
