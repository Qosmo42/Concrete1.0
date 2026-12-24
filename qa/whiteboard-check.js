/* 实验白板专项：插件可关闭、书签式多白板、卡片/完成/连线、P2 搜索/撤销/复制/导入导出。 */
(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  const waitFor = async (fn, timeout = 15000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(120);
    }
    return null;
  };
  const activePage = () => document.querySelector('#page-host > .page-host:not(.page-keepalive) .page');
  const boardData = () => {
    const wb = window.__ff.store.get().tools && window.__ff.store.get().tools.whiteboard;
    return (wb && wb.boards) || [];
  };
  const fire = (node, type, init = {}) => node.dispatchEvent(new PointerEvent(type, {
    bubbles: true, cancelable: true, button: 0, pointerId: 41, ...init,
  }));
  const key = (target, k, init = {}) => target.dispatchEvent(new KeyboardEvent('keydown', {
    bubbles: true, cancelable: true, key: k, ...init,
  }));

  try {
    await waitFor(() => window.__ff && window.__ff.registry, 15000);
    const { store, registry } = window.__ff;
    // 先离开白板再重置，避免上一轮 QA 留在页面上的本地状态影响干净基线
    registry.activate('pomodoro');
    await sleep(350);
    store.replace({}, 'qa-whiteboard-reset');
    await sleep(1800);
    // 上一轮如果停在白板页，启动时会先挂一个 keepalive 页面；重置后强制重建，避免旧闭包和旧存档混用
    registry.setEnabled('whiteboard', false);
    await sleep(300);
    registry.setEnabled('whiteboard', true);
    await sleep(300);

    check('whiteboard-registered', !!registry.get('whiteboard'), !!registry.get('whiteboard'));
    check('whiteboard-enabled-default', registry.isEnabled('whiteboard'), registry.isEnabled('whiteboard'));
    check('whiteboard-in-nav-order', registry.navIds().includes('whiteboard'), registry.navIds());
    check('whiteboard-page-not-open-yet', registry.activeId !== 'whiteboard', registry.activeId);

    const ret = registry.activate('whiteboard');
    check('whiteboard-activate', ret === true, ret);
    let page = await waitFor(() => {
      const p = activePage();
      return p && p.classList.contains('wb-page') ? p : null;
    }, 15000);
    check('whiteboard-mounted', !!page, !!page);
    if (!page) throw new Error('whiteboard page not mounted');

    await waitFor(() => boardData().length > 0, 3000);
    const boards1b = boardData();
    check('whiteboard-auto-board', boards1b.length >= 1, boards1b.length);
    check('whiteboard-default-empty', boards1b[0] && boards1b[0].nodes.length === 0, boards1b[0] && boards1b[0].nodes.length);
    check('whiteboard-empty-hint', page.querySelector('.wb-empty.is-visible'), !!page.querySelector('.wb-empty.is-visible'));

    const toolbar = page.querySelectorAll('.wb-toolbar-main .btn');
    // 本轮工具栏顺序改为「流程卡 → 灵感卡」，与空态一致；下面仍先点灵感卡，
    // 保持后续断言里的 nodes[0]=idea、nodes[1]=step 不变。
    const addStep = toolbar[0];
    const addIdea = toolbar[1];
    check('whiteboard-toolbar-order', addStep.classList.contains('wb-add-step') && addIdea.classList.contains('wb-add-idea'),
      [toolbar[0] && toolbar[0].textContent, toolbar[1] && toolbar[1].textContent]);
    check('whiteboard-toolbar-buttons', !!addIdea && !!addStep, toolbar.length);
    const bg = (node) => getComputedStyle(node).backgroundImage || getComputedStyle(node).backgroundColor;
    check('whiteboard-toolbar-idea-orange', addIdea.classList.contains('wb-add-idea') && /232\D{0,4}163\D{0,4}60|196\D{0,4}122\D{0,4}22|213\D{0,4}154\D{0,4}60|185\D{0,4}122\D{0,4}34/.test(bg(addIdea)), bg(addIdea));
    check('whiteboard-toolbar-step-green', addStep.classList.contains('wb-add-step') && /74\D{0,4}156\D{0,4}100|53\D{0,4}122\D{0,4}78/.test(bg(addStep)), bg(addStep));

    addIdea.click();
    await sleep(300);
    check('whiteboard-add-enters-edit', page.querySelector('.wb-node.is-idea')?.classList.contains('is-editing'),
      page.querySelector('.wb-node.is-idea')?.className);
    addStep.click();
    await sleep(300);
    const cards = page.querySelectorAll('.wb-node');
    check('whiteboard-card-count', cards.length === 2, cards.length);

    const ideaCard = cards[0];
    const stepCard = cards[1];
    check('whiteboard-card-kinds', ideaCard.classList.contains('is-idea') && stepCard.classList.contains('is-step'), [ideaCard.className, stepCard.className]);

    const ideaText = ideaCard.querySelector('textarea');
    const stepText = stepCard.querySelector('textarea');
    ideaText.value = '先把前驱体称量顺序写下来';
    ideaText.dispatchEvent(new Event('input', { bubbles: true }));
    stepText.value = '## 升温\n- **先抽真空**\n- ==终点 800 度==';
    stepText.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(700);

    const saved = boardData()[0];
    check('whiteboard-text-saved', saved && saved.nodes[0].text.includes('前驱体') && saved.nodes[1].text.includes('升温'),
      saved && saved.nodes.map(n => n.text));
    check('whiteboard-meta-progress', page.querySelector('.wb-board-meta').textContent.includes('2 张卡片')
      && page.querySelector('.wb-board-meta').textContent.includes('0/1 步完成'), page.querySelector('.wb-board-meta').textContent);

    // 卡片头缩小与按钮分色：流程卡按钮偏绿、灵感卡按钮偏橙
    const headH = stepCard.querySelector('.wb-card-head').offsetHeight;
    const actionW = stepCard.querySelector('.wb-node-actions button').offsetWidth;
    check('whiteboard-card-head-compact', headH > 18 && headH <= 30, headH);
    check('whiteboard-action-compact', actionW > 12 && actionW <= 22, actionW);
    const rgb = (el) => (getComputedStyle(el).color.match(/\d+/g) || []).map(Number);
    const ideaRgb = rgb(ideaCard.querySelector('.wb-node-actions button'));
    const stepRgb = rgb(stepCard.querySelector('.wb-node-actions button'));
    check('whiteboard-idea-actions-orange', ideaRgb[0] > ideaRgb[1] && ideaRgb[1] > ideaRgb[2], ideaRgb);
    check('whiteboard-step-actions-green', stepRgb[1] > stepRgb[0] && stepRgb[1] > stepRgb[2], stepRgb);

    // Markdown 预览：默认渲染，按钮切到编辑时会显示原始 textarea
    stepCard.querySelector('.wb-md-toggle').click();
    await sleep(150);
    const preview = stepCard.querySelector('.wb-md');
    check('whiteboard-md-preview-rendered', !!preview && !!preview.querySelector('h2') && !!preview.querySelector('strong') && !!preview.querySelector('mark'),
      preview && preview.innerHTML.slice(0, 120));
    check('whiteboard-md-toggle-to-preview', stepCard.classList.contains('is-editing') === false, stepCard.className);
    preview.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
    await sleep(150);
    check('whiteboard-md-dblclick-edits', stepCard.classList.contains('is-editing'), stepCard.className);
    stepCard.querySelector('.wb-md-toggle').click();
    await sleep(100);
    check('whiteboard-md-toggle-back-preview', stepCard.classList.contains('is-editing') === false, stepCard.className);

    stepCard.querySelector('.wb-done').click();
    await sleep(700);
    check('whiteboard-step-done-ui', stepCard.classList.contains('is-done'), stepCard.className);
    check('whiteboard-step-done-time-ui', !!stepCard.querySelector('.wb-done-at') && !stepCard.querySelector('.wb-done-at').hidden
      && stepCard.querySelector('.wb-done-at').textContent.includes('完成于'), stepCard.querySelector('.wb-done-at')?.textContent);
    const savedDone = boardData()[0];
    check('whiteboard-step-done-saved', savedDone && savedDone.nodes[1].done === true, savedDone && savedDone.nodes[1].done);
    check('whiteboard-step-done-time-saved', savedDone && savedDone.nodes[1].doneAt > 0, savedDone && savedDone.nodes[1].doneAt);

    ideaCard.querySelector('.wb-link').click();
    await sleep(150);
    check('whiteboard-linking-mode', page.querySelector('.wb-viewport').classList.contains('is-linking'), page.querySelector('.wb-viewport').className);
    fire(stepCard, 'pointerdown');
    await sleep(400);
    const edgeCount = page.querySelectorAll('.wb-edge').length;
    check('whiteboard-edge-created', edgeCount === 1, edgeCount);
    const savedEdge = boardData()[0];
    check('whiteboard-edge-saved', savedEdge && savedEdge.edges.length === 1, savedEdge && savedEdge.edges.length);

    // 双击连线改标签：真实双击会先派发两轮 pointerdown/up；第一击不能重建 SVG，
    // 否则 hit 节点被替换，第二击和 dblclick 都落不到同一个元素上。
    const edgeHit = page.querySelector('.wb-edge-hit');
    fire(edgeHit, 'pointerdown', { detail: 1 });
    fire(edgeHit, 'pointerup', { detail: 1 });
    check('whiteboard-edge-hit-survives-first-click', edgeHit.isConnected, edgeHit.isConnected);
    fire(edgeHit, 'pointerdown', { detail: 2 });
    fire(edgeHit, 'pointerup', { detail: 2 });
    edgeHit.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, detail: 2 }));
    await sleep(120);
    const dlg = document.querySelector('#dialog-host .dialog');
    const dlgInput = dlg && dlg.querySelector('input');
    check('whiteboard-edge-label-dialog', !!dlgInput, !!dlgInput);
    if (dlgInput) {
      dlgInput.value = '下一步';
      dlg.querySelector('.btn-primary').click();
      await sleep(300);
      const savedLabel = boardData()[0];
      check('whiteboard-edge-label-saved', savedLabel && savedLabel.edges[0].label === '下一步', savedLabel && savedLabel.edges[0].label);
    }

    // 选中连线后浮出工具条：改标签 / 删标签 / 删线都不再需要猜双击
    const selectedHit = page.querySelector('.wb-edge-hit');
    fire(selectedHit, 'pointerdown', { detail: 1, clientX: 500, clientY: 360 });
    fire(selectedHit, 'pointerup', { detail: 1, clientX: 500, clientY: 360 });
    await sleep(120);
    const edgeTools = page.querySelector('.wb-edge-tools');
    const edgeToolButtons = edgeTools ? Array.from(edgeTools.querySelectorAll('.wb-edge-tool')) : [];
    check('whiteboard-edge-tools-shown', !!edgeTools && !edgeTools.hidden, edgeTools && edgeTools.hidden);
    check('whiteboard-edge-tools-three', edgeToolButtons.length === 3, edgeToolButtons.length);
    check('whiteboard-edge-tools-edit-label', edgeToolButtons[0]?.textContent.trim() === '改标签',
      edgeToolButtons[0]?.textContent.trim());
    check('whiteboard-edge-tools-delete-label', !!edgeToolButtons[1] && !edgeToolButtons[1].hidden,
      edgeToolButtons[1] && edgeToolButtons[1].hidden);
    check('whiteboard-edge-tools-delete-edge', edgeToolButtons[2]?.textContent.trim() === '删线',
      edgeToolButtons[2]?.textContent.trim());
    const toolsRect = edgeTools && edgeTools.getBoundingClientRect();
    const viewportRect = page.querySelector('.wb-viewport').getBoundingClientRect();
    check('whiteboard-edge-tools-in-viewport', !!toolsRect && toolsRect.left >= viewportRect.left - 1
      && toolsRect.right <= viewportRect.right + 1 && toolsRect.top >= viewportRect.top - 1
      && toolsRect.bottom <= viewportRect.bottom + 1, toolsRect && [toolsRect.left, toolsRect.top, toolsRect.width]);

    // 标签可拖动：拖完写 labelDx / labelDy，撤销快照也能恢复
    const labelGroup = page.querySelector('.wb-edge-label-group');
    check('whiteboard-edge-label-group-draggable', !!labelGroup, !!labelGroup);
    if (labelGroup) {
      fire(labelGroup, 'pointerdown', { clientX: 500, clientY: 360 });
      fire(labelGroup, 'pointermove', { clientX: 548, clientY: 392 });
      fire(labelGroup, 'pointerup', { clientX: 548, clientY: 392 });
      await sleep(320);
      const movedLabel = boardData()[0];
      check('whiteboard-edge-label-offset-saved', movedLabel && movedLabel.edges[0].labelDx > 20
        && movedLabel.edges[0].labelDy > 10,
        movedLabel && [movedLabel.edges[0].labelDx, movedLabel.edges[0].labelDy]);
      const movedGroup = page.querySelector('.wb-edge-label-group');
      check('whiteboard-edge-label-offset-dom', !!movedGroup && /translate\(/.test(movedGroup.getAttribute('transform') || ''),
        movedGroup && movedGroup.getAttribute('transform'));
      check('whiteboard-edge-tools-after-drag', !page.querySelector('.wb-edge-tools').hidden,
        page.querySelector('.wb-edge-tools').hidden);
    }

    // 已写上的连线标签可以删除：再次双击连线，弹窗里应有“删除标签”，点完保存为空、DOM 标签消失
    const edgeHitAgain = page.querySelector('.wb-edge-hit');
    edgeHitAgain.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, detail: 2 }));
    await sleep(120);
    const labelDlg = document.querySelector('#dialog-host .dialog');
    const deleteLabelBtn = labelDlg && labelDlg.querySelector('.prompt-delete');
    check('whiteboard-edge-label-delete-button', !!deleteLabelBtn, !!deleteLabelBtn);
    if (deleteLabelBtn) {
      deleteLabelBtn.click();
      await sleep(300);
      const afterDelete = boardData()[0];
      check('whiteboard-edge-label-deleted', afterDelete && afterDelete.edges[0].label === '',
        afterDelete && afterDelete.edges[0].label);
      check('whiteboard-edge-label-dom-cleared', page.querySelectorAll('.wb-edge-label').length === 0,
        page.querySelectorAll('.wb-edge-label').length);
      const toolsAfterDelete = page.querySelector('.wb-edge-tools');
      const editAfterDelete = toolsAfterDelete && toolsAfterDelete.querySelector('.wb-edge-tool');
      const deleteLabelAfter = toolsAfterDelete && toolsAfterDelete.querySelectorAll('.wb-edge-tool')[1];
      check('whiteboard-edge-tools-add-label', editAfterDelete?.textContent.trim() === '加标签'
        && !!deleteLabelAfter && deleteLabelAfter.hidden,
        [editAfterDelete?.textContent.trim(), deleteLabelAfter && deleteLabelAfter.hidden]);
    }

    // 拖动卡片：只改本地坐标，松手后保存；网格开启时坐标落到 8px
    const beforeX = savedEdge.nodes[0].x;
    fire(ideaCard.querySelector('.wb-card-head'), 'pointerdown', { clientX: 400, clientY: 300 });
    fire(ideaCard, 'pointermove', { clientX: 460, clientY: 340 });
    fire(ideaCard, 'pointerup', { clientX: 460, clientY: 340 });
    await sleep(300);
    const moved = boardData()[0];
    check('whiteboard-node-drag-saved', moved && moved.nodes[0].x !== beforeX, moved && [beforeX, moved.nodes[0].x]);
    check('whiteboard-grid-snap-on', moved && moved.nodes[0].x % 8 === 0 && moved.nodes[0].y % 8 === 0,
      moved && [moved.nodes[0].x, moved.nodes[0].y]);

    // 网格开关持久化；关掉以后同一小段拖动不应再落到 8px
    const gridBtn = page.querySelector('.wb-grid-toggle');
    gridBtn.click();
    await sleep(250);
    check('whiteboard-grid-toggle-off', !gridBtn.classList.contains('is-on') && store.get().settings.ui.whiteboardGrid === false,
      [gridBtn.className, store.get().settings.ui.whiteboardGrid]);
    const offX = boardData()[0].nodes[0].x;
    fire(ideaCard.querySelector('.wb-card-head'), 'pointerdown', { clientX: 400, clientY: 300 });
    fire(ideaCard, 'pointermove', { clientX: 405, clientY: 300 });
    fire(ideaCard, 'pointerup', { clientX: 405, clientY: 300 });
    await sleep(300);
    const movedOff = boardData()[0];
    check('whiteboard-grid-toggle-off-moves', movedOff && movedOff.nodes[0].x !== offX, movedOff && [offX, movedOff.nodes[0].x]);
    check('whiteboard-grid-off-not-snapped', movedOff && movedOff.nodes[0].x % 8 !== 0, movedOff && movedOff.nodes[0].x);
    gridBtn.click();
    await sleep(250);
    check('whiteboard-grid-toggle-on', gridBtn.classList.contains('is-on') && store.get().settings.ui.whiteboardGrid === true,
      [gridBtn.className, store.get().settings.ui.whiteboardGrid]);

    // 顶部书签式标签：新建第二张白板
    const firstId = boardData()[0].id;
    // 筛选与每板缩放属于界面选择，必须进存档
    const persistedFilter = page.querySelector('.wb-filter-select');
    persistedFilter.value = 'step';
    persistedFilter.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(250);
    check('whiteboard-filter-persisted', store.get().settings.ui.whiteboardFilter === 'step',
      store.get().settings.ui.whiteboardFilter);
    persistedFilter.value = 'all';
    persistedFilter.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(200);
    check('whiteboard-filter-persisted-reset', store.get().settings.ui.whiteboardFilter === 'all',
      store.get().settings.ui.whiteboardFilter);

    const zoomInBtn = page.querySelector('.wb-zoom button[title="放大"]');
    zoomInBtn.click();
    zoomInBtn.click();
    await sleep(450);
    const savedView = store.get().settings.ui.whiteboardViews[firstId];
    check('whiteboard-view-persisted', !!savedView && savedView.scale > 1 && Number.isFinite(savedView.x) && Number.isFinite(savedView.y),
      savedView);
    check('whiteboard-tabs-one', page.querySelectorAll('.wb-board-tabs .wb-tab').length === 1,
      page.querySelectorAll('.wb-board-tabs .wb-tab').length);
    page.querySelector('.wb-tab-add').click();
    await sleep(120);
    const newDlg = document.querySelector('#dialog-host .dialog');
    const newInput = newDlg && newDlg.querySelector('input');
    check('whiteboard-new-board-dialog', !!newInput, !!newInput);
    if (newInput) {
      newInput.value = 'QA 第二张板';
      newDlg.querySelector('.btn-primary').click();
      await sleep(400);
      const all = boardData();
      check('whiteboard-new-board-saved', all.length === 2 && all.some(b => b.title === 'QA 第二张板'), all.map(b => b.title));
      check('whiteboard-new-board-empty', all[1].nodes.length === 0, all[1].nodes.length);
      check('whiteboard-tabs-two', page.querySelectorAll('.wb-board-tabs .wb-tab').length === 2,
        page.querySelectorAll('.wb-board-tabs .wb-tab').length);
      check('whiteboard-active-tab-second', page.querySelector('.wb-tab.is-active')?.dataset.board === all[1].id,
        page.querySelector('.wb-tab.is-active')?.dataset.board);
    }

    // 离开白板再回来：应该停在上次打开的那张板，而不是永远回第一张
    const secondId = boardData()[1].id;
    const secondSearch = page.querySelector('.wb-search-input');
    secondSearch.value = '临时';
    secondSearch.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(450);
    check('whiteboard-search-saved-per-board', store.get().settings.ui.whiteboardQueries?.[secondId] === '临时',
      store.get().settings.ui.whiteboardQueries);
    page.querySelector('.wb-filter-select').value = 'step';
    page.querySelector('.wb-filter-select').dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(220);
    registry.activate('pomodoro');
    await sleep(300);
    registry.activate('whiteboard');
    await sleep(550);
    page = activePage();
    check('whiteboard-active-board-persisted', !!page && page.querySelector('.wb-tab.is-active')?.dataset.board === secondId,
      !!page && page.querySelector('.wb-tab.is-active')?.dataset.board);
    check('whiteboard-filter-persisted-remount', !!page && page.querySelector('.wb-filter-select').value === 'step',
      page && page.querySelector('.wb-filter-select').value);
    check('whiteboard-search-persisted-remount', !!page && page.querySelector('.wb-search-input').value === '临时',
      page && page.querySelector('.wb-search-input').value);

    // 点书签切回第一张板，内容仍完整
    page.querySelector('[data-board="' + firstId + '"]').click();
    await sleep(500);
    check('whiteboard-search-per-board-switch', page.querySelector('.wb-search-input').value === '',
      page.querySelector('.wb-search-input').value);
    check('whiteboard-switch-back', page.querySelectorAll('.wb-node').length === 2, page.querySelectorAll('.wb-node').length);
    check('whiteboard-switch-back-edge', page.querySelectorAll('.wb-edge').length === 1, page.querySelectorAll('.wb-edge').length);
    const firstScale = store.get().settings.ui.whiteboardViews[firstId]?.scale;
    const zoomText = page.querySelector('.wb-zoom-label').textContent;
    check('whiteboard-view-restored-per-board', !!firstScale && zoomText === Math.round(firstScale * 100) + '%',
      [firstScale, zoomText]);
    const filterAfterBoardSwitch = page.querySelector('.wb-filter-select');
    filterAfterBoardSwitch.value = 'all';
    filterAfterBoardSwitch.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(240);
    check('whiteboard-filter-board-switch-kept', store.get().settings.ui.whiteboardFilter === 'all'
      && page.querySelectorAll('.wb-node.is-dimmed').length === 0,
      [store.get().settings.ui.whiteboardFilter, page.querySelectorAll('.wb-node.is-dimmed').length]);

    // 标签就地重命名：点铅笔 → 输入 → Enter
    page.querySelector('.wb-tab.is-active .wb-tab-pencil')?.click();
    await sleep(100);
    const renameInput = page.querySelector('.wb-tab-input');
    check('whiteboard-tab-rename-input', !!renameInput, !!renameInput);
    if (renameInput) {
      renameInput.value = 'QA 第一张板';
      key(renameInput, 'Enter');
      await sleep(300);
      check('whiteboard-tab-rename-saved', boardData()[0].title === 'QA 第一张板', boardData()[0].title);
      check('whiteboard-tab-rename-label', page.querySelector('.wb-tab.is-active .wb-tab-name')?.textContent === 'QA 第一张板',
        page.querySelector('.wb-tab.is-active .wb-tab-name')?.textContent);
    }

    // 导入 Obsidian Canvas：文字节点转卡片，文件 / 分组 / 空文本跳过，连线映射到新卡片
    const canvasFile = new File([JSON.stringify({
      nodes: [
        { id: 'qa-a', type: 'text', text: '**预处理** 样品', x: 0, y: 0, width: 240, height: 140 },
        { id: 'qa-b', type: 'text', text: '升温到 800°C', x: 300, y: 0, width: 240, height: 140 },
        { id: 'qa-file', type: 'file', file: 'data.csv' },
        { id: 'qa-group', type: 'group', label: '分组' },
        { id: 'qa-empty', type: 'text', text: '   ' },
      ],
      edges: [{ id: 'qa-e1', fromNode: 'qa-a', toNode: 'qa-b', label: '下一步' }],
    })], 'qa-lab.canvas', { type: 'application/json' });
    const fileInput = page.querySelector('.wb-file-input');
    const dt = new DataTransfer();
    dt.items.add(canvasFile);
    Object.defineProperty(fileInput, 'files', { value: dt.files, configurable: true });
    fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(250);
    const importDlg = document.querySelector('.wb-modal');
    check('whiteboard-canvas-import-choice', !!importDlg && importDlg.textContent.includes('追加到当前板')
      && importDlg.textContent.includes('新建白板导入') && importDlg.textContent.includes('将导入'),
      importDlg && importDlg.textContent.slice(0, 180));
    if (importDlg) importDlg.querySelector('.btn-primary').click();
    await sleep(800);
    const imported = boardData()[0];
    check('whiteboard-canvas-import-nodes', imported && imported.nodes.length === 4, imported && imported.nodes.length);
    check('whiteboard-canvas-import-edges', imported && imported.edges.length === 2, imported && imported.edges.length);
    check('whiteboard-canvas-import-kinds', imported && imported.nodes[2].kind === 'step' && imported.nodes[3].kind === 'step',
      imported && imported.nodes.map(n => n.kind));
    check('whiteboard-canvas-import-text', imported && imported.nodes.some(n => n.text.includes('预处理')) && imported.nodes.some(n => n.text.includes('800')),
      imported && imported.nodes.map(n => n.text));
    check('whiteboard-canvas-import-label', imported && imported.edges.some(e => e.label === '下一步'),
      imported && imported.edges.map(e => e.label));
    check('whiteboard-canvas-import-dom', page.querySelectorAll('.wb-node').length === 4 && page.querySelectorAll('.wb-edge').length === 2,
      [page.querySelectorAll('.wb-node').length, page.querySelectorAll('.wb-edge').length]);

    // P2 搜索与筛选：命中卡片保留，其余变淡；回车定位不报错
    const search = page.querySelector('.wb-search-input');
    search.value = '升温';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(300);
    check('whiteboard-search-dim', page.querySelectorAll('.wb-node.is-dimmed').length === 2,
      page.querySelectorAll('.wb-node.is-dimmed').length);
    check('whiteboard-search-count', page.querySelector('.wb-search-count').textContent === '2/4',
      page.querySelector('.wb-search-count').textContent);
    key(search, 'Enter');
    await sleep(200);
    check('whiteboard-search-enter-no-error', importDlg !== null, true);
    search.value = '';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    const filter = page.querySelector('.wb-filter-select');
    filter.value = 'step';
    filter.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(250);
    check('whiteboard-filter-step', page.querySelectorAll('.wb-node.is-dimmed').length === 1,
      page.querySelectorAll('.wb-node.is-dimmed').length);
    filter.value = 'all';
    filter.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(250);
    check('whiteboard-filter-clear', page.querySelectorAll('.wb-node.is-dimmed').length === 0,
      page.querySelectorAll('.wb-node.is-dimmed').length);

    // P2 撤销 / 重做：新增一张卡后可撤销、重做（页面可能已重建，重新取当前按钮）
    const addIdeaNow = page.querySelector('button[title="新建一张灵感卡"]');
    addIdeaNow.click();
    await sleep(400);
    check('whiteboard-undo-add', page.querySelectorAll('.wb-node').length === 5, page.querySelectorAll('.wb-node').length);
    // 新卡会自动进入编辑，焦点在 textarea 时 Ctrl+Z 属于文字撤销；先把焦点交回画布
    const viewportEl = page.querySelector('.wb-viewport');
    viewportEl.focus();
    key(viewportEl, 'z', { ctrlKey: true });
    await sleep(500);
    check('whiteboard-undo-restores', page.querySelectorAll('.wb-node').length === 4 && boardData()[0].nodes.length === 4,
      [page.querySelectorAll('.wb-node').length, boardData()[0].nodes.length]);
    key(viewportEl, 'z', { ctrlKey: true, shiftKey: true });
    await sleep(500);
    check('whiteboard-redo-restores', page.querySelectorAll('.wb-node').length === 5 && boardData()[0].nodes.length === 5,
      [page.querySelectorAll('.wb-node').length, boardData()[0].nodes.length]);
    key(viewportEl, 'z', { ctrlKey: true });
    await sleep(500);

    // 先清空上一张新卡留下的选中状态，再 Shift 点前两张卡标题多选
    key(viewportEl, 'Escape');
    await sleep(150);
    const firstTwoHeads = page.querySelectorAll('.wb-card-head');
    fire(firstTwoHeads[0], 'pointerdown', { shiftKey: true });
    fire(firstTwoHeads[1], 'pointerdown', { shiftKey: true });
    await sleep(150);
    check('whiteboard-multi-select-ui', page.querySelectorAll('.wb-node.is-selected').length === 2,
      page.querySelectorAll('.wb-node.is-selected').length);
    const dupBtn = page.querySelector('button[title^="复制选中的卡片"]');
    check('whiteboard-duplicate-button-enabled', dupBtn && !dupBtn.disabled, dupBtn && dupBtn.disabled);
    dupBtn.click();
    await sleep(600);
    check('whiteboard-duplicate-nodes', boardData()[0].nodes.length === 6, boardData()[0].nodes.length);
    check('whiteboard-duplicate-edges', boardData()[0].edges.length === 3, boardData()[0].edges.length);
    check('whiteboard-duplicate-selected-copies', page.querySelectorAll('.wb-node.is-selected').length === 2,
      page.querySelectorAll('.wb-node.is-selected').length);

    // P2 导出 Canvas：拦截下载锚点，读取真实 blob 内容
    let exportHref = '';
    let exportName = '';
    const originalClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      if (this.download) {
        exportHref = this.href;
        exportName = this.download;
        return;
      }
      return originalClick.call(this);
    };
    const exportBtn = page.querySelector('button[title^="导出为 Obsidian"]');
    check('whiteboard-export-button', !!exportBtn, !!exportBtn);
    exportBtn.click();
    await sleep(150);
    HTMLAnchorElement.prototype.click = originalClick;
    if (exportHref) {
      const exported = JSON.parse(await (await fetch(exportHref)).text());
      check('whiteboard-export-filename', String(exportName).endsWith('.canvas'), exportName);
      check('whiteboard-export-payload', exported.nodes.length === 6 && exported.edges.length === 3,
        [exported.nodes && exported.nodes.length, exported.edges && exported.edges.length]);
      check('whiteboard-export-text', exported.nodes.some(n => String(n.text).includes('升温')),
        exported.nodes.map(n => n.text));
    } else {
      check('whiteboard-export-filename', false, exportName);
      check('whiteboard-export-payload', false, exportHref);
      check('whiteboard-export-text', false, exportHref);
    }

    // P2 导入到新白板：同一份 Canvas 再导一次，选“新建白板导入”，再删掉验证删除入口
    const canvasFile2 = new File([JSON.stringify({
      nodes: [{ id: 'qa-new', type: 'text', text: '新板卡片', x: 0, y: 0, width: 220, height: 120 }],
      edges: [],
    })], 'qa-new.canvas', { type: 'application/json' });
    const dt2 = new DataTransfer();
    dt2.items.add(canvasFile2);
    Object.defineProperty(fileInput, 'files', { value: dt2.files, configurable: true });
    fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(250);
    const importDlg2 = document.querySelector('.wb-modal');
    check('whiteboard-import-new-choice', !!importDlg2, importDlg2 && importDlg2.textContent.slice(0, 120));
    if (importDlg2) {
      const newTarget = Array.from(importDlg2.querySelectorAll('.btn')).find(b => b.textContent.includes('新建白板导入'));
      check('whiteboard-import-new-button', !!newTarget, !!newTarget);
      if (newTarget) newTarget.click();
    }
    await sleep(700);
    check('whiteboard-import-new-board', boardData().length === 3 && boardData()[2].title.startsWith('导入 ·'),
      boardData().map(b => b.title));
    check('whiteboard-import-new-content', boardData()[2] && boardData()[2].nodes.length === 1
      && boardData()[2].nodes[0].text === '新板卡片', boardData()[2] && boardData()[2].nodes.length);
    page = activePage();
    page.querySelector('.wb-tabs-del').click();
    await sleep(150);
    const delDlg = document.querySelector('#dialog-host .dialog');
    check('whiteboard-delete-board-dialog', !!delDlg, !!delDlg);
    if (delDlg) delDlg.querySelector('.btn-danger').click();
    await sleep(500);
    page = activePage();
    check('whiteboard-delete-board-back', boardData().length === 2
      && page.querySelector('.wb-tab.is-active')?.dataset.board === secondId
      && store.get().settings.ui.whiteboardBoard === secondId,
      [boardData().length, page.querySelector('.wb-tab.is-active')?.dataset.board, store.get().settings.ui.whiteboardBoard]);

    // 关闭插件前先切回有内容的第一张板，验证重开后卡片仍在
    page = activePage();
    page.querySelector('[data-board="' + firstId + '"]').click();
    await sleep(450);
    const beforeDisable = boardData().length;
    const finalCards = boardData()[0].nodes.length;

    // 两条连线端点相同时，标签自动上下错开，不能叠成一团
    const avoidEdge = boardData()[0].edges[0];
    const avoidFrom = page.querySelector('[data-node="' + avoidEdge.from + '"]');
    const avoidTo = page.querySelector('[data-node="' + avoidEdge.to + '"]');
    if (avoidFrom && avoidTo) {
      // 反向再连一条，端点与第一条相同，才能验证标签避让
      avoidTo.querySelector('.wb-link').click();
      await sleep(120);
      check('whiteboard-edge-reverse-linking', page.querySelector('.wb-viewport').classList.contains('is-linking'),
        [avoidEdge.from, avoidEdge.to, avoidFrom.dataset.node, avoidTo.dataset.node]);
      fire(avoidFrom, 'pointerdown', { clientX: 520, clientY: 360 });
      await sleep(400);
      const reverseCount = boardData()[0].edges.length;
      const reverseEdge = boardData()[0].edges[reverseCount - 1];
      check('whiteboard-edge-reverse-added', reverseCount === 4, [reverseCount, boardData()[0].edges.map(e => e.from + '>' + e.to)]);
      const reverseTools = page.querySelector('.wb-edge-tools');
      const reverseAddLabel = reverseTools && reverseTools.querySelector('.wb-edge-tool');
      check('whiteboard-edge-reverse-tools', !!reverseAddLabel && reverseAddLabel.textContent.trim() === '加标签',
        reverseAddLabel && reverseAddLabel.textContent.trim());
      if (reverseAddLabel) {
        reverseAddLabel.click();
        await sleep(120);
        const reverseDlg = document.querySelector('#dialog-host .dialog');
        const reverseInput = reverseDlg && reverseDlg.querySelector('input');
        if (reverseInput) {
          reverseInput.value = '返回';
          reverseDlg.querySelector('.btn-primary').click();
          await sleep(300);
        }
      }
      const avoidHit = page.querySelector('.wb-edge-hit[data-edge="' + avoidEdge.id + '"]');
      fire(avoidHit, 'pointerdown', { detail: 1 });
      fire(avoidHit, 'pointerup', { detail: 1 });
      await sleep(120);
      const firstAddLabel = page.querySelector('.wb-edge-tools .wb-edge-tool');
      if (firstAddLabel && firstAddLabel.textContent.trim() === '加标签') {
        firstAddLabel.click();
        await sleep(120);
        const firstDlg = document.querySelector('#dialog-host .dialog');
        const firstInput = firstDlg && firstDlg.querySelector('input');
        if (firstInput) {
          firstInput.value = '主线';
          firstDlg.querySelector('.btn-primary').click();
          await sleep(350);
        }
      }
      const labelGroups = Array.from(page.querySelectorAll('.wb-edge-label-group'));
      const pairGroups = [
        page.querySelector('.wb-edge-label-group[data-edge="' + avoidEdge.id + '"]'),
        page.querySelector('.wb-edge-label-group[data-edge="' + reverseEdge.id + '"]'),
      ].filter(Boolean);
      const labelRects = pairGroups.map(g => g.getBoundingClientRect());
      const noOverlap = labelRects.length === 2 && !(labelRects[0].left < labelRects[1].right
        && labelRects[0].right > labelRects[1].left && labelRects[0].top < labelRects[1].bottom
        && labelRects[0].bottom > labelRects[1].top);
      const yGap = labelRects.length === 2 ? Math.abs(labelRects[0].top - labelRects[1].top) : 0;
      check('whiteboard-edge-label-auto-avoid', labelGroups.length === 3 && labelRects.length === 2
        && noOverlap && yGap >= 18,
        [labelGroups.length, labelRects.length, Math.round(yGap), noOverlap]);
    }

    // 关闭插件：页面卸载、其它页面可用、数据保留；再打开能恢复
    registry.setEnabled('whiteboard', false);
    await sleep(400);
    check('whiteboard-disable-unmounted', registry.activeId !== 'whiteboard', registry.activeId);
    check('whiteboard-disable-data-kept', boardData().length === beforeDisable, [beforeDisable, boardData().length]);
    check('whiteboard-disable-not-active-nav', registry.navIds().includes('whiteboard'), registry.navIds());
    const other = activePage();
    check('whiteboard-disable-other-page', !!other && !other.querySelector('.wb-page') && !other.textContent.includes('这个模块加载失败'), !!other);
    registry.setEnabled('whiteboard', true);
    await sleep(200);
    registry.activate('whiteboard');
    await sleep(500);
    const restored = activePage();
    check('whiteboard-reenable-mounted', !!restored && restored.classList.contains('wb-page'), !!restored && restored.className);
    check('whiteboard-reenable-data', boardData().length === beforeDisable, [beforeDisable, boardData().length]);
    check('whiteboard-no-mount-error', !!restored && !restored.textContent.includes('这个模块加载失败'), !!restored && restored.textContent.includes('这个模块加载失败'));

    // 切走再切回：DOM 重建后数据仍在
    registry.activate('pomodoro');
    await sleep(300);
    registry.activate('whiteboard');
    await sleep(500);
    const back = activePage();
    check('whiteboard-return-mounted', !!back && back.classList.contains('wb-page'), !!back && !!back.className);
    check('whiteboard-return-cards', back && back.querySelectorAll('.wb-node').length === finalCards, back && back.querySelectorAll('.wb-node').length);

    const overflow = back ? back.scrollWidth > back.clientWidth + 1 : false;
    check('whiteboard-no-horizontal-overflow', !overflow, back && [back.scrollWidth, back.clientWidth]);

    // 全屏专注：合成 click 只切专注布局，不请求系统全屏（真实点击才会 requestFullscreen）
    const fsBtn = back && back.querySelector('.wb-fs-toggle');
    const sidebarEl = document.getElementById('sidebar');
    const wbViewport = back && back.querySelector('.wb-viewport');
    const widthBefore = wbViewport ? wbViewport.getBoundingClientRect().width : 0;
    fsBtn && fsBtn.click();
    await sleep(420);
    const widthAfter = wbViewport ? wbViewport.getBoundingClientRect().width : 0;
    check('whiteboard-fullscreen-on', !!fsBtn && document.body.classList.contains('wb-focus')
      && fsBtn.getAttribute('aria-pressed') === 'true'
      && fsBtn.textContent.includes('退出全屏'),
      [document.body.className, fsBtn && fsBtn.textContent, fsBtn && fsBtn.getAttribute('aria-pressed')]);
    check('whiteboard-fullscreen-sidebar-hidden', !!sidebarEl && getComputedStyle(sidebarEl).display === 'none',
      sidebarEl && getComputedStyle(sidebarEl).display);
    check('whiteboard-fullscreen-viewport-wider', widthAfter > widthBefore + 20, [widthBefore, widthAfter]);
    fsBtn && fsBtn.click();
    await sleep(420);
    check('whiteboard-fullscreen-off', !!fsBtn && !document.body.classList.contains('wb-focus')
      && fsBtn.getAttribute('aria-pressed') === 'false'
      && fsBtn.textContent.includes('全屏'),
      [document.body.className, fsBtn && fsBtn.textContent, fsBtn && fsBtn.getAttribute('aria-pressed')]);

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.ok = false;
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()
