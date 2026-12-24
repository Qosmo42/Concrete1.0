import { createFileRoute } from "@tanstack/react-router";
const handle = async (request: Request, action: import("@/lib/listener-settings.server").ListenerSettingsAction, id?: string) => (await import("@/lib/listener-settings.server")).handleListenerSettings(request, action, id);
export const Route = createFileRoute("/api/public/listener/v1/create")({
  server: { handlers: {
    POST: ({ request }) => handle(request, "create"),
  } },
});
