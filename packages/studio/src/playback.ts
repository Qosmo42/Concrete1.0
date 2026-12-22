import type { AudioTrack, ScoreDocument } from './bridge.js'
import { buildPlaybackSequence } from './playbackSequence.js'
import {
  ensureInstrumentAudio, ensureToneAudio, releaseAllSampledAudio,
  PLAYBACK_INSTRUMENTS, type PlaybackInstrument,
} from './audio.js'
import { playbackProfileOf, type PartPlaybackProfile } from './playbackInstruments.js'

type ToneModule = typeof import('tone')

const TICKS_PER_BEAT = 192
const beatTicks = (beats: number) => `${Math.max(0, Math.round(beats * TICKS_PER_BEAT))}i`

interface PlaybackState {
  Tone: ToneModule
  metronome: InstanceType<ToneModule['MembraneSynth']>
  players: Map<string, InstanceType<ToneModule['Player']>>
}

let state: PlaybackState | null = null

async function ensureState(): Promise<PlaybackState> {
  if (state) return state
  const Tone = await ensureToneAudio()
  await Tone.start()
  const metronome = new Tone.MembraneSynth().toDestination()
  metronome.volume.value = -18
  state = { Tone, metronome, players: new Map() }
  return state
}

export interface PlaybackOptions {
  bpm?: number
  loop?: boolean
  metronome?: boolean
  volumes?: Record<string, number>

  countIn?: number

  transpose?: number

  instruments?: Record<string, number>

  startMeasure?: number

  startBeat?: number

  tracks?: AudioTrack[]

  loopRange?: { startBeat: number; endBeat: number } | null

  onNotes?: (noteIds: string[]) => void

  onBeatSlot?: (slot: { measureId: string; slot: number }) => void
  onEnd?: () => void
}

export class Playback {
  private scheduled: number[] = []
  private playing = false

  private songTotalBeats = 0
  private startBeatOffset = 0
  private countInBeats = 0

  get isPlaying() { return this.playing }

  get totalBeats() { return this.songTotalBeats }

  getPositionBeats(): number {
    if (!state || !this.playing) return 0
    const transport = state.Tone.Transport as unknown as { ticks: number; PPQ: number }
    const ppq = transport.PPQ || TICKS_PER_BEAT
    const ticks = Number(transport.ticks) || 0
    const beat = this.startBeatOffset + ticks / ppq - this.countInBeats
    return Math.max(0, Math.min(this.songTotalBeats, beat))
  }

