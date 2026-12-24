import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/listener/v1/voice-notes")({
  server: { handlers: {
    GET: async ({ request }) => (await import("@/lib/listener-settings.server")).handleListenerSettings(request, "voice-list"),
    POST: async ({ request }) => {
      const { handleListener } = await import("@/lib/listener.server");
      return handleListener(request, "voice-notes");
    },
  } },
});
