import { Link } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { useFetch } from '../lib/useFetch'

/** "Aujourd'hui" on the home page: today's plan, overdue tasks, due flashcards, daily challenge.
 *  In-app reminders only (no e-mail or push): nothing is sent anywhere. */
export default function TodayCard() {
  const { user } = useAuth()
  const { data } = useFetch(user ? '/api/today' : null)
  const homework = useFetch(user ? '/api/assignments/mine' : null).data?.assignments || []
  const pending = homework.filter((a) => a.mine?.status !== 'submitted')
  const next = pending[0]
  if (!user || !data) return null
  const { items, overdue, due_flashcards: cards, daily, bac_days_left: left } = data
  const todo = items.filter((i) => !i.done)
  return (
    <section className="card stack today-card" aria-labelledby="today-title">
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <h2 id="today-title" className="section-title" style={{ margin: 0 }}>Aujourd’hui</h2>
        {left != null && <span className="badge badge-cyan">BAC dans {left} jour{left > 1 ? 's' : ''}</span>}
      </div>
      <div className="grid today-grid">
        <Link to="/app/qcm?mode=daily" className="card card-link mini-card">
          <strong>🎯 Défi du jour</strong>
          <span className="muted">{daily.done ? `Fait : ${daily.score}/${daily.total}` : `${daily.total} questions, toutes matières confondues`}</span>
          {daily.streak > 0 && <span className="faint">Série : {daily.streak} jour{daily.streak > 1 ? 's' : ''}</span>}
        </Link>
        <Link to="/app/planning" className="card card-link mini-card">
          <strong>🗓 Mon planning</strong>
          <span className="muted">{items.length ? `${todo.length} tâche(s) à faire sur ${items.length}` : 'Rien de prévu aujourd’hui'}</span>
          {overdue > 0 && <span className="faint">{overdue} tâche(s) en retard</span>}
        </Link>
        {homework.length > 0 && (
          <Link to={next ? `/app/devoirs/${next.id}` : '/app/classes'} className="card card-link mini-card">
            <strong>📝 Devoirs de classe</strong>
            <span className="muted">{pending.length ? `${pending.length} devoir(s) à rendre` : 'Tout est rendu 👏'}</span>
            {next && <span className="faint">{next.title}{next.due_at ? ` · avant le ${new Date(next.due_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}` : ''}</span>}
          </Link>
        )}
        <Link to="/app/flashcards" className="card card-link mini-card">
          <strong>🃏 Flashcards</strong>
          <span className="muted">{cards ? `${cards} carte(s) à revoir` : 'Aucune carte à revoir'}</span>
        </Link>
      </div>
      {todo.length > 0 && (
        <ul className="check-list" style={{ margin: 0 }}>
          {todo.slice(0, 4).map((i) => <li key={i.id}>{i.title || i.chapter}{i.chapter && i.title ? <span className="faint"> · {i.chapter}</span> : null}</li>)}
        </ul>
      )}
    </section>
  )
}
