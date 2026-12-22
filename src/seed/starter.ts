import type { ChapterData, ChapterMeta, UserChapter } from '../lib/types'

const counts = { concept: 0, box: 0, table: 0, glossary: 0, timeline: 0, mcq: 0, scored: 0, practice: 0 }

function meta(id: string, title: string, tnpsc: ChapterMeta['tnpsc'], area: string, extra: Partial<ChapterMeta> = {}): ChapterMeta {
  return {
    id, bookId: 'seed', class: 0, term: null, subject: area, area, tnpsc, part: null, priority: 'core',
    levels: ['G1', 'G2', 'G4'], title, num: null, genre: null, unitTitle: null, pages: [0, 0], counts: { ...counts },
    heads: [], terms: [], ...extra,
  }
}

const formulaData: ChapterData = {
  blocks: [
    {
      id: 'seed-apt:b0', type: 'concept', heading: 'How to use this sheet',
      text: 'Unit 10 (Aptitude & Mental Ability) carries 25 questions. Revise one formula group a day, then open Quiz → Aptitude drill: it makes fresh numeric questions with exact answers every time, so you can practise without limit.',
    },
    {
      id: 'seed-apt:b1', type: 'formula', heading: 'Simplification (BODMAS / VBODMAS)',
      items: [
        { name: 'Order of operations', tex: '\\text{Vinculum} \\to \\text{Brackets} \\to \\text{Of} \\to \\div \\to \\times \\to + \\to -' },
        { name: 'Brackets order', tex: '\\overline{\\;\\;} \\to (\\;) \\to \\{\\;\\} \\to [\\;]' },
        { name: '“of” means multiply', tex: '\\tfrac{1}{4}\\text{ of } 80 = \\tfrac{1}{4}\\times 80 = 20' },
      ],
    },
    {
      id: 'seed-apt:b2', type: 'formula', heading: 'Squares, cubes, roots & indices',
      items: [
        { name: 'Product rule', tex: 'a^m \\times a^n = a^{m+n}' },
        { name: 'Quotient rule', tex: '\\dfrac{a^m}{a^n} = a^{m-n}' },
        { name: 'Power of a power', tex: '(a^m)^n = a^{mn}' },
        { name: 'Zero & negative index', tex: 'a^0 = 1,\\quad a^{-n} = \\dfrac{1}{a^n}' },
        { name: 'Fractional index', tex: 'a^{1/n} = \\sqrt[n]{a},\\quad a^{m/n} = \\left(\\sqrt[n]{a}\\right)^m' },
        { name: 'Surds', tex: '\\sqrt{ab} = \\sqrt{a}\\,\\sqrt{b},\\quad \\sqrt{\\tfrac{a}{b}} = \\dfrac{\\sqrt{a}}{\\sqrt{b}}' },
        { name: 'Identities', tex: '(a\\pm b)^2 = a^2 \\pm 2ab + b^2,\\quad a^2-b^2=(a+b)(a-b)' },
        { name: 'Cubes', tex: '(a+b)^3 = a^3+b^3+3ab(a+b),\\quad a^3+b^3=(a+b)(a^2-ab+b^2)' },
      ],
    },
    {
      id: 'seed-apt:b3', type: 'formula', heading: 'Percentage, profit & loss',
      items: [
        { name: 'Percentage', tex: 'x\\% \\text{ of } N = \\dfrac{x}{100}\\times N' },
        { name: 'Percentage change', tex: '\\dfrac{\\text{New}-\\text{Old}}{\\text{Old}}\\times 100' },
        { name: 'Successive changes', tex: 'a\\% \\text{ then } b\\% \\Rightarrow a + b + \\dfrac{ab}{100}\\,\\%' },
        { name: 'Profit %', tex: '\\text{Profit}\\% = \\dfrac{SP-CP}{CP}\\times 100' },
        { name: 'Selling price', tex: 'SP = CP\\times\\dfrac{100+\\text{Profit}\\%}{100}' },
        { name: 'Discount', tex: 'SP = MP\\times\\dfrac{100-\\text{Discount}\\%}{100}' },
      ],
    },
    {
      id: 'seed-apt:b4', type: 'formula', heading: 'Simple & compound interest',
      items: [
        { name: 'Simple interest', tex: 'SI = \\dfrac{P\\,N\\,R}{100},\\quad A = P + SI' },
        { name: 'Compound interest (yearly)', tex: 'A = P\\left(1+\\dfrac{R}{100}\\right)^{n},\\quad CI = A - P' },
        { name: 'Half-yearly', tex: 'A = P\\left(1+\\dfrac{R}{200}\\right)^{2n}' },
        { name: 'CI − SI for 2 years', tex: 'CI - SI = P\\left(\\dfrac{R}{100}\\right)^2' },
        { name: 'CI − SI for 3 years', tex: 'CI - SI = P\\left(\\dfrac{R}{100}\\right)^2\\left(3+\\dfrac{R}{100}\\right)' },
      ],
    },
    {
      id: 'seed-apt:b5', type: 'formula', heading: 'Ratio, LCM/HCF, averages',
      items: [
        { name: 'LCM × HCF', tex: '\\text{LCM}(a,b)\\times\\text{HCF}(a,b) = a\\times b' },
        { name: 'Fractions', tex: '\\text{HCF of fractions} = \\dfrac{\\text{HCF of numerators}}{\\text{LCM of denominators}}' },
        { name: 'Dividing in a ratio', tex: 'a:b \\Rightarrow \\text{shares } \\dfrac{a}{a+b}N,\\ \\dfrac{b}{a+b}N' },
        { name: 'Average', tex: '\\bar{x} = \\dfrac{\\text{Sum of observations}}{\\text{Number of observations}}' },
      ],
    },
    {
      id: 'seed-apt:b6', type: 'formula', heading: 'Time & work, speed & distance',
      items: [
        { name: 'Work together', tex: '\\dfrac{1}{T} = \\dfrac{1}{a}+\\dfrac{1}{b} \\Rightarrow T = \\dfrac{ab}{a+b}' },
        { name: 'Speed', tex: '\\text{Speed} = \\dfrac{\\text{Distance}}{\\text{Time}}' },
        { name: 'Unit change', tex: '1\\ \\text{km/h} = \\dfrac{5}{18}\\ \\text{m/s}' },
        { name: 'Average speed (equal distances)', tex: '\\dfrac{2xy}{x+y}' },
      ],
    },
    {
      id: 'seed-apt:b7', type: 'formula', heading: 'Sequences & mensuration',
      items: [
        { name: 'AP n-th term', tex: 't_n = a + (n-1)d' },
        { name: 'AP sum', tex: 'S_n = \\dfrac{n}{2}\\left[2a + (n-1)d\\right]' },
        { name: 'GP n-th term & sum', tex: 't_n = ar^{n-1},\\quad S_n = \\dfrac{a(r^n-1)}{r-1}\\ (r\\neq1)' },
        { name: 'Circle', tex: 'A = \\pi r^2,\\quad C = 2\\pi r' },
        { name: 'Cylinder', tex: 'V = \\pi r^2 h,\\quad CSA = 2\\pi r h,\\quad TSA = 2\\pi r(h+r)' },
        { name: 'Cone', tex: 'V = \\tfrac{1}{3}\\pi r^2 h,\\quad CSA = \\pi r l,\\quad l=\\sqrt{r^2+h^2}' },
        { name: 'Sphere / hemisphere', tex: 'V = \\tfrac{4}{3}\\pi r^3,\\ SA = 4\\pi r^2;\\quad \\text{hemisphere } V=\\tfrac{2}{3}\\pi r^3,\\ TSA = 3\\pi r^2' },
      ],
    },
  ],
  quiz: [],
}

