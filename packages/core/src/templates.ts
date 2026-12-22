import type { InstrumentKind, NotationType } from './types.js'

export const INSTRUMENTS = {
  guitar: { label: '吉他', scoreType: '吉他指弹谱', tuning: [40, 45, 50, 55, 59, 64] },
  ukulele: { label: '尤克里里', scoreType: '尤克里里谱', tuning: [67, 60, 64, 69] },
  bass: { label: '贝斯', scoreType: '贝斯谱', tuning: [28, 33, 38, 43] },
}
type Part = [name: string, notation: NotationType, clef?: 'F' | 'percussion']
type Template = { parts: Part[]; instrument?: InstrumentKind }
const titles: Record<NewScoreKind, string> = {
  jianpu: '未命名乐谱',
  functional: '功能简谱',
  chord: '和弦谱',
  'guitar-finger': '吉他指弹谱',
  'guitar-song': '吉他弹唱谱',
  electric: '电吉他谱',
  ukulele: '尤克里里谱',
  bass: '贝斯谱',
  staff: '五线谱',
  grand: '钢琴大谱表',
  'drum-kit': '架子鼓谱',
  luogu: '锣鼓谱',
  'luogu-ensemble': '锣鼓合奏',
  djembe: '非洲鼓谱',
  handpan: '手碟谱',
}
const voice: Part = ['人声', 'jianpu']
const drums = (name: string): Part => [name, 'jianpu', 'percussion']
const strings = (instrument: InstrumentKind, label = INSTRUMENTS[instrument].label): Template => ({
  instrument,
  parts: [[label, 'tab']],
})
const templates = {
  jianpu: { parts: [voice] },
  functional: { parts: [voice] },
  chord: { parts: [voice] },
  'guitar-finger': strings('guitar'),
  'guitar-song': {
    instrument: 'guitar',
    parts: [
      ['吉他弹唱', 'tab'],
      ['旋律', 'jianpu'],
    ],
  },
  electric: strings('guitar', '电吉他'),
  ukulele: strings('ukulele'),
  bass: strings('bass'),
  staff: { parts: [['钢琴', 'staff']] },
  grand: {
    parts: [
      ['钢琴高音', 'staff'],
      ['钢琴低音', 'staff', 'F'],
    ],
  },
  'drum-kit': { parts: [['架子鼓', 'staff', 'percussion']] },
  luogu: { parts: [drums('锣鼓')] },
  'luogu-ensemble': { parts: ['大锣', '小锣', '钹'].map(drums) },
  djembe: { parts: [drums('非洲鼓')] },
  handpan: { parts: [drums('手碟')] },
} satisfies Record<string, Template>
export type NewScoreKind = keyof typeof templates
export const scoreKinds = Object.freeze(Object.keys(templates) as NewScoreKind[])

export function newScoreXml(kind: NewScoreKind = 'jianpu', measures = kind === 'chord' ? 16 : 8): string {
  if (!Object.hasOwn(templates, kind)) throw new TypeError('Unknown score kind')
  if (!Number.isInteger(measures) || measures < 1 || measures > 1000)
    throw new RangeError('Expected 1–1000 measures')
  const { parts, instrument }: Template = templates[kind]
  const config = instrument
    ? {
        instrument,
        tuning: INSTRUMENTS[instrument].tuning,
        chordBoxEveryBeat: kind === 'guitar-song' || kind === 'ukulele',
        showFretNumbers: true,
      }
    : {}
  const header = parts
    .map(([name, notation], i) => {
      const group = kind === 'grand' ? ' data-group="piano" data-bracket="brace"' : ''
      const link = i && kind === 'guitar-song' ? ' data-melody-kind="extension" data-extension-parent="P1"' : ''
      return `<score-part id="P${i + 1}" data-notation="${notation}"${group}${link}><part-name>${name}</part-name></score-part>`
    })
    .join('')
  const content = parts
    .map(([, notation, clef], i) => {
      const sign = clef ?? (notation === 'tab' ? 'TAB' : 'G')
      const line = { G: 2, F: 4, TAB: 5, percussion: 3 }[sign]
      const attrs =
        '<attributes><divisions>16</divisions><key><fifths>0</fifths></key>' +
        '<time><beats>4</beats><beat-type>4</beat-type></time>' +
        `<clef><sign>${sign}</sign><line>${line}</line></clef></attributes><sound tempo="70"/>`
      const empty =
        kind === 'chord'
          ? '<note><rest/><duration>16</duration><voice>1</voice><type>quarter</type></note>'.repeat(4)
          : ''
      const bars = Array.from(
        { length: measures },
        (_, j) => `<measure number="${j + 1}">${j ? '' : attrs}${empty}</measure>`,
      ).join('')
      return `<part id="P${i + 1}">${bars}</part>`
    })
    .join('')
  return (
    `<score-partwise version="4.0"><work data-score-type="${kind}" data-guitar='${JSON.stringify(config)}' ` +
    `data-chord-display="${kind === 'functional' ? 'degree' : 'named'}"><work-title>${titles[kind]}</work-title></work>` +
    `<part-list>${header}</part-list>${content}</score-partwise>`
  )
}
