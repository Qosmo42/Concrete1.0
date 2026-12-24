/* -126 主题与布局专项：深色等待闹钟、深色计数器、计数器在双骰子右侧、日历时间轴最大 350%。 */
(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  const waitFor = async (fn, timeout = 12000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(120);
    }
    return null;
  };
  const pageOf = () => {
    const roots = [...document.querySelectorAll('#page-host > .page-host')].filter(x => !x.classList.contains('page-keepalive'));
    return roots.length ? roots[roots.length - 1].querySelector('.page') : null;
  };
  const rgb = (value) => {
    const m = String(value || '').match(/rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/);
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
  };
  const darkEnough = (value, max = 90) => {
    const c = rgb(value);
    return !!c && c[0] < max && c[1] < max && c[2] < max;
  };
  const brightEnough = (value, min = 150) => {
    const c = rgb(value);
    return !!c && (c[0] + c[1] + c[2]) / 3 > min;
  };
  const pad = (n) => String(n).padStart(2, '0');
  const dayKey = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());

  try {
    await waitFor(() => window.__ff && window.__ff.registry && window.__ff.theme, 12000);
    const { store, registry, theme } = window.__ff;
    registry.activate('pomodoro');
    await sleep(300);
    store.replace({}, 'qa-r126-theme-reset');
    await sleep(1000);

    const data = store.get();
    data.settings = data.settings || {};
    data.settings.app = data.settings.app || {};
    data.settings.app.theme = 'dark';
    data.tools = data.tools || {};
    data.tools.waits = [{
      id: 'w_qa_r126', name: '等待烘箱升温', durationMin: 50,
      status: 'idle', baseMs: 0, startedAt: 0, doneAt: 0, createdAt: Date.now(),
    }];
    data.tools.counter = { value: 128, updatedAt: Date.now() };
    store.replace(data, 'qa-r126-theme-seed');
    theme.apply('dark');
    await sleep(700);

    // 1) 深色等待闹钟
    registry.activate('pomodoro');
    const waitItem = await waitFor(() => document.querySelector('.tools-wait-item'), 10000);
    check('wait-item-mounted', !!waitItem, !!waitItem);
    if (waitItem) {
      const style = getComputedStyle(waitItem);
      check('wait-item-dark-bg', darkEnough(style.backgroundColor, 80), style.backgroundColor);
      const name = waitItem.querySelector('.tools-wait-name');
      const clock = waitItem.querySelector('.tools-clock');
      check('wait-name-readable', !!name && brightEnough(getComputedStyle(name).color, 130), name && getComputedStyle(name).color);
      check('wait-clock-readable', !!clock && brightEnough(getComputedStyle(clock).color, 150), clock && getComputedStyle(clock).color);
      check('wait-clock-50', !!clock && clock.textContent.includes('50:00'), clock && clock.textContent.trim());
      const toolsWrap = document.querySelector('.pomo-tools');
      check('wait-wrap-dark', !!toolsWrap && getComputedStyle(toolsWrap).backgroundImage.includes('26, 39, 31'),
        toolsWrap && getComputedStyle(toolsWrap).backgroundImage);
      const phase = waitItem.querySelector('.tools-item-phase');
      check('wait-phase-visible', !!phase && brightEnough(getComputedStyle(phase).color, 120), phase && getComputedStyle(phase).color);
    }

    // 2) 计数器在双骰子右侧，且缩小
    registry.activate('toolkit');
    const counter = await waitFor(() => document.querySelector('.tool-counter-card'), 10000);
    check('counter-mounted', !!counter, !!counter);
    if (counter) {
      const doubleCard = counter.previousElementSibling;
      check('counter-after-double', !!doubleCard && !!doubleCard.querySelector('[data-ref="doubleBtn"]'),
        doubleCard && doubleCard.querySelector('[data-ref="doubleBtn"]')?.className);
      const cr = counter.getBoundingClientRect();
      const dr = doubleCard.getBoundingClientRect();
      const grid = document.querySelector('.tool-grid').getBoundingClientRect();
      check('counter-same-row', Math.abs(cr.top - dr.top) < 4, [cr.top, dr.top]);
      check('counter-right-of-double', cr.left > dr.left + 40, [dr.left, dr.right, cr.left]);
      check('counter-half-width', cr.width < grid.width * 0.62, [cr.width, grid.width]);
      check('counter-height-aligned', Math.abs(cr.height - dr.height) < 3,
        [Math.round(cr.height), Math.round(dr.height)]);
      const num = counter.querySelector('.tool-counter-num');
      const numSize = num && parseFloat(getComputedStyle(num).fontSize);
      check('counter-number-smaller', numSize > 0 && numSize <= 52, numSize);
      const cardStyle = getComputedStyle(counter);
      check('counter-dark-bg', cardStyle.backgroundImage.includes('29, 45, 35'), cardStyle.backgroundImage);
      check('counter-number-readable', !!num && brightEnough(getComputedStyle(num).color, 100), num && getComputedStyle(num).color);
      check('counter-value-kept', !!num && num.textContent.trim() === '128', num && num.textContent.trim());
    }

    // 3) 日历时间轴最大 350%
    const day = new Date();
    day.setHours(10, 0, 0, 0);
    const key = dayKey(day);
    const d2 = store.get();
    d2.settings.app.theme = 'dark';
    d2.sessions = [{
      id: 'qa-r126-focus', kind: 'focus', start: day.getTime(), end: day.getTime() + 30 * 60000,
      min: 30, taskId: '', taskTitle: '350% 缩放测试', completed: true,
    }];
    d2.timelineNotes = {};
    d2.timelineNotes[key] = [{ id: 'qa-r126-note', start: 11 * 60, end: 11 * 60 + 30, text: '缩放便签', color: 'amber' }];
    store.replace(d2, 'qa-r126-calendar-seed');
    theme.apply('dark');
    await sleep(500);
    registry.activate('calendar');
    const scroll = await waitFor(() => document.querySelector('[data-ref="tlScroll"]'), 10000);
    const stage = document.querySelector('[data-ref="tlStage"]');
    const zoom = document.querySelector('[data-ref="tlZoom"]');
    check('calendar-timeline-mounted', !!scroll && !!stage && !!zoom, !!scroll);
    if (scroll && stage && zoom) {
      const rect = scroll.getBoundingClientRect();
      const hourHeight = () => parseFloat(stage.style.height || '0') / 24;
      check('calendar-default-100', zoom.textContent.includes('100%'), zoom.textContent);
      for (let i = 0; i < 14; i++) {
        scroll.dispatchEvent(new WheelEvent('wheel', {
          deltaY: -600, ctrlKey: true, bubbles: true, cancelable: true,
          clientY: rect.top + rect.height / 2,
        }));
        await sleep(40);
      }
      await sleep(260);
      check('calendar-max-hour-203', Math.abs(hourHeight() - 203) < 0.2, hourHeight());
      check('calendar-max-350', zoom.textContent.includes('350%'), zoom.textContent);
      check('calendar-max-stage', Math.abs(parseFloat(stage.style.height) - 24 * 203) < 6, stage.style.height);
      check('calendar-max-half-ticks', stage.querySelectorAll('.tl-line.is-half').length === 24,
        stage.querySelectorAll('.tl-line.is-half').length);
    }

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()
