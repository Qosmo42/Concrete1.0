// Settings → "Messages, confidentialité et sons".
import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { SOUND_LABELS, playTone, saveSoundSettings, soundSettings } from '../lib/sounds'

export default function ChatPrivacySounds() {
  const { user } = useAuth()
  const [vis, setVis] = useState(null)
  const [s, setS] = useState(soundSettings)
  useEffect(() => { if (user) api.get('/api/messages/settings').then((d) => setVis(d.last_seen_visibility)).catch(() => {}) }, [user])
  const update = (patch) => { const n = { ...s, ...patch }; setS(n); saveSoundSettings(n) }
  return (
    <section className="card stack" id="sons">
      <h2 className="section-title">💬 Messages, confidentialité et sons</h2>
      {user && vis && (
        <label className="field">Qui voit « En ligne » et « Vu à … »
          <select className="select" value={vis} onChange={async (e) => { setVis((await api.put('/api/messages/settings', { last_seen_visibility: e.target.value })).last_seen_visibility) }}>
            <option value="everyone">Tous les membres</option><option value="contacts">Mes contacts</option><option value="nobody">Personne</option>
          </select></label>
      )}
      <label className="row" style={{ gap: '0.5rem' }}><input type="checkbox" checked={s.silent} onChange={(e) => update({ silent: e.target.checked })} />🔇 Mode silencieux (aucun son)</label>
      <label className="field">Volume : {Math.round(s.volume * 100)} %
        <input type="range" min="0" max="1" step="0.05" value={s.volume} onChange={(e) => update({ volume: Number(e.target.value) })} /></label>
      <div className="form-grid">
        {[['message', 'Son des messages', SOUND_LABELS], ['notification', 'Son des notifications', SOUND_LABELS], ['call', 'Sonnerie d’appel', { ring: 'Sonnerie', chime: 'Carillon', bell: 'Cloche', none: 'Silencieux' }],
          ['video', 'Sonnerie d’appel vidéo', { video: 'Arpège', ring: 'Sonnerie', bell: 'Cloche', none: 'Silencieux' }]].map(([k, label, opts]) => (
          <label key={k} className="field">{label}
            <span className="row"><select className="select" value={s[k]} onChange={(e) => update({ [k]: e.target.value })}>
              {Object.entries(opts).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              <button type="button" className="btn btn-sm" onClick={() => playTone(s[k], { force: true })} aria-label="Écouter">▶</button></span></label>
        ))}
      </div>
      <p className="faint" style={{ margin: 0 }}>Le navigateur ne joue un son qu’après une première interaction avec la page, et jamais si votre appareil est en silencieux.
        Chaque conversation peut avoir son propre son (⚙ dans la conversation).</p>
    </section>
  )
}
