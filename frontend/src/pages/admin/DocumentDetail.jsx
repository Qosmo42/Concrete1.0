import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ErrorState, Loading } from '../../components/States'
import { api } from '../../lib/api'
import { useFetch } from '../../lib/useFetch'
import { FlagButtons } from './Documents'

function ChunkEditor({ chunk }) {
  const [text, setText] = useState(chunk.text)
  const [saved, setSaved] = useState(chunk.text)
  const [state, setState] = useState(null)
  const save = async () => {
    setState('saving')
    try {
      const r = await api.patch(`/api/admin/chunks/${chunk.id}`, { text })
      setSaved(r.text)
      setState('ok')
    } catch (err) {
      setState(err.message)
    }
  }
  return (
    <div className="chunk">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="badge">Page {chunk.page}</span>
        <div className="row" style={{ gap: '0.4rem' }}>
          {state === 'ok' && text === saved && <span className="faint">Enregistré et réindexé</span>}
          {state && !['ok', 'saving'].includes(state) && <span className="badge badge-red">{state}</span>}
          <button className="btn btn-sm" disabled={text === saved || state === 'saving'} onClick={save}>Enregistrer</button>
        </div>
      </div>
      <textarea className="textarea" dir="auto" value={text} onChange={(e) => setText(e.target.value)} rows={6} aria-label={`Passage page ${chunk.page}`} />
    </div>
  )
}

export default function DocumentDetail() {
  const { id } = useParams()
  const { data, error, loading, reload } = useFetch(`/api/admin/documents/${id}`)
  const [err, setErr] = useState(null)
  if (loading && !data) return <Loading />
  if (error && !data) return <ErrorState error={error} onRetry={reload} />
  const { document: d, chunks } = data
  const patch = (body) => api.patch(`/api/admin/documents/${d.id}`, body).then(reload).catch((e) => setErr(e.message))

  return (
    <div className="stack">
      <Link to="/admin" className="faint">← Documents</Link>
      <header className="page-head row" style={{ justifyContent: 'space-between' }}>
        <div>
          <h1>{d.title}</h1>
          <p className="muted" style={{ margin: 0 }}>{d.original_filename} · {d.page_count} pages · {chunks.length} passages</p>
        </div>
        <FlagButtons item={d} onChange={patch} disabledPublish={d.status !== 'ready'} />
      </header>
      {err && <div className="alert alert-error">{err}</div>}
      <div className="alert">
        Relisez le texte extrait : corrigez les coupures de lignes, symboles ou erreurs avant de marquer le document comme vérifié.
        Chaque modification est réindexée immédiatement.
      </div>
      {chunks.map((c) => <ChunkEditor key={c.id} chunk={c} />)}
    </div>
  )
}
