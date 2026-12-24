import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/listener/v1/recent")({
  server: { handlers: {
    GET: async ({ request }) => (await import("@/lib/listener-library.server")).handleListenerLibrary(request, "recent"),
  } },
});
