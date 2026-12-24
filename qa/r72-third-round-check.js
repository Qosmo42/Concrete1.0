/* 第三轮回归：周报分享遮罩、白板导入遮罩随页面卸载关闭；每日礼物遇 dialog-busy 会重试而不是吞掉当天。 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, steps: [] };
  const waitFor = async (fn, timeout = 5000) => {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(60);
    }
    return null;
  };
  try {
    const { store, registry } = window.__ff;

    // 1. 周报分享遮罩：打开后切页，遮罩必须消失。
    store.replace({}, 'qa-r72-weekly-mask');
    await sleep(200);
    registry.activate('weekly');
    const shareBtn = await waitFor(() => document.querySelector('[data-act="share"]'), 8000);
    if (!shareBtn) throw new Error('weekly share button missing');
    shareBtn.click();
    const shareMask = await waitFor(() => document.querySelector('.share-mask'), 3000);
    out.steps.push({ weeklyMaskOpened: !!shareMask });
    registry.activate('pomodoro');
    await sleep(300);
    out.steps.push({ weeklyMaskAfterNav: !!document.querySelector('.share-mask') });

    // 2. 白板导入遮罩：有卡片的板导入 Canvas 会先问追加/新建；弹窗未关闭时切页必须收掉。
    const boardId = 'b_qa_r72';
    const board = {
      id: boardId,
      title: 'QA 白板',
      nodes: [{
        id: 'n_qa_r72', kind: 'idea', x: 100, y: 100, w: 220, h: 150,
        text: 'QA 卡片', done: false, doneAt: 0, createdAt: 1700000000000,
      }],
      edges: [],
      createdAt: 1700000000000,
      updatedAt: 1700000000000,
    };
    store.replace({ tools: { whiteboard: { boards: [board] } } }, 'qa-r72-wb-mask');
    await sleep(250);
    registry.activate('whiteboard');
    const fileInput = await waitFor(() => document.querySelector('.wb-file-input'), 8000);
    if (!fileInput) throw new Error('whiteboard import input missing');
    const canvas = JSON.stringify({
      nodes: [{ id: 'qa-node', type: 'text', text: '导入 QA 卡片', x: 0, y: 0, width: 220, height: 120 }],
      edges: [],
    });
    const dt = new DataTransfer();
    dt.items.add(new File([canvas], 'qa-r72.canvas', { type: 'application/json' }));
    fileInput.files = dt.files;
    fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    const wbMask = await waitFor(() => document.querySelector('.wb-modal-mask'), 5000);
    out.steps.push({ wbMaskOpened: !!wbMask });
    registry.activate('pomodoro');
    await sleep(300);
    out.steps.push({ wbMaskAfterNav: !!document.querySelector('.wb-modal-mask') });

    // 3. 每日礼物：dialog-host 被别的弹窗占用时先返回 busy，腾空后自动补弹，不能吞掉当天。
    const desc = Object.getOwnPropertyDescriptor(Document.prototype, 'visibilityState')
      || Object.getOwnPropertyDescriptor(document, 'visibilityState');
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    store.replace({ garden: { collection: [{ speciesId: 'winter_小草', count: 1 }] } }, 'qa-r72-gift-busy');
    await sleep(100);
    const host = document.getElementById('dialog-host');
    if (!host) throw new Error('dialog-host missing');
    host.hidden = false;
    host.innerHTML = '<div class="qa-busy">busy</div>';
    const r1 = window.__ff.dailyGift.show({ store, registry, qa: false });
    out.steps.push({ busyReason: r1 && r1.reason });
    setTimeout(() => { host.innerHTML = ''; host.hidden = true; }, 450);
    await sleep(1700);
    const gift = store.get().garden && store.get().garden.gift || {};
    out.steps.push({ giftRetried: !!gift.lastDate, giftKind: gift.lastKind || '' });
    const closeBtn = document.querySelector('.daily-gift-dialog .gift-close');
    if (closeBtn) closeBtn.click();
    await sleep(150);
    if (desc) Object.defineProperty(Document.prototype, 'visibilityState', desc);

    out.ok = out.steps[0].weeklyMaskOpened && !out.steps[1].weeklyMaskAfterNav
      && out.steps[2].wbMaskOpened && !out.steps[3].wbMaskAfterNav
      && out.steps[4].busyReason === 'dialog-busy' && out.steps[5].giftRetried;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
  }
  return out;
})()
