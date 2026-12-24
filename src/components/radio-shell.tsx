import { Link, useRouterState, useNavigate } from "@tanstack/react-router";
import {
  Home,
  Radio,
  ListMusic,
  Settings,
  Search,
  Headphones,
  ArrowUpRight,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RotateCcw,
  RotateCw,
  Volume2,
  Bookmark,
  ChevronDown,
  Sun,
  BookOpen,
  Brain,
  Sparkles,
  Languages,
  Users,
  Cpu,
  ShieldCheck,
  Plug,
  AudioLines,
  Scissors,
  Music2,
} from "lucide-react";
import { useState, useEffect, useRef, type ReactNode } from "react";
import { useRadio } from "./radio-context";
import { stations, stationFor, timeLabel } from "@/lib/radio";
import { audioStatusLabel } from "@/lib/worker";
import { useMusic, MusicMiniPlayer } from "./music-provider";
const navigation = [
  { to: "/listen", label: "Home", icon: Home },
  { to: "/stations", label: "Stations", icon: Radio },
  { to: "/queue", label: "Queue", icon: ListMusic },
  { to: "/podcasts", label: "Podcasts", icon: Headphones },
  { to: "/clips", label: "Clips", icon: Scissors },
  { to: "/music", label: "Music", icon: Music2 },
] as const;
const stationIcons = {
  sun: Sun,
  book: BookOpen,
  brain: Brain,
  sparkles: Sparkles,
  languages: Languages,
  users: Users,
  cpu: Cpu,
};
export function RadioShell({ children }: { children: ReactNode }) {
  const r = useRadio();
  const music = useMusic();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [search, setSearch] = useState("");
  const navigate = useNavigate();
  const searchInput = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        searchInput.current?.focus();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  return (
    <div className="radio-app">
      <aside className="sidebar">
        <Link to="/" className="brand">
          <span className="brand-symbol">
            <AudioLines size={25} />
          </span>
          <span>
            Mickey<span className="brand-soft">Radio</span>
            <small>YOUR PERSONAL RADIO NETWORK</small>
          </span>
        </Link>
        <div className="sidebar-heading">YOUR SPACE</div>
        <nav className="main-nav">
          {navigation.map(({ to, label, icon: Icon }) => (
            <Link key={to} to={to} className={path === to || (to === "/music" && path.startsWith("/music/")) ? "nav-item active" : "nav-item"}>
              <Icon size={19} />
              <span>{label}</span>
              {label === "Queue" && r.queue.length > 0 && (
                <span className="nav-count">{r.queue.length}</span>
              )}
            </Link>
          ))}
        </nav>
        <div className="sidebar-heading station-heading">
          YOUR STATIONS <span>{stations.length}</span>
        </div>
        <nav className="station-nav">
          {stations.map((s) => {
            const Icon = stationIcons[s.icon];
            return (
              <Link
                to="/stations/$stationId"
                params={{ stationId: s.id }}
                key={s.id}
                className="station-nav-item"
              >
                <span className={`station-icon tone-${s.accent}`}>
                  <Icon size={16} />
                </span>
                {s.name}
              </Link>
            );
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="personal-note">
            <Headphones size={20} />
            <strong>Made for your everyday.</strong>
            <p>
              Less deciding.
              <br />
              More worthwhile listening.
            </p>
          </div>
          <Link to="/settings" className={path === "/settings" ? "nav-item active" : "nav-item"}>
            <Settings size={19} />
            Settings
          </Link>
          <Link to="/integrations" className="nav-item">
            <Plug size={18} />
            Integrations
            <ArrowUpRight size={14} className="ml-auto" />
          </Link>
          <div className="sidebar-profile">
            <div className="avatar">{r.user ? "M" : "M"}</div>
            <div>
              <strong>{r.user ? "Your personal network" : "Mickey’s radio network"}</strong>
              <span>
                <i />
                Private listening space
              </span>
            </div>
          </div>
        </div>
      </aside>
      <div className="content-area">
        <header className="topbar">
          <div className="breadcrumb">
            Your network <span>/</span>{" "}
            <strong>
              {(path === "/" || path === "/listen")
                ? "Home"
                : path.startsWith("/music") ? "Music"
                : path.startsWith("/stations")
                  ? "Stations"
                  : path.includes("queue")
                    ? "Queue"
                    : path.includes("library")
                      ? "Library"
                      : path.includes("settings")
                        ? "Settings"
                        : path.includes("podcasts") ? "Podcasts"
                        : path.includes("clips") ? "Clips"
                        : path.includes("integrations")
                          ? "Integrations"
                          : "Account"}
            </strong>
          </div>
          <div className="topbar-actions">
            <form
              className="search-field"
              onSubmit={(e) => {
                e.preventDefault();
                void navigate({ to: "/search", search: { q: search } });
              }}
            >
              <Search size={16} />
              <input
                ref={searchInput}
                aria-label="Search your network"
                placeholder="Search your network"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <kbd>⌘ K</kbd>
            </form>
            <div className="private-tag">
              <ShieldCheck size={14} />
              PRIVATE
            </div>
            <Link
              to={r.user ? "/settings" : "/auth"}
              className="top-avatar"
              aria-label={r.user ? "Account settings" : "Sign in"}
            >
              M
            </Link>
          </div>
        </header>
        {children}
        <footer className="content-footer">
          <AudioLines size={15} />
          <span>Good listening. A little more you.</span>
          <span className="footer-right">
            MICKEYRADIO <span>·</span> YOUR PERSONAL RADIO NETWORK
          </span>
        </footer>
      </div>
      {music.active ? <MusicMiniPlayer /> : <Player />}
      <nav className="mobile-nav">
        {[...navigation, { to: "/settings", label: "Settings", icon: Settings } as const].map(
          ({ to, label, icon: Icon }) => (
            <Link key={to} to={to} className={path === to ? "active" : ""}>
              <Icon size={20} />
              <span>{label}</span>
            </Link>
          ),
        )}
      </nav>
    </div>
  );
}
function Player() {
  const r = useRadio();
  const [expanded, setExpanded] = useState(false);
  const [sleep, setSleep] = useState<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(r);
  latest.current = r;
  useEffect(
    () => () => {
      if (sleep) clearTimeout(sleep);
    },
    [sleep],
  );
  const e = r.current;
  const station = stationFor(e?.stationId ?? "morning");
  return (
    <div className="persistent-player">
      <div className="player-episode" onClick={() => setExpanded(!expanded)}>
        <img src={e?.artwork ?? station.art} width={54} height={54} alt="" />
        <div>
          <strong>{e?.title ?? "Your next good listen starts here"}</strong>
          <span>
            {r.waitingForAudio
              ? (() => { const waiting = r.episodes.find(x => x.id === r.waitingForAudio); return waiting && audioStatusLabel(waiting) === "Home PC hasn't picked this up" ? "Home PC hasn't picked this up" : "Making audio…"; })()
              : e
              ? `${e.publisher ?? station.name}${e.sample ? " · Sample edition" : ""}`
              : "Choose an episode. Make a little time for you."}
          </span>
        </div>
        <button
          className="player-bookmark"
          aria-label="Save current episode"
          disabled={!e}
          onClick={event => { event.stopPropagation(); if (e) r.save(e.id); }}
        >
          <Bookmark size={17} />
        </button>
        <button className="player-clip" aria-label="Clip this moment" disabled={!r.canClip || r.clipping} title="Save the exact playback timestamp" onClick={event => { event.stopPropagation(); r.clip(); }}><Scissors size={18} />{r.clipping ? "Saving…" : "Clip"}</button>
      </div>
      <div className="player-center">
        <div className="player-controls">
          <button aria-label="Previous episode" onClick={r.previous}>
            <SkipBack size={18} fill="currentColor" />
          </button>
          <button
            aria-label="Back 15 seconds"
            onClick={() => r.seek(r.position - 15)}
            className="skip-seconds"
          >
            <RotateCcw size={21} />
            <small>15</small>
          </button>
          <button
            className="main-play"
            aria-label={r.playing ? "Pause" : "Play"}
            onClick={r.toggle}
          >
            {r.playing ? (
              <Pause size={20} fill="currentColor" />
            ) : (
              <Play size={20} fill="currentColor" />
            )}
          </button>
          <button
            aria-label="Forward 30 seconds"
            className="skip-seconds"
            onClick={() => r.seek(r.position + 30)}
          >
            <RotateCw size={21} />
            <small>30</small>
          </button>
          <button aria-label="Next episode" onClick={r.next}>
            <SkipForward size={18} fill="currentColor" />
          </button>
        </div>
        <div className="seek-row">
          <span>{timeLabel(r.position)}</span>
          <input
            aria-label="Playback position"
            type="range"
            min="0"
            max={r.duration || e?.duration || 1}
            step=".001"
            value={r.position}
            onChange={(event) => r.seek(Number(event.target.value))}
          />
          <span>{timeLabel(r.duration || e?.duration || 0)}</span>
        </div>
      </div>
      <div className="player-extras">
        <PlaybackSpeed />
        <Volume2 size={18} />
        <input
          aria-label="Volume"
          type="range"
          min="0"
          max="1"
          step=".05"
          value={r.volume}
          onChange={(event) => r.setVolume(Number(event.target.value))}
        />
        <Link to="/queue" aria-label="Open queue">
          <ListMusic size={21} />
        </Link>
        <button aria-label="Player options" onClick={() => setExpanded(!expanded)}>
          <ChevronDown size={17} />
        </button>
      </div>
      {r.waitingForAudio && <div className="worker-waiting-player" role="status">
        <span>Making audio…</span>
        <button onClick={r.cancelWaiting}>Cancel auto-play</button>
      </div>}
      {expanded && (
        <div className="player-options">
          <div className="player-sheet">
            <img src={e?.artwork ?? station.art} alt="" />
            <strong>{e?.title ?? "Nothing playing"}</strong>
            <span>{e ? e.publisher ?? station.name : ""}</span>
            <div className="seek-row">
              <span>{timeLabel(r.position)}</span>
              <input aria-label="Playback position" type="range" min="0" max={r.duration || e?.duration || 1} step=".001" value={r.position} onChange={(event) => r.seek(Number(event.target.value))} />
              <span>{timeLabel(r.duration || e?.duration || 0)}</span>
            </div>
            <div className="player-controls">
              <button aria-label="Previous episode" onClick={r.previous}><SkipBack size={22} fill="currentColor" /></button>
              <button aria-label="Back 15 seconds" className="skip-seconds" onClick={() => r.seek(r.position - 15)}><RotateCcw size={26} /><small>15</small></button>
              <button className="main-play" aria-label={r.playing ? "Pause" : "Play"} onClick={r.toggle}>{r.playing ? <Pause size={26} fill="currentColor" /> : <Play size={26} fill="currentColor" />}</button>
              <button aria-label="Forward 30 seconds" className="skip-seconds" onClick={() => r.seek(r.position + 30)}><RotateCw size={26} /><small>30</small></button>
              <button aria-label="Next episode" onClick={r.next}><SkipForward size={22} fill="currentColor" /></button>
            </div>
            <div className="player-sheet-actions">
              <button disabled={!e} onClick={() => { if (e) r.save(e.id); }}><Bookmark size={18} /> Save</button>
              <button disabled={!r.canClip || r.clipping} onClick={() => r.clip()}><Scissors size={18} /> {r.clipping ? "Saving…" : "Clip"}</button>
              <Link to="/queue" onClick={() => setExpanded(false)}><ListMusic size={18} /> Queue</Link>
            </div>
          </div>
          <h3>Now playing</h3>
          <label className="playback-speed-label">Playback speed <PlaybackSpeed /></label>
          <p>{e?.description ?? "Select an episode to start listening."}</p>
          {e?.sourceUrl && (
            <a href={e.sourceUrl} target="_blank" rel="noreferrer">
              Open publisher source ↗
            </a>
          )}
          {e && e.transcript && (
            <details>
              <summary>{e.sample ? "Read sample transcript excerpt" : "Read transcript"}</summary>
              <p>{e.transcript}</p>
            </details>
          )}
          <button
            onClick={() => {
              if (sleep) {
                clearTimeout(sleep);
                setSleep(null);
              } else
                setSleep(
                  setTimeout(
                    () => {
                      if (latest.current.playing) latest.current.toggle();
                      setSleep(null);
                    },
                    15 * 60 * 1000,
                  ),
                );
            }}
          >
            {sleep ? "Cancel sleep timer" : "Sleep in 15 minutes"}
          </button>
          <button onClick={() => setExpanded(false)}>Close</button>
        </div>
      )}
    </div>
  );
}
function PlaybackSpeed() {
  const r = useRadio();
  const speeds = [...new Set([0.5, 0.75, 1, 1.1, 1.2, 1.25, 1.3, 1.4, 1.5, 1.6, 1.7, 1.75, 1.8, 1.9, 2, r.speed])].sort((a, b) => a - b);
  return <select className="playback-speed-select" aria-label="Playback speed" value={r.speed} onChange={event => r.setSpeed(Number(event.target.value))}>
    {speeds.map(speed => <option key={speed} value={speed}>{speed}×</option>)}
  </select>;
}
