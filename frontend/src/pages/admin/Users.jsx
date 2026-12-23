import { useCallback, useEffect, useState } from 'react'
import ConfirmDialog from '../../components/ConfirmDialog'
import { Empty, ErrorState, Loading } from '../../components/States'
import { api } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { useFetch } from '../../lib/useFetch'
import UserImport from './UserImport'

const ROLE_CLASS = { super_admin: 'badge-red', admin: 'badge-amber', content_editor: 'badge-amber', moderator: 'badge-cyan', professor: 'badge-cyan', student: 'badge-green' }
const ACTION_LABELS = {
  'user.create': 'Compte créé', 'user.update': 'Profil modifié', 'user.block': 'Compte bloqué', 'user.unblock': 'Compte débloqué',
  'user.role_change': 'Rôle modifié', 'user.delete': 'Compte supprimé', 'user.reset_link': 'Lien de mot de passe généré',
  'user.force_logout': 'Déconnexion forcée', 'user.photo_update': 'Photo modifiée', 'account.register': 'Inscription',
  'account.password_change': 'Mot de passe changé', 'account.password_reset': 'Mot de passe réinitialisé',
  'account.invite_accepted': 'Invitation acceptée', 'account.profile_update': 'Profil modifié (par l’utilisateur)',
  'account.reset_requested': 'Réinitialisation demandée',
}
export const actionLabel = (a) => ACTION_LABELS[a] || a
const fmt = (d) => (d ? new Date(d).toLocaleString() : '—')

function CopyLink({ link, note }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="alert alert-warn stack" style={{ gap: '0.5rem' }}>
      <span>{note}</span>
      <div className="copy-box">
        <input className="input" readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Lien à transmettre" />
        <button type="button" className="btn btn-sm" onClick={() => navigator.clipboard?.writeText(link).then(() => setCopied(true))}>{copied ? 'Copié ✓' : 'Copier'}</button>
      </div>
    </div>
  )
}

function ProfileFields({ form, set, role }) {
  return (
    <>
      <div className="form-grid">
        <label className="field">Nom complet *<input className="input" required value={form.full_name || ''} onChange={set('full_name')} /></label>
        <label className="field">Identifiant *<input className="input" required value={form.username || ''} onChange={set('username')} /></label>
        <label className="field">Email<input className="input" type="email" value={form.email || ''} onChange={set('email')} /></label>
        <label className="field">Établissement<input className="input" value={form.school || ''} onChange={set('school')} /></label>
        {role === 'student' ? (
          <>
            <label className="field">Classe<input className="input" value={form.class_name || ''} onChange={set('class_name')} /></label>
            <label className="field">Code Massar (non vérifié)<input className="input" value={form.massar_code || ''} onChange={set('massar_code')} /></label>
          </>
        ) : (
          <>
            <label className="field">Matière<input className="input" value={form.subject || ''} onChange={set('subject')} /></label>
            <label className="field">Email de contact<input className="input" type="email" value={form.contact_email || ''} onChange={set('contact_email')} /></label>
            <label className="field">Téléphone<input className="input" value={form.phone || ''} onChange={set('phone')} /></label>
            <label className="field">Modules assignés (séparés par des virgules)<input className="input" value={form.assigned_modules || ''} onChange={set('assigned_modules')} /></label>
            <label className="field">Classes assignées (séparées par des virgules)<input className="input" value={form.assigned_classes || ''} onChange={set('assigned_classes')} /></label>
          </>
        )}
      </div>
      {role !== 'student' && <label className="field">Biographie<textarea className="textarea" rows={3} value={form.bio || ''} onChange={set('bio')} /></label>}
    </>
  )
}

