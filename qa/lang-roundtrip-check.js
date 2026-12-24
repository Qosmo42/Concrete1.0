// 语言往返：中→英→中→英→中，每次都要真的换干净。
// 重点盯「只渲染一次」的区块：侧边栏、设置页卡片、当前页内容。
(async () => {
  const ff = window.__ff;
  const wait = (ms) => new Promise(r => setTimeout(r, ms));
  const CJK = /[\u4e00-\u9fa5]/;
  const SKIP = '[data-i18n-skip],script,style,textarea';

  const cjkNodes = (root) => {
    const out = [];
    if (!root) return out;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      const t = w.currentNode.nodeValue || '';
      if (!CJK.test(t)) continue;
      const el = w.currentNode.parentElement;
      if (!el || el.closest(SKIP)) continue;
      out.push(t.trim().slice(0, 40));
    }
    return out;
  };
  const cjkAttrs = (root) => {
    const out = [];
    if (!root) return out;
    for (const el of root.querySelectorAll('[title],[placeholder],[aria-label]')) {
      if (el.closest(SKIP)) continue;
      for (const a of ['title', 'placeholder', 'aria-label']) {
        const v = el.getAttribute(a);
        if (v && CJK.test(v)) out.push(a + '=' + v.slice(0, 30));
      }
    }
    return out;
  };
  const setLang = async (l) => {
    ff.store.commit('settings:app', (d) => { d.settings.app.lang = l; });
    ff.bus.emit('settings:app');
    await wait(760);
  };

  const sidebar = document.getElementById('sidebar');
  const host = document.getElementById('page-host');
  const checks = [];

  // 先落到设置页：它是「卡片式、渲染一次」的重灾区
  // 截图存档可能停在英文，先把语言钉回中文，基线才有可比性
  await setLang('zh');
  try { ff.registry.activate('settings'); } catch (e) { /* 忽略 */ }
  await wait(600);

  const zh0Side = cjkNodes(sidebar).length;
  const zh0Set = cjkNodes(host).length;
  checks.push({ name: '中文基线（侧边栏有中文）', pass: zh0Side > 0, detail: 'sidebar CJK=' + zh0Side });
  checks.push({ name: '中文基线（设置页有中文）', pass: zh0Set > 0, detail: 'settings CJK=' + zh0Set });

  // ---- 第 1 轮：中 → 英 ----
  await setLang('en');
  const en1Side = cjkNodes(sidebar);
  const en1Set = cjkNodes(host);
  const en1Attr = cjkAttrs(document.body);
  checks.push({ name: '英文：侧边栏无残留中文', pass: en1Side.length === 0, detail: en1Side.slice(0, 6).join(' | ') });
  checks.push({ name: '英文：设置页无残留中文', pass: en1Set.length === 0, detail: en1Set.slice(0, 6).join(' | ') });
  checks.push({ name: '英文：属性无残留中文', pass: en1Attr.length <= 2, detail: en1Attr.slice(0, 6).join(' | ') });

  // ---- 第 1 轮：英 → 中（核心回归点）----
  await setLang('zh');
  const zh1Side = cjkNodes(sidebar);
  const zh1Set = cjkNodes(host);
  checks.push({ name: '切回中文：侧边栏恢复', pass: zh1Side.length === zh0Side, detail: zh1Side.length + ' / ' + zh0Side });
  checks.push({ name: '切回中文：设置页恢复', pass: zh1Set.length >= Math.ceil(zh0Set * 0.9), detail: zh1Set.length + ' / ' + zh0Set });
  const themeBtn = document.getElementById('sidebarTheme');
  const themeLabel = themeBtn ? themeBtn.getAttribute('aria-label') || '' : '';
  checks.push({ name: '切回中文：侧边栏按钮提示是中文', pass: CJK.test(themeLabel), detail: themeLabel });

  // ---- 第 2 轮：中 → 英 → 中（验证台账第二次仍然有效）----
  await setLang('en');
  const en2Set = cjkNodes(host).length;
  await setLang('zh');
  const zh2Set = cjkNodes(host);
  checks.push({ name: '第二轮英文：设置页仍干净', pass: en2Set <= 2, detail: 'CJK=' + en2Set });
  checks.push({ name: '第二轮切回：设置页仍能恢复', pass: zh2Set.length >= Math.ceil(zh0Set * 0.9), detail: zh2Set.length + ' / ' + zh0Set });

  // ---- 顺手看一眼任务页（列表内容多、规则多）----
  await setLang('en');
  try { ff.registry.activate('tasks'); } catch (e) { /* 忽略 */ }
  await wait(600);
  const taskEn = cjkNodes(host).length;
  await setLang('zh');
  try { ff.registry.activate('tasks'); } catch (e) { /* 忽略 */ }
  await wait(600);
  const taskZh = cjkNodes(host).length;
  checks.push({ name: '任务页：英文干净 / 中文恢复', pass: taskEn <= 2 && taskZh > 2, detail: 'en=' + taskEn + ' zh=' + taskZh });

  // ---- 专注模式浮层：只建一次、常驻 body，最容易残留 ----
  await setLang('en');
  try { ff.focusMode.open(); } catch (e) { /* 忽略 */ }
  await wait(760);
  const fm = document.querySelector('.focus-mode');
  const focusEn = cjkNodes(fm).length;
  await setLang('zh');
  await wait(600);
  const focusZh = cjkNodes(fm).length;
  await setLang('en');
  await wait(600);
  const focusEn2 = cjkNodes(fm).length;
  checks.push({ name: '专注模式：英文干净', pass: !!fm && focusEn <= 1, detail: 'en=' + focusEn + ' / en2=' + focusEn2 });
  checks.push({ name: '专注模式：切回中文恢复', pass: focusZh > 4, detail: 'zh=' + focusZh });
  try { ff.focusMode.close(); } catch (e) { /* 忽略 */ }
  await setLang('zh');
  await wait(400);

  const errors = checks.filter(c => !c.pass).map(c => ({ name: c.name, detail: c.detail || '' }));
  return {
    ok: errors.length === 0,
    errors,
    checks,
    out: {
      zh0Side, zh0Set, en1Side: en1Side.length, en1Set: en1Set.length,
      zh1Side: zh1Side.length, zh1Set: zh1Set.length, zh2Set: zh2Set.length,
      lang: ff.store.get().settings.app.lang,
    },
  };
})();
