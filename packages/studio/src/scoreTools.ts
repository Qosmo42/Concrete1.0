import type { NotationType, ScoreDocument } from './bridge.js'
import { percussionKindOf } from './percussion.js'

export function scoreTools(score: ScoreDocument['score'], notation: NotationType) {
  const percussion = percussionKindOf(score.scoreType)
  const tab = notation === 'tab'
  const chord = notation === 'jianpu' && score.scoreType === 'chord'
  const instrument = score.guitar.instrument
  const groups = new Set(['common', 'dynamic'])
  if (tab) {
    groups.add(instrument)
  } else if (percussion) {
    if (percussion === 'drum-kit') groups.add('drum')
    if (percussion === 'handpan' || percussion === 'djembe') groups.add(percussion)
  } else if (!chord) {
    groups.add('piano')
    if (score.scoreType !== 'grand') {
      for (const key of ['guzheng', 'erhu', 'pipa', 'zhudi']) groups.add(key)
    }
  }
  return {
    groups,
    tab,
    chord,
    percussion,
    staff: notation === 'staff',
    rhythmNote: notation === 'jianpu' && !chord && !percussion,
    pitched: !percussion || percussion === 'handpan',
    melody: notation !== 'staff' || (!!percussion && percussion !== 'drum-kit'),
    chordBox: notation === 'jianpu',
    chordPlaceholder: !tab && !chord,
  }
}

// These ornaments require a change of pitch. Tremolo and drum rolls remain available.
export const pitchedOrnaments = new Set([
  'mordent',
  'inverted-mordent',
  'long-mordent',
  'long-inverted-mordent',
  'turn',
  'reverse-turn',
  'arpeggio',
  'trill',
])
