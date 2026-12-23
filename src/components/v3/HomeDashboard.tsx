import { BookOpen, Copy, FolderOpen, Plus, RotateCcw, Sparkles } from 'lucide-react'
import React, { useEffect, useState } from 'react'
import { getRecentVaults, isTauriRuntime, pickVaultFolder } from '../../lib/storage'
import { THEME_PRESETS } from '../../lib/theme'
import { GENRE_PRESETS, PROJECT_FORMATS, type ProjectFormatMode } from '../../lib/v3/workspaces'
import { GenreSelector } from '../ui/GenreSelector'
import { studioDialog } from '../ui/useStudioDialog'
import { useVaultStore } from '../../store/useVaultStore'
import { useOnboarding } from '../onboarding/useOnboarding'

interface AppDataPaths {
  activeVault: string | null
  appDataDir: string
  appConfigDir: string
  localDataDir: string
  demoSandboxDir: string
}

interface HomeDashboardProps {
  onEnterStudio: () => void
}

const TEMPLATES = [
  { id: 'blank', name: 'Blank Novel', genre: 'General Fiction', mode: 'manuscript' as ProjectFormatMode, desc: 'Clean slate with Volume I & Chapter 1.' },
  { id: 'serial', name: 'Web Serial / Light Novel', genre: 'Light Novel / Web Serial', mode: 'chapter-release' as ProjectFormatMode, desc: 'Episode release cadence with author notes.' },
  { id: 'xianxia', name: 'Xianxia / Progression Epic', genre: 'Xianxia / Cultivation', mode: 'hybrid' as ProjectFormatMode, desc: 'Cultivation realm ladder, sects & artifacts.' },
  { id: 'short', name: 'Short Story Collection', genre: 'General Fiction', mode: 'manuscript' as ProjectFormatMode, desc: 'Multiple standalone stories in one vault.' },
  { id: 'script', name: 'Audiobook / Script', genre: 'Audio Drama / Script', mode: 'manuscript' as ProjectFormatMode, desc: 'Timing estimates at 150 WPM for narrators & voice scripts.' },
]

