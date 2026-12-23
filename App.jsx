import { useState, useEffect } from "react";
import Login from "./Login";
import Official from "./Official";
import { Home, LostFound, Carpool, Complaints, Study, Market, MapNav, Chat } from "./Modules";
import { complaints as c0 } from "./data";

const studentTabs = [
  { id: "home", label: "Home", icon: "🏠" },
  { id: "lost", label: "Lost&Found", icon: "🔍" },
  { id: "carpool", label: "Carpool", icon: "🚗" },
  { id: "complaints", label: "Complaints", icon: "🛠️" },
  { id: "study", label: "Study", icon: "📚" },
  { id: "market", label: "Market", icon: "🛒" },
  { id: "map", label: "Map", icon: "🗺️" },
  { id: "chat", label: "Chat", icon: "💬" },
];

const officialTabs = [
  { id: "dashboard", label: "Dashboard", icon: "📋" },
  { id: "chat", label: "Chat", icon: "💬" },
];

function loadSession() {
  try {
    return JSON.parse(localStorage.getItem("hubSession"));
  } catch {
    return null;
  }
}

export default function App() {
  const [session, setSession] = useState(loadSession());
  const [tab, setTab] = useState("home");
  const [dark, setDark] = useState(localStorage.getItem("hubDark") === "1");
  const [complaints, setComplaints] = useState(c0);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
    localStorage.setItem("hubDark", dark ? "1" : "0");
  }, [dark]);

  const login = (s) => {
    localStorage.setItem("hubSession", JSON.stringify(s));
    setSession(s);
    setTab(s.role === "official" ? "dashboard" : "home");
  };
  const logout = () => {
    localStorage.removeItem("hubSession");
    setSession(null);
  };

  if (!session) return <Login onLogin={login} />;

  const isOfficial = session.role === "official";
  const tabs = isOfficial ? officialTabs : studentTabs;

  const pages = {
    home: <Home user={session.name} go={setTab} tabs={studentTabs} />,
    lost: <LostFound />,
    carpool: <Carpool />,
    complaints: <Complaints list={complaints} setList={setComplaints} />,
    study: <Study />,
    market: <Market />,
    map: <MapNav />,
    chat: <Chat user={session.name} />,
    dashboard: <Official session={session} complaints={complaints} setComplaints={setComplaints} />,
  };

  return (
    <div className="app">
      <header className="topbar">
        <b>🎓 Campus Hub</b>
        <div className="row">
          <span className="muted small">
            {isOfficial ? session.title : "Student"}: {session.name}
          </span>
          <button className="ghost" onClick={() => setDark(!dark)}>{dark ? "☀️" : "🌙"}</button>
          <button className="ghost" onClick={logout}>Logout</button>
        </div>
      </header>

      <main className="content">{pages[tab]}</main>

      <nav className="bottomnav">
        {tabs.map((t) => (
          <button key={t.id} className={tab === t.id ? "active" : ""} onClick={() => setTab(t.id)}>
            <span>{t.icon}</span>
            <small>{t.label}</small>
          </button>
        ))}
      </nav>
    </div>
  );
}
