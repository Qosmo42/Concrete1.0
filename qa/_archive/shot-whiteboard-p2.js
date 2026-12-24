(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const now = Date.now();
  const boards = [
    {
      id: 'b_shot_lab',
      title: '钙钛矿烧结 · 11-18',
      createdAt: now - 600000,
      updatedAt: now,
      nodes: [
        { id: 'n_shot_a', kind: 'idea', x: 80, y: 60, w: 300, h: 146, done: false, doneAt: 0,
          text: '**样品**：CsPbI3 薄膜\n- 旋涂 2000 rpm\n- 退火 100 °C / 10 min' },
        { id: 'n_shot_b', kind: 'step', x: 80, y: 258, w: 300, h: 132, done: true, doneAt: now - 3600000,
          text: '## 预处理\n- ==研磨 20 min==\n- 称取 0.5 g 样品' },
        { id: 'n_shot_c', kind: 'step', x: 440, y: 130, w: 320, h: 150, done: true, doneAt: now - 1200000,
          text: '## 升温\n1. 先抽真空\n2. 800 °C 保持 2 h' },
        { id: 'n_shot_d', kind: 'idea', x: 440, y: 330, w: 300, h: 108, done: false, doneAt: 0,
          text: '灵感：把尾气峰位也画进流程，下次组会讲。' },
      ],
      edges: [
        { id: 'e_shot_1', from: 'n_shot_a', to: 'n_shot_b', label: '下一步' },
        { id: 'e_shot_2', from: 'n_shot_b', to: 'n_shot_c', label: '升温' },
      ],
    },
    {
      id: 'b_shot_idea',
      title: '灵感速记',
      createdAt: now - 300000,
      updatedAt: now,
      nodes: [
        { id: 'n_shot_e', kind: 'idea', x: 120, y: 90, w: 320, h: 120, done: false, doneAt: 0,
          text: '试试用 **IR** 跟踪尾气组成，和质谱对一下。' },
      ],
      edges: [],
    },
  ];
  const { store, registry } = window.__ff;
  const theme = window.__shotTheme === 'light' ? 'light' : 'dark';
  registry.activate('pomodoro');
  await sleep(180);
  store.replace({
    tools: { whiteboard: { boards } },
    settings: {
      ui: { lastPage: 'whiteboard', whiteboardBoard: 'b_shot_lab', whiteboardGrid: true },
      app: { theme },
    },
  }, 'qa-whiteboard-shot');
  await sleep(350);
  registry.setEnabled('whiteboard', false);
  await sleep(200);
  registry.setEnabled('whiteboard', true);
  await sleep(200);
  registry.activate('whiteboard');
  await sleep(650);
  document.documentElement.dataset.theme = theme;
  const page = document.querySelector('#page-host > .page-host:not(.page-keepalive) .page');
  const fit = page && page.querySelector('button[title="把所有卡片放进视野"]');
  if (fit) fit.click();
  await sleep(250);
  // 截图验收用接近 100% 的缩放，便于检查卡片头与按钮的实际尺寸
  const zoomOut = page && page.querySelector('button[title="缩小"]');
  for (let i = 0; i < 2 && zoomOut; i++) { zoomOut.click(); await sleep(80); }
  await sleep(300);
  return {
    boards: store.get().tools.whiteboard.boards.length,
    cards: page ? page.querySelectorAll('.wb-node').length : 0,
    edges: page ? page.querySelectorAll('.wb-edge').length : 0,
    tabs: page ? page.querySelectorAll('.wb-tab').length : 0,
  };
})()
