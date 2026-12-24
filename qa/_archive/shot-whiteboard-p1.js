/* 白板 P1 截图：Markdown 预览、流程/灵感卡、连线与网格开关。 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const page = document.querySelector('#page-host > .page-host:not(.page-keepalive) .page');
  if (!page || !page.classList.contains('wb-page')) throw new Error('whiteboard page missing');

  // 卡片不够就补两张，随后把三张卡填成 Markdown 内容
  while (page.querySelectorAll('.wb-node').length < 3) {
    const add = page.querySelectorAll('.wb-toolbar-main .btn')[page.querySelectorAll('.wb-node').length === 0 ? 1 : 0];
    if (!add) break;
    add.click();
    await sleep(180);
  }

  const texts = [
    '## 预处理\n- **研磨** 20 min\n- ==记录粒度==\n- 称取 0.5 g 样品',
    '灵感：把尾气峰位也画进流程，下次组会讲。',
    '### 升温\n1. 先抽真空\n2. 800 °C 保持 2 h',
  ];
  const cards = Array.from(page.querySelectorAll('.wb-node')).slice(0, 3);
  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    const input = card.querySelector('textarea');
    if (input) {
      input.value = texts[i];
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    if (card.classList.contains('is-editing')) {
      const toggle = card.querySelector('.wb-md-toggle');
      if (toggle) toggle.click();
    }
  }
  await sleep(500);

  const grid = page.querySelector('.wb-grid-toggle');
  if (grid && !grid.classList.contains('is-on')) grid.click();
  const fit = Array.from(page.querySelectorAll('.wb-toolbar-main .btn')).find((b) => b.title === '把所有卡片放进视野');
  if (fit) fit.click();
  await sleep(500);

  return {
    cards: page.querySelectorAll('.wb-node').length,
    edges: page.querySelectorAll('.wb-edge').length,
    markdown: !!page.querySelector('.wb-md mark'),
    grid: page.querySelector('.wb-grid-toggle')?.classList.contains('is-on'),
  };
})()
