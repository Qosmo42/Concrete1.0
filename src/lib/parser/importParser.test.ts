import { describe, expect, it } from 'vitest'
import { glossaryPair, htmlTables, parseCsv, parseImport, splitCards, splitOptions } from './importParser'
import { fixTamil } from './tamil'
import { tableQuiz } from '../quiz'
import { aptitudeQuestions } from '../aptitude'
import type { TableBlock } from '../types'

describe('Tamil cleanup', () => {
  it.each([
    ['ப\ufffdொருந்தியது', 'பொருந்தியது'],
    ['கவிதைப்்பபேழை', 'கவிதைப்பேழை'],
    ['விருந்தோம்்பல்', 'விருந்தோம்பல்'],
    ['இல்்லலாவிட்்டடாலும்', 'இல்லாவிட்டாலும்'],
    ['இைணயச் ெசயல்பாடுகள்', 'இணையச் செயல்பாடுகள்'],
    ['தமிழ்த்தாாய்', 'தமிழ்த்தாய்'],
  ])('%s -> %s', (a, b) => expect(fixTamil(a)).toBe(b))
  it('leaves English alone', () => expect(fixTamil('Ctrl+N')).toBe('Ctrl+N'))
})

describe('tables', () => {
  it('parses the ICT shortcut table from Markdown', () => {
    const md = `# ICT – Tux Paint shortcuts
| Tool | Keyboard Shortcut |
|------|-------------------|
| New | Ctrl+N |
| Open | Ctrl+O |
| Save | Ctrl+S |
| Print | Ctrl+P |
| Quit | Esc |
| Undo | Ctrl+Z |
| Redo | Ctrl+Y |`
    const r = parseImport(md, 'ict.md')
    const t = r.blocks.find((b) => b.type === 'table') as TableBlock
    expect(t.columns).toEqual(['Tool', 'Keyboard Shortcut'])
    expect(t.rows).toHaveLength(7)
    expect(t.rows[4]).toEqual(['Quit', 'Esc'])
    expect(t.heading).toBe('ICT – Tux Paint shortcuts')
  })

  it('makes a match-the-following quiz from a table', () => {
    const t: TableBlock = {
      id: 't', type: 'table', heading: '', columns: ['Tool', 'Shortcut'],
      rows: [['New', 'Ctrl+N'], ['Open', 'Ctrl+O'], ['Save', 'Ctrl+S'], ['Print', 'Ctrl+P']],
    }
    const q = tableQuiz(t, 1, 4)!
    expect(q.pairs).toHaveLength(4)
    const map = Object.fromEntries(q.pairs.map((p) => [p.a, p.b]))
    expect(map.Save).toBe('Ctrl+S')
  })

  it('parses CSV with quotes and commas', () => {
    const rows = parseCsv('Software,Type\nLinux,Free/Open Source\n"LibreOffice, Writer",Free/Open Source\nGeoGebra,Free/Open Source\n')
    expect(rows).toHaveLength(4)
    expect(rows[2][0]).toBe('LibreOffice, Writer')
  })

  it('reads HTML tables', () => {
    const { tables } = htmlTables('<table><tr><th>Cost</th><th>Meaning</th></tr><tr><td>Fixed</td><td>does not change with output</td></tr></table>')
    expect(tables[0]).toEqual([['Cost', 'Meaning'], ['Fixed', 'does not change with output']])
  })
})

describe('boxes, glossary, timeline', () => {
  it('turns [DO YOU KNOW] into an amber box', () => {
    const r = parseImport('[DO YOU KNOW] GNSS is the standard generic term for satellite navigation systems.\nIt includes GPS, GLONASS, Galileo, Beidou and IRNSS.', 'n.txt')
    const b = r.blocks[0]
    expect(b.type).toBe('box')
    if (b.type === 'box') {
      expect(b.heading).toBe('Do you know?')
      expect(b.text).toContain('IRNSS')
    }
  })

  it('reads bilingual glossary pairs', () => {
    expect(glossaryPair('Secularism ↔ சமயச்சார்பின்மை')).toEqual({ en: 'Secularism', ta: 'சமயச்சார்பின்மை' })
    expect(glossaryPair('ஊருணி - village water tank')).toEqual({ en: 'village water tank', ta: 'ஊருணி' })
    expect(glossaryPair('Fixed cost - a cost that does not change')).toBeNull()
  })

  it('builds a timeline from year lines', () => {
    const r = parseImport('1885 – Indian National Congress founded\n1905 – Partition of Bengal\n1947 – Independence', 't.txt')
    const tl = r.blocks.find((b) => b.type === 'timeline')
    expect(tl && tl.type === 'timeline' && tl.events.map((e) => e.y)).toEqual([1885, 1905, 1947])
  })
})

describe('questions', () => {
  it('parses a simple MCQ with its answer', () => {
    const r = parseImport(`1. Who defined consumer's surplus?\na) Adam Smith\nb) Alfred Marshall\nc) J.M. Keynes\nd) Lionel Robbins\nAnswer: b`, 'q.txt')
    expect(r.quiz).toHaveLength(1)
    expect(r.quiz[0].options![r.quiz[0].answer!]).toBe('Alfred Marshall')
  })

  it('parses inline options and Tamil letters', () => {
    const s = splitOptions('ஊருணி என்பது அ) குளம் ஆ) மரம் இ) மலை ஈ) ஆறு')!
    expect(s.options).toEqual(['குளம்', 'மரம்', 'மலை', 'ஆறு'])
  })

  it('keeps assertion–reason text together', () => {
    const r = parseImport(`2. Assertion (A): Fixed cost does not change with output.\nReason (R): It is paid for fixed factors.\n(a) Both A and R are true and R explains A\n(b) Both true, R does not explain A\n(c) A true, R false\n(d) A false, R true\nAns: (a)`, 'ar.txt')
    expect(r.quiz[0].q).toContain('Reason (R)')
    expect(r.quiz[0].answer).toBe(0)
  })
})

describe('concept cards', () => {
  it('splits long prose into short BYJU’S-style steps', () => {
    const long = Array.from({ length: 20 }, (_, i) => `Sentence number ${i} explains one idea about the Eight Fold Path.`).join(' ')
    const cards = splitCards(long, 300)
    expect(cards.length).toBeGreaterThan(2)
    expect(cards.every((c) => c.length <= 320)).toBe(true)
  })

  it('separates a mixed note into typed blocks', () => {
    const md = `# Economics – Class 11
Consumer's surplus is the excess of the price a person would be willing to pay over what he actually pays.

[DO YOU KNOW] Alfred Marshall popularised the idea.

Consumer surplus ↔ நுகர்வோர் உபரி`
    const r = parseImport(md, 'eco.md')
    expect(r.blocks.map((b) => b.type)).toEqual(['concept', 'box', 'glossary'])
  })
})

describe('aptitude generator', () => {
  it('always puts the exact answer among four options', () => {
    for (const q of aptitudeQuestions(200, 42)) {
      expect(q.options).toHaveLength(4)
      expect(new Set(q.options).size).toBe(4)
      expect(q.answer).toBeGreaterThanOrEqual(0)
    }
  })
  it('computes simple interest exactly', () => {
    const qs = aptitudeQuestions(60, 7, ['simpleInterest'])
    for (const q of qs) {
      const [, P, R, N] = q.q.match(/₹([\d,]+) at (\d+)% per annum for (\d+) years/)!
      const si = (+P.replace(/,/g, '') * +R * +N) / 100
      expect(q.options![q.answer!]).toBe(si.toLocaleString('en-IN'))
    }
  })
})
