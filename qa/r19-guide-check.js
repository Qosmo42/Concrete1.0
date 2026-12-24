/* 新手引导专项：从设置页重新打开，检查六屏标题、内容、下一步和完成按钮。 */
(async () => {
  const { registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const waitFor = async (fn, timeout = 12000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(120);
    }
    return null;
  };
  const out = { ok: false, steps: [], errors: [] };
  try {
    await waitFor(() => registry.activeId, 15000);
    await sleep(1400);
    registry.activate('settings');
    await waitFor(() => document.querySelector('.settings-page'), 8000);
    await sleep(500);
    const open = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === '重新打开');
    if (!open) throw new Error('找不到新手引导「重新打开」按钮');
    open.click();
    const dlg = await waitFor(() => document.querySelector('.guide-dialog'), 4000);
    if (!dlg) throw new Error('引导弹窗没有打开');
    const rect = dlg.getBoundingClientRect();
    out.fitsViewport = rect.top >= 0 && rect.left >= 0
      && rect.bottom <= window.innerHeight + 1 && rect.right <= window.innerWidth + 1;

    const next = () => [...dlg.querySelectorAll('button')].find((b) => /下一步|开始使用/.test(b.textContent));
    const prev = () => [...dlg.querySelectorAll('button')].find((b) => b.textContent.trim() === '上一步');
    const visibleStep = () => {
      const step = dlg.querySelector('.guide-step');
      return {
        title: step?.querySelector('h3')?.textContent.trim() || '',
        body: step?.querySelector('p')?.textContent.trim() || '',
        tip: step?.querySelector('.guide-tip')?.textContent.trim() || '',
        next: next()?.textContent.trim() || '',
        prevVisible: prev() ? getComputedStyle(prev()).visibility : '',
        dots: dlg.querySelectorAll('.guide-dot').length,
        on: dlg.querySelectorAll('.guide-dot.is-on').length,
      };
    };

    for (let i = 0; i < 6; i++) {
      out.steps.push(visibleStep());
      if (i < 5) {
        next().click();
        await sleep(160);
      }
    }
    out.countOk = out.steps.length === 6;
    out.dotsOk = out.steps.every((s) => s.dots === 6 && s.on === 1);
    out.titles = out.steps.map((s) => s.title);
    out.titlesOk = ['专注', '任务', '倒数日', '便签', '小森林', '挑战中心']
      .every((key) => out.titles.some((t) => t.includes(key)));
    out.bodyOk = out.steps.every((s) => s.body.length >= 40 && s.tip.length >= 8);
    out.lastButtonOk = out.steps[5].next === '开始使用';
    out.prevOk = out.steps[0].prevVisible === 'hidden'
      && out.steps.slice(1).every((s) => s.prevVisible === 'visible');
    next().click();
    await sleep(220);
    out.closedOk = !document.querySelector('.guide-dialog');
    out.ok = out.countOk && out.dotsOk && out.titlesOk && out.bodyOk
      && out.lastButtonOk && out.prevOk && out.closedOk && out.fitsViewport;
    out.checks = [
      { name: '六步', pass: out.countOk, detail: out.titles.join(' / ') },
      { name: '六个圆点同步', pass: out.dotsOk },
      { name: '六模块标题齐全', pass: out.titlesOk, detail: out.titles.join(' / ') },
      { name: '正文与提示不为空', pass: out.bodyOk },
      { name: '末屏为开始使用', pass: out.lastButtonOk },
      { name: '上一步显隐正确', pass: out.prevOk },
      { name: '完成后关闭', pass: out.closedOk },
      { name: '弹窗不超出窗口', pass: out.fitsViewport },
    ];
  } catch (e) {
    out.errors.push(String(e && e.stack || e));
  }
  return out;
})()
