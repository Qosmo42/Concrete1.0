/* R91 仙子挑战截图：伪造 2026-05-04 周一、今日 125 分钟，打开挑战中心 */
(async () => {
  const ff = window.__ff;
  const fake = new Date(2026, 4, 4, 10, 30, 0, 0).getTime();
  Date.now = () => fake;
  const base = ff.store.get();
  ff.store.replace({
    ...base,
    garden: {
      ...base.garden,
      collection: [
        { speciesId: 'spring_玫瑰', firstAt: fake, lastAt: fake, totalMin: 0, count: 2 },
        { speciesId: 'spring_樱花', firstAt: fake, lastAt: fake, totalMin: 0, count: 1 },
      ],
      fairyEvent: { draws: {} },
    },
    sessions: [{ kind: 'focus', start: fake - 125 * 60000, end: fake, min: 125, completed: true }],
  });
  ff.registry.activate('forest');
  await new Promise(r => setTimeout(r, 700));
  const host = document.getElementById('dialog-host');
  if (host && !host.hidden) { host.hidden = true; host.innerHTML = ''; }
  document.querySelector('[data-ref="challengeBtn"]').click();
  await new Promise(r => setTimeout(r, 900));
  const body = document.querySelector('.challenge-center-body');
  if (body) body.scrollTop = 40;
  await new Promise(r => setTimeout(r, 300));
  return { card: !!document.querySelector('.challenge-fairy-card'), state: document.querySelector('.challenge-fairy-card')?.dataset.fairyState };
})()
