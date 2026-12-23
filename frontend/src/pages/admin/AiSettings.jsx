import { useEffect, useState } from 'react'
import { ErrorState, Loading } from '../../components/States'
import { api } from '../../lib/api'
import { useFetch } from '../../lib/useFetch'

export default function AiSettings() {
  const [refresh, setRefresh] = useState(0)
  const cfg = useFetch(`/api/admin/ai${refresh ? `?refresh=1&n=${refresh}` : ''}`)
  const usage = useFetch('/api/admin/usage')
  const [preferred, setPreferred] = useState([])
  const [saved, setSaved] = useState(null)

  useEffect(() => {
    if (cfg.data) setPreferred(cfg.data.preferred_models)
  }, [cfg.data])

  const toggle = (id) => setPreferred((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  const save = async () => {
    await api.put('/api/admin/ai', { preferred_models: preferred })
    setSaved('Ordre de préférence enregistré.')
  }

  return (
    <div className="stack" style={{ gap: '1.5rem' }}>
      <header className="page-head">
        <h1>IA & utilisation</h1>
        <p className="muted" style={{ margin: 0 }}>
          La clé OpenRouter (et Gemini) se règle dans <a href="/admin/integrations">Intégrations & API</a> ; elle n’est jamais envoyée au navigateur.
          Seuls les modèles gratuits (prix 0) d’OpenRouter sont utilisés.
        </p>
      </header>

      <section className="card stack">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 className="section-title" style={{ margin: 0 }}>Modèles gratuits disponibles</h2>
          <button className="btn btn-sm" onClick={() => setRefresh((n) => n + 1)}>Actualiser depuis OpenRouter</button>
        </div>
        {cfg.loading ? <Loading lines={2} /> : cfg.error ? <ErrorState error={cfg.error} onRetry={cfg.reload} /> : !cfg.data.configured ? (
          <div className="alert alert-warn">Aucune clé OpenRouter : ajoutez-la dans <a href="/admin/integrations">Intégrations & API</a>.</div>
        ) : (
          <>
            {cfg.data.discovery_error && <div className="alert alert-error">Découverte impossible : {cfg.data.discovery_error}</div>}
            {!cfg.data.free_models.length && !cfg.data.discovery_error && <div className="alert alert-warn">OpenRouter ne liste aucun modèle gratuit actuellement.</div>}
            <p className="faint" style={{ margin: 0 }}>
              Cochez les modèles à essayer en priorité (dans l’ordre de sélection). Les autres modèles gratuits servent de repli automatique.
            </p>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Priorité</th><th>Modèle</th><th>Contexte</th><th>Images</th></tr></thead>
                <tbody>
                  {cfg.data.free_models.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <label className="row" style={{ gap: '0.4rem' }}>
                          <input type="checkbox" checked={preferred.includes(m.id)} onChange={() => toggle(m.id)} />
                          {preferred.includes(m.id) && <span className="badge badge-cyan">#{preferred.indexOf(m.id) + 1}</span>}
                        </label>
                      </td>
                      <td><strong>{m.name}</strong><div className="faint">{m.id}</div></td>
                      <td>{m.context_length.toLocaleString()}</td>
                      <td>{m.supports_images ? <span className="badge badge-green">Oui</span> : <span className="faint">Non</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="row">
              <button className="btn btn-primary btn-sm" onClick={save}>Enregistrer la priorité</button>
              {saved && <span className="faint" role="status">{saved}</span>}
            </div>
          </>
        )}
      </section>

      <section className="card stack">
        <h2 className="section-title" style={{ margin: 0 }}>Utilisation et erreurs</h2>
        {usage.loading ? <Loading lines={2} /> : usage.error ? <ErrorState error={usage.error} onRetry={usage.reload} /> : (
          <>
            <div className="row">
              <span className="badge">Requêtes : {usage.data.requests}</span>
              <span className="badge">Tokens entrée : {usage.data.prompt_tokens.toLocaleString()}</span>
              <span className="badge">Tokens sortie : {usage.data.completion_tokens.toLocaleString()}</span>
              {Object.entries(usage.data.by_status).map(([k, v]) => (
                <span key={k} className={`badge ${k === 'error' ? 'badge-red' : k === 'fallback' ? 'badge-amber' : 'badge-green'}`}>{k} : {v}</span>
              ))}
            </div>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Date</th><th>Modèle</th><th>Mode</th><th>Sources</th><th>Tokens</th><th>Durée</th><th>Statut</th></tr></thead>
                <tbody>
                  {usage.data.recent.map((r) => (
                    <tr key={r.id}>
                      <td className="faint">{new Date(r.created_at).toLocaleString()}</td>
                      <td>{r.model || '—'}</td>
                      <td>{r.mode}</td>
                      <td>{r.source_count}</td>
                      <td>{r.prompt_tokens + r.completion_tokens}</td>
                      <td>{(r.latency_ms / 1000).toFixed(1)} s</td>
                      <td>
                        <span className={`badge ${r.status === 'error' ? 'badge-red' : r.status === 'fallback' ? 'badge-amber' : 'badge-green'}`}>{r.status}</span>
                        {r.error && <div className="faint">{r.error}</div>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  )
}
