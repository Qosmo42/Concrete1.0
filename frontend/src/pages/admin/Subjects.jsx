// v11 Ilmova — Matières & filières : nom, couleur, slogan, activation des 5 matières ; matières
// de chaque filière du BAC ; matières enseignées par chaque professeur (limite ce qu'il peut publier).
import { useEffect, useState } from 'react'
import { ErrorState, Loading } from '../../components/States'
import { api } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { SUBJECT_EMOJI } from '../../lib/subjects'
import { useFetch } from '../../lib/useFetch'

function SubjectRow({ s, onSaved }) {
  const [f, setF] = useState(s)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)
  useEffect(() => setF(s), [s])
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const dirty = ['name', 'name_ar', 'short', 'color', 'tagline', 'active'].some((k) => f[k] !== s[k])
  const save = async () => {
    setBusy(true); setMsg(null)
    try {
      await api.patch(`/api/admin/subjects/${s.slug}`, { name: f.name, name_ar: f.name_ar, short: f.short, color: f.color, tagline: f.tagline, active: f.active })
      setMsg({ ok: true, text: 'Enregistré.' }); onSaved()
    } catch (e) { setMsg({ ok: false, text: e.message }) } finally { setBusy(false) }
  }
  return (
    <div className="card stack" style={{ gap: '.6rem', borderTop: `4px solid ${f.color}` }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <strong>{SUBJECT_EMOJI[s.slug]} {s.name} <span className="faint">({s.slug})</span></strong>
        <label className="row" style={{ gap: '.3rem' }}><input type="checkbox" checked={f.active} onChange={set('active')} /> Active</label>
      </div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '.5rem' }}>
        <label className="field">Nom<input className="input" value={f.name} maxLength={80} onChange={set('name')} /></label>
        <label className="field">Nom arabe<input className="input" dir="rtl" value={f.name_ar} maxLength={80} onChange={set('name_ar')} /></label>
        <label className="field">Nom court<input className="input" value={f.short} maxLength={12} onChange={set('short')} /></label>
        <label className="field">Couleur<input className="input" type="color" value={f.color} onChange={set('color')} /></label>
      </div>
      <label className="field">Slogan<input className="input" value={f.tagline} maxLength={200} onChange={set('tagline')} /></label>
      <p className="faint" style={{ margin: 0 }}>{s.chapter_count} chapitres · {s.lesson_count} leçons · {s.question_count} questions · {s.exercise_count} exercices · {s.video_count} vidéos</p>
      <div className="row">
        <button className="btn btn-primary btn-sm" disabled={!dirty || busy} onClick={save}>Enregistrer</button>
        {msg && <span className={msg.ok ? 'faint' : 'alert alert-error'}>{msg.text}</span>}
      </div>
    </div>
  )
}

function BranchRow({ b, subjects, onSaved }) {
  const [list, setList] = useState(b.subjects)
  const [active, setActive] = useState(b.active)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  useEffect(() => { setList(b.subjects); setActive(b.active) }, [b])
  const dirty = active !== b.active || [...list].sort().join() !== [...b.subjects].sort().join()
  const save = async () => {
    setBusy(true); setErr(null)
    try { await api.patch(`/api/admin/branches/${b.slug}`, { subjects: list, active }); onSaved() } catch (e) { setErr(e.message) } finally { setBusy(false) }
  }
  return (
    <tr>
      <td><strong>{b.name}</strong><div className="faint" dir="rtl">{b.name_ar}</div></td>
      <td>{b.track}</td>
      <td>
        <div className="row" style={{ gap: '.35rem', flexWrap: 'wrap' }}>
          {subjects.map((s) => (
            <label key={s.slug} className="row" style={{ gap: '.2rem' }}>
              <input type="checkbox" checked={list.includes(s.slug)} onChange={() => setList(list.includes(s.slug) ? list.filter((x) => x !== s.slug) : [...list, s.slug])} />
              {s.short || s.name}
            </label>
          ))}
        </div>
      </td>
      <td><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} aria-label={`${b.name} active`} /></td>
      <td>
        <button className="btn btn-sm" disabled={!dirty || busy} onClick={save}>Enregistrer</button>
        {err && <div className="alert alert-error">{err}</div>}
      </td>
    </tr>
  )
}

