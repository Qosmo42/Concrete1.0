import type { LoreCategory } from '../types'

export type MappedTarget = 'manuscript' | LoreCategory | 'notes' | 'ignore'

export interface ImportMappingPreview {
  folder: string
  fileCount: number
  suggestedTarget: MappedTarget
}

export function guessFolderTarget(folderName: string): MappedTarget {
  const n = folderName.toLowerCase()
  if (/chapter|manuscript|draft|scene|arc|vol|episode|book|story/.test(n)) return 'manuscript'
  if (/char|cast|hero|npc|people/.test(n)) return 'characters'
  if (/loc|place|world|city|map|region|realm/.test(n)) return 'locations'
  if (/fac|sect|guild|empire|clan|org/.test(n)) return 'factions'
  if (/sys|magic|cultiv|power|skill|tech/.test(n)) return 'systems'
  if (/item|artifact|weapon|relic|loot|gear/.test(n)) return 'items'
  if (/spec|race|beast|monster|creature/.test(n)) return 'species'
  if (/relig|faith|dao|god|myth/.test(n)) return 'religions'
  if (/cult|custom|law|society/.test(n)) return 'cultures'
  if (/lang|gloss|term|dict|conlang/.test(n)) return 'languages'
  if (/event|hist|war|timeline|lore/.test(n)) return 'events'
  if (/\.obsidian|\.git|node_modules|templates/.test(n)) return 'ignore'
  return 'notes'
}

export function buildImportPreview(relPaths: string[]): ImportMappingPreview[] {
  const counts = new Map<string, number>()
  for (const raw of relPaths) {
    if (!raw.toLowerCase().endsWith('.md')) continue
    const clean = raw.replace(/\\/g, '/')
    const top = clean.includes('/') ? clean.split('/')[0] : '(root)'
    counts.set(top, (counts.get(top) || 0) + 1)
  }
  return [...counts.entries()]
    .map(([folder, fileCount]) => ({
      folder,
      fileCount,
      suggestedTarget: folder === '(root)' ? 'notes' : guessFolderTarget(folder),
    }))
    .sort((a, b) => a.folder.localeCompare(b.folder))
}
