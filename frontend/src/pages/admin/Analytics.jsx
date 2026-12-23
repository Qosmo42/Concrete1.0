// v10.3 — Analyses pédagogiques : chiffres agrégés (aucune donnée nominative).
// Réussite par chapitre, questions les plus ratées, contenus manquants, engagement des élèves.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from '../../components/Icon'
import { ErrorState, Loading } from '../../components/States'
import { useFetch } from '../../lib/useFetch'
import { CountUp } from './ui'
import '../pages.css'

const PERIODS = [[7, '7 jours'], [30, '30 jours'], [90, '3 mois'], [365, '12 mois']]
const ENGAGEMENT = [['week', 'Actifs cette semaine'], ['month', 'Actifs ce mois-ci (pas cette semaine)'], ['inactive', 'Inactifs depuis plus de 30 jours'], ['never', 'Jamais d’activité d’étude']]
const ACTIVITY = { lesson: 'Leçons terminées', quiz: 'QCM', flashcard: 'Flashcards', exercise: 'Exercices', reasoning_ok: 'Raisonnements réussis', reasoning_ko: 'Raisonnements à revoir' }

function Level({ value }) {
  if (value == null) return <span className="faint">—</span>
  const [label, cls] = value < 50 ? ['à retravailler', 'badge-red'] : value < 70 ? ['fragile', 'badge-amber'] : ['acquis', 'badge-green']
  return <span className={`badge ${cls}`}>{label}</span>
}

function Bar({ value, max = 100, title }) {
  return <div className="meter-line ana-bar" title={title}><span style={{ width: `${max ? Math.round((100 * value) / max) : 0}%` }} /></div>
}

