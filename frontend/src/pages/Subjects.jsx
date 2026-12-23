// v11 Ilmova: the five subjects. /app/matieres is the hub (choose your branch, see every
// subject of it); /app/matieres/:slug is one subject's dashboard: chapters with progress,
// weak spots, videos, BAC papers, the subject's professors and its discussion space.
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useFetch } from '../lib/useFetch'
import { BranchPicker, SUBJECT_EMOJI, useSubjects } from '../lib/subjects'
import { AiDraftNotice, Empty, ErrorState, Loading } from '../components/States'
import './pages.css'

function Meter({ value, label }) {
  const v = Math.max(0, Math.min(100, value || 0))
  return (
    <div className="ilm-meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={v} aria-label={label}>
      <span style={{ width: `${v}%` }} />
    </div>
  )
}

export function SubjectsHub() {
  const { branchRow } = useSubjects()
  const { user } = useAuth()
  const { data, error, loading, reload } = useFetch('/api/subjects')
  if (loading && !data) return <Loading />
  if (error) return <ErrorState error={error} onRetry={reload} />
  const list = data.subjects || []
  const mine = list.filter((s) => s.in_my_branch !== false)
  const others = list.filter((s) => s.in_my_branch === false)
  const Card = (s) => (
    <Link key={s.slug} to={`/app/matieres/${s.slug}`} className="card subject-card" style={{ '--subject': s.color }}>
      <span className="subject-card-icon" aria-hidden="true">{SUBJECT_EMOJI[s.slug] || '•'}</span>
      <span className="subject-card-body">
        <strong>{s.name}</strong>
        <span className="ar faint" dir="rtl" lang="ar">{s.name_ar}</span>
        {s.tagline && <span className="muted subject-card-tag">{s.tagline}</span>}
        <span className="subject-card-stats faint">
          {s.chapter_count} chapitres · {s.lesson_count} leçons · {s.question_count} questions · {s.video_count} vidéos
        </span>
      </span>
    </Link>
  )
  return (
    <div className="stack" style={{ gap: '1.5rem' }}>
      <header className="page-head ilm-hero">
        <h1>Mes matières</h1>
        <p className="muted">
          {branchRow ? <>Filière <strong>{branchRow.name}</strong> : {mine.length} matières au programme.</> : 'Choisissez votre filière pour voir le programme adapté à votre BAC.'}
        </p>
        {user && <BranchPicker inline />}
      </header>
      <div className="subject-grid">{mine.map(Card)}</div>
      {others.length > 0 && (
        <details className="card">
          <summary>Autres matières (hors de votre filière)</summary>
          <div className="subject-grid" style={{ marginTop: '1rem' }}>{others.map(Card)}</div>
        </details>
      )}
      <p className="faint">
        Les filières et leurs matières sont un point de départ modifiable par l’administration.
        Les contenus marqués « rédigé par IA » sont en attente de vérification par un professeur.
      </p>
    </div>
  )
}

