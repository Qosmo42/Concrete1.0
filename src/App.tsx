import { useEffect, useMemo, useState } from 'react'
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clipboard,
  ExternalLink,
  FileText,
  Github,
  Hash,
  Inbox,
  Info,
  Link2,
  Mail,
  Menu,
  MessageSquarePlus,
  Moon,
  Search,
  Share2,
  ShieldCheck,
  Star,
  Sun,
  Tag,
  Users,
  X,
} from 'lucide-react'
import dataset from '../data/threads.json'
import type { Dataset, Locale, Thread } from './types'

const data = dataset as Dataset
const TOPIC_ORDER = ['Policy', 'Legal', 'Reliability', 'Quality', 'Safety'] as const
const TOPIC_LABELS: Record<string, { en: string; zh: string }> = {
  Policy: { en: 'Policy', zh: '政策与收费' },
  Legal: { en: 'Legal', zh: '法律与版权' },
  Reliability: { en: 'Reliability', zh: '宕机与稳定' },
  Quality: { en: 'Quality', zh: '降智与质量' },
  Safety: { en: 'Safety', zh: '安全与护栏' },
}
const topicLabel = (name: string, lang: Locale) => TOPIC_LABELS[name]?.[lang] ?? name

const repoUrl = 'https://github.com/edison-land/fraude'
const primaryIssueUrl = `${repoUrl}/issues/new?template=primary-evidence.yml`
const communityIssueUrl = `${repoUrl}/issues/new?template=community-report.yml`
const featuredCount = data.threads.filter((thread) => thread.starred).length

const copy = {
  en: {
    inbox: 'Inbox', starred: 'Featured', primary: 'Primary Sources', community: 'Community Reports',
    topics: 'Topics', people: 'People / Senders', submit: 'Submit evidence', search: 'Search evidence, senders, quotes…',
    allEvidence: 'evidence items', found: 'found', verified: 'archived items',
    emptyTitle: 'No matching evidence', emptyBody: 'Try another view, topic, sender, or search term.',
    back: 'Back to inbox', from: 'From', to: 'To', date: 'Date', quote: 'Verbatim English highlights',
    narrative: 'Narrative', attachments: 'Attachments', source: 'Sources', open: 'Open original',
    share: 'Share to X', permalink: 'Copy permalink', copied: 'Copied', update: 'Submit update / Report issue',
    submitTitle: 'Add to the inbox', submitBody: 'Choose a structured GitHub Issue template. Merged pull requests sync to this archive.',
    primaryOption: 'Submit primary evidence', primaryHelp: 'Court filings, official notices, policy pages, or source documents.',
    communityOption: 'Submit a community report', communityHelp: 'Personal reports, account bans, research blocks, or developer feedback.',
    close: 'Close', menu: 'Open navigation', lightbox: 'Evidence preview', previous: 'Previous image', next: 'Next image',
    openGithub: 'Open GitHub', addNew: 'Anyone can submit primary evidence or a personal report.',
    addNewBody: 'Submit a GitHub Issue with source links or redacted materials. After review and PR merge, the site syncs automatically.',
    noAttachments: 'No attachments for this exhibit.', report: 'Report a correction or add a follow-up',
    switchToDark: 'Switch to dark mode', switchToLight: 'Switch to light mode',
  },
  zh: {
    inbox: '收件箱', starred: '重点条目', primary: '一手原件', community: '个人与社区反馈',
    topics: '主题', people: '人物 / 来源', submit: '提交证据', search: '搜索主题、来源、引文…',
    allEvidence: '条证据', found: '条匹配', verified: '条归档记录',
    emptyTitle: '没有匹配的证据', emptyBody: '试试其他视图、主题、来源或搜索词。',
    back: '返回收件箱', from: '来源', to: '收件人', date: '日期', quote: '英文原文重点引文',
    narrative: '叙述', attachments: '附件', source: '来源链接', open: '打开原件',
    share: '分享到 X', permalink: '复制永久链接', copied: '已复制', update: '提交更新 / 报告问题',
    submitTitle: '加入收件箱', submitBody: '选择结构化 GitHub Issue 模板。Pull Request 合并后会自动同步到本档案。',
    primaryOption: '提交一手原件', primaryHelp: '法院文件、官方公告、政策页面或原始资料。',
    communityOption: '提交社区反馈', communityHelp: '个人经历、账号封禁、研究受限或开发者反馈。',
    close: '关闭', menu: '打开导航', lightbox: '证据预览', previous: '上一张图片', next: '下一张图片',
    openGithub: '打开 GitHub', addNew: '任何人都可以提交一手原件或个人反馈。',
    addNewBody: '请通过 GitHub Issue 提交来源链接或脱敏材料。审核并合并 PR 后，网站会自动同步。',
    noAttachments: '该展品没有附件。', report: '报告更正或补充后续信息',
    switchToDark: '切换到黑夜模式', switchToLight: '切换到白天模式',
  },
} as const

