// Settings → Notifications: push on this device, test, devices, kinds (in-app / push), quiet hours.
import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { PUSH_WHY, disablePush, enablePush, permission, pushActive, pushSupport } from '../lib/push'

export default function NotificationSettings() {
  const [data, setData] = useState(null)
  const [devices, setDevices] = useState([])
  const [active, setActive] = useState(false)
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const support = pushSupport()

  const loadDevices = () => api.get('/api/notifications/push/devices').then((d) => setDevices(d.devices)).catch(() => {})
  useEffect(() => {
    api.get('/api/notifications/prefs').then(setData).catch((e) => setMsg({ error: e.message }))
    pushActive().then(setActive)
    loadDevices()
  }, [])

  const save = async (patch) => {
    try { setData(await api.put('/api/notifications/prefs', patch)) } catch (e) { setMsg({ error: e.message }) }
  }
  const toggleKind = (kind, ch, value) => save({ kinds: { [kind]: { [ch]: value } } })
  const togglePush = async () => {
    setBusy(true); setMsg(null)
    try {
      if (active) { await disablePush(); setActive(false); setMsg({ ok: 'Notifications push désactivées sur cet appareil.' }) }
      else { await enablePush(); setActive(true); setMsg({ ok: 'Notifications push activées sur cet appareil.' }) }
      loadDevices()
    } catch (e) { setMsg({ error: PUSH_WHY[e.message] || e.message }) } finally { setBusy(false) }
  }
  const test = async () => {
    setBusy(true); setMsg(null)
    try {
      const r = await api.post('/api/notifications/push/test')
      setMsg(r.sent ? { ok: `Notification de test envoyée à ${r.sent} appareil(s). Elle peut mettre quelques secondes.` }
        : { error: r.subscriptions ? 'Le service de notification a refusé l’envoi (connexion Internet du serveur ?).' : 'Aucun appareil abonné.' })
    } catch (e) { setMsg({ error: e.message }) } finally { setBusy(false) }
  }
  const removeDevice = async (id) => { await api.del(`/api/notifications/push/devices/${id}`); loadDevices(); pushActive().then(setActive) }

  if (!data) return <section className="card" id="notifications"><div className="spinner" /></section>
  const { prefs, kinds } = data
  return (
    <section className="card stack" id="notifications">
      <h2 className="section-title">🔔 Notifications</h2>
      <div className="notif-push-box">
        <div>
          <strong>Sur cet appareil</strong>
          <p className="faint" style={{ margin: '.2rem 0 0' }}>
            {!support.ok ? PUSH_WHY[support.why] : permission() === 'denied' ? PUSH_WHY.denied
              : active ? 'Activées : vous êtes prévenu même quand le site est fermé.'
                : 'Recevez les nouveautés même quand le site est fermé (gratuit, sans compte externe).'}
          </p>
        </div>
        <div className="row">
          <button className={`btn btn-sm ${active ? '' : 'btn-primary'}`} disabled={!support.ok || busy || permission() === 'denied'} onClick={togglePush}>
            {active ? 'Désactiver' : 'Activer'}</button>
          {active && <button className="btn btn-sm btn-ghost" disabled={busy} onClick={test}>Tester</button>}
        </div>
      </div>
      {msg?.ok && <div className="alert alert-ok">{msg.ok}</div>}
      {msg?.error && <div className="alert alert-error">{msg.error}</div>}
      {devices.length > 0 && (
        <details>
          <summary>Appareils abonnés ({devices.length})</summary>
          <ul className="notif-devices">
            {devices.map((d) => (
              <li key={d.id}><span>{d.device}{d.current && <em className="faint"> · cet appareil</em>}</span>
                <button className="btn btn-ghost btn-sm" onClick={() => removeDevice(d.id)}>Retirer</button></li>
            ))}
          </ul>
        </details>
      )}
      <table className="notif-kinds">
        <thead><tr><th>Type</th><th>Dans le site</th><th>Push</th></tr></thead>
        <tbody>
          {kinds.map((k) => (
            <tr key={k.id}>
              <td>{k.label}</td>
              <td><input type="checkbox" aria-label={`${k.label} : dans le site`} checked={prefs.kinds[k.id].inapp} disabled={k.locked}
                onChange={(e) => toggleKind(k.id, 'inapp', e.target.checked)} /></td>
              <td><input type="checkbox" aria-label={`${k.label} : push`} checked={prefs.kinds[k.id].push}
                onChange={(e) => toggleKind(k.id, 'push', e.target.checked)} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <fieldset className="notif-quiet">
        <legend><label className="row" style={{ gap: '.5rem' }}>
          <input type="checkbox" checked={prefs.quiet.enabled} onChange={(e) => save({ quiet: { enabled: e.target.checked } })} />
          🌙 Heures calmes (pas de push)</label></legend>
        <div className="row">
          <label className="field">De <input className="input" type="time" value={prefs.quiet.start} disabled={!prefs.quiet.enabled}
            onChange={(e) => save({ quiet: { start: e.target.value } })} /></label>
          <label className="field">à <input className="input" type="time" value={prefs.quiet.end} disabled={!prefs.quiet.enabled}
            onChange={(e) => save({ quiet: { end: e.target.value } })} /></label>
        </div>
      </fieldset>
      <fieldset className="notif-quiet">
        <legend><label className="row" style={{ gap: '.5rem' }}>
          <input type="checkbox" checked={prefs.study.enabled} onChange={(e) => save({ study: { enabled: e.target.checked } })} />
          📚 Me rappeler de réviser</label></legend>
        <div className="row" style={{ flexWrap: 'wrap', gap: '.8rem' }}>
          <label className="field">À <input className="input" type="time" value={prefs.study.time} disabled={!prefs.study.enabled}
            onChange={(e) => save({ study: { time: e.target.value } })} /></label>
          <div className="notif-study-days" role="group" aria-label="Jours">
            {['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((d, i) => {
              const on = prefs.study.days.includes(i)
              return <button key={d} type="button" className={`chip ${on ? 'active' : ''}`} aria-pressed={on} disabled={!prefs.study.enabled}
                onClick={() => save({ study: { days: on ? prefs.study.days.filter((x) => x !== i) : [...prefs.study.days, i] } })}>{d}</button>
            })}
          </div>
        </div>
        <small className="faint">Avec votre programme du jour (Planning). Rien si tout est déjà fait.</small>
        <label className="row" style={{ gap: '.5rem', marginTop: '.5rem' }}>
          <input type="checkbox" checked={prefs.streak} onChange={(e) => save({ streak: e.target.checked })} />
          🔥 Me prévenir le soir (20h30) si ma série de jours risque de s’arrêter</label>
      </fieldset>
      <p className="faint" style={{ margin: 0 }}>Les rappels de devoirs (la veille et 1 h avant) arrivent automatiquement tant que le devoir n’est pas rendu.
        Quand le site est ouvert, les nouveautés arrivent directement dans la cloche 🔔 (pas de push en double).
        Les alertes de sécurité restent toujours visibles dans le site.</p>
    </section>
  )
}
