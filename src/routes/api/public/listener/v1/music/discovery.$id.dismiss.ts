import { createFileRoute } from "@tanstack/react-router";
const handle = async ({ request, params }: { request: Request; params: { id: string } }) =>
  (await import("@/lib/music-listener.server")).handleMusicListener(request, "discovery/id/dismiss", params.id);
export const Route = createFileRoute("/api/public/listener/v1/music/discovery/$id/dismiss")({
  server: { handlers: { POST: handle } },
});
