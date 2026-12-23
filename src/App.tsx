import { useEffect, useRef, useState } from 'react'
import { ContentEditor } from './components/ContentEditor.tsx'
import { ContentTable } from './components/ContentTable.tsx'
import { Header } from './components/Header.tsx'
import { Sidebar } from './components/Sidebar.tsx'
import { StatCard } from './components/StatCard.tsx'

const paths = {
  logo: 'm2 9 10-5 10 5-10 5L2 9Zm4 2v5c3 3 9 3 12 0v-5m4-2v6',
  dashboard: 'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',
  course: 'M12 6c-3-2-6-3-10-2v15c4-1 7 0 10 2 3-2 6-3 10-2V4c-4-1-7 0-10 2Zm0 0v15',
  blog: 'M6 3h8l4 4v14H6z M14 3v5h4 M9 12h6m-6 4h6',
  announcement: 'm3 10 14-5v14L3 14zm4 6 2 5h3l-2-6m10-6 2-2m-2 5h3m-3 3 2 2',
  quote: 'M4 7h6v7H5l-2 3V9a2 2 0 0 1 1-2Zm11 0h6v7h-5l-2 3V9a2 2 0 0 1 1-2Z',
  media: 'M3 4h18v16H3z M3 17l6-6 4 4 3-3 5 5 M16 8h.01',
  settings: 'm10 2-.6 2.5-2 .9-2.3-1.2-2.8 2.8 1.2 2.3-.9 2L.1 12l.7 3.5 2.5.3 1.3 1.9-.8 2.4 3.3 2 2-1.6 2.2.4 1.3 2.1 3.6-.9.2-2.6 1.8-1.3 2.5.5 1.7-3.4-1.8-1.8.2-2.3 2.2-1.5-1-3.5-2.6-.1-1.5-1.7.3-2.6L15 2l-1.8 1.7-2.1-.2L10 2Z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  search: 'M20 20l-4-4m2-5a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z',
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0',
  chevron: 'm6 9 6 6 6-6',
  plus: 'M12 5v14M5 12h14',
  up: 'm6 13 6-6 6 6m-6-6v13',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  calendar: 'M4 5h16v16H4z M8 3v4m8-4v4M4 10h16',
  close: 'm6 6 12 12M6 18 18 6',
  menu: 'M4 6h16M4 12h16M4 18h16',
  edit: 'm4 16 11-11 4 4L8 20H4zm9-9 4 4',
} as const

type IconName = keyof typeof paths

function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0"
    >
      <path d={paths[name]} />
    </svg>
  )
}

const categories = [
  { label: 'Courses', singular: 'Course', metric: 'Total Courses', icon: 'course', tone: 'bg-[#eee9ff] text-[#6342c4]' },
  { label: 'Blog Posts', singular: 'Blog Post', metric: 'Blog Posts', icon: 'blog', tone: 'bg-[#e8efff] text-[#345bb9]' },
  { label: 'Announcements', singular: 'Announcement', metric: 'Announcements', icon: 'announcement', tone: 'bg-[#fff1df] text-[#9b5715]' },
  { label: 'Testimonials', singular: 'Testimonial', metric: 'Testimonials', icon: 'quote', tone: 'bg-[#e2f5ee] text-[#177358]' },
] as const

const statuses = [
  { label: 'Published', color: '#7255D9', tone: 'bg-[#e7f6ee] text-[#176341]' },
  { label: 'Draft', color: '#ac98eb', tone: 'bg-[#fff2dd] text-[#83500f]' },
  { label: 'Scheduled', color: '#ddd3f9', tone: 'bg-[#ede7fa] text-[#60469c]' },
] as const

type Category = (typeof categories)[number]['label']
type Status = (typeof statuses)[number]['label']
type Entry = { id: number; title: string; category: Category; status: Status; date: Date; createdOn?: Date }

const STORAGE_ENTRIES_KEY = 'rayy_academy_cms_entries_v2'
const STORAGE_NAME_KEY = 'rayy_academy_cms_admin_name'

const today = new Date()
const dateAt = (days: number) => new Date(today.getFullYear(), today.getMonth(), Math.max(1, today.getDate() - days))
const monthAt = (monthsAgo: number, day: number) => new Date(today.getFullYear(), today.getMonth() - monthsAgo, day)
const formatDate = (date: Date) =>
  new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(date)

