(async () => {
  const { registry } = window.__ff;
  registry.activate('noise');
  await new Promise(r => setTimeout(r, 9000));
  const frame = document.querySelector('.noise-frame');
  const loading = document.querySelector('.noise-loading');
  let probe = null;
  try { probe = frame && frame.contentWindow ? frame.contentWindow.location.href : 'no-window'; } catch (e) { probe = 'err:' + e.message; }
  return { loadingDisplay: loading ? loading.style.display : null, loadingClass: loading ? loading.className : null, frameSrc: frame ? frame.src : null, inner: probe };
})();