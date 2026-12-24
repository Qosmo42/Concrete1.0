// 实验室三列 / 三行对齐专项：卡片等高，操作栏贴底，拉高文本框后仍同步。
(async () => {
  const R = {};
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  store.replace({}, 'qa-lab-align-reset');
  await sleep(300);
  registry.activate('pomodoro');
  await sleep(900);

  const root = document.querySelector('[data-lab="root"]');
  const blocks = [...(root ? root.querySelectorAll('.lab-block') : [])];
  const actions = blocks.map((b) => b.querySelector('.lab-actions'));
  const buttons = actions.map((a) => a && a.querySelector('.btn'));
  const rows = blocks.map((b) => {
    const input = b.querySelector('.lab-input');
    const second = b.querySelector('.lab-textarea, .lab-compact, .lab-form-hint');
    return {
      inputTop: input ? Math.round(input.getBoundingClientRect().top) : 0,
      secondTop: second ? Math.round(second.getBoundingClientRect().top) : 0,
    };
  });
  const tall = blocks.map((b) => Math.round(b.getBoundingClientRect().height));
  const heads = blocks.map((b) => Math.round((b.querySelector('.lab-block-head')?.getBoundingClientRect().height) || 0));
  const bottoms = blocks.map((b) => Math.round(b.getBoundingClientRect().bottom));
  const buttonBottoms = buttons.map((b) => (b ? Math.round(b.getBoundingClientRect().bottom) : 0));

  const steps = root && root.querySelector('[data-lab="protocol-steps"]');
  if (steps) steps.style.height = '150px';
  await sleep(300);

  const tall2 = blocks.map((b) => Math.round(b.getBoundingClientRect().height));
  const bottoms2 = blocks.map((b) => Math.round(b.getBoundingClientRect().bottom));
  const buttonBottoms2 = buttons.map((b) => (b ? Math.round(b.getBoundingClientRect().bottom) : 0));

  const same = (arr) => arr.every((v) => Math.abs(v - arr[0]) <= 1);
  R.blocks = blocks.length;
  R.inputTops = rows.map((r) => r.inputTop);
  R.secondTops = rows.map((r) => r.secondTop);
  R.headHeights = heads;
  R.heights = tall;
  R.bottoms = bottoms;
  R.buttonBottoms = buttonBottoms;
  R.afterResize = { heights: tall2, bottoms: bottoms2, buttonBottoms: buttonBottoms2 };
  R.sameHead = same(heads);
  R.sameInputRow = same(rows.map((r) => r.inputTop));
  R.sameSecondRow = same(rows.map((r) => r.secondTop));
  R.sameHeight = same(tall);
  R.sameBottom = same(bottoms);
  R.sameButtonBottom = same(buttonBottoms);
  R.afterResizeSameHeight = same(tall2);
  R.afterResizeSameBottom = same(bottoms2);
  R.afterResizeSameButtonBottom = same(buttonBottoms2);
  R.ok = R.blocks === 3 && R.sameHead && R.sameInputRow && R.sameSecondRow
    && R.sameHeight && R.sameBottom && R.sameButtonBottom
    && R.afterResizeSameHeight && R.afterResizeSameBottom && R.afterResizeSameButtonBottom;
  return R;
})();