const initialEntries: Entry[] = [
  // Courses (5)
  { id: 1, title: 'Full Stack Web Development', category: 'Courses', status: 'Published', date: dateAt(0) },
  { id: 2, title: 'Python for Data Analysis', category: 'Courses', status: 'Published', date: monthAt(1, 14) },
  { id: 3, title: 'Cloud Computing Fundamentals', category: 'Courses', status: 'Draft', date: monthAt(2, 18) },
  { id: 4, title: 'SQL and Database Design', category: 'Courses', status: 'Published', date: monthAt(3, 12) },
  { id: 5, title: 'DevOps & CI/CD Essentials', category: 'Courses', status: 'Scheduled', date: monthAt(4, 20) },

  // Blog Posts (5)
  { id: 6, title: 'A Beginner’s Guide to Cloud Computing', category: 'Blog Posts', status: 'Draft', date: dateAt(1) },
  { id: 7, title: 'How to Build a Developer Portfolio', category: 'Blog Posts', status: 'Published', date: monthAt(1, 9) },
  { id: 8, title: 'Getting Started with Git and GitHub', category: 'Blog Posts', status: 'Published', date: monthAt(2, 10) },
  { id: 9, title: 'A Guide to Technical Interviews', category: 'Blog Posts', status: 'Scheduled', date: monthAt(3, 21) },
  { id: 10, title: 'REST API Best Practices for Beginners', category: 'Blog Posts', status: 'Published', date: monthAt(5, 15) },

  // Announcements (5)
  { id: 11, title: 'Next Cohort Enrollment Is Open', category: 'Announcements', status: 'Scheduled', date: dateAt(2) },
  { id: 12, title: 'Live Workshop: Build Your First API', category: 'Announcements', status: 'Published', date: dateAt(5) },
  { id: 13, title: 'Meet Our New Cloud Instructors', category: 'Announcements', status: 'Published', date: monthAt(1, 20) },
  { id: 14, title: 'Weekend Career & Resume Clinic', category: 'Announcements', status: 'Draft', date: monthAt(2, 6) },
  { id: 15, title: 'Scholarship Applications Now Open', category: 'Announcements', status: 'Scheduled', date: monthAt(4, 8) },

  // Testimonials (5)
  { id: 16, title: 'From Career Switcher to Software Engineer', category: 'Testimonials', status: 'Published', date: dateAt(3) },
  { id: 17, title: 'How I Landed a Data Analyst Role', category: 'Testimonials', status: 'Published', date: monthAt(1, 5) },
  { id: 18, title: 'My First AWS Cloud Certification', category: 'Testimonials', status: 'Published', date: monthAt(3, 6) },
  { id: 19, title: 'Hands-On Labs That Built My Confidence', category: 'Testimonials', status: 'Published', date: monthAt(4, 14) },
  { id: 20, title: 'From Bootcamp Grad to Junior Developer', category: 'Testimonials', status: 'Draft', date: monthAt(5, 22) },
]

function loadEntries(): Entry[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_ENTRIES_KEY)
    if (!raw) return initialEntries
    const parsed = JSON.parse(raw) as Array<Omit<Entry, 'date' | 'createdOn'> & { date: string; createdOn?: string }>
    if (!Array.isArray(parsed)) return initialEntries
    return parsed.map((item) => ({
      ...item,
      date: new Date(item.date),
      createdOn: item.createdOn ? new Date(item.createdOn) : undefined,
    }))
  } catch {
    return initialEntries
  }
}

function loadAdminName(): string {
  try {
    const storedName = window.localStorage.getItem(STORAGE_NAME_KEY)
    if (!storedName || /^alex(?:\s+(morgan|shob))?$/i.test(storedName.trim())) {
      window.localStorage.setItem(STORAGE_NAME_KEY, 'Shobika')
      return 'Shobika'
    }
    return storedName
  } catch {
    return 'Shobika'
  }
}

const panel = 'rounded-[15px] border border-[#e8e5f0] bg-white shadow-[0_2px_4px_#2c205805]'
const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-[9px] px-4 text-sm font-semibold transition-colors'
const primary = `${button} bg-[#7255d9] text-white hover:bg-[#6043c4]`
const secondary = `${button} border border-[#e6e2ef] bg-white text-[#39324e] hover:bg-[#f5f2ff]`
const iconButton = 'relative grid size-11 shrink-0 place-items-center rounded-[9px] text-[#544b68] hover:bg-[#f2edff]'

const renderIcon = (name: IconName, size?: number) => <Icon name={name} size={size} />

