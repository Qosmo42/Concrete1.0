import { createFileRoute } from "@tanstack/react-router";
import { handleCaptivateDownload } from "@/lib/captivate-download.server";

export const Route = createFileRoute("/api/audio-download/$episodeId")({
  server: { handlers: { GET: ({ request, params }) => handleCaptivateDownload(request, params.episodeId) } },
});