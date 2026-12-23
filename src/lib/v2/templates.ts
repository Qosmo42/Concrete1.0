import type { LoreCategory } from '../types'

export interface LoreTemplate {
  id: string
  category: LoreCategory
  name: string
  infobox: Record<string, string>
  body: string
}

export const LORE_TEMPLATES: LoreTemplate[] = [
  {
    id: 'cultivator',
    category: 'characters',
    name: 'Cultivator / Hero',
    infobox: { Realm: '', Sect: '', Weapon: '', Lifespan: '' },
    body: '## Appearance\n\n## Core Desire & Flaw\n\n## Key Techniques\n',
  },
  {
    id: 'spirit-beast',
    category: 'species',
    name: 'Spirit Beast',
    infobox: { Rank: '', Habitat: '', Element: '', Drops: '' },
    body: '## Anatomy & Instincts\n\n## Combat Behavior\n\n## Harvesting & Uses\n',
  },
  {
    id: 'sword-technique',
    category: 'systems',
    name: 'Martial / Cultivation Technique',
    infobox: { Grade: '', Element: '', Cost: '', Backlash: '' },
    body: '## Stances & Forms\n\n## Breakthrough Conditions\n',
  },
  {
    id: 'alchemy-pill',
    category: 'items',
    name: 'Alchemy Pill / Elixir',
    infobox: { Grade: '', Ingredients: '', Effect: '', SideEffect: '' },
    body: '## Refinement Process\n\n## Market Value\n',
  },
  {
    id: 'sect-faction',
    category: 'factions',
    name: 'Sect / Empire',
    infobox: { Military: 'Medium', Wealth: 'Stable', Territory: '', Disciples: '', Diplomacy: 'Neutral' },
    body: '## Doctrine & Laws\n\n## Internal Rivalries\n',
  },
]

export interface RealmTier {
  name: string
  multiplier: number
  lifespanYears: number
}

export const DEFAULT_REALM_TIERS: RealmTier[] = [
  { name: 'Mortal', multiplier: 1, lifespanYears: 80 },
  { name: 'Qi Condensation / Ink-Grinding', multiplier: 4, lifespanYears: 120 },
  { name: 'Foundation / Quill Formation', multiplier: 18, lifespanYears: 240 },
  { name: 'Golden Core / Golden Folio', multiplier: 90, lifespanYears: 600 },
  { name: 'Nascent Soul / Sovereign Stroke', multiplier: 500, lifespanYears: 1800 },
]

export function compareRealms(aIndex: number, bIndex: number, tiers = DEFAULT_REALM_TIERS) {
  const a = tiers[Math.max(0, Math.min(tiers.length - 1, aIndex))]
  const b = tiers[Math.max(0, Math.min(tiers.length - 1, bIndex))]
  return {
    ratio: Math.round((a.multiplier / b.multiplier) * 100) / 100,
    lifespanDelta: a.lifespanYears - b.lifespanYears,
  }
}