type Copy = { [Key in keyof typeof copy.en]: string }

type View = 'inbox' | 'starred' | 'primary' | 'community'
type ThemeMode = 'light' | 'dark'
type ThemePreference = ThemeMode | 'system'

const themeStorageKey = 'fraude:theme'

function getSystemTheme(): ThemeMode {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function getInitialThemePreference(): ThemePreference {
  try {
    const stored = window.localStorage.getItem(themeStorageKey)
    if (stored === 'light' || stored === 'dark') return stored
  } catch { /* Private browsing can disable storage. */ }
  return 'system'
}

function getInitialLocale(): Locale {
  const query = new URLSearchParams(window.location.search).get('lang')
  if (query === 'zh' || query === 'en') return query
  try {
    const stored = window.localStorage.getItem('fraude:lang')
    if (stored === 'zh' || stored === 'en') return stored
  } catch { /* Private browsing can disable storage. */ }
  return navigator.language.toLowerCase().startsWith('zh') ? 'zh' : 'en'
}

function assetUrl(path: string) {
  const base = import.meta.env.BASE_URL
  return `${base}${path}`.replace(/([^:]\/)\/+/, '$1')
}

function formatDate(date: string, locale: Locale) {
  return new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(`${date}T12:00:00`))
}

function categoryClass(category: Thread['category']) {
  return category === 'Primary Source' ? 'category-primary' : 'category-community'
}

