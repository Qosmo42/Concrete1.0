// v10.2 — Modules par rôle : couper un outil pour les élèves et/ou les professeurs.
// Le serveur applique la règle (403 sur les routes du module) ; ici on ne fait que la régler.
import { useEffect, useState } from 'react'
import Icon from '../../components/Icon'
import { ErrorState, Loading } from '../../components/States'
import { api } from '../../lib/api'
import { useFetch } from '../../lib/useFetch'

export default function Modules() {
  const { data, error, loading, reload } = useFetch('/api/admin/modules')
  const [off, setOff] = useState(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null)
  useEffect(() => { if (data) setOff(Object.fromEntries(data.modules.map((m) => [m.id, m.off]))) }, [data])
  if (loading && !data) return <Loading />
  if (error) return <ErrorState error={error} onRetry={reload} />
  if (!off) return <Loading />
  const saved = Object.fromEntries(data.modules.map((m) => [m.id, m.off]))
  const dirty = JSON.stringify(off) !== JSON.stringify(saved)
  const toggle = (id, role) => setOff((o) => ({ ...o, [id]: o[id].includes(role) ? o[id].filter((r) => r !== role) : [...o[id], role].sort() }))
  const save = async () => {
    setBusy(true); setNote(null)
    try { await api.put('/api/admin/modules', { off }); await reload(); setNote({ ok: true, text: 'Enregistré. Les utilisateurs concernés voient le changement au prochain chargement de page.' }) } catch (e) { setNote({ ok: false, text: e.message }) } finally { setBusy(false) }
  }
  const offCount = Object.values(off).filter((r) => r.length).length
  return (
    <div className="adm-page">
      <div className="adm-head">
        <div>
          <h1>Modules par rôle</h1>
          <p className="muted">Coupez un outil pour les élèves ou les professeurs (par exemple les appels pendant les examens). Les administrateurs gardent toujours tout, pour pouvoir le rallumer.</p>
        </div>
      </div>
      <div className="adm-stats">
        <div className="adm-stat anim-pop"><span>Modules</span><strong>{data.modules.length}</strong><small>réglables</small></div>
        <div className="adm-stat anim-pop"><span>Coupés</span><strong className={offCount ? 'text-warn' : ''}>{offCount}</strong><small>pour au moins un rôle</small></div>
      </div>
      <section className="adm-card anim-pop">
        <div className="adm-card-head"><h2><Icon name="layers" size={18} /> Activer / désactiver</h2></div>
        <div className="adm-card-body">
          <div className="table-wrap">
            <table className="table modules-table">
              <thead><tr><th>Module</th>{data.roles.map((r) => <th key={r.id} style={{ textAlign: 'center' }}>{r.label}s</th>)}</tr></thead>
              <tbody>
                {data.modules.map((m) => (
                  <tr key={m.id}>
                    <td><strong>{m.label}</strong><div className="faint">{m.desc}</div></td>
                    {data.roles.map((r) => {
                      const on = !off[m.id].includes(r.id)
                      return (
                        <td key={r.id} style={{ textAlign: 'center' }}>
                          <label className="switch" title={`${m.label} — ${r.label}s`}>
                            <input type="checkbox" checked={on} onChange={() => toggle(m.id, r.id)} aria-label={`${m.label} pour les ${r.label.toLowerCase()}s`} />
                            <span className="track" aria-hidden="true" />
                            <span className="switch-text">{on ? 'Activé' : 'Coupé'}</span>
                          </label>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {note && <div className={`alert ${note.ok ? 'alert-ok' : 'alert-error'}`} style={{ marginTop: '.8rem' }}>{note.text}</div>}
        </div>
        <div className="adm-card-foot">
          <button className="btn btn-ghost btn-sm" disabled={!dirty || busy} onClick={() => setOff(saved)}>Annuler</button>
          <button className="btn btn-primary btn-sm" disabled={!dirty || busy} onClick={save}>Enregistrer</button>
        </div>
      </section>
    </div>
  )
}
