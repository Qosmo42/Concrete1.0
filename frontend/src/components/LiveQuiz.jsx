// Live class quiz (Kahoot-style). Same component for the teacher (controls the pace) and the
// students (answer on their phone). State arrives live from the server stream.
import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import './livequiz.css'

const COLORS = ['lq-a', 'lq-b', 'lq-c', 'lq-d', 'lq-e', 'lq-f']
const SHAPES = ['▲', '◆', '●', '■', '★', '✚']

function useQuiz(id) {
  const [quiz, setQuiz] = useState(null)
  useEffect(() => {
    api.get(`/api/live-quiz/${id}`).then((d) => setQuiz(d.quiz)).catch(() => {})
    const es = new EventSource(`/api/live-quiz/${id}/stream`, { withCredentials: true })
    es.onmessage = (e) => { const q = JSON.parse(e.data); setQuiz(q); if (q.state === 'finished') es.close() }
    return () => es.close()
  }, [id])
  return [quiz, setQuiz]
}

function Timer({ endsAt }) {
  const [left, setLeft] = useState(0)
  useEffect(() => {
    const tick = () => setLeft(Math.max(0, Math.ceil((new Date(endsAt) - Date.now()) / 1000)))
    tick(); const t = setInterval(tick, 250); return () => clearInterval(t)
  }, [endsAt])
  return <span className={`lq-timer ${left <= 5 ? 'low' : ''}`} role="timer" aria-live="off">{left}</span>
}

function Board({ quiz }) {
  if (!quiz.leaderboard?.length) return null
  return (
    <ol className="lq-board">
      {quiz.leaderboard.map((p, i) => (
        <li key={i} className={p.me ? 'me' : ''}><span>{i + 1}. {p.name}{p.me ? ' (vous)' : ''}</span><strong>{p.points}</strong></li>
      ))}
    </ol>
  )
}

export default function LiveQuiz({ quizId, onClose }) {
  const [quiz, setQuiz] = useQuiz(quizId)
  const [picked, setPicked] = useState([])
  const [error, setError] = useState(null)
  useEffect(() => { setPicked([]); setError(null) }, [quiz?.index, quiz?.state])
  if (!quiz) return <div className="lq-overlay"><p className="lq-center">Connexion au quiz…</p></div>
  const teacher = quiz.role === 'teacher'
  const q = quiz.question
  const control = async (action) => { try { setQuiz((await api.post(`/api/live-quiz/${quiz.id}/control`, { action })).quiz) } catch (e) { setError(e.message) } }
  const send = async (chosen) => {
    setError(null)
    try { await api.post(`/api/live-quiz/${quiz.id}/answer`, { chosen }) } catch (e) { setError(e.message) }
  }
  const choose = (i) => {
    if (quiz.my_answer || quiz.state !== 'question') return
    if (q.multiple) setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]))
    else send([i])
  }
  const total = quiz.distribution?.reduce((a, b) => a + b, 0) || 0

  return (
    <div className="lq-overlay" role="dialog" aria-modal="true" aria-label={`Quiz en direct : ${quiz.title}`}>
      <header className="lq-head">
        <strong>🎮 {quiz.title}</strong>
        <span>{quiz.state === 'lobby' ? 'En attente' : quiz.state === 'finished' ? 'Terminé' : `Question ${quiz.index + 1} / ${quiz.total}`}</span>
        {quiz.my_points != null && !teacher && <span className="badge">{quiz.my_points} pts · {quiz.my_rank}ᵉ</span>}
        <button className="btn btn-sm" onClick={onClose}>Fermer</button>
      </header>
      {error && <div className="alert alert-error" style={{ margin: '0.5rem 1rem' }}>{error}</div>}

      {quiz.state === 'lobby' && (
        <div className="lq-center stack">
          <h2>{teacher ? 'Les élèves rejoignent le quiz depuis la page de la classe.' : 'Le quiz va commencer…'}</h2>
          <p className="muted">{quiz.total} questions · {quiz.seconds} s par question · {quiz.students} élève(s) dans la classe</p>
          {teacher && <button className="btn btn-primary" onClick={() => control('start')}>▶ Démarrer</button>}
        </div>
      )}

      {(quiz.state === 'question' || quiz.state === 'reveal') && q && (
        <div className="lq-body">
          <div className="lq-question">
            {quiz.state === 'question' && <Timer endsAt={quiz.ends_at} />}
            <h2>{q.prompt}</h2>
            {q.multiple && <p className="muted">Plusieurs réponses possibles.</p>}
          </div>
          <div className="lq-choices">
            {q.choices.map((c, i) => {
              const right = quiz.state === 'reveal' && q.answer?.includes(i)
              const mine = (quiz.my_answer?.chosen || picked).includes(i)
              return (
                <button key={i} className={`lq-choice ${COLORS[i % 6]} ${right ? 'right' : ''} ${quiz.state === 'reveal' && !right ? 'dim' : ''} ${mine ? 'mine' : ''}`}
                  onClick={() => choose(i)} disabled={teacher || !!quiz.my_answer || quiz.state !== 'question'} aria-pressed={mine}>
                  <span aria-hidden="true">{SHAPES[i % 6]}</span> {c}
                  {(teacher || quiz.state === 'reveal') && quiz.distribution && <small className="lq-count">{quiz.distribution[i]}</small>}
                  {right && <span className="lq-tick"> ✓</span>}
                </button>
              )
            })}
          </div>
          {!teacher && q.multiple && !quiz.my_answer && quiz.state === 'question' && (
            <div className="lq-center"><button className="btn btn-primary" disabled={!picked.length} onClick={() => send(picked)}>Valider</button></div>
          )}
          <div className="lq-status">
            {teacher && <span>{quiz.answered}/{quiz.students} réponse(s){total ? '' : ''}</span>}
            {!teacher && quiz.state === 'question' && quiz.my_answer && <span>Réponse envoyée ✔ Attendez la correction…</span>}
            {!teacher && quiz.state === 'reveal' && (quiz.my_answer
              ? <strong>{quiz.my_answer.correct ? `Bravo ! +${quiz.my_answer.points} points` : 'Raté pour cette fois.'}</strong>
              : <strong>Pas de réponse.</strong>)}
            {quiz.state === 'reveal' && q.explanation && <p className="muted">{q.explanation}</p>}
          </div>
          {quiz.state === 'reveal' && <Board quiz={quiz} />}
          {teacher && (
            <div className="lq-center row">
              {quiz.state === 'question' && <button className="btn btn-primary" onClick={() => control('reveal')}>Afficher la réponse</button>}
              {quiz.state === 'reveal' && <button className="btn btn-primary" onClick={() => control('next')}>{quiz.index + 1 < quiz.total ? 'Question suivante →' : 'Voir le podium'}</button>}
              <button className="btn btn-ghost" onClick={() => control('finish')}>Terminer</button>
            </div>
          )}
        </div>
      )}

      {quiz.state === 'finished' && (
        <div className="lq-center stack">
          <h2>🏆 Classement final</h2>
          <Board quiz={quiz} />
          {!teacher && quiz.my_points != null && <p>Vous avez {quiz.my_points} points ({quiz.my_rank}ᵉ). Vos réponses comptent dans votre progression.</p>}
        </div>
      )}
    </div>
  )
}
