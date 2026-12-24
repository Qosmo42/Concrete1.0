// State lives in chrome.storage so it survives page loads:
//   recording: { tabId, last }        -> this tab keeps recording after reload / navigation
//   run: { tabId, i, n, done, end }   -> this tab resumes playback at step i after a page load
let rec = null, last = 0, playing = false, tabId = null;
const root = document.documentElement;
const store = chrome.storage.local;
const CLICKABLE = 'button,a,input,select,textarea,label,summary,[role=button],[role=menuitem],[role=option],[role=tab],[role=checkbox],[role=link],[onclick]';
const WAIT_FOR_ELEMENT = 8000; // how long replay waits for a menu/dialog/page element to show up

// Popup libraries give elements random ids (radix-:r3:, ember123): don't trust ids with digits or colons
const goodId = id => id && !/[\d:]/.test(id);

// CSS path to the element
function sel(el) {
  const parts = [];
  for (; el && el.nodeType === 1 && el !== root; el = el.parentElement) {
    if (goodId(el.id)) { parts.unshift('#' + CSS.escape(el.id)); break; }
    let i = 1;
    for (let s = el; (s = s.previousElementSibling);) if (s.tagName === el.tagName) i++;
    parts.unshift(`${el.tagName.toLowerCase()}:nth-of-type(${i})`);
  }
  return parts.join('>');
}

const isField = el => /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && !/^(submit|button|reset)$/.test(el.type);
// Fields are named by placeholder/label (their value changes); everything else by its visible text
const text = el => (isField(el)
  ? el.placeholder || el.getAttribute('aria-label') || el.name || ''
  : el.innerText || el.getAttribute('aria-label') || el.value || '').trim().slice(0, 100);
const norm = s => String(s).replace(/\s+/g, ' ').trim().toLowerCase();
// Every name an element answers to: visible text, aria-label, tooltip (icon buttons only have the last two)
const names = el => [text(el), el.getAttribute('aria-label'), el.title].filter(Boolean).map(norm);
const visible = el => el.getClientRects().length > 0;
const q = s => { try { return s ? document.querySelector(s) : null; } catch { return null; } }; // imported files may hold bad selectors

// ---- on-page bar (with a Stop button) + toolbar badge ----
// Lives in a shadow root so page CSS can't touch it and replay's element search can't see it
let host, bar, label, stopBtn;
function ui() {
  if (host) return;
  host = document.createElement('click-recorder-bar');
  const shadow = host.attachShadow({ mode: 'closed' });
  shadow.innerHTML = `<style>
    .bar { position: fixed; left: 50%; bottom: 20px; transform: translateX(-50%); z-index: 2147483647; display: flex; align-items: center; gap: 10px;
      padding: 7px 7px 7px 14px; border-radius: 999px; background: #18181ef2; color: #fff; font: 600 13px/1.2 system-ui, sans-serif;
      box-shadow: 0 6px 24px #0008; border: 1px solid #ffffff1f; white-space: nowrap; }
    .bar:not(.rec):not(.play) { padding-right: 14px; }
    .bar { cursor: grab; user-select: none; touch-action: none; }
    .bar.dragging { cursor: grabbing; }
    .grip { color: #ffffff59; font-size: 14px; letter-spacing: -2px; margin: 0 -2px 0 -6px; }
    .dot { width: 10px; height: 10px; border-radius: 50%; background: var(--c, #8e8e9c); flex: none; }
    .rec .dot { animation: pulse 1.2s ease-in-out infinite; }
    @keyframes pulse { 50% { opacity: .3; } }
    button { all: unset; cursor: pointer; background: #e5484d; color: #fff; padding: 6px 14px; border-radius: 999px; font: 600 13px/1.2 system-ui, sans-serif; }
    button:hover { filter: brightness(1.15); }
    button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
    button[hidden] { display: none; }
  </style><div class="bar" role="status" title="Drag to move · double-click to put back"><span class="grip" aria-hidden="true">⋮⋮</span><span class="dot"></span><span class="label"></span><button type="button">■ Stop</button></div>`;
  bar = shadow.querySelector('.bar');
  label = shadow.querySelector('.label');
  stopBtn = shadow.querySelector('button');
  stopBtn.addEventListener('click', stopAll);
  // Drag anywhere on the bar except the Stop button; the spot is remembered for every site
  bar.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target === stopBtn) return;
    e.preventDefault();
    const r = bar.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
    bar.setPointerCapture(e.pointerId);
    bar.classList.add('dragging');
    const move = ev => { barPos = { x: ev.clientX - dx, y: ev.clientY - dy }; place(); };
    const end = () => {
      bar.removeEventListener('pointermove', move);
      bar.removeEventListener('pointerup', end);
      bar.removeEventListener('pointercancel', end);
      bar.classList.remove('dragging');
      if (barPos) store.set({ barPos: barPos = { x: parseFloat(bar.style.left), y: parseFloat(bar.style.top) } });
    };
    bar.addEventListener('pointermove', move);
    bar.addEventListener('pointerup', end);
    bar.addEventListener('pointercancel', end);
  });
  bar.addEventListener('dblclick', e => {
    if (e.target === stopBtn) return;
    barPos = null;
    place();
    store.remove('barPos');
  });
  store.get('barPos').then(d => { barPos = d.barPos || null; place(); });
  addEventListener('resize', place);
}
// Where the user dragged the bar ({ x, y } from the top-left), or null for bottom centre
let barPos = null;
function place() {
  if (!bar) return;
  if (!barPos) return Object.assign(bar.style, { left: '', top: '', bottom: '', transform: '' });
  // Keep it on screen, also when the window got smaller or the text got longer
  const x = Math.max(4, Math.min(barPos.x, innerWidth - bar.offsetWidth - 4));
  const y = Math.max(4, Math.min(barPos.y, innerHeight - bar.offsetHeight - 4));
  Object.assign(bar.style, { left: x + 'px', top: y + 'px', bottom: 'auto', transform: 'none' });
}
const ours = e => host && e.composedPath().includes(host); // clicks on our own bar are never recorded

