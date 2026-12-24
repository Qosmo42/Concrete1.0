import { createFileRoute } from "@tanstack/react-router";
import { radioHead } from "@/lib/radio";
import { useRadio } from "@/components/radio-context";
import { EpisodeCard } from "@/components/episode-card";
export const Route = createFileRoute("/_authenticated/search")({
  validateSearch: (s): { q?: string } => ({ q: typeof s["q"] === "string" ? s["q"] : "" }),
  head: () => radioHead("Search"),
  component: Search,
});
function Search() {
  const { q = "" } = Route.useSearch();
  const r = useRadio();
  const result = r.episodes.filter((e) =>
    (e.title + " " + e.description).toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <main className="page-content">
      <div className="page-heading">
        <h1>Search your network</h1>
        <p>
          {q
            ? `Results for “${q}”`
            : "Enter a topic in the search box to find your next good listen."}
        </p>
      </div>
      <div className="episode-grid">
        {result.map((e) => (
          <EpisodeCard key={e.id} episode={e} />
        ))}
      </div>
      {!result.length && (
        <div className="empty-state">
          <h2>No matching episodes yet</h2>
          <p>Try another topic, or create an original episode to grow your library.</p>
        </div>
      )}
    </main>
  );
}
