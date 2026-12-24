import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/listener/v1/episodes")({
  server: { handlers: { GET: async ({ request }) => {
    const { handleListener } = await import("@/lib/listener.server");
    return handleListener(request, "episodes");
  } } },
});
