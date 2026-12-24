/* 第四轮：节气替换农历、便签本地图片入口、侧栏全屏、等待闹钟可点击关闭。 */
(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  const waitFor = async (fn, timeout = 15000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(120);
    }
    return null;
  };

  try {
    await waitFor(() => window.__ff && window.__ff.registry, 15000);
    const { store, registry } = window.__ff;
    const lunar = await import('./core/lunar.js');
    const markdown = await import('./core/markdown.js');

    // 1 节气：2026 年 24 个节气应完整；月历节气日显示节气名、不显示农历日。
    const terms2026 = [];
    for (let m = 1; m <= 12; m++) {
      for (let d = 1; d <= 31; d++) {
        const key = '2026-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
        const info = lunar.festivalInfo(key);
        if (info.solarTerm) terms2026.push(key + ' ' + info.solarTerm);
      }
    }
    check('solar-terms-count-2026', terms2026.length === 24, terms2026.length);
    check('solar-term-lidong', lunar.festivalInfo('2026-11-07').solarTerm === '立冬', lunar.festivalInfo('2026-11-07').solarTerm);
    check('solar-term-xiaoxue', lunar.festivalInfo('2026-11-22').solarTerm === '小雪', lunar.festivalInfo('2026-11-22').solarTerm);
    check('solar-term-not-every-day', lunar.festivalInfo('2026-11-16').solarTerm === '', lunar.festivalInfo('2026-11-16').solarTerm);

    await registry.activate('calendar');
    const grid = await waitFor(() => document.querySelector('#page-host .page-host:not(.page-keepalive) .cal-grid'), 15000);
    const title = document.querySelector('#page-host .page-host:not(.page-keepalive) .cal-title');
    check('calendar-mounted', !!grid, !!grid);
    // 日历默认打开当前月；这组断言固定检查 2026 年 11 月的节气，先翻回去。
    for (let i = 0; i < 24; i += 1) {
      const t = document.querySelector('#page-host .page-host:not(.page-keepalive) .cal-title');
      if (t && /2026\s*年\s*11\s*月/.test(t.textContent || '')) break;
      const prevMonth = document.querySelector('[data-ref="calPrev"]');
      if (!prevMonth) break;
      prevMonth.click();
      await sleep(180);
    }
    const titleNow = document.querySelector('#page-host .page-host:not(.page-keepalive) .cal-title');
    check('calendar-current-month', titleNow && /2026\s*年\s*11\s*月/.test(titleNow.textContent || ''), titleNow && titleNow.textContent);
    const lidongCell = document.querySelector('.cal-cell[data-day="2026-11-07"] .cal-lunar');
    const xiaoxueCell = document.querySelector('.cal-cell[data-day="2026-11-22"] .cal-lunar');
    check('calendar-lidong-shows-term', !!lidongCell && lidongCell.textContent === '立冬', lidongCell && lidongCell.textContent);
    check('calendar-lidong-has-term-class', !!lidongCell && lidongCell.classList.contains('has-term'), lidongCell && lidongCell.className);
    check('calendar-xiaoxue-shows-term', !!xiaoxueCell && xiaoxueCell.textContent === '小雪', xiaoxueCell && xiaoxueCell.textContent);
    const normalCell = document.querySelector('.cal-cell[data-day="2026-11-16"] .cal-lunar');
    check('calendar-normal-day-not-term', !!normalCell && !normalCell.classList.contains('has-term'), normalCell && normalCell.className);
    const lidongTip = document.querySelector('.cal-cell[data-day="2026-11-07"]');
    check('calendar-lidong-tooltip-term', !!lidongTip && /节气：立冬/.test(lidongTip.title || '') && !/农历/.test(lidongTip.title || ''), lidongTip && lidongTip.title);

    // 2 便签：系统文件框入口存在，图片短地址能被 Markdown 放行，危险地址仍被拒。
    check('note-pick-image-bridge', typeof window.ff.pickNoteImage === 'function', typeof window.ff.pickNoteImage);
    const safeImg = markdown.renderMarkdown('![图片](app://note-image/note-20261116-ab12cd.png)');
    check('note-image-url-rendered', safeImg.includes('class="md-img"') && safeImg.includes('app://note-image/'), safeImg);
    const badImg = markdown.renderMarkdown('![x](app://note-image/../secret.png)');
    check('note-image-path-traversal-rejected', !badImg.includes('<img'), badImg);
    await registry.activate('notes');
    const imageBtn = await waitFor(() => document.querySelector('#page-host .page-host:not(.page-keepalive) .md-btn[data-md="image"]'), 8000);
    check('note-image-button-present', !!imageBtn, !!imageBtn);
    check('note-image-button-title', !!imageBtn && /本地选择/.test(imageBtn.title || ''), imageBtn && imageBtn.title);

    // 3 全屏：只在左侧栏底部（R90 起改为纯图标，旁边并排专注模式），专注页计时卡右上角旧按钮已删除。
    const sideBtn = document.querySelector('#sidebar .sidebar-foot #sidebarFull');
    const focusBtn = document.querySelector('#sidebar .sidebar-foot #sidebarFocus');
    const oldBtn = document.querySelector('.pomo-stage .pomo-top .pomo-full');
    check('sidebar-full-button-present', !!sideBtn, !!sideBtn);
    check('sidebar-full-button-in-foot', !!sideBtn && sideBtn.parentElement && sideBtn.parentElement.classList.contains('sidebar-foot-acts'), sideBtn && sideBtn.parentElement && sideBtn.parentElement.className);
    check('sidebar-full-button-icon-only', !!sideBtn && (sideBtn.textContent || '').trim() === '' && /全屏/.test(sideBtn.title || ''), sideBtn && sideBtn.title);
    check('sidebar-focus-button-present', !!focusBtn && /专注模式/.test(focusBtn.title || ''), !!focusBtn);
    check('pomo-full-button-removed', !oldBtn, !!oldBtn);

    // 4 等待闹钟：到点后进入响铃态，提示条 / 关闭按钮可见；点提示条后停止并复位。
    const base = store.get();
    const now = Date.now();
    store.replace({
      ...base,
      settings: {
        ...(base.settings || {}),
        timer: { ...((base.settings || {}).timer || {}), sound: true },
      },
      tools: {
        ...(base.tools || {}),
        wait: {
          name: 'QA 响铃',
          durationMin: 1,
          targetMs: 60000,
          status: 'running',
          baseMs: 0,
          startedAt: now - 61000,
          doneAt: 0,
        },
      },
    }, 'qa-r35-wait');
    await sleep(900);
    await registry.activate('pomodoro');
    const card = await waitFor(() => document.querySelector('#page-host .page-host:not(.page-keepalive) .pomo-tools'), 12000);
    check('wait-tools-mounted', !!card, !!card);
    const banner = document.querySelector('.tools-alarm-banner');
    const stopBtn = document.querySelector('.tools-alarm-stop');
    check('wait-alarm-banner-visible', !!banner && !banner.hidden, banner && banner.hidden);
    check('wait-alarm-stop-visible', !!stopBtn && !stopBtn.hidden, stopBtn && stopBtn.hidden);
    check('wait-alarm-card-state', !!card && card.dataset.alarm === 'ringing', card && card.dataset.alarm);
    const waitAfterDone = store.get().tools.wait;
    check('wait-status-done', waitAfterDone.status === 'done', waitAfterDone.status);
    if (banner) banner.click();
    await sleep(700);
    check('wait-alarm-banner-hidden-after-click', !!banner && banner.hidden, banner && banner.hidden);
    check('wait-alarm-stop-hidden-after-click', !!stopBtn && stopBtn.hidden, stopBtn && stopBtn.hidden);
    check('wait-alarm-card-state-off', !!card && card.dataset.alarm === 'off', card && card.dataset.alarm);
    const afterStop = store.get().tools.wait;
    check('wait-status-stays-done-after-stop', afterStop.status === 'done', afterStop.status);

    // 收尾：把 QA 等待状态清回 idle，避免影响后续截图/使用。
    store.replace({
      ...store.get(),
      tools: {
        ...(store.get().tools || {}),
        wait: { name: '等待闹钟', durationMin: 20, targetMs: 1200000, status: 'idle', baseMs: 0, startedAt: 0, doneAt: 0 },
      },
    }, 'qa-r35-reset');

    out.ok = out.errors.length === 0;
  } catch (e) {
    out.errors.push({ name: 'exception', pass: false, detail: e && e.message ? e.message : String(e) });
    out.ok = false;
  }
  console.log(JSON.stringify(out));
  return out;
})();
