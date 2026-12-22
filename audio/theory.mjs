// Music theory for the generated bed: keys, roman-numeral chords, voicing, tempo choice.

const PC = { C: 0, "C#": 1, Db: 1, D: 2, "D#": 3, Eb: 3, E: 4, F: 5, "F#": 6, Gb: 6, G: 7, "G#": 8, Ab: 8, A: 9, "A#": 10, Bb: 10, B: 11 };
const SCALES = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] };
const ROMAN = ["i", "ii", "iii", "iv", "v", "vi", "vii"];

export function makeKey(name, mode) {
  const tonic = PC[name];
  const scale = SCALES[mode];
  /** MIDI of scale degree `deg` (0 = tonic; may exceed 6 or go negative) in `octave` (4 -> C4 = 60). */
  const degree = (deg, octave = 4) => {
    const o = Math.floor(deg / 7);
    const d = ((deg % 7) + 7) % 7;
    return 12 * (octave + 1) + tonic + scale[d] + 12 * o;
  };
  /** Pentatonic subset (major: 1 2 3 5 6, minor: 1 b3 4 5 b7). */
  const penta = mode === "major" ? [0, 1, 2, 4, 5] : [0, 2, 3, 4, 6];
  return { name, tonic, mode, scale, degree, penta };
}

/** "vi", "IV", "V7", "IVmaj7", "ii7", "bVII", "vii°", "Iadd9", "Isus4", "vi9" -> { root pc, intervals } */
export function parseNumeral(key, numeral) {
  const m = /^([b#]?)(vii|vi|v|iv|iii|ii|i)(°|o|dim)?(maj7|maj9|7|9|6|add9|sus2|sus4)?$/i.exec(numeral);
  if (!m) throw new Error(`audio.progression: cannot read "${numeral}" (use I ii iii IV V vi vii°, b/# prefix, 7/maj7/9/6/add9/sus2/sus4 suffix)`);
  const [, acc, rn, dim, ext] = m;
  const deg = ROMAN.indexOf(rn.toLowerCase());
  const upper = rn === rn.toUpperCase();
  const root = (key.tonic + key.scale[deg] + (acc === "b" ? -1 : acc === "#" ? 1 : 0) + 24) % 12;
  let iv = dim ? [0, 3, 6] : upper ? [0, 4, 7] : [0, 3, 7];
  switch (ext) {
    case "sus2":
      iv = [0, 2, 7];
      break;
    case "sus4":
      iv = [0, 5, 7];
      break;
    case "7":
      iv = [...iv, dim ? 9 : 10];
      break;
    case "maj7":
      iv = [...iv, 11];
      break;
    case "9":
      iv = [...iv, upper ? 10 : 10, 14];
      break;
    case "maj9":
      iv = [...iv, 11, 14];
      break;
    case "6":
      iv = [...iv, 9];
      break;
    case "add9":
      iv = [...iv, 14];
      break;
  }
  return { numeral, root, intervals: iv, pcs: iv.map((i) => (root + i) % 12) };
}

/** First `count` MIDI notes in [lo, hi) whose pitch class is in pcs. */
export function voice(pcs, lo, hi, count = 4) {
  const out = [];
  for (let m = lo; m < hi && out.length < count; m++) if (pcs.includes(m % 12)) out.push(m);
  return out;
}

/** Root as MIDI in [lo, lo+12). */
export const rootIn = (root, lo) => lo + ((((root - lo) % 12) + 12) % 12);

/**
 * Pick a tempo in [lo, hi] at which as many scenes as possible last a whole number of 4/4 bars
 * (within one video frame), preferring tempos near `pref`.
 */
export function chooseBpm(lengthsSec, fps, { pref = 108, lo = 88, hi = 128 } = {}) {
  const cands = new Set([pref]);
  for (const L of lengthsSec)
    for (let bars = 1; bars <= 12; bars++) {
      for (const div of [1, 2]) {
        const bpm = (240 * bars) / div / L;
        if (bpm >= lo && bpm <= hi) cands.add(+bpm.toFixed(3));
      }
    }
  const fits = (bpm, L) => {
    const bar = 240 / bpm;
    const half = bar / 2;
    const off = Math.min(Math.abs(L - Math.round(L / bar) * bar), Math.abs(L - Math.round(L / half) * half) + 0.001);
    return off <= 1 / fps + 1e-9;
  };
  let best = null;
  for (const bpm of cands) {
    const score = lengthsSec.filter((L) => fits(bpm, L)).length;
    if (!best || score > best.score || (score === best.score && Math.abs(bpm - pref) < Math.abs(best.bpm - pref))) best = { bpm, score };
  }
  return { bpm: best.bpm, whole: best.score, total: lengthsSec.length };
}
