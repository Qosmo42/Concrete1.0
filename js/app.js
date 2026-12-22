// "Toca la tecla" — UI, input (MIDI / touch / computer keyboard), Escuchar, adult panel.
import { Player, orderSongs, usedKeys, handOf, noteName, isWhite, isLong, listenTimeline } from './logic.js';
import { Synth } from './synth.js';
import { Mic } from './mic.js';
import { matchExpected } from './pitch.js';

const $ = id => document.getElementById(id);
const homeView = $('home'), playView = $('play'), grid = $('grid'), kbd = $('kbd'), phrase = $('phrase');
const listenBtn = $('listenBtn'), celebrate = $('celebrate');

const LS_SET = 'tocalatecla.settings', LS_STARS = 'tocalatecla.stars';
const load = k => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } };
const APP_VERSION = 'v15'; // keep equal to VERSION in sw.js
const SETTINGS_REV = 2; // rev 2: microphone on and normal Escuchar speed by default
const settings = {
  tempo: 'normal', holdLongs: true, holdMs: 1000, hintMs: 4000, touchWithMidi: false,
  mic: true, micSens: 'media', micOctave: true,
  ...load(LS_SET),
};
if ((settings.rev || 1) < SETTINGS_REV) { // saved before the new defaults: apply them once
  Object.assign(settings, { tempo: 'normal', mic: true, rev: SETTINGS_REV });
  save(LS_SET, settings);
}
let stars = load(LS_STARS) || {};

const synth = new Synth();
let songs = [];
let song = null, player = null;
let keyEls = new Map();
let listening = null;
let celebrating = false;
let raf = 0;

const star = (cls = '') => `<svg class="${cls}" viewBox="0 0 100 100" aria-hidden="true"><path d="M50 4l13.5 29.5 32 3.5-24 21.8 6.8 31.6L50 74.3 21.7 90.4l6.8-31.6-24-21.8 32-3.5z"/></svg>`;
// Short note = filled circle (tap). Long note = empty ring, which fills up while the key is held.
const figure = long => `<span class="fig ${long ? 'long' : 'short'}" aria-hidden="true"></span>`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ---------------------------------------------------------------- home
// The song list is drawn as one octave of a piano: one ivory key per song, with a picture
// she can recognise without reading. Black keys sit where a real octave has them.
const PICS = {
  navidad: '🔔', maria: '🐑', granja: '🐮', estrellita: '🌟',
  alegria: '😊', mundo: '🌍', paz: '🌙', pollitos: '🐥',
};
const BLACK_AFTER = new Set([0, 1, 3, 4, 5]); // Do# Re# · Fa# Sol# La#
function renderHome() {
  if (!songs.length) { // data/songs.json could not be loaded
    grid.innerHTML = '<p class="load-error">No se han podido cargar las canciones.</p>';
    return;
  }
  grid.innerHTML = songs.map((s, i) => {
    const n = stars[s.id] || 0;
    const st = star().repeat(Math.min(n, 5)) + (n > 5 ? `<span>×${n}</span>` : '');
    return `<button class="card${BLACK_AFTER.has(i) ? ' bk' : ''}" data-id="${s.id}" aria-label="${i + 1}. ${esc(s.title)}${n ? `, ${n} estrellas` : ''}">
      <span class="stars">${st}</span>
      <span class="pic" aria-hidden="true">${PICS[s.id] || '🎵'}</span>
      <span class="txt">
        <strong class="ttl">${esc(s.title)}</strong>
        <span class="meta">
          <span class="hands">${s.twoHands ? '<i class="L"></i>' : ''}<i class="R"></i></span>
          <span class="lvl" aria-label="Dificultad ${s.level} de 3">${[1, 2, 3].map(k => `<i class="${k <= s.level ? 'on' : ''}"></i>`).join('')}</span>
        </span>
      </span>
    </button>`;
  }).join('');
}
grid.addEventListener('click', e => {
  const b = e.target.closest('.card');
  if (!b) return;
  synth.ensure(); // unlock audio on a user gesture
  if (settings.mic && !mic.running) applyMic();
  openedFromHome = true;
  location.hash = '#/' + b.dataset.id;
});

