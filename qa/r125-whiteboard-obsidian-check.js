/* -125 白板 Obsidian 化专项：选中浮栏、四边端口连线、边改色、公式、左键框选、右键平移。 */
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
    bubbles: true, cancelable: true, button: 0, pointerId: 51, ...init,
  }));
  const center = (node) => {
    const r = node.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, rect: r };
  };
  const boardData = () => {
    const wb = window.__ff.store.get().tools && window.__ff.store.get().tools.whiteboard;
    return (wb && wb.boards) || [];
  };

  try {
    await waitFor(() => window.__ff && window.__ff.registry, 12000);
    const { store, registry } = window.__ff;
    registry.activate('pomodoro');
    await sleep(400);
    store.replace({}, 'qa-r125-wb-reset');
    await sleep(1500);
    registry.setEnabled('whiteboard', false);
    await sleep(250);
    registry.setEnabled('whiteboard', true);
    await sleep(250);
    registry.activate('whiteboard');
    await sleep(900);
    const page = await waitFor(() => pageOf() && pageOf().classList.contains('wb-page') ? pageOf() : null, 10000);
    check('wb-mounted', !!page, !!page);
    if (!page) throw new Error('whiteboard page not mounted');
    await waitFor(() => boardData().length > 0, 3000);

    const buttons = page.querySelectorAll('.wb-toolbar-main .btn');
    buttons[1].click(); // 灵感卡
    await sleep(250);
    buttons[0].click(); // 流程卡
    await sleep(400);
    check('wb-two-cards', boardData()[0].nodes.length === 2, boardData()[0].nodes.length);

    // 两张卡默认叠在视野中心附近，把灵感卡拖远，留出端口拖线空间
    let nodes = page.querySelectorAll('.wb-node');
    check('wb-two-dom', nodes.length === 2, nodes.length);
    const idea = nodes[0];
    const step = nodes[1];
    const dragHead = center(idea.querySelector('.wb-card-head'));
    fire(idea, 'pointerdown', { clientX: dragHead.x, clientY: dragHead.y });
    fire(idea, 'pointermove', { clientX: dragHead.x - 300, clientY: dragHead.y });
    fire(idea, 'pointerup', { clientX: dragHead.x - 300, clientY: dragHead.y });
    await sleep(500);
    const vRect = page.querySelector('.wb-viewport').getBoundingClientRect();
    check('wb-cards-separated', idea.getBoundingClientRect().right < step.getBoundingClientRect().left,
      [idea.getBoundingClientRect().right, step.getBoundingClientRect().left]);

    // 1) 点击卡片：浮出上栏；多选时隐藏
    const ic = center(idea);
    fire(idea, 'pointerdown', { clientX: ic.x, clientY: ic.y });
    fire(idea, 'pointerup', { clientX: ic.x, clientY: ic.y });
    await sleep(250);
    const tools = page.querySelector('.wb-node-tools');
    check('wb-node-tools-shown', !!tools && !tools.hidden, tools && tools.hidden);
    check('wb-node-tools-four', tools && tools.querySelectorAll('.wb-node-tool').length === 4, tools && tools.querySelectorAll('.wb-node-tool').length);
    check('wb-node-tools-done-hidden-idea', tools && tools.querySelectorAll('.wb-node-tool')[1].hidden,
      tools && tools.querySelectorAll('.wb-node-tool')[1].hidden);
    const tRect = tools && tools.getBoundingClientRect();
    const iRect = idea.getBoundingClientRect();
    check('wb-node-tools-above', !!tRect && tRect.bottom <= iRect.top + 2, tRect && [tRect.bottom, iRect.top]);
    check('wb-node-tools-in-viewport', !!tRect && tRect.left >= vRect.left - 1 && tRect.right <= vRect.right + 1,
      tRect && [tRect.left, tRect.right, vRect.left, vRect.right]);

    check('wb-ports-four', idea.querySelectorAll('.wb-port').length === 4 && step.querySelectorAll('.wb-port').length === 4,
      [idea.querySelectorAll('.wb-port').length, step.querySelectorAll('.wb-port').length]);

    // 2) 从灵感卡右边中点拖到流程卡：自动选边并保存
    const port = idea.querySelector('.wb-port.is-right');
    const pp = center(port);
    const sc = center(step);
    fire(port, 'pointerdown', { clientX: pp.x, clientY: pp.y });
    check('wb-port-drag-start', page.querySelector('.wb-viewport').classList.contains('is-linking'),
      page.querySelector('.wb-viewport').className);
    const tempPath = page.querySelector('.wb-temp-edge');
    const tempBefore = tempPath && tempPath.getAttribute('d');
    fire(port, 'pointermove', { clientX: sc.x - 30, clientY: sc.y });
    const under = document.elementFromPoint(sc.x - 30, sc.y);
    check('wb-port-hover-target', !!page.querySelector('.wb-node.is-link-target'),
      [under && under.className, page.querySelector('.wb-node.is-link-target')?.className, tempBefore, tempPath && tempPath.getAttribute('d')]);
    fire(port, 'pointerup', { clientX: sc.x - 30, clientY: sc.y });
    await sleep(700);
    let b = boardData()[0];
    check('wb-edge-created', b.edges.length === 1, b.edges.length);
    check('wb-edge-sides', b.edges[0] && b.edges[0].fromSide === 'right' && b.edges[0].toSide === 'left',
      b.edges[0] && [b.edges[0].fromSide, b.edges[0].toSide]);
    check('wb-edge-dom', page.querySelectorAll('.wb-edge').length === 1, page.querySelectorAll('.wb-edge').length);

    // 连线标签先落在两卡之间的连线中点，而不是画布左上角
    const labelHit = page.querySelector('.wb-edge-hit');
    labelHit.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, detail: 2 }));
    await sleep(200);
    const labelDlg = document.querySelector('#dialog-host .dialog');
    if (labelDlg && labelDlg.querySelector('input')) {
      labelDlg.querySelector('input').value = '先做这步';
      labelDlg.querySelector('.btn-primary').click();
      await sleep(450);
    }
    const labelGroup = page.querySelector('.wb-edge-label-group');
    const lr = labelGroup && labelGroup.getBoundingClientRect();
    const gap = [idea.getBoundingClientRect().right, step.getBoundingClientRect().left];
    check('wb-edge-label-at-midpoint', !!lr && lr.left > gap[0] - 8 && lr.right < gap[1] + 8,
      lr && [lr.left, lr.right, ...gap]);
    if (labelGroup) {
      const lc = center(labelGroup);
      const beforeLabel = boardData()[0].edges[0];
      fire(labelGroup, 'pointerdown', { clientX: lc.x, clientY: lc.y });
      fire(labelGroup, 'pointermove', { clientX: lc.x + 36, clientY: lc.y + 18 });
      fire(labelGroup, 'pointerup', { clientX: lc.x + 36, clientY: lc.y + 18 });
      await sleep(500);
      const movedLabel = boardData()[0].edges[0];
      check('wb-edge-label-drag-saved', movedLabel.labelDx > 25 && movedLabel.labelDy > 10,
        [beforeLabel.labelDx, beforeLabel.labelDy, movedLabel.labelDx, movedLabel.labelDy]);
      const lr2 = page.querySelector('.wb-edge-label-group')?.getBoundingClientRect();
      check('wb-edge-label-drag-dom', !!lr2 && Math.abs((lr2.left - lr.left) - 36) < 8,
        lr2 && [lr.left, lr2.left]);
    }

    // 3) 选中连线：工具条含 7 个色点，点红色后边类和存档都变
    const hit = page.querySelector('.wb-edge-hit');
    fire(hit, 'pointerdown', { clientX: 500, clientY: 300 });
    fire(hit, 'pointerup', { clientX: 500, clientY: 300 });
    await sleep(250);
    const edgeTools = page.querySelector('.wb-edge-tools');
    check('wb-edge-tools', !!edgeTools && !edgeTools.hidden, edgeTools && edgeTools.hidden);
    const colors = edgeTools && edgeTools.querySelectorAll('.wb-edge-color');
    check('wb-edge-colors-seven', colors && colors.length === 7, colors && colors.length);
    colors[1].click();
    await sleep(500);
    b = boardData()[0];
    check('wb-edge-color-saved', b.edges[0].color === '1', b.edges[0].color);
    check('wb-edge-color-class', page.querySelector('.wb-edge')?.classList.contains('wb-edge-c1'),
      page.querySelector('.wb-edge')?.className);
    check('wb-edge-color-active', colors[1].classList.contains('is-on'), colors[1].className);

    // 4) 公式：行内 + 块级都应被 KaTeX 渲染
    const ideaNow = page.querySelectorAll('.wb-node')[0];
    const ec = center(ideaNow);
    fire(ideaNow, 'pointerdown', { clientX: ec.x, clientY: ec.y });
    fire(ideaNow, 'pointerup', { clientX: ec.x, clientY: ec.y });
    await sleep(200);
    tools.querySelector('.wb-node-tool').click();
    await sleep(250);
    const ta = ideaNow.querySelector('textarea');
    check('wb-edit-opened', !!ta && ideaNow.classList.contains('is-editing'), ta && ideaNow.className);
    if (ta) {
      ta.value = '质能方程 $E=mc^2$ 写在这里。\n\n$$\\int_0^1 x^2\\,dx=\\frac{1}{3}$$';
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      ta.dispatchEvent(new Event('blur', { bubbles: true }));
    }
    await sleep(250);
    tools.querySelector('.wb-node-tool').click();
    await sleep(900);
    const md = ideaNow.querySelector('.wb-md');
    const katexCount = md ? md.querySelectorAll('.katex').length : 0;
    check('wb-katex-rendered', katexCount >= 2, katexCount);
    check('wb-katex-block', !!md && !!md.querySelector('.katex-display'), md && md.innerHTML.slice(0, 180));
    check('wb-katex-saved', boardData()[0].nodes[0].text.includes('E=mc^2'), boardData()[0].nodes[0].text);

    // 5) 左键空白拖拽框选：两张卡都框住，多选时单卡上栏隐藏
    const ideaFresh = page.querySelectorAll('.wb-node')[0];
    const stepFresh = page.querySelectorAll('.wb-node')[1];
    const ir = ideaFresh.getBoundingClientRect();
    const sr = stepFresh.getBoundingClientRect();
    const sx = Math.max(vRect.left + 4, Math.min(ir.left, sr.left) - 24);
    const sy = Math.max(vRect.top + 4, Math.min(ir.top, sr.top) - 24);
    const ex = Math.min(vRect.right - 4, Math.max(ir.right, sr.right) + 12);
    const ey = Math.min(vRect.bottom - 4, Math.max(ir.bottom, sr.bottom) + 12);
    fire(page.querySelector('.wb-viewport'), 'pointerdown', { clientX: sx, clientY: sy });
    fire(page.querySelector('.wb-viewport'), 'pointermove', { clientX: ex, clientY: ey });
    const marquee = page.querySelector('.wb-marquee');
    check('wb-marquee-visible', !!marquee && marquee.offsetWidth > 10, marquee && marquee.offsetWidth);
    fire(page.querySelector('.wb-viewport'), 'pointerup', { clientX: ex, clientY: ey });
    await sleep(300);
    check('wb-marquee-selected', page.querySelectorAll('.wb-node.is-selected').length === 2,
      page.querySelectorAll('.wb-node.is-selected').length);
    check('wb-marquee-gone', !page.querySelector('.wb-marquee'), !!page.querySelector('.wb-marquee'));
    check('wb-node-tools-hidden-multi', page.querySelector('.wb-node-tools').hidden,
      page.querySelector('.wb-node-tools').hidden);

    // 6) 右键拖动平移视角；不触发选择
    const world = page.querySelector('.wb-world');
    const before = world.style.transform;
    const vp = page.querySelector('.wb-viewport');
    fire(vp, 'pointerdown', { button: 2, buttons: 2, clientX: vRect.left + 400, clientY: vRect.top + 300 });
    fire(vp, 'pointermove', { button: 2, buttons: 2, clientX: vRect.left + 470, clientY: vRect.top + 360 });
    fire(vp, 'pointerup', { button: 2, clientX: vRect.left + 470, clientY: vRect.top + 360 });
    await sleep(500);
    check('wb-right-pan-transform', world.style.transform !== before, [before, world.style.transform]);
    const view = boardData()[0].view || {};
    check('wb-right-pan-saved', Number(view.x) !== 0 || Number(view.y) !== 0, view);

    // 7) 切页再回来：连线颜色、边方向和公式仍在
    registry.activate('pomodoro');
    await sleep(500);
    registry.activate('whiteboard');
    await sleep(1000);
    const page2 = await waitFor(() => pageOf() && pageOf().classList.contains('wb-page') ? pageOf() : null, 10000);
    check('wb-remount', !!page2, !!page2);
    if (page2) {
      b = boardData()[0];
      check('wb-remount-edge-color', b.edges[0] && b.edges[0].color === '1' && b.edges[0].fromSide === 'right'
        && b.edges[0].toSide === 'left', b.edges[0] && [b.edges[0].color, b.edges[0].fromSide, b.edges[0].toSide]);
      check('wb-remount-edge-class', page2.querySelector('.wb-edge')?.classList.contains('wb-edge-c1'),
        page2.querySelector('.wb-edge')?.className);
      const md2 = page2.querySelector('.wb-node.is-idea .wb-md');
      check('wb-remount-katex', !!md2 && md2.querySelectorAll('.katex').length >= 2, md2 && md2.querySelectorAll('.katex').length);
    }

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()
