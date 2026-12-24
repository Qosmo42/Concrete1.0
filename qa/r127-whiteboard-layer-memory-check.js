/* -127 白板分层 / 分组半透明 / 箭头 / 拖动内存抖动，以及分页切换后的 DOM 与堆回收。 */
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
    bubbles: true, cancelable: true, button: 0, pointerId: 73, ...init,
  }));
  const center = (node) => {
    const r = node.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };

  const board = (id, title, count, groups, edgeCount) => {
    const nodes = [];
    for (let gi = 0; gi < groups; gi++) {
      nodes.push({
        id: id + '_g' + gi, kind: 'group', text: '分组 ' + (gi + 1),
        x: 80 + gi * 760, y: 60, w: 700, h: 420,
      });
    }
    for (let i = 0; i < count; i++) {
      nodes.push({
        id: id + '_n' + i, kind: i % 3 === 0 ? 'idea' : 'step',
        text: '压测卡片 ' + i, done: i % 4 === 0,
        x: 130 + (i % 6) * 240, y: 120 + Math.floor(i / 6) * 160,
        w: 200, h: 120,
      });
    }
    const edges = [];
    for (let i = 0; i < edgeCount; i++) {
      edges.push({
        id: id + '_e' + i,
        from: id + '_n' + (i % count),
        to: id + '_n' + ((i + 1) % count),
        fromSide: ['right', 'bottom'][i % 2],
        toSide: ['left', 'top'][i % 2],
        label: i % 7 === 0 ? '样本 ' + i : '',
      });
    }
    return { id, title, nodes, edges, createdAt: Date.now(), updatedAt: Date.now() };
  };

  try {
    await waitFor(() => window.__ff && window.__ff.registry, 12000);
    const { store, registry } = window.__ff;
    registry.activate('pomodoro');
    await sleep(300);
    store.replace({
      tools: {
        whiteboard: {
          boards: [
            board('qa127a', '分组压测', 24, 2, 22),
            board('qa127b', '普通压测', 12, 0, 10),
          ],
        },
      },
    }, 'qa-r127-wb-layer');
    await sleep(1200);
    registry.setEnabled('whiteboard', false);
    await sleep(200);
    registry.setEnabled('whiteboard', true);
    await sleep(200);
    registry.activate('whiteboard');
    await sleep(900);
    const page = await waitFor(() => pageOf() && pageOf().classList.contains('wb-page') ? pageOf() : null, 10000);
    check('wb-mounted', !!page, !!page);
    if (!page) throw new Error('whiteboard page not mounted');

    const world = page.querySelector('.wb-world');
    const groupLayer = page.querySelector('.wb-groups');
    const edgeLayer = page.querySelector('.wb-edges');
    const nodeLayer = page.querySelector('.wb-nodes');
    const order = [...world.children].map(x => x.getAttribute('class'));
    check('wb-three-layers', order.join('|') === 'wb-groups|wb-edges|wb-nodes', order);
    check('wb-group-layer-before-edge', groupLayer && groupLayer.nextElementSibling === edgeLayer,
      groupLayer && groupLayer.nextElementSibling && groupLayer.nextElementSibling.className);
    check('wb-edge-layer-before-card', edgeLayer && edgeLayer.nextElementSibling === nodeLayer,
      edgeLayer && edgeLayer.nextElementSibling && edgeLayer.nextElementSibling.className);
    check('wb-group-in-group-layer', groupLayer.querySelectorAll('.wb-node.is-group').length === 2,
      groupLayer.querySelectorAll('.wb-node.is-group').length);
    check('wb-cards-in-node-layer', nodeLayer.querySelectorAll('.wb-node:not(.is-group)').length === 24,
      nodeLayer.querySelectorAll('.wb-node:not(.is-group)').length);
    check('wb-edges-rendered', page.querySelectorAll('.wb-edge:not(.wb-temp-edge)').length === 22,
      page.querySelectorAll('.wb-edge:not(.wb-temp-edge)').length);

    const groupEl = groupLayer.querySelector('.wb-node.is-group');
    const bg = getComputedStyle(groupEl).backgroundColor;
    const alpha = Number((bg.match(/rgba?\([^)]*?,\s*([\d.]+)\)/) || [])[1] || 1);
    check('wb-group-translucent', alpha > 0.25 && alpha < 0.95, [bg, alpha]);

    const marker = page.querySelector('marker[id="wb-arrow"]');
    check('wb-arrow-16', !!marker && Number(marker.getAttribute('markerWidth')) >= 16,
      marker && marker.getAttribute('markerWidth'));
    check('wb-arrow-solid', !!marker && /14\.2,8/.test(marker.querySelector('path').getAttribute('d')),
      marker && marker.querySelector('path').getAttribute('d'));

    // 拖动节点时监控 marker 是否被反复创建；新版应只建一次，拖动过程中新增 0 个。
    let markerAdds = 0;
    const mo = new MutationObserver(list => {
      for (const rec of list) {
        for (const n of rec.addedNodes) {
          if (n.nodeType !== 1) continue;
          if (n.tagName.toLowerCase() === 'marker') markerAdds += 1;
          else markerAdds += n.querySelectorAll ? n.querySelectorAll('marker').length : 0;
        }
      }
    });
    mo.observe(edgeLayer, { childList: true, subtree: true });
    const card = nodeLayer.querySelector('.wb-node');
    const head = center(card.querySelector('.wb-card-head'));
    fire(card, 'pointerdown', { clientX: head.x, clientY: head.y });
    for (let i = 1; i <= 10; i++) {
      fire(card, 'pointermove', { clientX: head.x + i * 4, clientY: head.y + i * 2 });
      await sleep(18);
    }
    fire(card, 'pointerup', { clientX: head.x + 40, clientY: head.y + 20 });
    await sleep(180);
    mo.disconnect();
    check('wb-marker-not-recreated', markerAdds === 0, markerAdds);
    check('wb-one-defs', edgeLayer.querySelectorAll('defs').length === 1,
      edgeLayer.querySelectorAll('defs').length);

    const mem = performance.memory || {};
    const heap0 = mem.usedJSHeapSize || 0;
    const dom0 = document.querySelectorAll('*').length;
    // 反复切页：白板应彻底卸载，回来后 DOM 不应叠加。
    for (let i = 0; i < 5; i++) {
      registry.activate('pomodoro');
      await sleep(220);
      check('wb-unmounted-' + i, pageOf() && !pageOf().classList.contains('wb-page'),
        pageOf() && pageOf().className);
      registry.activate('whiteboard');
      await sleep(420);
    }
    await sleep(900);
    const page2 = pageOf();
    const heap1 = mem.usedJSHeapSize || 0;
    const dom1 = document.querySelectorAll('*').length;
    check('wb-remount-alive', !!page2 && page2.classList.contains('wb-page') && !!page2.querySelector('.wb-groups'),
      page2 && page2.className);
    check('wb-dom-not-accumulated', dom1 <= dom0 + 12, [dom0, dom1]);
    if (heap0 && heap1) {
      const growthMB = Math.round((heap1 - heap0) / 104857.6) / 10;
      check('wb-heap-growth-bounded', heap1 - heap0 < 16 * 1024 * 1024, growthMB);
    } else {
      check('wb-heap-growth-bounded', true, 'performance.memory unavailable');
    }

    out.heapStartMB = heap0 ? Math.round(heap0 / 104857.6) / 10 : null;
    out.heapEndMB = heap1 ? Math.round(heap1 / 104857.6) / 10 : null;
    out.domStart = dom0;
    out.domEnd = dom1;
    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()