export default function Analytics() {
  const [days, setDays] = useState(30)
  const { data, error, loading, reload } = useFetch(`/api/admin/analytics?days=${days}`)
  if (loading && !data) return <Loading />
  if (error) return <ErrorState error={error} onRetry={reload} />
  const d = data
  const worked = d.chapters.filter((c) => c.answers > 0)
  const avg = worked.length ? Math.round(worked.reduce((s, c) => s + c.success * c.answers, 0) / worked.reduce((s, c) => s + c.answers, 0)) : null
  const maxAct = Math.max(1, ...Object.values(d.activity))
  return (
    <div className="adm-page">
      <div className="adm-head">
        <div>
          <h1>Analyses pédagogiques</h1>
          <p className="muted">Ce que les élèves réussissent, ce qui bloque, et ce qui manque dans le contenu. Chiffres agrégés, sans noms.</p>
        </div>
        <label className="field" style={{ minWidth: 160 }}>Période
          <select className="select" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            {PERIODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
      </div>

      <div className="adm-stats">
        <div className="adm-stat anim-pop"><span>Élèves actifs (7 j)</span><strong><CountUp value={d.engagement.week} /></strong><small>sur {d.students} comptes élèves</small></div>
        <div className="adm-stat anim-pop"><span>Réussite moyenne aux QCM</span><strong>{avg == null ? '—' : `${avg} %`}</strong><small>{PERIODS.find(([v]) => v === d.days)?.[1]}</small></div>
        <div className="adm-stat anim-pop"><span>Chapitres à compléter</span><strong className={d.gaps.length ? 'text-warn' : ''}>{d.gaps.length}</strong><small>leçon, QCM ou exercices manquants</small></div>
        <div className="adm-stat anim-pop"><span>Attestations délivrées</span><strong><CountUp value={d.certificates} /></strong><small>tous chapitres</small></div>
      </div>

      <div className="adm-grid-2">
        <section className="adm-card anim-pop">
          <div className="adm-card-head"><h2><Icon name="users" size={18} /> Engagement des élèves</h2></div>
          <div className="adm-card-body stack">
            {ENGAGEMENT.map(([k, label]) => (
              <div key={k} className="ana-row">
                <span>{label}</span>
                <Bar value={d.engagement[k]} max={d.students} title={`${d.engagement[k]} élève(s) sur ${d.students}`} />
                <strong>{d.engagement[k]}</strong>
              </div>
            ))}
          </div>
        </section>
        <section className="adm-card anim-pop">
          <div className="adm-card-head"><h2><Icon name="chart" size={18} /> Activités d’étude</h2><span className="faint">{PERIODS.find(([v]) => v === d.days)?.[1]}</span></div>
          <div className="adm-card-body stack">
            {Object.keys(d.activity).length ? Object.entries(d.activity).sort((a, b) => b[1] - a[1]).map(([k, n]) => (
              <div key={k} className="ana-row">
                <span>{ACTIVITY[k] || k}</span>
                <Bar value={n} max={maxAct} title={`${n} ${ACTIVITY[k] || k}`} />
                <strong>{n}</strong>
              </div>
            )) : <p className="faint" style={{ margin: 0 }}>Aucune activité d’étude sur la période.</p>}
          </div>
        </section>
      </div>

      <section className="adm-card anim-pop">
        <div className="adm-card-head"><h2><Icon name="book" size={18} /> Réussite par chapitre</h2><span className="faint">dernières réponses des élèves aux QCM</span></div>
        <div className="adm-card-body">
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Chapitre</th><th>Élèves</th><th>Réponses</th><th style={{ minWidth: 200 }}>Réussite</th><th>Contenu publié</th></tr></thead>
              <tbody>
                {d.chapters.map((c) => (
                  <tr key={c.id}>
                    <td><strong>{c.title}</strong>{!c.published && <div className="faint">non publié</div>}</td>
                    <td>{c.students}</td>
                    <td>{c.answers}</td>
                    <td>
                      {c.success == null ? <span className="faint">pas de réponse</span> : (
                        <div className="ana-success"><Bar value={c.success} title={`${c.success} % de bonnes réponses`} /><span>{c.success} %</span><Level value={c.success} /></div>
                      )}
                    </td>
                    <td className="faint">{c.lessons} leçon(s) ({c.lessons_verified} vérifiée(s)) · {c.questions} QCM · {c.exercises} exercice(s)</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <div className="adm-grid-2">
        <section className="adm-card anim-pop">
          <div className="adm-card-head"><h2><Icon name="target" size={18} /> Questions les plus ratées</h2></div>
          <div className="adm-card-body stack">
            {d.hardest.length ? d.hardest.map((q) => (
              <div key={q.id} className="ana-question">
                <p dir="auto">{q.prompt}</p>
                <span className="faint">{q.chapter} · {q.answers} réponses · <strong className={q.success < 50 ? 'text-bad' : ''}>{q.success} % de réussite</strong></span>
              </div>
            )) : <p className="faint" style={{ margin: 0 }}>Aucune question ratée par la majorité des élèves (une question apparaît ici dès {d.thresholds.question_answers} réponses et moins de 60 % de réussite).</p>}
            {d.hardest.length > 0 && <p className="faint" style={{ margin: 0 }}>Une question très ratée peut signaler une notion à revoir en classe, ou une question mal formulée : relisez-la dans <Link to="/admin/bibliotheque">QCM & exercices</Link>.</p>}
          </div>
        </section>
        <section className="adm-card anim-pop">
          <div className="adm-card-head"><h2><Icon name="layers" size={18} /> Contenus à compléter</h2></div>
          <div className="adm-card-body stack">
            {d.gaps.length ? d.gaps.map((c) => (
              <div key={c.id} className="ana-gap">
                <strong>{c.title}</strong>
                <span className="faint">
                  {[c.lessons === 0 && 'aucune leçon publiée', c.questions < 5 && `${c.questions} QCM seulement`, c.exercises === 0 && 'aucun exercice'].filter(Boolean).join(' · ')}
                </span>
              </div>
            )) : <p className="faint" style={{ margin: 0 }}>Chaque chapitre publié a une leçon, au moins 5 QCM et un exercice.</p>}
            <div className="row" style={{ gap: '.5rem' }}>
              <Link className="btn btn-sm" to="/admin/programme">Programme & leçons</Link>
              <Link className="btn btn-sm" to="/admin/import">Importer en JSON</Link>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
