import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { radioHead } from "@/lib/radio";
import { useRadio } from "@/components/radio-context";
import { generateEpisode } from "@/lib/generation.functions";
import { createLimits, createPrivacyChoices, createStations } from "@/lib/generation";
import { Sparkles, ShieldCheck, AudioLines } from "lucide-react";
export const Route = createFileRoute("/_authenticated/create")({
  head: () => radioHead("Create an episode"),
  component: Create,
});
function Create() {
  const r = useRadio();
  const [title, setTitle] = useState("");
  const [script, setScript] = useState("");
  const [stationId, setStationId] = useState<ReturnType<typeof createStations>[number]["id"]>("curiosity");
  const [privacy, setPrivacy] = useState<"general" | "personal" | "confidential">("personal");
  const generate = useServerFn(generateEpisode);
  const mutation = useMutation({ mutationFn: generate, onSuccess: () => r.refresh() });
  return (
    <main className="page-content">
      <div className="page-heading">
        <div className="eyebrow">YOUR NEXT ORIGINAL</div>
        <h1>Make something worth listening to.</h1>
        <p>Finalize a script. Your home PC turns it into a private radio episode.</p>
      </div>
      {r.user ? (
        <form
          className="create-panel"
          onSubmit={(e) => {
            e.preventDefault();
            mutation.mutate({ data: { title, script, stationId, privacy } });
          }}
        >
          <div className="create-grid">
            <label>
              Episode title
              <input
                required
                maxLength={createLimits.title.max}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="An idea for my next walk"
              />
            </label>
            <label>
              Station
              <select
                value={stationId}
                onChange={(e) =>
                  setStationId(createStations().find((s) => s.id === e.target.value)?.id ?? "curiosity")
                }
              >
                {createStations().map((s) => (
                  <option value={s.id} key={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label>
            Your script
            <textarea
              required
              minLength={createLimits.script.min}
              maxLength={createLimits.script.max}
              rows={9}
              value={script}
              onChange={(e) => setScript(e.target.value)}
              placeholder="What would you like your radio host to say?"
            />
          </label>
          <div className="script-count">{script.length} / 1,800 characters</div>
          <label>
            Privacy
            <select value={privacy} onChange={(e) => setPrivacy(e.target.value as typeof privacy)}>
              {createPrivacyChoices.map((c) => (
                <option value={c.value} key={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <div className="notice-panel">
            <ShieldCheck size={18} />
            <p>
              Your home PC narrates this script with Kokoro, voice af_heart. Scripts and MP3s stay
              private. No cloud narration or cloud fallback is used.
            </p>
          </div>
          <button className="button-primary" disabled={mutation.isPending}>
            <Sparkles size={16} />
            {mutation.isPending ? "Saving your script…" : "Send to home PC"}
          </button>
          {mutation.isPending && (
            <p className="generation-status" role="status">
              Saving your final script and queuing it for your home PC.
            </p>
          )}
          {mutation.data && (
            <div className="generation-result" role="status">
              <AudioLines size={20} />
              <p>{mutation.data.message}</p>
              {mutation.data.ok && (
                <Link to="/library" className="button-secondary">
                  Open library
                </Link>
              )}
            </div>
          )}
          {mutation.error && (
            <p role="alert">
              Your episode could not be started. Your script is still here; please try again later.
            </p>
          )}
        </form>
      ) : (
        <div className="empty-state">
          <AudioLines size={35} />
          <h2>Your original programming starts here</h2>
          <p>Sign in to create audio and keep it safely in your private library.</p>
          <Link to="/auth" className="button-primary">
            Sign in to create audio
          </Link>
        </div>
      )}
    </main>
  );
}
