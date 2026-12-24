/* 第三轮时间轴专项：Ctrl + 滚轮缩放、鼠标锚点保持、刻度密度切换、非 Ctrl 滚轮不误触。 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };
  const waitFor = async (fn, timeout = 8000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(60);
    }
    return null;
  };
  const pad = (n) => String(n).padStart(2, '0');
  const dayKey = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  try {
    const { store, registry } = window.__ff;
    const day = new Date();
    day.setHours(10, 0, 0, 0);
    const key = dayKey(day);
    store.replace({
      sessions: [{
        id: 'qa-r73-focus',
        kind: 'focus',
        start: day.getTime(),
        end: day.getTime() + 30 * 60000,
        min: 30,
        taskId: '',
        taskTitle: '缩放测试专注',
        completed: true,
      }],
      timelineNotes: {
        [key]: [{ id: 'qa-r73-note', start: 11 * 60, end: 11 * 60 + 45, text: '缩放测试便签', color: 'amber' }],
      },
    }, 'qa-r73-zoom-seed');
    await sleep(500);

    registry.activate('calendar');
    const scroll = await waitFor(() => document.querySelector('[data-ref="tlScroll"]'), 10000);
    if (!scroll) throw new Error('timeline scroll missing');
    const stage = document.querySelector('[data-ref="tlStage"]');
    const axis = document.querySelector('[data-ref="tlAxis"]');
    const zoom = document.querySelector('[data-ref="tlZoom"]');
    if (!stage || !axis || !zoom) throw new Error('timeline refs missing');
    await sleep(700);

    const hourHeight = () => parseFloat(stage.style.height || '0') / 24;
    const labels = () => [...axis.querySelectorAll('.tl-hour')].map(n => n.textContent);
    const halfLabels = () => axis.querySelectorAll('.tl-hour.is-half').length;
    const gridLines = () => stage.querySelectorAll('.tl-line').length;
    const halfLines = () => stage.querySelectorAll('.tl-line.is-half').length;

    check('default-100', zoom.textContent.includes('100%'), zoom.textContent);
    check('default-hour-height', Math.abs(hourHeight() - 58) < 0.01, hourHeight());
    check('default-stage-height', Math.abs(parseFloat(stage.style.height) - 24 * 58) < 0.01, stage.style.height);
    check('default-labels', labels().length === 25 && labels()[0] === '00:00' && labels()[24] === '24', labels());
    check('default-grid', gridLines() === 24, gridLines());
    check('blocks-rendered', !!stage.querySelector('.tl-block.tl-focus') && !!stage.querySelector('.tl-block.tl-note'), '');

    // 放大到 30 分钟刻度，并检查鼠标下的时间点没有漂移。
    scroll.scrollTop = 240;
    await sleep(80);
    const rect = scroll.getBoundingClientRect();
    const anchorY = rect.height / 2;
    const minuteBefore = (scroll.scrollTop + anchorY) / (hourHeight() / 60);
    const zoomIn = new WheelEvent('wheel', {
      deltaY: -500, ctrlKey: true, bubbles: true, cancelable: true, clientY: rect.top + anchorY,
    });
    const zoomInPrevented = !scroll.dispatchEvent(zoomIn);
    await sleep(180);
    check('ctrl-wheel-prevented', zoomInPrevented, zoomInPrevented);
    check('zoom-in-height', hourHeight() > 120, hourHeight());
    check('zoom-in-hint', zoom.textContent.includes('%') && !zoom.textContent.includes('100%'), zoom.textContent);
    check('zoom-in-half-hour-labels', labels().length === 49 && halfLabels() === 24, { labels: labels().length, half: halfLabels() });
    check('zoom-in-half-hour-grid', gridLines() === 48 && halfLines() === 24, { lines: gridLines(), half: halfLines() });
    const minuteAfter = (scroll.scrollTop + anchorY) / (hourHeight() / 60);
    check('zoom-anchor-stable', Math.abs(minuteAfter - minuteBefore) < 2, { minuteBefore, minuteAfter });

    // 非 Ctrl 滚轮只滚动，不缩放。
    const beforePlain = hourHeight();
    const plain = new WheelEvent('wheel', {
      deltaY: -500, ctrlKey: false, bubbles: true, cancelable: true, clientY: rect.top + anchorY,
    });
    const plainPrevented = !scroll.dispatchEvent(plain);
    await sleep(120);
    check('plain-wheel-not-prevented', !plainPrevented, plainPrevented);
    check('plain-wheel-no-zoom', Math.abs(hourHeight() - beforePlain) < 0.01, { before: beforePlain, after: hourHeight() });

    // 缩小到下限，刻度自动降为每 3 小时一格。
    const zoomOut = new WheelEvent('wheel', {
      deltaY: 1200, ctrlKey: true, bubbles: true, cancelable: true, clientY: rect.top + anchorY,
    });
    scroll.dispatchEvent(zoomOut);
    await sleep(180);
    check('zoom-out-min-height', hourHeight() >= 26 && hourHeight() <= 30, hourHeight());
    check('zoom-out-tick-step', labels().length === 9 && labels()[1] === '03:00', labels());
    check('zoom-out-no-half', halfLabels() === 0, halfLabels());
    check('zoom-out-grid-hourly', gridLines() === 24, gridLines());
    check('zoom-out-hint', zoom.textContent.includes('%'), zoom.textContent);

    // 再放大：先回到 2 小时刻度，再回到 1 小时刻度，确认刻度可逆。
    const mid = new WheelEvent('wheel', {
      deltaY: -260, ctrlKey: true, bubbles: true, cancelable: true, clientY: rect.top + anchorY,
    });
    scroll.dispatchEvent(mid);
    await sleep(160);
    check('zoom-back-two-hour-tick', labels().length === 13, { labels: labels().length, height: hourHeight() });

    const back = new WheelEvent('wheel', {
      deltaY: -200, ctrlKey: true, bubbles: true, cancelable: true, clientY: rect.top + anchorY,
    });
    scroll.dispatchEvent(back);
    await sleep(160);
    check('zoom-back-one-hour-tick', labels().length === 25, { labels: labels().length, height: hourHeight() });

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()
