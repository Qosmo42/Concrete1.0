import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Credits, Logo, SiteFooter } from '../components/Brand'
import { api } from '../lib/api'
import { usePrefs } from '../lib/prefs'
import { DnaScene } from '../three/Scene3D'
import Icon from '../components/Icon'
import { useSite } from '../lib/site'
import { L, WORKSPACES } from '../lib/workspaces'
import './landing.css'

// v7: one card per workspace (all functional). Text comes from lib/workspaces.js.
const ACCENTS = ['var(--saffron, var(--amber))', 'var(--cyan)', 'var(--green)', 'var(--indigo)', 'var(--amber)', 'var(--cyan)', 'var(--green)', 'var(--indigo)', 'var(--amber)']
const FEATURES = WORKSPACES.map((w, i) => ({ id: w.id, accent: ACCENTS[i], icon: w.icon, title: L(w.label, 'fr'), text: `${L(w.desc, 'fr')} ${w.tools.filter((t) => !t.ref && !t.staff).map((t) => L(t.label, 'fr')).join(' · ')}.`, to: w.to, status: 'live' }))

const STATUS = {
  live: { label: 'Disponible', cls: 'badge-green' },
  partial: { label: 'Partiellement disponible', cls: 'badge-cyan' },
  soon: { label: 'En préparation', cls: 'badge-amber' },
}

function Stats() {
  const [stats, setStats] = useState(null)
  useEffect(() => {
    api.get('/api/stats').then(setStats).catch(() => setStats(null))
  }, [])
  // Only real data: if nothing is published yet, show nothing rather than fake numbers.
  if (!stats || Object.values(stats).every((v) => v === 0)) return null
  const items = [
    ['Leçons vérifiées', stats.lessons],
    ['Documents de cours', stats.documents],
    ['Termes scientifiques', stats.terms],
    ['Chapitres', stats.chapters],
  ].filter(([, v]) => v > 0)
  return (
    <section className="stats" aria-label="Contenus disponibles">
      {items.map(([label, value]) => (
        <div key={label} className="stat">
          <span className="stat-value">{value}</span>
          <span className="stat-label">{label}</span>
        </div>
      ))}
    </section>
  )
}

