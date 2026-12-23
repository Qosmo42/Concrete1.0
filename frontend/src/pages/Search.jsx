// v13: recherche globale (leçons, PDF, vidéos, exercices, examens, termes, philosophes, concepts).
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../lib/api'
import { useFetch } from '../lib/useFetch'
import { Empty, ErrorState } from '../components/States'

export const TYPE_LABELS = {
  lesson: 'Leçons', document: 'PDF', video: 'Vidéos', exercise: 'Exercices', exam: 'Sujets BAC',
  exam_paper: 'Examens', term: 'Dictionnaire', philosopher: 'Philosophes', concept: 'Concepts',
}
const ICONS = { lesson: '📘', document: '📄', video: '🎬', exercise: '✏️', exam: '🎓', exam_paper: '📝', term: '🔤', philosopher: '🏛', concept: '💡' }

export default function Search() {
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState(params.get('q') || '')
  const [state, setState] = useState({ data: null, error: null, loading: false })
  const subjects = useFetch('/api/subjects')
  const type = params.get('type') || ''
  const subject = params.get('subject') || ''
  const language = params.get('language') || ''
  const query = params.get('q') || ''

  useEffect(() => {
    if (query.length < 2 && !subject) { setState({ data: null, error: null, loading: false }); return }
    let off = false
    setState((s) => ({ ...s, loading: true }))
    const qs = new URLSearchParams({ q: query, ...(type && { type }), ...(subject && { subject }), ...(language && { language }) })
    api.get(`/api/search?${qs}`).then((data) => !off && setState({ data, error: null, loading: false }))
      .catch((error) => !off && setState({ data: null, error, loading: false }))
    return () => { off = true }
  }, [query, type, subject, language])

  const set = (k, v) => { const n = new URLSearchParams(params); if (v) n.set(k, v); else n.delete(k); setParams(n) }
  const list = subjects.data?.subjects || subjects.data || []
  return (
    <div className="stack">
      <header><h1 style={{ margin: 0 }}>Recherche</h1><p className="muted" style={{ margin: '.2rem 0 0' }}>Cherchez dans tout le contenu publié : leçons, PDF (texte compris), vidéos, exercices, examens, dictionnaire et philosophie.</p></header>
      <form className="row" style={{ gap: '.5rem', flexWrap: 'wrap' }} onSubmit={(e) => { e.preventDefault(); set('q', q.trim()) }}>
        <input className="input" style={{ flex: '1 1 260px' }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ex. : photosynthèse, الشخص, dérivée…" dir="auto" autoFocus aria-label="Recherche" />
        <select className="select" style={{ width: 'auto' }} value={subject} onChange={(e) => set('subject', e.target.value)} aria-label="Matière">
          <option value="">Toutes les matières</option>
          {Array.isArray(list) && list.map((s) => <option key={s.slug} value={s.slug}>{s.name || s.label || s.slug}</option>)}
        </select>
        <select className="select" style={{ width: 'auto' }} value={language} onChange={(e) => set('language', e.target.value)} aria-label="Langue">
          <option value="">FR + AR</option><option value="fr">Français</option><option value="ar">العربية</option>
        </select>
        <button className="btn btn-primary">Rechercher</button>
      </form>
      <div className="v13-tabs" role="tablist">
        <button className={`btn btn-sm ${!type ? 'btn-primary' : ''}`} onClick={() => set('type', '')}>Tout</button>
        {Object.entries(TYPE_LABELS).map(([k, l]) => (
          <button key={k} className={`btn btn-sm ${type === k ? 'btn-primary' : ''}`} onClick={() => set('type', k)}>
            {l}{state.data?.counts?.[k] ? ` (${state.data.counts[k]})` : ''}
          </button>
        ))}
      </div>
      {state.error && <ErrorState error={state.error} />}
      {state.loading && <span className="spinner" />}
      {!state.data && !state.loading && <Empty icon="🔎">Tapez au moins deux lettres.</Empty>}
      {state.data && state.data.results.length === 0 && <Empty icon="🤷">Aucun résultat pour « {query} ».</Empty>}
      {state.data && state.data.results.length > 0 && (
        <div className="stack" style={{ gap: '.5rem' }}>
          {state.data.results.map((r) => (
            <Link key={`${r.type}-${r.id}`} to={r.link} className="card search-hit">
              {r.cover_url ? <img src={r.cover_url} alt="" loading="lazy" /> : <span style={{ fontSize: '1.6rem' }} aria-hidden="true">{ICONS[r.type]}</span>}
              <span style={{ minWidth: 0 }}>
                <strong dir="auto">{r.title}</strong>
                <span className="v13-meta muted"><span className="badge">{TYPE_LABELS[r.type]}</span>{r.subject && <span>{r.subject}</span>}{r.language && <span>{r.language.toUpperCase()}</span>}{r.subtitle && <span dir="auto">{r.subtitle}</span>}</span>
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
