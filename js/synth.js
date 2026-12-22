// Simple piano-like Web Audio synth, ported from make_video.py:
// 8 slightly stretched harmonics, amplitude 1/h^1.25, each decaying as exp(-t*(1.1+0.55h)),
// 6 ms attack, 0.35 s damper release.
import { midiToFreq } from './pitch.js';

export class Synth {
  constructor() {
    this.ctx = null;
    this.live = new Set();
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC({ latencyHint: 'interactive' });
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.7;
      const comp = this.ctx.createDynamicsCompressor();
      this.master.connect(comp).connect(this.ctx.destination);
    }
    this.wake();
    return this.ctx;
  }

  /** Resume audio if the browser paused it ('suspended' before a tap, 'interrupted' on iOS after a call). */
  wake() {
    const st = this.ctx?.state;
    if (st && st !== 'running' && st !== 'closed') this.ctx.resume().catch(() => {});
  }

  get now() { return this.ensure().currentTime; }

  /** Start a note at `when` (ctx seconds). With `dur` it releases itself; otherwise call voice.release(). */
  note(midi, when = 0, dur = null) {
    const ctx = this.ensure();
    const t0 = Math.max(when, ctx.currentTime);
    const f0 = midiToFreq(midi);
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0, t0);
    amp.gain.linearRampToValueAtTime(0.3, t0 + 0.006);
    const rel = ctx.createGain();
    amp.connect(rel).connect(this.master);
    const oscs = [];
    for (let h = 1; h <= 8; h++) {
      const fh = f0 * h * Math.sqrt(1 + 0.0004 * h * h);
      if (fh > ctx.sampleRate / 2) break;
      const o = ctx.createOscillator();
      o.frequency.value = fh;
      const g = ctx.createGain();
      g.gain.setValueAtTime(1 / h ** 1.25, t0);
      g.gain.setTargetAtTime(0, t0, 1 / (1.1 + 0.55 * h));
      o.connect(g).connect(amp);
      o.start(t0);
      o.stop(t0 + 5);
      oscs.push(o);
    }
    const voice = {
      released: false,
      release: (at = ctx.currentTime) => {
        if (voice.released) return;
        voice.released = true;
        const t = Math.max(at, ctx.currentTime);
        rel.gain.setValueAtTime(1, t);
        rel.gain.linearRampToValueAtTime(0, t + 0.35);
        oscs.forEach(o => { try { o.stop(t + 0.4); } catch (e) { /* already stopped */ } });
      },
      kill: () => {
        voice.released = true;
        try { rel.gain.cancelScheduledValues(0); rel.gain.setValueAtTime(0, ctx.currentTime); } catch (e) { /* */ }
        oscs.forEach(o => { try { o.stop(); } catch (e) { /* */ } });
      },
    };
    oscs[0].onended = () => this.live.delete(voice);
    this.live.add(voice);
    if (dur != null) voice.release(t0 + Math.max(0.05, dur - 0.2));
    return voice;
  }

  click(when, accent) {
    const ctx = this.ensure();
    const o = ctx.createOscillator();
    o.frequency.value = accent ? 1400 : 1000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.35, when);
    g.gain.setTargetAtTime(0, when, 1 / 60);
    o.connect(g).connect(this.master);
    o.start(when);
    o.stop(when + 0.15);
    const v = { kill: () => { try { o.stop(); } catch (e) { /* */ } } };
    this.live.add(v);
    o.onended = () => this.live.delete(v);
  }

  /** Little happy arpeggio for the end of a song. */
  fanfare() {
    const t = this.now + 0.05;
    [60, 64, 67, 72].forEach((m, i) => this.note(m, t + i * 0.12, i === 3 ? 1.2 : 0.3));
  }

  stopAll() {
    this.live.forEach(v => v.kill());
    this.live.clear();
  }
}
