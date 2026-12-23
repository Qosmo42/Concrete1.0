import { useState } from "react";
import {
  locations, lostFound as lf0, rides as r0, wardens, complaintTypes,
  materials as m0, listings as l0, chatSeed,
} from "./data";

/* ---------- HOME ---------- */
export function Home({ user, go, tabs }) {
  return (
    <div>
      <h2>Welcome, {user} 👋</h2>
      <p className="muted">Everything on campus in one place.</p>
      <div className="grid">
        {tabs.filter((t) => t.id !== "home").map((t) => (
          <div key={t.id} className="card tile" onClick={() => go(t.id)}>
            <div className="big">{t.icon}</div>
            <b>{t.label}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- LOST & FOUND ---------- */
export function LostFound() {
  const [items, setItems] = useState(lf0);
  const [filter, setFilter] = useState("all");
  const [form, setForm] = useState({ type: "lost", title: "", location: locations[0].name });

  const add = (e) => {
    e.preventDefault();
    if (!form.title) return;
    setItems([{ id: Date.now(), ...form, category: "Other", date: "Today" }, ...items]);
    setForm({ ...form, title: "" });
  };

  const claim = (i) => {
    const ans = prompt("Verification: " + (i.question || "Describe the item"));
    if (ans) alert("Claim sent! Pick up from the Security Desk ✅");
  };

  const shown = items.filter((i) => filter === "all" || i.type === filter);

  return (
    <div>
      <h2>🔍 Lost & Found</h2>
      <form className="card" onSubmit={add}>
        <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
          <option value="lost">I lost something</option>
          <option value="found">I found something</option>
        </select>
        <input placeholder="Item name" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        <select value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })}>
          {locations.map((l) => <option key={l.id}>{l.name}</option>)}
        </select>
        <button>Post</button>
      </form>

      <div className="row">
        {["all", "lost", "found"].map((f) => (
          <button key={f} className={filter === f ? "" : "ghost"} onClick={() => setFilter(f)}>{f}</button>
        ))}
      </div>

      {shown.map((i) => (
        <div key={i.id} className="card">
          <span className={"badge " + i.type}>{i.type}</span>
          <b> {i.title}</b>
          <p className="muted small">📍 {i.location} • {i.date} • {i.category}</p>
          {i.type === "found" && <button onClick={() => claim(i)}>This is mine</button>}
        </div>
      ))}
    </div>
  );
}

/* ---------- CARPOOL ---------- */
export function Carpool() {
  const [rides, setRides] = useState(r0);

  const join = (id) =>
    setRides(rides.map((r) => (r.id === id && r.seats > 0 ? { ...r, seats: r.seats - 1, members: r.members + 1 } : r)));

  return (
    <div>
      <h2>🚗 Carpool</h2>
      {rides.map((r) => {
        const split = Math.round(r.fare / (r.members + 1));
        return (
          <div key={r.id} className="card">
            <b>{r.from} → {r.to}</b> {r.womenOnly && <span className="badge pink">Women only</span>}
            <p className="muted small">🕒 {r.time} • Driver: {r.driver}</p>
            <p>💺 Seats left: <b>{r.seats}</b> • Total fare: ₹{r.fare} • Your share: <b>₹{split}</b></p>
            <div className="row">
              <button disabled={r.seats === 0} onClick={() => join(r.id)}>{r.seats === 0 ? "Full" : "Join ride"}</button>
              <a className="btn ghost" href={`upi://pay?pa=demo@upi&pn=${r.driver}&am=${split}&cu=INR`}>Pay via UPI</a>
              <a className="btn ghost" href="https://m.uber.com" target="_blank" rel="noreferrer">Uber</a>
              <a className="btn ghost" href="https://www.olacabs.com" target="_blank" rel="noreferrer">Ola</a>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ---------- COMPLAINTS ---------- */
export function Complaints({ list, setList }) {
  const blocks = Object.keys(wardens);
  const [block, setBlock] = useState(blocks[0]);
  const [type, setType] = useState("All");
  const [text, setText] = useState("");
  const w = wardens[block];

  const vote = (id) => setList(list.map((c) => (c.id === id ? { ...c, votes: c.votes + 1 } : c)));
  const add = (e) => {
    e.preventDefault();
    if (!text) return;
    setList([{ id: Date.now(), block, type: type === "All" ? "Other" : type, text, status: "Raised", priority: "Medium", votes: 1 }, ...list]);
    setText("");
  };

  const shown = list.filter((c) => c.block === block && (type === "All" || c.type === type));

  return (
    <div>
      <h2>🛠️ Complaint Tracker</h2>
      <div className="card">
        <label>1. Choose block</label>
        <select value={block} onChange={(e) => setBlock(e.target.value)}>
          {blocks.map((b) => <option key={b}>{b}</option>)}
        </select>
        <p><b>Warden:</b> {w.name}</p>
        <div className="row">
          <a className="btn" href={`mailto:${w.email}`}>📧 Email warden</a>
          <a className="btn ghost" href={`tel:${w.phone}`}>📞 Call warden</a>
        </div>
      </div>

      <div className="card">
        <label>2. Complaint type</label>
        <select value={type} onChange={(e) => setType(e.target.value)}>
          <option>All</option>
          {complaintTypes.map((t) => <option key={t}>{t}</option>)}
        </select>
        <form className="row" onSubmit={add}>
          <input placeholder="Describe the issue..." value={text} onChange={(e) => setText(e.target.value)} />
          <button>Raise</button>
        </form>
      </div>

      {shown.length === 0 && <p className="muted">No complaints here 🎉</p>}
      {shown.map((c) => (
        <div key={c.id} className="card">
          <b>{c.text}</b>
          <p className="muted small">{c.type} • Priority: {c.priority}</p>
          <span className={"badge s-" + c.status.replace(" ", "")}>{c.status}</span>
          <button className="ghost" onClick={() => vote(c.id)}>👍 {c.votes}</button>
        </div>
      ))}
    </div>
  );
}

/* ---------- STUDY ---------- */
export function Study() {
  const [items, setItems] = useState(m0);
  const [q, setQ] = useState("");
  const [dept, setDept] = useState("All");
  const [saved, setSaved] = useState([]);

  const vote = (id) => setItems(items.map((m) => (m.id === id ? { ...m, votes: m.votes + 1 } : m)));
  const toggle = (id) => setSaved(saved.includes(id) ? saved.filter((s) => s !== id) : [...saved, id]);

  const shown = items.filter(
    (m) => m.title.toLowerCase().includes(q.toLowerCase()) && (dept === "All" || m.dept === dept)
  );

  return (
    <div>
      <h2>📚 Study Material Hub</h2>
      <div className="row">
        <input placeholder="Search notes, papers..." value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={dept} onChange={(e) => setDept(e.target.value)}>
          <option>All</option><option>CSE</option><option>ECE</option>
        </select>
      </div>
      {shown.map((m) => (
        <div key={m.id} className="card">
          <b>{m.title}</b>
          <p className="muted small">{m.dept} • Sem {m.sem} • {m.subject} • {m.type}</p>
          <div className="row">
            <button className="ghost" onClick={() => alert("Preview (demo)")}>👁 Preview</button>
            <button className="ghost" onClick={() => vote(m.id)}>👍 {m.votes}</button>
            <button className="ghost" onClick={() => toggle(m.id)}>{saved.includes(m.id) ? "🔖 Saved" : "🔖 Bookmark"}</button>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ---------- MARKETPLACE ---------- */
export function Market() {
  const [q, setQ] = useState("");
  const [freeOnly, setFreeOnly] = useState(false);
  const [wish, setWish] = useState([]);

  const shown = l0.filter(
    (l) => l.title.toLowerCase().includes(q.toLowerCase()) && (!freeOnly || l.price === 0)
  );

  return (
    <div>
      <h2>🛒 Buy / Sell</h2>
      <div className="row">
        <input placeholder="Search items..." value={q} onChange={(e) => setQ(e.target.value)} />
        <button className={freeOnly ? "" : "ghost"} onClick={() => setFreeOnly(!freeOnly)}>🎁 Free only</button>
      </div>
      <div className="grid">
        {shown.map((l) => (
          <div key={l.id} className="card">
            <div className="big">📦</div>
            <b>{l.title}</b>
            <p className="price">{l.price === 0 ? "FREE" : "₹" + l.price}</p>
            <p className="muted small">{l.condition} • {l.block}<br />Seller: {l.seller}</p>
            <div className="row">
              <button onClick={() => alert("Chat opened with " + l.seller + " (demo)")}>Chat</button>
              <button className="ghost" onClick={() => setWish(wish.includes(l.id) ? wish.filter((w) => w !== l.id) : [...wish, l.id])}>
                {wish.includes(l.id) ? "❤️" : "🤍"}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- NAVIGATION ---------- */
export function MapNav() {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("All");
  const cats = ["All", ...new Set(locations.map((l) => l.category))];

  const shown = locations.filter(
    (l) => l.name.toLowerCase().includes(q.toLowerCase()) && (cat === "All" || l.category === cat)
  );

  return (
    <div>
      <h2>🗺️ Campus Navigation</h2>
      <input placeholder="Search a place..." value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="row wrap">
        {cats.map((c) => (
          <button key={c} className={cat === c ? "" : "ghost"} onClick={() => setCat(c)}>{c}</button>
        ))}
      </div>
      {shown.map((l) => (
        <div key={l.id} className="card">
          <b>{l.name}</b> <span className="badge">{l.category}</span>
          <p className="muted small">🕒 {l.timing} • 📞 {l.contact}</p>
          <a className="btn" target="_blank" rel="noreferrer" href={`https://www.google.com/maps?q=${l.lat},${l.lng}`}>
            Get directions
          </a>
        </div>
      ))}
    </div>
  );
}

/* ---------- CHAT ---------- */
export function Chat({ user }) {
  const [msgs, setMsgs] = useState(chatSeed);
  const [text, setText] = useState("");

  const send = (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    setMsgs((m) => [...m, { id: Date.now(), user, text }]);
    setText("");
    setTimeout(() => {
      setMsgs((m) => [...m, { id: Date.now() + 1, user: "Priya", text: "Nice! 👍" }]);
    }, 1000);
  };

  return (
    <div>
      <h2>💬 General Chat</h2>
      <div className="card chatbox">
        {msgs.map((m) => (
          <div key={m.id} className={"msg " + (m.user === user ? "me" : "")}>
            <small>{m.user}</small>
            <div>{m.text}</div>
          </div>
        ))}
      </div>
      <form className="row" onSubmit={send}>
        <input placeholder="Type a message..." value={text} onChange={(e) => setText(e.target.value)} />
        <button>Send</button>
      </form>
    </div>
  );
}