function TeacherRow({ u, subjects }) {
  const [list, setList] = useState(u.subjects || [])
  const [state, setState] = useState(null)
  const toggle = async (slug) => {
    const next = list.includes(slug) ? list.filter((x) => x !== slug) : [...list, slug]
    setList(next); setState('…')
    try { await api.put(`/api/admin/users/${u.id}/subjects`, { subjects: next }); setState('✓') } catch (e) { setList(list); setState(e.message) }
  }
  return (
    <tr>
      <td><strong>{u.full_name || u.username}</strong> <span className="faint">@{u.username}</span></td>
      <td>
        <div className="row" style={{ gap: '.35rem', flexWrap: 'wrap' }}>
          {subjects.map((s) => (
            <button key={s.slug} type="button" disabled={!u.can_manage} className={`subject-chip ${list.includes(s.slug) ? 'on' : ''}`} style={{ '--subject': s.color }}
              aria-pressed={list.includes(s.slug)} onClick={() => toggle(s.slug)}>{s.short || s.name}</button>
          ))}
        </div>
      </td>
      <td className="faint">{list.length ? '' : 'Toutes (non restreint)'} {state}</td>
    </tr>
  )
}

export default function Subjects() {
  const { can } = useAuth()
  const subjects = useFetch('/api/subjects?all=1')
  const branches = useFetch('/api/branches?all=1')
  const [profs, setProfs] = useState(null)
  const [profErr, setProfErr] = useState(null)
  const canUsers = can?.('users.manage')
  useEffect(() => {
    if (!canUsers) return
    api.get('/api/admin/users?role=professor&per_page=100').then((d) => setProfs(d.users)).catch((e) => setProfErr(e.message))
  }, [canUsers])

  if ((subjects.loading && !subjects.data) || (branches.loading && !branches.data)) return <Loading />
  if (subjects.error) return <ErrorState error={subjects.error} onRetry={subjects.reload} />
  if (branches.error) return <ErrorState error={branches.error} onRetry={branches.reload} />
  const list = subjects.data.subjects
  return (
    <div className="adm-page stack" style={{ gap: '1.5rem' }}>
      <div className="adm-head">
        <div>
          <h1>Matières & filières</h1>
          <p className="muted">Les 5 matières d’Ilmova, les matières de chaque filière du BAC et les matières enseignées par chaque professeur.</p>
        </div>
      </div>

      <section className="stack">
        <h2>Matières</h2>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '1rem' }}>
          {list.map((s) => <SubjectRow key={s.slug} s={s} onSaved={subjects.reload} />)}
        </div>
      </section>

      <section className="stack">
        <h2>Filières du BAC</h2>
        <p className="faint">Point de départ modifiable : vérifiez les matières de chaque filière selon les cadres de référence officiels avant d’ouvrir la plateforme. Une filière décochée n’apparaît plus dans le choix des élèves.</p>
        <div style={{ overflowX: 'auto' }}>
          <table className="table">
            <thead><tr><th>Filière</th><th>Pôle</th><th>Matières</th><th>Active</th><th /></tr></thead>
            <tbody>{branches.data.branches.map((b) => <BranchRow key={b.slug} b={b} subjects={list} onSaved={branches.reload} />)}</tbody>
          </table>
        </div>
      </section>

      {canUsers && (
        <section className="stack">
          <h2>Professeurs et matières</h2>
          <p className="faint">Un professeur sans matière cochée peut publier partout (comportement des versions précédentes). Dès qu’une matière est cochée, il ne peut créer ou modifier du contenu que dans ses matières.</p>
          {profErr && <div className="alert alert-error">{profErr}</div>}
          {!profs && !profErr && <Loading />}
          {profs && !profs.length && <p className="faint">Aucun compte professeur pour le moment.</p>}
          {profs?.length > 0 && (
            <div style={{ overflowX: 'auto' }}>
              <table className="table">
                <thead><tr><th>Professeur</th><th>Matières enseignées</th><th /></tr></thead>
                <tbody>{profs.map((u) => <TeacherRow key={u.id} u={u} subjects={list} />)}</tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
