import type { GameSettings } from './settings';
import type { BirdType, BlockMaterial, ThemeId } from './types';

interface ThemeScore {
  bpm: number;
  melody: number[]; // MIDI note numbers (0 = rest)
  bass: number[]; // MIDI note numbers (0 = rest)
  wave: OscillatorType;
  cutoff: number;
}

const THEME_SCORES: Record<ThemeId, ThemeScore> = {
  meadow: {
    bpm: 112,
    melody: [72, 0, 76, 79, 81, 0, 79, 76, 74, 0, 77, 79, 76, 0, 72, 0],
    bass: [48, 0, 0, 55, 53, 0, 0, 55, 50, 0, 0, 55, 48, 0, 55, 0],
    wave: 'triangle',
    cutoff: 1400,
  },
  canyon: {
    bpm: 104,
    melody: [69, 0, 72, 74, 76, 0, 72, 69, 67, 0, 71, 74, 72, 0, 69, 0],
    bass: [45, 0, 0, 52, 43, 0, 0, 50, 41, 0, 0, 48, 45, 0, 52, 0],
    wave: 'triangle',
    cutoff: 1080,
  },
  alpine: {
    bpm: 120,
    melody: [76, 79, 0, 83, 81, 0, 79, 76, 74, 78, 0, 81, 79, 0, 76, 0],
    bass: [52, 0, 0, 59, 50, 0, 0, 57, 47, 0, 0, 54, 52, 0, 59, 0],
    wave: 'sine',
    cutoff: 1850,
  },
};

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * 100% procedural Web Audio API sound synthesizer & biome music sequencer.
 * Zero external audio assets needed.
 */
class SoundEngine {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private muted = false;
  private musicMuted = false;
  private sfxVolume = 0.85;
  private musicVolume = 0.35;
  private theme: ThemeId = 'meadow';

  private musicTimer: number | null = null;
  private musicStep = 0;
  private musicWantsPlay = false;
  private tabPaused = false;

  private lastImpactAt = 0;
  private lastStretchAt = 0;

  private ensureBuses(): void {
    if (!this.ctx) return;
    if (!this.sfxGain) {
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.connect(this.ctx.destination);
    }
    if (!this.musicGain) {
      this.musicGain = this.ctx.createGain();
      this.musicGain.connect(this.ctx.destination);
    }
    this.updateGainNodes();
  }

  private updateGainNodes(): void {
    const now = this.ctx?.currentTime ?? 0;
    if (this.sfxGain) {
      const target = this.muted ? 0 : this.sfxVolume;
      this.sfxGain.gain.setTargetAtTime(target, now, 0.02);
    }
    if (this.musicGain) {
      const target = this.muted || this.musicMuted || this.tabPaused ? 0 : this.musicVolume * 0.28;
      this.musicGain.gain.setTargetAtTime(target, now, 0.04);
    }
  }

