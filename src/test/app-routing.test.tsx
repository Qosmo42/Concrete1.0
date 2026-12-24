import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it("matches a page for / instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });
  it("places every listening page behind the owner gate, but not public worker routes", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    for (const path of ["/listen", "/stations", "/stations/morning", "/queue", "/library", "/search", "/settings", "/integrations", "/create", "/podcasts", "/clips", "/link-device", "/music", "/music/preferences", "/music/supermix", "/music/now-playing"]) {
      expect(router.matchRoutes(path).map(m => m.routeId)).toContain("/_authenticated");
    }
    for (const path of ["/auth", "/api/public/ai-worker/v1/claim", "/api/public/telegram/forward", "/api/public/listener/v1/episodes", "/api/public/listener/v1/episodes/00000000-0000-4000-8000-000000000001/make-audio", "/api/public/jobs/voice-note-delivery", "/api/public/spotify/callback", "/api/public/listener/v1/music/stations"]) {
      expect(router.matchRoutes(path).map(m => m.routeId)).not.toContain("/_authenticated");
    }
  });
});
