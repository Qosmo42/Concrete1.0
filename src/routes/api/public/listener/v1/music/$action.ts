import { createFileRoute } from "@tanstack/react-router";
const handle = async ({ request, params }: { request: Request; params: { action: string } }) =>
  (await import("@/lib/music-listener.server")).handleMusicListener(request, params.action);
export const Route = createFileRoute("/api/public/listener/v1/music/$action")({
  server: { handlers: { GET: handle, POST: handle, PATCH: handle, PUT: handle, DELETE: handle } },
});
