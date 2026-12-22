import type { BoostTier } from './types';

export class ProceduralAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private screechGain: GainNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private unlocked = false;
  private lastKerbTick = 0;
  private lastWallTick = 0;

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : 0.38, this.ctx.currentTime, 0.04);
    }
  }

  toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.38;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Shared white noise buffer for screech, dust, whoosh, impact
      const bufferSize = ctx.sampleRate * 1.5;
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;

      // Dual-oscillator engine synth (triangle + filtered sawtooth)
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 320;
      engineFilter.Q.value = 3.2;

      const engineGain = ctx.createGain();
      engineGain.gain.value = 0;

      const osc1 = ctx.createOscillator();
      osc1.type = 'triangle';
      osc1.frequency.value = 72;

      const osc2 = ctx.createOscillator();
      osc2.type = 'sawtooth';
      osc2.frequency.value = 144;
      const osc2Gain = ctx.createGain();
      osc2Gain.gain.value = 0.24;

      osc1.connect(engineFilter);
      osc2.connect(osc2Gain);
      osc2Gain.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);

      osc1.start();
      osc2.start();

      this.engineOsc1 = osc1;
      this.engineOsc2 = osc2;
      this.engineFilter = engineFilter;
      this.engineGain = engineGain;

      // Continuous filtered white noise tire screech
      const screechSrc = ctx.createBufferSource();
      screechSrc.buffer = buffer;
      screechSrc.loop = true;

      const screechFilter = ctx.createBiquadFilter();
      screechFilter.type = 'bandpass';
      screechFilter.frequency.value = 1420;
      screechFilter.Q.value = 5.5;

      const screechGain = ctx.createGain();
      screechGain.gain.value = 0;

      screechSrc.connect(screechFilter);
      screechFilter.connect(screechGain);
      screechGain.connect(master);
      screechSrc.start();

      this.screechFilter = screechFilter;
      this.screechGain = screechGain;
      this.unlocked = true;
    } catch {
      // Gracefully disable audio if unsupported
    }
  }

  suspend(): void {
    this.silenceLoops();
    try {
      if (this.ctx && this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
    } catch {
      // Ignore
    }
  }

  silenceLoops(): void {
    try {
      if (!this.ctx || !this.engineGain || !this.screechGain) return;
      const t = this.ctx.currentTime;
      this.engineGain.gain.setTargetAtTime(0, t, 0.05);
      this.screechGain.gain.setTargetAtTime(0, t, 0.04);
    } catch {
      // Ignore
    }
  }

  updateContinuous(
    active: boolean,
    speed: number,
    gear: number,
    lateralSlip: number,
    drifting: boolean,
    boosting: boolean,
    offroad: boolean,
    onKerb: boolean
  ): void {
    try {
      if (!this.unlocked || !this.ctx || !this.engineGain || !this.engineOsc1 || !this.engineOsc2 || !this.engineFilter || !this.screechGain || !this.screechFilter) {
        return;
      }
      if (this.ctx.state === 'suspended') return;
      const t = this.ctx.currentTime;
      if (!active || this.muted) {
        this.engineGain.gain.setTargetAtTime(0, t, 0.06);
        this.screechGain.gain.setTargetAtTime(0, t, 0.05);
        return;
      }

    // Simulated gear RPM curve
    const kmh = speed * 0.36;
    const gearMin = [0, 0, 38, 76, 118, 160][gear] ?? 0;
    const gearMax = [45, 45, 86, 130, 174, 260][gear] ?? 220;
    const rpmNorm = Math.max(0.12, Math.min(1.15, (kmh - gearMin) / Math.max(25, gearMax - gearMin)));
    const baseFreq = 56 + rpmNorm * 112 + (boosting ? 38 : 0);

    this.engineOsc1.frequency.setTargetAtTime(baseFreq, t, 0.04);
    this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.99, t, 0.04);
    this.engineFilter.frequency.setTargetAtTime(280 + rpmNorm * 980 + (boosting ? 800 : 0), t, 0.05);
    this.engineGain.gain.setTargetAtTime(0.08 + Math.min(0.11, speed / 4200), t, 0.06);

    // Tire screech mapped to lateral slip velocity
    const absLat = Math.abs(lateralSlip);
    const screechAmt =
      speed > 130 && !offroad && (drifting || absLat > 75)
        ? Math.min(0.16, Math.max(0, (absLat - 45) / 480) + (drifting ? 0.045 : 0))
        : 0;
    this.screechGain.gain.setTargetAtTime(screechAmt, t, 0.03);
    this.screechFilter.frequency.setTargetAtTime(1280 + Math.min(480, absLat * 1.4), t, 0.04);

      // Kerb rumble ticks
      if (onKerb && speed > 90 && t - this.lastKerbTick > 0.055) {
        this.lastKerbTick = t;
        this.playKerbTick(Math.min(1, speed / 500));
      }
    } catch {
      // Ignore AudioContext scheduling errors on restricted browsers
    }
  }

  private playKerbTick(intensity: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(115, t);
    osc.frequency.exponentialRampToValueAtTime(52, t + 0.045);
    gain.gain.setValueAtTime(0.11 * intensity, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.048);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.052);
  }

  playCountdown(step: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const isGo = step === 0;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = isGo ? 'sawtooth' : 'square';
    osc.frequency.setValueAtTime(isGo ? 880 : 440, t);
    if (isGo) {
      osc.frequency.exponentialRampToValueAtTime(1046.5, t + 0.16);
    }
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = isGo ? 2600 : 1200;
    gain.gain.setValueAtTime(isGo ? 0.22 : 0.14, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + (isGo ? 0.42 : 0.19));
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + (isGo ? 0.45 : 0.22));
  }

  playBoost(tier: BoostTier): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const t = this.ctx.currentTime;
    const dur = 0.28 + tier * 0.12;

    // Noise whoosh
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(420, t);
    filter.frequency.exponentialRampToValueAtTime(1850 + tier * 420, t + 0.12);
    filter.frequency.exponentialRampToValueAtTime(320, t + dur);
    filter.Q.value = 1.8;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.24 + tier * 0.05, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(t);
    src.stop(t + dur + 0.03);

    // Rising ignition tone
    const osc = this.ctx.createOscillator();
    const oGain = this.ctx.createGain();
    osc.type = 'triangle';
    const base = 220 + tier * 95;
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.exponentialRampToValueAtTime(base * 2.1, t + dur * 0.8);
    oGain.gain.setValueAtTime(0.14, t);
    oGain.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(oGain);
    oGain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  playWallHit(intensity: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const t = this.ctx.currentTime;
    if (t - this.lastWallTick < 0.09) return;
    this.lastWallTick = t;

    const clamped = Math.max(0.18, Math.min(1, intensity));
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(135, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.14);
    gain.gain.setValueAtTime(0.28 * clamped, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.18);

    // Metallic scrape noise
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1800;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.12 * clamped, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    src.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.masterGain);
    src.start(t);
    src.stop(t + 0.1);
  }

  playCarBump(intensity: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const clamped = Math.max(0.2, Math.min(1, intensity));
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, t);
    osc.frequency.exponentialRampToValueAtTime(62, t + 0.11);
    gain.gain.setValueAtTime(0.24 * clamped, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.14);
  }

  playCheckpoint(ahead: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(ahead ? 660 : 520, t);
    osc.frequency.setValueAtTime(ahead ? 880 : 493.88, t + 0.07);
    gain.gain.setValueAtTime(0.11, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.24);
  }

  playBestLap(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const start = t + idx * 0.065;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.14, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  }

  playFinishFanfare(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    chord.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sawtooth';
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 1800;
      const start = t + idx * 0.09;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.13, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.65);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(start);
      osc.stop(start + 0.68);
    });
  }

  dispose(): void {
    try {
      this.ctx?.close();
    } catch {
      // Ignore
    }
    this.ctx = null;
    this.unlocked = false;
  }
}