function CreateUser({ meta, onClose, onCreated }) {
  const [form, setForm] = useState({ role: meta.manageable_roles.includes('professor') ? 'professor' : meta.manageable_roles[0], invite: true, school: 'Lycée Qualifiant Aït Asem' })
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const submit = async (e) => {
    e.preventDefault()
    setError(null)
    try {
      const r = await api.post('/api/admin/users', { ...form, password: form.invite ? undefined : form.password })
      setResult(r)
      onCreated()
    } catch (err) { setError(err.message) }
  }
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Créer un compte">
      <div className="card stack modal-body">
        <h2 style={{ margin: 0 }}>Nouveau compte</h2>
        {result ? (
          <>
            <div className="alert alert-ok">Compte « {result.user.username} » créé.</div>
            {result.email_sent && <div className="alert alert-ok">Invitation envoyée par email à {result.user.email}.</div>}
            {result.invite_link && <CopyLink link={result.invite_link} note="L’envoi d’emails n’est pas configuré. Transmettez ce lien d’activation (valable 7 jours) à la personne :" />}
            <div className="row" style={{ justifyContent: 'flex-end' }}><button className="btn btn-primary" onClick={onClose}>Fermer</button></div>
          </>
        ) : (
          <form className="stack" onSubmit={submit}>
            <label className="field">Rôle
              <select className="select" value={form.role} onChange={set('role')}>
                {meta.roles.filter((r) => meta.manageable_roles.includes(r.id)).map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
              </select>
            </label>
            <ProfileFields form={form} set={set} role={form.role} />
            <label className="row" style={{ gap: '0.5rem' }}>
              <input type="checkbox" checked={form.invite} onChange={set('invite')} />
              Envoyer une invitation : la personne choisit elle-même son mot de passe (recommandé, email obligatoire)
            </label>
            {!form.invite && (
              <label className="field">Mot de passe initial (à communiquer en main propre)
                <input className="input" type="password" minLength={8} required autoComplete="new-password" value={form.password || ''} onChange={set('password')} />
              </label>
            )}
            {error && <div className="alert alert-error">{error}</div>}
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn" onClick={onClose}>Annuler</button>
              <button className="btn btn-primary">Créer</button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}

function UserDrawer({ id, meta, onClose, onChanged }) {
  const { data, error, loading, reload } = useFetch(`/api/admin/users/${id}`)
  const [form, setForm] = useState(null)
  const [msg, setMsg] = useState(null)
  const [link, setLink] = useState(null)
  const [confirm, setConfirm] = useState(null)

  useEffect(() => {
    if (data) setForm({ ...data.user, assigned_modules: data.user.assigned_modules.join(', '), assigned_classes: data.user.assigned_classes.join(', ') })
  }, [data])
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && !confirm && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, confirm])

  const done = (text) => { setMsg({ type: 'ok', text }); reload(); onChanged() }
  const patch = async (body, text) => { await api.patch(`/api/admin/users/${id}`, body); done(text) }
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  const u = data?.user
  const canManage = u?.can_manage

  const save = async (e) => {
    e.preventDefault()
    const keys = ['full_name', 'username', 'email', 'school', 'class_name', 'massar_code', 'subject', 'contact_email', 'phone', 'bio', 'assigned_modules', 'assigned_classes']
    try { await patch(Object.fromEntries(keys.filter((k) => k in form).map((k) => [k, form[k] ?? ''])), 'Modifications enregistrées.') } catch (err) { setMsg({ type: 'error', text: err.message }) }
  }

  return (
    <>
      <div className="drawer-scrim" onClick={onClose} aria-hidden="true" />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label="Détails du compte">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0 }}>{u ? (u.full_name || u.username) : 'Compte'}</h2>
          <button className="btn btn-sm btn-ghost" onClick={onClose} aria-label="Fermer">✕</button>
        </div>
        {loading && !data ? <Loading /> : error ? <ErrorState error={error} onRetry={reload} /> : form && (
          <>
            <div className="row">
              <span className={`badge ${ROLE_CLASS[u.role]}`}>{u.role_label}</span>
              {u.is_active ? <span className="badge badge-green">Actif</span> : <span className="badge badge-red">Bloqué</span>}
              {u.invite_pending && <span className="badge badge-amber">Invitation en attente</span>}
            </div>
            <dl className="kv">
              <dt>Dernière connexion</dt><dd>{fmt(u.last_login_at)}</dd>
              <dt>Créé le</dt><dd>{fmt(u.created_at)}</dd>
            </dl>
            {msg && <div className={`alert alert-${msg.type}`} role="status">{msg.text}</div>}
            {link && <CopyLink link={link.link} note={`Email non configuré : transmettez ce lien à la personne (valable ${link.expires}). Il ne sera plus affiché.`} />}

            {!canManage ? (
              <div className="alert">Lecture seule : ce compte a un rôle égal ou supérieur au vôtre, ou c’est votre propre compte (modifiable depuis « Mon profil »).</div>
            ) : (
              <>
                <form className="card stack" onSubmit={save}>
                  <ProfileFields form={form} set={set} role={u.role} />
                  <div><button className="btn btn-primary btn-sm">Enregistrer</button></div>
                </form>
                {u.role !== 'student' && (
                  <label className="field">Photo de profil (JPG/PNG/WEBP, 3 Mo max)
                    <input type="file" accept="image/jpeg,image/png,image/webp" onChange={async (e) => {
                      const f = e.target.files[0]; if (!f) return
                      const fd = new FormData(); fd.append('file', f)
                      try { await api.upload(`/api/admin/users/${id}/photo`, fd); done('Photo mise à jour.') } catch (err) { setMsg({ type: 'error', text: err.message }) }
                    }} />
                  </label>
                )}
                <div className="card stack">
                  <h3 style={{ margin: 0, fontSize: '1rem' }}>Actions</h3>
                  <div className="row">
                    <label className="field" style={{ minWidth: 200 }}>Rôle
                      <select className="select" value={u.role} onChange={(e) => {
                        const role = e.target.value
                        setConfirm({ title: 'Changer le rôle ?', message: `${u.username} passera de « ${u.role_label} » à « ${meta.roles.find((r) => r.id === role).label} ». Ses sessions seront fermées.`, run: () => patch({ role }, 'Rôle modifié.') })
                      }}>
                        {meta.roles.filter((r) => meta.manageable_roles.includes(r.id) || r.id === u.role).map((r) => <option key={r.id} value={r.id} disabled={!meta.manageable_roles.includes(r.id)}>{r.label}</option>)}
                      </select>
                    </label>
                  </div>
                  <div className="row">
                    <button className="btn btn-sm" onClick={async () => {
                      try { const r = await api.post(`/api/admin/users/${id}/reset-link`); setLink(r.link ? r : null); done(r.email_sent ? 'Lien envoyé par email.' : 'Lien généré.') } catch (err) { setMsg({ type: 'error', text: err.message }) }
                    }}>{u.invite_pending ? 'Renvoyer l’invitation' : 'Réinitialiser le mot de passe'}</button>
                    <button className="btn btn-sm" onClick={() => setConfirm({ title: 'Déconnecter partout ?', message: 'Toutes les sessions ouvertes de ce compte seront fermées.', run: async () => { await api.post(`/api/admin/users/${id}/logout-everywhere`); done('Sessions fermées.') } })}>Déconnecter partout</button>
                    {u.is_active
                      ? <button className="btn btn-sm btn-danger" onClick={() => setConfirm({ title: 'Bloquer ce compte ?', message: 'La personne ne pourra plus se connecter et ses sessions seront fermées. Réversible.', danger: true, run: () => patch({ is_active: false }, 'Compte bloqué.') })}>Bloquer</button>
                      : <button className="btn btn-sm" onClick={() => patch({ is_active: true }, 'Compte débloqué.')}>Débloquer</button>}
                    <button className="btn btn-sm btn-danger" onClick={() => setConfirm({ title: 'Supprimer définitivement ?', danger: true, typeToConfirm: u.username,
                      message: 'Le compte, son historique de connexion et ses jetons seront supprimés. Les cours qu’il a créés sont conservés. Action irréversible : préférez « Bloquer » si vous hésitez.',
                      run: async (typed) => { await api.del(`/api/admin/users/${id}`, { confirm: typed }); onChanged(); onClose() } })}>Supprimer…</button>
                  </div>
                </div>
              </>
            )}

            <section className="card stack">
              <h3 style={{ margin: 0, fontSize: '1rem' }}>Historique de connexion</h3>
              {data.logins.length ? (
                <ul className="mini-log">{data.logins.map((l) => (
                  <li key={l.id}><span>{l.success ? '✓ Réussie' : `✗ Échec${l.reason === 'blocked' ? ' (compte bloqué)' : ''}`}</span><span className="faint">{l.ip} · {fmt(l.created_at)}</span></li>
                ))}</ul>
              ) : <p className="faint" style={{ margin: 0 }}>Aucune connexion.</p>}
            </section>
            <section className="card stack">
              <h3 style={{ margin: 0, fontSize: '1rem' }}>Activité</h3>
              {[...data.history, ...data.activity].length ? (
                <ul className="mini-log">{[...data.history, ...data.activity].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 40).map((a) => (
                  <li key={a.id}><span>{actionLabel(a.action)}{a.target && a.actor_id === u.id && a.target_id !== u.id ? ` → ${a.target}` : ''}</span><span className="faint">par {a.actor} · {fmt(a.created_at)}</span></li>
                ))}</ul>
              ) : <p className="faint" style={{ margin: 0 }}>Aucune activité enregistrée.</p>}
            </section>
          </>
        )}
      </aside>
      {confirm && <ConfirmDialog {...confirm} onCancel={() => setConfirm(null)} onConfirm={async (typed) => { await confirm.run(typed); setConfirm(null) }} />}
    </>
  )
}

