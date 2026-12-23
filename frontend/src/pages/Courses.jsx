// Cours (v7): leçons rangées par unité et chapitre du programme, recherche, progression.
import { SubjectSwitcher, useSubjects } from '../lib/subjects'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../components/Icon'
import { Empty, ErrorState, Loading, VerifiedBadge } from '../components/States'
import { useTilt } from '../components/workspace'
import { usePrefs } from '../lib/prefs'
import { useFetch } from '../lib/useFetch'
import './pages.css'

function LessonCard({ l, n, i }) {
  const ref = useTilt(4)
  return (
    <Link ref={ref} to={`/app/cours/${l.id}`} className={`tool-card lesson-card reveal ${l.completed ? 'done' : ''}`} style={{ '--i': i }}>
      <span className="lesson-num">LEÇON {n}</span>
      <h3>{l.title}</h3>
      {l.title_ar && <span className="ar faint" lang="ar" dir="rtl">{l.title_ar}</span>}
      <span className="row" style={{ gap: '0.4rem' }}>
        <VerifiedBadge verified={l.verified} />
        {l.completed && <span className="badge badge-green">✓ Terminée</span>}
      </span>
    </Link>
  )
}

export default function Courses() {
  const { t } = usePrefs()
  const { current, branch } = useSubjects()
  const prog = useFetch(`/api/programme?subject=${current}${branch ? `&branch=${branch}` : ''}`)
  const lessons = useFetch(`/api/lessons?subject=${current}`)
  const docs = useFetch(`/api/documents?subject=${current}`)
  const [q, setQ] = useState('')
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  const match = (l, c) => !q || norm(`${l.title} ${l.title_ar} ${c.title}`).includes(norm(q))

  const units = prog.data?.units || []
  const grouped = new Set(units.flatMap((u) => u.chapters.flatMap((c) => c.lessons.map((l) => l.id))))
  const loose = (lessons.data?.lessons || []).filter((l) => !grouped.has(l.id) && (!q || norm(l.title).includes(norm(q))))
  const all = units.flatMap((u) => u.chapters.flatMap((c) => c.lessons))
  const done = all.filter((l) => l.completed).length

  return (
    <div className="stack" style={{ gap: '1.75rem' }}>
      <header className="hub-hero">
        <span className="eyebrow">Apprendre</span>
        <h1>{t('courses.title')}</h1>
        <p className="muted">{t('prog.subtitle')}</p>
        <SubjectSwitcher compact />
        {all.length > 0 && (
          <div className="hub-stats">
            <div className="hub-stat"><strong>{all.length}</strong><span>leçons</span></div>
            <div className="hub-stat"><strong>{done}</strong><span>terminées</span></div>
            <div className="hub-stat"><strong>{Math.round((done / all.length) * 100)} %</strong><span>du programme lu</span></div>
          </div>
        )}
        <span className="hub-hero-icon"><Icon name="book" size={120} strokeWidth={1} /></span>
      </header>
      <div className="row">
        <input className="input" style={{ maxWidth: 380 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher une leçon (FR ou عربي)…" aria-label="Rechercher une leçon" />
      </div>
      {prog.loading || lessons.loading ? <Loading /> : prog.error ? <ErrorState error={prog.error} onRetry={prog.reload} /> : (
        <>
          {units.map((u) => {
            const chapters = u.chapters.map((c) => ({ ...c, shown: c.lessons.filter((l) => match(l, c)) })).filter((c) => c.shown.length)
            if (!chapters.length) return null
            return (
              <section key={u.id} className="unit-block">
                <div className="unit-head"><span className="badge badge-cyan">Unité {u.position}</span><h2>{u.title}</h2></div>
                {chapters.map((c) => (
                  <div key={c.id} className="stack" style={{ gap: '0.6rem' }}>
                    <Link to={`/app/chapitre/${c.id}`} className="faint" style={{ fontWeight: 600 }}>{c.title} →</Link>
                    <div className="tool-grid">{c.shown.map((l, i) => <LessonCard key={l.id} l={l} n={i + 1} i={i} />)}</div>
                  </div>
                ))}
              </section>
            )
          })}
          {loose.length > 0 && (
            <section className="unit-block">
              <div className="unit-head"><h2>Autres leçons</h2></div>
              <div className="tool-grid">{loose.map((l, i) => <LessonCard key={l.id} l={l} n={i + 1} i={i} />)}</div>
            </section>
          )}
          {!all.length && !loose.length && <Empty icon="📚">{t('home.noLessons')}</Empty>}
        </>
      )}
      <section>
        <h2 className="section-title">{t('courses.docs')}</h2>
        {docs.loading ? <Loading lines={1} /> : docs.error ? <ErrorState error={docs.error} onRetry={docs.reload} /> : docs.data.documents.length ? (
          <div className="grid">
            {docs.data.documents.map((d) => (
              <div key={d.id} className="card mini-card">
                <span className="badge">{d.kind}</span>
                <h3>{d.title}</h3>
                <span className="faint">{d.page_count} p. {d.lesson ? `· ${d.lesson}` : ''}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="faint">Aucun document publié pour l’instant. <Link to="/app/documents">Voir Documents</Link></p>
        )}
      </section>
    </div>
  )
}
