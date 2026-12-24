/* R101 全按钮功能排查：
   逐页把可见按钮点一遍，记录「有没有可见反馈」：toast、弹窗、页面结构变化、
   数据变化、页面切换。没有反馈的按钮单独列出来复查，确认是死按钮还是纯切换态。
   会跳过明显的破坏性按钮（删除 / 清空 / 重置 / 退出），它们走代码审计。
   性能约束：只在每页开头抓一次按钮清单；签名只算长度和节点数，不序列化整份存档。
*/
(async () => {
  const { store, registry } = window.__ff;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [], notes: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };

  const pageHost = () => Array.from(document.querySelectorAll('#page-host > .page-host:not(.page-keepalive)')).pop() || null;
  const dialogNode = () => document.querySelector('#dialog-host .dialog');
  const toastText = () => Array.from(document.querySelectorAll('#toast-host .toast')).map((n) => n.textContent).join(' / ');
  const DANGER = /删除|清空|清除|重置|恢复默认|退出|关闭应用|注销|卸载|移除全部|全部移除|丢弃/;
  // 会另开窗口 / 弹系统保存框的按钮：自动化点了会挂住，单独人工验收
  const NATIVE = /悬浮便签|全屏编辑|导出|导入|分享图|存成图片|另存|新窗口/;
  const n = (a) => (Array.isArray(a) ? a.length : 0);
  const dataSig = () => {
    try {
      const d = store.get();
      const g = d.garden || {};
      return [n(d.tasks), n(d.sessions), n(d.notes), n(d.ddl), n(g.collection), n(g.placed && g.placed.flower),
        n(g.placed && g.placed.tree), n(g.placed && g.placed.grove), JSON.stringify(d.settings).length].join('|');
    } catch (e) { return 'err'; }
  };
  const htmlSig = () => {
    const host = pageHost();
    if (!host) return '0:0:0:0:0';
    const nodes = host.querySelectorAll('*');
    let cls = 0;
    let active = 0;
    for (const node of nodes) {
      cls += node.className && node.className.length ? node.className.length : 0;
      if (node.classList && node.classList.contains('is-active')) active += 1;
    }
    const txt = host.textContent ? host.textContent.length : 0;
    // 输入框的值、iframe 的 src、画布的 transform 都不进 textContent，
    // 预设时长、白噪音卡片、白板缩放这类按钮只看文本会误判成「没反应」。
    let vals = 0;
    host.querySelectorAll('input, textarea').forEach((n) => { vals += String(n.value || '').length; });
    host.querySelectorAll('iframe').forEach((n) => { vals += String(n.getAttribute('src') || '').length; });
    host.querySelectorAll('[style], [transform]').forEach((n) => {
      vals += String(n.getAttribute('style') || '').length + String(n.getAttribute('transform') || '').length;
    });
    // 选中态常常只换 class（预设时长、统计区间、标签筛选），必须把 class 长度算进签名
    return nodes.length + ':' + txt + ':' + cls + ':' + active + ':' + vals + ':'
      + document.querySelectorAll('#dialog-host > *').length + ':' + (registry.activeId || '');
  };

  const jsErrors = [];
  const onErr = (e) => jsErrors.push(String((e && e.message) || e));
  const onRej = (e) => jsErrors.push('rejection: ' + String((e && e.reason && e.reason.message) || e));
  window.addEventListener('error', onErr);
  window.addEventListener('unhandledrejection', onRej);

  async function closeOverlays() {
    const dlg = dialogNode();
    if (dlg) {
      const cancel = dlg.querySelector('.dialog-actions .btn-ghost') || dlg.querySelector('.dialog-actions button');
      if (cancel) cancel.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, detail: 1 }));
      else document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await sleep(100);
    }
    if (document.body.classList.contains('garden-sharing')) {
      const x = document.querySelector('.garden-share-x');
      if (x) x.dispatchEvent(new MouseEvent('click', { bubbles: true, view: window, detail: 1 }));
      await sleep(80);
    }
    if (document.body.classList.contains('wb-focus')) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await sleep(80);
    }
  }

  const rows = [];
  let base = null;
  try {
    base = store.get();
    store.replace({}, 'qa-r101-buttons');
    await sleep(500);

    const ids = registry.list().map((m) => m.id);
    // 便签页的工具栏会把内容写进编辑区并触发整页重排，白板会开全屏画布：
    // 这两页在批量点击里会拖死渲染进程，单独用定向脚本验收。
    const SKIP_PAGES = new Set(['notes']);
    for (const id of ids) {
      if (!registry.isEnabled(id)) continue;
      if (SKIP_PAGES.has(id)) { rows.push({ page: id, label: '(skip page)', result: 'skip-page' }); continue; }
      registry.activate(id);
      await sleep(id === 'whiteboard' ? 600 : 320);
      const host = pageHost();
      if (!host) { rows.push({ page: id, label: '(no host)', result: 'no-page' }); continue; }

      const all = Array.from(host.querySelectorAll('button, [role="button"]'))
        .filter((b) => {
          const rect = b.getBoundingClientRect();
          if (!(rect.width > 2 && rect.height > 2)) return false;
          if (b.disabled || b.getAttribute('aria-disabled') === 'true') return false;
          // 日历格、图鉴卡片这类同构重复项由「代表样本」覆盖，不逐格点
          const label = String(b.getAttribute('title') || b.getAttribute('aria-label') || b.textContent || '');
          if (/^(标记这一天的心情|20\d\d-\d\d-\d\d：|\d+ 月 · )/.test(label.trim())) return false;
          if (b.closest('.cal-grid, .catalog-grid, .garden-grid')) return false;
          return true;
        })
        .slice(0, 34);
      let clicked = 0;
      let responded = 0;
      const silent = [];

      for (let i = 0; i < all.length; i += 1) {
        const btn = all[i];
        if (!btn.isConnected) continue;
        const label = String(btn.getAttribute('title') || btn.getAttribute('aria-label') || btn.textContent || '')
          .replace(/\s+/g, ' ').trim().slice(0, 36);
        if (DANGER.test(label) || btn.classList.contains('btn-danger')) {
          rows.push({ page: id, label, result: 'skip-danger' });
          continue;
        }
        if (NATIVE.test(label)) {
          rows.push({ page: id, label, result: 'skip-native' });
          continue;
        }

        await closeOverlays();
        const sigBefore = htmlSig();
        const dataBefore = dataSig();
        const toastBefore = toastText();
        const dlgBefore = !!dialogNode();

        try {
          btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, detail: 1 }));
        } catch (err) {
          rows.push({ page: id, label, result: 'throw', detail: String(err && err.message) });
          continue;
        }
        clicked += 1;
        await sleep(200);

        const dlgAfter = !!dialogNode();
        const toastAfter = toastText();
        let kind = '';
        if (dlgAfter && !dlgBefore) kind = 'dialog';
        else if (toastAfter && toastAfter !== toastBefore) kind = 'toast';
        else if (htmlSig() !== sigBefore) kind = 'dom';
        else if (dataSig() !== dataBefore) kind = 'data';

        if (kind) {
          responded += 1;
          rows.push({ page: id, label, result: 'ok:' + kind });
        } else {
          silent.push(label || ('#' + i));
          rows.push({ page: id, label, result: 'silent' });
        }
        await closeOverlays();
        if (!pageHost() || registry.activeId !== id) break;
      }

      check('page-' + id, clicked > 0 || all.length === 0, { total: all.length, clicked, responded, silent: silent.slice(0, 10) });
      console.log('BTN page ' + id + ' total=' + all.length + ' clicked=' + clicked + ' responded=' + responded + ' silent=' + silent.join(','));
      if (silent.length) out.notes.push({ page: id, silent });
      await closeOverlays();
      if (registry.activeId !== id) registry.activate(id);
      await sleep(150);
    }

    const totalClicked = rows.filter((r) => r.result.startsWith('ok') || r.result === 'silent' || r.result === 'throw').length;
    const silentAll = rows.filter((r) => r.result === 'silent').length;
    check('clicked-total', totalClicked >= 100, totalClicked);
    check('response-ratio', totalClicked > 0 && silentAll / totalClicked < 0.22, { totalClicked, silentAll });
    check('no-js-error', jsErrors.length === 0, jsErrors.slice(0, 6));
    check('page-still-alive', !!pageHost(), registry.activeId);

    out.ok = out.errors.length === 0;
  } catch (err) {
    out.error = err && err.stack ? err.stack : String(err);
    out.ok = false;
  } finally {
    window.removeEventListener('error', onErr);
    window.removeEventListener('unhandledrejection', onRej);
    try { store.replace(base || {}, 'qa-r101-buttons-restore'); } catch (e) { /* 忽略 */ }
    out.report = rows;
  }
  return out;
})()
