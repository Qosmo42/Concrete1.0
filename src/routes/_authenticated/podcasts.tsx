import { createFileRoute, Link, type ErrorComponentProps } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Headphones, RefreshCw, Plus, Archive, ListMusic, Rss, Trash2, Play, Undo2, X } from "lucide-react";
import { addPodcastFeed, listPodcastFeeds, listPodcastInbox, refreshPodcastFeed, removePodcastFeed, curatePodcastEpisode } from "@/lib/podcast-player.functions";
import { radioHead, timeLabel, stationFor } from "@/lib/radio";
import { useRadio } from "@/components/radio-context";
import { curatedQueue } from "@/lib/podcast-player";
import { refreshFeedsWithProgress, type FeedRefreshProgress } from "@/lib/podcast-refresh-progress";
import { importWithBrowserFallback } from "@/lib/podcast-reader";
const feedOptions = () => queryOptions({ queryKey: ["podcast-feeds"], queryFn: () => listPodcastFeeds() });
const inboxOptions = (state: "new" | "queued" | "archived", page: number) => queryOptions({ queryKey: ["podcast-inbox", state, page], queryFn: () => listPodcastInbox({ data: { state, page } }) });
export const Route = createFileRoute("/_authenticated/podcasts")({
  validateSearch: (s): { view?: string; page?: number } => ({ view: typeof s["view"] === "string" ? s["view"] : "new", page: typeof s["page"] === "number" && Number.isFinite(s["page"]) ? s["page"] : 0 }),
  loaderDeps: ({ search }) => ({ state: search.view === "queued" ? "queued" as const : search.view === "archived" ? "archived" as const : "new" as const, page: Math.max(0, Math.min(10000, Math.floor(search.page ?? 0))) }),
  loader: async ({ context, deps }) => { await Promise.all([context.queryClient.ensureQueryData(feedOptions()), context.queryClient.ensureQueryData(inboxOptions(deps.state, deps.page))]); },
  head: () => radioHead("Podcast inbox"),
  errorComponent: ({ error }: ErrorComponentProps) => <main className="page-content"><h1>Your podcast inbox could not be loaded</h1><p role="alert">{error instanceof Error ? error.message : "Please try again."}</p><Link to="/podcasts" search={{ view: "new", page: 0 }} className="button-primary">Try inbox again</Link></main>,
  notFoundComponent: () => <main className="page-content">Podcast inbox not found.</main>,
  component: Podcasts,
});
function Podcasts() {
  const r = useRadio(), qc = useQueryClient(); const { state, page } = Route.useLoaderDeps();
  const feeds = useSuspenseQuery(feedOptions()).data, inbox = useSuspenseQuery(inboxOptions(state, page)).data;
  const [url, setUrl] = useState(""); const [status, setStatus] = useState("");
  const [showSubscribe, setShowSubscribe] = useState(false);
  const [progress, setProgress] = useState<FeedRefreshProgress | null>(null);
  const add = useServerFn(addPodcastFeed), refresh = useServerFn(refreshPodcastFeed), remove = useServerFn(removePodcastFeed), curate = useServerFn(curatePodcastEpisode);
  function invalidate() { void qc.invalidateQueries({ queryKey: ["podcast-feeds"] }); void qc.invalidateQueries({ queryKey: ["podcast-inbox"] }); r.refresh(); }
  const addMutation = useMutation({ mutationFn: (input: { data: { url: string; readerResponse?: string } }) => importWithBrowserFallback(input.data, data => add({ data })), retry: false, onSuccess: result => { setUrl(""); setShowSubscribe(false); setStatus(result.message); invalidate(); } });
  const refreshWithFallback = (data: { id: string; readerResponse?: string }) => importWithBrowserFallback(data, input => refresh({ data: input }));
  const refreshMutation = useMutation({ mutationFn: async (input: { data: { id: string } }) => {
    const feed = feeds.find(f => f.id === input.data.id);
    setStatus("");
    return refreshFeedsWithProgress(feed ? [feed] : [], id => refreshWithFallback({ id }), setProgress);
  }, retry: false, onSuccess: result => { setStatus(refreshSummary(result)); invalidate(); } });
  const removeMutation = useMutation({ mutationFn: remove, retry: false, onSuccess: result => { setStatus(result.message); invalidate(); } });
  const allMutation = useMutation({ mutationFn: async () => {
    setStatus("");
    return refreshFeedsWithProgress(feeds, id => refreshWithFallback({ id }), setProgress);
  }, retry: false, onSuccess: result => { setStatus(refreshSummary(result)); invalidate(); } });
  const curateMutation = useMutation({ mutationFn: curate, retry: false, onSuccess: result => {
    const episode = inbox.episodes.find(e => e.id === result.id);
    if (episode) r.setQueue(curatedQueue(r.queue, episode, result.state));
    setStatus(result.state === "queued" ? "Added to your queue." : result.state === "archived" ? "Episode archived." : "Returned to your inbox."); invalidate();
  } });
  const busy = addMutation.isPending || refreshMutation.isPending || allMutation.isPending || removeMutation.isPending;
  const error = addMutation.error ?? refreshMutation.error ?? removeMutation.error ?? allMutation.error ?? curateMutation.error;
  return <main className="page-content">
    <div className="page-heading podcast-heading"><div><div className="eyebrow">YOUR SHOWS. YOUR CALL.</div><h1>Podcast inbox</h1><p>Listen to what matters. Leave the rest.</p></div><div className="podcast-heading-actions"><button className="button-secondary" aria-label="Add a podcast RSS feed" aria-expanded={showSubscribe} aria-controls="podcast-subscribe" onClick={() => setShowSubscribe(value => !value)}><Plus size={20} /></button><button className="button-secondary" disabled={busy || !feeds.length} onClick={() => allMutation.mutate()}><RefreshCw size={16} />{allMutation.isPending ? "Checking feeds…" : "Refresh all feeds"}</button></div></div>
    {showSubscribe && <section id="podcast-subscribe" className="feed-subscribe"><Rss size={24} /><form onSubmit={e => { e.preventDefault(); setStatus(""); addMutation.mutate({ data: { url } }); }}><label htmlFor="podcast-feed-url">Add a podcast RSS feed</label><div className="feed-input-row"><input id="podcast-feed-url" type="url" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://example.com/podcast/feed.xml" required /><button className="button-primary" disabled={busy}><Plus size={16} />{addMutation.isPending ? "Adding feed…" : "Subscribe"}</button></div><p>Start with the latest 10 episodes. Refresh checks the latest 10 available; nothing is queued automatically.</p><small>Public HTTPS feeds only. rss2json reads the feed address; don’t use password-protected or private feeds. Audio streams from the publisher and may include ads or tracking.</small></form><button className="button-secondary" aria-label="Close add podcast feed" onClick={() => setShowSubscribe(false)}><X size={18} /></button></section>}
    {progress && <section className="feed-refresh-progress" aria-label="Feed refresh progress" aria-busy={allMutation.isPending || refreshMutation.isPending}>
      <p role="status">{progress.current ? `Checking ${progress.completed + 1} of ${progress.total}: ${progress.current}…` : `${progress.completed} of ${progress.total} feeds checked · ${progress.added} new episodes`}</p>
      <progress aria-label="Feeds checked" value={progress.completed} max={progress.total || 1} />
      <ul>{progress.results.map(result => <li key={result.id} className={result.failed ? "refresh-failed" : ""}><span>{result.title}</span><span>{result.failed ? "Failed — try Refresh below" : result.added ? `${result.added} new episodes` : "Up to date"}</span></li>)}</ul>
    </section>}
    {status && <p className="notice-panel" role="status">{status}</p>}{error && <p className="notice-panel" role="alert">{error.message}</p>}
    <div className="library-tabs">{[{ id: "new", name: "New episodes" }, { id: "queued", name: "Queued" }, { id: "archived", name: "Archived" }].map(tab => <Link key={tab.id} to="/podcasts" search={{ view: tab.id, page: 0 }} className={state === tab.id ? "active" : ""}>{tab.name}{state === tab.id && <span className="inbox-count">{inbox.count}</span>}</Link>)}</div>
    {inbox.episodes.length ? <div className="podcast-inbox-list">{inbox.episodes.map(e => <article className="podcast-inbox-row" key={e.id}><img src={e.artwork ?? stationFor(e.stationId).art} width={78} height={78} alt="" loading="lazy" /><div className="podcast-inbox-copy"><div className="eyebrow tone-teal">{e.publisher}</div><h2>{e.title}</h2><p>{e.description}</p><small>{e.publishedAt ? new Date(e.publishedAt).toLocaleDateString() : "Publication date unavailable"} · {e.duration ? timeLabel(e.duration) : "Duration available on playback"}</small></div><div className="podcast-inbox-actions"><button className="button-secondary" aria-label={`Play ${e.title}`} onClick={() => r.play(e)}><Play size={15} />Listen</button>{state !== "queued" && <button className="button-primary" disabled={curateMutation.isPending} aria-label={`Queue ${e.title}`} onClick={() => curateMutation.mutate({ data: { id: e.id, action: "queued" } })}><ListMusic size={15} />Queue</button>}{state !== "archived" ? <button className="button-secondary" disabled={curateMutation.isPending} aria-label={`Archive ${e.title}`} onClick={() => curateMutation.mutate({ data: { id: e.id, action: "archived" } })}><Archive size={15} />Archive</button> : <button className="button-secondary" disabled={curateMutation.isPending} aria-label={`Restore ${e.title} to inbox`} onClick={() => curateMutation.mutate({ data: { id: e.id, action: "new" } })}><Undo2 size={15} />Restore</button>}</div></article>)}</div> : <div className="empty-state"><Headphones size={32} /><h2>{state === "new" ? "Your inbox is clear" : state === "archived" ? "Nothing archived yet" : "No podcasts queued yet"}</h2><p>{state === "new" ? "Subscribe to a show or refresh your feeds, then queue or archive each episode." : "You’re in control of what stays and what plays."}</p></div>}
    <div className="inbox-pagination"><Link to="/podcasts" search={{ view: state, page: Math.max(0, page - 1) }} disabled={page === 0}>Previous</Link><span>Page {page + 1}</span><Link to="/podcasts" search={{ view: state, page: page + 1 }} disabled={(page + 1) * 30 >= inbox.count}>Next</Link></div>
    <section className="feed-management"><div className="section-heading"><h2>Your subscriptions</h2><span>{feeds.length} shows</span></div>{!feeds.length && <p>No subscriptions yet. Use + to add a public RSS feed.</p>}{feeds.map(feed => <article className="feed-row" key={feed.id}><SubscriptionCover artwork={feed.artwork} title={feed.title} /><div><h3>{feed.title}</h3><p>{feed.url}</p><small>{feed.last_refreshed_at ? `Last checked ${new Date(feed.last_refreshed_at).toLocaleString()}` : "Not refreshed yet"}</small></div><button className="button-secondary" aria-label={`Refresh ${feed.title}`} disabled={busy} onClick={() => refreshMutation.mutate({ data: { id: feed.id } })}><RefreshCw size={15} />Refresh</button><button className="button-secondary" aria-label={`Unsubscribe from ${feed.title}`} disabled={busy} onClick={() => { if (window.confirm(`Unsubscribe from ${feed.title}? Existing episodes and clips will be kept.`)) removeMutation.mutate({ data: { id: feed.id } }); }}><Trash2 size={15} /></button></article>)}</section>
  </main>;
}

function SubscriptionCover({ artwork, title }: { artwork: string | null; title: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  return <span className="feed-cover">
    {artwork && failed !== artwork
      ? <img src={artwork} width={56} height={56} alt={`${title} cover`} loading="lazy" onError={() => setFailed(artwork)} />
      : <Rss size={22} aria-label={`Cover unavailable for ${title}`} />}
  </span>;
}

function refreshSummary(progress: FeedRefreshProgress) {
  const failed = progress.results.filter(result => result.failed).length;
  return `${progress.added} new episodes added.${failed ? ` ${failed} feed${failed === 1 ? "" : "s"} could not refresh; retry individually below.` : " All feeds checked."}`;
}
