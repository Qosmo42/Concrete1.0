import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import { stations, radioHead } from "@/lib/radio";
export const Route = createFileRoute("/_authenticated/stations")({
  head: () => radioHead("Your stations"),
  component: Stations,
});
function Stations() {
  const nested = useRouterState({ select: (s) => s.location.pathname !== "/stations" });
  if (nested) return <Outlet />;
  return (
    <main className="page-content">
      <div className="page-heading">
        <div className="eyebrow">ON YOUR FREQUENCY</div>
        <h1>Your stations</h1>
        <p>Six different ways to make your listening time more worthwhile.</p>
      </div>
      <div className="station-grid station-page-grid">
        {stations.map((s) => (
          <Link
            to="/stations/$stationId"
            params={{ stationId: s.id }}
            className="station-card"
            key={s.id}
          >
            <div className="station-cover">
              <img src={s.art} width={512} height={512} alt="" />
              <div className="station-art-type">
                <span>MICKEYRADIO ORIGINAL</span>
                <strong>{s.name}</strong>
              </div>
              <ArrowUpRight className="station-arrow" />
            </div>
            <h3>{s.name}</h3>
            <p>{s.description}</p>
          </Link>
        ))}
      </div>
    </main>
  );
}
