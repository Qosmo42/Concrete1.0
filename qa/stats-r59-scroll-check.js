/* -59 统计页专项：热力图分档 + 分类占比分组切换时的滚动位移诊断。 */
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (fn, timeout = 15000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(120);
    }
    return null;
  };
  const snap = () => {
    const host = document.querySelector('#page-host');
    const page = document.querySelector('.stats-page');
    const seg = page && page.querySelector('[data-ref="donutGroup"]');
    const card = page && page.querySelector('.donut-card');
    const duo = page && page.querySelector('.stats-duo');
    return {
      top: host ? Math.round(host.scrollTop) : null,
      max: host ? Math.round(host.scrollHeight - host.clientHeight) : null,
      segTop: seg ? Math.round(seg.getBoundingClientRect().top) : null,
      cardH: card ? Math.round(card.getBoundingClientRect().height) : null,
      duoH: duo ? Math.round(duo.getBoundingClientRect().height) : null,
      pageH: page ? Math.round(page.getBoundingClientRect().height) : null,
      active: document.activeElement ? (document.activeElement.getAttribute('data-gp') || document.activeElement.tagName) : '',
      group: (store.get().settings && store.get().settings.ui && store.get().settings.ui.statsDonutGroup) || '',
    };
  };
  const out = { ok: false, steps: [], errors: [] };
  try {
    await waitFor(() => registry.activeId, 15000);
    await sleep(1800);
    registry.activate('stats');
    await waitFor(() => document.querySelector('.stats-page'), 8000);
    await sleep(900);

    const host = document.querySelector('#page-host');
    const page = document.querySelector('.stats-page');
    const seg = page.querySelector('[data-ref="donutGroup"]');
    const heat = page.querySelector('.heat-legend');
    out.legend = heat ? [...heat.querySelectorAll('.heat-cell')].map(x => ({
      cls: x.className,
      bg: getComputedStyle(x).backgroundColor,
      title: x.getAttribute('title') || '',
    })) : null;
    out.heatCells = page.querySelectorAll('.heat-grid .heat-cell:not(.is-blank)').length;
    const levelCounts = {};
    for (const x of page.querySelectorAll('.heat-grid .heat-cell:not(.is-blank)')) {
      const m = (x.className.match(/\blv(\d+)\b/) || [])[1] || '?';
      levelCounts['lv' + m] = (levelCounts['lv' + m] || 0) + 1;
    }
    out.levelCounts = levelCounts;
    out.sessionCount = (store.get().sessions || []).length;

    if (!host || !seg) throw new Error('统计页未就绪');
    const tagBtn = seg.querySelector('[data-gp="tag"]');
    const taskBtn = seg.querySelector('[data-gp="task"]');

    const runAt = async (name, where) => {
      if (where === 'center') seg.scrollIntoView({ block: 'center' });
      else host.scrollTop = where;
      await sleep(350);
      const start = snap();
      out.steps.push({ name: name + '-start', ...start });

      const eventResult = taskBtn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window }));
      out.steps.push({ name: name + '-mousedown', mousedownAllowed: eventResult, ...snap() });

      tagBtn.click();
      await sleep(420);
      out.steps.push({ name: name + '-after-tag', ...snap() });

      taskBtn.click();
      await sleep(420);
      out.steps.push({ name: name + '-after-task', ...snap() });

      tagBtn.click();
      await sleep(420);
      out.steps.push({ name: name + '-after-tag2', ...snap() });
    };

    await runAt('center', 'center');
    await runAt('mid', 900);
    await runAt('bottom', 99999);

    for (let i = 0; i + 5 < out.steps.length; i += 5) {
      out['deltaTag_' + out.steps[i].name] = out.steps[i + 2].top - out.steps[i].top;
      out['deltaTask_' + out.steps[i].name] = out.steps[i + 3].top - out.steps[i + 2].top;
      out['deltaTag2_' + out.steps[i].name] = out.steps[i + 4].top - out.steps[i + 3].top;
      out['mousedownPrevented_' + out.steps[i].name] = out.steps[i + 1].mousedownAllowed === false;
    }
    out.ok = out.steps.every((s, i) => i % 5 === 0 || i % 5 === 1 || Math.abs((s.top || 0) - (out.steps[i - (i % 5)].top || 0)) <= 4)
      && out.steps.some(s => s.mousedownAllowed === false);
  } catch (e) {
    out.errors.push(String(e && e.stack || e));
  }
  return out;
})()