// mode: 'rec' or 'play' shows the Stop button; none = short info message
function show(msg, mode) {
  if (!msg) return host?.remove();
  ui();
  bar.className = 'bar ' + (mode || '');
  bar.style.setProperty('--c', { rec: '#e5484d', play: '#2fa46b' }[mode] || '#8e8e9c');
  label.textContent = msg;
  stopBtn.hidden = !mode;
  stopBtn.textContent = mode === 'rec' ? '■ Stop recording' : '■ Stop';
  if (!host.isConnected) root.append(host);
  place();
}
const flash = msg => { show(msg); setTimeout(() => { if (label.textContent === msg && stopBtn.hidden) show(''); }, 2000); };
const ask = m => chrome.runtime.sendMessage(m).catch(() => null);
const setBadge = badge => ask({ badge });
const recMsg = () => show(`Recording · ${rec.length} step${rec.length === 1 ? '' : 's'}`, 'rec');

// ---- recording ----
function save() { return store.set({ clicks: rec, recording: { tabId, last } }); }

function push(step) {
  const now = Date.now(); // not performance.now(): that restarts at 0 on every page load
  rec.push({ ...step, wait: Math.max(0, now - last) });
  last = now;
  save();
  recMsg();
}

const gotoStep = () => ({ type: 'goto', url: location.href, sel: '', tag: '', text: '', x: 0, y: 0 });

function add(type, el, e, extra) {
  if (!rec || !e.isTrusted || ours(e)) return; // isTrusted: don't record our own replayed clicks
  push({ type, sel: sel(el), tag: el.tagName, text: text(el), x: e.clientX ?? 0, y: e.clientY ?? 0, ...extra });
}
const target = e => e.target.closest?.(CLICKABLE) || e.target;
document.addEventListener('click', e => add('click', target(e), e), true);
document.addEventListener('dblclick', e => add('dblclick', target(e), e), true);
document.addEventListener('contextmenu', e => add('right', target(e), e), true);
document.addEventListener('change', e => {
  const el = e.target;
  // Typed text and dropdown picks. Never passwords; checkboxes/radios are already covered by their click.
  if (isField(el) && !ours(e) && !/^(checkbox|radio|file|password)$/.test(el.type)) add('type', el, e, { value: el.value });
}, true);

function startRec() {
  store.remove('run');
  playing = false;
  rec = [];
  last = Date.now();
  push(gotoStep()); // first step: open this page, so the recording works from any tab
  setBadge('REC');
}