export const HomeDashboard: React.FC<HomeDashboardProps> = ({ onEnterStudio }) => {
  const openVault = useVaultStore((s) => s.openVault)
  const createDemoVault = useVaultStore((s) => s.createDemoVault)
  const updateProjectMeta = useVaultStore((s) => s.updateProjectMeta)
  const theme = useVaultStore((s) => s.theme)
  const setTheme = useVaultStore((s) => s.setTheme)
  const runtimeMode = useVaultStore((s) => s.runtimeMode)
  const startTour = useOnboarding((s) => s.startTour)
  const project = useVaultStore((s) => s.project)
  const vaultPath = useVaultStore((s) => s.vaultPath)

  const [section, setSection] = useState<'home' | 'new' | 'templates' | 'settings'>('home')
  const [settingsTab, setSettingsTab] = useState<'themes' | 'startup' | 'editor' | 'backups' | 'credits'>('themes')
  const [appPaths, setAppPaths] = useState<AppDataPaths | null>(null)

  useEffect(() => {
    if (section !== 'settings' || settingsTab !== 'backups') return
    if (isTauriRuntime()) {
      void import('@tauri-apps/api/core')
        .then(({ invoke }) => invoke<AppDataPaths>('get_app_paths'))
        .then((res) => setAppPaths(res))
        .catch(() => setAppPaths(null))
    } else {
      setAppPaths({
        activeVault: vaultPath || '(Browser Sandbox — IndexedDB)',
        appDataDir: '%APPDATA%\\com.cinnabar.studio',
        appConfigDir: '%APPDATA%\\com.cinnabar.studio',
        localDataDir: '%LOCALAPPDATA%\\com.cinnabar.studio',
        demoSandboxDir: '%LOCALAPPDATA%\\com.cinnabar.studio\\demo-sandbox',
      })
    }
  }, [section, settingsTab, vaultPath])

  const copyPath = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      studioDialog.notify('Copied path', `${label}: ${value}`, 'success')
    } catch {
      studioDialog.notify('Copy failed', value, 'warning')
    }
  }

  const openFolder = async (value: string) => {
    if (!isTauriRuntime()) {
      studioDialog.notify('Desktop only', 'Open Folder requires the installed desktop app.', 'info')
      return
    }
    try {
      const { invoke } = await import('@tauri-apps/api/core')
      await invoke('open_path_in_explorer', { path: value })
    } catch (e) {
      studioDialog.notify('Could not open folder', String(e), 'error')
    }
  }

  const handleFactoryReset = async () => {
    const ok = await studioDialog.confirm(
      'Factory Reset App Data',
      'Clear Cinnabar Studio app settings, recent project list, cache, and demo sandbox data? Your actual novel folders on disk will NOT be deleted.',
      { confirmText: 'Reset App Data', destructive: true },
    )
    if (!ok) return
    try {
      if (isTauriRuntime()) {
        const { invoke } = await import('@tauri-apps/api/core')
        await invoke('factory_reset_app_data')
      }
      window.localStorage.clear()
      studioDialog.notify('App data reset', 'Preferences, recents, and cache cleared. Reloading…', 'success')
      setTimeout(() => window.location.reload(), 650)
    } catch (e) {
      studioDialog.notify('Reset failed', String(e), 'error')
    }
  }
  const [startupMode, setStartupMode] = useState<'home' | 'last'>(() =>
    typeof window !== 'undefined' && window.localStorage.getItem('cinnabar:startupBehavior') === 'last' ? 'last' : 'home',
  )
  const [title, setTitle] = useState('Untitled Novel')
  const [author, setAuthor] = useState('Author')
  const [genre, setGenre] = useState(GENRE_PRESETS[0])
  const [customGenre, setCustomGenre] = useState('')
  const [formatMode, setFormatMode] = useState<ProjectFormatMode>('hybrid')
  const recents = getRecentVaults()

  const handleOpenExisting = async () => {
    const picked = await pickVaultFolder()
    if (!picked) return
    await openVault(picked, false)
    onEnterStudio()
  }

  const handleLaunchDemo = async () => {
    await createDemoVault()
    onEnterStudio()
    startTour()
  }

  const handleCreateNew = async () => {
    const finalGenre = genre === 'Other (Custom...)' ? customGenre.trim() || 'Custom' : genre
    if (runtimeMode === 'tauri') {
      const picked = await pickVaultFolder()
      if (!picked) return
      await openVault(picked, true)
    } else {
      await createDemoVault()
    }
    await updateProjectMeta({
      title: title.trim() || 'Untitled Novel',
      author: author.trim() || 'Author',
      genre: finalGenre,
    })
    onEnterStudio()
  }

  return (
    <div style={{ flex: 1, display: 'flex', minHeight: 0, background: 'var(--color-background)' }}>
      {/* Left Rail */}
      <aside style={{ width: 220, background: 'var(--color-surface)', borderRight: '1px solid var(--color-border)', padding: '1rem 0.75rem', display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: '0.1em', color: 'var(--color-cinnabar)', padding: '0 0.5rem 0.6rem' }}>
          HOME STUDIO
        </div>
        {([
          { id: 'home', label: 'Home' },
          { id: 'new', label: 'New Project' },
          { id: 'templates', label: 'Templates' },
          { id: 'settings', label: 'Themes & Settings' },
        ] as const).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSection(item.id)}
            style={{
              textAlign: 'left',
              padding: '0.5rem 0.7rem',
              borderRadius: 6,
              border: 'none',
              cursor: 'pointer',
              fontSize: 13,
              background: section === item.id ? 'rgba(220,76,46,0.16)' : 'transparent',
              color: section === item.id ? 'var(--color-cinnabar)' : 'var(--color-ink-muted)',
              fontWeight: section === item.id ? 600 : 400,
            }}
          >
            {item.label}
          </button>
        ))}
        <div style={{ marginTop: 'auto', paddingTop: 10, borderTop: '1px solid var(--color-border)' }}>
          <button type="button" className="btn-ghost" style={{ width: '100%', justifyContent: 'center', fontSize: 11.5 }} onClick={onEnterStudio}>
            Resume: {project?.title || 'Active Vault'} →
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '2rem 2.5rem' }}>
        <div style={{ maxWidth: 960, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {section === 'home' && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <img src="/cinnabar-mark.png" alt="Cinnabar Studio" width={42} height={42} style={{ width: 42, height: 42, objectFit: 'contain', flexShrink: 0 }} />
                <div>
                  <h1 style={{ margin: 0, fontSize: 30, fontFamily: 'var(--font-serif)' }}>Welcome to Cinnabar Studio</h1>
                  <p style={{ margin: '0.3rem 0 0', fontSize: 13.5, color: 'var(--color-ink-muted)' }}>
                    Local-first, offline-first writing &amp; worldbuilding. Zero cloud, zero telemetry, zero AI.
                  </p>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.9rem' }}>
                <button type="button" onClick={() => setSection('new')} className="btn-cinnabar" style={{ padding: '1rem', borderRadius: 10, justifyContent: 'center', fontSize: 13.5 }}>
                  <Plus size={16} /> New Project
                </button>
                <button type="button" onClick={() => void handleOpenExisting()} className="btn-ghost" style={{ padding: '1rem', borderRadius: 10, justifyContent: 'center', fontSize: 13.5 }}>
                  <FolderOpen size={16} /> Open Folder
                </button>
                <button type="button" onClick={() => void handleLaunchDemo()} className="btn-ghost" style={{ padding: '1rem', borderRadius: 10, justifyContent: 'center', fontSize: 13.5, borderColor: 'var(--color-cinnabar)' }}>
                  <Sparkles size={16} color="var(--color-cinnabar)" /> Launch Guided Demo
                </button>
              </div>

              <section>
                <h3 style={{ margin: '0 0 0.75rem', fontSize: 13, textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--color-ink-muted)' }}>
                  Recent Projects
                </h3>
                {recents.length === 0 ? (
                  <p style={{ fontSize: 13, color: 'var(--color-ink-muted)' }}>No recent projects yet. Launch the Guided Demo or create a new novel.</p>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.9rem' }}>
                    {recents.map((p) => (
                      <div
                        key={p}
                        onClick={() => {
                          void openVault(p, false).then(onEnterStudio)
                        }}
                        style={{
                          background: 'var(--color-surface)',
                          border: '1px solid var(--color-border)',
                          borderRadius: 10,
                          padding: '1rem',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <BookOpen size={16} color="var(--color-cinnabar)" />
                          <span style={{ fontSize: 10, color: 'var(--color-ink-muted)' }}>VAULT</span>
                        </div>
                        <strong style={{ fontSize: 14 }}>{p.split(/[/\\]/).pop() || p}</strong>
                        <span style={{ fontSize: 11, color: 'var(--color-ink-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}

          {section === 'new' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', maxWidth: 640 }}>
              <h1 style={{ margin: 0, fontSize: 26, fontFamily: 'var(--font-serif)' }}>Create New Project</h1>
              <input className="cinnabar-input" placeholder="Novel Title" value={title} onChange={(e) => setTitle(e.target.value)} />
              <input className="cinnabar-input" placeholder="Author Name" value={author} onChange={(e) => setAuthor(e.target.value)} />
              <div>
                <label style={{ display: 'block', fontSize: 11, color: 'var(--color-ink-muted)', marginBottom: 4 }}>Genre</label>
                <GenreSelector value={genre === 'Other (Custom...)' ? customGenre : genre} onChange={(val) => {
                  if (GENRE_PRESETS.slice(0, -1).includes(val)) {
                    setGenre(val)
                    setCustomGenre('')
                  } else {
                    setGenre('Other (Custom...)')
                    setCustomGenre(val)
                  }
                }} />
              </div>
              <div>
                <label style={{ display: 'block', fontSize: 11, color: 'var(--color-ink-muted)', marginBottom: 6 }}>Project Format</label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
                  {PROJECT_FORMATS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFormatMode(f.id)}
                      style={{
                        textAlign: 'left',
                        padding: '0.7rem',
                        borderRadius: 8,
                        cursor: 'pointer',
                        background: formatMode === f.id ? 'rgba(220,76,46,0.14)' : 'var(--color-surface)',
                        border: `1.5px solid ${formatMode === f.id ? 'var(--color-cinnabar)' : 'var(--color-border)'}`,
                        color: 'var(--color-ink)',
                      }}
                    >
                      <strong style={{ fontSize: 12, display: 'block' }}>{f.label}</strong>
                      <span style={{ fontSize: 10.5, color: 'var(--color-ink-muted)' }}>{f.desc}</span>
                    </button>
                  ))}
                </div>
              </div>
              <button type="button" className="btn-cinnabar" style={{ alignSelf: 'flex-start', padding: '0.6rem 1.2rem' }} onClick={() => void handleCreateNew()}>
                {runtimeMode === 'tauri' ? 'Choose Folder & Create →' : 'Create Project →'}
              </button>
            </div>
          )}

          {section === 'templates' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.9rem' }}>
              {TEMPLATES.map((t) => (
                <div key={t.id} style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '1rem', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <strong style={{ fontSize: 15 }}>{t.name}</strong>
                  <span style={{ fontSize: 11, color: 'var(--color-cinnabar)' }}>{t.genre}</span>
                  <span style={{ fontSize: 12, color: 'var(--color-ink-muted)' }}>{t.desc}</span>
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ alignSelf: 'flex-start', marginTop: 6 }}
                    onClick={() => {
                      setTitle(t.name)
                      setGenre(t.genre)
                      setFormatMode(t.mode)
                      setSection('new')
                    }}
                  >
                    Use Template →
                  </button>
                </div>
              ))}
            </div>
          )}

          {section === 'settings' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
                <h2 style={{ margin: 0, fontSize: 22 }}>Themes &amp; Studio Settings</h2>
                <div style={{ display: 'flex', gap: 4 }}>
                  {([
                    { id: 'themes', label: 'Appearance & Themes' },
                    { id: 'startup', label: 'Startup & General' },
                    { id: 'editor', label: 'Editor & Craft' },
                    { id: 'backups', label: 'Backups & Vault' },
                    { id: 'credits', label: 'About & Credits' },
                  ] as const).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      className={settingsTab === tab.id ? 'btn-cinnabar' : 'btn-ghost'}
                      style={{ fontSize: 11.5 }}
                      onClick={() => setSettingsTab(tab.id)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {settingsTab === 'themes' && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.85rem' }}>
                  {THEME_PRESETS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTheme(t.id)}
                      style={{
                        textAlign: 'left',
                        padding: '0.9rem',
                        borderRadius: 10,
                        cursor: 'pointer',
                        background: t.tokens.background,
                        color: t.tokens.ink,
                        border: `2px solid ${theme === t.id ? t.tokens.cinnabar : t.tokens.border}`,
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <div style={{ display: 'flex', gap: 4 }}>
                        <span style={{ width: 12, height: 12, borderRadius: 3, background: t.tokens.surface, border: `1px solid ${t.tokens.border}` }} />
                        <span style={{ width: 12, height: 12, borderRadius: 3, background: t.tokens.cinnabar }} />
                        <span style={{ width: 12, height: 12, borderRadius: 3, background: t.tokens.ink }} />
                      </div>
                      <strong style={{ fontSize: 12.5 }}>{t.label}</strong>
                      <span style={{ fontSize: 11, color: t.tokens.inkMuted, lineHeight: 1.4 }}>{t.description}</span>
                    </button>
                  ))}
                </div>
              )}

              {settingsTab === 'startup' && (
                <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '1.1rem', display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 520 }}>
                  <strong style={{ fontSize: 14 }}>Startup Behavior</strong>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="startupBehavior"
                      checked={startupMode === 'home'}
                      onChange={() => {
                        setStartupMode('home')
                        window.localStorage.setItem('cinnabar:startupBehavior', 'home')
                      }}
                    />
                    Always open Home Dashboard on launch (Default)
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="startupBehavior"
                      checked={startupMode === 'last'}
                      onChange={() => {
                        setStartupMode('last')
                        window.localStorage.setItem('cinnabar:startupBehavior', 'last')
                      }}
                    />
                    Reopen last active project automatically
                  </label>
                </div>
              )}

              {settingsTab === 'editor' && (
                <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '1.1rem', fontSize: 13, color: 'var(--color-ink-muted)', maxWidth: 520 }}>
                  Editor defaults: Atomic autosave every 650ms · Dual `[[WikiLink]]` &amp; `&#123;@mention&#125;` autocomplete · Narrator WPM: 150 · Local zero-AI diagnostics.
                </div>
              )}

              {settingsTab === 'backups' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', maxWidth: 680 }}>
                  <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '1.1rem', display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <strong style={{ fontSize: 14 }}>Data &amp; Storage Paths</strong>
                      <span style={{ fontSize: 10.5, color: 'var(--color-jade)', fontWeight: 600 }}>Your novel folders are never deleted on uninstall</span>
                    </div>
                    {([
                      { label: 'Active Novel Vault', value: appPaths?.activeVault || vaultPath || '(No vault opened yet)', note: 'Plain .md + .json files you own forever' },
                      { label: 'App Preferences & Recents', value: appPaths?.appDataDir || '%APPDATA%\\com.cinnabar.studio', note: 'Themes, workspaces & recent vault list' },
                      { label: 'WebView2 Cache & Local Data', value: appPaths?.localDataDir || '%LOCALAPPDATA%\\com.cinnabar.studio', note: 'Runtime cache & IndexedDB state' },
                      { label: 'Temporary Demo Sandbox', value: appPaths?.demoSandboxDir || '%LOCALAPPDATA%\\com.cinnabar.studio\\demo-sandbox', note: 'Isolated guided tour sandbox' },
                    ]).map((row) => (
                      <div key={row.label} style={{ padding: '0.65rem 0.75rem', borderRadius: 8, background: 'var(--color-background)', border: '1px solid var(--color-border)', display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                          <strong style={{ fontSize: 12 }}>{row.label}</strong>
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button type="button" className="btn-ghost" style={{ fontSize: 11, padding: '3px 8px', minHeight: 28 }} onClick={() => void copyPath(row.label, row.value)} title="Copy path to clipboard">
                              <Copy size={11} /> Copy Path
                            </button>
                            <button type="button" className="btn-ghost" style={{ fontSize: 11, padding: '3px 8px', minHeight: 28 }} onClick={() => void openFolder(row.value)} title="Open folder in file explorer">
                              <FolderOpen size={11} /> Open Folder
                            </button>
                          </div>
                        </div>
                        <code style={{ fontSize: 11, color: 'var(--color-cinnabar)', wordBreak: 'break-all' }}>{row.value}</code>
                        <span style={{ fontSize: 11, color: 'var(--color-ink-muted)' }}>{row.note}</span>
                      </div>
                    ))}
                  </div>

                  <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '1.1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                    <div style={{ maxWidth: 420 }}>
                      <strong style={{ fontSize: 13.5, display: 'block' }}>Factory Reset App Data</strong>
                      <span style={{ fontSize: 12, color: 'var(--color-ink-muted)' }}>
                        Clears preferences, recents, WebView cache, and demo sandbox without uninstalling. Never touches your novel folders.
                      </span>
                    </div>
                    <button type="button" className="btn-ghost" style={{ borderColor: 'var(--color-crimson)', color: 'var(--color-crimson)', minHeight: 32 }} onClick={() => void handleFactoryReset()}>
                      <RotateCcw size={12} /> Factory Reset App Data
                    </button>
                  </div>
                </div>
              )}

              {settingsTab === 'credits' && (
                <div style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 10, padding: '1.25rem', maxWidth: 560, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--color-cinnabar)' }}>
                    Credits &amp; Author
                  </div>
                  <h3 style={{ margin: 0, fontSize: 20 }}>Istiak Ahamed</h3>
                  <p style={{ margin: 0, fontSize: 13, color: 'var(--color-ink-muted)', lineHeight: 1.6 }}>
                    Creator &amp; lead developer of <strong>Cinnabar Studio v3.2.2</strong> — a local-first, offline-first novel writing and worldbuilding studio built with Tauri v2, Rust, React 19, and CodeMirror 6.
                  </p>
                  <a
                    href="https://istiakahamed.com"
                    target="_blank"
                    rel="noreferrer"
                    className="btn-cinnabar"
                    style={{ alignSelf: 'flex-start', textDecoration: 'none', marginTop: 4 }}
                  >
                    Visit istiakahamed.com ↗
                  </a>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
