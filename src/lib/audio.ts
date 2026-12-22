// Framework-agnostic Web Audio "pluck" synth.

import { resolveAudioContext } from './audioContext'

export interface NotePlucker {
  /** Sound one note. `semitone` is a pitch class (0 = C); 9 sounds as A4 = 440 Hz. */
  play(semitone: number): void
  dispose(): void
}

export function createNotePlucker(): NotePlucker {
  let ctx: AudioContext | null = null

  return {
    play(semitone: number) {
      if (!ctx) {
        const Ctor = resolveAudioContext()
        if (!Ctor) return
        ctx = new Ctor()
      }
      if (ctx.state === 'suspended') void ctx.resume()

      const now = ctx.currentTime
      const freq = 440 * Math.pow(2, (semitone - 9) / 12)
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(freq, now)
      gain.gain.setValueAtTime(0, now)
      gain.gain.linearRampToValueAtTime(0.35, now + 0.008)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.6)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 1.7)
    },
    dispose() {
      void ctx?.close()
      ctx = null
    },
  }
}
