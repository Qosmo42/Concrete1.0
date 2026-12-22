const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

export function midiToStepAlterOctave(midi: number): { step: string; alter: number; octave: number } {
  const name = NOTE_NAMES[((midi % 12) + 12) % 12]
  return {
    step: name[0],
    alter: name.includes('#') ? 1 : 0,
    octave: Math.floor(midi / 12) - 1,
  }
}
