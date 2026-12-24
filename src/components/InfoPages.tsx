import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart2,
  Bell,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  FileText,
  Globe,
  HelpCircle,
  Lock,
  Mail,
  Moon,
  Shield,
  ShieldCheck,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import type { ThemeMode } from '../types/app';
import { APP_IMAGES } from '../assets/images';
import {
  BLOG_ARTICLES,
  FAQ_ITEMS,
  type BlogArticle,
  type InfoPageSlug,
} from '../data/sitePages';
import { BrandLogo } from './BrandLogo';

/* =====================================================
   LANDING 3-LINE SLIDE-OVER NAVIGATION DRAWER (Restored)
   ===================================================== */
interface LandingMenuDrawerProps {
  open: boolean;
  theme: ThemeMode;
  notificationsOn?: boolean;
  onClose: () => void;
  onOpenPage: (slug: InfoPageSlug) => void;
  onToggleTheme: () => void;
  onToggleNotifications?: () => void;
  onOpenInstallModal?: () => void;
  onStartTalking: () => void;
  onOpenAppHome: () => void;
}

export const LandingMenuDrawer: React.FC<LandingMenuDrawerProps> = ({
  open,
  theme,
  onClose,
  onOpenPage,
  onToggleTheme,
  onOpenInstallModal,
  onStartTalking,
  onOpenAppHome,
}) => {
  if (!open) return null;

  const primaryNav: {
    slug: InfoPageSlug;
    label: string;
    desc: string;
    icon: React.ReactNode;
    badge?: string;
  }[] = [
    {
      slug: 'how-it-works',
      label: 'Features',
      desc: 'Voice calls, live chat & interest matching',
      icon: <Sparkles size={17} strokeWidth={1.85} />,
    },
    {
      slug: 'blog',
      label: 'Blog & Updates',
      desc: 'Latest releases, tips & community stories',
      icon: <Clock size={17} strokeWidth={1.85} />,
      badge: 'New',
    },
    {
      slug: 'safety',
      label: 'Safety Center',
      desc: '18+ standards, moderation & privacy controls',
      icon: <Shield size={17} strokeWidth={1.85} />,
    },
    {
      slug: 'faq',
      label: 'Help & FAQ',
      desc: 'Answers about calls, anonymity & app setup',
      icon: <HelpCircle size={17} strokeWidth={1.85} />,
    },
    {
      slug: 'about',
      label: 'About Us',
      desc: 'Our story & global community mission',
      icon: <BarChart2 size={17} strokeWidth={1.85} />,
    },
    {
      slug: 'contact',
      label: 'Contact & Support',
      desc: 'Get help, share feedback or report issues',
      icon: <Bell size={17} strokeWidth={1.85} />,
    },
  ];

  return (
    <div
      className="drawer-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Menu"
      onClick={onClose}
    >
      <aside
        className="landing-drawer"
        id="landing-menu-drawer"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="drawer-header">
          <BrandLogo />
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="icon-btn"
              aria-label="Toggle theme"
              title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              onClick={onToggleTheme}
            >
              {theme === 'dark' ? <Sun size={16} strokeWidth={1.85} /> : <Moon size={16} strokeWidth={1.85} />}
            </button>
            <button
              type="button"
              id="btn-close-drawer"
              className="icon-btn"
              aria-label="Close menu"
              onClick={onClose}
            >
              <X size={17} strokeWidth={1.85} />
            </button>
          </div>
        </div>

        <div className="drawer-body">
          <div className="drawer-list">
            {primaryNav.map((item) => (
              <button
                key={item.slug}
                type="button"
                id={`drawer-link-${item.slug}`}
                className="drawer-item"
                onClick={() => {
                  onClose();
                  onOpenPage(item.slug);
                }}
              >
                <span className="drawer-item-icon">{item.icon}</span>
                <span className="drawer-item-text">
                  <span className="drawer-item-label">
                    {item.label}
                    {item.badge && (
                      <span className="drawer-badge">{item.badge}</span>
                    )}
                  </span>
                  <span className="drawer-item-desc">{item.desc}</span>
                </span>
                <ChevronRight size={16} opacity={0.45} />
              </button>
            ))}

            {onOpenInstallModal && (
              <button
                type="button"
                className="drawer-item"
                onClick={() => {
                  onClose();
                  onOpenInstallModal();
                }}
              >
                <span className="drawer-item-icon">
                  <Download size={17} strokeWidth={1.85} />
                </span>
                <span className="drawer-item-text">
                  <span className="drawer-item-label">Install App</span>
                  <span className="drawer-item-desc">Add Talk2Stranger to your home screen</span>
                </span>
                <ChevronRight size={16} opacity={0.45} />
              </button>
            )}
          </div>
        </div>

        <div className="drawer-footer">
          <button
            type="button"
            className="drawer-primary-cta"
            onClick={() => {
              onClose();
              onStartTalking();
            }}
          >
            Start Talking →
          </button>
          <button
            type="button"
            className="btn-outline-pill"
            style={{ width: '100%', padding: '10px 16px', fontSize: 13 }}
            onClick={() => {
              onClose();
              onOpenAppHome();
            }}
          >
            Open Friends &amp; History
          </button>
          <div className="drawer-legal-links">
            <button
              type="button"
              id="drawer-link-terms"
              onClick={() => {
                onClose();
                onOpenPage('terms');
              }}
            >
              Terms
            </button>
            <span>·</span>
            <button
              type="button"
              id="drawer-link-privacy"
              onClick={() => {
                onClose();
                onOpenPage('privacy');
              }}
            >
              Privacy Policy
            </button>
            <span>·</span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenPage('safety');
              }}
            >
              Guidelines
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
};