function HeroArt() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 400 145"
      className="pointer-events-none absolute inset-y-0 right-0 hidden h-full w-[400px] xl:block"
      fill="none"
    >
      <defs>
        <linearGradient id="hero-orbit" x1="35" y1="110" x2="380" y2="5" gradientUnits="userSpaceOnUse">
          <stop stopColor="#b5a2f3" stopOpacity="0" />
          <stop offset="1" stopColor="#a891f2" stopOpacity=".66" />
        </linearGradient>
        <linearGradient id="hero-card" x1="157" y1="23" x2="291" y2="128" gradientUnits="userSpaceOnUse">
          <stop stopColor="white" />
          <stop offset="1" stopColor="#eee7ff" />
        </linearGradient>
        <pattern id="hero-grid" width="16" height="16" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1" fill="#987be8" fillOpacity=".48" />
        </pattern>
      </defs>
      <path d="M339 16h48v65h-48zM112 87h64v48h-64z" fill="url(#hero-grid)" />
      <ellipse cx="267" cy="79" rx="151" ry="48" transform="rotate(-17 267 79)" stroke="url(#hero-orbit)" />
      <ellipse cx="267" cy="79" rx="168" ry="62" transform="rotate(-17 267 79)" stroke="url(#hero-orbit)" />
      <g transform="rotate(14 250 74)">
        <rect x="209" y="28" width="98" height="109" rx="12" fill="#b8a5f1" />
        <rect x="209.5" y="28.5" width="97" height="108" rx="11.5" stroke="white" strokeOpacity=".63" />
        <path d="M263 104h27m-27 8h19" stroke="#f4edff" strokeWidth="3" strokeLinecap="round" />
      </g>
      <g transform="rotate(-12 239 72)">
        <rect x="187" y="17" width="99" height="111" rx="12" fill="url(#hero-card)" stroke="white" />
        <rect x="201" y="31" width="70" height="48" rx="7" fill="#e5d9ff" />
        <path
          d="m216 52 20-9 20 9-20 9-20-9Zm7 4v9c8 5 18 5 26 0v-9m7-4v9"
          stroke="#7255d9"
          strokeWidth="2"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <path d="M202 92h58m-58 10h42m-42 10h30" stroke="#b29be9" strokeWidth="3" strokeLinecap="round" />
      </g>
      <path d="M332 63v20m-10-10h20M172 31v14m-7-7h14m155 72v10m-5-5h10" stroke="#8f71e4" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="360" cy="96" r="3" fill="#9a7de6" />
      <circle cx="150" cy="68" r="3" fill="#b19aec" />
    </svg>
  )
}

