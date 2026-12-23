import { Document, HeadingLevel, Packer, PageBreak, Paragraph, TextRun } from 'docx'
import JSZip from 'jszip'
import { getCategoryMeta, type LoreCard, type ManuscriptOrder, type ProjectMeta, type SceneDoc } from './types'

export interface CompileOptions {
  includeOutlines: boolean
  stripSecrets: boolean
  includeTitlePage: boolean
  sceneDivider: string
  numberChapters: boolean
}

function cleanProse(raw: string, stripSecrets: boolean): string {
  let text = raw
  if (stripSecrets) {
    text = text.replace(/:::secret[\s\S]*?:::/gi, '')
  } else {
    text = text.replace(/:::secret\s*\n?/gi, '\n[AUTHOR SECRET]\n').replace(/\n?:::/g, '')
  }
  // Convert [[Target|Alias]] -> Alias, [[Target]] -> Target
  text = text.replace(/\[\[([^|\]]+)\|([^\]]+)\]\]/g, '$2').replace(/\[\[([^\]]+)\]\]/g, '$1')
  // Convert {@bible/category/slug.md} -> readable title
  text = text.replace(/\{@([^}]+)\}/g, (_, p: string) => {
    const seg = p.split('/').pop() || p
    return seg
      .replace(/\.md$/, '')
      .replace(/-/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase())
  })
  return text.trim()
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

function orderedScenes(scenes: SceneDoc[], order: ManuscriptOrder, opts: CompileOptions): Array<{
  chapterTitle: string
  volumeTitle: string
  scenes: SceneDoc[]
}> {
  const byPath = new Map(scenes.map((s) => [s.path, s]))
  const out: Array<{ chapterTitle: string; volumeTitle: string; scenes: SceneDoc[] }> = []

  let chNum = 1
  for (const vol of order.volumes) {
    for (const ch of vol.chapters) {
      const chScenes = ch.scenes
        .map((p) => byPath.get(p))
        .filter((s): s is SceneDoc => Boolean(s))
        .filter((s) => opts.includeOutlines || s.frontmatter.status !== 'outline')
      if (chScenes.length > 0) {
        const label = opts.numberChapters ? `${chNum}. ${ch.title}` : ch.title
        out.push({ volumeTitle: vol.title, chapterTitle: label, scenes: chScenes })
        chNum++
      }
    }
  }
  // Include any ungrouped scenes
  const used = new Set(out.flatMap((c) => c.scenes.map((s) => s.path)))
  const extras = scenes.filter(
    (s) => !used.has(s.path) && (opts.includeOutlines || s.frontmatter.status !== 'outline'),
  )
  if (extras.length > 0) {
    out.push({ volumeTitle: 'Additional Scenes', chapterTitle: 'Ungrouped', scenes: extras })
  }
  return out
}

export function compileMarkdown(
  project: ProjectMeta,
  order: ManuscriptOrder,
  scenes: SceneDoc[],
  opts: CompileOptions,
): string {
  const chapters = orderedScenes(scenes, order, opts)
  const parts: string[] = []
  if (opts.includeTitlePage) {
    parts.push(`# ${project.title}`)
    if (project.subtitle) parts.push(`*${project.subtitle}*`)
    parts.push(`\nby **${project.author || 'Author'}**\n\n---\n`)
  }
  let currentVol = ''
  for (const ch of chapters) {
    if (ch.volumeTitle !== currentVol) {
      currentVol = ch.volumeTitle
      parts.push(`\n# ${currentVol}\n`)
    }
    parts.push(`\n## ${ch.chapterTitle}\n`)
    ch.scenes.forEach((sc, idx) => {
      if (idx > 0) parts.push(`\n${opts.sceneDivider}\n`)
      parts.push(cleanProse(sc.body, opts.stripSecrets))
    })
    parts.push('')
  }
  return parts.join('\n')
}

export async function compileDocx(
  project: ProjectMeta,
  order: ManuscriptOrder,
  scenes: SceneDoc[],
  opts: CompileOptions,
): Promise<Blob> {
  const chapters = orderedScenes(scenes, order, opts)
  const children: Paragraph[] = []

  if (opts.includeTitlePage) {
    children.push(
      new Paragraph({
        text: project.title,
        heading: HeadingLevel.TITLE,
        spacing: { before: 2400, after: 300 },
      }),
    )
    if (project.subtitle) {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: project.subtitle, italics: true, size: 28, font: 'Georgia' })],
          spacing: { after: 400 },
        }),
      )
    }
    children.push(
      new Paragraph({
        children: [new TextRun({ text: `By ${project.author || 'Author'}`, size: 24, font: 'Georgia' })],
        spacing: { after: 600 },
      }),
    )
    children.push(new Paragraph({ children: [new PageBreak()] }))
  }

  chapters.forEach((ch, cIdx) => {
    if (cIdx > 0) children.push(new Paragraph({ children: [new PageBreak()] }))
    children.push(
      new Paragraph({
        text: ch.chapterTitle,
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 480, after: 280 },
      }),
    )
    ch.scenes.forEach((sc, sIdx) => {
      if (sIdx > 0) {
        children.push(
          new Paragraph({
            children: [new TextRun({ text: opts.sceneDivider, font: 'Georgia', size: 24 })],
            spacing: { before: 240, after: 240 },
          }),
        )
      }
      const paras = cleanProse(sc.body, opts.stripSecrets).split(/\n\s*\n/)
      for (const p of paras) {
        const line = p.replace(/\n/g, ' ').trim()
        if (!line) continue
        children.push(
          new Paragraph({
            children: [new TextRun({ text: line, font: 'Georgia', size: 24 })],
            spacing: { line: 420, after: 160 },
          }),
        )
      }
    })
  })

  const doc = new Document({
    sections: [{ properties: {}, children }],
  })
  return Packer.toBlob(doc)
}

