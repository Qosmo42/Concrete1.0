import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";
import {
  consumeAppNavigationIntent,
  consumeOpenStudioIntent,
  consumePendingOpenStudioIntent,
  isPendingSasPayReturnForUser,
  markAppNavigationIntent,
  markOpenStudioIntent,
} from "@/mansa/utils/navigationState";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it("consumes the one-time openStudio navigation intent while preserving other state", () => {
    expect(consumeOpenStudioIntent({ openStudio: true, category: "membership" })).toEqual({
      openStudio: false,
      category: "membership",
    });
  });

  describe("product studio launch intent", () => {
    it("opens only after an explicit request and consumes it once", () => {
      expect(consumePendingOpenStudioIntent()).toBe(false);

      markOpenStudioIntent();

      expect(consumePendingOpenStudioIntent()).toBe(true);
      expect(consumePendingOpenStudioIntent()).toBe(false);
    });

    it("allows entry to /app only after an internal navigation request", () => {
      expect(consumeAppNavigationIntent()).toBe(false);

      markAppNavigationIntent();

      expect(consumeAppNavigationIntent()).toBe(true);
      expect(consumeAppNavigationIntent()).toBe(false);
    });

    it("allows a SAS Pay return only for the matching signed-in user", () => {
      const pendingPayment = JSON.stringify({
        paymentId: "payment-123",
        confirmationToken: "signed-receipt",
        customerUid: "member-123",
      });

      expect(isPendingSasPayReturnForUser(pendingPayment, "member-123")).toBe(true);
      expect(isPendingSasPayReturnForUser(pendingPayment, "another-member")).toBe(false);
      expect(
        isPendingSasPayReturnForUser(
          JSON.stringify({ paymentId: "payment-123", customerUid: "member-123" }),
          "member-123",
        ),
      ).toBe(false);
    });
  });

  it("matches a page for / instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });

  it.each(["/login", "/app"])(
    "matches a page for %s instead of falling back to not found",
    (path) => {
      const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

      const matches = router.matchRoutes(path);

      expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
    },
  );
});
