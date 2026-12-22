import type { Settings } from './types'

// UI labels in English and Tamil. Textbook content is shown as printed.
const L = {
  home: ['Home', 'முகப்பு'],
  library: ['Library', 'நூலகம்'],
  quiz: ['Quiz Arena', 'வினாடி வினா'],
  revise: ['Revise', 'மீள்பார்வை'],
  tables: ['Table Hub', 'அட்டவணைகள்'],
  studio: ['Import Studio', 'இறக்குமதி'],
  more: ['More', 'மேலும்'],
  settings: ['Settings & Backup', 'அமைப்புகள்'],
  whatStudy: ['What do you want to study?', 'இன்று என்ன படிக்கலாம்?'],
  resume: ['Continue where you left off', 'விட்ட இடத்திலிருந்து தொடர்க'],
  today: ["Today's plan", 'இன்றைய திட்டம்'],
  mastery: ['Unit mastery', 'அலகு வாரியான தேர்ச்சி'],
  blueprint: ['200-question blueprint', '200 வினா அமைப்பு'],
  due: ['due for revision', 'மீள்பார்வைக்கு'],
  start: ['Start', 'தொடங்கு'],
  next: ['Next', 'அடுத்து'],
  prev: ['Back', 'முந்தைய'],
  check: ['Check', 'சரிபார்'],
  correct: ['Correct', 'சரி'],
  wrong: ['Not quite', 'தவறு'],
  glossary: ['Glossary', 'கலைச்சொற்கள்'],
  timeline: ['Timeline', 'காலவரிசை'],
  doYouKnow: ['Do you know?', 'தெரியுமா?'],
  author: ['About the author', 'நூல் வெளி'],
  practice: ['Practice', 'பயிற்சி'],
  mock: ['Mock test', 'மாதிரித் தேர்வு'],
  search: ['Search', 'தேடு'],
  bookmark: ['Bookmark', 'குறிப்பு'],
  edit: ['Edit', 'திருத்து'],
}
export type LabelKey = keyof typeof L

export function t(key: LabelKey, s: Pick<Settings, 'uiLang'>): string {
  const [en, ta] = L[key]
  if (s.uiLang === 'en') return en
  if (s.uiLang === 'ta') return ta
  return `${en} · ${ta}`
}
export function tEn(key: LabelKey) {
  return L[key][0]
}
export function tTa(key: LabelKey) {
  return L[key][1]
}
