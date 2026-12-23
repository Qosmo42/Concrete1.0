import { BookOpen, FileCode2, FileText, GitCommitHorizontal, Globe, Printer, Archive, Sparkles } from 'lucide-react'
import React, { useEffect, useState } from 'react'
import {
  compileDocx,
  compileEpub,
  compileLoreWikiHtml,
  compileMarkdown,
  compilePrintHtml,
  type CompileOptions,
} from '../lib/exportCompiler'
import { compileKdpHtml, compileRoyalRoadHtml, createVaultBackupZip, KDP_TRIMS, type KdpTrim } from '../lib/v2/exports'
import { buildGlossaryAppendix, compileAudiobookScript, compileFountainScript } from '../lib/v318/scriptExport'
import { buildImportPreview, type ImportMappingPreview } from '../lib/v318/obsidianImporter'
import { saveExportBlob, vaultIO, type GitStatusInfo } from '../lib/storage'
import { useVaultStore } from '../store/useVaultStore'

export const ExportView: React.FC = () => {
  const project = useVaultStore((s) => s.project)
  const order = useVaultStore((s) => s.order)
  const scenes = useVaultStore((s) => s.scenes)
  const loreCards = useVaultStore((s) => s.loreCards)

  const [opts, setOpts] = useState<CompileOptions>({
    includeOutlines: true,
    stripSecrets: true,
    includeTitlePage: true,
    sceneDivider: '* * *',
    numberChapters: true,
  })
  const [statusMsg, setStatusMsg] = useState('')
  const [gitInfo, setGitInfo] = useState<GitStatusInfo | null>(null)
  const [commitMsg, setCommitMsg] = useState('Draft backup checkpoint')
  const [kdpTrim, setKdpTrim] = useState<KdpTrim>('5.5x8.5')
  const [importPreview, setImportPreview] = useState<ImportMappingPreview[]>([])

  useEffect(() => {
    void vaultIO.gitStatus().then(setGitInfo).catch(() => {})
  }, [])

  if (!project) return null

  const slug = project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'manuscript'

  const runExport = async (kind: 'md' | 'docx' | 'epub' | 'html' | 'wiki' | 'kdp' | 'royalroad' | 'audiobook' | 'fountain' | 'backup') => {
    setStatusMsg(`Compiling ${kind.toUpperCase()}…`)
    try {
      if (kind === 'md') {
        const md = compileMarkdown(project, order, scenes, opts) + buildGlossaryAppendix(loreCards)
        await saveExportBlob(`${slug}.md`, md, 'text/markdown;charset=utf-8')
      } else if (kind === 'docx') {
        const blob = await compileDocx(project, order, scenes, opts)
        await saveExportBlob(
          `${slug}.docx`,
          blob,
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        )
      } else if (kind === 'epub') {
        const blob = await compileEpub(project, order, scenes, opts)
        await saveExportBlob(`${slug}.epub`, blob, 'application/epub+zip')
      } else if (kind === 'html') {
        const html = compilePrintHtml(project, order, scenes, opts)
        await saveExportBlob(`${slug}-print.html`, html, 'text/html;charset=utf-8')
      } else if (kind === 'kdp') {
        const html = compileKdpHtml(project, order, scenes, kdpTrim, opts.sceneDivider)
        await saveExportBlob(`${slug}-kdp-${kdpTrim}.html`, html, 'text/html;charset=utf-8')
      } else if (kind === 'royalroad') {
        const targetScene = scenes[0]
        if (!targetScene) throw new Error('No scenes to export')
        const html = compileRoyalRoadHtml(targetScene, '', '', opts.sceneDivider)
        await saveExportBlob(`${slug}-royalroad.html`, html, 'text/html;charset=utf-8')
      } else if (kind === 'audiobook') {
        const script = compileAudiobookScript(project, order, scenes, loreCards, 150)
        await saveExportBlob(`${slug}-audiobook-script.md`, script, 'text/markdown;charset=utf-8')
      } else if (kind === 'fountain') {
        const fountain = compileFountainScript(project, order, scenes, loreCards)
        await saveExportBlob(`${slug}.fountain`, fountain, 'text/plain;charset=utf-8')
      } else if (kind === 'backup') {
        const files = [
          { path: 'project.json', content: JSON.stringify(project, null, 2) },
          { path: 'manuscript/_order.json', content: JSON.stringify(order, null, 2) },
          ...scenes.map((s) => ({ path: s.path, content: s.raw })),
          ...loreCards.map((c) => ({ path: c.path, content: c.raw })),
        ]
        const zip = await createVaultBackupZip(files)
        await saveExportBlob(`${slug}.cinnabar-backup.zip`, zip, 'application/zip')
      } else {
        const wiki = compileLoreWikiHtml(project, loreCards, opts.stripSecrets)
        await saveExportBlob(`${slug}-lore-wiki.html`, wiki, 'text/html;charset=utf-8')
      }
      setStatusMsg(`Exported ${kind.toUpperCase()} successfully!`)
    } catch (err) {
      setStatusMsg(`Export error: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  return (
    <div style={{ height: '100%', overflowY: 'auto', padding: '1.75rem 2.25rem' }}>
      <div style={{ maxWidth: 880, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
        <div>
          <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--color-cinnabar)' }}>
            Publishing Compiler
          </div>
          <h1 style={{ margin: '0.2rem 0 0', fontSize: 24 }}>Compile Manuscript, Wiki &amp; Local Git</h1>
        </div>

        {/* Options */}
        <section style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '1rem', display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'center' }}>
          <label style={{ fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 6 }}>
            <input type="checkbox" checked={opts.includeTitlePage} onChange={(e) => setOpts({ ...opts, includeTitlePage: e.target.checked })} /> Title Page
          </label>
          <label style={{ fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 6 }}>
            <input type="checkbox" checked={opts.includeOutlines} onChange={(e) => setOpts({ ...opts, includeOutlines: e.target.checked })} /> Include Outline Scenes
          </label>
          <label style={{ fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 6 }}>
            <input type="checkbox" checked={opts.stripSecrets} onChange={(e) => setOpts({ ...opts, stripSecrets: e.target.checked })} /> Redact Author Secrets
          </label>
          <label style={{ fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 6 }}>
            <input type="checkbox" checked={opts.numberChapters} onChange={(e) => setOpts({ ...opts, numberChapters: e.target.checked })} /> Number Chapters
          </label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
            Divider:
            <input className="cinnabar-input" style={{ width: 80, fontSize: 12 }} value={opts.sceneDivider} onChange={(e) => setOpts({ ...opts, sceneDivider: e.target.value })} />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
            KDP Trim:
            <select className="cinnabar-select" style={{ fontSize: 11.5 }} value={kdpTrim} onChange={(e) => setKdpTrim(e.target.value as KdpTrim)}>
              {(Object.keys(KDP_TRIMS) as KdpTrim[]).map((k) => <option key={k} value={k}>{KDP_TRIMS[k].label}</option>)}
            </select>
          </div>
        </section>

        {/* Export Format Cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.9rem' }}>
          {([
            { id: 'md', title: 'Markdown (.md)', desc: 'Single clean manuscript file', icon: <FileCode2 size={18} color="var(--color-cinnabar)" /> },
            { id: 'docx', title: 'Word (.docx)', desc: 'Standard 12pt serif manuscript', icon: <FileText size={18} color="var(--color-cinnabar)" /> },
            { id: 'epub', title: 'eBook (.epub 3.0)', desc: 'Packaged eBook with TOC', icon: <BookOpen size={18} color="var(--color-cinnabar)" /> },
            { id: 'html', title: 'Print HTML / PDF', desc: 'Print-ready book layout', icon: <Printer size={18} color="var(--color-cinnabar)" /> },
            { id: 'wiki', title: 'Lore Wiki (.html)', desc: 'Offline searchable world bible', icon: <Globe size={18} color="var(--color-cinnabar)" /> },
            { id: 'kdp', title: `KDP Print (${kdpTrim})`, desc: 'Mirror margins & drop caps', icon: <BookOpen size={18} color="var(--color-gold)" /> },
            { id: 'royalroad', title: 'Royal Road HTML', desc: 'Web serial spoilers & dividers', icon: <Sparkles size={18} color="var(--color-amber)" /> },
            { id: 'audiobook', title: 'Audiobook Script', desc: 'Narrator cues, pauses & WPM', icon: <FileText size={18} color="var(--color-gold)" /> },
            { id: 'fountain', title: 'Donghua / Fountain', desc: 'Screenplay beat sheet (.fountain)', icon: <FileCode2 size={18} color="var(--color-cinnabar)" /> },
            { id: 'backup', title: 'Vault Backup (.zip)', desc: 'Timestamped full archive', icon: <Archive size={18} color="var(--color-jade)" /> },
          ] as const).map((card) => (
            <button
              key={card.id}
              type="button"
              onClick={() => void runExport(card.id)}
              style={{
                background: 'var(--color-surface)',
                border: '1px solid var(--color-border)',
                borderRadius: 10,
                padding: '1.1rem',
                textAlign: 'left',
                cursor: 'pointer',
                color: 'var(--color-ink)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              {card.icon}
              <strong style={{ fontSize: 14 }}>{card.title}</strong>
              <span style={{ fontSize: 11.5, color: 'var(--color-ink-muted)' }}>{card.desc}</span>
            </button>
          ))}
        </div>

        {statusMsg && (
          <div style={{ fontSize: 12.5, color: statusMsg.startsWith('Export error') ? 'var(--color-crimson)' : 'var(--color-jade)', fontWeight: 600 }}>
            {statusMsg}
          </div>
        )}

        {/* Obsidian / Markdown Folder Importer Preview */}
        <section style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '1rem', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: 13.5 }}>Obsidian / Plain Markdown Vault Importer (Dry-Run Preview)</strong>
            <label className="btn-ghost" style={{ cursor: 'pointer', fontSize: 11 }}>
              Select Folder…
              <input
                type="file"
                multiple
                style={{ display: 'none' }}
                onChange={(e) => {
                  const files = Array.from(e.target.files || [])
                  const rels = files.map((f) => (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name)
                  setImportPreview(buildImportPreview(rels))
                  setStatusMsg(`Scanned ${files.length} file(s) — dry-run preview ready (source untouched).`)
                }}
              />
            </label>
          </div>
          {importPreview.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, fontSize: 11.5 }}>
              {importPreview.map((row) => (
                <div key={row.folder} style={{ padding: '0.45rem 0.65rem', background: 'var(--color-background)', border: '1px solid var(--color-border)', borderRadius: 6 }}>
                  <strong>{row.folder}</strong> ({row.fileCount}) → <span style={{ color: 'var(--color-cinnabar)' }}>{row.suggestedTarget}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Local Git Helper */}
        <section style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <GitCommitHorizontal size={16} color="var(--color-cinnabar)" />
            <strong style={{ fontSize: 13.5 }}>Local Git Backup Helper</strong>
          </div>
          <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--color-ink-muted)' }}>
            {gitInfo ? `${gitInfo.summary}${gitInfo.branch ? ` (branch: ${gitInfo.branch})` : ''}` : 'Checking local Git status…'}
          </p>
          {gitInfo?.git_available && !gitInfo.is_repo && (
            <button
              type="button"
              className="btn-cinnabar"
              onClick={async () => {
                setStatusMsg(await vaultIO.gitInit())
                setGitInfo(await vaultIO.gitStatus())
              }}
            >
              Initialize Local Git Repo
            </button>
          )}
          {gitInfo?.git_available && gitInfo.is_repo && (
            <div style={{ display: 'flex', gap: 8 }}>
              <input className="cinnabar-input" style={{ flex: 1 }} value={commitMsg} onChange={(e) => setCommitMsg(e.target.value)} />
              <button
                type="button"
                className="btn-cinnabar"
                onClick={async () => {
                  setStatusMsg(await vaultIO.gitCommitBackup(commitMsg))
                  setGitInfo(await vaultIO.gitStatus())
                }}
              >
                Create Backup Commit
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
