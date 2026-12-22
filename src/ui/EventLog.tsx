import { useEffect, useState } from "react";
import { subscribe, type TelemetryEvent } from "../pipeline/telemetry";

export function EventLog() {
  const [events, setEvents] = useState<TelemetryEvent[]>([]);
  const [raw, setRaw] = useState(false);
  useEffect(() => subscribe(setEvents), []);
  const n = (p: RegExp) => events.filter((e) => p.test(e.name)).length;
  const stats = [
    { k: "Files in", v: n(/^doc\.received$/) },
    { k: "Added", v: n(/^doc\.added$/) },
    { k: "Questions asked", v: n(/^doc\.field_flagged$/) },
    { k: "Turned away, with a way forward", v: n(/^doc\.rejected/) },
    { k: "Retries", v: n(/^import\.retry_scheduled$/) },
  ];
  const recent = events.slice(-8).reverse();
  return (
    <section className="lab log" id="events">
      <div className="lab-copy">
        <h2>What the team would see</h2>
        <p>Every step sends an event, so failures become numbers someone can chase.</p>
        <button className="link" onClick={() => setRaw((r) => !r)} aria-pressed={raw}>
          {raw ? "Hide event names" : "Show event names"}
        </button>
      </div>
      <div className="log-body">
        <div className="stats">
          {stats.map((s) => (
            <div key={s.k} className="stat">
              <b key={s.v} className="bump">
                {s.v}
              </b>
              <span>{s.k}</span>
            </div>
          ))}
        </div>
        <ol className="events">
          {recent.map((e) => (
            <li key={`${e.t}-${e.name}-${e.plain}`} className={`ev ${e.tone}`}>
              <span className="ev-t">{(e.t / 1000).toFixed(1)}s</span>
              <span className="ev-p">{raw ? <code>{e.name}</code> : e.plain}</span>
              {raw && <code className="ev-props">{JSON.stringify(e.props)}</code>}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
