import { useEffect, useMemo, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  CalendarCheck,
  Download,
  Lightbulb,
  LayoutDashboard,
  LogOut,
  MonitorSmartphone,
  Menu,
  Nfc,
  Search,
  Target,
  Users,
  Wallet,
} from 'lucide-react'
import { useAuth } from '../lib/auth'
import { exportAll, useTable } from '../lib/db'
import { PushToggle } from './PushToggle'
import { today } from '../lib/format'
import { DEMO_MODE } from '../lib/supabase'
import { Avatar } from './ui'

const NAV = [
  { to: '/', label: 'Painel', icon: LayoutDashboard, end: true },
  { to: '/clientes', label: 'Clientes', icon: Users },
  { to: '/sites', label: 'Sites', icon: MonitorSmartphone },
  { to: '/nfc', label: 'Vendas NFC', icon: Nfc },
  { to: '/prospeccao', label: 'Prospecção', icon: Target },
  { to: '/agenda', label: 'Agenda', icon: CalendarCheck, badge: true },
  { to: '/ideias', label: 'Ideias', icon: Lightbulb },
  { to: '/financeiro', label: 'Financeiro', icon: Wallet },
]

export function Layout() {
  const { partner, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState(false)
  const loc = useLocation()
  const tasks = useTable('tasks')
  const late = tasks.rows.filter((t) => !t.done && t.due_date && t.due_date <= today() && (t.assignee === partner?.id || t.assignee === 'todos')).length

  useEffect(() => setOpen(false), [loc.pathname])

  // No celular as tabelas viram cartões: cada célula recebe o nome da coluna
  useEffect(() => {
    const label = () =>
      document.querySelectorAll('table.table').forEach((t) => {
        const heads = [...t.querySelectorAll('thead th')].map((th) => th.textContent?.trim() ?? '')
        t.querySelectorAll('tbody tr').forEach((tr) =>
          [...tr.children].forEach((td, i) => {
            const l = heads[i] ?? ''
            if (td.getAttribute('data-label') !== l) td.setAttribute('data-label', l)
          }),
        )
      })
    label()
    const mo = new MutationObserver(label)
    mo.observe(document.body, { childList: true, subtree: true })
    return () => mo.disconnect()
  }, [])
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearch(true)
      }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [])

  const backup = async () => {
    const data = await exportAll()
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `3sure-backup-${today()}.json`
    a.click()
  }

  return (
    <div className="shell">
      <aside className={`sidebar${open ? ' open' : ''}`}>
        <div className="brand">
          <img src="/logo-full-t.png" alt="3Sure — Tecnologia e Inovação" />
          <div className="tagline">Painel dos sócios</div>
        </div>
        <button className="btn sm" style={{ justifyContent: 'flex-start', color: 'var(--text-3)' }} onClick={() => setSearch(true)}>
          <Search size={15} /> Buscar… <span className="spacer" />
          <kbd>Ctrl K</kbd>
        </button>
        <nav className="nav">
          <div className="nav-section">Gestão</div>
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end}>
              <n.icon size={18} />
              {n.label}
              {n.badge && late > 0 && <span className="count" title="Tarefas suas para hoje ou atrasadas">{late}</span>}
            </NavLink>
          ))}
        </nav>
        {DEMO_MODE && (
          <div className="alert info small" style={{ marginTop: 12 }}>
            Modo demonstração: os dados ficam só neste navegador.
          </div>
        )}
        <div className="sidebar-foot">
          <Avatar id={partner?.id} />
          <div className="who">
            <b>{partner?.short}</b>
            <span>Sócio 3Sure</span>
          </div>
          <PushToggle />
          <button className="btn icon ghost" title="Baixar backup (JSON)" onClick={backup}>
            <Download size={17} />
          </button>
          <button className="btn icon ghost" title="Sair" onClick={signOut}>
            <LogOut size={17} />
          </button>
        </div>
      </aside>
      {open && <div className="scrim" onClick={() => setOpen(false)} />}
      <div style={{ minWidth: 0 }}>
        <div className="topbar">
          <button className="btn icon" onClick={() => setOpen(true)} aria-label="Menu">
            <Menu size={18} />
          </button>
          <img src="/logo-full-t.png" alt="3Sure" />
          <span className="spacer" />
          <button className="btn icon" onClick={() => setSearch(true)} aria-label="Buscar">
            <Search size={18} />
          </button>
        </div>
        <main className="main">
          <Outlet />
        </main>
      </div>
      {search && <GlobalSearch onClose={() => setSearch(false)} />}
    </div>
  )
}

function GlobalSearch({ onClose }: { onClose: () => void }) {
  const nav = useNavigate()
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const clients = useTable('clients').rows
  const tasks = useTable('tasks').rows
  const ideas = useTable('ideas').rows
  const leads = useTable('leads').rows
  const sites = useTable('sites').rows

  const results = useMemo(() => {
    const s = q.trim().toLowerCase()
    const pages = NAV.map((n) => ({ kind: 'Página', label: n.label, to: n.to }))
    if (!s) return pages
    const m = (x: string) => x?.toLowerCase().includes(s)
    return [
      ...pages.filter((p) => m(p.label)),
      ...clients.filter((c) => m(c.name) || m(c.contact_name) || m(c.instagram)).map((c) => ({ kind: 'Cliente', label: c.name, to: `/clientes?id=${c.id}` })),
      ...sites.filter((w) => m(w.name) || m(w.site_url) || m(w.client_panel_url) || m(w.admin_panel_url)).map((w) => ({ kind: 'Site', label: w.name, to: `/sites?id=${w.id}` })),
      ...leads.filter((l) => m(l.business) || m(l.instagram)).map((l) => ({ kind: 'Lead', label: l.business, to: `/prospeccao?id=${l.id}` })),
      ...tasks.filter((t) => m(t.title)).map((t) => ({ kind: 'Tarefa', label: t.title, to: `/agenda?id=${t.id}` })),
      ...ideas.filter((i) => m(i.title) || m(i.description)).map((i) => ({ kind: 'Ideia', label: i.title, to: `/ideias?id=${i.id}` })),
    ].slice(0, 30)
  }, [q, clients, tasks, ideas, leads, sites])

  const go = (to: string) => {
    nav(to)
    onClose()
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal palette">
        <input
          autoFocus
          placeholder="Buscar clientes, tarefas, ideias, leads…"
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setSel(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose()
            if (e.key === 'ArrowDown') setSel((s) => Math.min(s + 1, results.length - 1))
            if (e.key === 'ArrowUp') setSel((s) => Math.max(s - 1, 0))
            if (e.key === 'Enter' && results[sel]) go(results[sel].to)
          }}
        />
        <div className="results">
          {results.length === 0 && <div className="empty">Nada encontrado.</div>}
          {results.map((r, i) => (
            <div key={r.kind + r.to} className={`res${i === sel ? ' on' : ''}`} onMouseEnter={() => setSel(i)} onClick={() => go(r.to)}>
              {r.label}
              <small>{r.kind}</small>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export function PageHead({ title, sub, actions }: { title: string; sub?: string; actions?: React.ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </div>
  )
}

