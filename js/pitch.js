// Microphone note detection, pure functions only (no DOM / Web Audio), so it can be tested.
//
// detectPitch: McLeod Pitch Method (normalised square difference function + peak picking).
// MicTracker:  turns a stream of analysed frames into note-on / note-off events, the same
//              shape the MIDI input produces, so the wait-mode Player can be reused unchanged.

export const freqToMidi = f => 69 + 12 * Math.log2(f / 440);
export const midiToFreq = m => 440 * 2 ** ((m - 69) / 12);

export function rms(buf) {
  let s = 0;
  for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i];
  return Math.sqrt(s / buf.length);
}

/** Halve the sample rate (average pairs): cheaper pitch detection, piano range stays well below Nyquist. */
export function decimate2(buf) {
  const out = new Float32Array(buf.length >> 1);
  for (let i = 0; i < out.length; i++) out[i] = (buf[2 * i] + buf[2 * i + 1]) * 0.5;
  return out;
}

/**
 * Returns {freq, clarity}: freq in Hz (0 if none), clarity 0..1 (how periodic the sound is).
 * minF/maxF bound the search. Our songs use G3..F5 (196..698 Hz).
 */
export function detectPitch(buf, sr, minF = 70, maxF = 1200) {
  const n = buf.length;
  const maxLag = Math.min(Math.ceil(sr / minF), (n >> 1) - 1);
  const minLag = Math.max(2, Math.floor(sr / maxF));
  const nsdf = new Float32Array(maxLag + 2);
  for (let tau = 0; tau <= maxLag + 1; tau++) {
    let acf = 0, m = 0;
    for (let i = 0, e = n - tau; i < e; i++) {
      const a = buf[i], b = buf[i + tau];
      acf += a * b;
      m += a * a + b * b;
    }
    nsdf[tau] = m > 0 ? (2 * acf) / m : 0;
  }
  // Skip the lobe around lag 0, then take the maximum of each positive lobe.
  let i = 1;
  while (i <= maxLag && nsdf[i] > 0) i++;
  const peaks = [];
  while (i <= maxLag) {
    while (i <= maxLag && nsdf[i] <= 0) i++;
    let pk = -1;
    while (i <= maxLag && nsdf[i] > 0) { if (pk < 0 || nsdf[i] > nsdf[pk]) pk = i; i++; }
    if (pk >= minLag) peaks.push(pk);
  }
  if (!peaks.length) return { freq: 0, clarity: 0 };
  let gmax = 0;
  for (const p of peaks) gmax = Math.max(gmax, nsdf[p]);
  const p = peaks.find(q => nsdf[q] >= 0.9 * gmax); // first peak close to the best: avoids octave-down errors
  const a = nsdf[p - 1], b = nsdf[p], c = nsdf[p + 1];
  const den = a - 2 * b + c;
  const shift = den !== 0 ? (0.5 * (a - c)) / den : 0;
  const clarity = Math.min(1, b - 0.25 * (a - c) * shift);
  return { freq: sr / (p + shift), clarity };
}

export const MIC_DEFAULTS = {
  minRms: 0.008,    // ignore anything quieter (sensitivity)
  onsetRatio: 1.5,  // energy must jump this much over ~60 ms to count as a new key strike
  onClarity: 0.8,   // how clean the pitch must be to start a note
  holdClarity: 0.5, // a held note keeps "sounding" while clarity stays above this
  stableFrames: 2,  // same pitch on this many frames after the strike
  sameFrames: 4,     // ...or this many when it is the note already ringing (a new note may still emerge)
  semitoneFrames: 8, // a legato move by one half-step must last this long (overlap flicker)
  offFrames: 4,     // frames of silence / sharp drop before note-off
  releaseRatio: 3,  // key let go = level falls to a third within releaseMs (the damper is fast;
  releaseMs: 150,   //   a held piano note fades much slower than that)
  noiseFrames: 12,  // frames without any clear pitch before a held note counts as gone
  pendingMs: 300,   // give up on a strike with no clear pitch after this
};

/**
 * Feed one frame at a time: push({t, rms, freq, clarity}) -> [{type:'on'|'off', midi}].
 * A note starts on an energy jump (key strike) followed by a stable pitch.
 * It ends when the sound fades or stops being periodic (key released / damped),
 * or when a different (non-octave) pitch takes over (legato).
 */
export class MicTracker {
  constructor(opts = {}) {
    this.o = { ...MIC_DEFAULTS, ...opts };
    this.floor = 0.0002; // room noise level; drops to the real one on the first quiet frame
    this.hist = [];
    this.active = null;
    this.pending = null;
    this.lastOnset = -1e9;
    this.offCount = 0;
    this.noiseCount = 0;
    this.change = { midi: null, count: 0 };
    this.slow = [];   // levels over the last releaseMs, to tell a key release from a slow fade
  }

