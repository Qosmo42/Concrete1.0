// 诊断：逐个激活页面，报告是否切换成功、页内元素数量
(async () => {
  const { registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = [];
  for (const id of ['pomodoro', 'tasks', 'stats', 'ddl', 'forest', 'settings']) {
    let err = null;
    try {
      await registry.activate(id);
    } catch (e) {
      err = e && e.message ? e.message : String(e);
    }
    await sleep(350);
    const host = document.querySelector('#page-host');
    const active = document.querySelector('.nav-item.is-active');
    out.push({
      id,
      err,
      activeNav: active ? active.dataset.id : null,
      cards: host ? host.querySelectorAll('.card').length : -1,
      firstH: host && host.firstElementChild ? (host.firstElementChild.className || '') : '',
      h1: (host && host.querySelector('h1')) ? host.querySelector('h1').textContent : null,
    });
  }
  return out;
})();
