/* -125 视觉验收图：多等待闹钟、小工具计数器、白板 Obsidian 交互。 */
(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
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
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };

  try {
    await waitFor(() => window.__ff && window.__ff.registry, 12000);
    const { store, registry } = window.__ff;
    registry.activate('pomodoro');
    await sleep(350);
    store.replace({}, 'qa-r125-shot-reset');
    await sleep(1200);

    const now = Date.now();
    store.commit('qa-r125-shot-seed', (d) => {
      d.settings.timer.sound = false;
      d.settings.timer.notify = false;
      d.tools.counter.value = 128;
      d.tools.waits = [
        { id: 'w1', name: '水浴 40°C', durationMin: 5, targetMs: 300000, status: 'running', baseMs: 0, startedAt: now - 45000, doneAt: 0, createdAt: now },
        { id: 'w2', name: '离心 10 分钟', durationMin: 10, targetMs: 600000, status: 'paused', baseMs: 90000, startedAt: 0, doneAt: 0, createdAt: now },
        { id: 'w3', name: '烘箱预热', durationMin: 20, targetMs: 1200000, status: 'idle', baseMs: 0, startedAt: 0, doneAt: 0, createdAt: now },
      ];
      d.tools.whiteboard.boards = [{
        id: 'b_demo',
        title: '实验白板',
        createdAt: now,
        updatedAt: now,
        nodes: [
          {
            id: 'n_idea', kind: 'idea', x: 0, y: 0, w: 280, h: 190,
            text: '把反应路径先画出来：\n\n质能方程 $E=mc^2$，能量和质量的换算别写错。', done: false, doneAt: 0,
          },
          {
            id: 'n_step1', kind: 'step', x: 430, y: 0, w: 330, h: 200,
            text: '## 升温程序\n- 先抽真空到 10 Pa\n- 以 5 °C/min 升到 800 °C\n\n$$\\int_0^1 x^2\\,dx=\\frac{1}{3}$$', done: false, doneAt: 0,
          },
        ],
        edges: [
          { id: 'e_demo', from: 'n_idea', to: 'n_step1', fromSide: 'right', toSide: 'left', color: '1', label: '先做这步', labelDx: 0, labelDy: -10 },
        ],
      }];
    });

    // 专注页多等待
    registry.activate('pomodoro');
    await sleep(1100);
    const pomo = await waitFor(() => pageOf() && pageOf().classList.contains('pomo-page') ? pageOf() : null, 8000);
    if (pomo) {
      const toolsCard = pomo.querySelector('.pomo-tools');
      if (toolsCard) {
        toolsCard.scrollIntoView({ block: 'start', behavior: 'instant' });
        const side = document.getElementById('sidebar');
        if (side) side.scrollTop = 0;
        window.scrollTo(0, 0);
        await sleep(500);
      }
    }
    const pomoShot = await window.ff.capturePage();

    // 小工具计数器
    registry.activate('toolkit');
    await sleep(1000);
    const toolkit = await waitFor(() => pageOf() && pageOf().classList.contains('toolkit-page') ? pageOf() : null, 8000);
    if (toolkit) {
      const counterCard = toolkit.querySelector('.tool-counter-card');
      if (counterCard) {
        counterCard.scrollIntoView({ block: 'center', behavior: 'instant' });
        await sleep(400);
      }
    }
    const counterShot = await window.ff.capturePage();

    // 白板：打开后选中流程卡，露出上栏和四边端口
    registry.activate('whiteboard');
    await sleep(1400);
    let wb = await waitFor(() => pageOf() && pageOf().classList.contains('wb-page') ? pageOf() : null, 10000);
    if (wb) {
      const host = wb.closest('.page-host');
      if (host) host.scrollTop = 0;
      wb.scrollTop = 0;
      await sleep(200);
    }
    const fit = wb && wb.querySelector('.wb-toolbar-main .btn[title="适应画布"]');
    if (fit) { fit.click(); await sleep(700); }
    if (wb) {
      const label = wb.querySelector('.wb-zoom-label');
      const zoomIn = wb.querySelector('.wb-zoom button[title="放大"]');
      const zoomOut = wb.querySelector('.wb-zoom button[title="缩小"]');
      for (let i = 0; i < 8 && label; i++) {
        const pct = parseInt(label.textContent, 10) || 100;
        if (pct >= 78 && pct <= 86) break;
        if (pct < 78) zoomIn.click(); else zoomOut.click();
        await sleep(180);
      }
      await sleep(300);
    }
    const stepCard = wb && wb.querySelectorAll('.wb-node')[1];
    if (stepCard) {
      const c = center(stepCard);
      fire(stepCard, 'pointerdown', { clientX: c.x, clientY: c.y });
      fire(stepCard, 'pointerup', { clientX: c.x, clientY: c.y });
      await sleep(500);
    }
    const boardShot = await window.ff.capturePage();

    // 三张竖排拼图
    const imgs = [pomoShot, counterShot, boardShot];
    const labels = ['专注页 · 多个等待闹钟', '小工具 · 计数器', '实验白板 · 上栏 / 端口 / 彩色连线 / 公式'];
    const load = (src) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
    const loaded = await Promise.all(imgs.map(i => load(i.dataUrl)));
    const SCALE = 0.72;
    const pad = 18;
    const labelH = 30;
    const w = Math.round(loaded[0].width * SCALE);
    const rowH = Math.round(loaded[0].height * SCALE);
    const cv = document.createElement('canvas');
    cv.width = w + pad * 2;
    cv.height = (rowH + labelH) * loaded.length + pad;
    const cx = cv.getContext('2d');
    cx.fillStyle = '#f4f4f0';
    cx.fillRect(0, 0, cv.width, cv.height);
    cx.fillStyle = '#22331f';
    cx.font = '600 17px "Microsoft YaHei", sans-serif';
    loaded.forEach((im, i) => {
      const y = pad + i * (rowH + labelH);
      cx.fillText(labels[i], pad, y + 19);
      cx.drawImage(im, pad, y + labelH, w, rowH);
    });
    const saved = await window.ff.savePng({ dataUrl: cv.toDataURL('image/png'), name: 'r125-tools-whiteboard.png' });
    return { ok: !!saved && saved.ok !== false, saved, pages: [!!pomo, !!toolkit, !!wb], canvas: [cv.width, cv.height] };
  } catch (err) {
    return { ok: false, error: err && err.stack ? err.stack : String(err) };
  }
})()
