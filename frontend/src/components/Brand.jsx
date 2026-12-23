import { Link } from 'react-router-dom'
import { useSite } from '../lib/site'

// Name, subtitle and credits come from the admin's site settings (Administration → Apparence).
export function Logo({ to = '/', compact = false }) {
  const { site } = useSite()
  return (
    <Link to={to} className="logo" aria-label={`${site.brand_name} — accueil`}>
      <span className="logo-mark"><img src={/^[0-9a-z]{1,20}$/i.test(site.logo_version || '') ? `/api/site/logo?v=${site.logo_version}` : '/favicon.svg'} alt="" width="34" height="34" style={{ objectFit: 'contain' }} /></span>
      {!compact && (
        <span className="logo-text">
          <strong>{site.brand_name}</strong>
          <small>{site.brand_sub}</small>
        </span>
      )}
    </Link>
  )
}

export function Credits({ className = '' }) {
  const { site } = useSite()
  if (!site.credits_1 && !site.credits_2) return null
  return (
    <div className={`credits ${className}`}>
      {site.credits_1 && <div className="credits-line"><strong>{site.credits_1}</strong></div>}
      {site.credits_2 && <div className="faint">{site.credits_2}</div>}
    </div>
  )
}

// v13: footer texts, contact and social links set in Administration → Apparence.
const SOCIAL = [['social_facebook', 'Facebook'], ['social_instagram', 'Instagram'], ['social_youtube', 'YouTube'], ['social_tiktok', 'TikTok'], ['social_x', 'X'], ['social_whatsapp', 'WhatsApp']]
export function SiteFooter({ className = '' }) {
  const { site } = useSite()
  const social = SOCIAL.filter(([k]) => /^(https:\/\/|\/)/.test(site[k] || ''))
  if (!site.footer_text && !site.contact_email && !site.contact_phone && !site.contact_address && !social.length) return null
  return (
    <div className={`site-footer ${className}`} style={{ display: 'grid', gap: '.35rem', fontSize: '.85rem' }}>
      {site.footer_text && <div>{site.footer_text}</div>}
      {(site.contact_email || site.contact_phone || site.contact_address) && (
        <div className="faint">
          {site.contact_email && <a href={`mailto:${site.contact_email}`}>{site.contact_email}</a>}
          {site.contact_phone && <span> · {site.contact_phone}</span>}
          {site.contact_address && <span> · {site.contact_address}</span>}
        </div>
      )}
      {social.length > 0 && <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap' }}>{social.map(([k, l]) => <a key={k} href={site[k]} target="_blank" rel="noreferrer noopener">{l}</a>)}</div>}
    </div>
  )
}