  private getSfxTarget(ctx: AudioContext): AudioNode {
    this.ensureBuses();
    return this.sfxGain ?? ctx.destination;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.createNoiseBuffer();
      this.ensureBuses();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (this.musicWantsPlay && !this.tabPaused && !this.muted && !this.musicMuted) {
      this.startMusicLoop();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.updateGainNodes();
    if (this.muted) {
      this.stopMusicLoop();
    } else if (this.musicWantsPlay && !this.musicMuted && !this.tabPaused) {
      this.startMusicLoop();
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public isMusicMuted(): boolean {
    return this.musicMuted;
  }

  public setMusicMuted(muted: boolean): void {
    this.musicMuted = muted;
    this.updateGainNodes();
    if (this.musicMuted) {
      this.stopMusicLoop();
    } else if (this.musicWantsPlay && !this.muted && !this.tabPaused) {
      this.startMusicLoop();
    }
  }

  public getSfxVolume(): number {
    return this.sfxVolume;
  }

  public setSfxVolume(vol: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, Number.isFinite(vol) ? vol : 0.85));
    this.updateGainNodes();
  }

  public getMusicVolume(): number {
    return this.musicVolume;
  }

  public setMusicVolume(vol: number): void {
    this.musicVolume = Math.max(0, Math.min(1, Number.isFinite(vol) ? vol : 0.35));
    this.updateGainNodes();
  }

  public syncSettings(
    settings: Pick<GameSettings, 'masterMuted' | 'musicMuted' | 'sfxVolume' | 'musicVolume'>,
  ): void {
    this.sfxVolume = Math.max(0, Math.min(1, settings.sfxVolume));
    this.musicVolume = Math.max(0, Math.min(1, settings.musicVolume));
    this.musicMuted = settings.musicMuted;
    this.muted = settings.masterMuted;
    this.updateGainNodes();
    if (this.muted || this.musicMuted || this.tabPaused) {
      this.stopMusicLoop();
    } else if (this.musicWantsPlay) {
      this.startMusicLoop();
    }
  }

  public setTheme(theme: ThemeId): void {
    if (this.theme === theme) return;
    this.theme = theme;
    this.musicStep = 0;
    if (this.musicTimer !== null) {
      this.stopMusicLoop();
      this.startMusicLoop();
    }
  }

  public startMusic(): void {
    this.musicWantsPlay = true;
    this.tabPaused = false;
    this.updateGainNodes();
    if (!this.muted && !this.musicMuted) {
      this.startMusicLoop();
    }
  }

  public pauseMusic(): void {
    this.tabPaused = true;
    this.updateGainNodes();
    this.stopMusicLoop();
  }

  public resumeMusic(): void {
    this.tabPaused = false;
    this.updateGainNodes();
    if (this.musicWantsPlay && !this.muted && !this.musicMuted) {
      this.startMusicLoop();
    }
  }

  public stopMusic(): void {
    this.musicWantsPlay = false;
    this.stopMusicLoop();
  }

  private startMusicLoop(): void {
    if (this.musicTimer !== null) return;
    if (typeof window === 'undefined' || !this.ctx) return;
    if (this.muted || this.musicMuted || this.tabPaused) return;
    if (this.ctx.state === 'suspended') return;

    const score = THEME_SCORES[this.theme];
    const stepMs = Math.round((60_000 / score.bpm) * 0.5); // eighth-note pulse

    const tick = () => {
      if (!this.ctx || this.muted || this.musicMuted || this.tabPaused || this.ctx.state !== 'running') {
        return;
      }
      this.ensureBuses();
      if (!this.musicGain) return;

      const s = THEME_SCORES[this.theme];
      const idx = this.musicStep % s.melody.length;
      const melNote = s.melody[idx];
      const bassNote = s.bass[idx];
      const now = this.ctx.currentTime;

      if (melNote > 0) {
        const osc = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const g = this.ctx.createGain();
        osc.type = s.wave;
        osc.frequency.setValueAtTime(midiToHz(melNote), now);
        filter.type = 'lowpass';
        filter.frequency.value = s.cutoff;
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.24, now + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        osc.connect(filter).connect(g).connect(this.musicGain);
        osc.start(now);
        osc.stop(now + 0.26);
      }

      if (bassNote > 0) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(midiToHz(bassNote), now);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.28, now + 0.025);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
        osc.connect(g).connect(this.musicGain);
        osc.start(now);
        osc.stop(now + 0.38);
      }

      this.musicStep++;
    };