function App() {
  const [locale, setLocale] = useState<Locale>(getInitialLocale)
  const [themePref, setThemePref] = useState<ThemePreference>(getInitialThemePreference)
  const [systemTheme, setSystemTheme] = useState<ThemeMode>(getSystemTheme)
  const [view, setView] = useState<View>('inbox')
  const [topic, setTopic] = useState('All')
  const [sender, setSender] = useState('All')
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(() => window.location.hash.slice(1) || null)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [submitOpen, setSubmitOpen] = useState(false)
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)
  const [copied, setCopied] = useState(false)
  const t: Copy = copy[locale]

  const topics = useMemo(() => ['All', ...TOPIC_ORDER], [])
  const topicCounts = useMemo(() => Object.fromEntries(TOPIC_ORDER.map((k) => [k, data.threads.filter((th) => th.topic === k).length])), [])
  const primaryCount = useMemo(() => data.threads.filter((th) => th.category === 'Primary Source').length, [])
  const communityCount = useMemo(() => data.threads.filter((th) => th.category === 'Community Report').length, [])
  const senders = useMemo(() => {
    const counts = new Map<string, { person: Thread['from']; count: number }>()
    for (const thread of data.threads) {
      const prev = counts.get(thread.from.handle)
      if (prev) prev.count += 1
      else counts.set(thread.from.handle, { person: thread.from, count: 1 })
    }
    return Array.from(counts.values()).sort((a, b) => b.count - a.count).slice(0, 10).map((entry) => entry.person)
  }, [])
  const currentThread = data.threads.find((thread) => thread.id === selectedId) ?? null

  const filteredThreads = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()
    return data.threads.filter((thread) => {
      const matchesView = view === 'inbox' || (view === 'starred' ? thread.starred : view === 'primary' ? thread.category === 'Primary Source' : thread.category === 'Community Report')
      const matchesTopic = topic === 'All' || thread.topic === topic
      const matchesSender = sender === 'All' || thread.from.handle === sender
      const haystack = [thread.exhibitNumber, thread.from.name, thread.from.handle, thread.category, thread.topic, thread.subject.en, thread.subject.zh, thread.snippet.en, thread.snippet.zh, ...thread.body.en, ...thread.body.zh, ...thread.quotes].join(' ').toLowerCase()
      return matchesView && matchesTopic && matchesSender && (!normalizedQuery || haystack.includes(normalizedQuery))
    })
  }, [query, sender, topic, view])

  const resolvedTheme: ThemeMode = themePref === 'system' ? systemTheme : themePref

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (event: MediaQueryListEvent) => setSystemTheme(event.matches ? 'dark' : 'light')
    media.addEventListener('change', onChange)
    const onStorage = (event: StorageEvent) => {
      if (event.key !== themeStorageKey) return
      setThemePref(event.newValue === 'dark' || event.newValue === 'light' ? event.newValue : 'system')
    }
    window.addEventListener('storage', onStorage)
    return () => {
      media.removeEventListener('change', onChange)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  useEffect(() => {
    const scheme = themePref === 'system' ? 'light dark' : themePref
    document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', scheme)
    document.documentElement.dataset.theme = resolvedTheme
    document.documentElement.classList.toggle('dark', resolvedTheme === 'dark')
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolvedTheme === 'dark' ? '#0d1014' : '#f7f8fa')
  }, [resolvedTheme, themePref])

  useEffect(() => {
    try { window.localStorage.setItem('fraude:lang', locale) } catch { /* URL still carries the language. */ }
    const url = new URL(window.location.href)
    url.searchParams.set('lang', locale)
    window.history.replaceState({}, '', url)
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en'
    document.title = locale === 'zh' ? 'Fraude · Anthropic 耻辱柱' : 'Fraude · Anthropic Wall of Shame'
  }, [locale])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      const isTyping = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA'
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); document.querySelector<HTMLInputElement>('#evidence-search')?.focus() }
      if (!isTyping && event.key === '/') { event.preventDefault(); document.querySelector<HTMLInputElement>('#evidence-search')?.focus() }
      if (event.key === 'Escape') { setSubmitOpen(false); setLightboxIndex(null); setMobileOpen(false) }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    const onHashChange = () => {
      setLightboxIndex(null)
      setCopied(false)
      setSelectedId(window.location.hash.slice(1) || null)
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  const openThread = (thread: Thread) => {
    setLightboxIndex(null)
    setCopied(false)
    setSelectedId(thread.id)
    window.location.hash = thread.id
    setMobileOpen(false)
  }

  const showList = () => {
    setLightboxIndex(null)
    setCopied(false)
    setSelectedId(null)
    setMobileOpen(false)
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname + window.location.search)
  }

  const chooseView = (nextView: View) => {
    showList()
    setView(nextView)
    setTopic('All')
    setSender('All')
    setQuery('')
  }
  const chooseTopic = (next: string) => { chooseView('inbox'); setTopic(next) }
  const chooseSender = (next: string) => {
    if (next === 'All') {
      showList()
      setSender('All')
    } else {
      chooseView('inbox')
      setSender(next)
    }
  }
  const openSubmit = () => { setMobileOpen(false); setSubmitOpen(true) }
  const chooseLocale = (nextLocale: Locale) => setLocale(nextLocale)
  const toggleTheme = () => {
    const target: ThemeMode = resolvedTheme === 'dark' ? 'light' : 'dark'
    const currentSystem = getSystemTheme()
    if (target === currentSystem) {
      setThemePref('system')
      try { window.localStorage.removeItem(themeStorageKey) } catch { /* ignore */ }
    } else {
      setThemePref(target)
      try { window.localStorage.setItem(themeStorageKey, target) } catch { /* ignore */ }
    }
  }

  const handleCopy = async () => {
    if (!currentThread) return
    const permalink = `${window.location.origin}${window.location.pathname}?lang=${locale}#${currentThread.id}`
    try { await navigator.clipboard.writeText(permalink) }
    catch { return }
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1700)
  }

  const imageAttachments = currentThread?.attachments.filter((attachment) => attachment.type === 'image') ?? []

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <button className="icon-button mobile-menu tone-focus" aria-label={t.menu} aria-expanded={mobileOpen} aria-controls="archive-sidebar" onClick={() => setMobileOpen((open) => !open)}><Menu size={20} /></button>
          <a className="brand" href={`${import.meta.env.BASE_URL}?lang=${locale}`} aria-label="Fraude — Anthropic Wall of Shame">
            <span className="brand-mark" aria-hidden="true"><FraudeMark /></span>
            <span className="brand-copy"><span className="brand-name">Fraude</span><span className="brand-subtitle">Anthropic Wall of Shame</span></span>
          </a>
          <div className="search-wrap">
            <Search className="search-icon" size={17} aria-hidden="true" />
            <input id="evidence-search" className="search-input tone-focus" value={query} onChange={(event) => { showList(); setQuery(event.target.value) }} placeholder={t.search} aria-label={t.search} />
            <span className="shortcut">⌘K</span>
          </div>
          <div className="top-actions">
            <div className="lang-switch" aria-label="Language selector">
              <button className={`lang-button tone-focus ${locale === 'en' ? 'active' : ''}`} onClick={() => chooseLocale('en')} aria-pressed={locale === 'en'}>EN</button>
              <button className={`lang-button tone-focus ${locale === 'zh' ? 'active' : ''}`} onClick={() => chooseLocale('zh')} aria-pressed={locale === 'zh'}>中文</button>
            </div>
            <button
              type="button"
              className="theme-toggle tone-focus"
              onClick={toggleTheme}
              aria-label={resolvedTheme === 'dark' ? t.switchToLight : t.switchToDark}
              title={resolvedTheme === 'dark' ? t.switchToLight : t.switchToDark}
            >
              {resolvedTheme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            <a className="github-link tone-focus" href={repoUrl} target="_blank" rel="noreferrer" aria-label={t.openGithub}><Github size={17} /><span>GitHub</span></a>
            <button className="primary-cta tone-focus" onClick={openSubmit}><MessageSquarePlus size={17} /><span>{t.submit}</span></button>
          </div>
        </div>
      </header>

      <section className="stats-bar" aria-label={locale === 'zh' ? '归档统计' : 'Archive statistics'}>
        <div className="stats-bar-inner">
          <div className="stat-item">
            <span className="stat-label">{locale === 'zh' ? '时间跨度' : 'Time span'}</span>
            <strong className="stat-value mono">{data.project.timeSpan || '2023.10 – 2026.12'}</strong>
          </div>
          <button className={'stat-item stat-button tone-focus ' + (view === 'inbox' && topic === 'All' ? 'active' : '')} onClick={() => chooseView('inbox')}>
            <span className="stat-label">{locale === 'zh' ? '归档总数' : 'Total archived'}</span>
            <strong className="stat-value mono">{data.threads.length}</strong>
          </button>
          <button className={'stat-item stat-button tone-focus ' + (view === 'primary' ? 'active' : '')} onClick={() => chooseView('primary')}>
            <span className="stat-label">{t.primary}</span>
            <strong className="stat-value mono stat-primary">{primaryCount}</strong>
          </button>
          <button className={'stat-item stat-button tone-focus ' + (view === 'community' ? 'active' : '')} onClick={() => chooseView('community')}>
            <span className="stat-label">{t.community}</span>
            <strong className="stat-value mono stat-community">{communityCount}</strong>
          </button>
          <div className="stat-topics">
            {TOPIC_ORDER.map((item) => (
              <button key={item} className={'stat-topic-pill tone-focus ' + (topic === item ? 'active' : '')} onClick={() => chooseTopic(topic === item ? 'All' : item)}>
                <span>{topicLabel(item, locale)}</span>
                <span className="mono">{topicCounts[item]}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="workspace">
        {mobileOpen && <div className="mobile-backdrop" aria-hidden="true" onClick={() => setMobileOpen(false)} />}
        <aside id="archive-sidebar" className={`sidebar ${mobileOpen ? 'open' : ''}`}>
          <button className="compose-button tone-focus" onClick={openSubmit}><MessageSquarePlus size={17} />{t.submit}</button>
          <nav className="sidebar-section" aria-label="Mailbox views">
            <span className="sidebar-heading">{locale === 'zh' ? '视图' : 'Views'}</span>
            <NavButton icon={<Inbox size={16} />} label={t.inbox} count={data.threads.length} active={view === 'inbox'} onClick={() => chooseView('inbox')} />
            <NavButton icon={<Star size={16} />} label={t.starred} count={featuredCount} active={view === 'starred'} onClick={() => chooseView('starred')} />
            <NavButton icon={<BookOpen size={16} />} label={t.primary} count={primaryCount} active={view === 'primary'} onClick={() => chooseView('primary')} />
            <NavButton icon={<Users size={16} />} label={t.community} count={communityCount} active={view === 'community'} onClick={() => chooseView('community')} />
          </nav>
          <nav className="sidebar-section" aria-label={t.topics}>
            <span className="sidebar-heading">{t.topics}</span>
            {topics.map((item) => <NavButton key={item} icon={<Tag size={15} />} label={item === 'All' ? (locale === 'zh' ? '全部标签' : 'All labels') : topicLabel(item, locale)} count={item === 'All' ? data.threads.length : topicCounts[item]} active={topic === item} onClick={() => chooseTopic(item)} />)}
          </nav>
          <div className="sidebar-section">
            <span className="sidebar-heading">{t.people}</span>
            <div className="people-list">
              <button className={`person-chip tone-focus ${sender === 'All' ? 'active' : ''}`} onClick={() => chooseSender('All')}>{locale === 'zh' ? '全部' : 'All'}</button>
              {senders.map((person) => <button key={person.handle} className={`person-chip tone-focus ${sender === person.handle ? 'active' : ''}`} onClick={() => chooseSender(person.handle)}>{person.handle}</button>)}
            </div>
          </div>
          <div className="sidebar-note"><strong><ShieldCheck size={14} style={{ verticalAlign: 'text-bottom', marginRight: 5 }} />{locale === 'zh' ? '档案说明' : 'About the archive'}</strong>{locale === 'zh' ? '星标由维护者标记。社区反馈仅代表当事人陈述。' : 'Stars are editorial picks. Community reports reflect their authors’ accounts.'}</div>
        </aside>

        <main className="main-panel">
          <div className="inbox-surface">
            {currentThread ? <ThreadDetail thread={currentThread} locale={locale} t={t} onBack={showList} onCopy={handleCopy} copied={copied} onLightbox={(index) => setLightboxIndex(index)} /> : <InboxList threads={filteredThreads} locale={locale} t={t} selectedId={selectedId} view={view} topic={topic} onOpen={openThread} />}
          </div>
        </main>
      </div>

      <section className="site-banner"><div className="banner-inner"><Info size={19} /><div className="banner-copy"><strong>{t.addNew}</strong><br />{t.addNewBody}</div><button type="button" className="banner-link tone-focus" onClick={openSubmit}>{t.submit} <ArrowRight size={14} style={{ verticalAlign: 'text-bottom' }} /></button></div></section>
      <footer className="site-footer"><div className="site-footer-inner"><span>Fraude · Anthropic Wall of Shame · {data.threads.length} {t.verified}</span><span className="mono"><a href={`${repoUrl}/blob/main/LICENSE`} target="_blank" rel="noreferrer">MITNC-1.0</a> · {data.schemaVersion} · GitHub Pages</span></div></footer>

      {submitOpen && <SubmitModal locale={locale} t={t} onClose={() => setSubmitOpen(false)} />}
      {lightboxIndex !== null && imageAttachments[lightboxIndex] && currentThread && <Lightbox attachments={imageAttachments} index={lightboxIndex} locale={locale} t={t} onClose={() => setLightboxIndex(null)} onChange={setLightboxIndex} />}
    </div>
  )
}

function FraudeMark() {
  return (
    <svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <defs>
        <clipPath id="brand-top">
          <polygon points="0,0 32,0 0,32" />
        </clipPath>
        <clipPath id="brand-bot">
          <polygon points="32,0 32,32 0,32" />
        </clipPath>
        <g id="brand-burst" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
          <line x1="16" y1="5.2" x2="16" y2="26.8" />
          <line x1="22.3" y1="7.3" x2="9.7" y2="24.7" />
          <line x1="26.3" y1="12.7" x2="5.7" y2="19.3" />
          <line x1="26.3" y1="19.3" x2="5.7" y2="12.7" />
          <line x1="22.3" y1="24.7" x2="9.7" y2="7.3" />
        </g>
      </defs>
      <g clipPath="url(#brand-top)" transform="translate(-1.1 -0.5)">
        <use href="#brand-burst" />
      </g>
      <g clipPath="url(#brand-bot)" transform="translate(1.1 0.5)">
        <use href="#brand-burst" />
      </g>
    </svg>
  )
}

function NavButton({ icon, label, count, active, onClick }: { icon: React.ReactNode; label: string; count?: number; active: boolean; onClick: () => void }) {
  return <button className={`nav-button tone-focus ${active ? 'active' : ''}`} onClick={onClick}>{icon}<span className="nav-label">{label}</span>{count !== undefined && <span className="nav-count">{count}</span>}</button>
}

function InboxList({ threads, locale, t, selectedId, view, topic, onOpen }: { threads: Thread[]; locale: Locale; t: Copy; selectedId: string | null; view: View; topic: string; onOpen: (thread: Thread) => void }) {
  const viewLabel = view === 'starred' ? t.starred : view === 'primary' ? t.primary : view === 'community' ? t.community : topic !== 'All' ? topicLabel(topic, locale) : t.inbox
  return <><div className="inbox-toolbar"><div className="toolbar-title"><h1>{viewLabel}</h1><span className="toolbar-count">{threads.length} {threads.length === 1 ? t.found : t.allEvidence}</span></div></div>{threads.length ? <div className="thread-list">{threads.map((thread) => <button key={thread.id} className={`thread-row tone-focus ${selectedId === thread.id ? 'selected' : ''}`} onClick={() => onOpen(thread)}><span className="featured-mark">{thread.starred && <Star size={18} fill="currentColor" role="img" aria-label={t.starred} />}</span><span className="sender-block"><span className="sender-name">{thread.from.name}</span><span className="sender-handle">{thread.from.handle}</span></span><span className="subject-block"><span className="row-badges"><span className="badge exhibit">{thread.exhibitNumber}</span><span className={`badge ${categoryClass(thread.category)}`}>{locale === 'zh' ? thread.category === 'Primary Source' ? '一手原件' : '社区反馈' : thread.category}</span><span className="badge">{topicLabel(thread.topic, locale)}</span></span><span className="subject-line">{thread.subject[locale]}</span><span className="snippet-line">{thread.snippet[locale]}</span>{thread.attachments.length > 0 && <span className="attachment-chip"><Archive size={11} />{thread.attachments.length} {locale === 'zh' ? '个附件' : thread.attachments.length === 1 ? 'attachment' : 'attachments'}</span>}</span><span className="date-block">{formatDate(thread.date, locale)}</span></button>)}</div> : <div className="empty-state"><CircleHelp size={34} /><div><h2>{t.emptyTitle}</h2><p>{t.emptyBody}</p></div></div>}</>
}

function ThreadDetail({ thread, locale, t, onBack, onCopy, copied, onLightbox }: { thread: Thread; locale: Locale; t: Copy; onBack: () => void; onCopy: () => void; copied: boolean; onLightbox: (index: number) => void }) {
  const correctionUrl = `${communityIssueUrl}&title=${encodeURIComponent(`[Community report] ${thread.exhibitNumber} (${thread.id}) `)}`
  const imageAttachments = thread.attachments.filter((attachment) => attachment.type === 'image')
  const shareUrl = `https://x.com/intent/post?text=${encodeURIComponent(`${thread.exhibitNumber}: ${thread.subject[locale]}`)}&url=${encodeURIComponent(`${window.location.origin}${window.location.pathname}?lang=${locale}#${thread.id}`)}`
  return <article className="detail-panel"><button className="back-link tone-focus" onClick={onBack}><ArrowLeft size={16} />{t.back}</button><div className="detail-header"><div><div className="detail-kicker">{thread.starred && <span className="badge featured"><Star size={13} fill="currentColor" aria-hidden="true" />{t.starred}</span>}<span className="badge exhibit">{thread.exhibitNumber}</span><span className={`badge ${categoryClass(thread.category)}`}>{locale === 'zh' ? thread.category === 'Primary Source' ? '一手原件' : '社区反馈' : thread.category}</span><span className="badge">{topicLabel(thread.topic, locale)}</span></div><h1 className="detail-title">{thread.subject[locale]}</h1></div><div className="detail-actions"><a className="detail-action tone-focus" href={shareUrl} target="_blank" rel="noreferrer"><Share2 size={15} />{t.share}</a><button className="detail-action tone-focus" onClick={onCopy}><Clipboard size={15} />{copied ? t.copied : t.permalink}</button></div></div><div className="detail-meta"><div><div className="meta-label">{t.from}</div><div className="meta-value">{thread.from.name}<br /><span className="meta-value subtle">{thread.from.handle}</span></div></div><div><div className="meta-label">{t.to}</div><div className="meta-value">{thread.to[locale]}</div></div><div><div className="meta-label">{t.date}</div><div className="meta-value subtle">{formatDate(thread.date, locale)}</div></div></div><section className="evidence-section"><h2 className="section-title"><Hash size={17} />{t.quote}</h2><div className="quote-box">{thread.quotes.map((quote) => <div className="quote-row" key={quote}>{quote}</div>)}</div></section><section className="evidence-section"><h2 className="section-title"><Mail size={17} />{t.narrative}</h2><div className="body-copy">{thread.body[locale].map((paragraph, index) => <p key={`${thread.id}-body-${index}`}>{paragraph}</p>)}</div></section><section className="evidence-section"><h2 className="section-title"><Archive size={17} />{t.attachments} <span className="toolbar-count">{thread.attachments.length}</span></h2>{thread.attachments.length ? <div className="gallery">{thread.attachments.map((attachment) => attachment.type === 'image' ? <div className="attachment-card" key={attachment.path}><button className="image-button tone-focus" onClick={() => onLightbox(imageAttachments.findIndex((item) => item.path === attachment.path))} aria-label={`${t.open}: ${attachment.label[locale]}`}><img className="attachment-image" src={assetUrl(attachment.path)} alt={attachment.label[locale]} /></button><div className="attachment-caption"><BookOpen size={14} />{attachment.label[locale]}</div></div> : <div className="attachment-card" key={attachment.path}><a className="pdf-attachment tone-focus" href={assetUrl(attachment.path)} target="_blank" rel="noreferrer"><span className="pdf-icon"><FileText size={20} /></span><span className="pdf-copy"><strong>{attachment.label[locale]}</strong><span>PDF · {t.open}</span></span><ExternalLink size={15} color="var(--tone-ink-muted)" /></a></div>)}</div> : <p className="meta-value subtle">{t.noAttachments}</p>}</section><section className="evidence-section"><h2 className="section-title"><Link2 size={17} />{t.source}</h2><div className="source-list">{thread.sourceUrls.map((source) => <a className="source-link tone-focus" href={source.url} target="_blank" rel="noreferrer" key={source.url}><ExternalLink size={14} /><span><span>{source.label[locale]}</span><span className="source-url">{source.url}</span></span></a>)}</div></section><div className="detail-footer"><span>{thread.exhibitNumber} · {topicLabel(thread.topic, locale)}</span><a href={correctionUrl} target="_blank" rel="noreferrer">{t.report} <ArrowRight size={13} style={{ verticalAlign: 'text-bottom' }} /></a></div></article>
}

function SubmitModal({ locale, t, onClose }: { locale: Locale; t: Copy; onClose: () => void }) {
  return <div className="modal-backdrop" role="presentation" onMouseDown={onClose}><div className="modal" role="dialog" aria-modal="true" aria-labelledby="submit-title" onMouseDown={(event) => event.stopPropagation()}><div className="modal-header"><div><h2 id="submit-title">{t.submitTitle}</h2><p>{t.submitBody}</p></div><button className="icon-button tone-focus" onClick={onClose} aria-label={t.close}><X size={18} /></button></div><div className="modal-options"><a className="modal-option tone-focus" href={primaryIssueUrl} target="_blank" rel="noreferrer"><ShieldCheck size={20} /><strong>{t.primaryOption}</strong><span>{t.primaryHelp}</span><span className="mono">GitHub Issue ↗</span></a><a className="modal-option tone-focus" href={communityIssueUrl} target="_blank" rel="noreferrer"><MessageSquarePlus size={20} /><strong>{t.communityOption}</strong><span>{t.communityHelp}</span><span className="mono">GitHub Issue ↗</span></a></div><p className="meta-value subtle" style={{ margin: '17px 0 0' }}>{locale === 'zh' ? '一手原件需附原始链接。个人反馈可附脱敏截图。Issue 及附件公开，请先去除隐私信息。' : 'Link primary sources. Personal reports may use redacted screenshots. Issues and attachments are public.'}</p></div></div>
}

function Lightbox({ attachments, index, locale, t, onClose, onChange }: { attachments: Thread['attachments']; index: number; locale: Locale; t: Copy; onClose: () => void; onChange: (index: number) => void }) {
  const attachment = attachments[index]
  if (!attachment) return null
  return <div className="lightbox" role="dialog" aria-modal="true" aria-label={t.lightbox}><div className="lightbox-toolbar"><span className="mono">{index + 1} / {attachments.length} · {attachment.label[locale]}</span><div className="lightbox-controls"><button className="lightbox-button tone-focus" onClick={onClose} aria-label={t.close}><X size={20} /></button></div></div><div className="lightbox-stage"><button className="lightbox-arrow tone-focus" disabled={index === 0} onClick={() => onChange(index - 1)} aria-label={t.previous}><ChevronLeft size={22} /></button><img src={assetUrl(attachment.path)} alt={attachment.label[locale]} /><button className="lightbox-arrow tone-focus" disabled={index === attachments.length - 1} onClick={() => onChange(index + 1)} aria-label={t.next}><ChevronRight size={22} /></button></div></div>
}

export default App
