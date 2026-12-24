(async () => {
  const btn = Array.from(document.querySelectorAll('.wb-board-bar button')).find((b) => b.title === '新建一张白板');
  if (!btn) throw new Error('new board button missing');
  btn.click();
  await new Promise((r) => setTimeout(r, 160));
  const input = document.querySelector('#dialog-host .dialog input');
  if (!input) throw new Error('new board dialog input missing');
  input.value = '空态验收';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  const ok = document.querySelector('#dialog-host .dialog-actions .btn-primary');
  if (!ok) throw new Error('new board dialog ok missing');
  ok.click();
  await new Promise((r) => setTimeout(r, 900));
  return {
    title: document.querySelector('.wb-board-select') ? document.querySelector('.wb-board-select').selectedOptions[0].textContent : '',
    cards: document.querySelectorAll('.wb-node').length,
    empty: !!document.querySelector('.wb-empty'),
  };
})()
