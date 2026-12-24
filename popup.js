const $ = id => document.getElementById(id);
const store = chrome.storage.local;
const status = (t, bad) => { $('status').textContent = t; $('status').className = bad ? 'bad' : ''; };
// Same page runs as the toolbar popup and in Chrome's side panel; only a popup should close itself
const SIDE = !!chrome.extension?.getViews && !chrome.extension.getViews({ type: 'popup' }).includes(window);
document.body.classList.toggle('side', SIDE);
const done = () => { if (!SIDE) window.close(); };
const h = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

const ICON = { goto: '🌐', click: '👆', dblclick: '✌️', right: '🖱️', type: '⌨️' };
const VERB = { click: 'Click', dblclick: 'Double-click', right: 'Right-click' };

async function send(cmd) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  try {
    await chrome.tabs.sendMessage(tab.id, { cmd });
    return true;
  } catch {
    status('Can’t reach this page. Reload it, or it’s a page Chrome protects (chrome://, Web Store).', true);
    return false;
  }
}

function describe(c) {
  if (c.type === 'goto') return `Open ${c.url}`;
  const what = c.text ? `“${c.text}”` : (c.tag || 'element').toLowerCase();
  return c.type === 'type' ? `Type “${c.value}” in ${what}` : `${VERB[c.type] || 'Click'} ${what}`;
}

function stepRow(c, i, clicks) {
  const wait = h('input', { type: 'number', min: 0, value: c.wait, title: 'Wait before this step (ms)' });
  wait.onchange = () => { clicks[i].wait = Math.max(0, +wait.value || 0); store.set({ clicks }); };
  const del = h('button', { className: 'icon', textContent: '✕', title: 'Remove step' });
  del.onclick = () => { clicks.splice(i, 1); store.set({ clicks }); };
  return h('li', {},
    h('span', { className: 'n', textContent: i + 1 }),
    h('span', { className: 't', textContent: ICON[c.type] || ICON.click }),
    h('span', { className: 'what', textContent: describe(c), title: c.url || c.sel }),
    wait, del);
}

function profileRow(name, p) {
  const load = h('button', { className: 'btn', textContent: 'Load' });
  load.onclick = async () => {
    await store.set({ clicks: p.clicks, settings: p.settings || {} });
    status(`Loaded “${name}”. Open the page and press Play.`);
  };
  const exp = h('button', { className: 'icon', textContent: '⇩', title: 'Export this profile' });
  exp.onclick = () => download({ profiles: { [name]: p } }, name);
  const del = h('button', { className: 'icon', textContent: '✕', title: 'Delete profile' });
  del.onclick = async () => {
    if (!confirm(`Delete profile “${name}”? This can’t be undone.`)) return;
    const { profiles = {} } = await store.get('profiles');
    delete profiles[name];
    await store.set({ profiles });
    status(`Deleted “${name}”.`);
  };
  return h('div', { className: 'card profile' },
    h('span', { className: 'grow' }, h('b', { textContent: name }), h('span', { className: 'mute', textContent: ` · ${p.clicks.length} step${p.clicks.length === 1 ? '' : 's'}` })),
    load, exp, del);
}

async function render() {
  const { clicks = [], profiles = {}, settings = {}, recording, run } = await store.get(['clicks', 'profiles', 'settings', 'recording', 'run']);
  const state = recording ? 'rec' : run ? 'play' : 'idle';
  document.body.dataset.state = state;
  $('pill').textContent = { rec: '● Recording', play: '▶ Playing', idle: 'Ready' }[state];
  $('record').firstChild.textContent = recording ? '■ Stop recording' : '● Record';
  $('play').firstChild.textContent = run ? '■ Stop' : '▶ Play';

  $('stepCount').textContent = clicks.length;
  if (!$('steps').contains(document.activeElement)) // don't redraw under the user's cursor
    $('steps').replaceChildren(...(clicks.length ? clicks.map((c, i) => stepRow(c, i, clicks))
      : [h('li', { className: 'empty', textContent: 'No steps yet. Press Record and click around the page, or import a file.' })]));

  for (const k of SETTING_KEYS) if (document.activeElement !== $(k) && settings[k] != null) $(k).value = settings[k];

  const names = Object.keys(profiles).sort((a, b) => a.localeCompare(b));
  $('profiles').replaceChildren(...(names.length ? names.map(n => profileRow(n, profiles[n]))
    : [h('div', { className: 'card empty-card', textContent: 'No saved recordings yet. Name the current one below.' })]));
}

