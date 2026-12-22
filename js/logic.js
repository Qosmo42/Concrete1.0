// Pure game logic for "Toca la tecla": no DOM, no audio, so it can be tested on its own.
// All times are in milliseconds (performance.now() in the app, plain numbers in tests).

export const SOLFA = { 0: 'Do', 2: 'Re', 4: 'Mi', 5: 'Fa', 7: 'Sol', 9: 'La', 11: 'Si' };
const pc = m => ((m % 12) + 12) % 12;
export const noteName = m => SOLFA[pc(m)] ?? '';
export const isWhite = m => pc(m) in SOLFA;
/** Figures: >= 1.5 beats is a "blanca" (long), anything else a "negra" (short). */
export const isLong = beats => beats >= 1.5;

/** Card order, hands and difficulty, from the brief (not the JSON order). */
export const CATALOG = [
  { id: 'navidad', twoHands: false, level: 2 },
  { id: 'maria', twoHands: false, level: 1 },
  { id: 'granja', twoHands: true, level: 2 },
  { id: 'estrellita', twoHands: true, level: 2 },
  { id: 'alegria', twoHands: false, level: 1 },
  { id: 'mundo', twoHands: true, level: 2 },
  { id: 'paz', twoHands: true, level: 3 },
  { id: 'pollitos', twoHands: true, level: 1 },
];

export function orderSongs(songs) {
  const byId = new Map(songs.map(s => [s.id, s]));
  return CATALOG.filter(c => byId.has(c.id)).map(c => ({ ...byId.get(c.id), ...c }));
}

/** 'L' (left, blue) below the song's split, 'R' (right, orange) at or above it. */
export const handOf = (song, midi) => (midi < song.split ? 'L' : 'R');

export function flatten(song) {
  const out = [];
  song.lines.forEach((line, li) =>
    line.forEach(([midi, beats], ni) => out.push({ midi, beats, line: li, idx: ni, pos: out.length })));
  return out;
}

export const usedKeys = song => new Set(flatten(song).map(n => n.midi));

export const DEFAULTS = {
  holdLongs: true, // long notes must be held
  holdMs: 1000,    // how long to hold a long note
  mashMs: 150,     // several distinct notes inside this window = mashing, not a hit
  hintMs: 4000,    // blink the right key after this long without progress (0 = never)
};

/**
 * "Modo espera": lights one note at a time and waits for it.
 *
 * A correct note-on starts a *candidate*. The candidate is confirmed by tick():
 *  - short note: once the mash window has passed with no other distinct note;
 *  - long note (holdLongs): once the key has been held holdMs (note-off before that cancels it).
 * Any different note within mashMs before or after the candidate cancels it.
 * Wrong notes are just reported ('wrong') so the UI can grey the key for a moment.
 *
 * noteOn/noteOff/tick return arrays of events:
 *   {type:'press', midi}        correct short note, waiting for the mash window
 *   {type:'hold-start', midi}   correct long note, keep holding
 *   {type:'cancel', reason}     candidate dropped ('released' early or 'mash')
 *   {type:'mash', midi}         right note but inside a mash, not counted
 *   {type:'wrong', midi}        some other note, ignored
 *   {type:'advance', note}      note confirmed; player moved on
 *   {type:'done'}               last note confirmed
 */
export class Player {
  constructor(song, opts = {}) {
    this.song = song;
    this.notes = flatten(song);
    this.opts = { ...DEFAULTS, ...opts };
    this.reset(0);
  }

  reset(t = 0) {
    this.pos = 0;
    this.cand = null;
    this.recent = [];
    this.lastProgress = t;
    this.done = false;
  }

  get current() { return this.notes[this.pos] ?? null; }

  needsHold(note = this.current) {
    return !!note && this.opts.holdLongs && isLong(note.beats);
  }

  noteOn(midi, t) {
    const ev = [];
    const w = this.opts.mashMs;
    this.recent = this.recent.filter(r => t - r.t <= w);
    this.recent.push({ midi, t });
    if (this.done) return ev;

    if (this.cand && midi !== this.cand.midi && t - this.cand.t <= w) {
      this.cand = null;
      ev.push({ type: 'cancel', reason: 'mash' });
    }
    const cur = this.current;
    if (midi === cur.midi) {
      const distinct = new Set(this.recent.map(r => r.midi));
      if (distinct.size > 1) {
        ev.push({ type: 'mash', midi });
      } else {
        // A repeat of the same short note while it is being confirmed keeps the first time
        // (the mic can report one key twice), so the confirmation is not pushed back.
        const keep = this.cand && this.cand.midi === midi && !this.cand.hold;
        this.cand = { midi, t: keep ? this.cand.t : t, hold: this.needsHold() };
        ev.push({ type: this.cand.hold ? 'hold-start' : 'press', midi });
      }
    } else {
      ev.push({ type: 'wrong', midi });
    }
    return ev;
  }

  noteOff(midi, t) {
    if (this.cand && this.cand.hold && this.cand.midi === midi) {
      this.cand = null;
      return [{ type: 'cancel', reason: 'released' }];
    }
    return [];
  }

  tick(t) {
    if (!this.cand || this.done) return [];
    const need = this.cand.hold ? Math.max(this.opts.holdMs, this.opts.mashMs) : this.opts.mashMs;
    if (t - this.cand.t < need) return [];
    const note = this.current;
    this.cand = null;
    this.pos++;
    this.lastProgress = t;
    const ev = [{ type: 'advance', note }];
    if (this.pos >= this.notes.length) {
      this.done = true;
      ev.push({ type: 'done' });
    }
    return ev;
  }

  /** Something else took over (Escuchar): forget a press still being confirmed, restart the hint wait. */
  interrupt(t) {
    this.cand = null;
    this.lastProgress = t;
  }

  /** 0..1 while a long note is being held, otherwise null. */
  holdProgress(t) {
    if (!this.cand || !this.cand.hold) return null;
    return Math.min(1, Math.max(0, (t - this.cand.t) / this.opts.holdMs));
  }

  hintActive(t) {
    return !this.done && !this.cand && this.opts.hintMs > 0 && t - this.lastProgress >= this.opts.hintMs;
  }
}

/**
 * Timeline for "Escuchar": count-in clicks then every note, in seconds from the start.
 * beat = 60 / bpm (normal) or 60 / bpm * 1.5 (lento).
 */
export function listenTimeline(song, slow) {
  const beat = (60 / song.bpm) * (slow ? 1.5 : 1);
  const clicks = [];
  const notes = [];
  let t = 0;
  for (let i = 0; i < (song.count || 4); i++) { clicks.push({ t, n: i + 1 }); t += beat; }
  for (const note of flatten(song)) {
    const d = note.beats * beat;
    const on = d - Math.min(0.16, d * 0.3); // short dark gap so repeated notes blink
    notes.push({ ...note, t, on, d });
    t += d;
  }
  return { beat, clicks, notes, total: t };
}
