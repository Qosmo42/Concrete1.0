import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Copy, ExternalLink, GitBranch, Globe, LayoutDashboard, Plus, Search, ShieldCheck, Trash2, MonitorSmartphone } from 'lucide-react'
import { PageHead } from '../components/Layout'
import { Avatar, Empty, Field, Modal, PartnerSelect, useForm, useRun, useToast } from '../components/ui'
import { insert, remove, update, useTable } from '../lib/db'
import { timeAgo } from '../lib/format'
import { SEGMENTS } from '../lib/options'
import { useAuth } from '../lib/auth'
import type { Site, SiteStatus } from '../lib/types'

export const SITE_STATUS: { id: SiteStatus; label: string; cls: string }[] = [
  { id: 'prototipo', label: 'Protótipo', cls: 'info' },
  { id: 'desenvolvimento', label: 'Em desenvolvimento', cls: 'warn' },
  { id: 'aprovacao', label: 'Aguardando aprovação', cls: 'gold' },
  { id: 'no_ar', label: 'No ar', cls: 'ok' },
  { id: 'pausado', label: 'Pausado', cls: '' },
]

/** Os 3 tipos de página que todo projeto da 3Sure tem */
const LINKS = [
  { key: 'site_url', label: 'Site do cliente', plural: 'Sites dos clientes', hint: 'Página pública que o cliente final acessa', icon: Globe },
  { key: 'client_panel_url', label: 'Painel do cliente', plural: 'Painéis dos clientes', hint: 'Área do dono do estabelecimento', icon: LayoutDashboard },
  { key: 'admin_panel_url', label: 'Painel administrativo', plural: 'Painéis administrativos', hint: 'Administração do sistema (uso da 3Sure)', icon: ShieldCheck },
] as const
type LinkKey = (typeof LINKS)[number]['key']

const host = (u: string) => {
  try {
    return new URL(u).host + new URL(u).pathname.replace(/\/$/, '')
  } catch {
    return u
  }
}
const normalizeUrl = (u: string) => {
  const t = (u || '').trim()
  if (!t) return ''
  return /^https?:\/\//i.test(t) ? t : `https://${t}`
}

