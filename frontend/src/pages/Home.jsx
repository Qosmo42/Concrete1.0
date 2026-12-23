import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Empty, ErrorState, Loading } from '../components/States'
import TodayCard from '../components/TodayCard'
import MyDashboard from '../components/MyDashboard'
import { ToolCard } from '../components/workspace'
import { useAuth } from '../lib/auth'
import { useSite } from '../lib/site'
import { L, WORKSPACES } from '../lib/workspaces'
import { getRecent } from '../lib/history'
import { usePrefs } from '../lib/prefs'
import { useFetch } from '../lib/useFetch'
import { SUBJECT_EMOJI, useSubjects } from '../lib/subjects'
import './pages.css'

export default function Home() {
  const { t, lang } = usePrefs()
  const { site } = useSite()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const lessons = useFetch('/api/lessons')
  const { mySubjects, branchRow } = useSubjects()
  const recent = getRecent()

  const ask = (e) => {
    e.preventDefault()
    if (q.trim()) navigate('/app/assistant', { state: { question: q.trim() } })
  }

  return (
    <div className="stack" style={{ gap: '1.75rem' }}>
      <section className="welcome card">
        <div>
          <span className="eyebrow">{site.brand_name}</span>
          <h1>{user ? `${site.home_welcome.replace(/\.$/, '')}, ${(user.full_name || user.username).split(' ')[0]} 👋` : site.home_welcome}</h1>
          <p className="muted">{site.home_subtitle}</p>
        </div>
        {site.show_ai && <form onSubmit={ask} className="ask-box" role="search">
          <label htmlFor="home-ask" className="sr-only">{t('home.ask')}</label>
          <input id="home-ask" className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('home.askPlaceholder')} />
          <button className="btn btn-primary" type="submit" disabled={!q.trim()}>{t('home.ask').replace('Ilmova', site.brand_name)}</button>
        </form>}
      </section>

      <section className="stack" style={{ gap: '.7rem' }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 className="section-title" style={{ margin: 0 }}>Mes matières</h2>
          <Link to="/app/matieres">{branchRow ? branchRow.name : 'Choisir ma filière'} →</Link>
        </div>
        <div className="subject-grid">
          {mySubjects.map((s) => (
            <Link key={s.slug} to={`/app/matieres/${s.slug}`} className="card subject-card" style={{ '--subject': s.color }}>
              <span className="subject-card-icon" aria-hidden="true">{SUBJECT_EMOJI[s.slug]}</span>
              <span className="subject-card-body"><strong>{lang === 'ar' ? s.name_ar : s.name}</strong>{s.tagline && <span className="faint subject-card-tag">{s.tagline}</span>}</span>
            </Link>
          ))}
        </div>
      </section>

      {user && (
        <section className="stack" style={{ gap: '.7rem' }}>
          <h2 className="section-title" style={{ margin: 0 }}>Mon tableau de bord</h2>
          <MyDashboard />
        </section>
      )}

      <TodayCard />

      {!user && <>
      <section>
        <h2 className="section-title">{t('home.continue')}</h2>
        {recent.length ? (
          <div className="grid">
            {recent.slice(0, 4).map((r) => (
              <Link key={`${r.type}-${r.id}`} to={r.path} className="card card-link mini-card">
                <span className="badge badge-cyan">{r.type === 'lesson' ? t('nav.courses') : t('nav.dictionary')}</span>
                <h3>{r.title}</h3>
                <span className="faint">{t('home.recentlyViewed')} · {new Date(r.at).toLocaleDateString()}</span>
              </Link>
            ))}
          </div>
        ) : (
          <Empty icon="🧭">{t('home.noRecent')}</Empty>
        )}
      </section>

      <section>
        <h2 className="section-title">{t('home.recentLessons')}</h2>
        {lessons.loading ? <Loading lines={2} /> : lessons.error ? <ErrorState error={lessons.error} onRetry={lessons.reload} /> : lessons.data.lessons.length ? (
          <div className="grid">
            {lessons.data.lessons.slice(0, 6).map((l) => (
              <Link key={l.id} to={`/app/cours/${l.id}`} className="card card-link mini-card">
                {l.chapter && <span className="faint">{l.chapter}</span>}
                <h3>{l.title}</h3>
              </Link>
            ))}
          </div>
        ) : (
          <Empty icon="📚">{t('home.noLessons')}</Empty>
        )}
      </section>
      </>}

      <section className="stack" style={{ gap: '0.8rem' }}>
        <h2 className="section-title" style={{ margin: 0 }}>Vos espaces de travail</h2>
        <div className="tool-grid">
          {WORKSPACES.filter((w) => w.id !== 'dashboard').map((w, i) => (
            <ToolCard key={w.id} index={i} lang={lang} tool={{ to: w.to, icon: w.icon, label: w.label, desc: L(w.desc, lang) }} />
          ))}
        </div>
      </section>
    </div>
  )
}
