import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/listener/v1/podcasts/feeds")({
  server: { handlers: {
    GET: async ({ request }) => (await import("@/lib/listener-library.server")).handleListenerLibrary(request, "feeds"),
    POST: async ({ request }) => (await import("@/lib/listener-library.server")).handleListenerLibrary(request, "feed-add"),
  } },
});
