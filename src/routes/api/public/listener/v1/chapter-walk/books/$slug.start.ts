import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/listener/v1/chapter-walk/books/$slug/start")({
  server: { handlers: {
    POST: async ({ request, params }) => (await import("@/lib/listener-home.server")).handleListenerHome(request, "cw-book-start", params.slug),
  } },
});
