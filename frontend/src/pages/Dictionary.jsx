import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import ListenButton from '../components/ListenButton'
import WikiCard from '../components/WikiCard'
import { Link, useSearchParams } from 'react-router-dom'
import ChapterPicker from '../components/ChapterPicker'
import { Empty, ErrorState, Loading } from '../components/States'
import { usePrefs } from '../lib/prefs'
import { useFetch } from '../lib/useFetch'
import { SubjectSwitcher, useSubjects } from '../lib/subjects'
import './pages.css'

export default function Dictionary() {
  const { t } = usePrefs()
  const [q, setQ] = useState('')
  const [debounced, setDebounced] = useState('')
  useEffect(() => {
    const id = setTimeout(() => setDebounced(q.trim()), 250)
    return () => clearTimeout(id)
  }, [q])
  const [params, setParams] = useSearchParams()
  const chapter = params.get('chapitre') || ''
  const { current: subject } = useSubjects()
  const query = new URLSearchParams({ subject, ...(debounced && { q: debounced }), ...(chapter && { chapter_id: chapter }) }).toString()
  const { data, error, loading, reload } = useFetch(`/api/terms${query ? `?${query}` : ''}`)
  const pickChapter = (v) => setParams(v ? { chapitre: v } : {})
  const [wiki, setWiki] = useState(null)          // { id, q, lang } of the open Wikipedia summary
  const [searchWiki, setSearchWiki] = useState(false)
  // v10: « Mon vocabulaire » — termes mis de côté pour les réviser (stockés dans mes travaux, privés).
  const { user } = useAuth()
  const [mine, setMine] = useState({})
  useEffect(() => {
    if (!user) return
    api.get('/api/sci-items?kind=vocab&full=1').then((d) => setMine(Object.fromEntries(d.items.map((i) => [i.data?.term_id, i.id])))).catch(() => {})
  }, [user])
  const toggleVocab = async (term) => {
    const id = mine[term.id]
    if (id) { await api.del(`/api/sci-items/${id}`).catch(() => {}); setMine((m) => { const n = { ...m }; delete n[term.id]; return n }); return }
    const r = await api.post('/api/sci-items', { kind: 'vocab', title: term.term_fr, chapter_id: term.chapter_id || null,
      data: { term_id: term.id, ar: term.term_ar || '', definition: term.definition || '', simple: term.simple_explanation || '' } }).catch(() => null)
    if (r) setMine((m) => ({ ...m, [term.id]: r.item.id }))
  }
  useEffect(() => setSearchWiki(false), [debounced])

  return (
    <div>
      <header className="page-head">
        <h1>{t('dict.title')}</h1>
        <p className="muted">{t('dict.subtitle')}</p>
        <SubjectSwitcher compact onChange={() => pickChapter('')} />
      </header>
      <div role="search" className="row" style={{ marginBottom: '1.25rem', flexWrap: 'wrap' }}>
        <label htmlFor="dict-q" className="sr-only">{t('common.search')}</label>
        <input id="dict-q" className="input" dir="auto" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('dict.placeholder')} style={{ flex: '1 1 16rem' }} />
        <ChapterPicker id="dict-chapter" value={chapter} onChange={pickChapter} allLabel={t('dict.allChapters')} />
        {data && <span className="faint">{data.terms.length} {t('dict.count')}</span>}
      </div>
      {debounced.length >= 2 && (
        <div className="dict-wiki">
          {searchWiki
            ? <WikiCard query={debounced} lang={/[\u0600-\u06FF]/.test(debounced) ? 'ar' : 'fr'} onClose={() => setSearchWiki(false)} />
            : <button className="btn btn-sm btn-ghost" onClick={() => setSearchWiki(true)}>Chercher « {debounced} » sur Wikipédia</button>}
        </div>
      )}
      {loading && !data ? <Loading /> : error ? <ErrorState error={error} onRetry={reload} /> : !data.terms.length ? (
        <Empty icon="📖">{debounced ? t('dict.noResult') : t('dict.empty')}</Empty>
      ) : (
        <div className="grid term-grid">
          {data.terms.map((term) => (
            <article key={term.id} className="card term-card">
              <header>
                <h3>{term.term_fr} {term.origin === 'ai_draft' && !term.verified && <span className="badge badge-amber" title={t('common.aiDraft')} style={{ fontSize: '0.7rem', verticalAlign: 'middle' }}>🤖 IA</span>}</h3>
                {term.term_ar && <p className="ar term-ar" lang="ar" dir="rtl">{term.term_ar}</p>}
                <span className="row" style={{ gap: '0.3rem' }}>
                  <ListenButton className="btn btn-ghost btn-sm" label="FR" text={term.term_fr} lang="fr-FR" />
                  {term.term_ar && <ListenButton className="btn btn-ghost btn-sm" label="AR" text={term.term_ar} lang="ar-SA" />}
                  {user && <button className="btn btn-ghost btn-sm" aria-pressed={!!mine[term.id]} onClick={() => toggleVocab(term)}
                    title={mine[term.id] ? 'Retirer de mon vocabulaire' : 'Ajouter à mon vocabulaire'}>{mine[term.id] ? '★ Mon vocabulaire' : '☆ Mon vocabulaire'}</button>}
                  <button className="btn btn-ghost btn-sm" aria-expanded={wiki?.id === term.id} onClick={() => setWiki(wiki?.id === term.id ? null : { id: term.id, q: term.term_fr, lang: 'fr' })} title="Résumé Wikipédia">Wiki</button>
                </span>
              </header>
              {term.definition && <p>{term.definition}</p>}
              {term.simple_explanation && (
                <p className="muted"><strong>{t('dict.simple')} : </strong>{term.simple_explanation}</p>
              )}
              {term.example && <p className="term-example"><strong>{t('dict.example')} : </strong>{term.example}</p>}
              {term.related.length > 0 && (
                <div className="row" style={{ gap: '0.35rem' }}>
                  <span className="faint">{t('dict.related')} :</span>
                  {term.related.map((r) => <button key={r} className="badge" onClick={() => setQ(r)}>{r}</button>)}
                </div>
              )}
              {wiki?.id === term.id && (
                <>
                  <WikiCard query={wiki.q} lang={wiki.lang} onClose={() => setWiki(null)} />
                  {term.term_ar && (
                    <button className="btn btn-ghost btn-sm" onClick={() => setWiki(wiki.lang === 'fr' ? { ...wiki, q: term.term_ar, lang: 'ar' } : { ...wiki, q: term.term_fr, lang: 'fr' })}>
                      {wiki.lang === 'fr' ? 'ويكيبيديا بالعربية' : 'Wikipédia en français'}
                    </button>
                  )}
                </>
              )}
              {term.chapter && <p className="faint">{t('dict.chapter')} : <Link to={`/app/chapitre/${term.chapter_id}`}>{term.chapter}</Link></p>}
              {term.lesson && <p className="faint">{t('dict.lesson')} : <Link to={`/app/cours/${term.lesson_id}`}>{term.lesson}</Link></p>}
            </article>
          ))}
        </div>
      )}
    </div>
  )
}
