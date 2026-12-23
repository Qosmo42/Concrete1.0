import {
  Activity,
  Database,
  LogOut,
  Settings,
  ShieldCheck,
  Mail,
} from "lucide-react";
import { NavLink, Link, useLocation } from "react-router-dom";
import { ReactNode, useEffect } from "react";
import { logout, useData, base } from "../api/client";
import { useAuth } from "../context/AuthContext";
import type { Ses } from "../types";
export function Brand() {
  return (
    <div className="brand">
      <ShieldCheck size={33} />
      DataGuard <b>AI</b>
    </div>
  );
}
export default function Layout({ children }: { children: ReactNode }) {
  const { user } = useAuth(),
    loc = useLocation(),
    { data, error, refresh } = useData<Ses>(
      "ses/status?view=" + encodeURIComponent(loc.pathname),
    );
  useEffect(() => {
    window.addEventListener("seschange", refresh);
    return () => window.removeEventListener("seschange", refresh);
  }, [refresh]);
  const ok =
    data?.sender_status === "Success" &&
    data.user_email_status === "Success" &&
    data.sending_enabled;
  return (
    <div className="shell">
      <aside>
        <Brand />
        <nav>
          <NavLink to="/">
            <Activity />
            Overview
          </NavLink>
          <NavLink to="/datasets">
            <Database />
            Datasets
          </NavLink>
          <NavLink to="/settings">
            <Settings />
            Settings
          </NavLink>
        </nav>
        <div className="account">
          <small>Signed in as</small>
          <p>{user?.display_name}</p>
          <button className="ghost" onClick={logout}>
            <LogOut />
            Log out
          </button>
        </div>
      </aside>
      <main>
        <header>
          <span className="tag">
            {base ? "Mumbai · ap-south-1" : "Local simulation"}
          </span>
          <Link className={ok ? "lime" : "yellow"} to="/settings">
            <Mail /> SES{" "}
            {error
              ? "unavailable"
              : !data
                ? "checking"
                : ok
                  ? "ready"
                  : "setup"}
          </Link>
          <button
            aria-label="Log out"
            className="ghost mobile"
            onClick={logout}
          >
            <LogOut />
          </button>
        </header>
        <div className="content">{children}</div>
      </main>
    </div>
  );
}