// Stopping = clearing the state; storage.onChanged below does the rest in whichever tab is busy
const stopAll = () => store.remove(['recording', 'run']);

// ---- replay ----
// Same path and same name, else the visible element with that name (popups move around and get new ids)
function find(c) {
  const want = norm(c.text);
  const el = q(c.sel);
  if (el && visible(el) && (!want || names(el).includes(want))) return el;
  if (!want) return null;
  const tag = /^[A-Za-z][\w-]*$/.test(c.tag) ? c.tag : '*';
  const hits = [...document.querySelectorAll(tag)].filter(e => visible(e) && names(e).includes(want));
  // Prefer a real button/link; otherwise the innermost match (outer wrappers share the same text)
  return hits.find(e => e.matches(CLICKABLE)) || hits.at(-1) || null;
}

// Hidden tabs and minimized windows slow page timers to once a second, then once a minute.
// Timers inside a Web Worker keep their pace, so replay waits on one. Some sites' security rules
// (CSP) forbid workers: then it falls back to normal timers, which still work, just slower in the background.
let ticker, tickId = 0;
const tickWait = new Map();
function getTicker() {
  if (ticker !== undefined) return ticker;
  try {
    const src = 'onmessage = e => setTimeout(() => postMessage(e.data[0]), e.data[1]);';
    ticker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
    ticker.onmessage = e => { tickWait.get(e.data)?.(); tickWait.delete(e.data); };
    ticker.onerror = () => { // blocked: wake everything still waiting, use normal timers from now on
      ticker = null;
      for (const r of tickWait.values()) setTimeout(r, 0);
      tickWait.clear();
    };
  } catch { ticker = null; }
  return ticker;
}
function sleep(ms) {
  return new Promise(r => {
    const t = getTicker();
    if (!t) return setTimeout(r, ms);
    const id = ++tickId;
    tickWait.set(id, r);
    t.postMessage([id, ms]);
  });
}
// Sleep that wakes up early when playback is stopped
async function nap(ms) {
  for (const end = Date.now() + ms; playing && Date.now() < end;) await sleep(Math.min(100, end - Date.now()));
}

async function waitFor(c) {
  for (const end = Date.now() + WAIT_FOR_ELEMENT; playing && Date.now() < end; await sleep(100)) {
    const el = find(c);
    if (el) return el;
  }
  // Gave up waiting: last resort is whatever sits at the recorded path or spot
  return q(c.sel) || ((c.x || c.y) && [document.elementFromPoint(c.x, c.y)].find(e => e !== host)) || null;
}

function opts(el, x, y, button = 0) {
  const r = el.getBoundingClientRect();
  if (!(x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)) { x = r.left + r.width / 2; y = r.top + r.height / 2; }
  return { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y, button, pointerId: 1, pointerType: 'mouse', isPrimary: true };
}

function click(el, o) {
  // Full pointer sequence: menu libraries (Radix etc.) open on pointerdown, not click
  for (const t of ['pointerover', 'mouseover', 'pointerenter', 'mouseenter']) el.dispatchEvent(new (t[0] === 'p' ? PointerEvent : MouseEvent)(t, o));
  el.dispatchEvent(new PointerEvent('pointerdown', o));
  el.dispatchEvent(new MouseEvent('mousedown', o));
  el.focus?.();
  el.dispatchEvent(new PointerEvent('pointerup', o));
  el.dispatchEvent(new MouseEvent('mouseup', o));
  el.click();
}

