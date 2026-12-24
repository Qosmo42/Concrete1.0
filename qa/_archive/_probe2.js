(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const { registry, store } = window.__ff;
  store.replace({}, 'probe2');
  await sleep(300);
  const out = { ok: true, checks: [] };
  out.registryIds = (() => { try { return Object.keys((registry && registry.modules) || {}); } catch (e) { return String(e); } })();
  try { registry.activate('forest'); } catch (e) { out.err = String(e); }
  await sleep(2000);
  out.active = (document.querySelector('.nav-item.is-active, [aria-current="page"]') || {}).textContent;
  out.gardenScene = !!document.querySelector('.garden-scene');
  out.cards = Array.from(document.querySelectorAll('.card')).slice(0, 14).map((n) => (n.className || '').slice(0, 40) + ' | ' + (n.querySelector('h2,h3,.card-title') || {}).textContent);
  out.bodyText = (document.body.innerText || '').slice(0, 600);
  return out;
})()
