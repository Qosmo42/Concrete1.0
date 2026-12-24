// 英文覆盖率扫描（发版门槛）：切到英文后逐页统计「还剩下的中文」。
// 门槛口径：侧边栏与每个页面的真实残留必须为 0；
// 白名单只有两类——地名（用户位置，约定不翻）和依赖外部天气数据的动态句（描述词本身就是变量）。
(async () => {
  const ff = window.__ff;
  const wait = (ms) => new Promise(r => setTimeout(r, ms));

  const CJK = /[\u4e00-\u9fa5]/;
  function collect(root) {
    const hits = new Map();
    if (!root) return [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        let p = n.parentElement;
        while (p && p !== document.body) {
          const tag = p.tagName;
          if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA') return NodeFilter.FILTER_REJECT;
          if (p.hasAttribute && p.hasAttribute('data-i18n-skip')) return NodeFilter.FILTER_REJECT;
          p = p.parentElement;
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    let n;
    while ((n = walker.nextNode())) {
      const v = (n.nodeValue || '').trim();
      if (!v || !CJK.test(v)) continue;
      hits.set(v, (hits.get(v) || 0) + 1);
    }
    return [...hits.entries()].map(([text, n]) => ({ text, n }));
  }

  // 允许保留中文的两类：地名串（江西省 · 赣州市 · 章贡区）与天气动态句
  const ALLOW = [
    { name: '地名', re: /^[\u4e00-\u9fa5]{2,}(省|市|区|县)(\s*·\s*[\u4e00-\u9fa5]{2,}(省|市|区|县))*$/ },
    { name: '天气动态句', re: /^(当前[\u4e00-\u9fa5]{1,8}[，,]|今天\s*-?\d+\s*[–—-]\s*-?\d+\s*°)/ },
  ];
  const isAllowed = (text) => ALLOW.some(a => a.re.test(text));
  function split(bad) {
    const real = bad.filter(x => !isAllowed(x.text));
    return {
      real,
      realCount: real.reduce((s, x) => s + x.n, 0),
      ignored: bad.length - real.length,
    };
  }

  const before = {
    htmlLang: document.documentElement.lang,
    navSample: (document.querySelector('.nav-item .nav-text span') || {}).textContent || '',
  };

  const checks = [];
  const add = (name, ok, detail) => checks.push({ name, ok: !!ok, detail: detail === undefined ? '' : String(detail) });

  let pages = {};
  let shell = [];
  let shellSplit = { real: [], realCount: 0, ignored: 0 };
  let after = {};
  try {
    // 切到英文（走设置页同一套写入口径）
    ff.store.commit('settings:app', (d) => { d.settings.app.lang = 'en'; });
    ff.bus.emit('settings:app');
    await wait(400);

    after = {
      htmlLang: document.documentElement.lang,
      dataLang: document.documentElement.dataset.lang,
      stored: ff.store.get().settings.app.lang,
      navSample: (document.querySelector('.nav-item .nav-text span') || {}).textContent || '',
      navTexts: [...document.querySelectorAll('.nav-item .nav-text span')].map(x => x.textContent),
      brandSub: (document.querySelector('.brand-text span') || {}).textContent || '',
    };

    const ids = ff.registry.navIds();
    for (const id of ids) {
      try {
        ff.registry.activate(id);
      } catch (e) { /* 单个页面失败不影响其他页 */ }
      // 花园/图鉴这类页面先渲染骨架、再异步补数据，等太短会漏掉后补的那批文案
      await wait(900);
      const host = document.getElementById('page-host');
      const bad = collect(host);
      const s = split(bad);
      pages[id] = {
        total: bad.reduce((x, y) => x + y.n, 0),
        unique: bad.length,
        realCount: s.realCount,
        ignored: s.ignored,
        samples: s.real.sort((a, b) => b.n - a.n).slice(0, 80).map(x => x.text.length > 120 ? x.text.slice(0, 120) + '…' : x.text),
      };
    }

    shell = collect(document.getElementById('sidebar')).concat(collect(document.getElementById('toast-host')));
    shellSplit = split(shell);
  } finally {
    // 无论成败都切回中文，避免影响同一台机器上的后续检查
    try {
      ff.store.commit('settings:app', (d) => { d.settings.app.lang = 'zh'; });
      ff.bus.emit('settings:app');
      await wait(300);
    } catch (e) { /* 还原失败只影响体验，不影响本轮结论 */ }
  }

  add('切英文生效', after.htmlLang === 'en' && after.dataLang === 'en' && after.stored === 'en',
    `lang=${after.htmlLang}/${after.dataLang}/${after.stored}`);
  add('侧边栏切英文', /[A-Za-z]/.test(after.navSample) && !CJK.test(after.navSample), after.navSample);
  add('侧边栏无中文残留', shellSplit.realCount === 0,
    shellSplit.realCount ? shellSplit.real.map(x => x.text).join(' | ') : `白名单 ${shellSplit.ignored} 项`);
  for (const id of Object.keys(pages)) {
    const p = pages[id];
    add('页面 ' + id, p.realCount === 0,
      p.realCount ? p.samples.slice(0, 3).join(' | ') : `白名单 ${p.ignored} 项`);
  }
  const totalReal = Object.values(pages).reduce((s, p) => s + p.realCount, 0) + shellSplit.realCount;
  add('全站中文残留为 0', totalReal === 0, totalReal + ' 处');

  const ok = checks.every(c => c.ok);
  return { ok, before, after, shell: shellSplit, pages, checks };
})()
