(async () => {
  await new Promise(r => setTimeout(r, 800));
  const btns = Array.from(document.querySelectorAll('button')).map(b => ({ t: (b.textContent||'').trim().slice(0,20), c: b.className, d: b.dataset.preset || b.dataset.min || '' }));
  console.log('EVAL_RESULT ' + JSON.stringify({ buttons: btns.slice(0, 40) }));
})();
