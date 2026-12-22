export interface ChordKnowledgeItem {
  scaleDegree: number
  degree: string
  name: string
  quality: string
  intervals: string
}

const QUALITIES: { suffix: string; name: string; intervals: string }[] = [
  { suffix: '', name: '大三和弦', intervals: '1 3 5' },
  { suffix: 'm', name: '小三和弦', intervals: '1 b3 5' },
  { suffix: 'dim', name: '减三和弦', intervals: '1 b3 b5' },
  { suffix: 'aug', name: '增三和弦', intervals: '1 3 #5' },
  { suffix: 'sus2', name: '挂二和弦', intervals: '1 2 5' },
  { suffix: 'sus4', name: '挂四和弦', intervals: '1 4 5' },
  { suffix: '7', name: '属七和弦', intervals: '1 3 5 b7' },
  { suffix: 'maj7', name: '大七和弦', intervals: '1 3 5 7' },
  { suffix: 'm7', name: '小七和弦', intervals: '1 b3 5 b7' },
  { suffix: 'm7b5', name: '半减七和弦', intervals: '1 b3 b5 b7' },
  { suffix: 'dim7', name: '减七和弦', intervals: '1 b3 b5 bb7' },
  { suffix: 'add9', name: '加九和弦', intervals: '1 3 5 9' },
  { suffix: '9', name: '属九和弦', intervals: '1 3 5 b7 9' },
  { suffix: 'maj9', name: '大九和弦', intervals: '1 3 5 7 9' },
  { suffix: '11', name: '十一和弦', intervals: '1 3 5 b7 9 11' },
  { suffix: '13', name: '十三和弦', intervals: '1 3 5 b7 9 11 13' },
]

const DEGREES = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII']

export const CHORD_KNOWLEDGE: ChordKnowledgeItem[] = DEGREES.flatMap((degree, index) =>
  QUALITIES.map(quality => ({
    scaleDegree: index + 1,
    degree: `${degree}${quality.suffix}`,
    name: `${index + 1} 级${quality.name}`,
    quality: quality.suffix,
    intervals: quality.intervals,
  })),
)
