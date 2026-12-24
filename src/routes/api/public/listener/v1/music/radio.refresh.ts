import { createFileRoute } from "@tanstack/react-router";
const handle = async ({ request }: { request: Request }) =>
  (await import("@/lib/music-listener.server")).handleMusicListener(request, "radio/refresh");
export const Route = createFileRoute("/api/public/listener/v1/music/radio/refresh")({
  server: { handlers: { POST: handle } },
});
