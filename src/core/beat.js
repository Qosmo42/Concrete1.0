// Beat detection on the bass range: a beat is a sudden rise in bass energy ("spectral flux")
// that stands out from the last second. Also estimates the tempo. Pure JavaScript, testable without a browser.

const WINDOW = 1.0; // seconds of history for the adaptive threshold
const MIN_GAP = 0.28; // seconds between two beats (up to ~214 BPM)

export class BeatDetector {
  constructor() {
    this.prev = null;
    this.history = []; // [time, flux]
    this.lastBeat = -Infinity;
    this.beatTimes = [];
    this.bpm = 0;
  }

  /**
   * @param {Float32Array} bass  magnitudes of the bass FFT bins this frame
   * @param {number} time        seconds
   * @param {number} sensitivity 1 = normal, higher = more beats
   * @returns {{ beat: boolean, strength: number, bpm: number }}
   */
  update(bass, time, sensitivity = 1) {
    if (!this.prev || this.prev.length !== bass.length) this.prev = new Float32Array(bass.length);
    let flux = 0;
    for (let i = 0; i < bass.length; i++) {
      const v = Math.log1p(bass[i] * 1000);
      if (v > this.prev[i]) flux += v - this.prev[i];
      this.prev[i] = v;
    }

    const h = this.history;
    while (h.length && h[0][0] < time - WINDOW) h.shift();
    let mean = 0, sd = 0;
    for (const [, f] of h) mean += f;
    mean /= h.length || 1;
    for (const [, f] of h) sd += (f - mean) ** 2;
    sd = Math.sqrt(sd / (h.length || 1));
    h.push([time, flux]);

    const k = 1.6 / Math.max(0.25, sensitivity);
    const threshold = mean + k * sd + 0.05;
    let beat = false, strength = 0;
    if (h.length > 10 && flux > threshold && time - this.lastBeat > MIN_GAP) {
      beat = true;
      strength = Math.min(1, (flux - threshold) / (threshold + 1e-6) + 0.3);
      this.lastBeat = time;
      this.beatTimes.push(time);
      if (this.beatTimes.length > 24) this.beatTimes.shift();
      this.bpm = estimateBpm(this.beatTimes) || this.bpm;
    }
    return { beat, strength, bpm: this.bpm };
  }
}

/** Median gap between beats, folded into 70..180 BPM. */
export function estimateBpm(times) {
  const gaps = [];
  for (let i = 1; i < times.length; i++) {
    const g = times[i] - times[i - 1];
    if (g > 0.25 && g < 2) gaps.push(g);
  }
  if (gaps.length < 4) return 0;
  gaps.sort((a, b) => a - b);
  // average the gaps close to the median: frame timing makes single gaps a few ms off
  const median = gaps[Math.floor(gaps.length / 2)];
  const near = gaps.filter((g) => Math.abs(g - median) < median * 0.12);
  let bpm = 60 / (near.reduce((s, g) => s + g, 0) / near.length);
  while (bpm < 70) bpm *= 2;
  while (bpm > 180) bpm /= 2;
  return Math.round(bpm);
}
