// v9.3 — Sauvegardes : exporter tout le site, importer une sauvegarde, restaurer, automatiser.
import { useRef, useState } from 'react'
import Icon from '../../components/Icon'
import { ErrorState, Loading } from '../../components/States'
import { api } from '../../lib/api'
import { useFetch } from '../../lib/useFetch'
import { CountUp } from './ui'

const KIND = {
  manuel: ['pill-info', 'Manuelle'], auto: ['pill-ok', 'Automatique'], 'avant-restauration': ['pill-warn', 'Avant restauration'],
  importe: ['pill-plain', 'Importée'], migration: ['pill-plain', 'Avant mise à jour'],
}
export const size = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(2)} Go` : b >= 1e6 ? `${(b / 1e6).toFixed(1)} Mo` : `${Math.max(1, Math.round(b / 1e3))} Ko`)
const when = (iso) => new Date(iso).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })
const ago = (iso) => {
  const h = (Date.now() - new Date(iso).getTime()) / 36e5
  return h < 1 ? '< 1 h' : h < 48 ? `${Math.round(h)} h` : `${Math.round(h / 24)} j`
}

function RestoreDialog({ backup, onClose }) {
  const [step, setStep] = useState('check')
  const [check, setCheck] = useState(null)
  const [pwd, setPwd] = useState('')
  const [word, setWord] = useState('')
  const [err, setErr] = useState(null)
  const [done, setDone] = useState(null)
  const runCheck = async () => {
    setStep('checking')
    const r = await api.post(`/api/admin/backups/${backup.name}/verify`).catch((e) => ({ ok: false, message: e.message }))
    setCheck(r); setStep(r.ok ? 'confirm' : 'check')
  }
  const restore = async (e) => {
    e.preventDefault(); setErr(null); setStep('restoring')
    try { setDone(await api.post(`/api/admin/backups/${backup.name}/restore`, { password: pwd, confirm: word })); setStep('done') } catch (e2) { setErr(e2.message); setStep('confirm') }
  }
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Restaurer une sauvegarde">
      <div className="adm-card modal-body anim-pop" style={{ maxWidth: 560 }}>
        <div className="adm-card-head"><h2><Icon name="refresh" size={18} /> Restaurer « {backup.label || backup.name} »</h2></div>
        <div className="adm-card-body">
          {step === 'done' ? (
            <>
              <div className="alert alert-ok">✓ Site restauré : {done.restored_files} fichier(s) remis en place{done.migrations?.length ? `, mise à niveau ${done.migrations.join(', ')}` : ''}. Une copie de l’état précédent a été gardée : <code>{done.safety_backup}</code>.</div>
              <p className="faint" style={{ margin: 0 }}>Les comptes et sessions sont ceux de la sauvegarde : vous devrez peut-être vous reconnecter.</p>
            </>
          ) : (
            <>
              <div className="alert alert-warn">La base de données actuelle (comptes, leçons, messages, progression…) sera <strong>remplacée</strong> par celle du {when(backup.created_at)}. Les fichiers de la sauvegarde sont remis en place. Une sauvegarde complète de l’état actuel est faite automatiquement juste avant.</div>
              {check && <div className={`alert ${check.ok ? 'alert-ok' : 'alert-error'}`}>{check.ok ? '✓ ' : '✗ '}{check.message}</div>}
              {(step === 'confirm' || step === 'restoring') && (
                <form id="restore-form" className="stack" onSubmit={restore}>
                  <label className="field">Tapez <strong>RESTAURER</strong> pour confirmer<input className="input" autoFocus value={word} onChange={(e) => setWord(e.target.value)} /></label>
                  <label className="field">Votre mot de passe<input className="input" type="password" autoComplete="current-password" value={pwd} onChange={(e) => setPwd(e.target.value)} /></label>
                </form>
              )}
              {err && <div className="alert alert-error">{err}</div>}
            </>
          )}
        </div>
        <div className="adm-card-foot">
          {step === 'done' ? <button className="btn btn-primary" onClick={() => window.location.reload()}>Recharger la page</button> : <>
            <button className="btn" onClick={onClose} disabled={step === 'restoring'}>Annuler</button>
            {(step === 'check' || step === 'checking') && <button className="btn btn-primary" onClick={runCheck} disabled={step === 'checking'}>{step === 'checking' ? <><span className="spinner" /> Vérification…</> : '1. Vérifier l’archive'}</button>}
            {(step === 'confirm' || step === 'restoring') && <button form="restore-form" className="btn btn-danger-solid" disabled={word.trim().toUpperCase() !== 'RESTAURER' || !pwd || step === 'restoring'}>
              {step === 'restoring' ? <><span className="spinner" /> Restauration…</> : '2. Restaurer maintenant'}</button>}
          </>}
        </div>
      </div>
    </div>
  )
}

export default function Backups() {
  const { data, error, loading, reload } = useFetch('/api/admin/backups')
  const [busy, setBusy] = useState(null)
  const [msg, setMsg] = useState(null)
  const [label, setLabel] = useState('')
  const [withFiles, setWithFiles] = useState(true)
  const [restoring, setRestoring] = useState(null)
  const [cfg, setCfg] = useState(null)
  const [over, setOver] = useState(false)
  const fileRef = useRef()

  if (loading && !data) return <Loading />
  if (error && !data) return <ErrorState error={error} onRetry={reload} />
  if (!data.available) return <div className="alert alert-warn">Les sauvegardes intégrées fonctionnent avec une base SQLite. Avec une autre base, utilisez les outils de votre hébergeur.</div>
  const settings = cfg || data.settings
  const last = data.backups[0]

  const create = async () => {
    setBusy('create'); setMsg(null)
    try { const r = await api.post('/api/admin/backups', { include_files: withFiles, label }); setMsg({ type: 'ok', text: `Sauvegarde créée (${size(r.backup.size)}). Téléchargez-la pour la garder hors du serveur.` }); setLabel(''); reload() } catch (e) { setMsg({ type: 'error', text: e.message }) } finally { setBusy(null) }
  }
  const upload = async (file) => {
    if (!file) return
    setBusy('upload'); setMsg(null)
    const fd = new FormData(); fd.append('file', file)
    try { await api.upload('/api/admin/backups/upload', fd); setMsg({ type: 'ok', text: `« ${file.name} » vérifiée et ajoutée à la liste. Cliquez sur « Restaurer » pour l’appliquer.` }); reload() } catch (e) { setMsg({ type: 'error', text: e.message }) } finally { setBusy(null); if (fileRef.current) fileRef.current.value = '' }
  }
  const remove = async (b) => {
    const password = window.prompt(`Supprimer « ${b.name} » ? Tapez votre mot de passe pour confirmer.`)
    if (!password) return
    try { await api.del(`/api/admin/backups/${b.name}`, { password }); reload() } catch (e) { setMsg({ type: 'error', text: e.message }) }
  }
  const saveCfg = async (patch) => {
    const next = { ...settings, ...patch }
    setCfg(next)
    try { await api.put('/api/admin/backups/settings', next) } catch (e) { setMsg({ type: 'error', text: e.message }) }
  }

  return (
    <div className="adm-page">
      <header className="adm-head">
        <div>
          <h1>Sauvegardes</h1>
          <p>Exportez tout le site (base de données + fichiers) en une archive .zip, réimportez-la sur ce serveur ou un autre, et programmez des sauvegardes automatiques.</p>
        </div>
        <div className="adm-head-actions">
          <button className="btn btn-primary" onClick={create} disabled={!!busy}>{busy === 'create' ? <><span className="spinner" /> Sauvegarde…</> : <><Icon name="download" size={16} /> Sauvegarder maintenant</>}</button>
        </div>
      </header>

      <div className="adm-stats">
        <div className={`adm-stat ${last ? 'tone-ok' : 'tone-warn'}`}><b>{last ? ago(last.created_at) : 'jamais'}</b><span>{last ? 'depuis la dernière sauvegarde' : 'dernière sauvegarde'}</span></div>
        <div className="adm-stat"><b><CountUp value={data.backups.length} /></b><span>sauvegardes · {size(data.total_size)}</span></div>
        <div className="adm-stat"><b>{size(data.db_size)}</b><span>base de données</span></div>
        <div className="adm-stat"><b>{size(data.uploads_size)}</b><span>fichiers envoyés</span></div>
      </div>

      {msg && <div className={`alert alert-${msg.type}`} role="status">{msg.text}</div>}

      <div className="adm-grid-2">
        <section className="adm-card">
          <div className="adm-card-head"><h2><Icon name="archive" size={18} /> Exporter</h2></div>
          <div className="adm-card-body">
            <label className="field">Note (facultatif)<input className="input" value={label} maxLength={120} onChange={(e) => setLabel(e.target.value)} placeholder="Ex. : avant la rentrée, après import des leçons…" /></label>
            <label className="check-line"><input type="checkbox" checked={withFiles} onChange={(e) => setWithFiles(e.target.checked)} />
              <span>Inclure les fichiers ({size(data.uploads_size)})<small className="faint" style={{ display: 'block' }}>PDF, vidéos, photos, fichiers des messages. Sans eux, l’archive ne contient que la base.</small></span></label>
            <p className="faint" style={{ margin: 0 }}>Chaque sauvegarde est vérifiée (intégrité SQLite, nombre de lignes, empreinte SHA-256 de chaque fichier).</p>
          </div>
        </section>
        <section className="adm-card">
          <div className="adm-card-head"><h2><Icon name="upload" size={18} /> Importer</h2></div>
          <div className="adm-card-body">
            <label className={`dropzone ${over ? 'is-over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
              onDrop={(e) => { e.preventDefault(); setOver(false); upload(e.dataTransfer.files[0]) }}>
              {busy === 'upload' ? <span className="spinner" /> : <Icon name="upload" size={26} />}
              <strong>Déposez une sauvegarde Ilmova (.zip)</strong>
              <span className="faint">Elle est vérifiée puis ajoutée à la liste ; rien n’est remplacé avant votre confirmation.</span>
              <input ref={fileRef} type="file" accept=".zip,application/zip" onChange={(e) => upload(e.target.files[0])} />
            </label>
          </div>
        </section>
      </div>

      <section className="adm-card">
        <div className="adm-card-head"><h2><Icon name="clock" size={18} /> Sauvegardes automatiques</h2>
          <label className="switch" style={{ paddingTop: 0 }}><input type="checkbox" checked={settings.auto} onChange={(e) => saveCfg({ auto: e.target.checked })} /><span className="track" /><span>{settings.auto ? 'Activées' : 'Désactivées'}</span></label></div>
        <div className="adm-card-body">
          <div className="form-grid">
            <label className="field">Fréquence
              <select className="select" value={settings.every_hours} onChange={(e) => saveCfg({ every_hours: Number(e.target.value) })} disabled={!settings.auto}>
                {[[6, 'Toutes les 6 heures'], [12, 'Toutes les 12 heures'], [24, 'Chaque jour'], [72, 'Tous les 3 jours'], [168, 'Chaque semaine']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select></label>
            <label className="field">Garder les
              <select className="select" value={settings.keep} onChange={(e) => saveCfg({ keep: Number(e.target.value) })} disabled={!settings.auto}>
                {[3, 5, 7, 14, 30].map((n) => <option key={n} value={n}>{n} dernières</option>)}
              </select></label>
            <label className="check-line" style={{ alignSelf: 'end', paddingBottom: '.6rem' }}><input type="checkbox" checked={settings.include_files} disabled={!settings.auto} onChange={(e) => saveCfg({ include_files: e.target.checked })} /><span>Avec les fichiers</span></label>
          </div>
          <p className="faint" style={{ margin: 0 }}>{data.last_auto ? `Dernière automatique : ${when(data.last_auto)}.` : 'Aucune sauvegarde automatique pour l’instant.'} Elles sont faites par le serveur (rappels activés) ; les plus anciennes sont supprimées automatiquement. Dossier : <code>{data.folder}</code></p>
        </div>
      </section>

      <section className="adm-card table-wrap">
        <table className="table">
          <thead><tr><th>Sauvegarde</th><th>Type</th><th>Contenu</th><th>Taille</th><th /></tr></thead>
          <tbody>
            {data.backups.map((b) => {
              const [cls, label2] = KIND[b.kind] || KIND.migration
              return (
                <tr key={b.name} className="anim-row">
                  <td><div className="doc-title-cell"><strong>{when(b.created_at)}</strong><small>{b.label || b.name}{b.app_version ? ` · v${b.app_version}` : ''}</small></div></td>
                  <td><span className={`pill ${cls}`}>{label2}</span></td>
                  <td className="faint">{b.format === 'zip' ? `Base${b.files ? ` + ${b.files} fichier(s)` : ' seule'}` : 'Base seule (.db)'}</td>
                  <td>{size(b.size)}</td>
                  <td><div className="row-actions">
                    <a className="btn btn-sm btn-ghost icon-btn" href={`/api/admin/backups/${b.name}/download`} title="Télécharger" aria-label="Télécharger"><Icon name="download" size={16} /></a>
                    {b.restorable && <button className="btn btn-sm" onClick={() => setRestoring(b)}>Restaurer</button>}
                    <button className="btn btn-sm btn-ghost btn-danger icon-btn" onClick={() => remove(b)} title="Supprimer" aria-label="Supprimer"><Icon name="trash" size={16} /></button>
                  </div></td>
                </tr>
              )
            })}
            {!data.backups.length && <tr><td colSpan={5} className="faint">Aucune sauvegarde. Cliquez sur « Sauvegarder maintenant ».</td></tr>}
          </tbody>
        </table>
      </section>
      <p className="faint" style={{ margin: 0 }}>🔒 Une sauvegarde contient tous les comptes (mots de passe chiffrés) et messages : seuls les super administrateurs y ont accès. Gardez les fichiers téléchargés en lieu sûr.</p>
      {restoring && <RestoreDialog backup={restoring} onClose={() => { setRestoring(null); reload() }} />}
    </div>
  )
}
