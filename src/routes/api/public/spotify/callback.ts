import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/spotify/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          return await (await import("@/lib/music-spotify.server")).spotifyCallback(request);
        } catch {
          return new Response(
            "Spotify connection could not be finished. Return to MickeyRadio and reconnect.",
            { status: 503, headers: { "Cache-Control": "no-store" } },
          );
        }
      },
    },
  },
});