// ---------------------------------------------------------------- routing (Android back button returns home)
function route() {
  const id = (location.hash.match(/^#\/(\w+)/) || [])[1];
  const s = songs.find(x => x.id === id);
  if ($('adult').open) $('adult').close();
  if (s) openSong(s); else showHome();
}
addEventListener('hashchange', route);

// The song was opened from the list: going back to it is a step back in history. Otherwise
// (a link straight to a song, or a reload) the song's entry is replaced by the list.
let openedFromHome = false;
function goHome() {
  if (openedFromHome) { history.back(); return; }
  history.replaceState(null, '', location.pathname + location.search);
  route();
}

let updateReady = false;
function showHome() {
  if (updateReady) { location.reload(); return; }
  openedFromHome = false;
  stopListen();
  cancelAnimationFrame(raf);
  song = player = null;
  celebrating = false;
  celebrate.hidden = true;
  playView.hidden = true;
  homeView.hidden = false;
  renderHome();
  keepAwake(false);
  setPlayMode(false);
}

// Song list: whatever way the phone is held. Song: landscape (the keyboard needs the width).
function setPlayMode(on) {
  if (window.EmiNative?.setPlayMode) { window.EmiNative.setPlayMode(on); return; }
  try {
    if (on) screen.orientation?.lock?.('landscape').catch(() => {}); // only works full screen / installed
    else screen.orientation?.unlock?.();
  } catch (e) { /* not supported */ }
}

function openSong(s) {
  stopListen();
  song = s;
  player = new Player(s, { holdLongs: settings.holdLongs, holdMs: settings.holdMs, hintMs: settings.hintMs });
  player.reset(performance.now());
  celebrating = false;
  celebrate.hidden = true;
  $('songTitle').textContent = s.title;
  $('songSub').textContent = s.sub;
  const used = usedKeys(s);
  $('legL').hidden = ![...used].some(m => m < s.split);
  buildKeyboard(used);
  homeView.hidden = true;
  playView.hidden = false;
  renderWait();
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(loop);
  keepAwake(true);
  setPlayMode(true);
}

// ---------------------------------------------------------------- keyboard drawing
function buildKeyboard(used) {
  const whites = [];
  for (let m = song.low; m <= song.high; m++) if (isWhite(m)) whites.push(m);
  const n = whites.length;
  kbd.style.setProperty('--n', n);
  let html = '<div class="keys">';
  for (const m of whites) {
    const u = used.has(m);
    html += `<div class="w ${handOf(song, m)}${u ? ' used' : ''}" data-m="${m}">`
      + (u ? `<span class="dot"></span><span class="lbl">${noteName(m)}</span>` : '')
      + '<span class="cnt"></span></div>';
  }
  for (let m = song.low + 1; m < song.high; m++) {
    if (isWhite(m)) continue;
    const i = whites.indexOf(m - 1);
    html += `<div class="b" data-m="${m}" style="left:calc(${((i + 1) / n) * 100}% - var(--kw) * .2875)"></div>`;
  }
  const c = whites.indexOf(60);
  if (c >= 0) html += `<div class="dc" style="left:${((c + 0.5) / n) * 100}%"><i></i>Do central</div>`;
  html += '</div>';
  kbd.innerHTML = html;
  keyEls = new Map([...kbd.querySelectorAll('[data-m]')].map(el => [+el.dataset.m, el]));
  sizeKeys();
}
function sizeKeys() {
  const n = +kbd.style.getPropertyValue('--n') || 15;
  const kw = kbd.clientWidth / (n + 28 / 80);
  document.documentElement.style.setProperty('--kw', kw.toFixed(2) + 'px');
}
new ResizeObserver(sizeKeys).observe(kbd);

let litEl = null;
function setLit(m, long = false) {
  if (litEl) {
    litEl.classList.remove('lit', 'long', 'hint', 'holding');
    litEl.style.removeProperty('--p');
    const c = litEl.querySelector('.cnt'); if (c) c.textContent = '';
  }
  litEl = m == null ? null : keyEls.get(m) || null;
  if (litEl) { litEl.classList.add('lit'); litEl.classList.toggle('long', long); }
}

function renderPhrase(li, ci) {
  const line = song.lines[li];
  phrase.style.setProperty('--k', line.length);
  phrase.innerHTML = line.map(([m, b], i) => {
    const st = i < ci ? 'past' : i === ci ? 'cur' : 'next';
    return `<span class="nt ${st} ${handOf(song, m)}${b >= 2 && i < line.length - 1 ? ' gap' : ''}">${figure(isLong(b))}<b>${noteName(m)}</b></span>`;
  }).join('');
  curFig = phrase.querySelector('.nt.cur .fig.long');
}
let curFig = null;

// Progress along the song: one small dot per phrase, and the star waiting at the end.
function renderPath(line) {
  const p = $('path');
  const html = song.lines.map((_, i) => `<i class="${i < line ? 'done' : i === line ? 'cur' : ''}"></i>`).join('')
    + star(`goal${line >= song.lines.length ? ' won' : ''}`);
  if (p.innerHTML !== html) p.innerHTML = html;
}

function renderWait() {
  const cur = player.current;
  renderPath(cur ? cur.line : song.lines.length);
  if (!cur) { setLit(null); renderPhrase(song.lines.length - 1, Infinity); return; }
  setLit(cur.midi, player.needsHold(cur));
  renderPhrase(cur.line, cur.idx);
}

function flash(m, cls) {
  const el = keyEls.get(m);
  if (!el || (cls === 'wrong' && el.classList.contains('lit'))) return;
  el.classList.remove(cls);
  void el.offsetWidth; // restart the animation
  el.classList.add(cls);
  clearTimeout(el['_' + cls]);
  el['_' + cls] = setTimeout(() => el.classList.remove(cls), 300);
}

// ---------------------------------------------------------------- wait mode loop
let shownCnt = '';
function loop() {
  raf = requestAnimationFrame(loop);
  if (!player || listening || celebrating) return;
  const t = performance.now();
  handle(player.tick(t));
  if (!litEl) return;
  const p = player.holdProgress(t);
  litEl.style.setProperty('--p', p == null ? 0 : p);
  if (curFig) curFig.style.setProperty('--p', p == null ? 0 : p);
  litEl.classList.toggle('holding', p != null);
  const cnt = p == null ? '' : p < 0.5 ? '1' : '2';
  if (cnt !== shownCnt) { shownCnt = cnt; const c = litEl.querySelector('.cnt'); if (c) c.textContent = cnt; }
  litEl.classList.toggle('hint', player.hintActive(t));
}

// Confirm a press exactly when its wait is over, not on the next screen refresh
// (refreshes can be slow or irregular while the mic analysis runs).
function tickNow() {
  if (player && !listening && !celebrating) handle(player.tick(performance.now()));
}
function handle(events) {
  for (const e of events) {
    if (mic.running && e.type !== 'wrong') mic.mark(`game ${e.type} ${e.midi ?? e.note?.midi ?? ''} ${e.reason ?? ''}`);
    if (e.type === 'press') setTimeout(tickNow, player.opts.mashMs + 5);
    else if (e.type === 'hold-start') setTimeout(tickNow, Math.max(player.opts.holdMs, player.opts.mashMs) + 5);
    if (e.type === 'wrong') flash(e.midi, 'wrong');
    else if (e.type === 'advance') { shownCnt = ''; flash(e.note.midi, 'ok'); renderWait(); }
    else if (e.type === 'done') finish();
  }
}

function finish() {
  celebrating = true;
  stars[song.id] = (stars[song.id] || 0) + 1;
  save(LS_STARS, stars);
  setTimeout(() => {
    if (!celebrating) return;
    setLit(null);
    celebrate.hidden = false;
    synth.fanfare();
  }, 450);
}

function restart() {
  stopListen();
  celebrating = false;
  celebrate.hidden = true;
  player.reset(performance.now());
  renderWait();
}

// ---------------------------------------------------------------- input
const touchVoices = new Map();
let lastSynthKey = -1e9; // when a screen / computer key last started the synth
function inputOn(m, src) {
  if (!player || listening || celebrating) return;
  if (src === 'touch' || src === 'kbd') {
    touchVoices.get(m)?.release();
    touchVoices.set(m, synth.note(m));
    lastSynthKey = performance.now();
  }
  keyEls.get(m)?.classList.add('down');
  handle(player.noteOn(m, performance.now()));
}
function inputOff(m, src) {
  if (src === 'touch' || src === 'kbd') { touchVoices.get(m)?.release(); touchVoices.delete(m); }
  keyEls.get(m)?.classList.remove('down');
  if (player) handle(player.noteOff(m, performance.now()));
}

const touchActive = () => midi.status !== 'connected' || settings.touchWithMidi;
const pointers = new Map();
kbd.addEventListener('pointerdown', e => {
  const el = e.target.closest('[data-m]');
  if (!el || !touchActive()) return;
  e.preventDefault();
  kbd.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, +el.dataset.m);
  inputOn(+el.dataset.m, 'touch');
});
const pointerEnd = e => {
  if (!pointers.has(e.pointerId)) return;
  inputOff(pointers.get(e.pointerId), 'touch');
  pointers.delete(e.pointerId);
};
kbd.addEventListener('pointerup', pointerEnd);
kbd.addEventListener('pointercancel', pointerEnd);
kbd.addEventListener('contextmenu', e => e.preventDefault());

// Computer keyboard, handy for testing without a piano (uses physical key positions).
const KEYMAP = {
  KeyZ: 48, KeyX: 50, KeyC: 52, KeyV: 53, KeyB: 55, KeyN: 57, KeyM: 59, Comma: 60, Period: 62, Slash: 64,
  KeyA: 60, KeyS: 62, KeyD: 64, KeyF: 65, KeyG: 67, KeyH: 69, KeyJ: 71, KeyK: 72, KeyL: 74, Semicolon: 76, Quote: 77,
};
addEventListener('keydown', e => {
  if (playView.hidden || e.repeat || e.ctrlKey || e.metaKey || e.altKey || $('adult').open) return;
  const m = KEYMAP[e.code];
  if (m != null) { e.preventDefault(); inputOn(m, 'kbd'); }
});
addEventListener('keyup', e => { const m = KEYMAP[e.code]; if (m != null) inputOff(m, 'kbd'); });

// ---------------------------------------------------------------- Escuchar
function startListen() {
  if (listening) { stopListen(); return; }
  if (celebrating) return;
  player.interrupt(performance.now());
  const tl = listenTimeline(song, settings.tempo === 'lento');
  const t0 = synth.now + 0.15;
  tl.clicks.forEach(c => synth.click(t0 + c.t, c.n === 1));
  tl.notes.forEach(n => synth.note(n.midi, t0 + n.t, n.on));
  listening = { tl, t0, i: 0, key: '' };
  listenBtn.classList.add('playing');
  listenBtn.setAttribute('aria-label', 'Parar');
  setLit(null);
  listenFrame();
}
function listenFrame() {
  if (!listening) return;
  const L = listening, tl = L.tl;
  const t = synth.now - L.t0;
  const countEnd = tl.clicks.length * tl.beat;
  if (t >= tl.total + 0.4) { stopListen(); return; }
  if (t < countEnd) {
    const n = Math.min(tl.clicks.length, Math.floor(Math.max(0, t) / tl.beat) + 1);
    const key = 'c' + n;
    if (key !== L.key) { L.key = key; setLit(null); phrase.innerHTML = `<span class="count">${n}</span>`; }
  } else {
    while (L.i < tl.notes.length - 1 && t >= tl.notes[L.i].t + tl.notes[L.i].d) L.i++;
    const n = tl.notes[L.i];
    const on = t < n.t + n.on;
    const key = n.pos + (on ? '+' : '-');
    if (key !== L.key) {
      L.key = key;
      setLit(on ? n.midi : null);
      renderPhrase(n.line, n.idx);
    }
  }
  L.raf = requestAnimationFrame(listenFrame);
}
function stopListen() {
  if (!listening) return;
  cancelAnimationFrame(listening.raf);
  listening = null;
  synth.stopAll();
  touchVoices.clear();
  listenBtn.classList.remove('playing');
  listenBtn.setAttribute('aria-label', 'Escuchar la canción');
  if (player) { player.interrupt(performance.now()); renderWait(); }
}

$('homeBtn').addEventListener('click', goHome);
$('celHomeBtn').addEventListener('click', goHome);
$('restartBtn').addEventListener('click', restart);
$('againBtn').addEventListener('click', restart);
listenBtn.addEventListener('click', () => { synth.ensure(); startListen(); });

// ---------------------------------------------------------------- MIDI
const midi = { access: null, status: 'init', names: [] };
async function initMidi() {
  if (window.EmiNative) { // inside the Android app: USB MIDI comes from native code
    window.__nativeMidi = (st, d1, d2) => onMidi({ data: [st, d1, d2] });
    window.__nativeMidiState = names => {
      midi.names = names || [];
      midi.status = names == null ? 'unsupported' : names.length ? 'connected' : 'none';
      updateMidiUI();
    };
    window.EmiNative.midiReady();
    return;
  }
  if (!navigator.requestMIDIAccess) { midi.status = 'unsupported'; updateMidiUI(); return; }
  try {
    midi.access = await navigator.requestMIDIAccess();
    midi.access.onstatechange = bindMidi;
    bindMidi();
  } catch (e) {
    midi.status = 'denied';
    updateMidiUI();
  }
}
function bindMidi() {
  const inputs = [...midi.access.inputs.values()].filter(i => i.state === 'connected');
  inputs.forEach(i => { i.onmidimessage = onMidi; });
  midi.names = inputs.map(i => i.name || 'Dispositivo MIDI');
  midi.status = inputs.length ? 'connected' : 'none';
  updateMidiUI();
}
function onMidi(e) {
  const [st, d1, d2 = 0] = e.data;
  const cmd = st & 0xf0;
  if (cmd === 0x90 && d2 > 0) inputOn(d1, 'midi');
  else if (cmd === 0x80 || cmd === 0x90) inputOff(d1, 'midi');
}
const MIDI_TEXT = {
  init: 'Buscando…',
  unsupported: 'No hay MIDI en este navegador o dispositivo. Usa Chrome en Android o en el ordenador, o el micrófono. Mientras, se toca en la pantalla.',
  denied: 'Chrome no ha dado permiso MIDI. Actívalo en los ajustes del sitio (candado junto a la dirección) y pulsa «Buscar piano».',
  none: 'No hay piano conectado. Enciende el piano y conecta el cable USB (en la tablet, con adaptador OTG), o usa el micrófono (más abajo). Mientras, se toca en la pantalla.',
};
let micCable = false; // was the cable piano connected at the last update?
function updateMidiUI() {
  const on = midi.status === 'connected';
  if (on !== micCable) { micCable = on; if (settings.mic) applyMic(); } // pause / resume the mic
  $('midiStatus').textContent = on ? 'Conectado: ' + midi.names.join(', ') : MIDI_TEXT[midi.status];
  $('midiStatus').dataset.state = { connected: 'ok', init: 'wait', none: 'off' }[midi.status] || 'bad';
  updateDot();
}
function updateDot() {
  const on = midi.status === 'connected';
  const dot = $('midiDot');
  dot.classList.toggle('on', on);
  dot.classList.toggle('mic', !on && mic.running);
  dot.title = on ? 'Piano conectado' : mic.running ? 'Micrófono escuchando' : 'Sin piano';
}
$('midiRetry').addEventListener('click', initMidi);

// ---------------------------------------------------------------- microphone (when there is no cable)
const micMap = new Map(); // heard note -> note given to the player (octave tolerance)
const mic = new Mic(() => synth.ensure(), onMicNote, onMicFrame);
mic.setSensitivity(settings.micSens);
mic.onEnded = () => setMicState('error');
let micState = 'off';
function onMicNote(e) {
  mic.mark(`${e.type} ${e.midi} exp ${player?.current?.midi ?? '-'}`);
  if (midi.status === 'connected') return; // the cable is exact: the mic would only add echoes
  if (e.type === 'on') {
    // A screen or computer key plays the synth, and the mic hears it: that is not the piano.
    // (Its sound fading out would otherwise end a long note while the finger is still down.)
    if (touchVoices.size || performance.now() - lastSynthKey < 300) return;
    const m = matchExpected(e.midi, player?.current?.midi, settings.micOctave);
    if (m == null) return; // only the note we are waiting for counts
    micMap.set(e.midi, m);
    inputOn(m, 'mic');
  } else if (micMap.has(e.midi)) {
    const m = micMap.get(e.midi);
    micMap.delete(e.midi);
    inputOff(m, 'mic');
  }
}
function onMicFrame(f) {
  if (!dlg.open) return;
  $('micLevel').style.width = Math.min(100, Math.sqrt(f.rms / 0.3) * 100).toFixed(1) + '%';
  const heard = mic.tracker.active;
  $('micHeard').textContent = heard != null ? `${noteName(heard) || '♯/♭'} (${heard})` : '—';
  // Raw pitch on this frame, to see what the mic hears when a note is missed.
  $('micRaw').textContent = f.midi != null && f.rms > mic.tracker.o.minRms
    ? `ahora: ${noteName(f.midi) || '♯/♭'} ${f.midi} · ${Math.round(f.clarity * 100)}%` : '';
}
const MIC_TEXT = {
  off: 'Apagado.',
  starting: 'Pidiendo permiso…',
  on: 'Escuchando. Toca una tecla del piano: debería aparecer su nombre en «Oigo».',
  denied: 'No hay permiso para el micrófono. Actívalo en los ajustes del sitio (candado junto a la dirección).',
  unsupported: 'Este navegador no deja usar el micrófono.',
  error: 'No se ha podido abrir el micrófono.',
  cable: 'En pausa: el piano está conectado por cable.',
};
function setMicState(st) {
  micState = st;
  $('micStatus').textContent = MIC_TEXT[st];
  $('micStatus').dataset.state = { on: 'ok', starting: 'wait', off: 'off', cable: 'off' }[st] || 'bad';
  if (st !== 'on') { $('micLevel').style.width = '0'; $('micHeard').textContent = '—'; }
  updateDot();
}
async function applyMic() {
  if (!settings.mic) { mic.stop(); setMicState('off'); return; }
  if (midi.status === 'connected') { mic.stop(); setMicState('cable'); return; }
  if (mic.running) { setMicState('on'); return; }
  setMicState('starting');
  try {
    await mic.start();
    if (mic.running) setMicState('on'); // if it was stopped meanwhile, whoever stopped it set the state
  } catch (e) {
    setMicState(e.name === 'NotAllowedError' || e.name === 'SecurityError' ? 'denied'
      : e.name === 'NotSupportedError' ? 'unsupported' : 'error');
  }
}

// ---------------------------------------------------------------- adult panel (hold the gear 2 s)
const adultBtn = $('adultBtn'), dlg = $('adult');
let lpTimer = 0;
adultBtn.addEventListener('pointerdown', () => {
  adultBtn.classList.add('pressing');
  lpTimer = setTimeout(() => { adultBtn.classList.remove('pressing'); openAdult(); }, 2000);
});
for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) {
  adultBtn.addEventListener(ev, () => { clearTimeout(lpTimer); adultBtn.classList.remove('pressing'); });
}
adultBtn.addEventListener('contextmenu', e => e.preventDefault());

