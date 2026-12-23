import JSZip from 'jszip'
import type { ManuscriptOrder, ProjectMeta, SceneDoc } from '../types'

export type KdpTrim = '5x8' | '5.5x8.5' | '6x9'

export const KDP_TRIMS: Record<KdpTrim, { label: string; width: string; height: string; margin: string }> = {
  '5x8': { label: '5" × 8" (Digest)', width: '5in', height: '8in', margin: '0.625in 0.5in 0.625in 0.75in' },
  '5.5x8.5': { label: '5.5" × 8.5" (Trade)', width: '5.5in', height: '8.5in', margin: '0.65in 0.55in 0.65in 0.8in' },
  '6x9': { label: '6" × 9" (Royal)', width: '6in', height: '9in', margin: '0.75in 0.625in 0.75in 0.875in' },
}

function stripEditorial(raw: string): string {
  return raw
    .replace(/:::secret[\s\S]*?:::/gi, '')
    .replace(/\[\[([^|\]]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\{@([^}]+)\}/g, (_, p: string) => (p.split('/').pop() || p).replace(/\.md$/, '').replace(/-/g, ' '))
    .trim()
}

export function compileKdpHtml(
  project: ProjectMeta,
  order: ManuscriptOrder,
  scenes: SceneDoc[],
  trim: KdpTrim,
  divider = '❖',
): string {
  const cfg = KDP_TRIMS[trim]
  const byPath = new Map(scenes.map((s) => [s.path, s]))
  const chapters = order.volumes.flatMap((v) =>
    v.chapters.map((c) => ({
      title: c.title,
      scenes: c.scenes.map((p) => byPath.get(p)).filter((s): s is SceneDoc => Boolean(s)),
    })),
  )

  const body = chapters
    .map((ch) => {
      const html = ch.scenes
        .map((sc) =>
          stripEditorial(sc.body)
            .split(/\n\s*\n/)
            .map((p) => p.trim())
            .filter(Boolean)
            .map((p, i) => `<p${i === 0 ? ' class="first"' : ''}>${p.replace(/\n/g, ' ')}</p>`)
            .join('\n'),
        )
        .join(`<div class="div">${divider}</div>`)
      return `<section class="chapter"><h2>${ch.title}</h2>${html}</section>`
    })
    .join('\n')

  return `<!doctype html><html><head><meta charset="utf-8"/><title>${project.title} (${cfg.label})</title>
<style>
  @page { size: ${cfg.width} ${cfg.height}; margin: ${cfg.margin}; }
  body { font-family: Georgia, serif; font-size: 10.5pt; line-height: 1.48; color: #111; }
  .title { text-align: center; padding-top: 38%; page-break-after: always; }
  section.chapter { page-break-before: always; }
  h2 { text-align: center; margin: 1.5in 0 0.5in; font-size: 15pt; letter-spacing: .04em; }
  p { margin: 0; text-indent: 0.25in; text-align: justify; }
  p.first { text-indent: 0; }
  p.first::first-letter { float: left; font-size: 2.8em; line-height: 0.82; padding-right: 4px; font-weight: bold; }
  .div { text-align: center; margin: 1.1em 0; letter-spacing: .3em; }
</style></head><body><div class="title"><h1>${project.title}</h1><p>${project.author}</p></div>${body}</body></html>`
}

export function compileRoyalRoadHtml(scene: SceneDoc, topNote = '', bottomNote = '', divider = '* * *'): string {
  const withSpoilers = scene.body
    .replace(/:::secret\s*([\s\S]*?):::/gi, '<details><summary>Spoiler</summary><p>$1</p></details>')
    .replace(/\[\[([^|\]]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\{@([^}]+)\}/g, (_, p: string) => (p.split('/').pop() || p).replace(/\.md$/, '').replace(/-/g, ' '))

  const paras = withSpoilers
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => (p === '***' || p === '---' ? `<p style="text-align:center">${divider}</p>` : p.startsWith('<details') ? p : `<p>${p.replace(/\n/g, '<br/>')}</p>`))
    .join('\n')

  const top = topNote.trim() ? `<div class="author-note"><strong>Author's Note:</strong> ${topNote.trim()}</div>\n` : ''
  const bot = bottomNote.trim() ? `\n<div class="author-note"><strong>Author's Note:</strong> ${bottomNote.trim()}</div>` : ''
  return `${top}${paras}${bot}`
}

export async function createVaultBackupZip(files: Array<{ path: string; content: string }>): Promise<Blob> {
  const zip = new JSZip()
  for (const f of files) {
    zip.file(f.path, f.content)
  }
  zip.file(
    'backup-manifest.json',
    JSON.stringify({ createdAt: new Date().toISOString(), fileCount: files.length, app: 'Cinnabar Studio v2.0.0' }, null, 2),
  )
  return zip.generateAsync({ type: 'blob' })
}
