import { useEffect, useRef, useState } from 'react'
import profilePortrait from './assets/profile-portrait.jpg'
import resumeUrl from './assets/galileon-destura-resume.pdf?url'
import { Icon } from './components/Icon'
import { copyText } from './lib/copy'
import { readTheme, resolveTheme, saveTheme, THEME_KEY, type Theme } from './lib/preferences'
import { profile } from './profile'

function initialTheme(): Theme {
  return resolveTheme(readTheme(), window.matchMedia('(prefers-color-scheme: dark)').matches)
}

function App() {
  const [theme, setTheme] = useState<Theme>(initialTheme)
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle')
  const resetTimer = useRef<number | undefined>(undefined)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    const meta = document.querySelector('meta[name="theme-color"]')
    meta?.setAttribute('content', theme === 'dark' ? '#111827' : '#f5f3ed')
  }, [theme])

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onSystemChange = () => setTheme(initialTheme())
    const onStorage = (event: StorageEvent) => {
      if (event.key === THEME_KEY || event.key === null) setTheme(initialTheme())
    }
    media.addEventListener('change', onSystemChange)
    window.addEventListener('storage', onStorage)
    return () => {
      media.removeEventListener('change', onSystemChange)
      window.removeEventListener('storage', onStorage)
      window.clearTimeout(resetTimer.current)
    }
  }, [])

  function toggleTheme() {
    const next = theme === 'light' ? 'dark' : 'light'
    saveTheme(next)
    setTheme(next)
  }

  async function handleCopy() {
    const copied = await copyText(profile.email)
    setCopyState(copied ? 'copied' : 'failed')
    window.clearTimeout(resetTimer.current)
    resetTimer.current = window.setTimeout(() => setCopyState('idle'), 4000)
  }

  return (
    <div className="app-shell min-h-svh">
      <a className="skip-link" href="#profile">Skip to profile</a>
      <main className="page-main mx-auto w-full">
        <div className="appearance-controls">
          <button
            type="button"
            className="theme-button inline-flex items-center gap-2.5"
            role="switch"
            aria-checked={theme === 'dark'}
            aria-label="Dark mode"
            onClick={toggleTheme}
          >
            <Icon key={theme} name={theme === 'dark' ? 'moon' : 'sun'} className="theme-icon h-5 w-5" />
            <span>{theme === 'dark' ? 'Dark mode' : 'Light mode'}</span>
          </button>
        </div>
        <article id="profile" className="profile-card overflow-hidden" aria-labelledby="profile-name">
          <div className="profile-hero grid">
            <div className="profile-content flex min-w-0 flex-col items-start">
              <h1 id="profile-name" className="profile-name font-display">
                <span className="block">{profile.firstLine}</span>
                <span className="name-accent block">{profile.lastLine}</span>
              </h1>
              <p className="profile-role font-semibold">{profile.role}</p>
              <p className="location flex items-center gap-2">
                <Icon name="pin" className="h-4 w-4 shrink-0" />
                {profile.location}
              </p>
              <p className="profile-bio">{profile.bio}</p>
              <div className="actions flex flex-col items-start gap-2">
                <button
                  type="button"
                  className="primary-action inline-flex max-w-full items-center justify-center gap-2"
                  aria-label={`Copy email address ${profile.email}`}
                  title="Copy email address"
                  onClick={handleCopy}
                >
                  <Icon key={copyState === 'copied' ? 'check' : 'copy'} name={copyState === 'copied' ? 'check' : 'copy'} className="action-icon h-[18px] w-[18px]" />
                  <span className="email-address">{profile.email}</span>
                </button>
                <div className="flex flex-wrap items-center gap-4">
                  <a className="profile-link inline-flex items-center gap-1.5" href={profile.portfolio} target="_blank" rel="noreferrer">
                    Portfolio <Icon name="arrow" className="h-4 w-4" />
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                  <a className="profile-link inline-flex items-center gap-1.5" href={profile.linkedin} target="_blank" rel="noreferrer">
                    LinkedIn <Icon name="arrow" className="h-4 w-4" />
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                  <a className="profile-link download-link inline-flex items-center gap-1.5" href={resumeUrl} download="Galileon-Destura-Resume.pdf">
                    Download résumé <Icon name="download" className="h-4 w-4" />
                    <span className="sr-only"> (PDF)</span>
                  </a>
                </div>
              </div>
              <div className="copy-feedback" role="status" aria-live="polite">
                {copyState === 'copied' && <>Email address copied to clipboard.</>}
                {copyState === 'failed' && <>Couldn’t copy. Email <a href={`mailto:${profile.email}`}>{profile.email}</a></>}
              </div>
            </div>

            <figure className="portrait-panel relative m-0 overflow-hidden">
              <img
                src={profilePortrait}
                alt={`Portrait of ${profile.name}`}
                className="portrait-image absolute inset-0 h-full w-full"
                width="1400"
                height="1400"
                fetchPriority="high"
              />
            </figure>
          </div>

          <section className="skills-section flex flex-wrap items-center" aria-labelledby="skills-heading">
            <h2 id="skills-heading" className="shrink-0 font-semibold">Technical skills</h2>
            <ul className="skill-list m-0 flex list-none flex-wrap items-center gap-2.5 p-0">
              {profile.skills.map((skill) => (
                <li className="skill-chip inline-flex items-center gap-2" key={skill.name}>
                  <Icon name={skill.icon} className={`skill-icon skill-${skill.icon} h-5 w-5 shrink-0`} />
                  {skill.name}
                </li>
              ))}
            </ul>
          </section>
        </article>
        <footer className="page-footer flex flex-wrap items-center justify-between gap-2">
          <span>Personal profile</span>
          <span>Built with React · Tailwind CSS · Vite</span>
        </footer>
      </main>
    </div>
  )
}

export default App
