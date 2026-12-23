import { useState } from "react";
import { officials } from "./data";

export default function Login({ onLogin }) {
  const [mode, setMode] = useState("student");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [officeId, setOfficeId] = useState(officials[0].id);
  const [error, setError] = useState("");

  const submit = (e) => {
    e.preventDefault();
    if (!name.trim() || !password.trim()) {
      setError("Please enter your name and password");
      return;
    }
    if (mode === "student") {
      onLogin({ role: "student", name: name.trim() });
    } else {
      const o = officials.find((x) => x.id === officeId);
      onLogin({ role: "official", name: name.trim(), title: o.title, block: o.block });
    }
  };

  return (
    <div className="login-wrap">
      <form className="card login-card" onSubmit={submit}>
        <h1>🎓 Campus Hub</h1>

        <div className="tabs">
          <button type="button" className={mode === "student" ? "" : "ghost"} onClick={() => setMode("student")}>
            Student
          </button>
          <button type="button" className={mode === "official" ? "" : "ghost"} onClick={() => setMode("official")}>
            Official
          </button>
        </div>

        <p className="muted">{mode === "student" ? "Student login" : "Warden / Official login"}</p>

        {mode === "official" && (
          <select value={officeId} onChange={(e) => setOfficeId(e.target.value)}>
            {officials.map((o) => (
              <option key={o.id} value={o.id}>{o.title}</option>
            ))}
          </select>
        )}

        <input placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} />
        <input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && <p className="error">{error}</p>}
        <button type="submit">Login</button>
        <p className="muted small">Demo: any name and password works</p>
      </form>
    </div>
  );
}
