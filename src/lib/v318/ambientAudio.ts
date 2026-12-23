// 100% offline procedural Web Audio API soundscape synthesizer (zero external files/network).

export type AmbientChannel = 'rain' | 'wind' | 'hearth' | 'brush'

const FILTER_HZ: Record<AmbientChannel, number> = {
  rain: 1400,
  wind: 420,
  hearth: 220,
  brush: 2600,
}

class AmbientAudioEngine {
  private ctx: AudioContext | null = null
  private gains = new Map<AmbientChannel, GainNode>()

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    if (!AC) return null
    if (!this.ctx) this.ctx = new AC()
    if (this.ctx.state === 'suspended') void this.ctx.resume()
    return this.ctx
  }

  setVolume(channel: AmbientChannel, volume: number): void {
    const clamped = Math.max(0, Math.min(1, volume))
    if (clamped === 0) {
      const g = this.gains.get(channel)
      if (g && this.ctx) g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08)
      return
    }
    const ctx = this.ensureContext()
    if (!ctx) return
    let gain = this.gains.get(channel)
    if (!gain) {
      const bufferSize = ctx.sampleRate * 2
      const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate)
      const data = buffer.getChannelData(0)
      let lastOut = 0
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1
        data[i] = (lastOut + 0.02 * white) / 1.02
        lastOut = data[i]
        data[i] *= 2.5
      }
      const noise = ctx.createBufferSource()
      noise.buffer = buffer
      noise.loop = true
      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = FILTER_HZ[channel]
      gain = ctx.createGain()
      gain.gain.value = 0
      noise.connect(filter)
      filter.connect(gain)
      gain.connect(ctx.destination)
      noise.start()
      this.gains.set(channel, gain)
    }
    gain.gain.setTargetAtTime(clamped * 0.25, ctx.currentTime, 0.08)
  }

  stopAll(): void {
    for (const ch of ['rain', 'wind', 'hearth', 'brush'] as AmbientChannel[]) {
      this.setVolume(ch, 0)
    }
  }
}

export const ambientAudio = new AmbientAudioEngine()
