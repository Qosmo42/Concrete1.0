import type { EditorPart, ScoreDocument } from './bridge.js'
import type { PlaybackInstrument } from './audio.js'
import { PLAYBACK_INSTRUMENTS, isPercussionInstrument } from './audio.js'
import { percussionKindOf } from './percussion.js'

export interface PartPlaybackProfile {
  instrument: PlaybackInstrument

  gain: number

  octaveShift: number
  percussion: boolean
}

export const TAB_TRACK_GAIN = Math.pow(10, -9 / 20)

function percussionFromLabel(label: string): PlaybackInstrument | null {
  const text = label.toLowerCase()
  if (/架子鼓|drum\s*kit|drumkit/.test(text)) return 'drum-kit'
  if (/非洲鼓|djembe/.test(text)) return 'djembe'
  if (/手碟|handpan/.test(text)) return 'handpan'
  if (/锣鼓|luogu|jingju/.test(text)) return 'luogu'
  return null
}

export function playbackInstrumentOf(score: ScoreDocument, part: EditorPart): PlaybackInstrument {
  const scoreType = score.score.scoreType
  const percussion = percussionKindOf(scoreType)
  if (percussion) return percussion === 'luogu-ensemble' ? 'luogu' : percussion

  const extraPercussion = percussionFromLabel(`${part.instrument} ${part.name}`)
  if (extraPercussion) return extraPercussion

  if (part.notation === 'tab') {
    const instrument = score.score.guitar?.instrument
    if (instrument === 'ukulele') return 'ukulele'
    if (instrument === 'bass') return 'bass'
    return 'steel-guitar'
  }

  return 'piano'
}

export function playbackProfileOf(score: ScoreDocument, part: EditorPart): PartPlaybackProfile {
  const instrument = playbackInstrumentOf(score, part)
  const percussion = isPercussionInstrument(instrument)
  const def = PLAYBACK_INSTRUMENTS[instrument]
  return {
    instrument,
    gain: !percussion && part.notation === 'tab' ? TAB_TRACK_GAIN : 1,
    octaveShift: def.playbackOctaveShift,
    percussion,
  }
}