  async start(score: ScoreDocument, options: PlaybackOptions = {}) {
    await this.stop()
    const ctx = await ensureState()
    const { Tone } = ctx
    const sequence = buildPlaybackSequence(score)
    this.songTotalBeats = sequence.totalBeats

    const profiles = new Map<string, PartPlaybackProfile>()
    const samplerByInstrument = new Map<PlaybackInstrument, Awaited<ReturnType<typeof ensureInstrumentAudio>>['sampler']>()
    const needed = new Set<PlaybackInstrument>()
    for (const part of score.score.parts) {
      const profile = playbackProfileOf(score, part)
      profiles.set(part.id, profile)
      needed.add(profile.instrument)
    }

    if (sequence.chords.length > 0) needed.add('piano')
    const defaultProfile: PartPlaybackProfile = {
      instrument: 'piano', gain: 1,
      octaveShift: PLAYBACK_INSTRUMENTS.piano.playbackOctaveShift, percussion: false,
    }
    await Promise.all([...needed].map(async instrument => {
      const audioState = await ensureInstrumentAudio(instrument)
      samplerByInstrument.set(instrument, audioState.sampler)
    }))

    let events = sequence.events
    let chords = sequence.chords
    let beatSlots = sequence.beatSlots
    let totalBeats = sequence.totalBeats
    let offsetBeat = 0
    if (options.startMeasure) {
      events = events.filter(e => e.measureNumber >= options.startMeasure!)
      chords = chords.filter(e => e.measureNumber >= options.startMeasure!)
      beatSlots = beatSlots.filter(s => s.measureNumber >= options.startMeasure!)
      if (events.length) {
        offsetBeat = Math.min(...events.map(e => e.beat))
        events = events.map(e => ({ ...e, beat: e.beat - offsetBeat }))
        chords = chords.map(e => ({ ...e, beat: e.beat - offsetBeat }))
        beatSlots = beatSlots.map(s => ({ ...s, beat: s.beat - offsetBeat }))
        totalBeats = Math.max(0, totalBeats - offsetBeat)
      }
    }

    const requestedStartBeat = options.startBeat && options.startBeat > 0
      ? Math.min(Math.max(0, options.startBeat), totalBeats)
      : 0
    let originBeat = requestedStartBeat
    if (options.loopRange) originBeat = Math.min(originBeat, Math.max(0, options.loopRange.startBeat))
    if (originBeat > 0) {
      offsetBeat = originBeat
      events = events.filter(e => e.beat >= originBeat - 1e-6).map(e => ({ ...e, beat: e.beat - originBeat }))
      chords = chords.filter(e => e.beat >= originBeat - 1e-6).map(e => ({ ...e, beat: e.beat - originBeat }))
      beatSlots = beatSlots.filter(s => s.beat >= originBeat - 1e-6).map(s => ({ ...s, beat: s.beat - originBeat }))
      totalBeats = Math.max(0, totalBeats - originBeat)
    }

    const baseBpm = options.bpm || score.score.bpm || 100

    const tempoChanges: { beat: number; bpm: number }[] = []
    const seenTempoBeats = new Set<number>()
    let currentBpm = baseBpm
    for (const event of events) {
      if (!event.bpm || event.beat <= 1e-9) continue
      const key = Math.round(event.beat * 1e6)
      if (seenTempoBeats.has(key)) continue
      seenTempoBeats.add(key)
      if (event.bpm !== currentBpm) {
        tempoChanges.push({ beat: event.beat, bpm: event.bpm })
        currentBpm = event.bpm
      }
    }
    tempoChanges.sort((a, b) => a.beat - b.beat)
    const beatToSec = (target: number) => {
      let sec = 0
      let prev = 0
      let bpm = baseBpm
      for (const change of tempoChanges) {
        if (change.beat >= target) break
        sec += (change.beat - prev) * (60 / bpm)
        prev = change.beat
        bpm = change.bpm
      }
      sec += (target - prev) * (60 / bpm)
      return sec
    }

    Tone.Transport.bpm.cancelScheduledValues(0)
    Tone.Transport.bpm.value = baseBpm
    Tone.Transport.loop = options.loop || false
    const countInBeats = (options.countIn || 0) * 4
    const loopRange = options.loopRange
    if (loopRange) {
      Tone.Transport.loop = true
      const loopStart = Math.max(0, loopRange.startBeat - offsetBeat + countInBeats)
      const loopEnd = Math.max(loopStart + 1 / TICKS_PER_BEAT, loopRange.endBeat - offsetBeat + countInBeats)
      Tone.Transport.loopStart = beatTicks(loopStart)
      Tone.Transport.loopEnd = beatTicks(loopEnd)
    } else {
      Tone.Transport.loopEnd = beatTicks(totalBeats + countInBeats)
    }

    for (const change of tempoChanges) {
      const id = Tone.Transport.schedule(time => {
        Tone.Transport.bpm.setValueAtTime(change.bpm, time)
      }, beatTicks(change.beat + countInBeats))
      this.scheduled.push(id)
    }

    for (const event of events) {
      const profile = profiles.get(event.partId) ?? defaultProfile
      const volume = options.volumes?.[event.partId] ?? 80
      const transpose = profile.percussion ? 0 : (options.transpose || 0)
      const midi = event.midi + transpose + profile.octaveShift
      if (midi <= 0) continue
      const note = Tone.Frequency(midi, 'midi').toNote()
      const seconds = Math.max(0.04, beatToSec(event.beat + event.beats) - beatToSec(event.beat))
      const velocity = Math.max(0.03, Math.min(1, (volume / 80) * profile.gain))
      const target = samplerByInstrument.get(profile.instrument) ?? samplerByInstrument.get('piano')
      if (!target) continue
      const id = Tone.Transport.schedule(time => {
        target.triggerAttackRelease(note, seconds, time, velocity)
      }, beatTicks(event.beat + countInBeats))
      this.scheduled.push(id)
    }

    const chordVelocityScale = 0.355
    const chordSampler = samplerByInstrument.get('piano')
    for (const chord of chords) {
      const volume = options.volumes?.[chord.partId] ?? 80
      const baseVelocity = Math.max(0.05, Math.min(1, volume / 80))
      const velocity = Math.max(0.03, baseVelocity * chordVelocityScale)
      const seconds = Math.max(0.04, beatToSec(chord.beat + chord.beats) - beatToSec(chord.beat))
      for (const rawMidi of chord.midi) {
        const midi = rawMidi + (options.transpose || 0) + defaultProfile.octaveShift
        if (midi <= 0) continue
        const note = Tone.Frequency(midi, 'midi').toNote()
        const id = Tone.Transport.schedule(time => {
          chordSampler?.triggerAttackRelease(note, seconds, time, velocity)
        }, beatTicks(chord.beat + countInBeats))
        this.scheduled.push(id)
      }
    }

    if (options.onBeatSlot) {
      for (const slot of beatSlots) {
        const id = Tone.Transport.schedule(() => {
          options.onBeatSlot?.({ measureId: slot.measureId, slot: slot.slot })
        }, beatTicks(slot.beat + countInBeats))
        this.scheduled.push(id)
      }
    }

    if (options.onNotes) {
      const mainEvents = events.filter(e => e.main)
      const rawTimes = new Set<number>()
      for (const event of mainEvents) {
        rawTimes.add(event.beat)
        rawTimes.add(event.beat + event.beats)
      }
      const times = [...rawTimes].sort((a, b) => a - b)
      let lastKey: string | null = null
      const EPS = 1e-6
      for (const t of times) {
        const ids = mainEvents
          .filter(e => e.beat <= t + EPS && e.beat + e.beats > t + EPS)
          .map(e => e.note.id)
        const key = ids.join('|')
        if (key === lastKey) continue
        lastKey = key
        const id = Tone.Transport.schedule(() => {
          options.onNotes?.(ids)
        }, beatTicks(t + countInBeats))
        this.scheduled.push(id)
      }
    }

    const tracks = options.tracks || []
    const hasSolo = tracks.some(t => t.solo)
    for (const track of tracks) {
      if (!track.sourceUrl || track.muted || (hasSolo && !track.solo)) continue
      let player: InstanceType<ToneModule['Player']> | undefined
      try {
        player = new Tone.Player(track.sourceUrl).toDestination()
        player.volume.value = -10 + (track.volume - 80) / 5
        ctx.players.set(track.id, player)
      } catch { continue }
      const currentPlayer = player
      for (const clip of track.clips.length ? track.clips : [{ id: track.id, trackId: track.id, startSec: 0, endSec: 0, positionSec: 0 }]) {
        const startSec = clip.startSec + track.offsetSec
        const startBeat = (startSec / 60) * baseBpm - offsetBeat
        const id = Tone.Transport.schedule(time => {
          try { currentPlayer.start(time, clip.startSec) } catch {  }
        }, beatTicks(startBeat + countInBeats))
        this.scheduled.push(id)
      }
    }

    if (options.metronome) {
      for (let beat = 0; beat < totalBeats + countInBeats; beat++) {
        const id = Tone.Transport.schedule(time => {
          ctx.metronome.triggerAttackRelease(beat % 4 === 0 ? 'C5' : 'G4', '32n', time)
        }, beatTicks(beat))
        this.scheduled.push(id)
      }
    }

    if (options.onEnd) {
      Tone.Transport.scheduleOnce(() => { if (!options.loop) options.onEnd?.() }, beatTicks(totalBeats + countInBeats))
    }
    this.playing = true
    this.startBeatOffset = offsetBeat
    this.countInBeats = countInBeats

    const startOffsetBeats = requestedStartBeat > originBeat ? requestedStartBeat - originBeat + countInBeats : 0
    Tone.Transport.start('+0.1', startOffsetBeats > 0 ? beatTicks(startOffsetBeats) : '0:0:0')
  }

  async stop() {
    const ctx = await ensureState()
    ctx.Tone.Transport.stop()
    ctx.Tone.Transport.cancel()
    ctx.Tone.Transport.bpm.cancelScheduledValues(0)

    try { releaseAllSampledAudio() } catch {  }
    for (const player of ctx.players.values()) {
      try { player.stop(); player.dispose() } catch {  }
    }
    ctx.players.clear()
    this.scheduled = []
    this.playing = false
  }

  setBpm(bpm: number) {
    if (state) state.Tone.Transport.bpm.value = bpm
  }
}
