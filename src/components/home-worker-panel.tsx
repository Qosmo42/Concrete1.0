import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Monitor, KeyRound, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { createWorkerToken, revokeWorkerToken, saveWorkerSettings } from "@/lib/worker.functions";
import { workerPreloadChoices, workerStatusText } from "@/lib/worker-settings";
import { useRadio } from "./radio-context";

export function HomeWorkerPanel() {
  const r = useRadio();
  const qc = useQueryClient();
  const [shownToken, setShownToken] = useState<string | null>(null);
  const create = useServerFn(createWorkerToken), revoke = useServerFn(revokeWorkerToken), savePreference = useServerFn(saveWorkerSettings);
  const status = useQuery({
    queryKey: ["home-worker", r.user?.id], enabled: !!r.user, refetchInterval: 15000,
    queryFn: async () => {
      const [token, profile] = await Promise.all([
        supabase.from("worker_tokens").select("id,created_at,last_seen_at,model,app_version").is("revoked_at", null).maybeSingle(),
        supabase.from("profiles").select("worker_preload_count,worker_paused").eq("id", r.user!.id).single(),
      ]);
      if (token.error || profile.error) throw new Error("Home worker settings could not be loaded.");
      return { token: token.data, profile: profile.data };
    },
  });
  const created = useMutation({ mutationFn: create, retry: false,
    onSuccess: (d) => { setShownToken(d.token); created.reset(); void qc.invalidateQueries({ queryKey: ["home-worker"] }); },
    onError: () => toast.error("Your token could not be created. No token was shown."),
  });
  const revoked = useMutation({ mutationFn: revoke,
    onSuccess: () => { setShownToken(null); void qc.invalidateQueries({ queryKey: ["home-worker"] }); r.refresh(); toast.success("Worker token revoked."); },
    onError: () => toast.error("Your worker token could not be revoked."),
  });
  const preference = useMutation({
    mutationFn: async (value: { worker_preload_count?: number; worker_paused?: boolean }) => {
      if (!r.user) throw new Error("Sign in first.");
      await savePreference({ data: value });
    },
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["home-worker"] }); r.refresh(); },
    onError: () => toast.error("Your worker preference could not be saved."),
  });
  return (
    <section className="settings-panel home-worker-panel">
      <h2><Monitor size={20} /> Home worker</h2>
      <p>Relay Worker on your home PC makes MP3s using Kokoro · af_heart · 64 kbps. Cloud narration is off.</p>
      {!r.user ? <p>Sign in to create a private worker token.</p> : <>
        {status.isPending && <p role="status">Loading home worker…</p>}
        {status.isError && <p role="alert">Home worker settings could not be loaded.</p>}
        {status.data && <>
          <div className="worker-connection">
            <ShieldCheck size={18} />
            {(() => { const text = workerStatusText(!!status.data.token, status.data.token?.last_seen_at ? new Date(status.data.token.last_seen_at).toLocaleString() : null);
              return <div><strong>{text.title}</strong><p>{text.detail}</p></div>; })()}
          </div>
          <div className="worker-actions">
            <button className="button-primary" disabled={created.isPending || revoked.isPending} onClick={() => { setShownToken(null); created.mutate({}); }}>
              <KeyRound size={16} /> {created.isPending ? "Creating token…" : status.data.token ? "Replace worker token" : "Create worker token"}
            </button>
            {status.data.token && <button className="button-secondary" disabled={revoked.isPending || created.isPending} onClick={() => revoked.mutate({})}>Revoke</button>}
          </div>
          {shownToken && <div className="worker-token-once">
            <p>Copy this token into Relay Worker now. It will not be shown again; only its hash is saved.</p>
            <label>Worker token<input readOnly value={shownToken} autoComplete="off" onFocus={e => e.target.select()} /></label>
            <button className="button-secondary" onClick={() => setShownToken(null)}>I've saved my token</button>
          </div>}
          <div className="setting-row">
            <div><strong>Upcoming episodes to preload</strong><p>Final scripts in the next queue slots, after the current episode.</p></div>
            <select aria-label="Upcoming episodes to preload" value={status.data.profile.worker_preload_count} disabled={preference.isPending} onChange={e => preference.mutate({ worker_preload_count: Number(e.target.value) })}>
              {workerPreloadChoices.map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <div className="setting-row">
            <div><strong>New worker claims</strong><p>Pausing stops new claims; existing audio jobs can finish.</p></div>
            <button className="button-secondary" disabled={preference.isPending} onClick={() => preference.mutate({ worker_paused: !status.data.profile.worker_paused })}>
              {status.data.profile.worker_paused ? "Resume worker" : "Pause worker"}
            </button>
          </div>
        </>}
      </>}
    </section>
  );
}