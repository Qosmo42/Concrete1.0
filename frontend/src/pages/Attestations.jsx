// v10.3 — Mes attestations : une attestation de progression par chapitre réussi (≥ seuil, calculé
// par le serveur), imprimable, avec un QR code qui renvoie vers la page publique de vérification.
import QRCode from 'qrcode'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ErrorState, Loading } from '../components/States'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { useSite } from '../lib/site'
import { useFetch } from '../lib/useFetch'
import './pages.css'

const longDate = (iso) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })

function CertificateView({ cert, onClose }) {
  const { user } = useAuth()
  const { site } = useSite()
  const [qr, setQr] = useState(null)
  const url = `${window.location.origin}/attestation/${cert.code}`
  useEffect(() => { QRCode.toDataURL(url, { margin: 1, width: 180 }).then(setQr).catch(() => setQr(null)) }, [url])
  return (
    <div className="modal cert-modal" role="dialog" aria-modal="true" aria-label="Attestation">
      <div className="modal-body stack" style={{ width: 'min(860px, 96vw)' }}>
        <div className="row no-print" style={{ justifyContent: 'flex-end', gap: '.5rem' }}>
          <button className="btn btn-primary" onClick={() => window.print()}>🖨 Imprimer / PDF</button>
          <button className="btn" onClick={onClose}>Fermer</button>
        </div>
        <article className="cert-paper print-only-area">
          <header className="cert-head">
            <span className="cert-brand">{site.brand_name || 'Ilmova'}</span>
            <span className="cert-kicker">Attestation de progression</span>
          </header>
          <p className="cert-line">Cette attestation est délivrée à</p>
          <h2 className="cert-name">{cert.name || user?.full_name || user?.username}</h2>
          <p className="cert-line">pour la réussite des QCM du chapitre</p>
          <h3 className="cert-title">{cert.title}</h3>
          <p className="cert-score"><strong>{cert.mastery} %</strong> de bonnes réponses sur {cert.answered} questions · {longDate(cert.created_at)}</p>
          <footer className="cert-foot">
            <div>
              <div className="cert-code">Code de vérification : <strong>{cert.code}</strong></div>
              <div className="cert-url">{url}</div>
              <p className="cert-note">Attestation calculée automatiquement d’après les activités sur la plateforme. Ce n’est ni un diplôme ni un document officiel du ministère.</p>
            </div>
            {qr && <img src={qr} alt={`QR code de vérification ${cert.code}`} width={120} height={120} />}
          </footer>
        </article>
      </div>
    </div>
  )
}

export default function Attestations() {
  const { data, error, loading, reload } = useFetch('/api/certificates')
  const [open, setOpen] = useState(null)
  const [busy, setBusy] = useState(null)
  const [msg, setMsg] = useState(null)
  if (loading && !data) return <Loading />
  if (error) return <ErrorState error={error} onRetry={reload} />
  const issue = async (row) => {
    setBusy(row.chapter_id); setMsg(null)
    try { const d = await api.post('/api/certificates', { chapter_id: row.chapter_id }); await reload(); setOpen(d.certificate) } catch (e) { setMsg(e.message) } finally { setBusy(null) }
  }
  const got = data.chapters.filter((r) => r.certificate && !r.certificate.revoked).length
  return (
    <div className="stack" style={{ gap: '1.1rem' }}>
      <header className="page-head">
        <h1>Mes attestations</h1>
        <p className="muted">
          Une attestation par chapitre quand vous avez répondu à au moins {data.min_answers} questions du chapitre avec {data.threshold} % de réussite (votre dernière réponse à chaque question compte).
          Elle porte un QR code que votre professeur ou vos parents peuvent scanner pour la vérifier.
        </p>
      </header>
      <div className="hub-stats" style={{ marginTop: 0 }}>
        <div className="hub-stat"><strong>{got}</strong><span>attestation(s) obtenue(s)</span></div>
        <div className="hub-stat"><strong>{data.chapters.filter((r) => r.eligible && !r.certificate).length}</strong><span>à récupérer</span></div>
      </div>
      {msg && <div className="alert alert-error">{msg}</div>}
      <div className="cert-list">
        {data.chapters.map((r) => {
          const missing = Math.max(0, data.min_answers - r.answered)
          return (
            <article key={r.chapter_id} className={`card cert-row ${r.certificate ? 'has-cert' : ''}`}>
              <div className="cert-row-main">
                <strong>{r.title}</strong>
                <div className="meter-line" title={`${r.mastery} % de réussite sur ${r.answered} question(s)`}>
                  <span style={{ width: `${r.mastery}%` }} />
                </div>
                <span className="faint">{r.answered ? `${r.mastery} % sur ${r.answered} question(s)` : 'Pas encore de QCM sur ce chapitre'}</span>
              </div>
              {r.certificate && !r.certificate.revoked ? (
                <button className="btn btn-sm btn-primary" onClick={() => setOpen(r.certificate)}>🎓 Voir l’attestation</button>
              ) : r.eligible ? (
                <button className="btn btn-sm btn-primary" disabled={busy === r.chapter_id} onClick={() => issue(r)}>Obtenir l’attestation</button>
              ) : (
                <Link className="btn btn-sm btn-ghost" to={`/app/qcm?chapitre=${r.chapter_id}`}>
                  {missing ? `Encore ${missing} question(s)` : `Viser ${data.threshold} %`} →
                </Link>
              )}
            </article>
          )
        })}
      </div>
      {open && <CertificateView cert={open} onClose={() => setOpen(null)} />}
    </div>
  )
}
