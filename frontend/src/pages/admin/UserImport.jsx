// v10.2 — Import de comptes par CSV : aperçu ligne par ligne, puis création.
// Les comptes existants ne sont jamais modifiés. Les mots de passe provisoires sont montrés UNE fois.
import { useState } from 'react'
import { api } from '../../lib/api'

const SAMPLE = 'identifiant;nom;role;email;massar;classe\nsalma.b;Salma Bennani;eleve;;J130000001;2BAC SVT 1\nm.alaoui;Mehdi Alaoui;eleve;;;2BAC SVT 1\nprof.karim;Karim Idrissi;professeur;karim@exemple.ma;;\n'
const STATUS = { ok: ['À créer', 'badge-green'], exists: ['Existe déjà', 'badge-amber'], error: ['Erreur', 'badge-red'] }
const ROLE = { student: 'Élève', professor: 'Professeur', admin: 'Admin', super_admin: 'Super admin' }

function download(name, text, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob(['﻿', text], { type }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
}
const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`

export default function UserImport({ onClose, onDone }) {
  const [csv, setCsv] = useState('')
  const [preview, setPreview] = useState(null)
  const [created, setCreated] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const readFile = (e) => {
    const f = e.target.files?.[0]
    if (!f) return
    if (f.size > 2_000_000) { setError('Fichier trop volumineux (2 Mo maximum).'); return }
    f.text().then((t) => { setCsv(t); setPreview(null) })
  }
  const call = async (dry) => {
    setBusy(true); setError(null)
    try {
      const d = await api.post('/api/admin/users/import', { csv, dry_run: dry })
      if (dry) setPreview(d)
      else { setCreated(d.created); onDone?.() }
    } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  const exportCreds = () => download('comptes-crees.csv',
    ['identifiant;nom;role;classe;mot_de_passe_provisoire', ...created.map((c) => [c.username, c.full_name, ROLE[c.role], c.class_name, c.password].map(cell).join(';'))].join('\n'))

  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Importer des comptes">
      <div className="card stack modal-body import-users">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0 }}>Importer des comptes (CSV / Excel)</h2>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Fermer">✕</button>
        </div>

        {created ? (
          <>
            <div className="alert alert-ok">{created.length} compte(s) créé(s). Téléchargez les mots de passe provisoires maintenant : ils ne seront plus affichés. Chaque utilisateur pourra changer le sien dans son profil.</div>
            <div className="table-wrap" style={{ maxHeight: 320 }}>
              <table className="table">
                <thead><tr><th>Identifiant</th><th>Nom</th><th>Rôle</th><th>Mot de passe provisoire</th></tr></thead>
                <tbody>{created.map((c) => <tr key={c.username}><td>{c.username}</td><td>{c.full_name}</td><td>{ROLE[c.role]}</td><td><code>{c.password}</code></td></tr>)}</tbody>
              </table>
            </div>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn" onClick={() => window.print()}>Imprimer</button>
              <button className="btn btn-primary" onClick={exportCreds}>⬇ Télécharger (CSV)</button>
              <button className="btn" onClick={onClose}>Terminer</button>
            </div>
          </>
        ) : (
          <>
            <p className="muted" style={{ margin: 0 }}>
              Une ligne par compte. Colonnes reconnues : <code>identifiant</code> et <code>nom</code> (obligatoires), <code>role</code> (élève par défaut), <code>email</code>, <code>massar</code>, <code>classe</code>, <code>établissement</code>. Séparateur <code>;</code> ou <code>,</code> (export Excel « CSV »).
            </p>
            <div className="row" style={{ gap: '.5rem', flexWrap: 'wrap' }}>
              <label className="btn btn-sm">📄 Choisir un fichier .csv<input type="file" accept=".csv,.txt,text/csv" hidden onChange={readFile} /></label>
              <button className="btn btn-sm btn-ghost" onClick={() => download('modele-comptes.csv', SAMPLE)}>⬇ Modèle à remplir</button>
              <button className="btn btn-sm btn-ghost" onClick={() => { setCsv(SAMPLE); setPreview(null) }}>Essayer avec l’exemple</button>
            </div>
            <textarea className="textarea mono" rows={7} value={csv} onChange={(e) => { setCsv(e.target.value); setPreview(null) }} placeholder={SAMPLE} aria-label="Contenu CSV" />
            {preview && (
              <>
                <div className="row" style={{ gap: '.5rem' }}>
                  <span className="badge badge-green">{preview.summary.ok} à créer</span>
                  <span className="badge badge-amber">{preview.summary.exists} déjà existant(s)</span>
                  <span className="badge badge-red">{preview.summary.error} erreur(s)</span>
                </div>
                <div className="table-wrap" style={{ maxHeight: 300 }}>
                  <table className="table">
                    <thead><tr><th>Ligne</th><th>Identifiant</th><th>Nom</th><th>Rôle</th><th>Classe</th><th>État</th></tr></thead>
                    <tbody>
                      {preview.rows.map((r) => (
                        <tr key={r.line}>
                          <td className="faint">{r.line}</td><td>{r.username}</td><td>{r.full_name}</td><td>{ROLE[r.role]}</td><td className="faint">{r.class_name || '—'}</td>
                          <td><span className={`badge ${STATUS[r.status][1]}`}>{STATUS[r.status][0]}</span>{r.errors.length > 0 && <div className="faint">{r.errors.join(' ')}</div>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            {error && <div className="alert alert-error">{error}</div>}
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn" onClick={onClose}>Annuler</button>
              <button className="btn" disabled={busy || !csv.trim()} onClick={() => call(true)}>Vérifier</button>
              <button className="btn btn-primary" disabled={busy || !preview || !preview.summary.ok} onClick={() => call(false)}>
                Créer {preview?.summary.ok || 0} compte(s)
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