function openAdult() {
  dlg.querySelectorAll('input[name=tempo]').forEach(r => { r.checked = r.value === settings.tempo; });
  $('optHold').checked = settings.holdLongs;
  $('appVersion').textContent = APP_VERSION;
  $('optHoldMs').value = String(settings.holdMs);
  $('optHint').value = String(settings.hintMs);
  $('optTouch').checked = settings.touchWithMidi;
  $('optMic').checked = settings.mic;
  $('optMicSens').value = settings.micSens;
  $('optMicOctave').checked = settings.micOctave;
  updateMidiUI();
  setMicState(mic.running ? 'on' : settings.mic ? micState : 'off');
  dlg.showModal();
}
dlg.addEventListener('change', () => {
  settings.tempo = dlg.querySelector('input[name=tempo]:checked')?.value || 'normal';
  settings.holdLongs = $('optHold').checked;
  settings.holdMs = +$('optHoldMs').value;
  settings.hintMs = +$('optHint').value;
  settings.touchWithMidi = $('optTouch').checked;
  const micChanged = settings.mic !== $('optMic').checked;
  settings.mic = $('optMic').checked;
  settings.micSens = $('optMicSens').value;
  settings.micOctave = $('optMicOctave').checked;
  mic.setSensitivity(settings.micSens);
  save(LS_SET, settings);
  if (micChanged) applyMic();
});
// Send the last minute of what the mic heard (for checking missed notes).
$('micSend').addEventListener('click', async () => {
  if (!mic.running) {
    alert(midi.status === 'connected' ? 'Con el piano por cable el micrófono está en pausa.' : 'Enciende primero el micrófono y toca la canción.');
    return;
  }
  const text = mic.dump({ version: APP_VERSION, when: new Date().toISOString(), song: song?.id, pos: player?.pos, settings, ua: navigator.userAgent });
  const name = `microfono-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.txt`;
  if (window.EmiNative?.share) { window.EmiNative.share(name, text); return; }
  const file = new File([text], name, { type: 'text/plain' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
});
$('resetStars').addEventListener('click', () => {
  if (!confirm('¿Borrar todas las estrellas?')) return;
  stars = {};
  save(LS_STARS, stars);
  renderHome();
});

// ---------------------------------------------------------------- screen stays on while playing
let wake = null, wantAwake = false, asking = false;
async function keepAwake(on) {
  wantAwake = on;
  try {
    if (on && !wake && !asking && 'wakeLock' in navigator && document.visibilityState === 'visible') {
      asking = true;
      const lock = await navigator.wakeLock.request('screen').finally(() => { asking = false; });
      if (!wantAwake) { lock.release(); return; } // the song was closed while asking
      wake = lock;
      wake.addEventListener('release', () => { if (wake === lock) wake = null; });
    } else if (!on && wake) {
      const lock = wake;
      wake = null;
      await lock.release();
    }
  } catch (e) { /* not available */ }
}
// In the background: stop Escuchar and close the mic (nobody is playing, and a hidden app should not
// listen). Back in front: open it again (no new prompt once allowed) and keep the screen on.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    synth.wake();
    if (settings.mic) applyMic();
    if (!playView.hidden) keepAwake(true);
  } else {
    stopListen();
    if (mic.running) { mic.stop(); setMicState('off'); }
  }
});

// ---------------------------------------------------------------- boot
try {
  const res = await fetch('data/songs.json');
  if (res.ok) songs = orderSongs(await res.json());
} catch (e) { /* offline before the first visit was cached: renderHome says so */ }
route();
initMidi();
if (settings.mic) applyMic();
// Browsers start audio paused until a tap or key press.
addEventListener('pointerdown', () => synth.wake());
addEventListener('keydown', () => synth.wake());
if ('serviceWorker' in navigator && !window.EmiNative && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) {
  // When a new version has been installed, reload once so it shows straight away
  // (on the song list; never in the middle of a song).
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || updateReady) return;
    updateReady = true;
    if (playView.hidden) location.reload();
  });
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
