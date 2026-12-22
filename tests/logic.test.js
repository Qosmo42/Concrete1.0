// Logic tests: open tests/index.html in a browser (or run with `node tests/run-node.mjs`).
import { Player, orderSongs, isLong, noteName, listenTimeline, CATALOG } from '../js/logic.js';
import { detectPitch, decimate2, freqToMidi, midiToFreq, MicTracker, matchExpected } from '../js/pitch.js';
import * as recLa from './fixtures/mic-estrellita-la.js';
import * as recMi from './fixtures/mic-mi-held.js';
import * as rec10 from './fixtures/mic-v10.js';

export const tests = [];
const test = (name, fn) => tests.push({ name, fn });
const eq = (a, b, msg = '') => { if (a !== b) throw new Error(`${msg} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); };
const types = evs => evs.map(e => e.type).join(',');

// Mi(short) Re(short) Do(long 2) Re(short)
const SONG = { id: 't', bpm: 60, split: 60, count: 4, lines: [[[64, 1], [62, 1]], [[60, 2], [62, 1]]] };
const P = (o = {}) => new Player(SONG, o);
const MI = 64, RE = 62, DO = 60, SOL3 = 55;

test('correct note advances once the mash window has passed', () => {
  const p = P();
  eq(types(p.noteOn(MI, 1000)), 'press');
  eq(types(p.tick(1100)), '', 'too early');
  eq(p.pos, 0);
  eq(types(p.tick(1150)), 'advance');
  eq(p.pos, 1);
  eq(p.current.midi, RE);
});

test('wrong note is ignored', () => {
  const p = P();
  eq(types(p.noteOn(RE, 1000)), 'wrong');
  p.tick(5000);
  eq(p.pos, 0);
});

test('a short tap counts even if released before the window ends', () => {
  const p = P();
  p.noteOn(MI, 1000); p.noteOff(MI, 1040);
  eq(types(p.tick(1200)), 'advance');
});

test('anti-mash: wrong then correct within 150 ms does not count', () => {
  const p = P();
  p.noteOn(RE, 1000);
  eq(types(p.noteOn(MI, 1080)), 'mash');
  p.tick(2000);
  eq(p.pos, 0);
});

test('anti-mash: correct then wrong within 150 ms cancels', () => {
  const p = P();
  p.noteOn(MI, 1000);
  eq(types(p.noteOn(RE, 1100)), 'cancel,wrong');
  p.tick(2000);
  eq(p.pos, 0);
});

test('anti-mash: chord (same instant) does not count', () => {
  const p = P();
  p.noteOn(MI, 1000); p.noteOn(RE, 1000); p.noteOn(DO, 1001);
  p.tick(3000);
  eq(p.pos, 0);
});

test('notes further apart than 150 ms are fine', () => {
  const p = P();
  p.noteOn(RE, 1000);
  eq(types(p.noteOn(MI, 1200)), 'press');
  eq(types(p.tick(1350)), 'advance');
});

test('after a mash, a clean press counts', () => {
  const p = P();
  p.noteOn(MI, 1000); p.noteOn(RE, 1010);
  p.tick(1500); eq(p.pos, 0);
  p.noteOn(MI, 2000);
  eq(types(p.tick(2200)), 'advance');
});

function toLong(p, t) { // play Mi, Re to reach the long Do
  p.noteOn(MI, t); p.tick(t + 200);
  p.noteOn(RE, t + 300); p.tick(t + 500);
  eq(p.current.midi, DO);
}

test('long note must be held 1 s (note-off before cancels)', () => {
  const p = P();
  toLong(p, 0);
  eq(p.needsHold(), true);
  eq(types(p.noteOn(DO, 1000)), 'hold-start');
  eq(p.holdProgress(1500), 0.5);
  eq(types(p.noteOff(DO, 1600)), 'cancel');
  eq(p.holdProgress(1700), null);
  p.tick(3000);
  eq(p.pos, 2, 'still on the long note');
  p.noteOn(DO, 4000);
  eq(types(p.tick(4999)), '');
  eq(types(p.tick(5000)), 'advance');
  eq(p.pos, 3);
});

test('releasing after the hold completed is harmless', () => {
  const p = P();
  toLong(p, 0);
  p.noteOn(DO, 1000); p.tick(2000);
  eq(types(p.noteOff(DO, 2100)), '');
  eq(p.pos, 3);
});

test('holdLongs off: long notes act like short ones', () => {
  const p = P({ holdLongs: false });
  toLong(p, 0);
  eq(p.needsHold(), false);
  eq(types(p.noteOn(DO, 1000)), 'press');
  eq(types(p.tick(1150)), 'advance');
});

test('repeated notes need a new key press', () => {
  const song = { id: 'r', bpm: 60, split: 60, lines: [[[64, 1], [64, 1], [64, 2]]] };
  const p = new Player(song);
  p.noteOn(64, 0); p.tick(200);
  eq(p.pos, 1);
  p.tick(5000);
  eq(p.pos, 1, 'holding the key does not advance');
  p.noteOff(64, 5100); p.noteOn(64, 5200); p.tick(5400);
  eq(p.pos, 2);
});

test('done after the last note; further input ignored', () => {
  const p = P({ holdLongs: false });
  let t = 0;
  for (const m of [MI, RE, DO, RE]) { p.noteOn(m, t); p.noteOff(m, t + 50); var ev = p.tick(t + 200); t += 400; }
  eq(types(ev), 'advance,done');
  eq(p.done, true);
  eq(types(p.noteOn(MI, t)), '');
});

test('hint after 4 s without progress, resets on advance', () => {
  const p = P();
  p.reset(0);
  eq(p.hintActive(3999), false);
  eq(p.hintActive(4000), true);
  p.noteOn(MI, 4100); eq(p.hintActive(4120), false, 'not while a press is pending');
  p.tick(4300);
  eq(p.hintActive(5000), false);
  eq(p.hintActive(8300), true);
  const q = P({ hintMs: 0 });
  eq(q.hintActive(99999), false, 'hint off');
});

test('wrong notes do not reset the hint timer', () => {
  const p = P();
  p.noteOn(SOL3, 3000);
  eq(p.hintActive(4000), true);
});

test('interrupt (Escuchar) drops a press still being confirmed', () => {
  const p = P({ hintMs: 4000 });
  p.noteOn(MI, 1000);
  p.interrupt(1050);
  eq(types(p.tick(5000)), '', 'the press before Escuchar must not count afterwards');
  eq(p.pos, 0);
  eq(p.hintActive(5000), false, 'hint timer restarts');
  eq(p.hintActive(5050), true);
  p.noteOn(MI, 6000);
  eq(types(p.tick(6200)), 'advance', 'a new press counts');
});

test('figures: >= 1.5 beats is long', () => {
  eq(isLong(1.5), true); eq(isLong(2), true); eq(isLong(1), false); eq(isLong(0.5), false);
});

test('solfège names', () => {
  eq(noteName(60), 'Do'); eq(noteName(55), 'Sol'); eq(noteName(71), 'Si'); eq(noteName(77), 'Fa'); eq(noteName(61), '');
});

test('cards follow the brief order (pollitos last), with hands and level', () => {
  const json = ['navidad', 'maria', 'granja', 'estrellita', 'alegria', 'mundo', 'pollitos', 'paz'].map(id => ({ id }));
  const o = orderSongs(json);
  eq(o.map(s => s.id).join(), CATALOG.map(c => c.id).join());
  eq(o[7].id, 'pollitos'); eq(o[6].id, 'paz'); eq(o[6].level, 3); eq(o[1].twoHands, false);
});

test('listen timeline: count-in and tempo', () => {
  const slow = listenTimeline(SONG, true), normal = listenTimeline(SONG, false);
  eq(normal.beat, 1); eq(slow.beat, 1.5);
  eq(normal.clicks.length, 4);
  eq(normal.notes[0].t, 4);
  eq(normal.total, 4 + 1 + 1 + 2 + 1);
  eq(listenTimeline({ ...SONG, count: 3 }, false).clicks.length, 3);
});

// ---------------------------------------------------------------- microphone
const SR = 48000;
function tone(midi, { fund = 1, n = 2048, noise = 0, seed = 1 } = {}) {
  const f0 = midiToFreq(midi), buf = new Float32Array(n);
  let r = seed;
  for (let i = 0; i < n; i++) {
    let y = 0;
    for (let h = 1; h <= 6; h++) {
      const fh = f0 * h * Math.sqrt(1 + 0.0004 * h * h);
      y += (h === 1 ? fund : 1) / h ** 1.25 * Math.sin(2 * Math.PI * fh * i / SR + h);
    }
    r = (r * 1103515245 + 12345) % 2147483648;
    buf[i] = 0.2 * y + noise * (r / 2147483648 - 0.5);
  }
  return buf;
}
const heard = buf => { const p = detectPitch(decimate2(buf), SR / 2); return { midi: Math.round(freqToMidi(p.freq)), clarity: p.clarity, cents: 100 * (freqToMidi(p.freq) - Math.round(freqToMidi(p.freq))) }; };

test('mic pitch: every note the songs use (Sol3..Fa5) is recognised', () => {
  for (let m = 55; m <= 77; m++) {
    const h = heard(tone(m));
    eq(h.midi, m, `midi ${m}:`);
    if (h.clarity < 0.9) throw new Error(`midi ${m}: clarity ${h.clarity.toFixed(2)}`);
    if (Math.abs(h.cents) > 15) throw new Error(`midi ${m}: ${h.cents.toFixed(1)} cents off`);
  }
});

test('mic pitch: weak fundamental and some room noise', () => {
  for (const m of [55, 60, 64, 67, 72]) eq(heard(tone(m, { fund: 0.3, noise: 0.05 })).midi, m, `midi ${m}:`);
});

test('mic pitch: plain noise is not a note', () => {
  const buf = new Float32Array(2048);
  let r = 7;
  for (let i = 0; i < buf.length; i++) { r = (r * 1103515245 + 12345) % 2147483648; buf[i] = r / 2147483648 - 0.5; }
  const p = detectPitch(decimate2(buf), SR / 2);
  if (p.clarity >= 0.8) throw new Error('noise clarity ' + p.clarity.toFixed(2));
});

// Frames for the tracker: 16 ms apart, like the app.
function feed(tr, frames) {
  const out = [];
  for (const f of frames) for (const e of tr.push(f)) out.push(`${e.type}${e.midi}@${f.t}`);
  return out;
}
let T = 0;
const silence = k => Array.from({ length: k }, () => ({ t: (T += 16), rms: 0.001, freq: 0, clarity: 0.1 }));
const note = (m, k, level = 0.1, decay = 0.97) => Array.from({ length: k }, (_, i) => ({ t: (T += 16), rms: level * decay ** i, freq: midiToFreq(m), clarity: 0.95 }));

test('mic tracker: strike -> on, held -> nothing, release -> off', () => {
  T = 0;
  const tr = new MicTracker();
  const ev = feed(tr, [...silence(20), ...note(64, 60), ...silence(10)]);
  eq(ev.length, 2, ev.join());
  eq(ev[0].startsWith('on64'), true, ev[0]);
  eq(ev[1].startsWith('off64'), true, ev[1]);
  const onT = +ev[0].split('@')[1], offT = +ev[1].split('@')[1];
  if (onT - 336 > 50) throw new Error('note-on too late: ' + (onT - 336) + ' ms');
  if (offT - onT < 900) throw new Error('held note ended early');
});

test('mic tracker: repeated note (Mi Mi Mi) gives three note-ons', () => {
  T = 0;
  const tr = new MicTracker();
  const ev = feed(tr, [...silence(20), ...note(64, 20), ...note(64, 20), ...note(64, 20), ...silence(10)]);
  eq(ev.filter(e => e.startsWith('on64')).length, 3, ev.join());
});

test('mic tracker: octave slips while a note rings are ignored', () => {
  T = 0;
  const tr = new MicTracker();
  const frames = [...silence(20), ...note(60, 40)];
  frames[40].freq = midiToFreq(72); frames[41].freq = midiToFreq(72); frames[42].freq = midiToFreq(72); frames[43].freq = midiToFreq(72);
  const ev = feed(tr, frames);
  eq(ev.length, 1, ev.join());
});

test('mic tracker: legato change to another note', () => {
  T = 0;
  const tr = new MicTracker();
  const ev = feed(tr, [...silence(20), ...note(60, 20), ...note(62, 20, 0.05, 1)]);
  eq(ev.map(e => e.split('@')[0]).join(), 'on60,off60,on62');
});

// Mi still ringing when Re is struck: the first frames after the strike still sound like Mi.
function miThenRe() {
  T = 0;
  const before = [...silence(20), ...note(64, 30)];
  const strike = [
    ...Array.from({ length: 2 }, () => ({ t: (T += 16), rms: 0.12, freq: midiToFreq(64), clarity: 0.9 })),
    ...note(62, 40, 0.11),
  ];
  return [...before, ...strike, ...silence(10)];
}
function playByMic(frames, forward) {
  const song = { id: 'm', bpm: 60, split: 60, lines: [[[64, 1], [62, 1], [60, 1]]] };
  const p = new Player(song), tr = new MicTracker();
  p.reset(0);
  for (const f of frames) {
    for (const e of tr.push(f)) {
      const m = forward(e.midi, p.current?.midi);
      if (m == null) continue;
      if (e.type === 'on') p.noteOn(m, f.t); else p.noteOff(m, f.t);
    }
    p.tick(f.t);
  }
  return p.pos;
}

test('mic: Re right after a ringing Mi is counted (María)', () => {
  eq(playByMic(miThenRe(), (heard, expected) => matchExpected(heard, expected, true)), 2, 'Mi and Re both counted:');
});

test('mic: only the expected note (or its octave, if allowed) gets through', () => {
  eq(matchExpected(62, 62, false), 62);
  eq(matchExpected(74, 62, true), 62); eq(matchExpected(50, 62, true), 62);
  eq(matchExpected(74, 62, false), null);
  eq(matchExpected(64, 62, true), null, 'wrong note ignored:');
  eq(matchExpected(62, undefined, true), null, 'nothing expected:');
});

test('mic: a full phrase Mi Re Do with each note still ringing into the next', () => {
  T = 0;
  const ring = (prev, m) => [
    ...Array.from({ length: 2 }, () => ({ t: (T += 16), rms: 0.12, freq: midiToFreq(prev), clarity: 0.9 })),
    ...note(m, 30, 0.11),
  ];
  const frames = [...silence(20), ...note(64, 30), ...ring(64, 62), ...ring(62, 60), ...silence(10)];
  eq(playByMic(frames, (h, e) => matchExpected(h, e, true)), 3);
});

test('same short note reported twice while confirming keeps its first time', () => {
  const p = P();
  p.noteOn(MI, 1000); p.noteOn(MI, 1100);
  eq(types(p.tick(1150)), 'advance');
});

test('mic tracker: half-step flicker while two notes overlap does not end a held note', () => {
  T = 0;
  const tr = new MicTracker();
  const frames = [...silence(20), ...note(62, 60, 0.1, 0.99)];
  for (const i of [40, 41, 42, 43, 44]) frames[i].freq = midiToFreq(63); // 5 frames of "Re#"
  const ev = feed(tr, frames);
  eq(ev.length, 1, ev.join());
});

// A long note played into the mic, through the same path as the app.
function holdByMic(frames) {
  const song = { id: 'h', bpm: 60, split: 60, lines: [[[64, 2], [62, 1]]] };
  const p = new Player(song), tr = new MicTracker();
  p.reset(0);
  for (const f of frames) {
    for (const e of tr.push(f)) {
      const m = matchExpected(e.midi, p.current?.midi, true);
      if (m == null) continue;
      if (e.type === 'on') p.noteOn(m, f.t); else p.noteOff(m, f.t);
    }
    p.tick(f.t);
  }
  return p.pos;
}

test('mic: a long note held while its sound fades a lot still counts', () => {
  T = 0; // soft strike that fades to a fifth of its level over 1.4 s
  eq(holdByMic([...silence(20), ...note(64, 90, 0.03, 0.982), ...silence(10)]), 1);
});

test('mic: a long note let go early does not count, even if a little sound keeps ringing', () => {
  T = 0; // held 0.4 s, then the damper: level falls to a sixth but the pitch is still there
  eq(holdByMic([...silence(20), ...note(64, 25, 0.1, 0.99), ...note(64, 60, 0.012, 0.99), ...silence(10)]), 0);
});

test('mic: a held note slipping to a harmonic (octave + fifth) is not cut', () => {
  T = 0;
  const frames = [...silence(20), ...note(64, 90, 0.08, 0.99), ...silence(10)];
  for (let i = 50; i < 58; i++) frames[i].freq = midiToFreq(64 + 19);
  eq(holdByMic(frames), 1);
});

test('mic tracker: notes are still heard after a long stretch of playing', () => {
  T = 0;
  const tr = new MicTracker();
  const frames = [...silence(20)];
  for (let k = 0; k < 40; k++) frames.push(...note(k % 2 ? 62 : 64, 25, 0.06, 0.985)); // 16 s, no pauses
  frames.push(...note(60, 20, 0.06));
  const ons = feed(tr, frames).filter(e => e.startsWith('on'));
  eq(ons.length, 41, 'every strike heard:');
});

// Replays a recording sent from the app ("Enviar lo que ha oído") with `note` as a long note.
function replayLong(rec, note) {
  const frames = rec.text.trim().split('\n').map(l => l.split(' ')).filter(p => p[0] === 'F' && p.length === 5)
    .map(p => ({ t: +p[1], rms: p[2] / 1e5, freq: p[3] / 10, clarity: p[4] / 100 }));
  const song = { id: 'r', bpm: 60, split: 60, lines: [[[note, 2], [note - 2, 1]]] };
  const p = new Player(song), tr = new MicTracker({ minRms: rec.minRms });
  p.reset(0);
  let at = null;
  for (const f of frames) {
    for (const e of tr.push(f)) {
      const m = matchExpected(e.midi, p.current?.midi, true);
      if (m == null) continue;
      if (e.type === 'on') p.noteOn(m, f.t); else p.noteOff(m, f.t);
    }
    if (p.tick(f.t).some(e => e.type === 'advance')) at = f.t;
  }
  return { pos: p.pos, at };
}

// Replays recorded frames with one expected note; returns the player afterwards.
function replayFrames(text, minRms, note, long) {
  const frames = text.trim().split('\n').map(l => l.split(' ')).filter(p => p[0] === 'F' && p.length === 5)
    .map(p => ({ t: +p[1], rms: p[2] / 1e5, freq: p[3] / 10, clarity: p[4] / 100 }));
  const p = new Player({ id: 'r', bpm: 60, split: 60, lines: [[[note, long ? 2 : 1], [note - 2, 1]]] });
  const tr = new MicTracker({ minRms });
  p.reset(0);
  for (const f of frames) {
    for (const e of tr.push(f)) {
      const m = matchExpected(e.midi, p.current?.midi, true);
      if (m == null) continue;
      if (e.type === 'on') p.noteOn(m, f.t); else p.noteOff(m, f.t);
    }
    p.tick(f.t);
  }
  return p;
}

test('mic, real recording: a soft long La whose attack dies fast is still being held', () => {
  const p = replayFrames(rec10.laSoftAttack, rec10.minRms, 57, true);
  eq(!!(p.cand && p.cand.hold), true, 'still holding at the end of the recording:');
});

test('mic, real recording: Re struck while Sol still rings counts (heard as a low Sol)', () => {
  eq(replayFrames(rec10.reAfterSol, rec10.minRms, 62, false).pos, 1, 'Re counted:');
});

test('mic: the common low pitch of two notes is accepted only with octaves allowed', () => {
  eq(matchExpected(43, 62, true), 62);  // Re over Sol
  eq(matchExpected(36, 60, true), 60);  // Do two octaves down
  eq(matchExpected(43, 62, false), null);
  eq(matchExpected(55, 62, true), null, 'a plain Sol is not Re:');
});

test('mic, real recording: a long Mi held down counts (sensitivity alta)', () => {
  eq(replayLong(recMi, 64).pos, 1, 'long Mi counted:');
});

test('mic, real recording: a soft long La held for over a second counts (Estrellita)', () => {
  const frames = recLa.text.trim().split('\n').map(l => l.split(' ')).filter(p => p[0] === 'F' && p.length === 5)
    .map(p => ({ t: +p[1], rms: p[2] / 1e5, freq: p[3] / 10, clarity: p[4] / 100 }));
  const song = { id: 'e', bpm: 60, split: 60, lines: [[[57, 2], [55, 1]]] };
  const p = new Player(song), tr = new MicTracker({ minRms: recLa.minRms });
  p.reset(0);
  let advancedAt = null;
  for (const f of frames) {
    for (const e of tr.push(f)) {
      const m = matchExpected(e.midi, p.current?.midi, true);
      if (m == null) continue;
      if (e.type === 'on') p.noteOn(m, f.t); else p.noteOff(m, f.t);
    }
    if (p.tick(f.t).some(e => e.type === 'advance')) advancedAt = f.t;
  }
  eq(p.pos, 1, 'long La counted:');
  if (advancedAt > 114400) throw new Error('counted late, at ' + advancedAt);
});

test('mic tracker: quiet sounds below the sensitivity are ignored', () => {
  T = 0;
  const tr = new MicTracker({ minRms: 0.02 });
  eq(feed(tr, [...silence(20), ...note(64, 30, 0.01)]).length, 0);
});

export async function runAll(log = console.log) {
  let pass = 0, fail = 0;
  for (const t of tests) {
    try { await t.fn(); pass++; log(`✔ ${t.name}`, true); }
    catch (e) { fail++; log(`✘ ${t.name}: ${e.message}`, false); }
  }
  return { pass, fail };
}
