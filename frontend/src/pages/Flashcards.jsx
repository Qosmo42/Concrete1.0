import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import ChapterPicker from '../components/ChapterPicker'
import { Empty, ErrorState, Loading, LoginPrompt } from '../components/States'
import { api } from '../lib/api'
import { useFetch } from '../lib/useFetch'
import { SubjectSwitcher, useSubjects } from '../lib/subjects'
import './pages.css'
import './qcm.css'

const BOX_DAYS = { 1: '1 j', 2: '2 j', 3: '4 j', 4: '8 j', 5: '16 j' }

export default function Flashcards() {
  const [params, setParams] = useSearchParams()
  const chapter = params.get('chapitre') || ''
  const { current } = useSubjects()
  const url = `/api/flashcards?limit=20&subject=${current}${chapter ? `&chapter_id=${chapter}` : ''}`
  const { data, error, loading, reload } = useFetch(url)
  const [i, setI] = useState(0)
  const [flipped, setFlipped] = useState(false)
  const [stats, setStats] = useState({ known: 0, again: 0 })
  const [saveError, setSaveError] = useState(null)

  useEffect(() => { setI(0); setFlipped(false); setStats({ known: 0, again: 0 }) }, [data])

  const answer = async (known) => {
    const card = data.cards[i]
    if (data.saved) {
      try {
        await api.post(`/api/flashcards/${card.term_id}/review`, { known })
        setSaveError(null)
      } catch (e) {
        setSaveError(e.message)
      }
    }
    setStats((s) => ({ ...s, [known ? 'known' : 'again']: s[known ? 'known' : 'again'] + 1 }))
    setFlipped(false)
    setI(i + 1)
  }

  const card = data?.cards?.[i]
  return (
    <div className="stack" style={{ gap: '1.25rem', maxWidth: 760 }}>
      <header className="page-head">
        <h1>Flashcards</h1>
        <p className="muted">Les termes clés de chaque matière en cartes à retourner, avec répétition espacée (méthode Leitner) : une carte bien connue revient de plus en plus tard, une carte ratée revient demain.</p>
      </header>
      <SubjectSwitcher compact onChange={() => setParams({})} />
      <div className="row">
        <ChapterPicker value={chapter} onChange={(v) => setParams(v ? { chapitre: v } : {})} />
      </div>
      {data && !data.saved && <LoginPrompt>Sans compte, vous pouvez réviser mais vos boîtes Leitner ne sont pas enregistrées.</LoginPrompt>}
      {data?.saved && (
        <div className="leitner" aria-label="Répartition de vos cartes par boîte">
          {[1, 2, 3, 4, 5].map((b) => (
            <div key={b}><strong>{data.boxes[b]}</strong><span className="faint">Boîte {b} · {BOX_DAYS[b]}</span></div>
          ))}
        </div>
      )}
      {saveError && <div className="alert alert-error">{saveError}</div>}
      {loading && !data ? <Loading /> : error ? <ErrorState error={error} onRetry={reload} /> : !data.cards.length ? (
        <Empty icon="🃏" action={<Link className="btn btn-sm" to="/app/dictionnaire">Ouvrir le dictionnaire</Link>}>
          {data.saved && data.total ? 'Aucune carte à réviser aujourd’hui. Revenez demain !' : 'Aucun terme publié pour ce chapitre.'}
        </Empty>
      ) : !card ? (
        <div className="card stack" style={{ textAlign: 'center' }}>
          <h2 style={{ margin: 0 }}>Session terminée 🎉</h2>
          <p className="muted" style={{ margin: 0 }}>{stats.known} carte(s) connue(s), {stats.again} à revoir.</p>
          <div><button className="btn btn-primary" onClick={reload}>Nouvelle session</button></div>
        </div>
      ) : (
        <>
          <span className="faint">Carte {i + 1} / {data.cards.length}{data.saved ? ` · ${data.due} à réviser au total` : ''}</span>
          <button className={`flashcard ${flipped ? 'flipped' : ''}`} onClick={() => setFlipped(!flipped)} aria-label={flipped ? 'Voir le terme' : 'Voir la définition'}>
            <div className="flashcard-inner">
              <div className="flashcard-face card">
                <strong style={{ fontSize: '1.6rem' }}>{card.front}</strong>
                {card.front_ar && <span className="ar" dir="rtl" lang="ar">{card.front_ar}</span>}
                <span className="faint">Touchez pour voir la définition</span>
              </div>
              <div className="flashcard-face flashcard-back card">
                <p style={{ margin: 0 }}>{card.back}</p>
                {card.simple && <p className="muted" style={{ margin: 0 }}>💡 {card.simple}</p>}
                {card.origin === 'ai_draft' && !card.verified && <span className="faint" style={{ fontSize: '0.8rem' }}>🤖 Définition rédigée par IA, non vérifiée</span>}
              </div>
            </div>
          </button>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button className="btn" onClick={() => answer(false)} disabled={!flipped}>↺ À revoir</button>
            <button className="btn btn-primary" onClick={() => answer(true)} disabled={!flipped}>✓ Je savais</button>
          </div>
        </>
      )}
    </div>
  )
}