export async function compileEpub(
  project: ProjectMeta,
  order: ManuscriptOrder,
  scenes: SceneDoc[],
  opts: CompileOptions,
): Promise<Blob> {
  const chapters = orderedScenes(scenes, order, opts)
  const zip = new JSZip()
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' })

  zip.file(
    'META-INF/container.xml',
    `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`,
  )

  const css = `body{font-family:Georgia,serif;line-height:1.65;margin:1.5em;color:#1e1e1e}
h1{border-bottom:1px solid #dc4c2e;padding-bottom:.3em;margin-top:1.5em}
.divider{text-align:center;margin:1.8em 0;color:#888;letter-spacing:.4em}
p{margin:.6em 0;text-indent:1.2em}`
  zip.file('OEBPS/styles.css', css)

  const manifestItems: string[] = [
    `<item id="styles" href="styles.css" media-type="text/css"/>`,
    `<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>`,
  ]
  const spineItems: string[] = []
  const navLinks: string[] = []

  chapters.forEach((ch, idx) => {
    const id = `ch${idx + 1}`
    const href = `${id}.xhtml`
    manifestItems.push(`<item id="${id}" href="${href}" media-type="application/xhtml+xml"/>`)
    spineItems.push(`<itemref idref="${id}"/>`)
    navLinks.push(`<li><a href="${href}">${escapeXml(ch.chapterTitle)}</a></li>`)

    const bodyHtml = ch.scenes
      .map((sc) =>
        cleanProse(sc.body, opts.stripSecrets)
          .split(/\n\s*\n/)
          .map((p) => p.trim())
          .filter(Boolean)
          .map((p) => `<p>${escapeXml(p.replace(/\n/g, ' '))}</p>`)
          .join('\n'),
      )
      .join(`\n<p class="divider">${escapeXml(opts.sceneDivider)}</p>\n`)

    zip.file(
      `OEBPS/${href}`,
      `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml">
<head><title>${escapeXml(ch.chapterTitle)}</title><link rel="stylesheet" href="styles.css"/></head>
<body><h1>${escapeXml(ch.chapterTitle)}</h1>${bodyHtml}</body>
</html>`,
    )
  })

  zip.file(
    'OEBPS/nav.xhtml',
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head><title>Table of Contents</title><link rel="stylesheet" href="styles.css"/></head>
<body><nav epub:type="toc"><h1>Contents</h1><ol>${navLinks.join('')}</ol></nav></body>
</html>`,
  )

  const uid = `urn:uuid:cinnabar-${Date.now()}`
  zip.file(
    'OEBPS/content.opf',
    `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid">${uid}</dc:identifier>
    <dc:title>${escapeXml(project.title)}</dc:title>
    <dc:creator>${escapeXml(project.author || 'Author')}</dc:creator>
    <dc:language>en</dc:language>
    <meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')}</meta>
  </metadata>
  <manifest>${manifestItems.join('\n')}</manifest>
  <spine>${spineItems.join('\n')}</spine>
</package>`,
  )

  return zip.generateAsync({ type: 'blob', mimeType: 'application/epub+zip' })
}

export function compilePrintHtml(
  project: ProjectMeta,
  order: ManuscriptOrder,
  scenes: SceneDoc[],
  opts: CompileOptions,
): string {
  const chapters = orderedScenes(scenes, order, opts)
  const body = chapters
    .map(
      (ch) => `<section class="chapter">
<h2>${escapeXml(ch.chapterTitle)}</h2>
${ch.scenes
  .map((sc) =>
    cleanProse(sc.body, opts.stripSecrets)
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => `<p>${escapeXml(p.replace(/\n/g, ' '))}</p>`)
      .join('\n'),
  )
  .join(`\n<div class="divider">${escapeXml(opts.sceneDivider)}</div>\n`)}
</section>`,
    )
    .join('\n')

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>${escapeXml(project.title)}</title>
<style>
  body { font-family: Georgia, serif; max-width: 68ch; margin: 3rem auto; color: #1e1a16; line-height: 1.7; padding: 0 1.5rem; }
  .title-page { text-align: center; padding: 6rem 0; page-break-after: always; }
  .title-page h1 { font-size: 2.6rem; margin-bottom: .4rem; color: #1e1a16; }
  .title-page .accent { width: 64px; height: 3px; background: #dc4c2e; margin: 1.5rem auto; }
  section.chapter { page-break-before: always; margin-top: 3rem; }
  h2 { border-bottom: 1px solid #d8c29a; padding-bottom: .4rem; color: #1e1a16; }
  p { margin: .8rem 0; }
  .divider { text-align: center; color: #9a8878; margin: 2rem 0; letter-spacing: .5em; }
  @media print { body { margin: 0; } }
</style>
</head>
<body>
${
  opts.includeTitlePage
    ? `<div class="title-page"><h1>${escapeXml(project.title)}</h1>${
        project.subtitle ? `<p><em>${escapeXml(project.subtitle)}</em></p>` : ''
      }<div class="accent"></div><p>${escapeXml(project.author || 'Author')}</p></div>`
    : ''
}
${body}
</body>
</html>`
}

