// Microphone input: analyses the mic ~60 times a second and reports note-on / note-off
// like a MIDI piano would. Pitch maths lives in pitch.js.
import { detectPitch, decimate2, rms, MicTracker, freqToMidi } from './pitch.js';

export const MIC_SENS = { alta: 0.003, media: 0.008, baja: 0.02 };
const REC_MS = 60000;

export class Mic {
  /** getCtx: () => AudioContext; onNote({type,midi}); onFrame({rms, freq, clarity, midi}) */
  constructor(getCtx, onNote, onFrame) {
    this.getCtx = getCtx;
    this.onNote = onNote;
    this.onFrame = onFrame;
    this.running = false;
    this.wanted = false; // false while stopped, or once stop() is called during the permission prompt
    this.onEnded = null; // called when the system closes the mic by itself
    this.sens = 'media';
    this.rec = [];     // last REC_MS of analysed frames and game events, to send for checking
  }

  static get supported() { return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia); }

  /**
   * Opens the mic. Safe to call again while the permission prompt is still open (it waits for the
   * same request), and stop() during the prompt wins: the mic is closed again as soon as it opens.
   */
  start() {
    this.wanted = true;
    if (this.running) return Promise.resolve();
    this.opening ??= this.open().finally(() => { this.opening = null; });
    return this.opening;
  }

  async open() {
    if (!Mic.supported) throw Object.assign(new Error('unsupported'), { name: 'NotSupportedError' });
    // Raw sound: phone "voice" processing (echo cancel, noise suppression, auto gain) ruins music.
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    if (!this.wanted) { stream.getTracks().forEach(t => t.stop()); return; }
    this.stream = stream;
    // The system can take the mic away (another app, permission revoked): stop and tell the app.
    stream.getAudioTracks()[0]?.addEventListener('ended', () => { this.stop(); this.onEnded?.(); });
    const ctx = this.getCtx();
    this.src = ctx.createMediaStreamSource(stream);
    this.an = ctx.createAnalyser();
    this.an.fftSize = 2048;
    this.src.connect(this.an); // not connected to the speakers
    this.buf = new Float32Array(this.an.fftSize);
    this.tracker = new MicTracker({ minRms: MIC_SENS[this.sens] });
    this.running = true;
    // setInterval rather than requestAnimationFrame: keeps a steady frame rate.
    this.timer = setInterval(() => this.frame(), 16);
  }

  setSensitivity(s) {
    this.sens = s in MIC_SENS ? s : 'media';
    if (this.tracker) this.tracker.o.minRms = MIC_SENS[this.sens];
  }

  frame() {
    const sr = this.an.context.sampleRate;
    this.an.getFloatTimeDomainData(this.buf);
    const level = rms(this.buf);
    let pitch = { freq: 0, clarity: 0 };
    if (level > 0.0005) {
      pitch = sr > 30000 ? detectPitch(decimate2(this.buf), sr / 2) : detectPitch(this.buf, sr);
    }
    const f = { t: performance.now(), rms: level, freq: pitch.freq, clarity: pitch.clarity };
    this.rec.push(`F ${Math.round(f.t)} ${Math.round(level * 1e5)} ${Math.round(f.freq * 10)} ${Math.round(f.clarity * 100)}`);
    if (this.rec.length % 500 === 0) this.trim();
    for (const e of this.tracker.push(f)) this.onNote(e);
    this.onFrame?.({ ...f, midi: pitch.freq ? Math.round(freqToMidi(pitch.freq)) : null });
  }

  /** Note a game event in the recording (what was expected, what counted). */
  mark(text) {
    if (this.running) this.rec.push(`E ${Math.round(performance.now())} ${text}`);
  }

  trim() {
    const cut = performance.now() - REC_MS;
    let i = 0;
    while (i < this.rec.length && +this.rec[i].split(' ', 2)[1] < cut) i++;
    if (i) this.rec.splice(0, i);
  }

  /** The recording as text: one line per frame (F t rms·1e5 freq·10 clarity%) or event (E t ...). */
  dump(header) {
    this.trim();
    return [`# Toca la tecla - mic ${JSON.stringify({ ...header, sampleRate: this.an?.context.sampleRate, opts: this.tracker?.o })}`, ...this.rec].join('\n');
  }

  stop() {
    this.wanted = false;
    if (!this.running) return;
    clearInterval(this.timer);
    if (this.tracker?.active != null) this.onNote({ type: 'off', midi: this.tracker.active });
    this.src?.disconnect();
    this.stream?.getTracks().forEach(t => t.stop());
    this.running = false;
  }
}