export function SubjectDashboard() {
  const { slug } = useParams()
  const navigate = useNavigate()
  const { setCurrent } = useSubjects()
  const { user } = useAuth()
  const { data, error, loading, reload } = useFetch(`/api/subjects/${encodeURIComponent(slug)}/dashboard`)
  const [busy, setBusy] = useState(null)
  const [actionError, setActionError] = useState(null)

  if (loading && !data) return <Loading />
  if (error) return <ErrorState error={error} onRetry={reload} />
  const s = data.subject
  const open = (to) => { setCurrent(s.slug); navigate(to) }

  async function contact(teacherId) {
    setBusy(`t${teacherId}`); setActionError(null)
    try {
      const r = await api.post(`/api/subjects/${s.slug}/contact`, { teacher_id: teacherId })
      navigate(`/app/messages/${r.room.id}`)
    } catch (e) { setActionError(e.message) } finally { setBusy(null) }
  }
  async function joinSpace() {
    setBusy('space'); setActionError(null)
    try {
      const r = await api.post(`/api/subjects/${s.slug}/space`, {})
      navigate(`/app/messages/${r.room.id}`)
    } catch (e) { setActionError(e.message) } finally { setBusy(null) }
  }

  const byUnit = []
  for (const c of data.chapters) {
    const last = byUnit[byUnit.length - 1]
    if (last && last.unit === c.unit) last.items.push(c)
    else byUnit.push({ unit: c.unit, items: [c] })
  }

  return (
    <div className="stack" style={{ gap: '1.5rem' }}>
      <header className="page-head subject-head ilm-hero" style={{ '--subject': s.color }}>
        <p className="faint"><Link to="/app/matieres">← Mes matières</Link></p>
        <h1><span aria-hidden="true">{SUBJECT_EMOJI[s.slug]} </span>{s.name}</h1>
        <p className="ar muted" dir="rtl" lang="ar">{s.name_ar}</p>
        {s.tagline && <p className="muted">{s.tagline}</p>}
        {!data.branch_has_subject && <div className="alert alert-warn">Cette matière ne fait pas partie de votre filière : vous voyez tout le programme.</div>}
        <div className="row subject-actions">
          <button className="btn btn-primary" onClick={() => open('/app/programme')}>📚 Programme</button>
          <button className="btn" onClick={() => open('/app/qcm')}>☑ QCM</button>
          <button className="btn" onClick={() => open('/app/exercices')}>📝 Exercices</button>
          <button className="btn" onClick={() => open('/app/flashcards')}>🃏 Flashcards</button>
          <button className="btn" onClick={() => open('/app/revisions')}>🔁 Révisions</button>
          <button className="btn" onClick={() => navigate(`/app/videos?matiere=${s.slug}`)}>🎬 Vidéos</button>
          <button className="btn" onClick={() => navigate(`/app/bac?matiere=${s.slug}`)}>🎓 Sujets BAC</button>
          <button className="btn" onClick={() => navigate('/app/assistant', { state: { subject: s.slug } })}>✨ Tuteur IA</button>
        </div>
      </header>

      {actionError && <div className="alert alert-error" role="alert">{actionError}</div>}

      {data.progress && (
        <section className="subject-kpis">
          <div className="card kpi"><span className="kpi-value">{data.progress.percent}%</span><span className="faint">leçons terminées ({data.progress.lessons_done}/{data.progress.lessons_total})</span><Meter value={data.progress.percent} label="Leçons terminées" /></div>
          <div className="card kpi"><span className="kpi-value">{data.progress.quiz_percent ?? '—'}{data.progress.quiz_percent != null && '%'}</span><span className="faint">réussite aux questions ({data.progress.quiz_answers} réponses)</span><Meter value={data.progress.quiz_percent || 0} label="Réussite" /></div>
          <div className="card kpi"><span className="kpi-value">{s.chapter_count}</span><span className="faint">chapitres · {s.exercise_count} exercices · {s.question_count} questions</span></div>
        </section>
      )}

      {data.weak_chapters.length > 0 && (
        <section className="card stack">
          <h2 style={{ margin: 0 }}>À retravailler</h2>
          <ul className="plain-list">
            {data.weak_chapters.map((c) => (
              <li key={c.id} className="row" style={{ justifyContent: 'space-between' }}>
                <Link to={`/app/chapitre/${c.id}`}>{c.title}</Link>
                <span className="row" style={{ gap: '.4rem' }}>
                  <span className="badge badge-amber">{c.mastery.percent}%</span>
                  <Link className="btn btn-sm" to={`/app/qcm?chapitre=${c.id}`}>S’entraîner</Link>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {slug === 'svt' && (
        <section className="stack">
          <h2 style={{ margin: 0 }}>🔬 Outils SVT</h2>
          <nav className="svt-tools" aria-label="Outils SVT">
            <Link to="/app/laboratoire">🧪 Laboratoire SVT</Link>
            <Link to="/app/laboratoire/3d">🧊 Modèles 3D</Link>
            <Link to="/app/manipulations">⚗️ Manipulations</Link>
            <Link to="/app/laboratoire/protocoles">📋 Protocoles</Link>
            <Link to="/app/atelier">📈 Atelier scientifique</Link>
            <Link to="/app/raisonnement">🧠 Raisonnement</Link>
            <Link to="/app/analyse">🔍 Analyse de documents</Link>
            <Link to="/app/outils">🎯 Outils BAC SVT</Link>
          </nav>
        </section>
      )}

      <section className="stack">
        <h2 style={{ margin: 0 }}>Chapitres</h2>
        {!data.chapters.length && <Empty icon="📚">Aucun chapitre publié pour cette matière et cette filière.</Empty>}
        {data.chapters.length > 0 && <AiDraftNotice />}
        {byUnit.map((u, i) => (
          <div key={`${u.unit}-${i}`} className="stack" style={{ gap: '.5rem' }}>
            {u.unit && <h3 className="faint" style={{ margin: 0 }}>{u.unit}</h3>}
            <div className="subject-chapters">
              {u.items.map((c) => {
                const pct = c.lessons ? Math.round((100 * c.lessons_done) / c.lessons) : 0
                return (
                  <Link key={c.id} to={`/app/chapitre/${c.id}`} className="card subject-chapter" style={{ '--subject': s.color }}>
                    <strong>{c.title}</strong>
                    {c.title_ar && <span className="ar faint" dir="rtl" lang="ar">{c.title_ar}</span>}
                    <span className="faint">{c.lessons_done}/{c.lessons} leçon(s){c.mastery ? ` · maîtrise ${c.mastery.percent}%` : ''}</span>
                    <Meter value={pct} label={`Progression ${c.title}`} />
                  </Link>
                )
              })}
            </div>
          </div>
        ))}
      </section>

      <section className="stack">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0 }}>Vidéos</h2>
          <Link to={`/app/videos?matiere=${s.slug}`}>Toutes les vidéos →</Link>
        </div>
        {!data.videos.length ? <p className="faint">Aucune vidéo publiée pour le moment.</p> : (
          <div className="subject-videos">
            {data.videos.map((v) => (
              <Link key={v.id} to={`/app/videos/${v.id}`} className="card subject-video">
                {v.thumb ? <img src={v.thumb} alt="" loading="lazy" /> : <span className="subject-video-ph" aria-hidden="true">🎬</span>}
                <strong>{v.title}</strong>
                <span className="faint">{[v.author, v.duration_label].filter(Boolean).join(' · ')}</span>
                {v.progress?.percent > 0 && <Meter value={v.progress.percent} label="Déjà vu" />}
              </Link>
            ))}
          </div>
        )}
      </section>

      <section className="stack">
        <h2 style={{ margin: 0 }}>Sujets du BAC</h2>
        {!data.bac_exams.length ? (
          <p className="faint">Aucun sujet publié pour cette matière. Les sujets sont ajoutés par l’équipe avec leur source officielle ; Ilmova n’invente jamais de sujet ni de corrigé.</p>
        ) : (
          <ul className="plain-list">
            {data.bac_exams.map((e) => (
              <li key={e.id}><Link to={`/app/bac?matiere=${s.slug}#bac-${e.id}`}>{e.title || `BAC ${e.year}`}</Link> <span className="faint">{e.year} · {e.session}</span>{e.official && <span className="badge badge-green"> officiel</span>}</li>
            ))}
          </ul>
        )}
      </section>

      {user && (
        <section className="card stack">
          <h2 style={{ margin: 0 }}>Professeurs et entraide</h2>
          {!data.teachers.length ? <p className="faint">Aucun professeur n’est encore rattaché à cette matière.</p> : (
            <ul className="plain-list subject-teachers">
              {data.teachers.map((t) => (
                <li key={t.id} className="row" style={{ justifyContent: 'space-between' }}>
                  <span className="row" style={{ gap: '.6rem' }}>
                    {t.photo_url ? <img className="avatar-sm" src={t.photo_url} alt="" /> : <span className="avatar-sm" aria-hidden="true">{(t.name || '?')[0]}</span>}
                    <span><strong>{t.name}</strong>{t.school && <span className="faint"> · {t.school}</span>}</span>
                  </span>
                  {t.id !== user.id && (
                    <button className="btn btn-sm" disabled={busy === `t${t.id}`} onClick={() => contact(t.id)}>✉️ Écrire</button>
                  )}
                </li>
              ))}
            </ul>
          )}
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="muted">
              Espace de discussion {s.short || s.name}{data.space ? ` · ${data.space.members} membre(s)` : ''}. Les messages restent visibles des membres et des modérateurs.
            </span>
            <button className="btn btn-primary btn-sm" disabled={busy === 'space'} onClick={joinSpace}>
              {data.space?.joined ? 'Ouvrir l’espace' : 'Rejoindre l’espace'}
            </button>
          </div>
        </section>
      )}
    </div>
  )
}
