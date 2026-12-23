import { useState } from "react";
import { wardens } from "./data";

const statuses = ["Raised", "In progress", "Resolved", "Reopened"];

export default function Official({ session, complaints, setComplaints }) {
  const [filter, setFilter] = useState("All");
  const w = wardens[session.block];

  const mine = complaints.filter((c) => c.block === session.block);
  const shown = mine.filter((c) => filter === "All" || c.status === filter);
  const count = (s) => mine.filter((c) => c.status === s).length;

  const setStatus = (id, status) =>
    setComplaints(complaints.map((c) => (c.id === id ? { ...c, status } : c)));

  return (
    <div>
      <h2>📋 {session.title}</h2>
      <p className="muted">{session.block} • {w.name}</p>

      <div className="grid">
        <div className="card stat"><b>{mine.length}</b><small>Total</small></div>
        <div className="card stat"><b>{count("Raised")}</b><small>Raised</small></div>
        <div className="card stat"><b>{count("In progress")}</b><small>In progress</small></div>
        <div className="card stat"><b>{count("Resolved")}</b><small>Resolved</small></div>
      </div>

      <div className="row wrap">
        {["All", ...statuses].map((s) => (
          <button key={s} className={filter === s ? "" : "ghost"} onClick={() => setFilter(s)}>{s}</button>
        ))}
      </div>

      {shown.length === 0 && <p className="muted">No complaints here 🎉</p>}
      {shown.map((c) => (
        <div key={c.id} className="card">
          <b>{c.text}</b>
          <p className="muted small">{c.type} • Priority: {c.priority} • 👍 {c.votes}</p>
          <span className={"badge s-" + c.status.replace(" ", "")}>{c.status}</span>
          <div className="row wrap">
            {statuses.map((s) => (
              <button
                key={s}
                className={c.status === s ? "" : "ghost"}
                onClick={() => setStatus(c.id, s)}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
