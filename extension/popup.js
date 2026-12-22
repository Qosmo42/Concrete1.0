// popup.js - UI konfigurasi & kontrol bridge.
const $ = (id) => document.getElementById(id);
const msg = (t) => { $('msg').textContent = t || ''; };

async function load() {
  const c = await chrome.storage.local.get({
    url: 'ws://127.0.0.1:8765', token: '', autoSubmit: false, mode: 'manual',
  });
  $('url').value = c.url;
  $('token').value = c.token;
  $('auto').checked = c.autoSubmit;
  setMode(c.mode, false);
  refresh();
}

function setMode(mode, push = true) {
  $('m-manual').classList.toggle('sel', mode === 'manual');
  $('m-otonom').classList.toggle('sel', mode === 'otonom');
  chrome.storage.local.set({ mode });
  if (push) bridge('set_mode', { mode });
}

async function refresh() {
  const s = await chrome.runtime.sendMessage({ type: 'status' });
  const on = s && s.connected;
  $('dot').classList.toggle('on', !!on);
}

async function bridge(command, params) {
  const r = await chrome.runtime.sendMessage({ type: 'bridge', command, params });
  if (!r || !r.ok) { msg('Error: ' + (r && r.error || 'gagal')); return null; }
  return r.res;
}

$('connect').onclick = async () => {
  await chrome.storage.local.set({ url: $('url').value.trim(), token: $('token').value });
  msg('Menyambung...');
  const r = await chrome.runtime.sendMessage({ type: 'connect' });
  msg(r && r.ok ? 'Tersambung.' : 'Gagal: ' + (r && r.error || '?'));
  refresh();
};

$('disconnect').onclick = async () => {
  await chrome.runtime.sendMessage({ type: 'disconnect' });
  msg('Terputus.'); refresh();
};

$('m-manual').onclick = () => setMode('manual');
$('m-otonom').onclick = () => setMode('otonom');

$('setEng').onclick = async () => {
  const res = await bridge('set_engagement', { path: $('eng').value.trim() });
  if (res) {
    const name = res.result && res.result.engagement;
    msg(name ? ('Engagement aktif: ' + name) : 'Engagement dibersihkan (fallback lab).');
  }
};

$('auto').onchange = () => chrome.storage.local.set({ autoSubmit: $('auto').checked });

document.addEventListener('DOMContentLoaded', load);
