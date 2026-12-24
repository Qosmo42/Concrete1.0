/* R35 补充：app://note-image 协议真实加载与越权拒绝。 */
(async () => {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const out = { ok: false, checks: [], errors: [] };
  const check = (name, pass, detail) => {
    const item = { name, pass: !!pass, detail };
    out.checks.push(item);
    if (!item.pass) out.errors.push(item);
  };
  try {
    const okRes = await fetch('app://note-image/note-qa-r35.png');
    check('note-image-fetch-200', okRes.ok, okRes.status);
    const blob = await okRes.blob();
    check('note-image-content-type', blob.type === 'image/png', blob.type);
    check('note-image-bytes', blob.size > 0, blob.size);
    const img = new Image();
    const loaded = await new Promise((resolve) => {
      img.onload = () => resolve(true);
      img.onerror = () => resolve(false);
      img.src = 'app://note-image/note-qa-r35.png';
      setTimeout(() => resolve(false), 3000);
    });
    check('note-image-img-decodes', loaded && img.naturalWidth === 1, [loaded, img.naturalWidth, img.naturalHeight]);
    const badRes = await fetch('app://note-image/note-../secret.png');
    check('note-image-traversal-403', badRes.status === 403, badRes.status);
    const txtRes = await fetch('app://note-image/note-qa-r35.txt');
    check('note-image-ext-rejected', txtRes.status === 403, txtRes.status);
    out.ok = out.errors.length === 0;
  } catch (e) {
    out.errors.push({ name: 'exception', detail: e && e.message ? e.message : String(e) });
    out.ok = false;
  }
  console.log(JSON.stringify(out));
  return out;
})();
