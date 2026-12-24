(async () => {
  const { registry } = window.__ff;
  registry.activate('noise');
  await new Promise(r => setTimeout(r, 4500));
  const frame = document.querySelector('.noise-frame');
  const wrap = document.querySelector('.noise-frame-wrap');
  const card = document.querySelector('.noise-card');
  const page = document.querySelector('.noise-page');
  return {
    active: registry.activeId,
    nav: [...document.querySelectorAll('#nav button, #nav a')].map(x => x.textContent.trim()).join('|'),
    frameSrc: frame ? frame.src : null,
    frameBox: wrap ? [Math.round(wrap.getBoundingClientRect().width), Math.round(wrap.getBoundingClientRect().height)] : null,
    cardH: card ? Math.round(card.getBoundingClientRect().height) : null,
    pageH: page ? Math.round(page.getBoundingClientRect().height) : null,
    hostScroll: document.getElementById('page-host').scrollHeight,
    hostClient: document.getElementById('page-host').clientHeight,
  };
})();