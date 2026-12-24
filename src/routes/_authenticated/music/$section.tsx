import { musicSearchState } from "@/lib/music";
import { createFileRoute, Link, notFound, type ErrorComponentProps } from "@tanstack/react-router";
import { MusicScreen } from "@/components/music-screen";
import { musicOptions } from "@/lib/music.query";
import { musicSections } from "@/lib/music";
import { radioHead } from "@/lib/radio";
export const Route = createFileRoute("/_authenticated/music/$section")({
  validateSearch: musicSearchState,
  loaderDeps: ({ search }) => ({
    q: search.q ?? "",
    page: Math.max(1, Math.floor(search.page ?? 1)),
    mix: search.mix ?? "",
  }),
  loader: ({ context, deps, params }) => {
    if (!musicSections.some(([id]) => id === params.section)) throw notFound();
    return context.queryClient.ensureQueryData(
      musicOptions({
        q: deps.q,
        page: deps.page,
        filter: ["favorites", "excluded", "discovery"].includes(params.section)
          ? params.section
          : "all",
        ...(deps.mix ? { mix: deps.mix } : {}),
      }),
    );
  },
  errorComponent: ({ error }: ErrorComponentProps) => (
    <div className="music-panel">
      <h2>This music page could not be loaded</h2>
      <p role="alert">{error instanceof Error ? error.message : "Please try again."}</p>
      <Link to="/music">Return to Music</Link>
    </div>
  ),
  notFoundComponent: () => <p>Music section not found.</p>,
  component: MusicSection,
  head: ({ params }) =>
    radioHead(`${musicSections.find(([id]) => id === params.section)?.[1] ?? "Music"} · Music`),
});
function MusicSection() {
  const { section } = Route.useParams();
  const search = Route.useSearch();
  return (
    <MusicScreen
      section={section}
      q={search.q ?? ""}
      page={Math.max(1, Math.floor(search.page ?? 1))}
      mix={search.mix ?? ""}
    />
  );
}
