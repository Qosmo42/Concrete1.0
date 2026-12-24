import { Link, getRouteApi } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { retrieveRippleRecall } from "@/lib/ripple-recall.functions";
import { recallText } from "@/lib/ripple-recall";
import { useRadio } from "./radio-context";

const route = getRouteApi("/_authenticated/integrations");
export function RippleRecallPanel() {
  const search = route.useSearch();
  const r = useRadio();
  const read = useServerFn(retrieveRippleRecall);
  const kind = search.rrKind === "due" ? "due" : "decks";
  const request = { kind, ...(search.rrDeck ? { deckId: search.rrDeck } : {}), ...(search.rrCursor ? { cursor: search.rrCursor } : {}) } as const;
  const result = useQuery({ queryKey: ["ripple-recall", r.user?.id, request], enabled: !!r.user, queryFn: () => read({ data: request }), retry: false });
  const data = result.data;
  return <section className="source-draft-section" aria-label="Ripple Recall retrieval">
    <div className="section-heading"><div><h2>Ripple Recall</h2><p>Browse subscribed decks and due content. Reading here never grades reviews or changes your schedule.</p></div><span className="connection-status">Linked · owner only</span></div>
    <div className="library-tabs">
      <Link to="/integrations" search={prev => ({ ...prev, rrKind: "decks", rrDeck: undefined, rrCursor: undefined })} className={kind === "decks" ? "active" : ""}>Subscribed decks</Link>
      <Link to="/integrations" search={prev => ({ ...prev, rrKind: "due", rrDeck: undefined, rrCursor: undefined })} className={kind === "due" ? "active" : ""}>All due content</Link>
    </div>
    <button className="button-secondary" disabled={result.isFetching} onClick={() => void result.refetch()}>Refresh Ripple Recall</button>
    {result.isFetching && <p role="status">Reading Ripple Recall…</p>}
    {result.isError && <p role="alert">{result.error.message}</p>}
    {data?.kind === "decks" && <div className="source-draft-list">
      {!data.page.decks.length && <p>No subscribed decks returned.</p>}
      {data.page.decks.map(deck => <article className="integration-card" key={deck.id}>
        <h3>{deck.name}</h3><p>{recallText(deck.description) || "No description provided."}</p><p>{deck.due_count} due · {deck.deck_type}</p>
        <Link className="button-secondary" to="/integrations" search={prev => ({ ...prev, rrKind: "due", rrDeck: deck.id, rrCursor: undefined })}>Read due content for {deck.name}</Link>
      </article>)}
    </div>}
    {data?.kind === "due" && <div className="source-draft-list">
      {search.rrDeck && <p>Showing due content for the selected deck.</p>}
      {!data.page.items.length && <p>No due content returned.</p>}
      {data.page.items.map(item => <article className="integration-card" key={`${item.kind}:${item.id}:${item.cloze_ord}`}>
        <h3>{recallText(item.title) || item.deck_name}</h3><p>{item.deck_name} · {item.kind.replaceAll("_", " ")}</p>
        {item.context && <p>{recallText(item.context)}</p>}
        <h4>Prompt</h4><p className="mickeynotes-content">{recallText(item.prompt) || "No prompt provided."}</p>
        <details><summary>Show answer</summary><p className="mickeynotes-content">{recallText(item.answer) || "No answer provided."}</p></details>
      </article>)}
    </div>}
    {data?.page.next_cursor && data.page.next_cursor !== search.rrCursor && <Link className="button-secondary" to="/integrations" search={prev => ({ ...prev, rrKind: kind, rrCursor: data.page.next_cursor ?? undefined })}>Next Ripple Recall page</Link>}
    {search.rrCursor && <Link className="button-secondary" to="/integrations" search={prev => ({ ...prev, rrCursor: undefined })}>First Ripple Recall page</Link>}
    <p>Read-only: no audio is generated and items remain due until you review them in Ripple Recall.</p>
  </section>;
}