(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  store.replace({}, 'qa-r130-notes-shot-reset');
  await sleep(300);
  registry.activate('notes');
  await sleep(500);
  store.commit('qa-r130-notes-shot-seed', (d) => {
    d.notes = [
      { id: 'qa-r130-n1', text: '读完《光催化综述》第三节，记下两个待验证的参数。', pinned: true, createdAt: Date.now() - 3600000, updatedAt: Date.now() - 600000 },
      { id: 'qa-r130-n2', text: '**下周实验**\n1. 催化剂 A 的空白对照\n2. 延长光照时间到 90 分钟', pinned: false, createdAt: Date.now() - 86400000, updatedAt: Date.now() - 7200000 },
      { id: 'qa-r130-n3', text: '便签里也可以随手放一个表情，记录当时的状态。', pinned: false, createdAt: Date.now() - 172800000, updatedAt: Date.now() - 9000000 },
    ];
  });
  await sleep(900);
  const btn = document.querySelector('.notes-page .md-btn[data-md="emoji"]');
  if (btn) btn.click();
  await sleep(450);
})()
