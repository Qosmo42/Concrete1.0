import { Link, getRouteApi } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { retrieveMickeyNotes, saveMickeyNotesDraft } from "@/lib/mickeynotes.functions";
import type { Tables } from "@/integrations/supabase/types";
import { useRadio } from "./radio-context";

const route = getRouteApi("/_authenticated/integrations");
export function MickeyNotesPanel({ onDraft }: { onDraft: (d: Tables<"source_drafts">) => void }) {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const kind: "notes" | "people" = search["mnKind"] === "people" ? "people" : "notes";
  const q = (search["mnQ"] ?? "").slice(0, 200);
  const cursor = search["mnCursor"];
  const id = search["mnId"];
  const [input, setInput] = useState(q);
  useEffect(() => { setInput(q); }, [q, kind]);
  const r = useRadio();
  const qc = useQueryClient();
  const read = useServerFn(retrieveMickeyNotes);
  const save = useServerFn(saveMickeyNotesDraft);
  const request = { kind, q, ...(cursor ? { cursor } : {}), ...(id ? { id } : {}) };
  const result = useQuery({ queryKey: ["mickeynotes", r.user?.id, request],
    enabled: !!r.user && (!!id || kind === "people" || q.length >= 2),
    queryFn: () => read({ data: request }), retry: false });
  const saving = useMutation({ mutationFn: save, onSuccess: d => { onDraft(d.draft); void qc.invalidateQueries({ queryKey: ["source-drafts"] }); } });
  const data = result.data;
  const nextCursor = data && (data.kind === "note" ? data.detail.next_cursor : data.kind === "notes" || data.kind === "people" ? data.page.next_cursor : null);
  return <section className="source-draft-section" aria-label="MickeyNotes retrieval">
    <div className="section-heading"><div><h2>MickeyNotes</h2><p>Read your notes and people. Nothing in MickeyNotes is changed.</p></div><span className="connection-status">Linked · owner only</span></div>
    <div className="library-tabs">
      <Link to="/integrations" search={{ mnKind: "notes" }} className={kind === "notes" ? "active" : ""}>Notes</Link>
      <Link to="/integrations" search={{ mnKind: "people" }} className={kind === "people" ? "active" : ""}>People</Link>
    </div>
    <form className="create-panel" onSubmit={e => { e.preventDefault(); saving.reset(); void navigate({ search: { mnKind: kind, mnQ: input.trim() } }); }}>
      <label>{kind === "notes" ? "Search notes" : "Search people"}<input aria-label={kind === "notes" ? "Search notes" : "Search people"} value={input} onChange={e => setInput(e.target.value)} maxLength={200} minLength={kind === "notes" ? 2 : 0} required={kind === "notes"} placeholder={kind === "notes" ? "Find a topic in your notes" : "Find someone by name"} /></label>
      <button className="button-secondary">{kind === "notes" ? "Search my notes" : "Search my people"}</button>
    </form>
    {result.isFetching && <p role="status">Reading MickeyNotes…</p>}
    {result.isError && <p role="alert">{result.error.message}</p>}
    {!id && kind === "notes" && q.length < 2 && <p>Enter at least two characters to search your notes.</p>}
    {data && (data.kind === "notes" || data.kind === "people") && <div className="source-draft-list">
      {data.page.items.length === 0 && <p>No matching results.</p>}
      {data.page.items.map(item => <article className="integration-card" key={item.id}>
        <h3>{"title" in item ? item.title : item.name}</h3>
        <p>{item.summary ?? ("snippet" in item ? item.snippet : null) ?? "No summary provided."}</p>
        <Link className="button-secondary" to="/integrations" search={{ mnKind: kind, mnQ: q, mnId: item.id }}> {"title" in item ? "Read note" : "Read person"}</Link>
      </article>)}
    </div>}
    {data && (data.kind === "note" || data.kind === "person") && <article className="create-panel">
      <Link className="button-secondary" to="/integrations" search={{ mnKind: kind, mnQ: q }}>Back to results</Link>
      <h3>{data.kind === "note" ? data.detail.note.title : data.detail.person.name}</h3>
      {data.kind === "note" ? <>
        <p>{data.detail.note.summary ?? "No summary provided."}</p>
        <div className="mickeynotes-content">{data.detail.blocks.map(b => <p key={b.id}>{b.text}</p>)}</div>
        {!data.detail.blocks.length && <p>No text blocks on this page.</p>}
      </> : <>
        <p>{[data.detail.person.company, data.detail.person.role].filter(Boolean).join(" · ") || "Company and role not provided."}</p>
        <p className="mickeynotes-content">{data.detail.person.summary ?? "No summary provided."}</p>
        <h4>Recent meetings</h4>
        {data.detail.recent_meetings.length ? data.detail.recent_meetings.map(m => <div key={m.id}><strong>{m.title}</strong><p>{m.date ?? "Date not provided"}</p><p>{m.summary ?? "No summary provided."}</p></div>) : <p>No recent meetings returned.</p>}
        <h4>Recent mentions</h4>
        {data.detail.recent_mentions.length ? data.detail.recent_mentions.map(m => <p key={m.id}>{m.title} · {m.type}</p>) : <p>No recent mentions returned.</p>}
      </>}
      <p>Save this viewed content as a personal draft. The draft keeps up to 1,800 characters; longer text is shortened. {data.kind === "note" && data.detail.next_cursor ? "This note has more pages; only this page is saved." : ""} No audio is generated.</p>
      <button className="button-primary" disabled={saving.isPending || !id} onClick={() => { if (id) saving.mutate({ data: { ...request, id } }); }}>{saving.isPending ? "Saving private draft…" : "Save as private draft"}</button>
    </article>}
    {nextCursor && nextCursor !== cursor && <Link className="button-secondary" to="/integrations" search={{ mnKind: kind, mnQ: q, ...(id ? { mnId: id } : {}), mnCursor: nextCursor }}> {id ? "Next note page" : "Next results"}</Link>}
    {cursor && <Link className="button-secondary" to="/integrations" search={{ mnKind: kind, mnQ: q, ...(id ? { mnId: id } : {}) }}>First page</Link>}
    {saving.data && <p role="status">Private draft saved. Review it below before sending it to your home PC.{saving.data.truncated ? " Content was shortened to 1,800 characters." : ""}{saving.data.partial ? " Only the viewed note page was saved." : ""}</p>}
    {saving.isError && <p role="alert">{saving.error.message}</p>}
  </section>;
}