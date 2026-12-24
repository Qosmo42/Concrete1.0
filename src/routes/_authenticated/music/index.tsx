import { musicSearchState } from "@/lib/music";
import { createFileRoute, Link, type ErrorComponentProps } from "@tanstack/react-router";
import { MusicScreen } from "@/components/music-screen";
import { musicOptions } from "@/lib/music.query";
import { radioHead } from "@/lib/radio";
export const Route = createFileRoute("/_authenticated/music/")({
  validateSearch: musicSearchState,
  head: () => radioHead("My Supermix · Music"),
  loaderDeps: ({ search }) => ({
    q: search.q ?? "",
    page: Math.max(1, Math.floor(search.page ?? 1)),
    mix: search.mix ?? "",
  }),
  loader: ({ context, deps }) =>
    context.queryClient.ensureQueryData(
      musicOptions({ q: deps.q, page: deps.page, ...(deps.mix ? { mix: deps.mix } : {}) }),
    ),
  errorComponent: ({ error }: ErrorComponentProps) => (
    <div className="music-panel">
      <h2>Music could not be loaded</h2>
      <p role="alert">{error instanceof Error ? error.message : "Please try again."}</p>
      <Link to="/music">Return to Music</Link>
    </div>
  ),
  notFoundComponent: () => <p>Music not found.</p>,
  component: MusicHome,
});
function MusicHome() {
  const search = Route.useSearch();
  return (
    <MusicScreen
      section="home"
      q={search.q ?? ""}
      page={Math.max(1, Math.floor(search.page ?? 1))}
      mix={search.mix ?? ""}
    />
  );
}
