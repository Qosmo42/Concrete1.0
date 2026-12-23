// Site identity set by the admin (name, texts, colours, switches), loaded from /api/site.
// Applied as CSS custom properties, so every page follows without code changes.
// Live preview: the admin page loads the site in an iframe with ?preview=1 and posts the
// draft settings; the iframe applies them instantly without saving anything.
import { createContext, useContext, useEffect, useMemo, useState } from 'react'

const CACHE = 'svtai.site'
const PREVIEW = 'svtai.preview'
export const SITE_DEFAULTS = {
  brand_name: 'Ilmova', brand_sub: 'Bac Maroc · 5 matières',
  tagline: 'Le Bac, en pleine lumière.',
  credits_1: 'Ankot Rida × Prof. Nadia Aït Hsain', credits_2: 'Lycée Qualifiant Aït Asem · 2BAC SVT — Maroc',
  hero_title: 'Toutes les matières du Bac, un seul espace pour réussir',
  hero_subtitle: 'SVT, Mathématiques, Physique-Chimie, Anglais et Philosophie : cours, exercices corrigés, vidéos, tableaux interactifs, professeurs et tuteur IA, adaptés à votre filière.',
  home_welcome: 'Bienvenue sur Ilmova.',
  home_subtitle: 'Vos matières, vos professeurs et votre tuteur IA, organisés selon votre filière.',
  announcement: '', announcement_level: 'info',
  accent: '#818cf8', accent_2: '#f5a524', bg: '#0b0e1f', radius: 16, font_display: 'Space Grotesk',
  glass: true, effects: 'subtle', show_mascot: true, show_ai: true,
  // v13
  logo_version: '', favicon_version: '', theme_default: 'dark', home_banner_on: false, home_banner_title: '', home_banner_text: '',
  home_banner_link: '', home_show_subjects: true, home_show_featured: true, home_show_stats: true, footer_text: '',
  contact_email: '', contact_phone: '', contact_address: '', social_facebook: '', social_instagram: '', social_youtube: '',
  social_tiktok: '', social_x: '', social_whatsapp: '',
}

const SiteContext = createContext({ site: SITE_DEFAULTS, preview: false, setSite: () => {}, maintenance: { on: false, message: '' }, featured: { lessons: [], videos: [], subjects: [] } })

function cached() {
  try { return { ...SITE_DEFAULTS, ...JSON.parse(localStorage.getItem(CACHE) || '{}') } } catch { return SITE_DEFAULTS }
}

const HEX = /^#[0-9a-f]{6}$/i
const safe = (c, fallback) => (HEX.test(c || '') ? c : fallback)

export function applySite(site) {
  const root = document.documentElement
  const a = safe(site.accent, SITE_DEFAULTS.accent)
  const b = safe(site.accent_2, SITE_DEFAULTS.accent_2)
  const bg = safe(site.bg, SITE_DEFAULTS.bg)
  const r = Math.max(6, Math.min(26, Number(site.radius) || 16))
  const font = ['Space Grotesk', 'Inter', 'Georgia', 'system-ui'].includes(site.font_display) ? site.font_display : 'Space Grotesk'
  let el = document.getElementById('site-vars')
  if (!el) { el = document.createElement('style'); el.id = 'site-vars'; document.head.appendChild(el) }
  // Values are validated above (hex colours, bounded numbers, whitelisted fonts): no CSS injection.
  el.textContent = `
:root:not([data-theme='light']),[data-theme='dark']{--cyan:${a};--indigo:${b};--bg:${bg};
--bg-2:color-mix(in srgb,${bg} 88%,#6366f1 12%);--card:color-mix(in srgb,${bg} 82%,#7c83db 18%);
--card-glass:color-mix(in srgb,color-mix(in srgb,${bg} 78%,#8b8fe6 22%) 58%,transparent);
--border-strong:color-mix(in srgb,${a} 38%,transparent);
--glow:0 0 0 1px color-mix(in srgb,${a} 16%,transparent),0 12px 40px -12px color-mix(in srgb,${a} 30%,transparent);}
[data-theme='light']{--cyan:color-mix(in srgb,${a} 62%,#000);--indigo:color-mix(in srgb,${b} 80%,#000);
--border-strong:color-mix(in srgb,${a} 45%,transparent);}
:root{--radius:${r}px;--radius-sm:${Math.round(r * 0.62)}px;--font-display:'${font}','Inter',sans-serif;}
[dir='rtl']{--font-display:'Noto Kufi Arabic','${font}',sans-serif;}`
  root.dataset.effects = ['off', 'subtle', 'rich'].includes(site.effects) ? site.effects : 'subtle'
  root.dataset.glass = site.glass === false ? 'off' : 'on'
  document.title = `${site.brand_name || 'Ilmova'} — ${site.brand_sub || 'Bac Maroc'}`
  // v13: favicon uploaded by the admin (served by our API, PNG re-encoded server-side)
  if (/^[0-9a-z]{1,20}$/i.test(site.favicon_version || '')) {
    let link = document.querySelector("link[rel='icon']")
    if (!link) { link = document.createElement('link'); link.rel = 'icon'; document.head.appendChild(link) }
    link.type = 'image/png'
    link.href = `/api/site/favicon?v=${site.favicon_version}`
  }
}

function inPreview() {
  if (window.parent === window) return false
  if (new URLSearchParams(window.location.search).get('preview') === '1') sessionStorage.setItem(PREVIEW, '1')
  return sessionStorage.getItem(PREVIEW) === '1'
}

export function SiteProvider({ children }) {
  const [site, setSite] = useState(cached)
  const [preview] = useState(inPreview)
  const [maintenance, setMaintenance] = useState({ on: false, message: '' })
  const [featured, setFeatured] = useState({ lessons: [], videos: [], subjects: [] })

  useEffect(() => {
    fetch('/api/site', { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d?.site) return
        if (d.maintenance) setMaintenance(d.maintenance)
        if (d.featured) setFeatured(d.featured)
        localStorage.setItem(CACHE, JSON.stringify(d.site))
        setSite((s) => (preview ? s : { ...SITE_DEFAULTS, ...d.site }))
      })
      .catch(() => {})
  }, [preview])

  useEffect(() => {
    if (!preview) return undefined
    const onMsg = (e) => {
      if (e.origin !== window.location.origin || e.data?.type !== 'svt-site-preview') return
      setSite({ ...SITE_DEFAULTS, ...e.data.site })
    }
    window.addEventListener('message', onMsg)
    window.parent.postMessage({ type: 'svt-site-preview-ready' }, window.location.origin)
    return () => window.removeEventListener('message', onMsg)
  }, [preview])

  useEffect(() => { applySite(site) }, [site])
  // v9.3: the server answers 503 {maintenance: true} while the admin has the site in maintenance.
  useEffect(() => {
    const on = (e) => setMaintenance({ on: true, message: e.detail?.message || '' })
    window.addEventListener('svt:maintenance', on)
    return () => window.removeEventListener('svt:maintenance', on)
  }, [])
  const value = useMemo(() => ({ site, preview, setSite, maintenance, featured }), [site, preview, maintenance, featured])
  return <SiteContext.Provider value={value}>{children}</SiteContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useSite() {
  return useContext(SiteContext)
}
