import { useState } from "react";
import { useAuth } from "../context/AuthContext";
import { api, base } from "../api/client";
import { Brand } from "../components/Layout";
import Card, { Notice } from "../components/NeonCard";
export default function LoginPage() {
  const [signup, toggle] = useState(false),
    [error, msg] = useState(""),
    [busy, set] = useState(false),
    { login } = useAuth();
  return (
    <div className="portal">
      <div>
        <Brand />
        <div className="kicker">Data quality monitor</div>
        <h1>
          Know which rows
          <br />
          <em>need attention.</em>
        </h1>
        <p>
          Check files against versioned rules, review unusual patterns and
          separate records for investigation.
        </p>
        <div className="spectrum" aria-hidden>
          {Array.from({ length: 55 }, (_, i) => (
            <i
              key={i}
              style={{
                height:
                  25 +
                  50 * Math.abs(Math.sin(i * 0.23)) +
                  22 * Math.cos(i * 0.45) +
                  "%",
              }}
            />
          ))}
        </div>
        <small>
          {base
            ? "Mumbai · ap-south-1"
            : "Local simulation · email stays on this computer"}
        </small>
      </div>
      <Card>
        <h2>{signup ? "Create account" : "Sign in"}</h2>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            set(true);
            msg("");
            const data = Object.fromEntries(new FormData(e.currentTarget));
            try {
              login(
                await api(
                  "auth/" + (signup ? "signup" : "login"),
                  "POST",
                  data,
                ),
              );
            } catch (x: any) {
              msg(x.message);
            } finally {
              set(false);
            }
          }}
        >
          {signup && (
            <label>
              Display name
              <input name="display_name" required autoComplete="name" />
            </label>
          )}
          <label>
            Email
            <input name="email" type="email" required autoComplete="email" />
          </label>
          <label>
            Password
            <input
              type="password"
              name="password"
              minLength={10}
              placeholder="At least 10 characters"
              required
              autoComplete={signup ? "new-password" : "current-password"}
            />
          </label>
          <Notice text={error} />
          <button disabled={busy}>
            {busy ? "Checking…" : signup ? "Create account" : "Sign in"}
          </button>
        </form>
        <button
          className="link"
          onClick={() => {
            toggle(!signup);
            msg("");
          }}
        >
          {signup ? "Back to sign in" : "Register"}
        </button>
      </Card>
    </div>
  );
}
