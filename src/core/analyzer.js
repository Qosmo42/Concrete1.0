// Turns raw FFT data into the numbers effects use: a spectrum in 64 bands, bass/mid/treble,
// volume and the waveform, all scaled to 0..1. Pure JavaScript without browser APIs, so it can be tested.
//
// Levels adapt to the source ("auto gain"): a quiet YouTube video and a loud club track both fill the range.
// `sensitivity` (0.25..3) scales the result on top.

export const SPECTRUM_BANDS = 64;
const MIN_HZ = 30, MAX_HZ = 16000;
const BAND_HZ = { bass: [20, 250], mid: [250, 4000], treble: [4000, 16000] };

export class Analyzer {
  /**
   * @param {number} sampleRate  e.g. 48000
   * @param {number} fftSize     size of the FFT (the analyser node's fftSize)
   */
  constructor(sampleRate, fftSize, bands = SPECTRUM_BANDS) {
    this.sampleRate = sampleRate;
    this.fftSize = fftSize;
    const hzPerBin = sampleRate / fftSize, nBins = fftSize / 2;
    const bin = (hz) => Math.min(nBins - 1, Math.max(1, Math.round(hz / hzPerBin)));

    // log-spaced band edges, at least one FFT bin per band
    this.edges = [];
    for (let i = 0; i <= bands; i++) this.edges.push(bin(MIN_HZ * Math.pow(MAX_HZ / MIN_HZ, i / bands)));
    for (let i = 1; i <= bands; i++) if (this.edges[i] <= this.edges[i - 1]) this.edges[i] = this.edges[i - 1] + 1;
    // music gets quieter towards high notes: tilt by +3 dB per octave so the spectrum looks even
    this.tilt = Float32Array.from({ length: bands }, (_, i) => Math.sqrt(Math.max(1, (this.edges[i] * hzPerBin) / 500)));
    this.bandBins = Object.fromEntries(Object.entries(BAND_HZ).map(([k, [a, b]]) => [k, [bin(a), bin(b)]]));

    this.mag = new Float32Array(nBins);
    this.spectrum = new Float32Array(bands);
    this.smooth = new Float32Array(bands);
    this.peak = { spectrum: 0, bass: 0, mid: 0, treble: 0, volume: 0 };
    this.levels = { bass: 0, mid: 0, treble: 0, volume: 0 };
  }

  /**
   * @param {Float32Array} freqDb    analyser.getFloatFrequencyData output (dB), length fftSize/2
   * @param {Float32Array} wave      analyser.getFloatTimeDomainData output (-1..1)
   * @param {number} dt              seconds since the last frame
   * @param {number} sensitivity     1 = normal
   */
  process(freqDb, wave, dt, sensitivity = 1) {
    const { mag, spectrum, smooth, edges, tilt, peak } = this;
    for (let i = 0; i < mag.length; i++) mag[i] = freqDb[i] > -160 ? Math.pow(10, freqDb[i] / 20) : 0;

    // release of the auto gain: the reference level falls by half in about 4 seconds
    const fall = Math.pow(0.5, dt / 4);
    const follow = (key, v, floor) => (peak[key] = Math.max(v, peak[key] * fall, floor));

    // spectrum: average magnitude per band, tilted, then scaled by the loudest band of the last seconds
    let loudest = 0;
    for (let i = 0; i < spectrum.length; i++) {
      let s = 0;
      for (let k = edges[i]; k < edges[i + 1]; k++) s += mag[k];
      spectrum[i] = (s / (edges[i + 1] - edges[i])) * tilt[i];
      if (spectrum[i] > loudest) loudest = spectrum[i];
    }
    const ref = follow("spectrum", loudest, 2e-5);
    const attack = 1 - Math.pow(0.001, dt * 30), release = 1 - Math.pow(0.001, dt * 6);
    for (let i = 0; i < spectrum.length; i++) {
      const v = Math.min(1, Math.pow(spectrum[i] / ref, 0.6) * sensitivity);
      smooth[i] += (v - smooth[i]) * (v > smooth[i] ? attack : release);
    }

    // bass / mid / treble: energy per range, each with its own reference level
    for (const key of ["bass", "mid", "treble"]) {
      const [a, b] = this.bandBins[key];
      let e = 0;
      for (let k = a; k < b; k++) e += mag[k] * mag[k];
      e = Math.sqrt(e / Math.max(1, b - a));
      const v = Math.min(1, Math.pow(e / follow(key, e, 1e-5), 0.8) * sensitivity);
      this.levels[key] += (v - this.levels[key]) * (v > this.levels[key] ? attack : release);
    }

    // volume: RMS of the waveform
    let rms = 0;
    for (let i = 0; i < wave.length; i++) rms += wave[i] * wave[i];
    rms = Math.sqrt(rms / wave.length);
    const vol = Math.min(1, (rms / follow("volume", rms, 2e-3)) * sensitivity);
    this.levels.volume += (vol - this.levels.volume) * (vol > this.levels.volume ? attack : release);
    this.rawVolume = rms;

    return { spectrum: smooth, ...this.levels };
  }

  /** Magnitudes of the bass range (for the beat detector). Valid after process(). */
  bassMagnitudes() {
    const [a, b] = this.bandBins.bass;
    return this.mag.subarray(a, b);
  }
}
