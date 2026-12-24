import { createFileRoute } from "@tanstack/react-router";
const handle = async ({ request }: { request: Request }) =>
  (await import("@/lib/music-listener.server")).handleMusicListener(request, "liked/import");
export const Route = createFileRoute("/api/public/listener/v1/music/liked/import")({
  server: { handlers: { POST: handle } },
});
