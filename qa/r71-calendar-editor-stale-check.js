/* 第二轮回归：时间轴便签编辑器打开后切换选中日期，编辑器必须关闭，避免把旧草稿存到新日期。 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, steps: [] };
  try {
    const { store, registry } = window.__ff;
    store.replace({}, 'qa-calendar-editor-stale');
    await sleep(300);
    registry.activate('calendar');
    const waitFor = async (fn, timeout = 3000) => {
      const started = Date.now();
      while (Date.now() - started < timeout) {
        const v = await fn();
        if (v) return v;
        await sleep(60);
      }
      return null;
    };
    await waitFor(() => document.querySelector('[data-ref="tlAdd"]'), 8000);
    const add = document.querySelector('[data-ref="tlAdd"]');
    if (!add) throw new Error('timeline add button missing');
    add.click();
    await sleep(120);
    const editor = document.querySelector('.tl-editor');
    out.steps.push({ openVisible: !!editor && !editor.hidden, hasText: !!(editor && editor.querySelector('.tl-text')) });
    const text = editor && editor.querySelector('.tl-text');
    if (text) text.value = '跨日旧草稿';

    const cells = Array.from(document.querySelectorAll('.cal-grid button[data-day]'))
      .filter((b) => b.dataset.day && b.dataset.day !== '' && !b.classList.contains('is-selected'));
    if (!cells.length) throw new Error('no other day cell');
    const targetDay = cells[cells.length - 1].dataset.day;
    out.targetDay = targetDay;
    cells[cells.length - 1].click();
    await sleep(120);
    const editor2 = document.querySelector('.tl-editor');
    out.steps.push({
      afterSwitchVisible: !!editor2 && !editor2.hidden,
      stillHasDraftText: !!(editor2 && editor2.querySelector('.tl-text') && editor2.querySelector('.tl-text').value === '跨日旧草稿'),
      selected: document.querySelector('.cal-cell.is-selected') && document.querySelector('.cal-cell.is-selected').dataset.day,
    });

    // 再点一次已选中日期 -> 取消选中，编辑器同样必须关闭。
    const selectedCell = document.querySelector('.cal-cell.is-selected');
    if (selectedCell) selectedCell.click();
    await sleep(120);
    const editor3 = document.querySelector('.tl-editor');
    out.steps.push({
      afterClearVisible: !!editor3 && !editor3.hidden,
      addDisabled: !!document.querySelector('[data-ref="tlAdd"]') && document.querySelector('[data-ref="tlAdd"]').disabled,
      stillSelected: !!document.querySelector('.cal-cell.is-selected'),
    });

    // 选中非今天 -> 打开编辑器 -> 点「回到今天」，旧编辑器必须关闭。
    const today = new Date();
    const todayKey = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
    const other = Array.from(document.querySelectorAll('.cal-grid button[data-day]'))
      .find((b) => b.dataset.day && b.dataset.day !== todayKey);
    if (other) other.click();
    await sleep(100);
    document.querySelector('[data-ref="tlAdd"]').click();
    await sleep(100);
    document.querySelector('[data-ref="calToday"]').click();
    await sleep(120);
    const editor4 = document.querySelector('.tl-editor');
    out.steps.push({ afterTodayVisible: !!editor4 && !editor4.hidden });

    out.ok = out.steps[0].openVisible && !out.steps[1].afterSwitchVisible
      && !out.steps[2].afterClearVisible && out.steps[2].addDisabled && !out.steps[2].stillSelected
      && !out.steps[3].afterTodayVisible;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()