function download(data, name) {
  const a = h('a', {
    href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })),
    download: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'recording'}.click-recorder.json`,
  });
  a.click();
}

// ---- tabs ----
document.querySelectorAll('nav button').forEach(b => b.onclick = () => {
  document.querySelectorAll('nav button').forEach(x => x.classList.toggle('on', x === b));
  document.querySelectorAll('section').forEach(s => s.classList.toggle('on', s.id === 'tab-' + b.dataset.tab));
  store.set({ popupTab: b.dataset.tab });
});
store.get('popupTab').then(({ popupTab }) => document.querySelector(`nav [data-tab="${popupTab}"]`)?.click());

// ---- actions ----
$('record').onclick = async () => {
  const { recording } = await store.get('recording');
  if (recording) return store.remove('recording');
  if (await send('record')) done();
};
$('play').onclick = async () => {
  const { run } = await store.get('run');
  if (run) return store.remove('run');
  if (await send('play')) done();
};
$('clear').onclick = async () => {
  const { clicks = [] } = await store.get('clicks');
  if (clicks.length && confirm(`Remove all ${clicks.length} steps? Saved profiles are kept.`)) store.set({ clicks: [] });
};

for (const k of SETTING_KEYS) $(k).onchange = () =>
  store.set({ settings: Object.fromEntries(SETTING_KEYS.map(k => [k, Math.max(0, +$(k).value || 0)])) });

$('save').onclick = async () => {
  const name = $('name').value.trim();
  if (!name || name === '__proto__') return status('Type a name for this recording first.', true);
  const { clicks = [], settings = {}, profiles = {} } = await store.get(['clicks', 'settings', 'profiles']);
  if (!clicks.length) return status('Nothing to save: record some steps first.', true);
  if (profiles[name] && !confirm(`Replace the saved “${name}”?`)) return;
  profiles[name] = { clicks, settings };
  await store.set({ profiles });
  $('name').value = '';
  status(`Saved “${name}” (${clicks.length} steps).`);
};
$('name').onkeydown = e => { if (e.key === 'Enter') $('save').click(); };

$('export').onclick = async () => {
  const { profiles = {} } = await store.get('profiles');
  if (!Object.keys(profiles).length) return status('No saved profiles to export yet.', true);
  download({ profiles }, 'all-profiles');
};
// A full tab, not the popup: Chrome closes popups when a file picker opens
$('import').onclick = () => chrome.tabs.create({ url: 'import.html' });

$('copyGuide').onclick = async () => {
  const guide = await (await fetch(chrome.runtime.getURL('FORMAT.md'))).text();
  await navigator.clipboard.writeText(guide);
  status('Copied. Paste it to your AI, then tell it what to record.');
};

// Hotkeys: Chrome leaves them unset when another extension already uses the same keys
chrome.commands.getAll(cmds => {
  const key = n => cmds.find(c => c.name === n)?.shortcut || '';
  const rk = key('toggleRecord'), pk = key('togglePlay');
  $('recKey').textContent = rk;
  $('playKey').textContent = pk;
  const link = h('a', { textContent: rk && pk ? 'change' : 'Set hotkeys' });
  link.onclick = () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
  $('keys').replaceChildren(...(rk && pk ? ['⌨ Hotkeys work on any page · ', link] : ['⌨ ', link, ' to record and play without opening this']));
});

// Side panel: stays open while you use the page
let windowId;
chrome.windows?.getCurrent(w => { windowId = w.id; });
$('side').onclick = () => {
  // Firefox calls it the sidebar
  if (globalThis.browser?.sidebarAction?.open) return browser.sidebarAction.open().then(done, e => status(`Couldn’t open the sidebar: ${e.message}`, true));
  // sidePanel.open must run straight from the click, so the window id is looked up in advance
  if (!chrome.sidePanel?.open) return status('This browser has no side panel (needs Chrome 116 or newer).', true);
  chrome.sidePanel.open({ windowId }).then(done, e => status(`Couldn’t open the side panel: ${e.message}`, true));
};

// Chrome focuses the first button when the popup opens, which draws a focus ring on it
setTimeout(() => document.activeElement?.blur(), 0);

chrome.storage.onChanged.addListener(render);
render();
