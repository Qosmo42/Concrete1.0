import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/listener/v1/clips")({
  server: { handlers: {
    POST: async ({ request }) => (await import("@/lib/listener.server")).handleListener(request, "clips"),
    GET: async ({ request }) => (await import("@/lib/listener-library.server")).handleListenerLibrary(request, "clips-list"),
  } },
});