/* =====================================================
   FULL-PAGE SEO, BLOG/ARTICLES, LEGAL & SUPPORT VIEWER
   ===================================================== */
interface InfoPageViewProps {
  slug: InfoPageSlug;
  theme: ThemeMode;
  onBackToLanding: () => void;
  onNavigatePage: (slug: InfoPageSlug) => void;
  onToggleTheme: () => void;
  onStartTalking: () => void;
}

export const InfoPageView: React.FC<InfoPageViewProps> = ({
  slug,
  theme,
  onBackToLanding,
  onNavigatePage,
  onToggleTheme,
  onStartTalking,
}) => {
  const [blogFilter, setBlogFilter] = useState<'All' | BlogArticle['category']>('All');
  const [activeArticle, setActiveArticle] = useState<BlogArticle | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [contactSent, setContactSent] = useState(false);

  const filteredArticles =
    blogFilter === 'All'
      ? BLOG_ARTICLES
      : BLOG_ARTICLES.filter((a) => a.category === blogFilter);

  const coverImage = (t: BlogArticle['coverType']) =>
    t === 'hero'
      ? APP_IMAGES.heroPc
      : t === 'night'
        ? APP_IMAGES.lakeDark
        : APP_IMAGES.lakeLight;

  const quickNav: { slug: InfoPageSlug; label: string }[] = [
    { slug: 'blog', label: 'Blog & Updates' },
    { slug: 'how-it-works', label: 'Features' },
    { slug: 'safety', label: 'Safety' },
    { slug: 'faq', label: 'FAQ' },
    { slug: 'about', label: 'About' },
    { slug: 'terms', label: 'Terms' },
    { slug: 'privacy', label: 'Privacy' },
    { slug: 'contact', label: 'Contact' },
  ];

  return (
    <div className="info-page-shell" id={`info-page-${slug}`}>
      <header className="info-topbar">
        <div className="info-topbar-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              type="button"
              id="btn-info-back"
              className="icon-btn"
              aria-label="Back to Landing Page"
              onClick={() => {
                if (activeArticle) {
                  setActiveArticle(null);
                } else {
                  onBackToLanding();
                }
              }}
            >
              <ArrowLeft size={18} />
            </button>
            <button type="button" onClick={onBackToLanding}>
              <BrandLogo greenWave />
            </button>
          </div>

          <nav className="info-inline-nav" aria-label="Secondary pages">
            {quickNav.map((item) => (
              <button
                key={item.slug}
                type="button"
                className={`info-nav-pill ${slug === item.slug ? 'is-active' : ''}`}
                onClick={() => {
                  setActiveArticle(null);
                  onNavigatePage(item.slug);
                }}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              className="icon-btn"
              aria-label="Toggle Theme"
              onClick={onToggleTheme}
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <button
              type="button"
              className="btn-green-pill"
              style={{ padding: '8px 15px', fontSize: 13 }}
              onClick={onStartTalking}
            >
              Find Stranger
            </button>
          </div>
        </div>
      </header>

      <main className="info-main">
        {/* BLOG & SITE UPDATES HUB + ARTICLE READER */}
        {slug === 'blog' && (
          <article className="info-container">
            {activeArticle ? (
              <div className="article-detail">
                <button
                  type="button"
                  className="info-back-link"
                  onClick={() => setActiveArticle(null)}
                >
                  <ArrowLeft size={15} />
                  <span>Back to all updates &amp; articles</span>
                </button>

                <div className="article-meta-row">
                  <span className="info-tag">{activeArticle.category}</span>
                  <span>{activeArticle.date}</span>
                  <span>·</span>
                  <span>{activeArticle.readTime}</span>
                </div>

                <h1 className="info-h1">{activeArticle.title}</h1>

                <div className="article-hero-frame">
                  <img
                    src={coverImage(activeArticle.coverType)}
                    alt={activeArticle.title}
                  />
                </div>

                <div className="info-prose">
                  {activeArticle.body.map((para, idx) => (
                    <p key={idx}>{para}</p>
                  ))}
                </div>
              </div>
            ) : (
              <>
                <div className="info-hero-head">
                  <span className="info-kicker">
                    <BookOpen size={14} /> Blog, Release Notes &amp; Guides
                  </span>
                  <h1 className="info-h1">Talk2Stranger Journal &amp; Updates</h1>
                  <p className="info-lead">
                    Product changelogs, voice engineering deep dives, safety updates,
                    and conversation guides for our global community.
                  </p>
                </div>

                <div className="info-filter-row">
                  {(['All', 'Product Updates', 'Safety', 'Guides'] as const).map(
                    (cat) => (
                      <button
                        key={cat}
                        type="button"
                        className={`interest-chip ${
                          blogFilter === cat ? 'is-selected' : ''
                        }`}
                        onClick={() => setBlogFilter(cat)}
                      >
                        {cat}
                      </button>
                    )
                  )}
                </div>

                <div className="blog-grid">
                  {filteredArticles.map((art) => (
                    <button
                      key={art.id}
                      type="button"
                      className="blog-card"
                      onClick={() => setActiveArticle(art)}
                    >
                      <div className="blog-card-cover">
                        <img src={coverImage(art.coverType)} alt={art.title} />
                        {art.badge && (
                          <span className="blog-card-badge">{art.badge}</span>
                        )}
                      </div>
                      <div className="blog-card-body">
                        <div className="article-meta-row">
                          <span className="info-tag">{art.category}</span>
                          <span>{art.date}</span>
                          <span>· {art.readTime}</span>
                        </div>
                        <h2 className="blog-card-title">{art.title}</h2>
                        <p className="blog-card-excerpt">{art.excerpt}</p>
                        <span className="blog-read-more">
                          Read article <ArrowRight size={14} />
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </>
            )}
          </article>
        )}

        {/* ABOUT TALK2STRANGER */}
        {slug === 'about' && (
          <article className="info-container">
            <div className="info-hero-head">
              <span className="info-kicker">
                <Globe size={14} /> Global Connection Platform
              </span>
              <h1 className="info-h1">Built for Real, Unhurried Human Conversations</h1>
              <p className="info-lead">
                Talk2Stranger connects people across 140+ countries through instant,
                crystal-clear voice calls and distraction-free ephemeral chat.
              </p>
            </div>
            <div className="info-feature-grid">
              <div className="info-card">
                <h3>Zero-Log Privacy First</h3>
                <p>
                  No permanent chat histories, no intrusive tracking, and encrypted
                  DTLS-SRTP WebRTC audio on every single call.
                </p>
              </div>
              <div className="info-card">
                <h3>Phone-App Craft on Every Screen</h3>
                <p>
                  Designed with the calm warmth of a native messaging app—effortless
                  on iOS, Android, and desktop split-screen.
                </p>
              </div>
              <div className="info-card">
                <h3>Smart Interest Matching</h3>
                <p>
                  Match first with people who share your language and topics, with
                  progressive fallback so you never sit waiting.
                </p>
              </div>
            </div>
          </article>
        )}

        {/* HOW IT WORKS & FEATURES */}
        {slug === 'how-it-works' && (
          <article className="info-container">
            <div className="info-hero-head">
              <span className="info-kicker">
                <Sparkles size={14} /> Platform Architecture &amp; Features
              </span>
              <h1 className="info-h1">Voice Call or Text Chat — Just One Click Away</h1>
              <p className="info-lead">
                Everything you need for spontaneous global conversations, engineered
                for low latency and studio-grade audio clarity.
              </p>
            </div>
            <div className="info-feature-grid">
              <div className="info-card">
                <h3>1. Pick Voice or Chat</h3>
                <p>
                  Start directly with HD Opus audio or warm WhatsApp-style text chat.
                  You can even stay &ldquo;On call&rdquo; while texting simultaneously.
                </p>
              </div>
              <div className="info-card">
                <h3>2. Instant Skip or Add Friend</h3>
                <p>
                  Tap Next anytime to meet someone new in under two seconds—or send a
                  mutual Friend Request when a conversation clicks.
                </p>
              </div>
              <div className="info-card">
                <h3>3. Adaptive Global Audio</h3>
                <p>
                  Opus forward-error correction, echo cancellation, and automatic
                  Wi-Fi ↔ 4G reconnection keep calls smooth anywhere.
                </p>
              </div>
            </div>
          </article>
        )}

        {/* SAFETY & COMMUNITY GUIDELINES */}
        {slug === 'safety' && (
          <article className="info-container">
            <div className="info-hero-head">
              <span className="info-kicker">
                <ShieldCheck size={14} /> Trust &amp; Safety Center
              </span>
              <h1 className="info-h1">Safety &amp; Community Guidelines</h1>
              <p className="info-lead">
                Respectful people deserve a clean space. Our layered moderation keeps
                Talk2Stranger welcoming around the clock.
              </p>
            </div>
            <div className="info-prose-card">
              <div className="info-check-list">
                <div>
                  <CheckCircle2 size={18} color="var(--brand-green)" />
                  <span>
                    <strong>Strictly 18+ Community:</strong> All participants must be
                    at least 18 years old. Underage accounts are blocked immediately.
                  </span>
                </div>
                <div>
                  <CheckCircle2 size={18} color="var(--brand-green)" />
                  <span>
                    <strong>Zero Tolerance for Harassment:</strong> Hate speech,
                    threats, explicit audio/text, or scam links trigger instant
                    disconnection and automated bans.
                  </span>
                </div>
                <div>
                  <CheckCircle2 size={18} color="var(--brand-green)" />
                  <span>
                    <strong>Shadow Trust Queue:</strong> Repeatedly reported users are
                    isolated automatically so high-trust members always match cleanly.
                  </span>
                </div>
                <div>
                  <CheckCircle2 size={18} color="var(--brand-green)" />
                  <span>
                    <strong>Hide-IP Relay Protection:</strong> Route voice calls
                    through encrypted TURN relays in Settings for full IP privacy.
                  </span>
                </div>
              </div>
            </div>
          </article>
        )}

        {/* FAQ & HELP CENTER */}
        {slug === 'faq' && (
          <article className="info-container">
            <div className="info-hero-head">
              <span className="info-kicker">
                <HelpCircle size={14} /> Help Center
              </span>
              <h1 className="info-h1">Frequently Asked Questions</h1>
              <p className="info-lead">
                Quick answers about voice quality, anonymity, reporting, and mobile
                installation.
              </p>
            </div>

            <div className="faq-list">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q} className="faq-item">
                    <button
                      type="button"
                      className="faq-trigger"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        size={18}
                        style={{
                          transform: isOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                          transition: 'transform 0.18s ease',
                          flexShrink: 0,
                        }}
                      />
                    </button>
                    {isOpen && <div className="faq-answer">{item.a}</div>}
                  </div>
                );
              })}
            </div>
          </article>
        )}

        {/* TERMS & CONDITIONS */}
        {slug === 'terms' && (
          <article className="info-container">
            <div className="info-hero-head">
              <span className="info-kicker">
                <FileText size={14} /> Legal · Last Updated Dec 20, 2026
              </span>
              <h1 className="info-h1">Terms &amp; Conditions</h1>
            </div>
            <div className="info-prose-card info-prose">
              <h3>1. Eligibility</h3>
              <p>
                By accessing Talk2Stranger, you confirm that you are at least 18 years
                old and legally permitted to use real-time communication services in
                your jurisdiction.
              </p>
              <h3>2. Acceptable Conduct</h3>
              <p>
                You agree not to harass, impersonate, record without consent, transmit
                malicious links, automate bots, or attempt to disrupt our signaling or
                media infrastructure.
              </p>
              <h3>3. Moderation &amp; Enforcement</h3>
              <p>
                We reserve the right to throttle, shadow-isolate, or permanently ban
                devices and sessions that violate Community Guidelines or trigger
                verified abuse reports.
              </p>
              <h3>4. Service Availability</h3>
              <p>
                Talk2Stranger is provided on an &ldquo;as-available&rdquo; basis. We
                continuously upgrade matching, voice codecs, and security protections.
              </p>
            </div>
          </article>
        )}

        {/* PRIVACY POLICY */}
        {slug === 'privacy' && (
          <article className="info-container">
            <div className="info-hero-head">
              <span className="info-kicker">
                <Lock size={14} /> Zero-Log Architecture · Updated Dec 20, 2026
              </span>
              <h1 className="info-h1">Privacy Policy</h1>
            </div>
            <div className="info-prose-card info-prose">
              <h3>1. Ephemeral Messaging &amp; Encrypted Voice</h3>
              <p>
                Text messages transit in volatile memory and are never written to
                persistent storage unless a user explicitly submits an abuse report
                (in which case only the last 10 messages are stored encrypted for
                short-lived safety review). Voice streams are DTLS-SRTP encrypted.
              </p>
              <h3>2. Minimal Technical Data</h3>
              <p>
                To prevent spam, DDoS attacks, and repeat abusers, network identifiers
                are processed strictly as salted cryptographic hashes (HMAC-SHA256)
                and never sold or shared with third-party advertisers.
              </p>
              <h3>3. Your Controls</h3>
              <p>
                You may enable Hide-IP TURN Relay, switch to Anonymous Silhouette
                mode, clear local preferences, or request account deletion anytime via
                Contact &amp; Support.
              </p>
            </div>
          </article>
        )}

        {/* CONTACT & SUPPORT */}
        {slug === 'contact' && (
          <article className="info-container">
            <div className="info-hero-head">
              <span className="info-kicker">
                <Mail size={14} /> Support &amp; Safety Desk
              </span>
              <h1 className="info-h1">Contact Talk2Stranger</h1>
              <p className="info-lead">
                Questions, bug reports, partnership ideas, or urgent safety concerns?
                Reach our team directly.
              </p>
            </div>

            <div className="info-prose-card">
              {contactSent ? (
                <div style={{ textAlign: 'center', padding: '18px 0' }}>
                  <CheckCircle2
                    size={38}
                    color="var(--brand-green)"
                    style={{ margin: '0 auto 10px' }}
                  />
                  <h3 style={{ marginBottom: 6 }}>Message received!</h3>
                  <p style={{ color: 'var(--text-secondary)', fontSize: 14 }}>
                    Our global support team usually replies within 24 hours.
                  </p>
                </div>
              ) : (
                <form
                  className="contact-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    setContactSent(true);
                  }}
                >
                  <label>
                    <span>Your Email</span>
                    <input type="email" required placeholder="you@example.com" />
                  </label>
                  <label>
                    <span>Topic</span>
                    <select>
                      <option>General Support</option>
                      <option>Safety &amp; Abuse Report</option>
                      <option>Feature Suggestion</option>
                      <option>Press &amp; Partnerships</option>
                    </select>
                  </label>
                  <label>
                    <span>Message</span>
                    <textarea
                      rows={4}
                      required
                      placeholder="How can we help?"
                    />
                  </label>
                  <button
                    type="submit"
                    className="btn-green-pill"
                    style={{ width: '100%', padding: '12px 16px' }}
                  >
                    Send Message
                  </button>
                </form>
              )}
            </div>
          </article>
        )}

        {/* Clean SEO Footer across all Info Pages */}
        <footer className="info-footer">
          <div className="info-footer-inner">
            <BrandLogo greenWave />
            <div className="info-footer-links">
              {quickNav.map((item) => (
                <button
                  key={item.slug}
                  type="button"
                  onClick={() => {
                    setActiveArticle(null);
                    onNavigatePage(item.slug);
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              © 2026 Talk2Stranger · Private Global Voice &amp; Chat
            </div>
          </div>
        </footer>
      </main>
    </div>
  );
};
