/**
 * Pure Web Audio API engine for optional background music and subtle UI sound effects.
 * Strictly never autoplays — requires an explicit user interaction to initialize/play.
 */

class CelebrationAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicTimer: number | null = null;
  private step = 0;
  private _playing = false;
  private _muted = false;
  private _volume = 0.35;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this._muted ? 0 : this._volume;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public get isPlaying() {
    return this._playing;
  }

  public get isMuted() {
    return this._muted;
  }

  public get volume() {
    return this._volume;
  }

  public setVolume(v: number) {
    this._volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx && !this._muted) {
      this.masterGain.gain.setTargetAtTime(this._volume, this.ctx.currentTime, 0.05);
    }
  }

  public setMuted(muted: boolean) {
    this._muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this._volume, this.ctx.currentTime, 0.05);
    }
  }

  public toggleMusic(): boolean {
    if (this._playing) {
      this.stopMusic();
      return false;
    } else {
      this.startMusic();
      return true;
    }
  }

  public startMusic() {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    if (this._playing) return;
    this._playing = true;
    this.scheduleLoop();
  }

  public stopMusic() {
    this._playing = false;
    if (this.musicTimer !== null) {
      window.clearTimeout(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private playWarmTone(freq: number, startTime: number, duration: number, gainPeak = 0.09, type: OscillatorType = 'sine') {
    const ctx = this.ctx;
    if (!ctx || !this.masterGain) return;
    const osc = ctx.createOscillator();
    const oscHarmonic = ctx.createOscillator();
    const env = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    oscHarmonic.type = 'triangle';
    oscHarmonic.frequency.setValueAtTime(freq * 2, startTime);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1600, startTime);
    filter.frequency.exponentialRampToValueAtTime(520, startTime + duration);

    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(gainPeak, startTime + 0.045);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    const hGain = ctx.createGain();
    hGain.gain.value = 0.14;

    osc.connect(filter);
    oscHarmonic.connect(hGain);
    hGain.connect(filter);
    filter.connect(env);
    env.connect(this.masterGain);

    osc.start(startTime);
    oscHarmonic.start(startTime);
    osc.stop(startTime + duration + 0.05);
    oscHarmonic.stop(startTime + duration + 0.05);
  }

  private scheduleLoop() {
    if (!this._playing || !this.ctx) return;

    // Dreamy Rhodes/music-box chord progression in Fmaj7 -> Dm7 -> Bbmaj7 -> C9
    const chords: number[][] = [
      [174.61, 220.0, 261.63, 329.63, 440.0], // Fmaj7
      [146.83, 220.0, 261.63, 349.23, 392.0], // Dm7(11)
      [116.54, 174.61, 233.08, 293.66, 440.0], // Bbmaj7
      [130.81, 196.0, 246.94, 293.66, 392.0], // C9sus-ish warmth
    ];
    const melodyNotes = [523.25, 659.25, 587.33, 440.0, 523.25, 698.46, 659.25, 587.33];

    const chordIdx = this.step % chords.length;
    const now = this.ctx.currentTime + 0.04;
    const chord = chords[chordIdx];

    // Arpeggiate warm Rhodes pad
    chord.forEach((freq, i) => {
      this.playWarmTone(freq, now + i * 0.12, 2.75, i === 0 ? 0.07 : 0.048, 'sine');
    });

    // Delicate music-box sparkle notes
    const m1 = melodyNotes[(this.step * 2) % melodyNotes.length];
    const m2 = melodyNotes[(this.step * 2 + 1) % melodyNotes.length];
    this.playWarmTone(m1, now + 0.65, 1.3, 0.042, 'sine');
    this.playWarmTone(m2, now + 1.55, 1.45, 0.036, 'sine');

    this.step += 1;
    this.musicTimer = window.setTimeout(() => this.scheduleLoop(), 2800);
  }

  public playSfx(effect: 'chime' | 'stamp' | 'pop' | 'envelope' | 'sparkle' | 'fanfare' | 'blow' | 'correct' | 'gentle') {
    if (this._muted || this._volume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    switch (effect) {
      case 'chime':
        this.playWarmTone(587.33, now, 0.55, 0.11);
        this.playWarmTone(880.0, now + 0.07, 0.7, 0.08);
        break;
      case 'stamp': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(160, now);
        osc.frequency.exponentialRampToValueAtTime(52, now + 0.12);
        gain.gain.setValueAtTime(0.24, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.15);
        this.playWarmTone(523.25, now + 0.05, 0.35, 0.06);
        break;
      }
      case 'pop':
        this.playWarmTone(420, now, 0.18, 0.11);
        this.playWarmTone(660, now + 0.04, 0.25, 0.08);
        break;
      case 'envelope':
        this.playWarmTone(392.0, now, 0.45, 0.09);
        this.playWarmTone(493.88, now + 0.08, 0.55, 0.085);
        this.playWarmTone(587.33, now + 0.16, 0.7, 0.08);
        break;
      case 'sparkle':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
          this.playWarmTone(f, now + idx * 0.055, 0.48, 0.07);
        });
        break;
      case 'fanfare':
        [261.63, 329.63, 392.0, 523.25, 659.25, 783.99].forEach((f, idx) => {
          this.playWarmTone(f, now + idx * 0.08, 1.4, idx < 3 ? 0.085 : 0.095);
        });
        break;
      case 'blow': {
        // Soft filtered noise puff
        const bufferSize = ctx.sampleRate * 0.45;
        const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
          data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
        }
        const noise = ctx.createBufferSource();
        noise.buffer = buffer;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(900, now);
        filter.frequency.exponentialRampToValueAtTime(360, now + 0.42);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.18, now + 0.06);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);
        noise.start(now);
        break;
      }
      case 'correct':
        this.playWarmTone(523.25, now, 0.35, 0.1);
        this.playWarmTone(659.25, now + 0.09, 0.45, 0.1);
        this.playWarmTone(783.99, now + 0.18, 0.65, 0.11);
        break;
      case 'gentle':
        this.playWarmTone(311.13, now, 0.25, 0.075);
        this.playWarmTone(277.18, now + 0.1, 0.32, 0.065);
        break;
    }
  }
}

export const audioEngine = new CelebrationAudioEngine();
