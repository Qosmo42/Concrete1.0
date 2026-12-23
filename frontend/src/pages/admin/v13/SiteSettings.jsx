// v13: identité (logo, favicon), page d'accueil (bannière, sections, contenus à la une), pied de page,
// contact, réseaux sociaux — et paramètres de la plateforme (super admin / système).
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../../lib/api'
import { useAuth } from '../../../lib/auth'
import { useSite } from '../../../lib/site'
import { useSubjects } from '../../../lib/subjects'
import { useFetch } from '../../../lib/useFetch'
import { ErrorState, Loading } from '../../../components/States'

const SOCIAL = [['social_facebook', 'Facebook'], ['social_instagram', 'Instagram'], ['social_youtube', 'YouTube'], ['social_tiktok', 'TikTok'], ['social_x', 'X (Twitter)'], ['social_whatsapp', 'WhatsApp (lien https://wa.me/…)']]

export default function SiteSettings() {
  const { can } = useAuth()
  return (
    <div className="stack">
      <header><h1 style={{ margin: 0 }}>Personnalisation & paramètres</h1><p className="muted" style={{ margin: '.2rem 0 0' }}>Couleurs, nom et textes principaux : <Link to="/admin/apparence">Apparence</Link>. Ici : logo, favicon, accueil, pied de page et paramètres de la plateforme. Ce qui touche au code source (nouvelles fonctionnalités) ne se règle pas ici.</p></header>
      {can('site.customize') && <Identity />}
      {can('system.manage') && <Platform />}
    </div>
  )
}

