export type SoundEffectId =
  | 'sword_slash'
  | 'flying_sword'
  | 'dash'
  | 'gold_seal'
  | 'shield'
  | 'thunder'
  | 'sword_array'
  | 'herb_collect'
  | 'green_bottle'
  | 'hit'
  | 'player_hurt'
  | 'breakthrough'
  | 'quest_complete'
  | 'boss_roar'
  | 'meditate_tick'
  | 'ui_click';

// 宫商角徵羽（D调五声音阶，偏国风仙侠清越感）
const PENTATONIC_HZ = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33, 659.25, 739.99, 880.0];

export class AudioSystem {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private masterVolume = 0.55;
  private ambientTimer: number | null = null;
  private ambientActive = false;

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;
        this.masterGain.connect(this.ctx.destination);
        this.noiseBuffer = this.createNoiseBuffer(this.ctx, 2.0);
      } catch {
        this.ctx = null;
        return;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.masterVolume,
        this.ctx.currentTime,
        0.02
      );
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public setMasterVolume(volume: number): void {
    this.masterVolume = Math.max(0, Math.min(1, volume));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.02);
    }
  }

  public startAmbient(): void {
    if (this.ambientActive) return;
    this.ambientActive = true;
    const scheduleNote = () => {
      if (!this.ambientActive) return;
      if (this.ctx && this.ctx.state === 'running' && !this.muted) {
        const freq = PENTATONIC_HZ[Math.floor(Math.random() * PENTATONIC_HZ.length)];
        this.playGuzhengPluck(freq, 0.045, 2.4);
      }
      const delayMs = 2400 + Math.random() * 3400;
      this.ambientTimer = window.setTimeout(scheduleNote, delayMs);
    };
    this.ambientTimer = window.setTimeout(scheduleNote, 1200);
  }

  public stopAmbient(): void {
    this.ambientActive = false;
    if (this.ambientTimer !== null) {
      window.clearTimeout(this.ambientTimer);
      this.ambientTimer = null;
    }
  }

  public play(sound: SoundEffectId): void {
    if (this.muted) return;
    this.unlock();
    if (!this.ctx || !this.masterGain) return;
    if (this.ctx.state !== 'running') return;

    switch (sound) {
      case 'sword_slash':
        this.playSwordSlash();
        break;
      case 'flying_sword':
        this.playFlyingSword();
        break;
      case 'dash':
        this.playDash();
        break;
      case 'gold_seal':
        this.playGoldSeal();
        break;
      case 'shield':
        this.playShield();
        break;
      case 'thunder':
        this.playThunder();
        break;
      case 'sword_array':
        this.playSwordArray();
        break;
      case 'herb_collect':
        this.playHerbCollect();
        break;
      case 'green_bottle':
        this.playGreenBottle();
        break;
      case 'hit':
        this.playHit();
        break;
      case 'player_hurt':
        this.playPlayerHurt();
        break;
      case 'breakthrough':
        this.playBreakthrough();
        break;
      case 'quest_complete':
        this.playQuestComplete();
        break;
      case 'boss_roar':
        this.playBossRoar();
        break;
      case 'meditate_tick':
        this.playGuzhengPluck(587.33, 0.05, 1.4);
        break;
      case 'ui_click':
        this.playUiClick();
        break;
    }
  }

  private createNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private playGuzhengPluck(freq: number, peakGain: number, duration: number, delay = 0): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime + delay;

    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc1.type = 'triangle';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(freq, now);
    osc2.frequency.setValueAtTime(freq * 2, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freq * 6, now);
    filter.frequency.exponentialRampToValueAtTime(freq * 1.4, now + duration);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + duration + 0.02);
    osc2.stop(now + duration + 0.02);
  }

  private playSwordSlash(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    // 金属剑鸣
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1420, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.16);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.24);

    // 剑气破风
    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2200, now);
      filter.frequency.exponentialRampToValueAtTime(650, now + 0.18);
      filter.Q.value = 2.4;

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(0.18, now + 0.02);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.masterGain);
      noise.start(now);
      noise.stop(now + 0.22);
    }
  }

  private playFlyingSword(): void {
    if (!this.ctx || !this.masterGain) return;
    const notes = [880, 1174.66, 1318.51];
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const now = this.ctx.currentTime + i * 0.045;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.18, now + 0.28);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.36);
    });
  }

  private playDash(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(280, now + 0.28);
    filter.Q.value = 1.4;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);
    noise.stop(now + 0.32);
  }

  private playGoldSeal(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    // 低沉重击
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(140, now);
    sub.frequency.exponentialRampToValueAtTime(42, now + 0.35);
    subGain.gain.setValueAtTime(0.32, now);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);
    sub.connect(subGain);
    subGain.connect(this.masterGain);
    sub.start(now);
    sub.stop(now + 0.42);

    // 金钟余韵
    [293.66, 440, 880 * 1.003].forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const bell = this.ctx.createOscillator();
      const bGain = this.ctx.createGain();
      bell.type = 'sine';
      bell.frequency.setValueAtTime(freq, now);
      bGain.gain.setValueAtTime(0.12 / (idx + 1), now);
      bGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.1);
      bell.connect(bGain);
      bGain.connect(this.masterGain);
      bell.start(now);
      bell.stop(now + 1.15);
    });
  }

  private playShield(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(293.66, now);
    osc.frequency.exponentialRampToValueAtTime(587.33, now + 0.25);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.68);
    this.playGuzhengPluck(739.99, 0.1, 0.9, 0.06);
  }

  private playThunder(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    // 雷声轰鸣
    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1600, now);
      filter.frequency.exponentialRampToValueAtTime(110, now + 0.95);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.36, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.1);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      noise.start(now);
      noise.stop(now + 1.15);
    }

    // 电弧尖啸
    const zap = this.ctx.createOscillator();
    const zGain = this.ctx.createGain();
    zap.type = 'sawtooth';
    zap.frequency.setValueAtTime(1850, now);
    zap.frequency.exponentialRampToValueAtTime(180, now + 0.22);
    zGain.gain.setValueAtTime(0.14, now);
    zGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
    zap.connect(zGain);
    zGain.connect(this.masterGain);
    zap.start(now);
    zap.stop(now + 0.27);
  }

  private playSwordArray(): void {
    if (!this.ctx || !this.masterGain) return;
    const chord = [293.66, 440, 587.33, 739.99, 880, 1174.66];
    chord.forEach((freq, idx) => {
      this.playGuzhengPluck(freq, 0.12, 1.8, idx * 0.055);
    });
    this.playGoldSeal();
  }

  private playHerbCollect(): void {
    const notes = [587.33, 659.25, 880.0];
    notes.forEach((f, i) => this.playGuzhengPluck(f, 0.13, 0.9, i * 0.07));
  }

  private playGreenBottle(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    // 水滴清鸣
    const drop = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    drop.type = 'sine';
    drop.frequency.setValueAtTime(620, now);
    drop.frequency.exponentialRampToValueAtTime(1320, now + 0.14);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
    drop.connect(gain);
    gain.connect(this.masterGain);
    drop.start(now);
    drop.stop(now + 0.28);

    this.playGuzhengPluck(739.99, 0.1, 1.3, 0.12);
    this.playGuzhengPluck(1174.66, 0.08, 1.5, 0.22);
  }

  private playHit(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + 0.1);
    gain.gain.setValueAtTime(0.2, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  private playPlayerHurt(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(135, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.18);
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  private playBreakthrough(): void {
    const arpeggio = [293.66, 369.99, 440.0, 587.33, 739.99, 880.0, 1174.66];
    arpeggio.forEach((f, i) => {
      this.playGuzhengPluck(f, 0.14, 2.2, i * 0.085);
    });
    this.playGoldSeal();
  }

  private playQuestComplete(): void {
    this.playGuzhengPluck(587.33, 0.15, 1.4, 0);
    this.playGuzhengPluck(880.0, 0.16, 1.8, 0.14);
  }

  private playBossRoar(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(128, now);
    osc.frequency.linearRampToValueAtTime(76, now + 0.35);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.9);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(480, now);
    filter.frequency.exponentialRampToValueAtTime(140, now + 0.9);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.95);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 1.0);
  }

  private playUiClick(): void {
    this.playGuzhengPluck(880, 0.08, 0.18);
  }

  public dispose(): void {
    this.stopAmbient();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
      this.noiseBuffer = null;
    }
  }
}
