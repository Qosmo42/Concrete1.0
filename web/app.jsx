import React, { useState } from "react";
import { createRoot } from "react-dom/client";

import Mascot from "./Mascot";
import ModelLab from "./ModelLab";
import Picks from "./Picks";
import { profile, format, source, users } from "./snapshot";

function App() {
  const [lab, setLab] = useState(false);
  const [user, setUser] = useState(users[0]);
  const [model, setModel] = useState("Popularity");
  const [paused, setPaused] = useState(
    matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  return (
    <main className={paused ? "paused" : ""}>
      <header>
        <b className="logo">
          <i>✦</i> AniRank
        </b>
        <nav>
          {["My picks", "Model lab"].map((t, i) => (
            <button
              key={t}
              aria-pressed={lab === !!i}
              onClick={() => setLab(!!i)}
            >
              {t}
            </button>
          ))}
        </nav>
      </header>
      <div className="hero">
        <div>
          <small>AID 411　 /　 ANIME RECOMMENDER</small>
          <h1>
            {lab ? (
              "Behind the rankings."
            ) : (
              <>
                Find your next <em>anime.</em>
              </>
            )}
          </h1>
          <div className="stats">
            {[
              ["titles", "titles"],
              ["users", "fans"],
              ["clean", "ratings"],
            ].map(([k, v]) => (
              <strong key={k}>
                {format(profile[k])} {v}
              </strong>
            ))}
          </div>
        </div>
        <Mascot />
        <button
          className="pause"
          aria-label={paused ? "Play motion" : "Pause motion"}
          onClick={() => setPaused(!paused)}
        >
          {paused ? "▶" : "Ⅱ"}
        </button>
      </div>
      {lab ? (
        <ModelLab />
      ) : (
        <Picks
          user={user}
          setUser={setUser}
          model={model}
          setModel={setModel}
        />
      )}
      <footer>ANIRANK　 /　 {source}　 /　 Sampled evaluation</footer>
    </main>
  );
}
createRoot(document.getElementById("app")).render(<App />);
