// Offline score for the automatic radio. Run from the project root with Node and
// ffmpeg (libmp3lame). No samples, oscillators or additional timers at runtime.
import { spawnSync } from 'node:child_process';

const rate = 44100;
const score = {
  day: {
    tempo: 74,
    root: 0,
    harmony: ['F', 'C', 'Dm', 'Am', 'F', 'Em', 'G', 'C', 'Am', 'F', 'Dm', 'G', 'Em', 'Am', 'F', 'C'],
    melody: [
      '69 . 72 76 . . 74 .',
      '. . 67 . 64 . . .',
      '65 69 . . 72 . 69 .',
      '. 64 . 67 . . . .',
      '. 72 74 . 76 . . .',
      '71 . . 67 64 . . .',
      '62 . 67 . 69 67 . .',
      '. . . . . . . .',
      '76 . 79 . . 76 72 .',
      '69 . . 67 . . . .',
      '. 65 69 . 72 74 . .',
      '71 . 67 . . . . .',
      '64 . . 67 71 . . .',
      '72 76 . . 72 . 67 .',
      '. . 69 . 65 . . .',
      '64 . . 60 . . . .',
    ],
  },
  chill: {
    tempo: 67,
    root: -2,
    harmony: ['Am', 'Em', 'F', 'C', 'Dm', 'Em', 'F', 'G', 'C', 'Am', 'Dm', 'G', 'F', 'Em', 'Am', 'Am'],
    melody: [
      '. . 64 . 67 . 69 .',
      '71 . . 67 . . . .',
      '72 69 . 67 . . 65 .',
      '. 64 . 62 . . . .',
      '. 62 . . 65 69 . .',
      '. 67 . . . . . .',
      '69 72 . . 76 . 72 .',
      '74 . 71 . . . . .',
      '. . . 67 64 . 62 .',
      '60 . . 64 . . . .',
      '. 65 69 . . 65 . .',
      '62 . . . . 67 . .',
      '72 . 69 . 67 65 . .',
      '64 . . . 67 . 71 .',
      '. 69 . 64 . 60 . .',
      '. . 57 . . . . .',
    ],
  },
  night: {
    tempo: 60,
    root: -5,
    harmony: ['C', 'G', 'Am', 'F', 'Em', 'Am', 'Dm', 'F', 'C', 'Em', 'F', 'G', 'Am', 'Dm', 'F', 'C'],
    melody: [
      '. . . 67 . 72 . .',
      '74 . . 71 . . . .',
      '76 . . . 72 . 69 .',
      '. 67 . . . . . .',
      '. . 64 . 67 . 71 .',
      '. 72 . 69 . . . .',
      '. . 65 69 . 72 . .',
      '. . . . . . . .',
      '79 . . . 76 . 72 .',
      '. 71 . . 67 . . .',
      '69 . 72 . 74 . . .',
      '67 . . . . . . .',
      '. . 64 . 69 . 72 .',
      '69 . . 65 . . . .',
      '. 67 . 65 . . . .',
      '64 . . 60 . . . .',
    ],
  },
};
const chords = {
  C: [48, 55, 64, 62],
  G: [43, 50, 59, 57],
  Am: [45, 52, 60, 67],
  Dm: [50, 57, 65, 60],
  Em: [40, 52, 59, 67],
  F: [41, 53, 60, 69],
};

function render({ tempo, root, harmony, melody }) {
  const beat = 60 / tempo;
  const len = Math.ceil(128 * beat + 9);
  const stereo = new Float32Array(2 * rate * len);
  const sin = Math.sin;
  // Slightly detuned pair with faster damping of the upper partials.
  function strike(start, key, level, pan, swell = false) {
    const startFrame = Math.round(start * rate);
    const omega = (2 * Math.PI * 440 * 2 ** ((key + root - 69) / 12)) / rate;
    const duration = swell ? beat * 11 : 7;
    const att = swell ? 1.9 : 0.014;
    const gL = Math.sqrt(1 - pan) * level,
      gR = Math.sqrt(1 + pan) * level;
    for (let i = 0; i < rate * duration; i++) {
      const t = i / rate,
        p = i * omega;
      const env = swell
        ? sin((Math.PI * t) / duration) ** 2
        : (1 - Math.exp(-t / att)) * Math.exp(-t * (key >= 67 ? 0.88 : 0.7)) * Math.min(1, (duration - t) * 3);
      const string =
        sin(p) +
        0.16 * sin(2.002 * p) * Math.exp(-t * 1.8) +
        (swell ? 0 : 0.093 * sin(3.007 * p) * Math.exp(-t * 4) + 0.042 * sin(4.01 * p) * Math.exp(-t * 6));
      const k = (i + startFrame) * 2;
      stereo[k] += env * gL * (0.74 * string + 0.26 * sin(p * 0.9983));
      stereo[k + 1] += env * gR * (0.74 * string + 0.26 * sin(p * 1.0019));
    }
  }
  harmony.forEach((ch, j) => {
    const t = 1 + 8 * j * beat;
    const [bass, fifth, third, color] = chords[ch];
    strike(t, bass, 0.26, -0.05);
    strike(t + 0.065, fifth, 0.15, -0.28);
    strike(t, third, 0.115, 0.33, true);
    strike(t + 0.18, bass, 0.085, -0.12, true);
    if (j % 4 !== 3) {
      strike(t + beat * (j % 2 ? 2.5 : 3), third, 0.123, -0.22);
      strike(t + beat * 4.53, color, 0.112, 0.3);
      if (j % 3 === 1) strike(t + beat * 6.1, fifth, 0.09, -0.32);
    }
    melody[j].split(' ').forEach((n, i) => {
      if (n !== '.')
        strike(t + beat * i + 0.045 * sin(i + j) + 0.07, +n, 0.285 + 0.052 * sin(i * 1.74 + 1.2 * j), 0.17 * sin(j));
    });
  });
  // Short diffuse stereo tail. Long quiet gaps are scheduled by the radio.
  for (const delayMs of [41, 67, 103, 149, 227, 337, 449]) {
    const lag = 2 * Math.round((rate * delayMs) / 1000);
    const gain = 0.165 * Math.exp(-delayMs / 470);
    for (let i = lag; i < stereo.length; i += 2) {
      stereo[i] += stereo[i - lag + 1] * gain;
      stereo[i + 1] += stereo[i - lag] * gain * 0.94;
    }
  }
  let power = 0,
    peak = 0;
  for (const v of stereo) {
    power += v * v;
    peak = Math.max(Math.abs(v), peak);
  }
  const scale = Math.min(0.81 / peak, 0.083 / Math.sqrt(power / stereo.length));
  for (let i = 0; i < stereo.length; i++) stereo[i] *= scale * Math.min(1, (stereo.length - i) / (rate * 6));
  return stereo;
}
for (const [name, part] of Object.entries(score)) {
  const file = `public/audio/liujiang-${name}.mp3`;
  const run = spawnSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-y',
      '-f',
      'f32le',
      '-ar',
      String(rate),
      '-ac',
      '2',
      '-i',
      'pipe:0',
      '-codec:a',
      'libmp3lame',
      '-b:a',
      '80k',
      file,
    ],
    { input: render(part) }
  );
  if (run.status !== 0) throw run.error || Error(String(run.stderr));
  console.log(file);
}
