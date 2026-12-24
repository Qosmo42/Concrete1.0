import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Plug, LockKeyhole, RefreshCw, Sparkles } from "lucide-react";
import { radioHead } from "@/lib/radio";
import { useRadio } from "@/components/radio-context";
import {
  pullContentSource,
  listSourceDrafts,
  narrateSourceDraft,
} from "@/lib/content-sources.functions";
import { pairTelegram, telegramInbox, sendRadioTelegram } from "@/lib/telegram.functions";
import { sourceNames, type ContentSource } from "@/lib/content-sources";
import type { Tables } from "@/integrations/supabase/types";
import { MickeyNotesPanel } from "@/components/mickeynotes-panel";
import { RippleRecallPanel } from "@/components/ripple-recall-panel";
export const Route = createFileRoute("/_authenticated/integrations")({
  validateSearch: (s): { mnKind?: string; mnQ?: string; mnId?: string; mnCursor?: string; rrKind?: string | undefined; rrDeck?: string | undefined; rrCursor?: string | undefined } => ({
    ...(typeof s["mnKind"] === "string" ? { mnKind: s["mnKind"] } : {}),
    ...(typeof s["mnQ"] === "string" ? { mnQ: s["mnQ"] } : {}),
    ...(typeof s["mnId"] === "string" ? { mnId: s["mnId"] } : {}),
    ...(typeof s["mnCursor"] === "string" ? { mnCursor: s["mnCursor"] } : {}),
    ...(typeof s["rrKind"] === "string" ? { rrKind: s["rrKind"] } : {}),
    ...(typeof s["rrDeck"] === "string" ? { rrDeck: s["rrDeck"] } : {}),
    ...(typeof s["rrCursor"] === "string" ? { rrCursor: s["rrCursor"] } : {}),
  }),
  head: () => radioHead("Integrations"),
  component: Integrations,
});
const sources: { id: ContentSource; description: string; stations: string }[] = [
  {
    id: "calendar",
    description: "Primary calendar events for the next 24 hours, in Eastern time.",
    stations: "Morning Brief · People Brief",
  },
  {
    id: "gmail",
    description: "Eight recent inbox subjects and senders. No email bodies are read.",
    stations: "Morning Brief · People Brief",
  },
  {
    id: "weather",
    description: "Marietta, Georgia forecast from the National Weather Service.",
    stations: "Morning Brief",
  },
  {
    id: "technology",
    description: "Five current Ars Technica headlines with original source links.",
    stations: "Technology Watch",
  },
];
function Integrations() {
  const r = useRadio();
  const qc = useQueryClient();
  const pull = useServerFn(pullContentSource);
  const list = useServerFn(listSourceDrafts);
  const drafts = useQuery({
    queryKey: ["source-drafts", r.user?.id],
    enabled: !!r.user,
    queryFn: () => list(),
  });
  const [selected, setSelected] = useState<Tables<"source_drafts"> | null>(null);
  const mutation = useMutation({
    mutationFn: pull,
    onSuccess: (result) => {
      if (result.ok) {
        setSelected(result.draft);
        qc.invalidateQueries({ queryKey: ["source-drafts"] });
      }
    },
  });
  return (
    <main className="page-content">
      <div className="page-heading">
        <div className="eyebrow">BRING YOUR WORLD TOGETHER</div>
        <h1>Your integrations</h1>
        <p>Pull real content, review a short script, then choose whether to narrate it.</p>
      </div>
      <div className="notice-panel">
        <LockKeyhole size={19} />
        <p>
          Personal sources are restricted to the verified owner of the connected Gmail account.
          Drafts stay private. Pulling content does not generate audio. Your home PC handles narration.
        </p>
      </div>
      {!r.user && (
        <p>
          <Link to="/auth" className="button-secondary">
            Sign in to pull your content
          </Link>
        </p>
      )}
      <div className="integration-grid">
        {sources.map((source) => (
          <article className="integration-card" key={source.id}>
            <div className="integration-title">
              <span className="integration-icon">
                <Plug size={20} />
              </span>
              <span className="connection-status">
                {source.id === "weather" || source.id === "technology"
                  ? "Public source"
                  : "Linked · owner only"}
              </span>
            </div>
            <h2>{sourceNames[source.id]}</h2>
            <p>{source.description}</p>
            <span className="integration-stations">{source.stations}</span>
            <button
              className="button-secondary"
              disabled={!r.user || mutation.isPending}
              onClick={() => mutation.mutate({ data: { source: source.id } })}
            >
              <RefreshCw size={15} />
              {mutation.isPending && mutation.variables?.data.source === source.id
                ? "Pulling content…"
                : `Pull ${sourceNames[source.id]}`}
            </button>
          </article>
        ))}
        {[
          {
            name: "Chapter Walk",
            text: "Browse your existing books, memory palaces, and chapters in Chapter Walk Radio. Play or queue recordings already made in Chapter Walk; nothing is generated automatically.",
            station: "Chapter Walk Radio",
          },
        ].map((source) => (
          <article className="integration-card" key={source.name}>
            <div className="integration-title">
              <span className="integration-icon">
                <Plug size={20} />
              </span>
              <span className="connection-status">Read-only library</span>
            </div>
            <h2>{source.name}</h2>
            <p>{source.text}</p>
            <span className="integration-stations">{source.station}</span>
            <Link to="/stations/$stationId" params={{ stationId: "chapter" }} className="button-secondary">Browse Chapter Walk</Link>
          </article>
        ))}
      </div>
      {mutation.data && <p role="status">{mutation.data.message}</p>}
      {mutation.error && <p role="alert">Content could not be pulled. Try again later.</p>}
      <MickeyNotesPanel onDraft={setSelected} />
      <RippleRecallPanel />
      <section className="source-draft-section">
        <h2>Your source drafts</h2>
        <p>
          Saved privately with retrieval time and source links. Audio is generated only when you
          choose.
        </p>
        {drafts.isError && <p role="alert">Your drafts could not be loaded.</p>}
        {drafts.data?.length === 0 && <p>No source drafts yet.</p>}
        <div className="source-draft-list">
          {drafts.data?.map((d) => (
            <button key={d.id} className="button-secondary" onClick={() => setSelected(d)}>
              {d.title} · {new Date(d.fetched_at).toLocaleDateString()}
            </button>
          ))}
        </div>
        {selected && r.user && <DraftEditor key={selected.id} draft={selected} />}
      </section>
      <TelegramPanel />
    </main>
  );
}
function DraftEditor({ draft }: { draft: Tables<"source_drafts"> }) {
  const r = useRadio();
  const [title, setTitle] = useState(draft.title);
  const [script, setScript] = useState(draft.script);
  const narrate = useServerFn(narrateSourceDraft);
  const mutation = useMutation({ mutationFn: narrate, onSuccess: () => r.refresh() });
  const links = Array.isArray(draft.source_links)
    ? draft.source_links.filter(
        (v): v is string => typeof v === "string" && v.startsWith("https://"),
      )
    : [];
  return (
    <form
      className="create-panel"
      onSubmit={(e) => {
        e.preventDefault();
        mutation.mutate({ data: { draftId: draft.id, title, script } });
      }}
    >
      <h3>Review your source script</h3>
      <p>
        Retrieved {new Date(draft.fetched_at).toLocaleString()}.{" "}
        {draft.privacy === "personal"
          ? "Personal"
          : "General"}
      </p>
      <label>
        Draft title
        <input required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} />
      </label>
      <label>
        Source script
        <textarea
          required
          minLength={20}
          maxLength={1800}
          rows={10}
          value={script}
          onChange={(e) => setScript(e.target.value)}
        />
      </label>
      <div className="script-count">{script.length} / 1,800 characters</div>
      {links.map((link, index) => (
        <a key={link} href={link} target="_blank" rel="noreferrer">
          Source {index + 1}
        </a>
      ))}
      <p>Your home PC uses Kokoro to narrate this final script. No cloud narration is used.</p>
      <button className="button-primary" disabled={mutation.isPending}>
        <Sparkles size={16} />
        {mutation.isPending ? "Saving your source script…" : "Send this draft to home PC"}
      </button>
      {mutation.data && <p role="status">{mutation.data.message}</p>}
      {mutation.error && (
        <p role="alert">Narration could not be started; your script is still here.</p>
      )}
    </form>
  );
}
function TelegramPanel() {
  const r = useRadio();
  const qc = useQueryClient();
  const inboxFn = useServerFn(telegramInbox);
  const pair = useServerFn(pairTelegram);
  const send = useServerFn(sendRadioTelegram);
  const [text, setText] = useState("");
  const inbox = useQuery({
    queryKey: ["telegram-inbox", r.user?.id],
    enabled: !!r.user,
    queryFn: () => inboxFn(),
  });
  const pairing = useMutation({ mutationFn: pair });
  const sending = useMutation({ mutationFn: send, onSuccess: () => setText("") });
  return (
    <section className="source-draft-section">
      <h2>Telegram</h2>
      <div className="notice-panel">
        <Plug size={18} />
        <p>
          MickeyNotes keeps the shared bot’s webhook. Enable MickeyRadio in MickeyNotes → Assistant
          → Settings → MickeyRadio, then prepare a pairing command below and send it to that bot
          in your private chat. Only text messages are forwarded; voice messages and photos are not.
        </p>
      </div>
      {r.user && (
        <>
          <button
            className="button-secondary"
            disabled={pairing.isPending}
            onClick={() => pairing.mutate({})}
          >
            Prepare private chat pairing
          </button>
          {pairing.data && (
            <p role="status">
              Send <code>{pairing.data.command}</code> to your MickeyNotes bot within 10 minutes.
              Then choose Refresh Telegram inbox. Once paired, send a normal text message to the bot
              and refresh again to check delivery. Pairing commands are not handled by the MickeyNotes assistant.
            </p>
          )}
          {pairing.error && (
            <p role="alert">Only the verified source owner can prepare Telegram pairing.</p>
          )}
          <button
            className="button-secondary"
            onClick={() => qc.invalidateQueries({ queryKey: ["telegram-inbox"] })}
          >
            Refresh Telegram inbox
          </button>
          <p>
            {inbox.data?.paired
              ? "Your private Telegram chat is paired."
              : "No private Telegram chat paired yet."}
          </p>
          <form
            className="create-panel"
            onSubmit={(e) => {
              e.preventDefault();
              sending.mutate({ data: { text } });
            }}
          >
            <label>
              Telegram message
              <textarea
                required
                maxLength={4096}
                rows={3}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </label>
            <button className="button-primary" disabled={!inbox.data?.paired || sending.isPending}>
              Send to my paired chat
            </button>
          </form>
          {sending.data && <p role="status">{sending.data.message}</p>}
          {sending.error && <p role="alert">Telegram could not send this message.</p>}
          {inbox.data?.messages.map((m) => (
            <article className="integration-card" key={m.update_id}>
              <p>{m.text}</p>
              <small>{new Date(m.created_at).toLocaleString()}</small>
            </article>
          ))}
        </>
      )}
    </section>
  );
}
