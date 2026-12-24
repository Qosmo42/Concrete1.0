/* 实验白板：删线与删卡片都即时执行，不再弹确认；Ctrl+Z 仍可撤销。 */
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
  const dialogOpen = () => !!document.querySelector('#dialog-host .dialog');
  const fire = (node, type, init = {}) => node.dispatchEvent(new PointerEvent(type, {
    bubbles: true, cancelable: true, button: 0, pointerId: 41, ...init,
  }));
  const key = (target, k, init = {}) => target.dispatchEvent(new KeyboardEvent('keydown', {
    bubbles: true, cancelable: true, key: k, ...init,
  }));

  try {
    await waitFor(() => window.__ff && window.__ff.registry, 15000);
    const { store, registry } = window.__ff;
    registry.activate('pomodoro');
    await sleep(350);
    store.replace({}, 'qa-whiteboard-delete-reset');
    await sleep(1800);
    registry.setEnabled('whiteboard', false);
    await sleep(300);
    registry.setEnabled('whiteboard', true);
    await sleep(300);

    const ret = registry.activate('whiteboard');
    check('wb-delete-activate', ret === true, ret);
    let page = await waitFor(() => {
      const p = activePage();
      return p && p.classList.contains('wb-page') ? p : null;
    }, 15000);
    check('wb-delete-mounted', !!page, !!page);
    if (!page) throw new Error('whiteboard page not mounted');
    await waitFor(() => boardData().length > 0, 3000);

    const toolbar = page.querySelectorAll('.wb-toolbar-main .btn');
    toolbar[1].click(); // 灵感卡
    await sleep(300);
    toolbar[0].click(); // 流程卡
    await sleep(300);
    let cards = page.querySelectorAll('.wb-node');
    check('wb-delete-seed-cards', cards.length === 2, cards.length);

    // 从灵感卡右端口拖到流程卡，建一条连线
    const sourcePort = cards[0].querySelector('.wb-port.is-right');
    const targetRect = cards[1].getBoundingClientRect();
    const sourceRect = sourcePort.getBoundingClientRect();
    fire(sourcePort, 'pointerdown', { clientX: sourceRect.left + sourceRect.width / 2, clientY: sourceRect.top + sourceRect.height / 2 });
    fire(sourcePort, 'pointermove', { clientX: targetRect.left + targetRect.width / 2, clientY: targetRect.top + targetRect.height / 2 });
    fire(sourcePort, 'pointerup', { clientX: targetRect.left + targetRect.width / 2, clientY: targetRect.top + targetRect.height / 2 });
    await sleep(400);
    check('wb-delete-seed-edge', boardData()[0].edges.length === 1, boardData()[0].edges.length);

    // 删线：点“删线”后必须立即消失，且不出现确认框
    const edgeHit = page.querySelector('.wb-edge-hit');
    fire(edgeHit, 'pointerdown', { detail: 1 });
    fire(edgeHit, 'pointerup', { detail: 1 });
    await sleep(120);
    const edgeTools = page.querySelector('.wb-edge-tools');
    check('wb-delete-edge-tools', !!edgeTools && !edgeTools.hidden, edgeTools && edgeTools.hidden);
    edgeTools.querySelectorAll('.wb-edge-tool')[2].click();
    await sleep(120);
    check('wb-delete-edge-no-confirm', !dialogOpen(), dialogOpen());
    check('wb-delete-edge-immediate', boardData()[0].edges.length === 0 && page.querySelectorAll('.wb-edge').length === 0,
      [boardData()[0].edges.length, page.querySelectorAll('.wb-edge').length]);

    // 撤销恢复连线和卡片
    const viewport = page.querySelector('.wb-viewport');
    viewport.focus();
    key(viewport, 'z', { ctrlKey: true });
    await sleep(450);
    check('wb-delete-edge-undo', boardData()[0].edges.length === 1 && page.querySelectorAll('.wb-edge').length === 1,
      [boardData()[0].edges.length, page.querySelectorAll('.wb-edge').length]);

    // 删卡片：选中流程卡，点工具条“删除”，不弹确认
    let step = page.querySelector('.wb-node.is-step');
    fire(step.querySelector('.wb-card-head'), 'pointerdown', { clientX: 520, clientY: 300 });
    await sleep(150);
    const nodeTools = page.querySelector('.wb-node-tools');
    check('wb-delete-card-tools', !!nodeTools && !nodeTools.hidden, nodeTools && nodeTools.hidden);
    nodeTools.querySelector('.wb-node-tool.is-danger').click();
    await sleep(120);
    check('wb-delete-card-no-confirm', !dialogOpen(), dialogOpen());
    check('wb-delete-card-immediate', boardData()[0].nodes.length === 1 && page.querySelectorAll('.wb-node').length === 1,
      [boardData()[0].nodes.length, page.querySelectorAll('.wb-node').length]);
    check('wb-delete-card-edge-cascade', boardData()[0].edges.length === 0, boardData()[0].edges.length);

    // 撤销恢复卡片和它关联的线
    page.querySelector('.wb-viewport').focus();
    key(page.querySelector('.wb-viewport'), 'z', { ctrlKey: true });
    await sleep(450);
    check('wb-delete-card-undo', boardData()[0].nodes.length === 2 && boardData()[0].edges.length === 1,
      [boardData()[0].nodes.length, boardData()[0].edges.length]);

    // Delete 键路径同样不弹确认
    const idea = page.querySelector('.wb-node.is-idea');
    fire(idea.querySelector('.wb-card-head'), 'pointerdown', { clientX: 480, clientY: 300 });
    await sleep(120);
    page.querySelector('.wb-viewport').focus();
    key(page.querySelector('.wb-viewport'), 'Delete');
    await sleep(120);
    check('wb-delete-key-no-confirm', !dialogOpen(), dialogOpen());
    check('wb-delete-key-immediate', boardData()[0].nodes.length === 1, boardData()[0].nodes.length);
    key(page.querySelector('.wb-viewport'), 'z', { ctrlKey: true });
    await sleep(450);
    check('wb-delete-key-undo', boardData()[0].nodes.length === 2, boardData()[0].nodes.length);

    // 白板本身的删除仍应确认，避免误删整板
    page.querySelector('.wb-tabs-del').click();
    await sleep(150);
    check('wb-delete-board-still-confirms', dialogOpen(), dialogOpen());
    const boardDlg = document.querySelector('#dialog-host .dialog');
    boardDlg && boardDlg.querySelector('.btn-ghost')?.click();
    await sleep(150);

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.ok = false;
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()
