/* R103：段位赛门槛改成 0 / 45 / 90 / 135 / 180 / 225 / 270 / 337.5 / 405 小时，
   只有段位 I 有保底保护；顺带核对挑战中心段位区的门槛文案与进度条。 */
(async () => {
  const ff = window.__ff;
  const io = window.ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const data = await import('app://local/data/challenges.js');
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  try {
    const expect = [0, 2700, 5400, 8100, 10800, 13500, 16200, 20250, 24300];
    const ids = ['0', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
    for (const season of data.RANK_SEASONS) {
      const got = season.tiers.map((t) => t.threshold);
      check('thresholds-' + season.id, JSON.stringify(got) === JSON.stringify(expect), got.join(','));
      check('ids-' + season.id, season.tiers.map((t) => t.id).join(',') === ids.join(','), season.tiers.map((t) => t.id).join(','));
      check('protection-' + season.id,
        season.tiers.filter((t) => t.protection).map((t) => t.id).join(',') === 'I',
        season.tiers.filter((t) => t.protection).map((t) => t.id).join(',') || 'none');
    }

    // 播种 100 小时（6000 分钟）当前赛季专注：应停在段位 I，下一档 II 差 40 小时
    const base = ff.store.get();
    const now = Date.now();
    const sessions = [];
    for (let i = 0; i < 240; i++) {
      sessions.push({
        id: 'qa103-' + i, kind: 'focus', start: now - i * 10 * 60 * 1000,
        end: now - i * 10 * 60 * 1000 + 25 * 60000, min: 25, completed: true,
        taskId: null, taskTitle: '', tag: '',
      });
    }
    ff.store.replace({ ...base, sessions, garden: { ...(base.garden || {}), challenges: { records: {}, pending: [], bestStreak: 0, bestStreakAt: 0 } } }, 'qa103-rank');

    const { registry } = ff;
    for (let i = 0; i < 30; i++) {
      if (document.querySelector('[data-ref="challengeBtn"]')) break;
      registry.activate('forest');
      await sleep(300);
    }
    const btn = document.querySelector('[data-ref="challengeBtn"]');
    check('challenge-entry', !!btn);
    btn.click();
    await sleep(900);
    const card = document.querySelector('.challenge-rank-card');
    check('rank-card-mounted', !!card);

    const rows = [...document.querySelectorAll('.rank-list .rank-row')];
    check('rank-row-count', rows.length === 9, rows.length);
    const rowText = rows.map((r) => ((r.querySelector('.rank-meta span') || {}).textContent || ''));
    const expectText = ['0 小时', '45 小时', '90 小时', '135 小时', '180 小时', '225 小时', '270 小时', '337.5 小时', '405 小时'];
    expectText.forEach((txt, i) => {
      check('row-' + i + '-text', (rowText[i] || '').startsWith(txt), rowText[i]);
    });
    const stepTitles = [...document.querySelectorAll('.rank-steps .rank-step')].map((n) => n.getAttribute('title') || '');
    check('step-7-half-hour', /337\.5 小时/.test(stepTitles[7] || ''), stepTitles[7]);
    check('step-8-405', /405 小时/.test(stepTitles[8] || ''), stepTitles[8]);

    const heroValue = (document.querySelector('.challenge-rank-value strong') || {}).textContent || '';
    check('hero-value-100h', /100 小时/.test(heroValue), heroValue);
    const foot = (document.querySelector('.challenge-rank-foot') || {}).textContent || '';
    check('gap-40h', /还差 35 小时/.test(foot), foot);
    const progress = (document.querySelector('.rank-progress i') || {}).style || {};
    const pct = parseFloat(String(progress.width || '0'));
    check('progress-74', Math.abs(pct - 74.1) < 0.6, pct);

    const cur = (document.querySelector('.challenge-rank-value span') || {}).textContent || '';
    check('current-rank-II', /当前段位 II/.test(cur), cur);

    try {
      // 截图是附属产物：capturePage 在没开 FF_PNG_OUT 的自动化环境里可能一直不返回，加超时兜底
      card.scrollIntoView({ block: 'start' });
      await sleep(500);
      const r = card.getBoundingClientRect();
      const shot = await Promise.race([
        io.capturePage(),
        new Promise((res, rej) => setTimeout(() => rej(new Error('capture timeout')), 4000)),
      ]);
      const k = shot.width / window.innerWidth;
      const cv = document.createElement('canvas');
      cv.width = Math.round(r.width * k); cv.height = Math.round(r.height * k);
      const im = new Image();
      await Promise.race([
        new Promise((res) => { im.onload = res; im.onerror = res; im.src = shot.dataUrl; }),
        new Promise((res) => setTimeout(res, 3000)),
      ]);
      cv.getContext('2d').drawImage(im, Math.round(r.left * k), Math.round(r.top * k), cv.width, cv.height, 0, 0, cv.width, cv.height);
      await Promise.race([
        io.savePng({ dataUrl: cv.toDataURL('image/png'), name: 'rank103.png' }),
        new Promise((res) => setTimeout(res, 5000)),
      ]);
    } catch (e) { /* 截图失败不影响断言 */ }

    out.ok = out.errors.length === 0;
  } catch (e) {
    out.errors.push({ name: 'exception', pass: false, detail: String(e && e.stack || e) });
    out.ok = false;
  }
  return out;
})()
