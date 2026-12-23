// v9.1: short Wikipedia summary (fr or ar), fetched through our server and cached there.
import { useEffect, useState } from 'react'
import { api } from '../lib/api'

export default function WikiCard({ query, lang = 'fr', onClose }) {
  const [state, setState] = useState({ loading: true })
  useEffect(() => {
    let live = true
    setState({ loading: true })
    api.get(`/api/sciences/wiki?lang=${lang}&q=${encodeURIComponent(query)}`)
      .then((d) => live && setState({ data: d }))
      .catch((e) => live && setState({ error: e.status === 404 ? (lang === 'ar' ? 'لا توجد مقالة.' : 'Aucun article trouvé.') : e.message }))
    return () => { live = false }
  }, [query, lang])
  const d = state.data
  return (
    <div className="wiki-card" dir={lang === 'ar' ? 'rtl' : 'ltr'} lang={lang}>
      <div className="wiki-head">
        <span className="wiki-logo" aria-hidden="true">W</span>
        <strong>{d?.title || query}</strong>
        <span className="faint">Wikipédia {lang.toUpperCase()}</span>
        {onClose && <button className="wiki-close" onClick={onClose} aria-label="Fermer">×</button>}
      </div>
      {state.loading && <div className="faint"><span className="spinner" /></div>}
      {state.error && <p className="faint" style={{ margin: 0 }}>{state.error}</p>}
      {d && (
        <div className="wiki-body">
          {d.thumb && <img src={d.thumb} alt="" loading="lazy" />}
          <p>{d.extract}</p>
        </div>
      )}
      {d && <a className="wiki-more" href={d.url} target="_blank" rel="noopener noreferrer">{lang === 'ar' ? 'اقرأ المقالة كاملة' : 'Lire l’article complet'} ↗</a>}
    </div>
  )
}
