import { createFileRoute } from "@tanstack/react-router";
const handle = async ({ request, params }: { request: Request; params: { id: string } }) =>
  (await import("@/lib/music-listener.server")).handleMusicListener(request, "stations/id", params.id);
export const Route = createFileRoute("/api/public/listener/v1/music/stations/$id")({
  server: { handlers: { PUT: handle, DELETE: handle } },
});
