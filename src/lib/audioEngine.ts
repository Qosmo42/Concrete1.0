import { EQ_BANDS } from '../types';

export type AudioEngineCallbacks = {
  onTimeUpdate: (currentTime: number) => void;
  onLoadedMetadata: (duration: number) => void;
  onEnded: () => void;
  onError: (message: string) => void;
  onPlayStateChange: (isPlaying: boolean) => void;
};

class MusicFlowAudioEngine {
  private audio: HTMLAudioElement;
  private audioContext: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private filters: BiquadFilterNode[] = [];
  private gainNode: GainNode | null = null;
  private currentBlobUrl: string | null = null;
  private eqEnabled = true;
  private eqGains: number[] = [0, 0, 0, 0, 0];
  private callbacks: AudioEngineCallbacks | null = null;

  constructor() {
    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.audio.crossOrigin = 'anonymous';
    this.bindAudioEvents();
  }

  private bindAudioEvents(): void {
    this.audio.addEventListener('timeupdate', () => {
      this.callbacks?.onTimeUpdate(this.audio.currentTime || 0);
    });

    this.audio.addEventListener('loadedmetadata', () => {
      if (Number.isFinite(this.audio.duration) && this.audio.duration > 0) {
        this.callbacks?.onLoadedMetadata(this.audio.duration);
      }
    });

    this.audio.addEventListener('ended', () => {
      this.callbacks?.onEnded();
    });

    this.audio.addEventListener('play', () => {
      this.callbacks?.onPlayStateChange(true);
    });

    this.audio.addEventListener('pause', () => {
      this.callbacks?.onPlayStateChange(false);
    });

    this.audio.addEventListener('error', () => {
      const code = this.audio.error?.code;
      const reason =
        code === 3
          ? 'Audio file is corrupted or could not be decoded.'
          : code === 4
            ? 'Audio format is not supported by this browser.'
            : 'Unable to play this audio file.';
      this.callbacks?.onError(reason);
    });
  }

  public setCallbacks(callbacks: AudioEngineCallbacks): void {
    this.callbacks = callbacks;
  }

  private ensureAudioGraph(): void {
    if (this.audioContext) return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(this.audio);
      const filters: BiquadFilterNode[] = EQ_BANDS.map((band, index) => {
        const filter = ctx.createBiquadFilter();
        filter.type = band.type;
        filter.frequency.value = band.frequency;
        filter.Q.value = 1.1;
        filter.gain.value = this.eqEnabled ? (this.eqGains[index] ?? 0) : 0;
        return filter;
      });

      const gain = ctx.createGain();
      gain.gain.value = 1;

      let prevNode: AudioNode = source;
      for (const filter of filters) {
        prevNode.connect(filter);
        prevNode = filter;
      }
      prevNode.connect(gain);
      gain.connect(ctx.destination);

      this.audioContext = ctx;
      this.sourceNode = source;
      this.filters = filters;
      this.gainNode = gain;
    } catch {
      // Fallback to direct HTML5 Audio playback if Web Audio API cannot initialize
    }
  }

  private async resumeContextIfNeeded(): Promise<void> {
    if (this.audioContext && this.audioContext.state === 'suspended') {
      try {
        await this.audioContext.resume();
      } catch {
        // Ignore resume rejection prior to user gesture
      }
    }
  }

  public loadBlob(blob: Blob, startPosition = 0): void {
    if (this.currentBlobUrl) {
      URL.revokeObjectURL(this.currentBlobUrl);
      this.currentBlobUrl = null;
    }

    const blobUrl = URL.createObjectURL(blob);
    this.currentBlobUrl = blobUrl;
    this.audio.src = blobUrl;
    this.audio.load();

    if (startPosition > 0) {
      const applyStart = () => {
        if (Number.isFinite(this.audio.duration) && startPosition < this.audio.duration) {
          this.audio.currentTime = startPosition;
        }
        this.audio.removeEventListener('loadedmetadata', applyStart);
      };
      this.audio.addEventListener('loadedmetadata', applyStart);
    }
  }

  public async play(): Promise<boolean> {
    try {
      this.ensureAudioGraph();
      await this.resumeContextIfNeeded();
      await this.audio.play();
      return true;
    } catch (error) {
      const errMsg =
        error instanceof Error && error.name === 'NotAllowedError'
          ? 'Click Play to start audio playback.'
          : 'Failed to play audio track.';
      this.callbacks?.onError(errMsg);
      return false;
    }
  }

  public pause(): void {
    try {
      this.audio.pause();
    } catch {
      // Ignore pause errors
    }
  }

  public stop(): void {
    try {
      this.audio.pause();
      this.audio.currentTime = 0;
      this.callbacks?.onTimeUpdate(0);
      this.callbacks?.onPlayStateChange(false);
    } catch {
      // Ignore stop errors
    }
  }

  public seek(seconds: number): void {
    try {
      if (!Number.isFinite(seconds)) return;
      const max = Number.isFinite(this.audio.duration) ? this.audio.duration : seconds;
      const clamped = Math.max(0, Math.min(seconds, max));
      this.audio.currentTime = clamped;
      this.callbacks?.onTimeUpdate(clamped);
    } catch {
      // Ignore seek errors
    }
  }

  public setVolume(volume: number, muted: boolean): void {
    const clamped = Math.max(0, Math.min(1, volume));
    this.audio.volume = clamped;
    this.audio.muted = muted;
  }

  public setEqualizerEnabled(enabled: boolean): void {
    this.eqEnabled = enabled;
    this.applyEqGains();
  }

  public setEqualizerGains(gains: number[]): void {
    this.eqGains = gains.slice(0, EQ_BANDS.length);
    this.applyEqGains();
  }

  private applyEqGains(): void {
    if (!this.audioContext || this.filters.length === 0) return;
    const now = this.audioContext.currentTime;
    this.filters.forEach((filter, idx) => {
      const targetGain = this.eqEnabled ? (this.eqGains[idx] ?? 0) : 0;
      filter.gain.setTargetAtTime(targetGain, now, 0.02);
    });
  }

  public getCurrentTime(): number {
    return this.audio.currentTime || 0;
  }

  public getDuration(): number {
    return Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
  }

  public clearSource(): void {
    this.stop();
    if (this.currentBlobUrl) {
      URL.revokeObjectURL(this.currentBlobUrl);
      this.currentBlobUrl = null;
    }
    this.audio.removeAttribute('src');
    this.audio.load();
  }
}

export const audioEngine = new MusicFlowAudioEngine();
