import { importer, type model } from '@coderline/alphatab'

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

function durationType(value: number): string {
  if (value <= 1) return 'whole'
  if (value <= 2) return 'half'
  if (value <= 4) return 'quarter'
  if (value <= 8) return 'eighth'
  if (value <= 16) return '16th'
  if (value <= 32) return '32nd'
  return '64th'
}

export function gpFileToXml(buffer: ArrayBuffer): string {
  const score: model.Score = importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(buffer))
  const partList: string[] = []
  const partBodies: string[] = []
  let partIndex = 0

  for (const track of score.tracks) {
    for (const staff of track.staves) {
      partIndex++
      const partId = `GP${partIndex}`
      const firstBar = staff.bars[0]
      const numerator = firstBar?.masterBar?.timeSignatureNumerator || 4
      const denominator = firstBar?.masterBar?.timeSignatureDenominator || 4
      const divisions = 480
      const measures = staff.bars.map((bar: model.Bar, barIndex: number) => {
        const beatXml = (bar.voices[0]?.beats || []).map((beat: model.Beat) => {
          const duration = Math.round(divisions * 4 / Math.max(1, beat.duration as number))
          const type = durationType(beat.duration as number)
          const dots = Array.from({ length: beat.dots || 0 }, () => '<dot/>').join('')
          if (beat.isRest) return `<note><rest/><duration>${duration}</duration><type>${type}</type>${dots}</note>`
          return beat.notes.map((note: model.Note, noteIndex: number) => {
            const name = NAMES[((note.tone % 12) + 12) % 12]
            const technical = note.fret >= 0
              ? `<notations><technical><string>${note.string}</string><fret>${note.fret}</fret></technical></notations>`
              : ''
            return `<note>${noteIndex > 0 ? '<chord/>' : ''}<pitch><step>${name[0]}</step>${name.includes('#') ? '<alter>1</alter>' : ''}<octave>${note.octave}</octave></pitch><duration>${duration}</duration><type>${type}</type>${dots}${technical}</note>`
          }).join('')
        }).join('')
        const header = barIndex === 0
          ? `<attributes><divisions>${divisions}</divisions><key><fifths>0</fifths></key><time><beats>${numerator}</beats><beat-type>${denominator}</beat-type></time><clef><sign>G</sign><line>2</line></clef>${staff.capo > 0 ? `<capo>${staff.capo}</capo>` : ''}</attributes>`
          : staff.capo > 0 && barIndex === 0 ? `<attributes><capo>${staff.capo}</capo></attributes>` : ''
        const fallback = beatXml || `<note><rest/><duration>${Math.round(divisions * 4 * numerator / denominator)}</duration><type>whole</type></note>`
        return `<measure number="${barIndex + 1}">${header}${fallback}</measure>`
      }).join('')

      partList.push(`<score-part id="${partId}"><part-name>${track.name || `声部 ${partIndex}`}</part-name></score-part>`)
      partBodies.push(`<part id="${partId}">${measures}</part>`)
    }
  }
  if (!partBodies.length) throw new Error('Guitar Pro 文件中没有可识别的声部')
  return `<?xml version="1.0" encoding="utf-8"?><score-partwise version="4.0"><work><work-title>${score.title || 'Guitar Pro 导入'}</work-title></work><identification><creator type="composer">${score.artist || ''}</creator></identification><part-list>${partList.join('')}</part-list>${partBodies.join('')}</score-partwise>`
}