const currentData: ChapterData = {
  blocks: [
    {
      id: 'seed-ce:b0', type: 'concept', heading: 'Unit 2 is not in any textbook',
      text: 'Current Events changes every month, so it cannot come from Samacheer books. Keep your own monthly notes: open Import Studio, paste your notes (newspaper summaries, schemes, awards, sports, ISRO missions, budgets), choose “Unit 2 – Current Events”, and save. They then appear here in the Library, in search, in revision and in mock tests.',
    },
    {
      id: 'seed-ce:b1', type: 'box', kind: 'info', heading: 'Tip: format that imports cleanly',
      text: '# Schemes (December) — one heading per topic. Short lines for facts. Use [DO YOU KNOW] for highlight boxes, “Term ↔ பொருள்” for bilingual words, and a Markdown table (| Award | Winner |) for lists — tables become sortable and quiz-able.',
    },
  ],
  quiz: [],
}

export const SEED_CHAPTERS: UserChapter[] = [
  {
    meta: meta('seed-apt', 'Aptitude formula sheet', 'U10', 'Mathematics', {
      counts: { ...counts, concept: 1 },
      heads: ['BODMAS', 'Indices', 'Percentage', 'Simple interest', 'Compound interest', 'LCM HCF', 'Time and work', 'Mensuration'],
      terms: ['BODMAS', 'surds', 'profit', 'loss', 'interest', 'ratio', 'average', 'speed'],
    }),
    data: formulaData,
  },
  {
    meta: meta('seed-ce', 'Current Events — add your monthly notes', 'U2', 'Current Events', {
      counts: { ...counts, concept: 1, box: 1 },
      heads: ['current affairs', 'schemes', 'awards', 'sports', 'ISRO', 'budget'],
    }),
    data: currentData,
  },
]

/** Items from your notebook, linked to the textbook cards they come from. */
export const STARTER_LINKS: { chapterId: string; find: string; label: string; unit: string }[] = [
  { chapterId: 'c7-science-t2-06', find: 'Ctrl', label: 'ICT: Tool vs keyboard shortcut (New Ctrl+N … Quit Esc)', unit: 'Unit 1 · ICT' },
  { chapterId: 'c6-science-t3-06', find: 'open source', label: 'Free / open source vs proprietary software', unit: 'Unit 1 · ICT' },
  { chapterId: 'c11-economics-02', find: 'consumer surplus', label: "Consumer's surplus (Marshall)", unit: 'Unit 6 · Class 11' },
  { chapterId: 'c11-economics-04', find: 'fixed cost', label: 'Fixed vs variable cost', unit: 'Unit 6 · Class 11' },
  { chapterId: 'c11-history-03', find: 'eight fold', label: 'Eight Fold Path & Dhamma', unit: 'Unit 4 · Culture' },
  { chapterId: 'c8-socialscience-19', find: 'secularism means', label: 'Secularism — definition', unit: 'Unit 5 · Civics' },
  { chapterId: 'c11-geography-01', find: 'global navigation', label: 'GNSS (GPS, GLONASS, Galileo, IRNSS)', unit: 'Unit 1/3 · ICT' },
  { chapterId: 'c7-tamil-t3-07', find: 'ஊருணி', label: 'ஒப்புரவின் பயன் — ஊருணி, பயன்மரம், மருந்துமரம்', unit: 'பொதுத் தமிழ்' },
]
