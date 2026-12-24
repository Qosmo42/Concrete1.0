import React from "react";
import { users, models, picks } from "./snapshot";

export default function Picks({ user, setUser, model, setModel }) {
  return (
    <section>
      <div className="controls">
        <label>
          Fan profile{" "}
          <select value={user} onChange={(e) => setUser(e.target.value)}>
            {users.map((u) => (
              <option value={u} key={u}>
                #{u}
              </option>
            ))}
          </select>
        </label>
        <nav>
          {Object.entries(models).map(([key, [title]]) => (
            <button
              key={key}
              aria-pressed={model === key}
              onClick={() => setModel(key)}
            >
              {title}
            </button>
          ))}
        </nav>
      </div>
      <h2>Top 10 picks</h2>
      <p>{models[model][1]} Training history excluded.</p>
      <ol aria-live="polite">
        {picks[user][model].map((pick, i) => (
          <li key={pick.anime_id}>
            <b>{String(i + 1).padStart(2, "0")}</b>
            <div>
              <h3>{pick.name}</h3>
              <span>
                {pick.type} · {pick.genre}
              </span>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
