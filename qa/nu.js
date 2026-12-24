// 本轮自测：新手引导只首启一次、便签页悬浮小窗开关、月历表情数量。
(async () => {
  const R = {};
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));

  // 1) 引导：测试数据里 guideSeen=true，启动后不应再弹三屏教程
  const dialogHost = document.getElementById('dialog-host');
  R.guide = {
    hostVisible: !!(dialogHost && !dialogHost.hidden),
    hasGuideDialog: !!document.querySelector('.guide-dialog'),
    guideSeen: !!store.get().settings.app.guideSeen,
  };

  store.replace({}, 'qa-nu-reset');
  await sleep(300);
  R.defaults = {
    guideSeen: !!store.get().settings.app.guideSeen,
    notesAutoOpen: !!store.get().settings.app.notesAutoOpen,
    oldNotesMini: 'notesMini' in (store.get().settings.app || {}),
  };

  // 2) 便签页右上角的悬浮小窗开关：打开/关闭都应真正作用于主进程窗口
  registry.activate('notes');
  await sleep(300);
  const miniBtn = document.querySelector('[data-ref="mini"]');
  const labelOf = () => (document.querySelector('[data-ref="miniLabel"]') || {}).textContent || '';
  R.notesUi = {
    hasButton: !!miniBtn,
    initialLabel: labelOf(),
  };
  if (miniBtn) {
    const s0 = await window.ff.notesMiniStatus();
    miniBtn.click();
    await sleep(900);
    const s1 = await window.ff.notesMiniStatus();
    R.notesUi.afterOpen = { status: !!(s1 && s1.open), label: labelOf() };
    miniBtn.click();
    await sleep(450);
    const s2 = await window.ff.notesMiniStatus();
    R.notesUi.afterClose = { status: !!(s2 && s2.open), label: labelOf() };
    R.notesUi.initialStatus = !!(s0 && s0.open);
  }
  R.notesUi.autoOpenStillOff = !store.get().settings.app.notesAutoOpen;

  // 3) 设置页：开关已改名为「启动时自动打开便签小窗」
  registry.activate('settings');
  await sleep(250);
  R.settingsUi = {
    hasAutoOpenLabel: Array.from(document.querySelectorAll('.set-label'))
      .some(n => n.textContent === '启动时自动打开便签小窗'),
    hasGuideButton: Array.from(document.querySelectorAll('button'))
      .some(b => b.textContent === '重新打开'),
  };

  // 4) 统计月历：点开今天，编辑器里的表情按钮数量
  registry.activate('stats');
  await sleep(300);
  const todayCell = document.querySelector('.cal-cell.is-today');
  R.moods = { hasTodayCell: !!todayCell };
  if (todayCell) {
    todayCell.click();
    await sleep(220);
    R.moods.editorVisible = !!document.querySelector('[data-ref="calEdit"]') &&
      !document.querySelector('[data-ref="calEdit"]').hidden;
    R.moods.buttons = document.querySelectorAll('.cal-mood-btn').length;
    R.moods.firstRow = Array.from(document.querySelectorAll('.cal-mood-btn')).slice(0, 10)
      .map(b => b.textContent);
    R.moods.overflowX = (() => {
      const p = document.getElementById('page-host');
      return p ? p.scrollWidth > p.clientWidth : null;
    })();
  }

  return R;
})();
