/* R105 审计：小工具（toolkit）—— 随机数 / 单骰 / 双骰 / 答案之书 / 塔罗抽牌 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry } = window.__ff;
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail: detail === undefined ? '' : detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  const click = (node) => node && node.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));

  for (let i = 0; i < 20 && !document.querySelector('.toolkit-page'); i++) {
    registry.activate('toolkit');
    await sleep(300);
  }
  await sleep(600);
  const page = document.querySelector('.toolkit-page');
  check('小工具页已渲染', !!page);
  if (!page) return out;

  // ---------- 随机数 ----------
  const randomBtn = page.querySelector('[data-ref="randomBtn"]');
  const randomOut = page.querySelector('[data-ref="randomResult"]');
  const randValues = [];
  for (let i = 0; i < 30; i++) { click(randomBtn); randValues.push(Number(randomOut.textContent)); }
  check('随机数都是 0-100 的整数', randValues.every((v) => Number.isInteger(v) && v >= 0 && v <= 100), randValues.slice(0, 8).join(','));
  check('随机数有变化（不是写死）', new Set(randValues).size > 3, new Set(randValues).size);
  check('随机结果去掉空态样式', !randomOut.classList.contains('is-empty'));

  // ---------- 单骰 ----------
  const singleBtn = page.querySelector('[data-ref="singleBtn"]');
  const singleDie = page.querySelector('[data-ref="singleDie"]');
  const singleText = page.querySelector('[data-ref="singleText"]');
  const DOTS = { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6 };
  const singleVals = [];
  let dotOk = true;
  for (let i = 0; i < 25; i++) {
    click(singleBtn);
    const face = singleDie.querySelector('.die-face');
    const v = Number(face && face.dataset.value);
    singleVals.push(v);
    const on = singleDie.querySelectorAll('.die-dot.is-on').length;
    if (!(v >= 1 && v <= 6) || on !== DOTS[v]) dotOk = false;
    if (singleText.textContent !== '掷出了 ' + v + ' 点。') dotOk = false;
  }
  check('单骰结果 1-6', singleVals.every((v) => v >= 1 && v <= 6), singleVals.slice(0, 10).join(','));
  check('单骰点数与文案一致', dotOk);
  check('单骰会换结果', new Set(singleVals).size >= 3, new Set(singleVals).size);

  // ---------- 双骰 ----------
  const doubleBtn = page.querySelector('[data-ref="doubleBtn"]');
  const doubleHost = page.querySelector('[data-ref="doubleDice"]');
  const doubleText = page.querySelector('[data-ref="doubleText"]');
  let doubleOk = true;
  const sums = [];
  for (let i = 0; i < 20; i++) {
    click(doubleBtn);
    const faces = [...doubleHost.querySelectorAll('.die-face')].map((f) => Number(f.dataset.value));
    const m = /掷出了 (\d) \+ (\d) = (\d+)。/.exec(doubleText.textContent);
    if (faces.length !== 2 || !m) { doubleOk = false; continue; }
    const [a, b] = [Number(m[1]), Number(m[2])];
    const s = Number(m[3]);
    if (faces[0] !== a || faces[1] !== b || s !== a + b) doubleOk = false;
    sums.push(s);
  }
  check('双骰两颗都 1-6 且合计正确', doubleOk);
  check('双骰合计落在 2-12', sums.every((s) => s >= 2 && s <= 12), sums.slice(0, 8).join(','));

  // ---------- 答案之书 ----------
  const input = page.querySelector('[data-ref="answerInput"]');
  const pageEl = page.querySelector('[data-ref="answerPage"]');
  const textEl = page.querySelector('[data-ref="answerText"]');
  check('首屏展示第 1 页且有内容', pageEl.textContent === '1' && textEl.textContent.length > 4, pageEl.textContent + ' | ' + textEl.textContent);
  const page1 = textEl.textContent;
  input.value = '1';
  click(page.querySelector('[data-ref="answerOpen"]'));
  check('第 1 页文案稳定映射', textEl.textContent === page1 && page1.indexOf('先把能控制的部分做好') === 0, page1);
  input.value = '500';
  click(page.querySelector('[data-ref="answerOpen"]'));
  check('第 500 页可翻', pageEl.textContent === '500' && textEl.textContent.length > 4, pageEl.textContent + ' | ' + textEl.textContent);
  const page500 = textEl.textContent;
  input.value = '501';
  click(page.querySelector('[data-ref="answerOpen"]'));
  check('第 501 页被拒且页码不变', pageEl.textContent === '500' && textEl.textContent === page500, pageEl.textContent);
  input.value = '0';
  click(page.querySelector('[data-ref="answerOpen"]'));
  check('第 0 页被拒', pageEl.textContent === '500', pageEl.textContent);
  input.value = '2.6';
  click(page.querySelector('[data-ref="answerOpen"]'));
  check('小数页码按四舍五入取整', pageEl.textContent === '3', pageEl.textContent);
  click(page.querySelector('[data-ref="answerRandom"]'));
  const rp = Number(pageEl.textContent);
  check('随便翻一页落在 1-500 且回填输入框', rp >= 1 && rp <= 500 && input.value === String(rp), rp + '/' + input.value);
  const seen = new Set();
  for (let i = 0; i < 40; i++) { click(page.querySelector('[data-ref="answerRandom"]')); seen.add(textEl.textContent); }
  check('随机翻页能覆盖多个答案', seen.size >= 6, seen.size);

  // ---------- 塔罗 ----------
  const overlay = document.querySelector('[data-ref="tarotOverlay"]');
  click(page.querySelector('[data-ref="tarotOpen"]'));
  await sleep(350);
  check('塔罗弹层打开', overlay.classList.contains('is-open') && overlay.getAttribute('aria-hidden') === 'false' && document.body.classList.contains('tarot-open'));
  check('洗出 7 张牌', overlay.querySelectorAll('.tarot-pick-card').length === 7, overlay.querySelectorAll('.tarot-pick-card').length);
  const fanRot = [...overlay.querySelectorAll('.tarot-pick-card')].map((c) => c.style.getPropertyValue('--rot'));
  check('扇形角度左右对称', fanRot[0] === '-12deg' && fanRot[6] === '12deg' && fanRot[3] === '0deg', fanRot.join(','));
  click(overlay.querySelectorAll('.tarot-pick-card')[2]);
  await sleep(300);
  check('翻牌进入解读态', !!overlay.querySelector('.tarot-reveal') && overlay.querySelectorAll('.tarot-pick-card').length === 0);
  const badge = overlay.querySelector('.tarot-orient-badge');
  check('正逆位标记存在', !!badge && ['正位', '逆位'].includes(badge.textContent), badge && badge.textContent);
  check('牌名与牌义都有', (overlay.querySelector('.tarot-reading h3') || {}).textContent.length > 0 && (overlay.querySelector('.tarot-meaning') || {}).textContent.length > 6);
  check('解读区获得焦点', document.activeElement && document.activeElement.classList.contains('tarot-reading'));
  click([...overlay.querySelectorAll('button')].find((b) => b.textContent === '再洗一张'));
  await sleep(300);
  check('再洗一张回到选牌态', overlay.querySelectorAll('.tarot-pick-card').length === 7 && !overlay.querySelector('.tarot-reveal'));
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await sleep(300);
  check('Esc 关闭弹层', !overlay.classList.contains('is-open') && !document.body.classList.contains('tarot-open'));

  out.ok = out.errors.length === 0;
  return out;
})()
