/* R90 空状态与关闭按钮：没有在种植物时只在正中显示一行字（无按钮），以及右上角关闭 */
(async () => {
  const ff = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    out.checks.push({ name, pass: !!pass, detail });
    if (!pass) out.errors.push({ name, detail });
  };
  const root = () => document.querySelector('.focus-mode');
  try {
    const base = ff.store.get();
    ff.store.replace({ ...base, garden: { ...base.garden, current: null } });
    ff.focusMode.open();
    await sleep(450);
    const el = root();
    const empty = el.querySelector('.fm-empty');
    check('empty-open', el.dataset.open === '1' && empty.hidden === false, el.dataset.open + '/' + empty.hidden);
    const lines = empty.querySelectorAll('.fm-empty-line');
    check('empty-one-line', lines.length === 1, 'lines=' + lines.length);
    check('empty-text', lines.length === 1 && /今天的地还空着/.test(lines[0].textContent), lines.length ? lines[0].textContent : '');
    check('empty-no-button', !empty.querySelector('button'), 'btn=' + !!empty.querySelector('button'));
    check('empty-no-title', !empty.querySelector('h2, .fm-empty-title'), 'title');
    const eR = empty.getBoundingClientRect();
    const sR = el.querySelector('.fm-stage').getBoundingClientRect();
    const cR = el.querySelector('.fm-clock').getBoundingClientRect();
    const lineR = lines.length === 1 ? lines[0].getBoundingClientRect() : null;
    // 这一行现在压在舞台底部居中：横向与舞台同轴，纵向紧贴时钟上沿（舞台下沿往上一点）
    check('empty-above-clock', !!lineR
      && Math.abs((lineR.left + lineR.width / 2) - (sR.left + sR.width / 2)) < 3
      && lineR.bottom <= cR.top
      && lineR.bottom > cR.top - Math.max(50, sR.height * 0.16)
      && lineR.top > sR.top + sR.height * 0.7,
    lineR ? Math.round(lineR.left + lineR.width / 2) + '/' + Math.round(lineR.bottom) + ' clockTop=' + Math.round(cR.top) : 'no-line');
    check('empty-box-full', Math.abs(eR.top - sR.top) < 3 && Math.abs(eR.height - sR.height) < 3,
      Math.round(eR.top) + '/' + Math.round(eR.height));
    check('empty-line-visible', lines.length === 1 && lines[0].getBoundingClientRect().height > 10,
      lines.length ? Math.round(lines[0].getBoundingClientRect().height) : 0);

    // 右上角 × 关闭
    check('reopen', el.dataset.open === '1', el.dataset.open);
    el.querySelector('.fm-exit').click();
    await sleep(320);
    check('exit-btn-closes', el.dataset.open === '0' && !document.getElementById('shell').hasAttribute('inert'), el.dataset.open);
    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()