export default function Landing() {
  const { lang, theme, setTheme } = usePrefs()
  const { site, featured } = useSite()
  const bannerLink = /^(https:\/\/|\/)/.test(site.home_banner_link || '') ? site.home_banner_link : ''
  return (
    <div className="landing">
      <a href="#main" className="skip-link">Aller au contenu</a>
      <div className="landing-bg" aria-hidden="true" />
      <header className="landing-nav">
        <Logo />
        <nav className="row" aria-label="Navigation principale">
          <a href="#pourquoi" className="nav-link">Pourquoi {site.brand_name}</a>
          <a href="#fonctionnalites" className="nav-link">Fonctionnalités</a>
          <button className="btn btn-ghost btn-sm" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label="Changer de thème">
            {theme === 'dark' ? '☀️' : '🌙'}
          </button>
          <Link to="/connexion" className="btn btn-sm btn-ghost">Connexion</Link>
          <Link to="/app" className="btn btn-sm">Ouvrir l’espace élève</Link>
        </nav>
      </header>

      <main id="main">
        {site.home_banner_on && site.home_banner_title && (
          <section className="section" style={{ paddingBottom: 0 }}>
            <div className="card" style={{ borderColor: 'var(--border-strong)' }}>
              <strong style={{ fontSize: '1.1rem' }}>{site.home_banner_title}</strong>
              {site.home_banner_text && <p className="muted" style={{ margin: '.3rem 0 0' }}>{site.home_banner_text}</p>}
              {bannerLink && (bannerLink.startsWith('/') ? <Link className="btn btn-sm" style={{ marginTop: '.5rem' }} to={bannerLink}>En savoir plus</Link>
                : <a className="btn btn-sm" style={{ marginTop: '.5rem' }} href={bannerLink} target="_blank" rel="noreferrer noopener">En savoir plus</a>)}
            </div>
          </section>
        )}
        <section className="hero">
          <div className="hero-copy">
            <span className="eyebrow">{site.brand_sub}</span>
            <h1 className="hero-title">{site.brand_name}</h1>
            <p className="hero-subtitle">{site.hero_title}</p>
            <p className="hero-text">{site.hero_subtitle}</p>
            <div className="row hero-cta">
              <Link to="/app" className="btn btn-primary">Explorer la plateforme</Link>
              <Link to="/app/cours" className="btn">Commencer à apprendre</Link>
            </div>
            {site.tagline && <p className="hero-tagline">« {site.tagline} »</p>}
          </div>
          <div className="hero-visual">
            <div className="hero-canvas">
              <DnaScene lang={lang} />
            </div>
            <p className="faint hero-caption">
              Modèle simplifié et stylisé de l’ADN — faites-le tourner, survolez une paire de bases.
            </p>
          </div>
        </section>

        {site.home_show_stats !== false && <Stats />}

        {site.home_show_featured !== false && (featured.subjects.length + featured.lessons.length + featured.videos.length) > 0 && (
          <section className="section">
            <span className="eyebrow">À la une</span>
            <div className="why-grid">
              {featured.subjects.map((x) => <Link key={`s${x.slug}`} to={x.link} className="card card-link" style={{ borderInlineStart: `4px solid ${x.color}` }}><h3>{x.name}</h3></Link>)}
              {featured.lessons.map((x) => <Link key={`l${x.id}`} to={x.link} className="card card-link"><span className="badge">Leçon</span><h3>{x.title}</h3></Link>)}
              {featured.videos.map((x) => <Link key={`v${x.id}`} to={x.link} className="card card-link"><span className="badge">Vidéo</span><h3>{x.title}</h3></Link>)}
            </div>
          </section>
        )}

        <section id="pourquoi" className="section">
          <span className="eyebrow">Pourquoi {site.brand_name} ?</span>
          <h2>Un assistant qui sait d’où viennent ses réponses.</h2>
          <div className="why-grid">
            <div className="card">
              <h3>Fondé sur des cours vérifiés</h3>
              <p className="muted">Chaque réponse liée au programme s'appuie sur les leçons et documents validés par l’administrateur, avec leurs références.</p>
            </div>
            <div className="card">
              <h3>Transparent sur ses limites</h3>
              <p className="muted">Si la base ne contient pas l’information, l’assistant le signale au lieu d’inventer. L'IA peut se tromper : l'incertitude reste visible.</p>
            </div>
            <div className="card">
              <h3>Pensé pour le BAC marocain</h3>
              <p className="muted">Des modes de réponse adaptés : explication simple, réponse type BAC, analyse documentaire, correction, darija.</p>
            </div>
          </div>
        </section>

        <section id="fonctionnalites" className="section">
          <span className="eyebrow">Fonctionnalités</span>
          <h2>Un laboratoire scientifique numérique.</h2>
          <div className="feature-grid">
            {FEATURES.map((f) => (
              <Link key={f.id} to={f.to} className="card card-link feature" style={{ '--accent': f.accent }}>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <span className="tool-card-icon" aria-hidden="true"><Icon name={f.icon} size={22} /></span>
                  <span className={`badge ${STATUS[f.status].cls}`}>{STATUS[f.status].label}</span>
                </div>
                <h3>{f.title}</h3>
                <p className="muted">{f.text}</p>
              </Link>
            ))}
          </div>
        </section>

        <section className="section credits-section">
          <div className="card credits-card">
            <span className="eyebrow">Créé par</span>
            <h2>{site.credits_1}</h2>
            <p className="muted">{site.credits_2}</p>
            <p className="hero-tagline">« Explorez. Comprenez. Réussissez. »</p>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <Credits />
        <SiteFooter />
        <p className="faint">
          {site.brand_name} est un outil d’aide à l’apprentissage. Il ne remplace ni le cours ni le professeur, et peut commettre des erreurs.
        </p>
      </footer>
    </div>
  )
}
