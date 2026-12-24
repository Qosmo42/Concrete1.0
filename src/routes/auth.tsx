import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { lovable } from "@/integrations/lovable";
import { supabase } from "@/integrations/supabase/client";
import { useRadio } from "@/components/radio-context";
import { radioHead } from "@/lib/radio";
import { resolveRadioOwner } from "@/lib/radio-access";
import { AudioLines, ShieldCheck } from "lucide-react";
export const Route = createFileRoute("/auth")({
  validateSearch: (s: Record<string, unknown>): { redirect?: "/link-device" } => s["redirect"] === "/link-device" ? { redirect: "/link-device" } : {},
  head: () => radioHead("Your private network"),
  component: Auth,
});
function Auth() {
  const navigate = useNavigate();
  const r = useRadio();
  const search = Route.useSearch();
  useEffect(() => { if (r.user && search.redirect) void navigate({ to: "/link-device", replace: true }); }, [r.user, search.redirect, navigate]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function social() {
    setMessage(""); setBusy(true);
    try {
      await supabase.auth.signOut();
      const result = await lovable.auth.signInWithOAuth("google", {
        redirect_uri: search.redirect ? `${window.location.origin}/auth?redirect=%2Flink-device` : window.location.origin,
        extraParams: { prompt: "select_account", login_hint: "mickmel@gmail.com" },
      });
      if (result.error) { setMessage(result.error.message); return; }
      if (result.redirected) return;
      if (await resolveRadioOwner()) await navigate({ to: search.redirect ?? "/listen" });
      else setMessage("This Google account does not have access to MickeyRadio. Choose your authorized account.");
    } catch { setMessage("Sign-in could not be completed. Please try again."); }
    finally { setBusy(false); }
  }
  return (
    <main className="page-content auth-page">
      <section className="auth-card">
        <div className="auth-emblem"><AudioLines size={30} /></div>
        <div className="eyebrow">MICKEYRADIO · PRIVATE LISTENING</div>
        <h1>{r.user ? "You’re signed in" : "Your frequency. Just for you."}</h1>
        <p>This is a private personal radio network. Sign in with your authorized Google account to listen.</p>
        {r.user ? <button className="button-primary" onClick={() => navigate({ to: "/listen" })}>Back to listening</button> :
          <button className="social-button google-button" disabled={busy || !r.ready} onClick={social}>
            <GoogleMark />Continue with Google
          </button>}
        {message && <p className="auth-message" role="status">{message}</p>}
        <div className="auth-privacy"><ShieldCheck size={14} />Your personal listening stays personal.</div>
      </section>
    </main>
  );
}
function GoogleMark() {
  return (
    <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}
