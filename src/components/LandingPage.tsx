import React, { useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronRight,
  Download,
  Menu,
  Moon,
  Share,
  Sun,
} from 'lucide-react';
import type { MatchMode, ThemeMode, UserPreferences } from '../types/app';
import { APP_IMAGES } from '../assets/images';
import { BrandLogo } from './BrandLogo';

interface LandingPageProps {
  theme: ThemeMode;
  selectedMode: MatchMode;
  onSelectMode: (mode: MatchMode) => void;
  is18Plus: boolean;
  onToggle18Plus: (val: boolean) => void;
  agreedRules: boolean;
  onToggleRules: (val: boolean) => void;
  onlineCount: number;
  prefs: UserPreferences;
  onStartMatching: () => void;
  onOpenMenuDrawer: () => void;
  onOpenRulesPage: () => void;
  onOpenInstallModal: () => void;
  onOpenPrefsModal: () => void;
  onToggleTheme: () => void;
}

const PhoneFilledIcon: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    className={className}
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
  >
    <path d="M6.62 10.79a15.05 15.05 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.01-.24c1.12.37 2.33.57 3.58.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1C10.61 21 3 13.39 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.46.57 3.58a1 1 0 0 1-.25 1.01l-2.2 2.2Z" />
  </svg>
);

const ChatDotsFilledIcon: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    className={className}
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
  >
    <path
      d="M12 3C6.9 3 2.75 6.65 2.75 11.15c0 2.15.95 4.1 2.5 5.56L4.2 20.6a.65.65 0 0 0 .92.75l3.9-1.92c.95.24 1.95.37 2.98.37 5.1 0 9.25-3.65 9.25-8.15S17.1 3 12 3Z"
      fill="currentColor"
    />
    <circle cx="8.2" cy="11.2" r="1.25" fill="var(--bubble-dot-cutout, #FFFFFF)" />
    <circle cx="12" cy="11.2" r="1.25" fill="var(--bubble-dot-cutout, #FFFFFF)" />
    <circle cx="15.8" cy="11.2" r="1.25" fill="var(--bubble-dot-cutout, #FFFFFF)" />
  </svg>
);

