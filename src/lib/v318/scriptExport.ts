import { estimateAudiobookMinutes, formatDuration } from '../v3/workspaces'
import type { LoreCard, ManuscriptOrder, ProjectMeta, SceneDoc } from '../types'

function stripAllNotes(raw: string): string {
  return raw
    .replace(/%%[\s\S]*?%%/g, '')
    .replace(/:::secret[\s\S]*?:::/gi, '')
    .replace(/\[\[([^|\]]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\{@([^}]+)\}/g, (_, p: string) => (p.split('/').pop() || p).replace(/\.md$/, '').replace(/-/g, ' '))
    .trim()
}

export function buildGlossaryAppendix(loreCards: LoreCard[]): string {
  const terms = loreCards
    .filter((c) => c.category === 'languages' || Boolean(c.frontmatter.definition))
    .sort((a, b) => a.frontmatter.name.localeCompare(b.frontmatter.name))
  if (terms.length === 0) return ''
  const rows = terms.map((t) => {
    const def = t.frontmatter.definition || t.body.split('\n')[0] || ''
    return `- **${t.frontmatter.name}**: ${def.trim()}`
  })
  return `\n\n## Glossary\n\n${rows.join('\n')}\n`
}

export function compileAudiobookScript(
  project: ProjectMeta,
  order: ManuscriptOrder,
  scenes: SceneDoc[],
  loreCards: LoreCard[],
  wpm = 150,
): string {
  const byPath = new Map(scenes.map((s) => [s.path, s]))
  const out: string[] = [
    `# ${project.title} — Audiobook Narrator Script`,
    `Narrator pace: ${wpm} WPM`,
    '',
  ]

  const pronGuide = loreCards
    .filter((c) => c.frontmatter.infobox?.Pronunciation)
    .map((c) => `- ${c.frontmatter.name}: ${c.frontmatter.infobox!.Pronunciation}`)
  if (pronGuide.length > 0) {
    out.push('## Pronunciation Guide', ...pronGuide, '')
  }

  for (const vol of order.volumes) {
    for (const ch of vol.chapters) {
      const chScenes = ch.scenes.map((p) => byPath.get(p)).filter((s): s is SceneDoc => Boolean(s))
      const chWords = chScenes.reduce((s, sc) => s + sc.wordCount, 0)
      out.push(`## ${ch.title} (~${formatDuration(estimateAudiobookMinutes(chWords, wpm))} @ ${wpm} WPM)`, '')
      chScenes.forEach((sc, idx) => {
        if (idx > 0) out.push('[PAUSE 1.5s]', '')
        const povCard = loreCards.find((c) => c.path === sc.frontmatter.pov)
        const cue = povCard ? `[POV: ${povCard.frontmatter.name.toUpperCase()}]` : '[NARRATOR]'
        out.push(cue)
        out.push(stripAllNotes(sc.body).replace(/\n\s*\n/g, '\n\n[BEAT]\n\n'))
        out.push('')
      })
    }
  }

  const glossary = buildGlossaryAppendix(loreCards)
  if (glossary) out.push(glossary)
  return out.join('\n')
}

export function compileFountainScript(
  project: ProjectMeta,
  order: ManuscriptOrder,
  scenes: SceneDoc[],
  loreCards: LoreCard[],
): string {
  const byPath = new Map(scenes.map((s) => [s.path, s]))
  const lines: string[] = [
    `Title: ${project.title}`,
    `Author: ${project.author || 'Author'}`,
    `Draft date: ${new Date().toISOString().slice(0, 10)}`,
    '',
  ]

  for (const vol of order.volumes) {
    lines.push(`# ${vol.title}`, '')
    for (const ch of vol.chapters) {
      lines.push(`## ${ch.title}`, '')
      for (const sp of ch.scenes) {
        const sc = byPath.get(sp)
        if (!sc) continue
        const loc = loreCards.find((c) => c.path === sc.frontmatter.location)?.frontmatter.name || 'UNKNOWN LOCATION'
        lines.push(`INT./EXT. ${loc.toUpperCase()} - DAY`)
        lines.push('')
        if (sc.frontmatter.hook) lines.push(`> HOOK: ${sc.frontmatter.hook}`)
        if (sc.frontmatter.goal || sc.frontmatter.conflict) {
          lines.push(`[[BEAT: Goal=${sc.frontmatter.goal || '-'} | Conflict=${sc.frontmatter.conflict || '-'} | Outcome=${sc.frontmatter.outcome || '-'}]]`)
        }
        lines.push('')
        lines.push(stripAllNotes(sc.body))
        lines.push('')
      }
    }
  }
  return lines.join('\n')
}