export default function Users() {
  const { can } = useAuth()
  const meta = useFetch('/api/admin/users/meta')
  const [filters, setFilters] = useState({ q: '', role: '', status: '', page: 1 })
  const [debouncedQ, setDebouncedQ] = useState('')
  const [open, setOpen] = useState(null)
  const [creating, setCreating] = useState(false)
  const [importing, setImporting] = useState(false)
  const [selected, setSelected] = useState([])
  const [bulkNote, setBulkNote] = useState(null)
  useEffect(() => { const id = setTimeout(() => setDebouncedQ(filters.q), 250); return () => clearTimeout(id) }, [filters.q])
  const qs = new URLSearchParams({ ...(debouncedQ && { q: debouncedQ }), ...(filters.role && { role: filters.role }), ...(filters.status && { status: filters.status }), page: filters.page })
  const list = useFetch(`/api/admin/users?${qs}`)
  const refresh = useCallback(() => { list.reload(); meta.reload() }, [list, meta])

  if (meta.loading && !meta.data) return <Loading />
  if (meta.error && !meta.data) return <ErrorState error={meta.error} onRetry={meta.reload} />
  const m = meta.data
  const manage = can('users.manage')
  const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
  const pageIds = (list.data?.users || []).filter((u) => u.can_manage).map((u) => u.id)
  const allOnPage = pageIds.length > 0 && pageIds.every((id) => selected.includes(id))
  const bulk = async (action) => {
    setBulkNote(null)
    try {
      const r = await api.post('/api/admin/users/bulk', { action, ids: selected })
      setBulkNote({ ok: true, text: `${r.done} compte(s) traité(s)${r.skipped.length ? ` · ignorés : ${r.skipped.join(', ')}` : ''}.` })
      setSelected([]); refresh()
    } catch (e) { setBulkNote({ ok: false, text: e.message }) }
  }
  const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.per_page)) : 1

  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <header className="page-head row" style={{ justifyContent: 'space-between' }}>
        <div>
          <h1>Utilisateurs</h1>
          <p className="muted" style={{ margin: 0 }}>
            {m.roles.map((r) => `${m.counts[r.id] || 0} ${r.label.toLowerCase()}${(m.counts[r.id] || 0) > 1 ? 's' : ''}`).join(' · ')}
          </p>
        </div>
        {manage && (
          <div className="row" style={{ gap: '.5rem' }}>
            <button className="btn" onClick={() => setImporting(true)}>⬆ Importer (CSV)</button>
            <button className="btn btn-primary" onClick={() => setCreating(true)}>+ Nouveau compte</button>
          </div>
        )}
      </header>
      {!m.email_enabled && (
        <div className="alert">Emails non configurés (SMTP) : les invitations et réinitialisations produisent un lien à copier et transmettre vous-même.</div>
      )}
      <div className="users-toolbar" role="search">
        <input className="input" placeholder="Rechercher : nom, identifiant, email, code Massar, classe…" value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value, page: 1 })} aria-label="Rechercher un utilisateur" />
        <select className="select" value={filters.role} onChange={(e) => setFilters({ ...filters, role: e.target.value, page: 1 })} aria-label="Filtrer par rôle">
          <option value="">Tous les rôles</option>
          {m.roles.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
        </select>
        <select className="select" value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value, page: 1 })} aria-label="Filtrer par statut">
          <option value="">Tous les statuts</option>
          <option value="active">Actifs</option>
          <option value="blocked">Bloqués</option>
        </select>
      </div>
      {manage && selected.length > 0 && (
        <div className="bulk-bar card row anim-pop" role="region" aria-label="Actions groupées">
          <strong>{selected.length} sélectionné(s)</strong>
          <button className="btn btn-sm" onClick={() => bulk('block')}>Bloquer</button>
          <button className="btn btn-sm" onClick={() => bulk('unblock')}>Débloquer</button>
          <button className="btn btn-sm" onClick={() => bulk('logout')}>Déconnecter partout</button>
          <button className="btn btn-sm btn-ghost" onClick={() => setSelected([])}>Annuler</button>
        </div>
      )}
      {bulkNote && <div className={`alert ${bulkNote.ok ? 'alert-ok' : 'alert-error'}`}>{bulkNote.text}</div>}
      {list.loading && !list.data ? <Loading /> : list.error ? <ErrorState error={list.error} onRetry={list.reload} /> : !list.data.users.length ? (
        <Empty icon="👥">Aucun compte ne correspond.</Empty>
      ) : (
        <div className="card table-wrap">
          <table className="table">
            <thead><tr>{manage && <th style={{ width: 36 }}><input type="checkbox" aria-label="Tout sélectionner sur cette page" checked={allOnPage} onChange={() => setSelected((s) => (allOnPage ? s.filter((x) => !pageIds.includes(x)) : [...new Set([...s, ...pageIds])]))} /></th>}<th>Nom</th><th>Rôle</th><th>Classe / matière</th><th>Statut</th><th>Dernière connexion</th></tr></thead>
            <tbody>
              {list.data.users.map((u) => (
                <tr key={u.id}>
                  {manage && <td><input type="checkbox" disabled={!u.can_manage} checked={selected.includes(u.id)} onChange={() => toggle(u.id)} aria-label={`Sélectionner ${u.full_name || u.username}`} /></td>}
                  <td><button className="link-btn" onClick={() => setOpen(u.id)}>{u.full_name || u.username}</button><div className="faint">{u.username}{u.email ? ` · ${u.email}` : ''}</div></td>
                  <td><span className={`badge role-pill ${ROLE_CLASS[u.role]}`}>{u.role_label}</span></td>
                  <td className="faint">{u.role === 'student' ? [u.class_name, u.massar_code && `Massar ${u.massar_code}`].filter(Boolean).join(' · ') || '—' : u.subject || '—'}</td>
                  <td>{u.is_active ? (u.invite_pending ? <span className="badge badge-amber">Invité</span> : <span className="badge badge-green">Actif</span>) : <span className="badge badge-red">Bloqué</span>}</td>
                  <td className="faint">{fmt(u.last_login_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {pages > 1 && (
            <div className="pager">
              <button className="btn btn-sm" disabled={filters.page <= 1} onClick={() => setFilters({ ...filters, page: filters.page - 1 })}>←</button>
              <span className="faint">{filters.page} / {pages}</span>
              <button className="btn btn-sm" disabled={filters.page >= pages} onClick={() => setFilters({ ...filters, page: filters.page + 1 })}>→</button>
            </div>
          )}
        </div>
      )}
      {importing && <UserImport onClose={() => setImporting(false)} onDone={refresh} />}
      {creating && <CreateUser meta={m} onClose={() => setCreating(false)} onCreated={refresh} />}
      {open && <UserDrawer id={open} meta={m} onClose={() => setOpen(null)} onChanged={refresh} />}
    </div>
  )
}
