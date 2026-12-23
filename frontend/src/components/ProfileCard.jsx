// A member's profile page, styled by their own (server-validated) customisation.
import { Link } from 'react-router-dom'
import { usePrefs } from '../lib/prefs'

export const THEME_COLORS = {
  nebula: ['#0f172a', '#312e81', '#7c3aed'], ocean: ['#082f49', '#0e7490', '#818cf8'], forest: ['#052e16', '#166534', '#4ade80'],
  aurora: ['#022c22', '#0f766e', '#a78bfa'], sunset: ['#431407', '#c2410c', '#f472b6'], graphite: ['#0b0f17', '#1f2937', '#64748b'],
  cell: ['#1e1b4b', '#be185d', '#fb7185'], lab: ['#0c4a6e', '#0369a1', '#a5f3fc'],
  // Ilmova Points rewards (bought in /app/points)
  mitochondria: ['#3b0764', '#9d174d', '#f97316'], volcano: ['#1c1917', '#7f1d1d', '#f59e0b'], coral: ['#083344', '#0d9488', '#fda4af'],
  galaxy: ['#020617', '#4c1d95', '#38bdf8'], chlorophyll: ['#022c22', '#15803d', '#bef264'],
}
export const DECORATION_EMOJI = { microscope: '🔬', dna: '🧬', leaf: '🌿', volcano: '🌋', brain: '🧠', star: '⭐', crown: '👑' }
const STAT_DEFS = [
  ['streak', '🔥', 'Série (jours)'], ['lessons', '📘', 'Leçons terminées'], ['exercises', '🧪', 'Exercices'],
  ['quizzes', '✅', 'QCM passés'], ['average', '🎯', 'Moyenne QCM', (v) => `${v} %`], ['hours', '⏱', 'Heures mesurées', (v) => `${v} h`],
]
const BADGE_ICONS = { first_lesson: '📘', ten_lessons: '📚', first_quiz: '✅', perfect: '💯', streak3: '🔥', streak7: '🏆', cards50: '🃏', bac_sim: '🎓' }

export function Avatar({ profile, size = 112 }) {
  const c = profile.customization || {}
  const initials = (profile.full_name || profile.username || '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()
  return (
    <span className={`pf-avatar pf-frame-${c.frame || 'none'}`} style={{ '--pf-size': `${size}px`, '--pf-accent': c.accent }}>
      {profile.photo_url ? <img src={profile.photo_url} alt="" /> : <span className="pf-initials">{initials}</span>}
    </span>
  )
}

function Stats({ stats }) {
  const rows = STAT_DEFS.filter(([k]) => stats[k] !== null && stats[k] !== undefined)
  if (!rows.length) return null
  return (
    <section className="pf-card"><h2>Statistiques d’apprentissage</h2>
      <div className="pf-stats">{rows.map(([k, icon, label, fmt]) => (
        <div key={k} className="pf-stat"><span className="pf-stat-icon">{icon}</span><strong>{fmt ? fmt(stats[k]) : stats[k]}</strong><small>{label}</small></div>
      ))}</div>
      {stats.best_streak > 0 && <p className="faint" style={{ margin: '0.5rem 0 0' }}>Meilleure série : {stats.best_streak} jours</p>}
    </section>
  )
}

function Badges({ stats, layout, featured }) {
  if (!stats?.badges) return null
  let list = stats.badges.filter((b) => b.earned)
  if (layout === 'showcase' && featured?.length) list = [...list].sort((a, b) => featured.indexOf(b.id) - featured.indexOf(a.id))
  return (
    <section className="pf-card"><h2>Badges <small className="faint">{list.length}/{stats.badges.length}</small></h2>
      {list.length ? (
        <div className={`pf-badges pf-badges-${layout}`}>{list.map((b) => (
          <div key={b.id} className="pf-badge" title={b.description || b.label}><span>{b.icon || BADGE_ICONS[b.id] || '🏅'}</span><small>{b.label}</small></div>
        ))}</div>
      ) : <p className="faint" style={{ margin: 0 }}>Les badges se gagnent en apprenant : leçons, QCM, séries de jours…</p>}
    </section>
  )
}

export default function ProfileCard({ profile }) {
  const { lang } = usePrefs()
  const c = profile.customization || {}
  const colors = THEME_COLORS[c.theme] || THEME_COLORS.nebula
  const style = { '--pf-a': colors[0], '--pf-b': colors[1], '--pf-c': colors[2], '--pf-accent': c.accent || '#818cf8' }
  const joined = profile.joined_at ? new Date(profile.joined_at).toLocaleDateString(lang === 'ar' ? 'ar-MA' : 'fr-FR', { month: 'long', year: 'numeric' }) : null
  const sections = {
    about: profile.bio ? <section key="about" className="pf-card"><h2>À propos</h2><p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{profile.bio}</p></section> : null,
    stats: profile.stats ? <Stats key="stats" stats={profile.stats} /> : null,
    badges: profile.stats && !profile.hidden_stats?.includes('badges') ? <Badges key="badges" stats={profile.stats} layout={c.badge_layout} featured={c.featured_badges} /> : null,
    subjects: profile.stats?.subjects?.length ? (
      <section key="subjects" className="pf-card"><h2>Chapitres favoris</h2>
        <ul className="pf-subjects">{profile.stats.subjects.map((s) => (
          <li key={s.chapter_id}><Link to={`/app/chapitre/${s.chapter_id}`}>{s.title}</Link>
            <span className="pf-bar"><span style={{ width: `${s.percent}%` }} /></span><small>{s.percent} %</small></li>
        ))}</ul>
      </section>) : null,
    classes: profile.classes?.length ? (
      <section key="classes" className="pf-card"><h2>Classes</h2>
        <div className="row" style={{ flexWrap: 'wrap' }}>{profile.classes.map((k) => <span key={k.id} className="badge">{k.name}</span>)}</div>
      </section>) : null,
  }
  return (
    <article className={`pf pf-bg-${c.background || 'none'}`} style={style}>
      <div className="pf-cover" style={profile.cover_url ? { backgroundImage: `url("${profile.cover_url}")` } : undefined}>
        <span className="pf-anim" aria-hidden="true" />
      </div>
      <header className="pf-head">
        <Avatar profile={profile} />
        <div className="pf-id">
          <h1>{profile.full_name || profile.username}
            {DECORATION_EMOJI[c.decoration] && <span className="pf-deco" title="Décoration Ilmova Points" aria-hidden="true">{DECORATION_EMOJI[c.decoration]}</span>}
            {profile.points && <span className="pf-level" title={`${profile.points.earned} points gagnés`}>Niv. {profile.points.level}</span>}
          </h1>
          <p className="faint">@{profile.username} · <span className="badge">{profile.role_label}</span></p>
          <p className="pf-meta">
            {profile.role === 'student' ? [profile.level, profile.class_name, profile.school].filter(Boolean).join(' · ') : [profile.subject, profile.school].filter(Boolean).join(' · ')}
            {joined && <span> · Membre depuis {joined}</span>}
          </p>
        </div>
      </header>
      <div className="pf-body">{(c.sections || Object.keys(sections)).map((k) => sections[k]).filter(Boolean)}</div>
    </article>
  )
}
