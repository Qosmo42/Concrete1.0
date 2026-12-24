import { useEffect, useState } from 'react'
import { iconSrc } from './data/catalog'
import { unlockAudio } from './lib/sounds'
import { unlockSpeech } from './lib/speech'
import { useAppState } from './state/AppState'
import type { TabId } from './types'
import { HowToView } from './views/HowToView'
import { MamaView } from './views/MamaView'
import { RoutineView } from './views/RoutineView'
import { TalkView } from './views/TalkView'

const TABS: { id: TabId; label: string; icon: string }[] = [
  { id: 'today', label: 'Today', icon: 'wake' },
  { id: 'howto', label: 'How-To', icon: 'p1' },
  { id: 'talk', label: 'Talk', icon: 'happy' },
  { id: 'mama', label: 'Mama', icon: 'mama' },
]

export default function App() {
  const { state, toggleSound, speechHint, speakingPhrase, showWelcome, playWelcome } = useAppState()
  const [tab, setTab] = useState<TabId>('today')

  useEffect(() => {
    const unlock = () => {
      unlockAudio()
      unlockSpeech()
      playWelcome(false)
    }
    window.addEventListener('pointerdown', unlock, { passive: true })
    window.addEventListener('keydown', unlock)
    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
    }
  }, [playWelcome])

  return (
    <div className="app-shell mx-auto flex min-h-svh max-w-7xl flex-col px-3 pt-3 sm:px-5">
      <header className="mb-3 hidden items-center justify-between gap-3 rounded-[28px] bg-white/90 px-3 py-2 shadow-sm sm:mb-4 sm:flex sm:px-4 sm:py-3">
        <div className="flex items-center gap-3">
          <img src={iconSrc('wave')} alt="" className="h-12 w-12 rounded-2xl object-cover" />
          <div>
            <p className="text-sm font-extrabold uppercase tracking-wide text-[#5B6785]">Ski & Mama</p>
            <p className="text-lg font-black sm:text-xl">Our Day Together</p>
          </div>
        </div>
        <button
          type="button"
          onClick={toggleSound}
          className="min-h-12 rounded-2xl bg-[#FFF1DE] px-4 text-lg font-black"
          aria-pressed={state.soundOn}
        >
          <span className="sm:hidden">{state.soundOn ? 'Sound on' : 'Muted'}</span>
          <span className="hidden sm:inline">{state.soundOn ? 'Sound on' : 'Sound off'}</span>
        </button>
      </header>

      <div className="mb-3 flex justify-end sm:hidden">
        <button
          type="button"
          onClick={toggleSound}
          className="min-h-12 rounded-2xl bg-white px-4 text-lg font-black shadow-sm"
          aria-pressed={state.soundOn}
        >
          {state.soundOn ? 'Sound on' : 'Muted'}
        </button>
      </div>

      {showWelcome ? (
        <button
          type="button"
          onClick={() => playWelcome(true)}
          className="mb-3 min-h-14 rounded-[24px] bg-[#FFC20E] px-4 text-xl font-black text-[#1F2A44] shadow-sm"
        >
          Hi Ski! Tap for a hello
        </button>
      ) : null}

      {speakingPhrase ? (
        <p className="mb-3 rounded-2xl bg-[#E8F3FF] px-4 py-2 text-center text-lg font-black text-[#1F2A44]" role="status">
          Speaking: {speakingPhrase}
        </p>
      ) : null}
      {speechHint ? (
        <p className="mb-3 rounded-2xl bg-[#FFF1DE] px-4 py-2 text-center text-base font-bold text-[#5B6785]" role="status">
          {speechHint}
        </p>
      ) : null}

      <main className="flex-1">
        {tab === 'today' ? <RoutineView /> : null}
        {tab === 'howto' ? <HowToView /> : null}
        {tab === 'talk' ? <TalkView /> : null}
        {tab === 'mama' ? <MamaView /> : null}
      </main>

      <nav className="app-bottom-nav fixed inset-x-0 bottom-0 z-30 border-t border-[#1F2A44]/10 bg-white/95 px-3 py-2 backdrop-blur">
        <div className="mx-auto grid max-w-7xl grid-cols-4 gap-2">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex min-h-16 flex-col items-center justify-center rounded-2xl px-2 ${
                tab === item.id ? 'bg-[#1F2A44] text-white' : 'bg-[#FFF1DE] text-[#1F2A44]'
              }`}
            >
              <img src={iconSrc(item.icon)} alt="" className="h-8 w-8 rounded-lg object-cover" />
              <span className="text-sm font-black sm:text-base">{item.label}</span>
            </button>
          ))}
        </div>
      </nav>
    </div>
  )
}