export function Sites() {
  const { rows, loaded } = useTable('sites')
  const clients = useTable('clients').rows
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState<SiteStatus | 'todos'>('todos')
  const [view, setView] = useState<'projetos' | LinkKey>('projetos')
  const [editing, setEditing] = useState<Site | 'new' | null>(null)

  useEffect(() => {
    const id = params.get('id')
    if (id && rows.length) {
      const c = rows.find((r) => r.id === id)
      if (c) setEditing(c)
      setParams({}, { replace: true })
    }
  }, [params, rows, setParams])

  const list = useMemo(() => {
    const s = q.toLowerCase()
    return rows
      .filter((x) => status === 'todos' || x.status === status)
      .filter((x) => !s || [x.name, x.segment, x.site_url, x.client_panel_url, x.admin_panel_url].some((v) => v?.toLowerCase().includes(s)))
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [rows, q, status])

  const copy = async (u: string) => {
    await navigator.clipboard.writeText(u)
    toast('Link copiado')
  }

  const count = (s: SiteStatus) => rows.filter((r) => r.status === s).length

  return (
    <>
      <PageHead
        title="Sites dos clientes"
        sub="Cada projeto com seus 3 links: site do cliente, painel do cliente e painel administrativo."
        actions={
          <button className="btn primary" onClick={() => setEditing('new')}>
            <Plus size={17} /> Novo site
          </button>
        }
      />

      <div className="row wrap small" style={{ gap: 20, marginBottom: 16 }}>
        <span className="text-2">
          Projetos: <b style={{ color: 'var(--text)' }}>{rows.length}</b>
        </span>
        <span className="text-2">
          No ar: <b style={{ color: 'var(--ok)' }}>{count('no_ar')}</b>
        </span>
        <span className="text-2">
          Protótipos: <b style={{ color: 'var(--text)' }}>{count('prototipo')}</b>
        </span>
        <span className="text-2">
          Em desenvolvimento: <b style={{ color: 'var(--text)' }}>{count('desenvolvimento') + count('aprovacao')}</b>
        </span>
      </div>

      <div className="toolbar">
        <div className="seg">
          <button className={view === 'projetos' ? 'on' : ''} onClick={() => setView('projetos')}>
            Por projeto
          </button>
          {LINKS.map((l) => (
            <button key={l.key} className={view === l.key ? 'on' : ''} onClick={() => setView(l.key)}>
              {l.plural}
            </button>
          ))}
        </div>
        <div className="search field">
          <Search size={16} />
          <input placeholder="Buscar empresa ou link…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input" style={{ width: 'auto' }} value={status} onChange={(e) => setStatus(e.target.value as SiteStatus | 'todos')}>
          <option value="todos">Todos os status</option>
          {SITE_STATUS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {loaded && list.length === 0 ? (
        <div className="card">
          <Empty
            icon={<MonitorSmartphone size={34} />}
            title={rows.length ? 'Nenhum site neste filtro' : 'Nenhum site cadastrado ainda'}
            text="Cadastre o projeto com o nome da empresa e os links das páginas."
            action={
              <button className="btn primary" onClick={() => setEditing('new')}>
                <Plus size={16} /> Novo site
              </button>
            }
          />
        </div>
      ) : view === 'projetos' ? (
        <div className="grid three">
          {list.map((s) => {
            const st = SITE_STATUS.find((x) => x.id === s.status)!
            const client = clients.find((c) => c.id === s.client_id)
            return (
              <div key={s.id} className="card site-card">
                <div className="row">
                  <span className={`badge ${st.cls}`}>{st.label}</span>
                  {s.segment && <span className="badge">{s.segment}</span>}
                  <span className="spacer" />
                  <Avatar id={s.owner} sm />
                </div>
                <h3 className="site-name clickable" onClick={() => setEditing(s)}>
                  {s.name}
                </h3>
                {client && <div className="small muted" style={{ marginTop: -8, marginBottom: 10 }}>Cliente: {client.name}</div>}
                <div className="stack" style={{ gap: 8 }}>
                  {LINKS.map((l) => {
                    const url = s[l.key]
                    return (
                      <div key={l.key} className={`site-link${url ? '' : ' missing'}`}>
                        <l.icon size={17} />
                        <div className="grow">
                          <b>{l.label}</b>
                          <div className="small muted ellipsis">{url ? host(url) : 'não cadastrado'}</div>
                        </div>
                        {url ? (
                          <>
                            <button className="btn icon sm ghost" title="Copiar link" onClick={() => copy(url)}>
                              <Copy size={15} />
                            </button>
                            <a className="btn icon sm" href={url} target="_blank" rel="noreferrer" title={`Abrir ${l.label.toLowerCase()}`}>
                              <ExternalLink size={15} />
                            </a>
                          </>
                        ) : (
                          <button className="btn sm ghost" onClick={() => setEditing(s)}>
                            + adicionar
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>
                <div className="row small muted" style={{ marginTop: 12 }}>
                  {s.repo_url && (
                    <a href={s.repo_url} target="_blank" rel="noreferrer" className="row" style={{ gap: 4 }}>
                      <GitBranch size={13} /> repositório
                    </a>
                  )}
                  <span className="spacer" />
                  <span>cadastrado {timeAgo(s.created_at)}</span>
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Empresa</th>
                <th>{LINKS.find((l) => l.key === view)!.label}</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.map((s) => {
                const url = s[view]
                const st = SITE_STATUS.find((x) => x.id === s.status)!
                return (
                  <tr key={s.id}>
                    <td className="clickable" onClick={() => setEditing(s)}>
                      <b>{s.name}</b>
                      <div className="small muted">{s.segment}</div>
                    </td>
                    <td>
                      {url ? (
                        <a href={url} target="_blank" rel="noreferrer">
                          {host(url)}
                        </a>
                      ) : (
                        <span className="muted small">não cadastrado</span>
                      )}
                    </td>
                    <td>
                      <span className={`badge ${st.cls}`}>{st.label}</span>
                    </td>
                    <td className="num">
                      {url && (
                        <div className="row" style={{ justifyContent: 'flex-end', gap: 6 }}>
                          <button className="btn icon sm ghost" title="Copiar link" onClick={() => copy(url)}>
                            <Copy size={15} />
                          </button>
                          <a className="btn icon sm" href={url} target="_blank" rel="noreferrer" title="Abrir">
                            <ExternalLink size={15} />
                          </a>
                        </div>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {editing && <SiteForm site={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  )
}

function SiteForm({ site, onClose }: { site: Site | null; onClose: () => void }) {
  const run = useRun()
  const { partner } = useAuth()
  const clients = useTable('clients').rows
  const { v, set, bind, setV } = useForm<Partial<Site>>(
    site ?? {
      name: '',
      client_id: null,
      segment: '',
      status: 'prototipo',
      site_url: '',
      client_panel_url: '',
      admin_panel_url: '',
      repo_url: '',
      owner: partner?.id ?? null,
      notes: '',
    },
  )
  const save = async () => {
    if (!v.name?.trim()) return
    const payload = {
      ...v,
      site_url: normalizeUrl(v.site_url ?? ''),
      client_panel_url: normalizeUrl(v.client_panel_url ?? ''),
      admin_panel_url: normalizeUrl(v.admin_panel_url ?? ''),
      repo_url: normalizeUrl(v.repo_url ?? ''),
    }
    if (await run(() => (site ? update('sites', site.id, payload) : insert('sites', payload)), site ? 'Site atualizado' : 'Site cadastrado')) onClose()
  }
  return (
    <Modal
      title={site ? site.name : 'Novo site'}
      onClose={onClose}
      wide
      footer={
        <>
          {site && (
            <button
              className="btn danger"
              style={{ marginRight: 'auto' }}
              onClick={async () => {
                if (confirm(`Excluir o site "${site.name}"?`) && (await run(() => remove('sites', site.id), 'Site excluído'))) onClose()
              }}
            >
              <Trash2 size={16} /> Excluir
            </button>
          )}
          <button className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn primary" onClick={save} disabled={!v.name?.trim()}>
            Salvar
          </button>
        </>
      }
    >
      <div className="form">
        <Field label="Nome da empresa *">
          <input autoFocus {...bind('name')} />
        </Field>
        <Field label="Cliente cadastrado (opcional)">
          <select
            value={v.client_id ?? ''}
            onChange={(e) => {
              const c = clients.find((x) => x.id === e.target.value)
              setV((s) => ({ ...s, client_id: c?.id ?? null, name: s.name || c?.name || '', segment: s.segment || c?.segment || '' }))
            }}
          >
            <option value="">— Ainda não é cliente (protótipo) —</option>
            {clients
              .slice()
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
        </Field>
        <Field label="Segmento">
          <select {...bind('segment')}>
            <option value="">—</option>
            {SEGMENTS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="Status">
          <select {...bind('status')}>
            {SITE_STATUS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </Field>
        {LINKS.map((l) => (
          <Field key={l.key} label={`${l.label} — ${l.hint}`} full>
            <input type="url" inputMode="url" placeholder="https://" value={v[l.key] ?? ''} onChange={(e) => set(l.key)(e.target.value)} />
          </Field>
        ))}
        <Field label="Repositório no GitHub (opcional)">
          <input placeholder="https://github.com/3sure-equipe/…" {...bind('repo_url')} />
        </Field>
        <Field label="Sócio responsável">
          <PartnerSelect value={v.owner ?? null} onChange={set('owner')} allowNone />
        </Field>
        <Field label="Observações" full>
          <textarea placeholder="Pedidos do cliente, próximos ajustes, onde está hospedado… (não guarde senhas aqui)" {...bind('notes')} />
        </Field>
      </div>
    </Modal>
  )
}
