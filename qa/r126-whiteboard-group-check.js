/* -126 白板专项：双击空白新建流程卡、Shift 多选分组、分组整体拖动、四边到四边显式端口、线宽与顶部色条。 */
(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  const waitFor = async (fn, timeout = 12000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(120);
    }
    return null;
  };
  const pageOf = () => {
    const roots = [...document.querySelectorAll('#page-host > .page-host')].filter(x => !x.classList.contains('page-keepalive'));
    return roots.length ? roots[roots.length - 1].querySelector('.page') : null;
  };
  const fire = (node, type, init = {}) => node.dispatchEvent(new PointerEvent(type, {
    bubbles: true, cancelable: true, button: 0, pointerId: 61, ...init,
  }));
  const center = (node) => {
    const r = node.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, rect: r };
  };
  const boardData = () => {
    const wb = window.__ff.store.get().tools && window.__ff.store.get().tools.whiteboard;
    return (wb && wb.boards) || [];
  };
  const cardOf = (page, id) => page.querySelector('.wb-node[data-node="' + id + '"]');

  try {
    await waitFor(() => window.__ff && window.__ff.registry, 12000);
    const { store, registry } = window.__ff;
    registry.activate('pomodoro');
    await sleep(300);
    store.replace({}, 'qa-r126-wb-reset');
    await sleep(1200);
    registry.setEnabled('whiteboard', false);
    await sleep(200);
    registry.setEnabled('whiteboard', true);
    await sleep(200);
    registry.activate('whiteboard');
    await sleep(800);
    const page = await waitFor(() => pageOf() && pageOf().classList.contains('wb-page') ? pageOf() : null, 10000);
    check('wb-mounted', !!page, !!page);
    if (!page) throw new Error('whiteboard page not mounted');
    await waitFor(() => boardData().length > 0, 3000);
    check('wb-start-empty', boardData()[0].nodes.length === 0, boardData()[0].nodes.length);

    const viewport = page.querySelector('.wb-viewport');
    const vr = viewport.getBoundingClientRect();

    // 1) 双击空白：默认生成流程卡并进入编辑
    viewport.dispatchEvent(new MouseEvent('dblclick', {
      bubbles: true, cancelable: true, detail: 2, clientX: vr.left + 95, clientY: vr.top + 95,
    }));
    await sleep(450);
    let b = boardData()[0];
    check('wb-dblclick-add-one', b.nodes.length === 1, b.nodes.length);
    check('wb-dblclick-kind-step', b.nodes[0] && b.nodes[0].kind === 'step', b.nodes[0] && b.nodes[0].kind);
    const firstCard = b.nodes[0] && cardOf(page, b.nodes[0].id);
    check('wb-dblclick-editing', !!firstCard && !!firstCard.querySelector('textarea'), firstCard && firstCard.className);
    const firstTa = firstCard && firstCard.querySelector('textarea');
    if (firstTa) {
      firstTa.value = '第一步';
      firstTa.dispatchEvent(new Event('input', { bubbles: true }));
      firstTa.dispatchEvent(new Event('blur', { bubbles: true }));
    }
    await sleep(250);

    // 2) 再加一张流程卡，拖开两卡
    const buttons = page.querySelectorAll('.wb-toolbar-main .btn');
    buttons[0].click();
    await sleep(300);
    const ta2 = page.querySelector('.wb-node textarea');
    if (ta2) {
      ta2.value = '第二步';
      ta2.dispatchEvent(new Event('input', { bubbles: true }));
      ta2.dispatchEvent(new Event('blur', { bubbles: true }));
    }
    await sleep(300);
    b = boardData()[0];
    check('wb-two-cards', b.nodes.length === 2, b.nodes.length);
    let cards = [...page.querySelectorAll('.wb-node:not(.is-group)')];
    const dragTargetCard = cards.find(c => c.dataset.node !== b.nodes[0].id);
    const dragHead = center(dragTargetCard.querySelector('.wb-card-head'));
    fire(dragTargetCard, 'pointerdown', { clientX: dragHead.x, clientY: dragHead.y });
    fire(dragTargetCard, 'pointermove', { clientX: dragHead.x + 330, clientY: dragHead.y + 70 });
    fire(dragTargetCard, 'pointerup', { clientX: dragHead.x + 330, clientY: dragHead.y + 70 });
    await sleep(450);
    b = boardData()[0];
    const n0 = b.nodes[0];
    const n1 = b.nodes[1];
    check('wb-cards-separated-model', !!n0 && !!n1 && n1.x - n0.x > 220, n0 && n1 && [n0.x, n1.x]);

    // 3) Shift 多选两张卡，点“分组”
    const c0 = cardOf(page, n0.id);
    const c1 = cardOf(page, n1.id);
    const p0 = center(c0.querySelector('.wb-card-head'));
    fire(c0, 'pointerdown', { clientX: p0.x, clientY: p0.y, shiftKey: true });
    fire(c0, 'pointerup', { clientX: p0.x, clientY: p0.y, shiftKey: true });
    await sleep(250);
    check('wb-two-selected', page.querySelectorAll('.wb-node.is-selected:not(.is-group)').length === 2,
      page.querySelectorAll('.wb-node.is-selected:not(.is-group)').length);
    const groupBtn = page.querySelector('.wb-group-btn');
    check('wb-group-btn-enabled', !!groupBtn && !groupBtn.disabled, groupBtn && groupBtn.disabled);
    groupBtn.click();
    await sleep(500);
    b = boardData()[0];
    const group = b.nodes.find(n => n.kind === 'group');
    check('wb-group-created-model', !!group && b.nodes.length === 3, group && [group.kind, b.nodes.length]);
    const groupCard = group && page.querySelector('.wb-node.is-group[data-node="' + group.id + '"]');
    check('wb-group-created-dom', !!groupCard, !!groupCard);
    check('wb-group-count', !!groupCard && groupCard.querySelector('.wb-group-count').textContent.includes('2'),
      groupCard && groupCard.querySelector('.wb-group-count').textContent);
    check('wb-group-behind-cards', !!groupCard && page.querySelector('.wb-groups').firstElementChild === groupCard,
      page.querySelector('.wb-groups').firstElementChild && page.querySelector('.wb-groups').firstElementChild.className);
    check('wb-group-selected', !!groupCard && groupCard.classList.contains('is-selected'), groupCard && groupCard.className);

    // 4) 拖分组标题：分组框和两张卡一起移动
    const beforeGroup = { gx: group.x, gy: group.y, ax: n0.x, bx: n1.x };
    const head = groupCard.querySelector('.wb-group-head');
    const hp = center(head);
    fire(head, 'pointerdown', { clientX: hp.x, clientY: hp.y });
    fire(head, 'pointermove', { clientX: hp.x + 46, clientY: hp.y + 32 });
    fire(head, 'pointerup', { clientX: hp.x + 46, clientY: hp.y + 32 });
    await sleep(500);
    b = boardData()[0];
    const g2 = b.nodes.find(n => n.id === group.id);
    const a2 = b.nodes.find(n => n.id === n0.id);
    const b2 = b.nodes.find(n => n.id === n1.id);
    const gdx = g2 ? g2.x - beforeGroup.gx : 0;
    const gdy = g2 ? g2.y - beforeGroup.gy : 0;
    const adx = a2 ? a2.x - beforeGroup.ax : 0;
    const bdx = b2 ? b2.x - beforeGroup.bx : 0;
    check('wb-group-drag-group', !!g2 && gdx > 0 && gdy > 0,
      g2 && [beforeGroup.gx, beforeGroup.gy, g2.x, g2.y]);
    check('wb-group-drag-children', !!a2 && !!b2 && adx === gdx && bdx === gdx,
      a2 && b2 && [beforeGroup.ax, beforeGroup.bx, a2.x, b2.x, gdx]);

    // 5) 从源卡右边端口，明确落到目标卡顶部端口
    const srcCard = cardOf(page, a2.id);
    const dstCard = cardOf(page, b2.id);
    const srcPort = srcCard.querySelector('.wb-port.is-right');
    const dstPort = dstCard.querySelector('.wb-port.is-top');
    const sp = center(srcPort);
    const dp = center(dstPort);
    fire(srcPort, 'pointerdown', { clientX: sp.x, clientY: sp.y });
    check('wb-link-start', viewport.classList.contains('is-linking'), viewport.className);
    fire(srcPort, 'pointermove', { clientX: dp.x, clientY: dp.y });
    await sleep(100);
    check('wb-explicit-port-target', dstPort.classList.contains('is-target'),
      [dp.x, dp.y, document.elementFromPoint(dp.x, dp.y)?.className, dstPort.className]);
    fire(srcPort, 'pointerup', { clientX: dp.x, clientY: dp.y });
    await sleep(650);
    b = boardData()[0];
    check('wb-explicit-edge-created', b.edges.length === 1, b.edges.length);
    check('wb-explicit-edge-sides', b.edges[0] && b.edges[0].fromSide === 'right' && b.edges[0].toSide === 'top',
      b.edges[0] && [b.edges[0].fromSide, b.edges[0].toSide]);

    // 6) 线宽 / 箭头 / 顶部色条
    const edgeEl = page.querySelector('.wb-edge:not(.wb-temp-edge)');
    const edgeStyle = edgeEl && getComputedStyle(edgeEl);
    check('wb-edge-thick', !!edgeStyle && parseFloat(edgeStyle.strokeWidth) >= 3, edgeStyle && edgeStyle.strokeWidth);
    const marker = edgeEl && edgeEl.getAttribute('marker-end');
    const markerId = marker && marker.includes('#') ? marker.replace(/^url\(["']?#/, '').replace(/["']?\)$/, '') : '';
    const markerEl = markerId ? page.querySelector('#' + markerId) : null;
    check('wb-arrow-bigger', !!markerEl && Number(markerEl.getAttribute('markerWidth')) >= 10,
      markerEl && markerEl.getAttribute('markerWidth'));
    const beforeStyle = getComputedStyle(cardOf(page, n0.id), '::before');
    check('wb-no-top-accent', !beforeStyle || beforeStyle.content === 'none' || beforeStyle.content === 'normal',
      beforeStyle && [beforeStyle.content, beforeStyle.height, beforeStyle.backgroundColor]);

    // 7) 切页回来：分组、成员、边端口都在
    registry.activate('pomodoro');
    await sleep(500);
    registry.activate('whiteboard');
    await sleep(1000);
    const page2 = await waitFor(() => pageOf() && pageOf().classList.contains('wb-page') ? pageOf() : null, 10000);
    check('wb-remount', !!page2, !!page2);
    if (page2) {
      b = boardData()[0];
      check('wb-remount-group', b.nodes.some(n => n.kind === 'group'), b.nodes.map(n => n.kind));
      check('wb-remount-edge-sides', b.edges[0] && b.edges[0].fromSide === 'right' && b.edges[0].toSide === 'top',
        b.edges[0] && [b.edges[0].fromSide, b.edges[0].toSide]);
      check('wb-remount-group-dom', !!page2.querySelector('.wb-node.is-group'), !!page2.querySelector('.wb-node.is-group'));
    }

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()