  push(f) {
    const o = this.o, ev = [];
    // Noise floor (the room's own level) follows quieter levels at once and rises only slowly, from
    // sounds near it while no note plays: notes and key strikes must not push it up, or a song played
    // without pauses would raise it until new strikes go unnoticed.
    if (f.rms < this.floor) this.floor = f.rms;
    else if (this.active == null && !this.pending && f.rms < this.floor * 2) this.floor += (f.rms - this.floor) * 0.002;
    this.slow.push({ t: f.t, rms: f.rms });
    while (this.slow.length > 1 && f.t - this.slow[0].t > o.releaseMs) this.slow.shift();
    const thr = Math.max(o.minRms, this.floor * 4);
    this.hist.push({ t: f.t, rms: f.rms });
    while (this.hist.length > 1 && f.t - this.hist[0].t > 60) this.hist.shift();
    const ref = this.hist[0].rms;
    const midi = f.freq > 0 && f.clarity >= o.onClarity ? Math.round(freqToMidi(f.freq)) : null;

    if (f.rms > thr && f.rms > ref * o.onsetRatio && f.t - this.lastOnset > 90) {
      this.lastOnset = f.t;
      this.pending = { t: f.t, midi: null, count: 0 };
    }

    if (this.pending) {
      const pd = this.pending;
      if (midi != null) {
        if (midi === pd.midi) pd.count++;
        else { pd.midi = midi; pd.count = 1; }
      }
      if (pd.count >= (pd.midi === this.active ? o.sameFrames : o.stableFrames)) {
        if (this.active != null) ev.push({ type: 'off', midi: this.active });
        this.active = pd.midi;
        ev.push({ type: 'on', midi: pd.midi });
        this.pending = null;
        this.offCount = 0;
        this.noiseCount = 0;
        this.change = { midi: null, count: 0 };
      } else if (f.t - pd.t > o.pendingMs) {
        this.pending = null;
      }
      return ev;
    }

    if (this.active == null) return ev;
    // A held note ends when the key is let go: the level drops sharply (damper) or is gone.
    // A slow natural fade does not end it, however quiet it gets, as long as the pitch is there.
    // "Gone" is measured against the room's own noise, not the sensitivity: a softly played note
    // fades below that within half a second while it is still clearly heard (real recording).
    const silent = f.rms < Math.max(this.floor * 3, 0.0002);
    // (Not in the first 300 ms after a strike: the attack itself can die down quickly, mainly on
    // soft strikes, before the note settles into its slow fade. Seen on the real piano.)
    const dropped = f.t - this.lastOnset > 300 && f.rms * o.releaseRatio < this.slow[0].rms;
    if (silent || dropped) {
      if (++this.offCount >= o.offFrames) return this.end(ev);
      return ev;
    }
    this.offCount = 0;
    const clear = f.freq > 0 && f.clarity >= o.holdClarity;
    if (!clear) {
      if (++this.noiseCount >= o.noiseFrames) return this.end(ev);
      return ev;
    }
    this.noiseCount = 0;
    // Legato: a new pitch for a while. Octaves and fifths are ignored: on a fading note the
    // detector can slip to a harmonic (2x = octave, 3x = octave + fifth).
    const iv = midi == null ? 0 : ((midi - this.active) % 12 + 12) % 12;
    if (midi != null && iv !== 0 && iv !== 7 && iv !== 5) {
      if (midi === this.change.midi) this.change.count++;
      else this.change = { midi, count: 1 };
      // Two overlapping neighbours can briefly read as the half-step between them: be slower there.
      if (this.change.count >= (Math.abs(midi - this.active) === 1 ? o.semitoneFrames : 3)) {
        ev.push({ type: 'off', midi: this.active });
        this.active = midi;
        ev.push({ type: 'on', midi });
        this.change = { midi: null, count: 0 };
      }
    } else {
      this.change = { midi: null, count: 0 };
    }
    return ev;
  }

  end(ev) {
    ev.push({ type: 'off', midi: this.active });
    this.active = null;
    this.offCount = this.noiseCount = 0;
    return ev;
  }
}

/**
 * The mic only listens for the note the game is waiting for: returns that note if `heard` is it
 * (or the same note one octave off, when octaveOK), otherwise null so the sound is ignored.
 * Passing every heard note on would let a still-ringing previous note (Mi before Re) look like
 * a second key pressed at the same time, and the anti-mash rule would then reject the right one.
 */
export function matchExpected(heard, expected, octaveOK) {
  if (expected == null || heard == null) return null;
  if (heard === expected) return expected;
  if (octaveOK && Math.abs(heard - expected) === 12) return expected;
  // Struck while the previous note still rings, the mix repeats at a lower common pitch:
  // Re over Sol -> a Sol an octave and a fifth below Re; Do over Sol / Mi -> two octaves below.
  // No song has those notes next to each other, so they cannot be the previous note ringing.
  if (octaveOK && (expected - heard === 19 || expected - heard === 24)) return expected;
  return null;
}
