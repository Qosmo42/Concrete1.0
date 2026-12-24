(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const now = Date.now();
  const boards = [{
    id: 'b_shot_lab',
    title: '钙钛矿烧结 · 11-19',
    createdAt: now - 600000,
    updatedAt: now,
    nodes: [
      { id: 'n_shot_a', kind: 'idea', x: 80, y: 60, w: 300, h: 146, done: false, doneAt: 0,
        text: '**样品**：CsPbI3 薄膜\n- 旋涂 2000 rpm\n- 退火 100 °C / 10 min' },
      { id: 'n_shot_b', kind: 'step', x: 80, y: 258, w: 300, h: 132, done: true, doneAt: now - 3600000,
        text: '## 预处理\n- ==研磨 20 min==\n- 称取 0.5 g 样品' },
      { id: 'n_shot_c', kind: 'step', x: 440, y: 130, w: 320, h: 150, done: true, doneAt: now - 1200000,
        text: '## 升温\n1. 先抽真空\n2. 800 °C 保持 2 h' },
    ],
    edges: [
      { id: 'e_shot_1', from: 'n_shot_a', to: 'n_shot_b', label: '下一步' },
      { id: 'e_shot_2', from: 'n_shot_b', to: 'n_shot_c', label: '升温' },
    ],
  }];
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
  }, 'qa-edge-label-dialog-shot');
  await sleep(350);
  registry.setEnabled('whiteboard', false);
  await sleep(200);
  registry.setEnabled('whiteboard', true);
  await sleep(200);
  registry.activate('whiteboard');
  await sleep(700);
  document.documentElement.dataset.theme = theme;
  const page = document.querySelector('#page-host > .page-host:not(.page-keepalive) .page');
  const fit = page && page.querySelector('button[title="把所有卡片放进视野"]');
  if (fit) fit.click();
  await sleep(300);
  const hit = page && page.querySelector('.wb-edge[data-edge="e_shot_1"] .wb-edge-hit, .wb-edge-hit[data-edge="e_shot_1"]');
  if (hit) {
    hit.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, clientX: 220, clientY: 230 }));
    hit.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, clientX: 220, clientY: 230 }));
    hit.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: 220, clientY: 230 }));
  }
  await sleep(450);
  const del = document.querySelector('.prompt-delete');
  return {
    dialog: !!document.querySelector('.prompt-dialog'),
    deleteButton: del ? del.textContent.trim() : '',
    deleteVisible: del ? !!del.offsetParent : false,
  };
})()
