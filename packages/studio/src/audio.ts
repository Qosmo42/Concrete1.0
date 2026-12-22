type ToneModule = typeof import('tone')
type Sampler = InstanceType<ToneModule['Sampler']> | InstanceType<ToneModule['PolySynth']>

export interface PianoAudioState {
  Tone: ToneModule
  sampler: Sampler
}

export interface InstrumentAudioState extends PianoAudioState {
  instrument: PlaybackInstrument
}

export type PlaybackInstrument =
  'piano' | 'steel-guitar' | 'ukulele' | 'bass' | 'drum-kit' | 'djembe' | 'handpan' | 'luogu'

export interface PlaybackInstrumentDefinition {
  baseUrl: string

  urls: Record<string, string>

  release: number
  volume: number

  playbackOctaveShift: number
  percussion?: boolean
}

const instruments: PlaybackInstrument[] = [
  'piano',
  'steel-guitar',
  'ukulele',
  'bass',
  'drum-kit',
  'djembe',
  'handpan',
  'luogu',
]
export const PLAYBACK_INSTRUMENTS = Object.fromEntries(
  instruments.map((name) => [
    name,
    {
      baseUrl: '',
      urls: {},
      release: 0.3,
      volume: -12,
      playbackOctaveShift: 0,
      percussion: ['drum-kit', 'djembe', 'luogu'].includes(name),
    },
  ]),
) as Record<PlaybackInstrument, PlaybackInstrumentDefinition>
export function isPercussionInstrument(name: PlaybackInstrument) {
  return !!PLAYBACK_INSTRUMENTS[name].percussion
}
let tonePromise: Promise<ToneModule> | null = null

export function ensureToneAudio(): Promise<ToneModule> {
  if (!tonePromise) {
    tonePromise = import('tone')
      .then(async (Tone) => {
        await Tone.start()
        return Tone
      })
      .catch((error) => {
        tonePromise = null
        throw error
      })
  }
  return tonePromise
}

const instrumentPromises = new Map<PlaybackInstrument, Promise<InstrumentAudioState>>()
const loadedInstruments = new Map<PlaybackInstrument, InstrumentAudioState>()

export function ensureInstrumentAudio(instrument: PlaybackInstrument): Promise<InstrumentAudioState> {
  const cached = instrumentPromises.get(instrument)
  if (cached) return cached
  const def = PLAYBACK_INSTRUMENTS[instrument]
  const pending = (async () => {
    const Tone = await ensureToneAudio()
    const sampler =
      Object.keys(def.urls).length === 0
        ? new Tone.PolySynth(Tone.Synth, {
            oscillator: { type: instrument === 'bass' ? 'sine' : 'triangle' },
            envelope: { attack: 0.005, decay: 0.18, sustain: 0.25, release: def.release },
          }).toDestination()
        : new Tone.Sampler({
            urls: def.urls,
            baseUrl: def.baseUrl,
            release: def.release,
          }).toDestination()
    sampler.volume.value = def.volume

    try {
      await Tone.loaded()
    } catch {}
    const state: InstrumentAudioState = { Tone, sampler, instrument }
    loadedInstruments.set(instrument, state)
    return state
  })()
  instrumentPromises.set(instrument, pending)
  pending.catch(() => {
    if (instrumentPromises.get(instrument) === pending) instrumentPromises.delete(instrument)
  })
  return pending
}

export function ensurePianoAudio(): Promise<PianoAudioState> {
  return ensureInstrumentAudio('piano')
}

export function releaseAllSampledAudio() {
  for (const state of loadedInstruments.values()) {
    try {
      state.sampler.releaseAll()
    } catch {}
  }
}

export async function playNote(midi: number, seconds = 0.35, instrument: PlaybackInstrument = 'piano') {
  if (midi <= 0) return
  const state = await ensureInstrumentAudio(instrument)
  const note = state.Tone.Frequency(midi, 'midi').toNote()
  state.sampler.triggerAttackRelease(note, seconds)
}
