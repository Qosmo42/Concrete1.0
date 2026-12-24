/* R103：草地 / 海底两套空状态特写，检查「正中一行字」的可读性 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const ff = window.__ff;
  const s = ff.store.get();
  ff.store.replace({ ...s, garden: { ...s.garden, current: null } }, 'r103');
  const shots = [];
  for (const key of ['meadow', 'underwater']) {
    try { localStorage.setItem('yantu.focus.scene', key); } catch (e) { /* 忽略 */ }
    if (ff.focusMode.isOpen()) ff.focusMode.close();
    ff.focusMode.open();
    await sleep(1700);
    const shot = await window.ff.capturePage();
    shots.push({ key, dataUrl: shot.dataUrl, w: shot.width, h: shot.height });
  }
  const line = document.querySelector('.fm-empty-line');
  const r = line.getBoundingClientRect();
  const cs = getComputedStyle(line);
  const before = getComputedStyle(document.querySelector('.fm-empty'), '::before');

  const SCALE = 0.62;
  const w = Math.round(shots[0].w * SCALE);
  const h = Math.round(shots[0].h * SCALE);
  const pad = 16;
  const cv = document.createElement('canvas');
  cv.width = w + pad * 2;
  cv.height = (h + 30) * 2 + pad;
  const cx = cv.getContext('2d');
  cx.fillStyle = '#f4f4f0';
  cx.fillRect(0, 0, cv.width, cv.height);
  const load = (src) => new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.src = src; });
  const imgs = await Promise.all(shots.map((x) => load(x.dataUrl)));
  cx.fillStyle = '#22331f';
  cx.font = '20px "Microsoft YaHei", sans-serif';
  imgs.forEach((im, i) => {
    const y = pad + i * (h + 30);
    cx.fillText('空状态 · ' + (i ? '海底' : '草地'), pad, y + 20);
    cx.drawImage(im, pad, y + 26, w, h);
  });
  const saved = await window.ff.savePng({ dataUrl: cv.toDataURL('image/png'), name: 'r103.png' });
  return {
    rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
    shadow: cs.textShadow.slice(0, 40), color: cs.color, beforeW: before.width,
    saved: saved && saved.ok,
  };
})()
