/**
 * CircuitLoft — Procedural Web Audio API Tactile Foley Synthesizer
 *
 * Pure zero-asset procedural sound engine respecting store.muted:
 * - Mechanical dovetail snap click for modular MB-102 breadboards & power rails
 * - Soft mechanical detent tick for R rotation & RIGOL encoders
 * - Satisfying two-tone spring-seat "tock" for component pin plunge
 * - Subtle hollow pop on unplug / lift-out / remove
 * - Crisp tactile RIGOL panel button press & warm power relay click
 */

import { useStudioStore } from '../store/useStudioStore';

export class AudioFoley {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private sizzleBuffer: AudioBuffer | null = null;
  private lastShortAlarmAt = 0;
  private lastContinuityBeepAt = 0;
  private lastRelayClickAt = 0;
  private lastBuzzerPulseAt = 0;
  private disposed = false;

  private isMuted(): boolean {
    return this.disposed || useStudioStore.getState().muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.isMuted()) return null;
    if (typeof window === 'undefined') return null;

    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 0.08);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.25));
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  /** Crisp ABS plastic dovetail snap + soft bench settle thump */
  playDovetailSnap(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // 1. Crisp high-frequency ABS clip snap
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2400, now);
    bp.Q.setValueAtTime(2.6, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.14, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);

    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.036);

    // 2. Low desk body resonance thump
    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(235, now + 0.005);
    osc.frequency.exponentialRampToValueAtTime(88, now + 0.055);
    oGain.gain.setValueAtTime(0.11, now + 0.005);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    osc.connect(oGain);
    oGain.connect(ctx.destination);
    osc.start(now + 0.005);
    osc.stop(now + 0.065);
  }

  /** Soft rotary encoder / R-key rotation detent tick */
  playDetentTick(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1220, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.018);

    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.022);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.025);
  }

  /** Satisfying two-tone spring-clip plunge "tock" when seating a component into breadboard holes */
  playPinPlunge(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // Stage 1: metallic spring-clip entry click
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(980, now);
    osc1.frequency.exponentialRampToValueAtTime(420, now + 0.024);
    gain1.gain.setValueAtTime(0.065, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.03);

    // Stage 2: seated ABS "tock" 28 ms later
    const t2 = now + 0.028;
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(390, t2);
    osc2.frequency.exponentialRampToValueAtTime(165, t2 + 0.042);
    gain2.gain.setValueAtTime(0.095, t2);
    gain2.gain.exponentialRampToValueAtTime(0.001, t2 + 0.048);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(t2);
    osc2.stop(t2 + 0.052);
  }

  /** Crisp light snap when plugging in a jumper wire or BNC probe */
  playWirePlug(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(760, now);
    osc.frequency.exponentialRampToValueAtTime(290, now + 0.032);
    gain.gain.setValueAtTime(0.075, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.036);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  /** Crisp metallic USB plug latch-in / slip-out foley for Arduino Uno & ESP32 USB power cables */
  playUsbPlug(connected = true): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // 1. Metallic shroud friction transient
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(connected ? 2900 : 2100, now);
    bp.Q.setValueAtTime(2.4, now);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.095, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.032);

    // 2. Seated latch click (two-stage on plug-in, upward hollow pop on unplug)
    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'triangle';
    if (connected) {
      const t2 = now + 0.022;
      osc.frequency.setValueAtTime(640, t2);
      osc.frequency.exponentialRampToValueAtTime(210, t2 + 0.036);
      oGain.gain.setValueAtTime(0.085, t2);
      oGain.gain.exponentialRampToValueAtTime(0.001, t2 + 0.042);
      osc.connect(oGain);
      oGain.connect(ctx.destination);
      osc.start(t2);
      osc.stop(t2 + 0.046);
    } else {
      osc.frequency.setValueAtTime(260, now + 0.008);
      osc.frequency.exponentialRampToValueAtTime(620, now + 0.044);
      oGain.gain.setValueAtTime(0.068, now + 0.008);
      oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      osc.connect(oGain);
      oGain.connect(ctx.destination);
      osc.start(now + 0.008);
      osc.stop(now + 0.054);
    }
  }

  /** Subtle upward hollow pop on unplug, lift-out, or delete */
  playUnplug(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(580, now + 0.038);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  /** Tactile RIGOL oscilloscope button press or power relay thump */
  playButtonClick(kind: 'button' | 'power' = 'button'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';

    if (kind === 'power') {
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(150, now + 0.065);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.075);
    } else {
      osc.frequency.setValueAtTime(860, now);
      osc.frequency.exponentialRampToValueAtTime(250, now + 0.032);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.038);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.042);
    }
  }

  /** Subtle damped bump for invalid span / short-circuit alert */
  playErrorBump(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(185, now);
    osc.frequency.exponentialRampToValueAtTime(125, now + 0.08);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(480, now);

    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  private getSizzleBuffer(ctx: AudioContext): AudioBuffer {
    if (this.sizzleBuffer && this.sizzleBuffer.sampleRate === ctx.sampleRate) {
      return this.sizzleBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 0.72);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      const crackle = Math.random() < 0.015 ? (Math.random() * 2 - 1) * 1.9 : 0;
      data[i] = ((Math.random() * 2 - 1) * 0.72 + crackle) * Math.exp(-t * 3.1);
    }
    this.sizzleBuffer = buffer;
    return buffer;
  }

  /** Crisp dome micro-switch tactile snap for breadboard tactile push-buttons */
  playSwitchClick(closed = true): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(closed ? 3300 : 2550, now);
    bp.Q.setValueAtTime(3.4, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.11, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.018);

    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.022);

    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(closed ? 1680 : 1220, now);
    osc.frequency.exponentialRampToValueAtTime(closed ? 520 : 410, now + 0.016);
    oGain.gain.setValueAtTime(0.06, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.02);

    osc.connect(oGain);
    oGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.024);
  }

  /** Electrical pop + thermal smoke sizzle foley on permanent component burnout or fuse blow */
  playBurnoutPopSizzle(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // 1. Sharp electrical arc snap transient
    const snap = ctx.createBufferSource();
    snap.buffer = this.getNoiseBuffer(ctx);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(1400, now);
    const snapGain = ctx.createGain();
    snapGain.gain.setValueAtTime(0.24, now);
    snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    snap.connect(hp);
    hp.connect(snapGain);
    snapGain.connect(ctx.destination);
    snap.start(now);
    snap.stop(now + 0.04);

    // 2. Low-end package "pop" thump
    const popOsc = ctx.createOscillator();
    const popGain = ctx.createGain();
    popOsc.type = 'triangle';
    popOsc.frequency.setValueAtTime(260, now);
    popOsc.frequency.exponentialRampToValueAtTime(52, now + 0.065);
    popGain.gain.setValueAtTime(0.18, now);
    popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    popOsc.connect(popGain);
    popGain.connect(ctx.destination);
    popOsc.start(now);
    popOsc.stop(now + 0.08);

    // 3. Band-passed thermal sizzle & subtle crackle (0.68 s decay)
    const sizzle = ctx.createBufferSource();
    sizzle.buffer = this.getSizzleBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(4200, now + 0.02);
    bp.frequency.exponentialRampToValueAtTime(1850, now + 0.68);
    bp.Q.setValueAtTime(1.1, now + 0.02);

    const szGain = ctx.createGain();
    szGain.gain.setValueAtTime(0.001, now);
    szGain.gain.linearRampToValueAtTime(0.13, now + 0.03);
    szGain.gain.exponentialRampToValueAtTime(0.001, now + 0.7);

    sizzle.connect(bp);
    bp.connect(szGain);
    szGain.connect(ctx.destination);
    sizzle.start(now + 0.015);
    sizzle.stop(now + 0.72);
  }

  /** Subtle bench PSU / AC OCP short-circuit double-beep alarm (rate-limited) */
  playShortCircuitAlarm(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastShortAlarmAt < 1800) return;
    this.lastShortAlarmAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const t0 = now + i * 0.115;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(2150, t0);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(3400, t0);

      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(0.042, t0 + 0.008);
      gain.gain.setValueAtTime(0.042, t0 + 0.062);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.08);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.085);
    }
  }

  /** Clean multimeter continuity buzzer tone pulse (rate-limited) */
  playContinuityBeep(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastContinuityBeepAt < 650) return;
    this.lastContinuityBeepAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(2650, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.04, now + 0.008);
    gain.gain.setValueAtTime(0.04, now + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.175);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  /** Crisp miniature electromagnetic relay armature pull-in / release mechanical click */
  playRelayClick(energized = true): void {
    const nowMs = performance.now();
    if (nowMs - this.lastRelayClickAt < 65) return;
    this.lastRelayClickAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    // 1. Metallic contact armature snap transient
    const snap = ctx.createBufferSource();
    snap.buffer = this.getNoiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(energized ? 3150 : 2350, now);
    bp.Q.setValueAtTime(3.2, now);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.11, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.022);
    snap.connect(bp);
    bp.connect(nGain);
    nGain.connect(ctx.destination);
    snap.start(now);
    snap.stop(now + 0.026);

    // 2. Compact blue relay cube housing thud
    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(energized ? 340 : 250, now + 0.002);
    osc.frequency.exponentialRampToValueAtTime(115, now + 0.032);
    oGain.gain.setValueAtTime(0.075, now + 0.002);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.036);
    osc.connect(oGain);
    oGain.connect(ctx.destination);
    osc.start(now + 0.002);
    osc.stop(now + 0.04);
  }

  /** Subtle rate-limited 5V active piezo buzzer chirp (respects mute, never clips or fatigues) */
  playBuzzerPulse(frequencyHz = 2400, gain = 0.032): void {
    const nowMs = performance.now();
    if (nowMs - this.lastBuzzerPulseAt < 520) return;
    this.lastBuzzerPulseAt = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const freq = Math.max(400, Math.min(5000, frequencyHz));
    const amp = Math.max(0.005, Math.min(0.045, gain));

    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const env = ctx.createGain();

    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, now);

    // Gentle lowpass softens harsh upper harmonics of raw square wave into authentic piezo resonance
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.min(4800, freq * 1.9), now);

    env.gain.setValueAtTime(0.001, now);
    env.gain.linearRampToValueAtTime(amp, now + 0.008);
    env.gain.setValueAtTime(amp, now + 0.11);
    env.gain.exponentialRampToValueAtTime(0.001, now + 0.145);

    osc.connect(lp);
    lp.connect(env);
    env.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.155);
  }

  dispose(): void {
    this.disposed = true;
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.noiseBuffer = null;
    this.sizzleBuffer = null;
  }
}
