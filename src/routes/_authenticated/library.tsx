import { createFileRoute, Link } from "@tanstack/react-router";
import { useRadio } from "@/components/radio-context";
import { EpisodeCard } from "@/components/episode-card";
import { radioHead } from "@/lib/radio";
export const Route = createFileRoute("/_authenticated/library")({
  validateSearch: (s): { view?: string } => ({
    view: typeof s["view"] === "string" ? s["view"] : "all",
  }),
  head: () => radioHead("Your library"),
  component: Library,
});
function Library() {
  const r = useRadio();
  const { view = "all" } = Route.useSearch();
  const episodes = r.episodes.filter((e) =>
    view === "saved"
      ? r.saved.includes(e.id)
      : view === "unfinished"
        ? (r.progress[e.id] ?? 0) > 0 && (r.progress[e.id] ?? 0) < e.duration * 0.95
        : true,
  );
  return (
    <main className="page-content">
      <div className="page-heading">
        <div className="eyebrow">IDEAS WORTH KEEPING</div>
        <h1>Your library</h1>
        <p>Your original programming and real podcasts, all in one place.</p>
      </div>
      <div className="library-tabs">
        {[
          { id: "all", name: "All episodes" },
          { id: "saved", name: "Saved for later" },
          { id: "unfinished", name: "Continue listening" },
        ].map((t) => (
          <Link
            key={t.id}
            to="/library"
            search={{ view: t.id }}
            className={view === t.id ? "active" : ""}
          >
            {t.name}
          </Link>
        ))}
      </div>
      {episodes.length ? (
        <div className="episode-grid">
          {episodes.map((e) => (
            <EpisodeCard episode={e} key={e.id} />
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <h2>{view === "saved" ? "Keep a good listen for later" : "Nothing here just yet"}</h2>
          <p>
            {view === "saved"
              ? "Use the bookmark on an episode to save it. Sign in to keep your collection across devices."
              : "Start an episode and return here to pick up where you left off."}
          </p>
        </div>
      )}
      <Link to="/podcasts" className="button-secondary library-podcast-link">
        Explore real podcasts ↗
      </Link>
      <div className="library-generation">
        <h2>Make your first original</h2>
        <p>Turn a short script into your own private radio episode.</p>
        <Link to="/create" className="button-secondary">
          Create audio
          <Arrow />
        </Link>
      </div>
    </main>
  );
}
function Arrow() {
  return <span>↗</span>;
}
