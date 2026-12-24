import { createFileRoute, notFound, Link } from "@tanstack/react-router";
import { stations, radioHead, stationFor } from "@/lib/radio";
import { useRadio } from "@/components/radio-context";
import { EpisodeCard } from "@/components/episode-card";
import { ChapterWalkPanel } from "@/components/chapter-walk-panel";
import { StationProgramPanel } from "@/components/station-program-panel";
import { Play, Plug, ArrowRight } from "lucide-react";
export const Route = createFileRoute("/_authenticated/stations/$stationId")({
  validateSearch: (search): { cwBook?: string | undefined; cwChapter?: string | undefined; cwMode?: string | undefined } => ({
    ...(typeof search["cwBook"] === "string" ? { cwBook: search["cwBook"] } : {}),
    ...(typeof search["cwChapter"] === "string" ? { cwChapter: search["cwChapter"] } : {}),
    ...(typeof search["cwMode"] === "string" ? { cwMode: search["cwMode"] } : {}),
  }),
  beforeLoad: ({ params }) => {
    if (!stations.some((s) => s.id === params.stationId)) throw notFound();
  },
  head: ({ params }) => radioHead(stationFor(params.stationId).name),
  component: StationPage,
});
function StationPage() {
  const { stationId } = Route.useParams();
  const s = stationFor(stationId);
  const r = useRadio();
  const episodes = r.episodes.filter((e) => e.stationId === stationId && !e.publisher);
  return (
    <main className="page-content">
      <div className="station-detail">
        <img src={s.art} width={240} height={240} alt="" fetchPriority="high" />
        <div>
          <div className={`eyebrow tone-${s.accent}`}>
            MICKEYRADIO ORIGINAL · STATION {s.id.toUpperCase()}
          </div>
          <h1>{s.name}</h1>
          <p>{s.description}</p>
          {episodes[0] && (
            <button
              className="button-primary"
              onClick={() => {
                if (episodes[0]) r.play(episodes[0]);
              }}
            >
              <Play size={16} fill="currentColor" />
              Play station
            </button>
          )}
        </div>
      </div>
      {stationId === "chapter" && <ChapterWalkPanel />}
      {(stationId === "brain" || stationId === "curiosity" || stationId === "spanish" || stationId === "people" || stationId === "technology") && <StationProgramPanel station={stationId} />}
      <div className="section-heading">
        <h2>Episodes</h2>
        <span>{episodes.length} available</span>
      </div>
      {episodes.length ? (
        <div className="episode-grid">
          {episodes.map((e) => (
            <EpisodeCard episode={e} key={e.id} />
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <Plug size={30} />
          <h2>No saved episodes yet</h2>
          <p>
            {stationId === "chapter"
              ? "Choose a chapter above to play an existing recording or add it to your queue."
              : stationId === "people"
                ? "Prepare a meeting briefing from your calendar and personal context in Integrations."
                : "Prepare content from your sources in Integrations to add episodes to this station."}
          </p>
          <Link to="/integrations" className="button-primary">
            View integrations
            <ArrowRight size={16} />
          </Link>
        </div>
      )}
    </main>
  );
}