export function compileLoreWikiHtml(
  project: ProjectMeta,
  cards: LoreCard[],
  stripSecrets: boolean,
): string {
  const cardsJson = JSON.stringify(
    cards.map((c) => ({
      name: c.frontmatter.name || c.frontmatter.id,
      category: getCategoryMeta(c.category).label,
      color: getCategoryMeta(c.category).color,
      role: c.frontmatter.role || '',
      infobox: c.frontmatter.infobox || {},
      body: cleanProse(c.body, stripSecrets),
      secrets: stripSecrets ? [] : c.frontmatter.secrets || [],
    })),
  )

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>${escapeXml(project.title)} — World Bible Wiki</title>
<style>
  body { margin: 0; background: #0d0d0f; color: #e8e8ea; font-family: system-ui, sans-serif; display: flex; min-height: 100vh; }
  aside { width: 260px; background: #161619; border-right: 1px solid #2a2a2f; padding: 1rem; overflow-y: auto; }
  main { flex: 1; padding: 2.5rem; max-width: 820px; }
  input { width: 100%; box-sizing: border-box; background: #0d0d0f; border: 1px solid #2a2a2f; color: #e8e8ea; padding: .5rem .7rem; border-radius: 6px; margin-bottom: 1rem; }
  .item { padding: .45rem .6rem; border-radius: 5px; cursor: pointer; font-size: 13px; margin-bottom: 2px; color: #9a9aa2; }
  .item:hover, .item.active { background: #1e1e22; color: #e8e8ea; }
  .badge { font-size: 10px; text-transform: uppercase; letter-spacing: .08em; color: #dc4c2e; font-weight: 700; }
  .infobox { background: #161619; border: 1px solid #2a2a2f; border-radius: 8px; padding: 1rem; margin: 1.5rem 0; display: grid; grid-template-columns: 140px 1fr; gap: .5rem 1rem; font-size: 13px; }
  .infobox dt { color: #9a9aa2; } .infobox dd { margin: 0; }
  .secret { border-left: 3px solid #dc4c2e; background: rgba(220,76,46,.08); padding: .75rem 1rem; margin-top: 1.5rem; font-size: 13px; }
</style>
</head>
<body>
<aside>
  <h3 style="margin:.2rem 0 1rem;color:#dc4c2e;">${escapeXml(project.title)}</h3>
  <input id="q" placeholder="Search lore..."/>
  <div id="list"></div>
</aside>
<main id="article"></main>
<script>
const CARDS = ${cardsJson};
let active = 0;
function renderList() {
  const q = document.getElementById('q').value.toLowerCase();
  const list = document.getElementById('list');
  list.innerHTML = '';
  CARDS.forEach((c, i) => {
    if (q && !(c.name + ' ' + c.category + ' ' + c.body).toLowerCase().includes(q)) return;
    const el = document.createElement('div');
    el.className = 'item' + (i === active ? ' active' : '');
    el.innerHTML = '<div style="font-weight:600">' + c.name + '</div><div style="font-size:11px;opacity:.65">' + c.category + '</div>';
    el.onclick = () => { active = i; renderList(); renderArticle(); };
    list.appendChild(el);
  });
}
function renderArticle() {
  const c = CARDS[active];
  if (!c) return;
  const info = Object.entries(c.infobox).map(([k,v]) => '<dt>'+k+'</dt><dd>'+v+'</dd>').join('');
  const secs = c.secrets.map(s => '<div class="secret"><strong>Author Secret:</strong> '+s+'</div>').join('');
  document.getElementById('article').innerHTML =
    '<div class="badge">'+c.category+'</div>' +
    '<h1 style="margin:.3rem 0">'+c.name+'</h1>' +
    '<p style="color:#9a9aa2;margin-top:0">'+c.role+'</p>' +
    (info ? '<dl class="infobox">'+info+'</dl>' : '') +
    '<div style="white-space:pre-wrap;line-height:1.75;font-family:Georgia,serif">'+c.body+'</div>' +
    secs;
}
document.getElementById('q').oninput = renderList;
renderList(); renderArticle();
</script>
</body>
</html>`
}
