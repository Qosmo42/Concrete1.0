/* 第三轮全应用生命周期审计：14 页逐个挂载/切走，检查全局监听回收、遮罩收口、
   异步导入切页后不再弹窗、白板专注布局与塔罗 body 状态不跨页残留。 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  const waitFor = async (fn, timeout = 6000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(60);
    }
    return null;
  };
  const pageRoot = () => document.querySelector('#page-host > .page-host:not(.page-keepalive)')
    || document.querySelector('#page-host .page-host:not(.page-keepalive)');
  const dialogHidden = () => {
    const host = document.getElementById('dialog-host');
    return !host || (host.hidden && !host.childElementCount);
  };

  // 记录运行期新添加到 document / window 的监听，切页后应回到 0。
  const live = new Set();
  const fnIds = new WeakMap();
  let fnSeq = 0;
  const keyOf = (target, type, fn, opts) => {
    let id = fnIds.get(fn);
    if (!id) { id = ++fnSeq; fnIds.set(fn, id); }
    const cap = typeof opts === 'boolean' ? opts : !!(opts && opts.capture);
    return (target === document ? 'doc' : 'win') + '|' + type + '|' + id + '|' + (cap ? 1 : 0);
  };
  const origAdd = EventTarget.prototype.addEventListener;
  const origRemove = EventTarget.prototype.removeEventListener;
  EventTarget.prototype.addEventListener = function (type, fn, opts) {
    if ((this === document || this === window) && typeof fn === 'function') live.add(keyOf(this, type, fn, opts));
    return origAdd.call(this, type, fn, opts);
  };
  EventTarget.prototype.removeEventListener = function (type, fn, opts) {
    if ((this === document || this === window) && typeof fn === 'function') live.delete(keyOf(this, type, fn, opts));
    return origRemove.call(this, type, fn, opts);
  };

  let original = null;
  try {
    const { store, registry } = window.__ff;
    original = store.get();
    const pages = registry.enabledList().map((d) => d.id).filter((id) => id !== 'noise');
    out.pages = pages;
    if (!pages.includes('ddl') || !pages.includes('whiteboard') || !pages.includes('toolkit')) {
      throw new Error('enabled pages missing');
    }

    // 1. 所有页面都能挂载，且至少有可见内容。
    store.replace({}, 'qa-r74-pages');
    await sleep(250);
    for (const id of pages) {
      registry.activate(id);
      await sleep(id === 'weather' ? 900 : 420);
      const root = pageRoot();
      const fail = root && Array.from(root.querySelectorAll('.card-title')).some((n) => /加载失败/.test(n.textContent || ''));
      check('page-' + id, !!root && root.querySelectorAll('*').length >= 8 && !fail, {
        nodes: root ? root.querySelectorAll('*').length : 0,
        fail: !!fail,
      });
    }

    // 2. 切到 ddl 作为无全局监听的基准页，再逐页挂载/切走。
    registry.activate('ddl');
    await sleep(500);
    const neutral = live.size;
    for (const id of pages) {
      if (id === 'ddl') continue;
      registry.activate(id);
      await sleep(id === 'weather' ? 900 : 420);
      const mounted = live.size;
      registry.activate('ddl');
      await sleep(520);
      const after = live.size;
      check('listener-' + id, after === neutral, { neutral, mounted, after, leaked: after - neutral });
    }

    // 3. 塔罗 overlay：打开后切页，body 锁定和 keydown 都要撤掉。
    registry.activate('toolkit');
    await sleep(450);
    const tarotBtn = await waitFor(() => document.querySelector('[data-ref="tarotOpen"]'));
    if (!tarotBtn) throw new Error('tarot opener missing');
    tarotBtn.click();
    await sleep(250);
    check('tarot-open', !!document.querySelector('.tarot-overlay.is-open'), !!document.querySelector('.tarot-overlay.is-open'));
    registry.activate('ddl');
    await sleep(520);
    check('tarot-body-cleared', !document.body.classList.contains('tarot-open'), document.body.classList.contains('tarot-open'));

    // 4. 白板专注布局：进入后切页，不能把 wb-focus 留在别的页面。
    const board = {
      id: 'b_qa_r74', title: 'QA 生命周期', nodes: [], edges: [],
      createdAt: 1700000000000, updatedAt: 1700000000000,
    };
    store.replace({ tools: { whiteboard: { boards: [board] } } }, 'qa-r74-whiteboard');
    await sleep(250);
    registry.activate('whiteboard');
    const fsBtn = await waitFor(() => document.querySelector('.wb-fs-toggle'));
    if (!fsBtn) throw new Error('whiteboard fullscreen button missing');
    fsBtn.click();
    await sleep(260);
    check('wb-focus-open', document.body.classList.contains('wb-focus'), document.body.classList.contains('wb-focus'));
    registry.activate('ddl');
    await sleep(520);
    check('wb-focus-cleared', !document.body.classList.contains('wb-focus'), document.body.classList.contains('wb-focus'));

    // 5. Canvas 导入：选完文件立刻切页，延迟完成的读取不得在新页面弹出导入选择框。
    const boardWithNode = {
      id: 'b_qa_r74_import',
      title: 'QA 导入',
      nodes: [{
        id: 'n_qa_r74', kind: 'idea', x: 80, y: 80, w: 220, h: 150,
        text: '已有卡片', done: false, doneAt: 0, createdAt: 1700000000000,
      }],
      edges: [],
      createdAt: 1700000000000,
      updatedAt: 1700000000000,
    };
    store.replace({ tools: { whiteboard: { boards: [boardWithNode] } } }, 'qa-r74-import');
    await sleep(250);
    registry.activate('whiteboard');
    const fileInput = await waitFor(() => document.querySelector('.wb-file-input'));
    if (!fileInput) throw new Error('whiteboard import input missing');
    const canvas = JSON.stringify({
      nodes: [{ id: 'qa-node', type: 'text', text: '切页导入', x: 0, y: 0, width: 220, height: 120 }],
      edges: [],
    });
    const dt = new DataTransfer();
    dt.items.add(new File([canvas], 'qa-r74.canvas', { type: 'application/json' }));
    fileInput.files = dt.files;
    fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    registry.activate('ddl');
    await sleep(900);
    check('wb-import-no-cross-page-mask', !document.querySelector('.wb-modal-mask'), !!document.querySelector('.wb-modal-mask'));

    // 5b. 正常留在白板页时，同一份 Canvas 仍应能追加导入（防止切页保护误伤正常路径）。
    store.replace({ tools: { whiteboard: { boards: [JSON.parse(JSON.stringify(boardWithNode))] } } }, 'qa-r74-import-normal');
    await sleep(250);
    registry.activate('whiteboard');
    const normalInput = await waitFor(() => document.querySelector('.wb-file-input'));
    if (!normalInput) throw new Error('whiteboard normal import input missing');
    const dt2 = new DataTransfer();
    dt2.items.add(new File([canvas], 'qa-r74-normal.canvas', { type: 'application/json' }));
    normalInput.files = dt2.files;
    normalInput.dispatchEvent(new Event('change', { bubbles: true }));
    const importMask = await waitFor(() => document.querySelector('.wb-modal-mask'));
    if (importMask) {
      const append = importMask.querySelector('.btn-primary');
      if (append) append.click();
    }
    await sleep(600);
    const imported = store.get().tools.whiteboard.boards[0].nodes.length;
    check('wb-import-normal-append', !!importMask && imported === 2, { mask: !!importMask, nodes: imported });

    // 6. 花园分享：截图还没回来时切页，不能在别的页面补弹预览遮罩。
    let capPatched = false;
    let origCapture = null;
    let ffDesc = null;
    const realFF = window.ff;
    try {
      if (realFF && typeof realFF.capturePage === 'function') {
        origCapture = realFF.capturePage;
        const proxy = Object.create(realFF);
        proxy.capturePage = async function () {
          await sleep(700);
          return origCapture.call(realFF);
        };
        ffDesc = Object.getOwnPropertyDescriptor(window, 'ff');
        if (ffDesc && ffDesc.configurable) {
          Object.defineProperty(window, 'ff', Object.assign({}, ffDesc, { value: proxy }));
        } else {
          window.ff = proxy;
        }
        capPatched = window.ff === proxy;
      }
    } catch (e) { capPatched = false; }
    registry.activate('forest');
    await sleep(500);
    const gardenShareBtn = await waitFor(() => document.querySelector('[data-ref="gardenShare"]'));
    if (!gardenShareBtn) throw new Error('garden share button missing');
    gardenShareBtn.click();
    await sleep(380);
    registry.activate('ddl');
    await sleep(1200);
    check('forest-share-no-cross-page-mask', !document.querySelector('.garden-share-mask'), {
      capturePagePatched: capPatched,
      mask: !!document.querySelector('.garden-share-mask'),
    });
    if (realFF) {
      try {
        if (ffDesc && ffDesc.configurable) Object.defineProperty(window, 'ff', ffDesc);
        else window.ff = realFF;
      } catch (e) { /* 忽略 */ }
    }

    // 7. 挑战中心：打开后切页，dialog-host 不能留着挑战弹窗。
    registry.activate('forest');
    await sleep(500);
    const challengeBtn = await waitFor(() => document.querySelector('[data-ref="challengeBtn"]'));
    if (!challengeBtn) throw new Error('challenge button missing');
    challengeBtn.click();
    await waitFor(() => document.querySelector('.challenge-center-dialog'), 3000);
    check('challenge-open', !!document.querySelector('.challenge-center-dialog'), !!document.querySelector('.challenge-center-dialog'));
    registry.activate('ddl');
    await sleep(520);
    check('challenge-cleared', dialogHidden(), {
      hidden: document.getElementById('dialog-host') && document.getElementById('dialog-host').hidden,
      children: document.getElementById('dialog-host') && document.getElementById('dialog-host').childElementCount,
    });

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  } finally {
    try {
      if (original) window.__ff.store.replace(original, 'qa-r74-restore');
    } catch (e) { /* 忽略 */ }
    EventTarget.prototype.addEventListener = origAdd;
    EventTarget.prototype.removeEventListener = origRemove;
  }
  return out;
})()
