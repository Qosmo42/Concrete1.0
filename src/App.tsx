import { useEffect, useRef, useState } from 'react';
import { NavLink, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import Dashboard from './pages/Dashboard';
import Players from './pages/Players';
import PlayerDetail from './pages/PlayerDetail';
import Staff from './pages/Staff';
import Games from './pages/Games';
import GameDetail from './pages/GameDetail';
import SearchPage from './pages/Search';
import Flashcards from './pages/Flashcards';
import MockTest from './pages/MockTest';
import DeepCut from './pages/DeepCut';
import GameQuiz from './pages/GameQuiz';
import TentPlanner from './pages/TentPlanner';
import StudySheet from './pages/StudySheet';
import KVille from './pages/KVille';
import DataManager from './pages/DataManager';
import TypedQuiz from './pages/TypedQuiz';
import { countdown } from './lib/dates';
import { useStore } from './lib/store';
import { useKeys } from './lib/useKeys';

/** Bottom tab bar on phones; everything else lives in the "More" drawer. */
const TABS: [string, string, string][] = [
  ['/', 'Home', '📊'],
  ['/flashcards', 'Cards', '🃏'],
  ['/test', 'Test', '⏱️'],
  ['/players', 'Players', '🏀'],
];

const NAV: [string, string, string][] = [
  ['/', 'Dashboard', '📊'],
  ['/players', 'Players', '🏀'],
  ['/staff', 'Coaches', '📋'],
  ['/games', 'Game Log', '🗓️'],
  ['/search', 'Search', '🔎'],
  ['/flashcards', 'Flashcards', '🃏'],
  ['/test', 'Mock Test', '⏱️'],
  ['/typed', 'Typed Quiz', '⌨️'],
  ['/deep', 'Deep Cuts', '🎙️'],
  ['/game-quiz', 'Box Score Quiz', '📈'],
  ['/tent', 'Tent Planner', '⛺'],
  ['/kville', 'K-Ville Dates', '📅'],
  ['/data', 'Data & Fill Missing', '🛠️'],
];

export default function App() {
  const nav = useNavigate();
  const loc = useLocation();
  const { dirty } = useStore();
  const [q, setQ] = useState('');
  const [menu, setMenu] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const cd = countdown();
  useKeys({ '/': () => searchRef.current?.focus() });
  useEffect(() => { if (loc.pathname !== '/search') setQ(''); setMenu(false); window.scrollTo(0, 0); }, [loc.pathname]);
  const tabActive = (to: string) => (to === '/' ? loc.pathname === '/' : loc.pathname.startsWith(to));
  const inTabs = TABS.some(([to]) => tabActive(to));

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[230px_1fr]">
      {menu && <div className="fixed inset-0 z-30 bg-black/60 lg:hidden" onClick={() => setMenu(false)} aria-hidden />}
      <aside className={`no-print fixed inset-y-0 left-0 z-40 w-72 max-w-[85vw] overflow-y-auto border-r border-white/10 bg-duke-deep pt-safe pb-safe transition-transform duration-200 lg:sticky lg:top-0 lg:z-auto lg:h-screen lg:w-auto lg:max-w-none lg:translate-x-0 lg:bg-duke-royal/40 lg:transition-none ${menu ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="p-4">
          <div className="text-xs font-bold uppercase tracking-[0.2em] text-blue-200">K-Ville 2026–27</div>
          <div className="text-lg font-black leading-tight text-white">Tenting Test Trainer</div>
        </div>
        <nav className="space-y-0.5 px-2 pb-6">
          {NAV.map(([to, label, icon]) => (
            <NavLink key={to} to={to} end={to === '/'} onClick={() => setMenu(false)}
              className={({ isActive }) => `flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-base font-medium lg:py-2 lg:text-sm ${isActive ? 'bg-white text-duke-royal' : 'text-slate-200 hover:bg-white/10'}`}>
              <span aria-hidden>{icon}</span>{label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="min-w-0">
        <header className="no-print sticky top-0 z-20 border-b border-white/10 bg-duke-ink/90 pt-safe backdrop-blur">
          <div className="flex items-center gap-3 px-4 py-3">
          <button className="btn-ghost hidden sm:inline-flex lg:hidden" onClick={() => setMenu((m) => !m)} aria-label="Menu">☰</button>
          <form className="flex-1" onSubmit={(e) => { e.preventDefault(); nav(`/search?q=${encodeURIComponent(q)}`); searchRef.current?.blur(); }}>
            <input ref={searchRef} className="input max-w-xl" value={q} onChange={(e) => { setQ(e.target.value); nav(`/search?q=${encodeURIComponent(e.target.value)}`, { replace: loc.pathname === '/search' }); }}
              type="search" enterKeyHint="search" autoCorrect="off" autoCapitalize="none"
              placeholder={typeof window !== 'undefined' && window.innerWidth < 640 ? 'Search players, games, facts…' : 'Search everything — "Barcelona", "Belmont", "Brotherhood Podcast"…  ( / )'} />
          </form>
          {dirty && <NavLink to="/data" className="warn hidden sm:inline-flex" title="Edits live in this browser until saved to data/*.json">● unsaved edits</NavLink>}
          <div className="shrink-0 text-right text-xs">
            <div className="font-bold text-white">{cd.past ? 'Test day passed' : `${cd.days}d ${cd.hours}h`}</div>
            <div className="text-slate-400"><span className="hidden sm:inline">to Jan 6 · 9 PM</span><span className="sm:hidden">to test</span></div>
          </div>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-3 py-4 pb-28 sm:px-4 sm:py-6 lg:pb-6">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/players" element={<Players />} />
            <Route path="/players/:id" element={<PlayerDetail />} />
            <Route path="/staff" element={<Staff />} />
            <Route path="/games" element={<Games />} />
            <Route path="/games/:id" element={<GameDetail />} />
            <Route path="/search" element={<SearchPage />} />
            <Route path="/flashcards" element={<Flashcards />} />
            <Route path="/test" element={<MockTest />} />
            <Route path="/typed" element={<TypedQuiz />} />
            <Route path="/deep" element={<DeepCut />} />
            <Route path="/game-quiz" element={<GameQuiz />} />
            <Route path="/tent" element={<TentPlanner />} />
            <Route path="/study" element={<StudySheet />} />
            <Route path="/kville" element={<KVille />} />
            <Route path="/data" element={<DataManager />} />
            <Route path="*" element={<div className="card">Not found.</div>} />
          </Routes>
        </main>
      </div>
      <nav className="no-print fixed inset-x-0 bottom-0 z-20 border-t border-white/10 bg-duke-deep/95 pb-safe backdrop-blur lg:hidden" aria-label="Tabs">
        <div className="grid grid-cols-5">
          {TABS.map(([to, label, icon]) => (
            <NavLink key={to} to={to} end={to === '/'} className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold ${tabActive(to) ? 'text-white' : 'text-slate-400'}`}>
              <span className={`text-xl leading-none ${tabActive(to) ? '' : 'opacity-70 grayscale'}`} aria-hidden>{icon}</span>{label}
            </NavLink>
          ))}
          <button onClick={() => setMenu((m) => !m)} className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold ${menu || !inTabs ? 'text-white' : 'text-slate-400'}`}>
            <span className={`text-xl leading-none ${menu || !inTabs ? '' : 'opacity-70 grayscale'}`} aria-hidden>☰</span>More
          </button>
        </div>
      </nav>
    </div>
  );
}