export const LandingPage: React.FC<LandingPageProps> = ({
  theme,
  selectedMode,
  onSelectMode,
  is18Plus,
  onToggle18Plus,
  agreedRules,
  onToggleRules,
  onlineCount,
  onStartMatching,
  onOpenMenuDrawer,
  onOpenRulesPage,
  onOpenInstallModal,
  onToggleTheme,
}) => {
  const [shared, setShared] = useState(false);
  const canStart = is18Plus && agreedRules;
  const isDark = theme === 'dark';
  const scriptStroke = isDark ? '#6CE882' : '#C96E3B';

  const handleShare = async () => {
    const shareData = {
      title: 'Talk2Stranger',
      text: 'Meet a Stranger Anytime — Voice call or chat, just one click away.',
      url: window.location.href,
    };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
        return;
      }
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(window.location.href);
      }
      setShared(true);
      window.setTimeout(() => setShared(false), 1800);
    } catch {
      // User dismissed share sheet
    }
  };

  return (
    <div
      className={`landing-screen ${isDark ? 'is-dark' : 'is-light'}`}
      id="landing-page"
    >
      {/* Full-Bleed Reference Photography (Light sunset couple / Dark night city skyline) */}
      <div className="landing-bg" aria-hidden="true">
        {isDark ? (
          <>
            <img
              src={APP_IMAGES.heroDarkPc}
              alt=""
              className="landing-bg-img landing-bg-img--pc"
            />
            <img
              src={APP_IMAGES.heroDarkMobile}
              alt=""
              className="landing-bg-img landing-bg-img--mobile"
            />
          </>
        ) : (
          <>
            <img
              src={APP_IMAGES.heroPc}
              alt=""
              className="landing-bg-img landing-bg-img--pc"
            />
            <img
              src={APP_IMAGES.heroMobile}
              alt=""
              className="landing-bg-img landing-bg-img--mobile"
            />
          </>
        )}
        <div className="landing-scrim" />
      </div>

      {/* Top Navigation Bar */}
      <header className="landing-nav">
        <div className="landing-nav-left">
          <div className="landing-brand-bare">
            <BrandLogo greenWave={isDark} />
          </div>

          <div className="landing-online-inline" aria-live="polite">
            <span className="dot-online" aria-hidden="true" />
            <strong>{onlineCount.toLocaleString()}</strong>
            <span>online</span>
          </div>
        </div>

        <div className="landing-nav-right">
          <button
            type="button"
            id="btn-landing-theme-toggle"
            className="landing-icon-btn"
            aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            onClick={onToggleTheme}
          >
            {isDark ? <Sun size={15} strokeWidth={1.9} /> : <Moon size={15} strokeWidth={1.9} />}
          </button>

          <button
            type="button"
            className="landing-install-btn"
            id="btn-install-app"
            aria-label="Install App"
            onClick={onOpenInstallModal}
          >
            <Download size={13} strokeWidth={2.2} />
            <span>Install App</span>
          </button>

          <button
            type="button"
            className="landing-icon-btn"
            id="btn-open-site-menu"
            aria-label="Open menu"
            onClick={onOpenMenuDrawer}
          >
            <Menu size={17} strokeWidth={2} />
          </button>
        </div>
      </header>

      {/* Main Hero & Bottom Controls */}
      <main className="landing-main">
        <div className="landing-col">
          <section className="landing-copy">
            <h1 className="landing-h1">
              Meet a
              <br />
              Stranger
            </h1>

            <div className="landing-script-row">
              <div className="landing-script-line-wrap">
                <span className="landing-script">Anytime.</span>
                <svg
                  className="landing-script-heart"
                  viewBox="0 0 28 26"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M14.2 22.8C13.8 22.8 4.4 16.5 3.6 9.8C3.1 5.9 6.2 3.1 9.6 3.5C11.9 3.8 13.5 5.4 14.3 7.3C15.4 5.1 17.6 3.4 20.2 3.6C23.5 3.9 25.4 7.1 24.4 10.9C22.9 16.6 14.6 22.8 14.2 22.8Z"
                    stroke={scriptStroke}
                    strokeWidth="2.1"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              <svg
                className="landing-script-underline"
                viewBox="0 0 220 18"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M4 13.5C58 6.5 138 3.6 214 6.2C146 6.2 66 9.8 6 15.8C4.2 16 3.1 13.8 4 13.5Z"
                  fill={scriptStroke}
                  opacity="0.92"
                />
              </svg>
            </div>

            <div className="landing-sub-wrap">
              <p className="landing-sub">
                Voice call or chat —
                <br />
                just one click away.
              </p>
              {isDark && (
                <svg
                  className="landing-sub-swoosh"
                  viewBox="0 0 112 10"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M2 8C34 3.2 72 2.2 110 3.4"
                    stroke="#6CE882"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    opacity="0.88"
                  />
                </svg>
              )}
            </div>
          </section>

          <section className="landing-controls" aria-label="Start Matching">
            <div className="landing-mode-grid">
              <button
                type="button"
                id="btn-mode-voice"
                className={`landing-mode-btn ${selectedMode === 'voice' ? 'is-active' : ''}`}
                onClick={() => onSelectMode('voice')}
              >
                <span className="landing-mode-left">
                  <PhoneFilledIcon className="landing-mode-icon" />
                  <span>Voice Call</span>
                </span>
                <ChevronRight size={15} className="landing-mode-chevron" strokeWidth={2.2} />
              </button>

              <button
                type="button"
                id="btn-mode-chat"
                className={`landing-mode-btn ${selectedMode === 'chat' ? 'is-active' : ''}`}
                onClick={() => onSelectMode('chat')}
              >
                <span className="landing-mode-left">
                  <ChatDotsFilledIcon className="landing-mode-icon" />
                  <span>Text Chat</span>
                </span>
                <ChevronRight size={15} className="landing-mode-chevron" strokeWidth={2.2} />
              </button>
            </div>

            <div className="landing-consent">
              <label className="consent-check">
                <input
                  type="checkbox"
                  id="chk-18-plus"
                  className="landing-checkbox"
                  checked={is18Plus}
                  onChange={(e) => onToggle18Plus(e.target.checked)}
                />
                <span>I am 18+</span>
              </label>

              <label className="consent-check">
                <input
                  type="checkbox"
                  id="chk-rules"
                  className="landing-checkbox"
                  checked={agreedRules}
                  onChange={(e) => onToggleRules(e.target.checked)}
                />
                <span>
                  I agree to{' '}
                  <button
                    type="button"
                    className="landing-rules-link"
                    onClick={(e) => {
                      e.preventDefault();
                      onOpenRulesPage();
                    }}
                  >
                    Rules &amp; Safety
                  </button>
                </span>
              </label>
            </div>

            <button
              type="button"
              id="btn-find-stranger"
              className="landing-cta"
              disabled={!canStart}
              onClick={onStartMatching}
            >
              <span>Find Stranger</span>
              <ArrowRight size={18} strokeWidth={2.1} />
            </button>

            <div className="landing-footer-row">
              <div className="landing-active-row">
                <div className="avatar-stack">
                  <img src={APP_IMAGES.avatar2} alt="Active user" />
                  <img src={APP_IMAGES.avatar1} alt="Active user" />
                  <img src={APP_IMAGES.avatar4} alt="Active user" />
                </div>
                <span className="landing-active-text">
                  <span className="dot-online" aria-hidden="true" />
                  <strong>{onlineCount.toLocaleString()}</strong> active now
                </span>
              </div>

              <button
                type="button"
                id="btn-landing-share"
                className="landing-share-btn"
                aria-label={shared ? 'Link copied' : 'Share Talk2Stranger'}
                onClick={handleShare}
              >
                {shared ? <Check size={16} strokeWidth={2.3} /> : <Share size={16} strokeWidth={1.9} />}
              </button>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
};