function Analytics({ entries }: { entries: Entry[] }) {
  const [range, setRange] = useState(6)
  const [active, setActive] = useState<number | null>(null)
  const months = Array.from({ length: range }, (_, i) => {
    const date = new Date(today.getFullYear(), today.getMonth() - range + 1 + i, 1)
    const items = entries.filter((e) => {
      const created = e.createdOn ?? e.date
      return created.getFullYear() === date.getFullYear() && created.getMonth() === date.getMonth()
    })
    return {
      label: date.toLocaleString('en-US', { month: 'short' }),
      all: items.length,
      published: items.filter((e) => e.status === 'Published').length,
    }
  })
  const step = Math.max(2, Math.ceil(Math.max(1, ...months.map((m) => m.all)) / 4))
  const max = step * 4

  return (
    <section className={`${panel} min-w-0 px-5 pt-4 pb-4`} aria-label="Content analytics">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-[18px] font-bold tracking-[-.025em]">Content Analytics</h2>
          <p className="mt-0.5 text-sm text-muted">Monthly content by creation date</p>
        </div>
        <label className="relative flex min-h-11 items-center gap-2 rounded-lg border border-line px-3 text-sm font-semibold text-muted">
          <Icon name="calendar" size={15} />
          <select
            aria-label="Analytics date range"
            value={range}
            onChange={(e) => {
              setRange(Number(e.target.value))
              setActive(null)
            }}
            className="bg-white text-ink"
          >
            <option value={6}>Last 6 months</option>
            <option value={3}>Last 3 months</option>
          </select>
        </label>
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
        <span className="flex items-center gap-2">
          <i className="size-2.5 rounded-full bg-accent" />
          Created
        </span>
        <span className="flex items-center gap-2">
          <i className="size-2.5 rounded-full bg-[#c6b5f5]" />
          Published
        </span>
      </div>
      <div className="mt-3 grid grid-cols-[29px_minmax(0,1fr)] pb-6">
        <div className="relative h-[100px] text-xs text-muted">
          {[4, 3, 2, 1, 0].map((n, i) => (
            <span key={n} className="absolute right-2 -translate-y-1/2" style={{ top: `${i * 25}%` }}>
              {n * step}
            </span>
          ))}
        </div>
        <div className="relative flex h-[100px]">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="pointer-events-none absolute inset-x-0 border-t border-[#ece9f3]" style={{ top: `${i * 25}%` }} />
          ))}
          {months.map((m, i) => (
            <div key={m.label} className="relative min-w-0 flex-1">
              <button
                type="button"
                aria-label={`${m.label}: ${m.all} created, ${m.published} published`}
                aria-pressed={active === i}
                onClick={() => setActive(active === i ? null : i)}
                className="group flex h-full w-full items-end justify-center gap-[7%] rounded-sm hover:bg-[#f7f4ff]/60"
              >
                <span className="w-[22%] max-w-7 rounded-t-[4px] bg-accent" style={{ height: `${(m.all / max) * 100}%` }} />
                <span className="w-[22%] max-w-7 rounded-t-[4px] bg-[#c6b5f5]" style={{ height: `${(m.published / max) * 100}%` }} />
                <span className="pointer-events-none absolute top-full pt-1 text-xs font-medium text-muted">{m.label}</span>
                <span
                  className={`pointer-events-none absolute bottom-[82%] z-10 whitespace-nowrap rounded-md bg-sidebar px-2 py-1 text-xs text-white ${
                    active === i ? 'block' : 'hidden group-hover:block group-focus-visible:block'
                  }`}
                >
                  {m.all} created · {m.published} published
                </span>
              </button>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function Publishing({ entries }: { entries: Entry[] }) {
  const totals = statuses.map((s) => entries.filter((e) => e.status === s.label).length)
  let end = 0
  const gradient = statuses
    .map((s, i) => {
      const start = end
      end += (totals[i] / (entries.length || 1)) * 100
      return `${s.color} ${start}% ${end}%`
    })
    .join(', ')

  return (
    <section className={`${panel} px-5 py-4`}>
      <h2 className="text-[18px] font-bold tracking-[-.025em]">Publishing Status</h2>
      <p className="mt-0.5 text-sm text-muted">A snapshot of your content library</p>
      <div className="mt-3 flex flex-wrap items-center gap-4 lg:gap-4 xl:gap-5">
        <div
          className="mx-auto grid size-[122px] shrink-0 place-items-center rounded-full sm:mx-0"
          style={{ background: `conic-gradient(${gradient})` }}
          aria-label={`${entries.length} total items`}
        >
          <div className="grid size-[94px] content-center justify-items-center rounded-full bg-white">
            <b className="text-[27px] leading-none tracking-[-.045em]">{entries.length}</b>
            <span className="mt-1 text-xs font-medium text-muted">Total items</span>
          </div>
        </div>
        <ul className="min-w-[116px] flex-1 space-y-3">
          {statuses.map((s, i) => (
            <li key={s.label} className="flex items-center gap-2 text-sm text-muted">
              <i className="size-2.5 shrink-0 rounded-full" style={{ background: s.color }} />
              <span>{s.label}</span>
              <b className="ml-auto text-ink">{totals[i]}</b>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

export default function App() {
  const [page, setPage] = useState('Dashboard')
  const [entries, setEntries] = useState<Entry[]>(loadEntries)
  const [query, setQuery] = useState('')
  const [dialog, setDialog] = useState<Entry | 'new' | null>(null)
  const [popover, setPopover] = useState<'profile' | 'notifications' | null>(null)
  const [seen, setSeen] = useState(false)
  const [menu, setMenu] = useState(false)
  const [name, setName] = useState(loadAdminName)
  const [notice, setNotice] = useState('')
  const [assets, setAssets] = useState<string[]>([])
  const search = useRef<HTMLInputElement>(null)

  const dashboard = page === 'Dashboard'
  const category = categories.find((c) => c.label === page)
  const filtering = query.trim().length > 0
  const sorted = [...entries].sort(
    (a, b) => +b.date - +a.date || (a.id <= 4 && b.id > 4 ? -1 : b.id <= 4 && a.id > 4 ? 1 : b.id - a.id),
  )
  const results = sorted.filter(
    (e) =>
      (filtering || !category || e.category === category.label) &&
      `${e.title} ${e.category} ${e.status}`.toLowerCase().includes(query.trim().toLowerCase()),
  )
  const latest = sorted[0]
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((n) => n[0])
    .join('')

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_ENTRIES_KEY, JSON.stringify(entries))
    } catch {
      // ignore storage errors
    }
  }, [entries])

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_NAME_KEY, name)
    } catch {
      // ignore storage errors
    }
  }, [name])

  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && !dialog) {
        e.preventDefault()
        search.current?.focus()
      }
      if (e.key === 'Escape') {
        setPopover(null)
        setMenu(false)
      }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [dialog])

  function navigate(next: string) {
    setPage(next)
    setQuery('')
    setMenu(false)
    setPopover(null)
    setNotice('')
  }

  function save(title: string, kind: Category, status: Status) {
    setEntries((previous) => {
      const nextId = previous.length ? Math.max(...previous.map((e) => e.id)) + 1 : 1
      const item: Entry = {
        id: dialog && dialog !== 'new' ? dialog.id : nextId,
        title,
        category: kind,
        status,
        date: new Date(),
        createdOn: dialog && dialog !== 'new' ? dialog.createdOn ?? dialog.date : new Date(),
      }
      return [item, ...previous.filter((e) => e.id !== item.id)]
    })
    setNotice(dialog === 'new' ? 'Content added.' : 'Changes saved.')
    setDialog(null)
  }

  function remove(id: number) {
    setEntries((previous) => previous.filter((e) => e.id !== id))
    setNotice('Content deleted.')
    setDialog(null)
  }

  const nav: { title: string; items: { label: string; icon: IconName }[] }[] = [
    { title: 'Workspace', items: [{ label: 'Dashboard', icon: 'dashboard' }, ...categories] },
    { title: 'Management', items: [{ label: 'Media Library', icon: 'media' }, { label: 'Settings', icon: 'settings' }] },
  ]

  return (
    <div className="min-h-screen bg-canvas text-ink lg:grid lg:grid-cols-[240px_minmax(0,1fr)]">
      <a href="#main" className="sr-only z-50 rounded bg-white p-3 focus:not-sr-only focus:fixed">
        Skip to content
      </a>

      <Sidebar<IconName>
        page={page}
        nav={nav}
        menu={menu}
        setMenu={setMenu}
        navigate={navigate}
        renderIcon={renderIcon}
      />

      <div className="min-w-0">
        <Header
          page={page}
          query={query}
          setQuery={setQuery}
          searchRef={search}
          menu={menu}
          setMenu={setMenu}
          popover={popover}
          setPopover={setPopover}
          seen={seen}
          setSeen={setSeen}
          name={name}
          initials={initials}
          latestTitle={latest?.title}
          navigate={navigate}
          iconButton={iconButton}
          panel={panel}
          secondary={secondary}
          renderIcon={renderIcon}
        />

        <main id="main" className="mx-auto max-w-[1600px] space-y-4 px-4 py-5 lg:px-7">
          {dashboard && !filtering && (
            <>
              <section className="relative isolate overflow-hidden rounded-[15px] border border-[#e5dbfb] bg-linear-to-r from-[#f1ebff] to-[#eae0fb] px-5 py-[18px] md:px-6">
                <HeroArt />
                <div className="relative w-fit">
                  <p className="flex items-center gap-2 text-xs font-bold tracking-[.13em] text-[#5d428f] uppercase">
                    <span className="h-px w-4 bg-[#8b6bcc]" />
                    Rayy Academy CMS
                  </p>
                  <h1 className="mt-1 text-[30px] font-extrabold leading-tight tracking-[-.045em] sm:text-[36px]">
                    Dashboard Overview
                  </h1>
                  <p className="mt-1.5 max-w-[365px] text-sm leading-5 text-[#52466c] md:max-w-none">
                    Welcome back, {name.split(' ')[0]}! Here’s what’s happening across your content today.
                  </p>
                </div>
                <button
                  type="button"
                  className={`${primary} relative mt-3 shadow-[0_3px_8px_#6244b934]`}
                  onClick={() => setDialog('new')}
                >
                  <Icon name="plus" size={17} />
                  Add New Content
                </button>
              </section>

              <section aria-label="Content totals" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {categories.map((c) => {
                  const items = entries.filter((e) => e.category === c.label)
                  const fresh = items.filter((e) => {
                    const created = e.createdOn ?? e.date
                    return created.getMonth() === today.getMonth() && created.getFullYear() === today.getFullYear()
                  }).length
                  return (
                    <StatCard
                      key={c.label}
                      metric={c.metric}
                      count={items.length}
                      fresh={fresh}
                      tone={c.tone}
                      icon={c.icon}
                      panel={panel}
                      onClick={() => navigate(c.label)}
                      renderIcon={renderIcon}
                    />
                  )
                })}
              </section>

              <div className="grid gap-3 lg:grid-cols-[minmax(0,2.15fr)_minmax(0,1fr)]">
                <Analytics entries={entries} />
                <Publishing entries={entries} />
              </div>
            </>
          )}

          {(dashboard || category || page === 'All Content' || filtering) && (
            <ContentTable
              heading={filtering ? 'Search Results' : dashboard ? 'Recent Content' : page}
              subtitle={
                filtering
                  ? `${results.length} matching ${results.length === 1 ? 'item' : 'items'}`
                  : dashboard
                    ? 'The latest updates across your workspace'
                    : `${results.length} content items`
              }
              entries={results}
              dashboard={dashboard}
              filtering={filtering}
              categories={categories}
              statuses={statuses}
              formatDate={formatDate}
              panel={panel}
              primary={primary}
              iconButton={iconButton}
              onViewAll={() => navigate('All Content')}
              onAddNew={() => setDialog('new')}
              onEdit={(entry) => setDialog(entry)}
              renderIcon={renderIcon}
            />
          )}

          {page === 'Settings' && !filtering && (
            <section className={`${panel} max-w-xl p-5`}>
              <h1 className="text-xl font-bold">Settings</h1>
              <p className="mt-1 text-sm text-muted">Update your display name for this workspace.</p>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  const newName = String(new FormData(e.currentTarget).get('name')).trim()
                  if (newName) {
                    setName(newName)
                    setNotice('Profile updated.')
                  }
                }}
                className="mt-4 grid gap-3"
              >
                <label className="grid gap-1 text-sm font-semibold">
                  Display name
                  <input
                    name="name"
                    required
                    maxLength={60}
                    defaultValue={name}
                    className="min-h-11 rounded-lg border border-line px-3 font-normal"
                  />
                </label>
                <button type="submit" className={`${primary} justify-self-start`}>
                  Save Settings
                </button>
              </form>
            </section>
          )}

          {page === 'Media Library' && !filtering && (
            <section className={`${panel} p-5`}>
              <h1 className="text-xl font-bold">Media Library</h1>
              <p className="mt-1 text-sm text-muted">
                Select files to list them in this preview. Files are not uploaded.
              </p>
              <input
                type="file"
                multiple
                aria-label="Select media files"
                className="mt-4 max-w-full text-sm file:mr-3 file:min-h-11 file:rounded-lg file:border file:border-line file:bg-[#f5f1ff] file:px-3 file:text-ink"
                onChange={(e) => {
                  setAssets((prev) => [...prev, ...Array.from(e.target.files ?? [], (file) => file.name)])
                  e.target.value = ''
                }}
              />
              <ul className="mt-3 divide-y divide-line text-sm">
                {assets.map((asset, i) => (
                  <li key={`${asset}-${i}`} className="flex items-center justify-between gap-2">
                    <span className="break-all py-2">{asset}</span>
                    <button
                      type="button"
                      className={iconButton}
                      aria-label={`Remove ${asset}`}
                      onClick={() => setAssets((prev) => prev.filter((_, j) => j !== i))}
                    >
                      <Icon name="close" size={16} />
                    </button>
                  </li>
                ))}
              </ul>
              {!assets.length && <p className="text-sm text-muted">No files selected.</p>}
            </section>
          )}
        </main>
      </div>

      {notice && (
        <div role="status" className={`${panel} fixed right-4 bottom-4 z-20 flex items-center gap-3 px-4 text-sm font-semibold`}>
          {notice}
          <button type="button" aria-label="Dismiss message" className={iconButton} onClick={() => setNotice('')}>
            <Icon name="close" size={16} />
          </button>
        </div>
      )}

      {dialog && (
        <ContentEditor
          entry={dialog === 'new' ? null : dialog}
          category={category?.label ?? 'Courses'}
          categories={categories}
          statuses={statuses}
          close={() => setDialog(null)}
          save={save}
          remove={remove}
          primary={primary}
          secondary={secondary}
          iconButton={iconButton}
          renderIcon={renderIcon}
        />
      )}
    </div>
  )
}