    this.musicTimer = window.setInterval(tick, stepMs);
  }

  private stopMusicLoop(): void {
    if (this.musicTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.musicTimer);
    }
    this.musicTimer = null;
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 1.5;
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  private ready(): AudioContext | null {
    if (this.muted || this.sfxVolume <= 0.001) return null;
    if (!this.ctx) return null;
    if (this.ctx.state === 'suspended') return null;
    return this.ctx;
  }

  public playStretch(power: number): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastStretchAt < 0.09) return;
    this.lastStretchAt = now;

    const out = this.getSfxTarget(ctx);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = 95 + power * 130;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.18, now + 0.055);
    gain.gain.setValueAtTime(0.035, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playLaunch(power: number, birdType: BirdType = 'red'): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const out = this.getSfxTarget(ctx);
    const p = Math.max(0.25, Math.min(1, power));

    // Character-specific pitch & timbre profiles
    const profiles: Record<
      BirdType,
      { wave: OscillatorType; start: number; peak: number; end: number; dur: number; chirp: number }
    > = {
      red: { wave: 'sine', start: 165, peak: 520, end: 185, dur: 0.28, chirp: 720 },
      chuck: { wave: 'sawtooth', start: 260, peak: 980, end: 410, dur: 0.22, chirp: 1180 },
      bomb: { wave: 'triangle', start: 92, peak: 260, end: 76, dur: 0.34, chirp: 290 },
      blues: { wave: 'sine', start: 340, peak: 880, end: 460, dur: 0.2, chirp: 1320 },
      matilda: { wave: 'triangle', start: 210, peak: 620, end: 280, dur: 0.26, chirp: 860 },
      terence: { wave: 'sawtooth', start: 68, peak: 175, end: 52, dur: 0.38, chirp: 145 },
      hal: { wave: 'triangle', start: 195, peak: 580, end: 300, dur: 0.3, chirp: 690 },
      bubbles: { wave: 'sine', start: 280, peak: 740, end: 240, dur: 0.25, chirp: 1020 },
      stella: { wave: 'sine', start: 320, peak: 960, end: 520, dur: 0.24, chirp: 1420 },
      silver: { wave: 'triangle', start: 240, peak: 780, end: 320, dur: 0.27, chirp: 990 },
    };
    const prof = profiles[birdType];

    // Elastic snap tailored to bird weight
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = prof.wave;
    filter.type = 'lowpass';
    filter.frequency.value = birdType === 'terence' || birdType === 'bomb' ? 420 : 1800;
    osc.frequency.setValueAtTime(prof.start + p * 85, now);
    osc.frequency.exponentialRampToValueAtTime(prof.peak + p * 210, now + 0.085);
    osc.frequency.exponentialRampToValueAtTime(prof.end, now + prof.dur);
    gain.gain.setValueAtTime(birdType === 'terence' ? 0.22 : 0.17, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + prof.dur + 0.02);
    osc.connect(filter).connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + prof.dur + 0.04);

    // Air whoosh
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const nFilter = ctx.createBiquadFilter();
      nFilter.type = 'bandpass';
      const whooshBase = birdType === 'terence' ? 240 : birdType === 'chuck' ? 880 : 500;
      nFilter.frequency.setValueAtTime(whooshBase, now);
      nFilter.frequency.exponentialRampToValueAtTime(whooshBase * 3.8, now + 0.14);
      nFilter.frequency.exponentialRampToValueAtTime(whooshBase * 0.65, now + 0.36);
      nFilter.Q.value = birdType === 'chuck' ? 2.6 : 1.8;

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.12 * p, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      noise.connect(nFilter).connect(ng).connect(out);
      noise.start(now);
      noise.stop(now + 0.38);
    }

    // Signature bird voice chirp
    const chirpCount = birdType === 'blues' ? 3 : birdType === 'stella' ? 2 : 1;
    for (let c = 0; c < chirpCount; c++) {
      const t = now + 0.03 + c * 0.055;
      const chirp = ctx.createOscillator();
      const cg = ctx.createGain();
      chirp.type = birdType === 'terence' || birdType === 'bomb' ? 'triangle' : 'sine';
      const f = prof.chirp * (1 + c * 0.14);
      chirp.frequency.setValueAtTime(f, t);
      if (birdType === 'hal') {
        chirp.frequency.exponentialRampToValueAtTime(f * 1.45, t + 0.07);
        chirp.frequency.exponentialRampToValueAtTime(f * 0.85, t + 0.16);
      } else if (birdType === 'terence') {
        chirp.frequency.exponentialRampToValueAtTime(f * 0.62, t + 0.18);
      } else {
        chirp.frequency.exponentialRampToValueAtTime(f * 1.55, t + 0.075);
        chirp.frequency.exponentialRampToValueAtTime(f * 1.12, t + 0.14);
      }
      cg.gain.setValueAtTime(birdType === 'blues' ? 0.06 : 0.085, t);
      cg.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      chirp.connect(cg).connect(out);
      chirp.start(t);
      chirp.stop(t + 0.2);
    }
  }

  public playGrab(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const out = this.getSfxTarget(ctx);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(480, now + 0.06);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playCancel(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const out = this.getSfxTarget(ctx);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.14);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain).connect(out);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playImpact(material: BlockMaterial, intensity: number): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastImpactAt < 0.032) return;
    this.lastImpactAt = now;

    const out = this.getSfxTarget(ctx);
    const clamped = Math.max(0.08, Math.min(1, intensity));
    const vol = Math.min(0.26, Math.max(0.025, clamped * 0.22));

    if (material === 'glass') {
      // Bright velocity-scaled crystalline chime + high crack scatter
      const shardCount = clamped > 0.6 ? 4 : 3;
      for (let i = 0; i < shardCount; i++) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        const f = 1450 + clamped * 650 + Math.random() * 1950;
        const t = now + i * 0.014;
        osc.frequency.setValueAtTime(f, t);
        osc.frequency.exponentialRampToValueAtTime(f * 0.78, t + 0.14 + i * 0.02);
        g.gain.setValueAtTime(vol * 0.44, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.18 + i * 0.02);
        osc.connect(g).connect(out);
        osc.start(t);
        osc.stop(t + 0.22 + i * 0.02);
      }
      if (this.noiseBuffer && clamped > 0.4) {
        const n = ctx.createBufferSource();
        n.buffer = this.noiseBuffer;
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 3200;
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(vol * 0.28, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        n.connect(hp).connect(ng).connect(out);
        n.start(now);
        n.stop(now + 0.1);
      }
      return;
    }

    if (material === 'stone') {
      // Heavy rocky thud + filtered grit scrape scaled by velocity
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(105 + clamped * 38 + Math.random() * 24, now);
      osc.frequency.exponentialRampToValueAtTime(36, now + 0.18);
      g.gain.setValueAtTime(vol * 1.18, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.connect(g).connect(out);
      osc.start(now);
      osc.stop(now + 0.22);

      if (this.noiseBuffer) {
        const grit = ctx.createBufferSource();
        grit.buffer = this.noiseBuffer;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 420 + clamped * 680;
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(vol * 0.35, now);
        ng.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        grit.connect(lp).connect(ng).connect(out);
        grit.start(now);
        grit.stop(now + 0.12);
      }
      return;
    }

    if (material === 'barrel') {
      // Hollow metallic steel drum clang + pressurized ping
      const ringFreqs = [285, 432, 718];
      ringFreqs.forEach((base, idx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = idx === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(base * (0.94 + clamped * 0.14), now);
        osc.frequency.exponentialRampToValueAtTime(base * 0.82, now + 0.22);
        g.gain.setValueAtTime(vol * (idx === 0 ? 0.65 : 0.28), now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.24 - idx * 0.03);
        osc.connect(g).connect(out);
        osc.start(now);
        osc.stop(now + 0.26);
      });
      return;
    }

    if (material === 'tnt') {
      // Hollow crate knock + brief fuse sizzle warning
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'square';
      filter.type = 'bandpass';
      filter.frequency.value = 540 + clamped * 260;
      filter.Q.value = 2.0;
      osc.frequency.setValueAtTime(165 + Math.random() * 45, now);
      osc.frequency.exponentialRampToValueAtTime(72, now + 0.1);
      g.gain.setValueAtTime(vol * 0.72, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(filter).connect(g).connect(out);
      osc.start(now);
      osc.stop(now + 0.13);

      if (this.noiseBuffer) {
        const sizzle = ctx.createBufferSource();
        sizzle.buffer = this.noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'highpass';
        bp.frequency.value = 4200;
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(vol * 0.26, now + 0.02);
        sg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        sizzle.connect(bp).connect(sg).connect(out);
        sizzle.start(now + 0.02);
        sizzle.stop(now + 0.18);
      }
      return;
    }

    // Wood: warm resonant knock scaled by impact intensity
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'square';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 480 + clamped * 520 + Math.random() * 180;
    osc.frequency.setValueAtTime(175 + clamped * 65 + Math.random() * 55, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.095);
    g.gain.setValueAtTime(vol * 0.68, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.115);
    osc.connect(filter).connect(g).connect(out);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playPigPop(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const out = this.getSfxTarget(ctx);

    // Squeaky oink -> pop!
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(1100, now + 0.12);
    filter.Q.value = 3.2;

    osc.frequency.setValueAtTime(240 + Math.random() * 40, now);
    osc.frequency.exponentialRampToValueAtTime(490, now + 0.08);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.18);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(filter).connect(g).connect(out);
    osc.start(now);
    osc.stop(now + 0.24);

    // Pop bubble
    const pop = ctx.createOscillator();
    const pg = ctx.createGain();
    pop.type = 'sine';
    pop.frequency.setValueAtTime(320, now + 0.08);
    pop.frequency.exponentialRampToValueAtTime(860, now + 0.13);
    pg.gain.setValueAtTime(0.14, now + 0.08);
    pg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    pop.connect(pg).connect(out);
    pop.start(now + 0.08);
    pop.stop(now + 0.17);
  }

  /**
   * Layered explosion: sub-bass punch + debris roar + mid crackle + high sizzle
   * + metallic drum ring when triggered by an explosive barrel.
   */
  public playExplosion(isBarrel = false, intensity = 1): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const out = this.getSfxTarget(ctx);
    const scale = Math.max(0.5, Math.min(1.25, intensity));

    // Layer 1: Sub-bass boom
    const sub = ctx.createOscillator();
    const sg = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(isBarrel ? 148 : 125, now);
    sub.frequency.exponentialRampToValueAtTime(26, now + 0.62);
    sg.gain.setValueAtTime(0.42 * scale, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.68);
    sub.connect(sg).connect(out);
    sub.start(now);
    sub.stop(now + 0.72);

    // Layer 2: Filtered low-end debris roar
    if (this.noiseBuffer) {
      const roar = ctx.createBufferSource();
      roar.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(isBarrel ? 1900 : 1450, now);
      lp.frequency.exponentialRampToValueAtTime(160, now + 0.76);
      const rg = ctx.createGain();
      rg.gain.setValueAtTime(0.32 * scale, now);
      rg.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
      roar.connect(lp).connect(rg).connect(out);
      roar.start(now);
      roar.stop(now + 0.84);

      // Layer 3: Mid crackle & debris pops
      const crackle = ctx.createBufferSource();
      crackle.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(950, now + 0.04);
      bp.frequency.exponentialRampToValueAtTime(420, now + 0.45);
      bp.Q.value = 1.6;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.18 * scale, now + 0.04);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      crackle.connect(bp).connect(cg).connect(out);
      crackle.start(now + 0.04);
      crackle.stop(now + 0.5);

      // Layer 4: High sizzle shimmer
      const sizzle = ctx.createBufferSource();
      sizzle.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 3400;
      const hg = ctx.createGain();
      hg.gain.setValueAtTime(0.12 * scale, now);
      hg.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
      sizzle.connect(hp).connect(hg).connect(out);
      sizzle.start(now);
      sizzle.stop(now + 0.36);
    }

    // Layer 5: Metallic barrel ring
    if (isBarrel) {
      [215, 368].forEach((freq, idx) => {
        const ring = ctx.createOscillator();
        const rg = ctx.createGain();
        ring.type = idx === 0 ? 'sawtooth' : 'triangle';
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = freq;
        bp.Q.value = 4.5;
        ring.frequency.setValueAtTime(freq, now + 0.01);
        ring.frequency.exponentialRampToValueAtTime(freq * 0.72, now + 0.52);
        rg.gain.setValueAtTime(0.14 * scale, now + 0.01);
        rg.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
        ring.connect(bp).connect(rg).connect(out);
        ring.start(now + 0.01);
        ring.stop(now + 0.58);
      });
    }
  }

  public playDash(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const out = this.getSfxTarget(ctx);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(1480, now + 0.15);
    osc.frequency.exponentialRampToValueAtTime(620, now + 0.3);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    osc.connect(g).connect(out);
    osc.start(now);
    osc.stop(now + 0.34);
  }

  public playSlowMo(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const out = this.getSfxTarget(ctx);
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + 0.45);
    g.gain.setValueAtTime(0.15, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    osc.connect(g).connect(out);
    osc.start(now);
    osc.stop(now + 0.5);
  }

  public playVictory(stars: number): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const out = this.getSfxTarget(ctx);

    // Ascending arcade fanfare + warm bass anchor
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const t = now + i * 0.095;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.15, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      osc.connect(g).connect(out);
      osc.start(t);
      osc.stop(t + 0.58);
    });

    const bass = ctx.createOscillator();
    const bg = ctx.createGain();
    bass.type = 'sine';
    bass.frequency.setValueAtTime(130.81, now + 0.28);
    bg.gain.setValueAtTime(0.18, now + 0.28);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
    bass.connect(bg).connect(out);
    bass.start(now + 0.28);
    bass.stop(now + 1.1);

    // Gentle celebratory snare/sparkle accent
    if (this.noiseBuffer) {
      const spark = ctx.createBufferSource();
      spark.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 5000;
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.08, now + 0.28);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
      spark.connect(hp).connect(sg).connect(out);
      spark.start(now + 0.28);
      spark.stop(now + 0.5);
    }

    // Harmonic star chimes
    for (let s = 0; s < stars; s++) {
      const t = now + 0.48 + s * 0.24;
      const freq = 880 + s * 176;
      [1, 1.5].forEach((mult, hIdx) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq * mult, t);
        g.gain.setValueAtTime(hIdx === 0 ? 0.12 : 0.055, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
        osc.connect(g).connect(out);
        osc.start(t);
        osc.stop(t + 0.52);
      });
    }
  }

  public playFail(): void {
    const ctx = this.ready();
    if (!ctx) return;
    const now = ctx.currentTime;
    const out = this.getSfxTarget(ctx);
    const notes = [330, 311, 293, 246.94];
    notes.forEach((freq, i) => {
      const t = now + i * 0.17;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      filter.type = 'lowpass';
      filter.frequency.value = 620;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.095, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + (i === notes.length - 1 ? 0.58 : 0.34));
      osc.connect(filter).connect(g).connect(out);
      osc.start(t);
      osc.stop(t + (i === notes.length - 1 ? 0.62 : 0.36));
    });

    const low = ctx.createOscillator();
    const lg = ctx.createGain();
    low.type = 'sine';
    low.frequency.setValueAtTime(123.47, now + 0.51);
    lg.gain.setValueAtTime(0.14, now + 0.51);
    lg.gain.exponentialRampToValueAtTime(0.001, now + 1.08);
    low.connect(lg).connect(out);
    low.start(now + 0.51);
    low.stop(now + 1.12);
  }
}

export const soundEngine = new SoundEngine();
