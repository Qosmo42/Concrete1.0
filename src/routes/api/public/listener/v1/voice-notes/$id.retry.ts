import { createFileRoute } from "@tanstack/react-router";
const handle = async (request: Request, action: import("@/lib/listener-settings.server").ListenerSettingsAction, id?: string) => (await import("@/lib/listener-settings.server")).handleListenerSettings(request, action, id);
export const Route = createFileRoute("/api/public/listener/v1/voice-notes/$id/retry")({
  server: { handlers: {
    POST: ({ request, params }) => handle(request, "voice-retry", params.id),
  } },
});