function Identity() {
  const { setSite } = useSite()
  const { subjects } = useSubjects()
  const { data, error, reload } = useFetch('/api/site')
  const [s, setS] = useState(null)
  const [msg, setMsg] = useState(null)
  useEffect(() => { if (data) setS(data.site) }, [data])
  if (error) return <ErrorState error={error} />
  if (!s) return <Loading />
  const keys = ['theme_default', 'home_banner_on', 'home_banner_title', 'home_banner_text', 'home_banner_link', 'home_show_subjects', 'home_show_featured', 'home_show_stats',
    'featured_subjects', 'featured_lessons', 'featured_videos', 'footer_text', 'contact_email', 'contact_phone', 'contact_address', ...SOCIAL.map(([k]) => k)]
  const save = async () => {
    setMsg(null)
    try { const r = await api.put('/api/admin/site', Object.fromEntries(keys.map((k) => [k, s[k]]))); setS(r.site); setSite((x) => ({ ...x, ...r.site })); setMsg({ ok: true, text: 'Enregistré.' }) } catch (e) { setMsg({ text: e.message }) }
  }
  const asset = async (kind, file) => {
    setMsg(null)
    try {
      const fd = new FormData(); fd.append('file', file)
      await api.upload(`/api/admin/site/assets/${kind}`, fd); reload(); setMsg({ ok: true, text: `${kind === 'logo' ? 'Logo' : 'Favicon'} mis à jour (rechargez la page pour le voir partout).` })
    } catch (e) { setMsg({ text: e.message }) }
  }
  const removeAsset = async (kind) => { await api.del(`/api/admin/site/assets/${kind}`); reload() }
  const ids = (v) => v.split(/[\s,;]+/).map(Number).filter((n) => n > 0)
  return (
    <>
      <section className="card stack">
        <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Logo & favicon</h2>
        <div className="v13-two">
          {['logo', 'favicon'].map((k) => (
            <div key={k} className="stack" style={{ gap: '.4rem' }}>
              <strong>{k === 'logo' ? 'Logo' : 'Favicon (icône de l’onglet)'}</strong>
              {s[`${k}_version`] ? <img src={`/api/site/${k}?v=${s[`${k}_version`]}`} alt="" style={{ width: k === 'logo' ? 96 : 32, height: k === 'logo' ? 96 : 32, objectFit: 'contain', background: '#fff2', borderRadius: 8 }} /> : <span className="muted">Par défaut</span>}
              <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => e.target.files[0] && asset(k, e.target.files[0])} />
              {s[`${k}_version`] && <button className="btn btn-sm btn-ghost" onClick={() => removeAsset(k)}>Revenir au défaut</button>}
              <span className="muted" style={{ fontSize: '.78rem' }}>PNG, JPEG ou WEBP (le SVG est refusé pour la sécurité).</span>
            </div>
          ))}
        </div>
      </section>
      <section className="card stack">
        <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Page d’accueil</h2>
        <label className="field">Thème par défaut des nouveaux visiteurs<select className="select" value={s.theme_default} onChange={(e) => setS({ ...s, theme_default: e.target.value })}><option value="dark">Sombre</option><option value="light">Clair</option><option value="auto">Selon l’appareil</option></select></label>
        <label className="check-line"><input type="checkbox" checked={s.home_banner_on} onChange={(e) => setS({ ...s, home_banner_on: e.target.checked })} /> Afficher une bannière</label>
        <div className="row" style={{ gap: '.5rem', flexWrap: 'wrap' }}>
          <label className="field" style={{ flex: '1 1 220px' }}>Titre<input className="input" value={s.home_banner_title} onChange={(e) => setS({ ...s, home_banner_title: e.target.value })} /></label>
          <label className="field" style={{ flex: '1 1 220px' }}>Lien (https://… ou /app/…)<input className="input" value={s.home_banner_link} onChange={(e) => setS({ ...s, home_banner_link: e.target.value })} /></label>
        </div>
        <label className="field">Texte<textarea className="textarea" rows={2} value={s.home_banner_text} onChange={(e) => setS({ ...s, home_banner_text: e.target.value })} /></label>
        <label className="check-line"><input type="checkbox" checked={s.home_show_stats} onChange={(e) => setS({ ...s, home_show_stats: e.target.checked })} /> Afficher les chiffres de la plateforme</label>
        <label className="check-line"><input type="checkbox" checked={s.home_show_featured} onChange={(e) => setS({ ...s, home_show_featured: e.target.checked })} /> Afficher « À la une »</label>
        <div className="v13-tabs">{subjects.map((x) => {
          const on = s.featured_subjects.includes(x.slug)
          return <button key={x.slug} className={`btn btn-sm ${on ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setS({ ...s, featured_subjects: on ? s.featured_subjects.filter((y) => y !== x.slug) : [...s.featured_subjects, x.slug] })}>{x.name}</button>
        })}</div>
        <div className="row" style={{ gap: '.5rem', flexWrap: 'wrap' }}>
          <label className="field" style={{ flex: 1 }}>Leçons à la une (identifiants, ordre conservé)<input className="input" value={s.featured_lessons.join(', ')} onChange={(e) => setS({ ...s, featured_lessons: ids(e.target.value) })} placeholder="12, 7, 31" /></label>
          <label className="field" style={{ flex: 1 }}>Vidéos à la une (identifiants)<input className="input" value={s.featured_videos.join(', ')} onChange={(e) => setS({ ...s, featured_videos: ids(e.target.value) })} /></label>
        </div>
        {data.featured && <p className="muted" style={{ margin: 0, fontSize: '.8rem' }}>Actuellement affichés (publiés seulement) : {[...data.featured.lessons, ...data.featured.videos].map((x) => x.title).join(' · ') || 'aucun'}</p>}
      </section>
      <section className="card stack">
        <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Pied de page, contact & réseaux</h2>
        <label className="field">Texte du pied de page<input className="input" value={s.footer_text} onChange={(e) => setS({ ...s, footer_text: e.target.value })} /></label>
        <div className="row" style={{ gap: '.5rem', flexWrap: 'wrap' }}>
          <label className="field">E-mail de contact<input className="input" type="email" value={s.contact_email} onChange={(e) => setS({ ...s, contact_email: e.target.value })} /></label>
          <label className="field">Téléphone<input className="input" value={s.contact_phone} onChange={(e) => setS({ ...s, contact_phone: e.target.value })} /></label>
          <label className="field" style={{ flex: 1 }}>Adresse<input className="input" value={s.contact_address} onChange={(e) => setS({ ...s, contact_address: e.target.value })} /></label>
        </div>
        <div className="v13-two">{SOCIAL.map(([k, l]) => <label key={k} className="field">{l}<input className="input" value={s[k]} onChange={(e) => setS({ ...s, [k]: e.target.value })} placeholder="https://…" /></label>)}</div>
      </section>
      <button className="btn btn-primary" onClick={save}>Enregistrer la personnalisation</button>
      {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-error'}`}>{msg.text}</div>}
    </>
  )
}

function Platform() {
  const { data, error } = useFetch('/api/admin/platform-settings')
  const [p, setP] = useState(null)
  const [msg, setMsg] = useState(null)
  useEffect(() => { if (data) setP(data.settings) }, [data])
  if (error) return <ErrorState error={error} />
  if (!p) return <Loading />
  const save = async () => { setMsg(null); try { const r = await api.put('/api/admin/platform-settings', p); setP(r.settings); setMsg({ ok: true, text: 'Paramètres enregistrés.' }) } catch (e) { setMsg({ text: e.message }) } }
  return (
    <section className="card stack">
      <h2 style={{ margin: 0, fontSize: '1.05rem' }}>Paramètres de la plateforme</h2>
      <label className="field">Visibilité par défaut d’un nouveau PDF<select className="select" value={p.content_default_visibility} onChange={(e) => setP({ ...p, content_default_visibility: e.target.value })}><option value="public">Public</option><option value="members">Membres connectés</option></select></label>
      <label className="check-line"><input type="checkbox" checked={p.allow_pdf_download} onChange={(e) => setP({ ...p, allow_pdf_download: e.target.checked })} /> Afficher le bouton « Télécharger » dans le lecteur PDF</label>
      <label className="check-line"><input type="checkbox" checked={p.collect_view_stats} onChange={(e) => setP({ ...p, collect_view_stats: e.target.checked })} /> Enregistrer le détail des consultations (statistiques par jour ; les compteurs totaux restent)</label>
      <div className="row" style={{ gap: '.5rem', flexWrap: 'wrap' }}>
        <label className="field">Conservation des statistiques (jours, 0 = illimité)<input className="input" type="number" min={0} value={p.data_retention_days} onChange={(e) => setP({ ...p, data_retention_days: Number(e.target.value) })} /></label>
        <label className="field">Taille max d’un PDF (Mo)<input className="input" type="number" min={5} max={2048} value={p.max_pdf_mb} onChange={(e) => setP({ ...p, max_pdf_mb: Number(e.target.value) })} /></label>
      </div>
      <button className="btn btn-primary btn-sm" onClick={save}>Enregistrer</button>
      {msg && <div className={`alert ${msg.ok ? 'alert-ok' : 'alert-error'}`}>{msg.text}</div>}
      <details><summary>Valeurs de sécurité et limites (lecture seule, définies par la configuration du serveur)</summary>
        <ul className="v13-list" style={{ marginTop: '.5rem' }}>
          <li><span>Taille max d’un envoi</span><span>{data.limits.upload_mb} Mo</span></li>
          <li><span>Vidéos</span><span>{data.limits.video_mb ?? '—'} Mo</span></li>
          <li><span>Inactivité avant déconnexion (élèves / admin)</span><span>{data.security.session_idle_minutes} / {data.security.admin_idle_minutes} min</span></li>
          <li><span>Échecs de connexion avant blocage</span><span>{data.security.login_max_failures}</span></li>
          <li><span>Cookies sécurisés (HTTPS)</span><span>{data.security.cookie_secure ? 'oui' : 'non'}</span></li>
          <li><span>Mode maintenance</span><span>{data.maintenance?.on ? 'activé' : 'désactivé'} · <Link to="/admin/systeme">Système</Link></span></li>
          <li><span>Sauvegardes automatiques</span><span>{data.backups ? <Link to="/admin/sauvegardes">réglages</Link> : 'non disponible'}</span></li>
          <li><span>Inscriptions, vérification e-mail</span><span><Link to="/admin/integrations">Intégrations</Link></span></li>
        </ul>
      </details>
    </section>
  )
}