function setValue(el, v) {
  el.focus?.();
  // Native setter, so React/Vue-controlled fields notice the change
  const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')?.set;
  setter ? setter.call(el, v) : (el.value = v);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

function run(c, el) {
  el.scrollIntoView?.({ block: 'center' });
  if (c.type === 'type') return setValue(el, c.value);
  if (c.type === 'right') return el.dispatchEvent(new MouseEvent('contextmenu', opts(el, c.x, c.y, 2)));
  if (c.type === 'dblclick') return el.dispatchEvent(new MouseEvent('dblclick', { ...opts(el, c.x, c.y), detail: 2 }));
  click(el, opts(el, c.x, c.y));
}

const here = url => { try { return new URL(url).href.split('#')[0] === location.href.split('#')[0]; } catch { return false; } };

async function play(resume) {
  if (playing) return;
  playing = true; rec = null;
  if (!resume) await store.remove('recording');
  const { clicks = [], settings: s = {} } = await store.get(['clicks', 'settings']);
  if (!clicks.length) { playing = false; return flash('Nothing recorded yet'); }
  const repeat = s.repeat ?? 1, speed = s.speed > 0 ? s.speed : 1;
  const st = resume || { tabId, i: 0, n: 0, done: 0, end: s.limit > 0 ? Date.now() + s.limit * 1000 : 0 };
  const saveRun = i => store.set({ run: { ...st, i } });
  await saveRun(st.i);
  root.dataset.clickReplay = '1'; // tells main.js to auto-accept alert/confirm
  setBadge('▶');
  if (!resume) for (let k = s.countdown | 0; k > 0 && playing; k--) { show(`Starting in ${k}…`, 'play'); await nap(1000); }

  for (; playing && (repeat === 0 || st.n < repeat); st.n++, st.i = 0) {
    for (; st.i < clicks.length && playing; st.i++) {
      const c = clicks[st.i];
      if (c.type === 'goto' && here(c.url)) continue; // the previous click already brought us here
      let w = s.interval > 0 ? s.interval : c.wait / speed;
      if (s.jitter > 0) w *= 1 + (Math.random() * 2 - 1) * s.jitter / 100; // humanize: ±jitter% random
      show(`Playing · step ${st.i + 1}/${clicks.length} · loop ${st.n + 1}${repeat ? '/' + repeat : '/∞'}`, 'play');
      await nap(Math.max(w, 10)); // 10ms floor so infinite loops can't freeze the tab
      if (st.end && Date.now() > st.end) playing = false;
      if (!playing) break;
      if (c.type === 'goto') {
        // After a click, the page is probably loading on its own (link, form): give it time instead of cutting it off
        if (st.i > 0 && clicks[st.i - 1].type !== 'goto') {
          for (const end = Date.now() + 5000; playing && Date.now() < end && !here(c.url);) await sleep(100);
          if (!playing) break;
          if (here(c.url)) continue;
        }
        await saveRun(st.i + 1);
        location.href = c.url; // page unloads; the new page's content script resumes from run
        return;
      }
      const el = await waitFor(c);
      if (!playing) break;
      if (!el) { console.warn('[Click Recorder] could not find', c); continue; }
      st.done++;
      await saveRun(st.i + 1); // saved first: this click may load a new page
      run(c, el);
    }
  }
  const stopped = !playing;
  playing = false;
  await store.remove('run');
  flash(`${stopped ? 'Stopped' : 'Finished'} · ${st.done} steps done`);
}

function endPlayback() {
  playing = false;
  delete root.dataset.clickReplay;
  setBadge('');
}

chrome.storage.onChanged.addListener(ch => {
  // Recording stopped, or another tab started recording
  if (ch.recording && rec && ch.recording.newValue?.tabId !== tabId) {
    flash(`Saved ${rec.length} steps`);
    rec = null;
    setBadge('');
  }
  if (ch.run && !ch.run.newValue && root.dataset.clickReplay) endPlayback();
  if (ch.run && playing && ch.run.newValue && ch.run.newValue.tabId !== tabId) endPlayback();
});

document.addEventListener('keydown', e => { if (e.key === 'Escape' && playing) stopAll(); }, true);

const ready = (async () => {
  tabId = await ask({ hello: 1 });
  const { recording, run: r, clicks = [] } = await store.get(['recording', 'run', 'clicks']);
  if (tabId == null) return;
  if (recording?.tabId === tabId) {
    // Page reloaded or changed while recording: carry on, noting the new page
    rec = clicks; last = recording.last;
    push(gotoStep());
    setBadge('REC');
  } else if (r?.tabId === tabId) play(r);
})();

chrome.runtime.onMessage.addListener((m, _, reply) => {
  ready.then(() => {
    if (m.cmd === 'toggleRecord') rec ? stopAll() : startRec();
    if (m.cmd === 'togglePlay') playing ? stopAll() : play();
    if (m.cmd === 'record') startRec();
    if (m.cmd === 'stop') stopAll();
    if (m.cmd === 'play' && !playing) play();
  });
  reply({ ok: true });
});
