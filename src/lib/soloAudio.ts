// Solo playback engine: sequences notes through Web Audio with guitar-like timbre.

import { resolveAudioContext } from './audioContext'

export interface SoloPlayer {
  /** Schedule the whole solo at `tempo` BPM; a no-op for an empty note list. */
  play(soloNotes: SoloNoteSequence[], tempo: number): void
  stop(): void
  dispose(): void
}

export interface SoloNoteSequence {
  semitone: number
  octave: number
  duration: number
  delay: number
}

export function createSoloPlayer(): SoloPlayer {
  let ctx: AudioContext | null = null
  let scheduledNodes: { osc: OscillatorNode; gain: GainNode }[] = []

  function getCtx(): AudioContext {
    if (!ctx) {
      const Ctor = resolveAudioContext()
      if (!Ctor) throw new Error('Web Audio API not available')
      ctx = new Ctor()
    }
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx
  }

  function playNoteSequenced(
    audioCtx: AudioContext,
    semitone: number,
    octave: number,
    durationBeats: number,
    delayBeats: number,
    tempo: number,
  ) {
    const secondsPerBeat = 60 / tempo
    const startTime = audioCtx.currentTime + delayBeats * secondsPerBeat
    const durationSeconds = durationBeats * secondsPerBeat

    // MIDI convention shared with the tab generator: octave * 12 + semitone.
    const midi = octave * 12 + semitone
    const freq = 440 * Math.pow(2, (midi - 69) / 12)

    // Guitar-like body: triangle plus a slightly detuned saw underneath.
    const osc1 = audioCtx.createOscillator()
    const osc2 = audioCtx.createOscillator()
    const gain1 = audioCtx.createGain()
    const gain2 = audioCtx.createGain()
    const masterGain = audioCtx.createGain()

    osc1.type = 'triangle'
    osc2.type = 'sawtooth'
    osc1.frequency.setValueAtTime(freq, startTime)
    osc2.frequency.setValueAtTime(freq, startTime)
    osc2.detune.setValueAtTime(3, startTime)

    gain1.gain.setValueAtTime(0.25, startTime)
    gain2.gain.setValueAtTime(0.08, startTime)

    // Amp envelope: fast attack, quick decay to sustain, release at the end.
    masterGain.gain.setValueAtTime(0, startTime)
    masterGain.gain.linearRampToValueAtTime(0.4, startTime + 0.005)
    masterGain.gain.exponentialRampToValueAtTime(0.2, startTime + durationSeconds * 0.3)
    masterGain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSeconds)

    osc1.connect(gain1)
    osc2.connect(gain2)
    gain1.connect(masterGain)
    gain2.connect(masterGain)
    masterGain.connect(audioCtx.destination)

    osc1.start(startTime)
    osc2.start(startTime)
    osc1.stop(startTime + durationSeconds + 0.05)
    osc2.stop(startTime + durationSeconds + 0.05)

    scheduledNodes.push(
      { osc: osc1, gain: gain1 },
      { osc: osc2, gain: gain2 },
    )
  }

  return {
    play(soloNotes, tempo) {
      this.stop()
      if (soloNotes.length === 0) return
      const audioCtx = getCtx()

      for (const note of soloNotes) {
        playNoteSequenced(
          audioCtx,
          note.semitone,
          note.octave,
          note.duration,
          note.delay,
          tempo,
        )
      }
    },

    stop() {
      for (const node of scheduledNodes) {
        try {
          node.osc.stop()
          node.osc.disconnect()
          node.gain.disconnect()
        } catch {
          // already stopped
        }
      }
      scheduledNodes = []
    },

    dispose() {
      this.stop()
      void ctx?.close()
      ctx = null
    },
  }
}
