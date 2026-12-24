// 弹层英文覆盖扫描：塔罗抽牌（正面释义展开）与挑战中心（卡片 + 详情）。
// 这两个面板是「点开后才有文案」，nav 级覆盖率检查看不到，所以单独扫一遍。
// 输出 ok + panels，panels 里就是还需要补词条的原句。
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
    return [...hits.entries()].map(([text, count]) => ({ text, count }));
  }

  const pack = (root) => {
    const bad = collect(root);
    return {
      total: bad.reduce((s, x) => s + x.count, 0),
      unique: bad.length,
      samples: bad.sort((a, b) => b.count - a.count).slice(0, 120).map(x => (x.text.length > 140 ? x.text.slice(0, 140) + '…' : x.text)),
    };
  };

  ff.store.commit('settings:app', (d) => { d.settings.app.lang = 'en'; });
  ff.bus.emit('settings:app');
  await wait(500);

  const panels = {};

  // 1. 塔罗：开弹层 → 抽一张
  try {
    ff.registry.activate('toolkit');
    await wait(700);
    const open = document.querySelector('[data-ref=tarotOpen]');
    if (open) open.click();
    await wait(600);
    panels.tarotPick = pack(document.querySelector('.tarot-overlay'));
    const card = document.querySelector('.tarot-pick-card');
    if (card) card.click();
    await wait(700);
    panels.tarotReveal = pack(document.querySelector('.tarot-overlay'));
    const close = document.querySelector('.tarot-overlay .tarot-close, .tarot-overlay [data-ref=tarotClose]');
    if (close) close.click();
    await wait(400);
  } catch (e) {
    panels.tarotError = String(e && e.message || e);
  }

  // 2. 挑战中心：开面板 → 点第一张卡进详情
  try {
    ff.registry.activate('forest');
    await wait(900);
    const btn = document.querySelector('[data-ref=challengeBtn]');
    if (btn) btn.click();
    await wait(900);
    panels.challengeList = pack(document.querySelector('.challenge-center, .challenge-sheet, .challenge-panel') || document.body);
    const item = document.querySelector('.challenge-card, .challenge-item, .challenge-tile');
    if (item) item.click();
    await wait(800);
    panels.challengeDetail = pack(document.querySelector('.challenge-center, .challenge-sheet, .challenge-panel') || document.body);
  } catch (e) {
    panels.challengeError = String(e && e.message || e);
  }

  const keys = ['tarotPick', 'tarotReveal', 'challengeList', 'challengeDetail'];
  const labels = { tarotPick: '塔罗抽牌页', tarotReveal: '塔罗翻牌页', challengeList: '挑战中心列表', challengeDetail: '挑战详情' };
  const checks = [];
  const errors = [];
  for (const k of keys) {
    const p = panels[k];
    const pass = !!p && p.unique === 0;
    const detail = !p ? '面板没打开' : (p.unique === 0 ? '无中文残留' : p.unique + ' 条：' + p.samples.slice(0, 6).join(' / '));
    checks.push({ name: labels[k] + '英文覆盖', pass, detail });
    if (!pass) errors.push({ name: labels[k] + '英文覆盖', detail });
  }
  const opened = !panels.tarotError && !panels.challengeError;
  checks.push({ name: '弹层都能打开', pass: opened, detail: opened ? '正常' : String(panels.tarotError || panels.challengeError) });
  if (!opened) errors.push({ name: '弹层都能打开', detail: String(panels.tarotError || panels.challengeError) });

  const leftovers = keys.reduce((s, k) => s + ((panels[k] && panels[k].unique) || 0), 0);

  // 扫完把语言切回中文，避免把测试存档留在英文态影响后续脚本
  ff.store.commit('settings:app', (d) => { d.settings.app.lang = 'zh'; });
  ff.bus.emit('settings:app');
  await wait(300);

  return { ok: errors.length === 0 && leftovers === 0, leftovers, errors, checks, panels };
})()
