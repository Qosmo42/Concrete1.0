/* -126 视觉验收图：深色等待闹钟、深色计数器（双骰子右侧）、白板分组与粗线、日历 350%。 */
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
    bubbles: true, cancelable: true, button: 0, pointerId: 71, ...init,
  }));
  const center = (node) => {
    const r = node.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  };
  const pad = (n) => String(n).padStart(2, '0');
  const dayKey = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());

  try {
    await waitFor(() => window.__ff && window.__ff.registry && window.__ff.theme, 12000);
    const { store, registry, theme } = window.__ff;
    registry.activate('pomodoro');
    await sleep(350);
    store.replace({}, 'qa-r126-shot-reset');
    await sleep(1200);

    const now = Date.now();
    const today = new Date();
    today.setHours(10, 0, 0, 0);
    const key = dayKey(today);
    store.commit('qa-r126-shot-seed', (d) => {
      d.settings.app.theme = 'dark';
      d.settings.timer.sound = false;
      d.settings.timer.notify = false;
      d.tools.counter.value = 128;
      d.tools.waits = [
        { id: 'w1', name: '烘箱预热 50 分钟', durationMin: 50, targetMs: 3000000, status: 'running', baseMs: 0, startedAt: now - 210000, doneAt: 0, createdAt: now },
        { id: 'w2', name: '离心等待', durationMin: 10, targetMs: 600000, status: 'paused', baseMs: 210000, startedAt: 0, doneAt: 0, createdAt: now },
      ];
      d.sessions = [{
        id: 'qa-r126-shot-focus', kind: 'focus', start: today.getTime(), end: today.getTime() + 90 * 60000,
        min: 90, taskId: '', taskTitle: '整理实验记录', completed: true,
      }];
      d.timelineNotes = {};
      d.timelineNotes[key] = [
        { id: 'qa-r126-shot-note', start: 10 * 60 + 40, end: 11 * 60 + 35, text: '核对升温曲线', color: 'amber' },
      ];
      d.tools.whiteboard.boards = [{
        id: 'b_demo126', title: '实验白板', createdAt: now, updatedAt: now,
        view: { x: 30, y: 20, scale: 0.86 },
        nodes: [
          { id: 'n_group', kind: 'group', x: -55, y: -75, w: 930, h: 540, text: '第一轮升温实验', done: false, doneAt: 0 },
          { id: 'n_idea', kind: 'idea', x: 0, y: 0, w: 310, h: 160, text: '## 先画路径\n反应路径要先确认，避免后面白跑。', done: false, doneAt: 0 },
          { id: 'n_step1', kind: 'step', x: 470, y: 0, w: 350, h: 180, text: '## 升温程序\n- 抽真空到 10 Pa\n- 5 °C/min 升到 800 °C', done: false, doneAt: 0 },
          { id: 'n_step2', kind: 'step', x: 470, y: 265, w: 350, h: 165, text: '## 结果检查\n- 记录炉温曲线\n- 对比上一轮产率', done: false, doneAt: 0 },
        ],
        edges: [
          { id: 'e1', from: 'n_idea', to: 'n_step1', fromSide: 'right', toSide: 'left', color: '1', label: '先做这步', labelDx: 0, labelDy: -12 },
          { id: 'e2', from: 'n_step1', to: 'n_step2', fromSide: 'bottom', toSide: 'top', color: '5', label: '验证', labelDx: 0, labelDy: 0 },
        ],
      }];
    });
    theme.apply('dark');
    await sleep(500);

    // 1) 深色等待闹钟
    registry.activate('pomodoro');
    await sleep(1100);
    const pomo = await waitFor(() => pageOf() && pageOf().classList.contains('pomo-page') ? pageOf() : null, 8000);
    let pomoCrop = null;
    if (pomo) {
      const toolsCard = pomo.querySelector('.pomo-tools');
      if (toolsCard) {
        const pageHost = document.getElementById('page-host');
        if (pageHost) {
          const top = toolsCard.getBoundingClientRect().top - pageHost.getBoundingClientRect().top + pageHost.scrollTop;
          pageHost.scrollTop = Math.max(0, top - 70);
        }
        await sleep(500);
        const r = toolsCard.getBoundingClientRect();
        if (r.top > 90 && r.top < window.innerHeight - 120) {
          pomoCrop = {
            x: r.left - 24, y: r.top - 18,
            w: r.width + 48,
            h: Math.min(r.height + 36, window.innerHeight - r.top + 12),
          };
        }
      }
    }
    const pomoShot = await window.ff.capturePage();

    // 2) 深色计数器 + 双骰子
    registry.activate('toolkit');
    await sleep(1000);
    const toolkit = await waitFor(() => pageOf() && pageOf().classList.contains('toolkit-page') ? pageOf() : null, 8000);
    let counterCrop = null;
    if (toolkit) {
      const counterCard = toolkit.querySelector('.tool-counter-card');
      if (counterCard) {
        counterCard.scrollIntoView({ block: 'center', behavior: 'instant' });
        await sleep(450);
        const cr = counterCard.getBoundingClientRect();
        const dr = counterCard.previousElementSibling.getBoundingClientRect();
        const x = Math.min(cr.left, dr.left) - 22;
        const y = Math.min(cr.top, dr.top) - 18;
        counterCrop = {
          x, y,
          w: Math.max(cr.right, dr.right) - x + 22,
          h: Math.min(Math.max(cr.bottom, dr.bottom) - y + 18, window.innerHeight - y),
        };
      }
    }
    const counterShot = await window.ff.capturePage();

    // 3) 白板：分组框 + 粗连线 + 四边端口
    registry.activate('whiteboard');
    await sleep(1400);
    const wb = await waitFor(() => pageOf() && pageOf().classList.contains('wb-page') ? pageOf() : null, 10000);
    if (wb) {
      const host = wb.closest('.page-host');
      if (host) host.scrollTop = 0;
      await sleep(250);
      const fit = wb.querySelector('.wb-toolbar-main .btn[title*="视野"]');
      if (fit) { fit.click(); await sleep(700); }
      const target = wb.querySelector('.wb-node[data-node="n_step1"]');
      if (target) {
        const c = center(target.querySelector('.wb-card-head'));
        fire(target, 'pointerdown', { clientX: c.x, clientY: c.y });
        fire(target, 'pointerup', { clientX: c.x, clientY: c.y });
        await sleep(450);
      }
    }
    const boardShot = await window.ff.capturePage();
    let boardCrop = null;
    if (wb) {
      const groupEl = wb.querySelector('.wb-node.is-group');
      if (groupEl) {
        const r = groupEl.getBoundingClientRect();
        boardCrop = {
          x: r.left - 44, y: r.top - 42,
          w: r.width + 88, h: Math.min(r.height + 84, window.innerHeight - r.top + 34),
        };
      }
    }

    // 4) 日历时间轴 350%
    registry.activate('calendar');
    await sleep(1200);
    const cal = await waitFor(() => pageOf() && pageOf().classList.contains('calendar-page') ? pageOf() : null, 10000);
    let calCrop = null;
    if (cal) {
      const card = cal.querySelector('.calendar-timeline-card');
      if (card) {
        card.scrollIntoView({ block: 'start', behavior: 'instant' });
        const pageHost = document.getElementById('page-host');
        if (pageHost) pageHost.scrollTop = Math.max(0, pageHost.scrollTop - 18);
        await sleep(400);
      }
      const scroll = cal.querySelector('[data-ref="tlScroll"]');
      const stage = cal.querySelector('[data-ref="tlStage"]');
      if (scroll) {
        const rect = scroll.getBoundingClientRect();
        for (let i = 0; i < 14; i++) {
          scroll.dispatchEvent(new WheelEvent('wheel', {
            deltaY: -600, ctrlKey: true, bubbles: true, cancelable: true,
            clientY: rect.top + rect.height / 2,
          }));
          await sleep(35);
        }
        await sleep(260);
        const h = parseFloat(stage.style.height || '0') / 24 || 203;
        scroll.scrollTop = 9.45 * h;
        await sleep(350);
        if (card) {
          const r = card.getBoundingClientRect();
          const y = Math.max(0, r.top - 10);
          calCrop = {
            x: r.left - 22, y,
            w: r.width + 44,
            h: Math.min(r.bottom + 12, window.innerHeight) - y,
          };
        }
      }
    }
    const calShot = await window.ff.capturePage();

    const imgs = [pomoShot, counterShot, boardShot, calShot];
    const crops = [pomoCrop, counterCrop, boardCrop, calCrop];
    const labels = [
      '专注页 · 等待闹钟深色适配',
      '小工具 · 计数器缩小并移到双骰子右侧',
      '实验白板 · 卡片分组 / 粗连线 / 四边端口',
      '日历 · 时间轴放大到 350%',
    ];
    const load = (src) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
    const loaded = await Promise.all(imgs.map(i => load(i.dataUrl)));
    const gap = 18;
    const labelH = 30;
    const cellW = 900;
    const cellH = 560;
    const cv = document.createElement('canvas');
    cv.width = cellW * 2 + gap * 3;
    cv.height = (cellH + labelH) * 2 + gap * 3;
    const cx = cv.getContext('2d');
    cx.fillStyle = '#eef0eb';
    cx.fillRect(0, 0, cv.width, cv.height);
    cx.fillStyle = '#22331f';
    cx.font = '600 18px "Microsoft YaHei", sans-serif';
    loaded.forEach((im, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = gap + col * (cellW + gap);
      const y = gap + row * (cellH + labelH + gap);
      cx.fillText(labels[i], x, y + 20);
      cx.fillStyle = '#151b16';
      cx.fillRect(x, y + labelH, cellW, cellH);
      cx.fillStyle = '#22331f';
      const dpr = im.width / window.innerWidth;
      const c = crops[i] || { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight };
      const sx = Math.max(0, c.x * dpr);
      const sy = Math.max(0, c.y * dpr);
      const sw = Math.min(im.width - sx, c.w * dpr);
      const sh = Math.min(im.height - sy, c.h * dpr);
      const s = Math.min(cellW / sw, cellH / sh);
      const dw = sw * s;
      const dh = sh * s;
      cx.drawImage(im, sx, sy, sw, sh, x + (cellW - dw) / 2, y + labelH + (cellH - dh) / 2, dw, dh);
    });
    const saved = await window.ff.savePng({ dataUrl: cv.toDataURL('image/png'), name: 'r126-visual.png' });
    return { ok: !!saved && saved.ok !== false, saved, pages: [!!pomo, !!toolkit, !!wb, !!cal], canvas: [cv.width, cv.height] };
  } catch (err) {
    return { ok: false, error: err && err.stack ? err.stack : String(err) };
  }
})()
