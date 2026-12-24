import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { musicSections, musicSearchState } from "@/lib/music";
export const Route = createFileRoute("/_authenticated/music")({
  validateSearch: musicSearchState,
  component: MusicLayout,
});
function MusicLayout() {
  const path = useRouterState({ select: (s) => s.location.pathname });
  return (
    <main className="page-content music-page">
      <div className="music-heading">
        <div>
          <span className="eyebrow">YOUR PERSONAL SOUNDTRACK</span>
          <h1>Music, with more you in it.</h1>
        </div>
        <span className="music-provider-credit">Playback by Spotify</span>
      </div>
      <nav className="music-tabs" aria-label="Music sections">
        {musicSections.map(([id, label]) => (
          <Link
            key={id}
            to={id === "home" ? "/music" : "/music/$section"}
            params={id === "home" ? {} : { section: id }}
            className={path === (id === "home" ? "/music" : `/music/${id}`) ? "active" : ""}
          >
            {label}
          </Link>
        ))}
      </nav>
      <Outlet />
    </main>
  );
}
