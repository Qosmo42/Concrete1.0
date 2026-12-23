import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  changePasswordSchema,
  getSafeRedirectPath,
  isValidHttpUrl,
  loginSchema,
  profileSchema,
  registerSchema,
} from "../src/lib/auth";
import {
  api,
  clearTokens,
  getAccessToken,
  getRefreshToken,
  setTokens,
  subscribeAuthFailure,
} from "../src/lib/api";

class MemoryStorage {
  private store = new Map<string, string>();
  getItem(key: string) {
    return this.store.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.store.set(key, value);
  }
  removeItem(key: string) {
    this.store.delete(key);
  }
  clear() {
    this.store.clear();
  }
}

const memoryStorage = new MemoryStorage();

Object.defineProperty(globalThis, "window", {
  value: { localStorage: memoryStorage },
  configurable: true,
});

describe("Frontend auth helpers & Zod schemas", () => {
  it("prevents open redirects in getSafeRedirectPath", () => {
    assert.equal(getSafeRedirectPath(null), "/profile");
    assert.equal(getSafeRedirectPath(""), "/profile");
    assert.equal(getSafeRedirectPath("/products"), "/products");
    assert.equal(getSafeRedirectPath("/orders?tab=open"), "/orders?tab=open");
    assert.equal(getSafeRedirectPath("//evil.com"), "/profile");
    assert.equal(getSafeRedirectPath("https://evil.com"), "/profile");
    assert.equal(getSafeRedirectPath("javascript:alert(1)"), "/profile");
    assert.equal(getSafeRedirectPath("/\\evil.com"), "/profile");
    assert.equal(getSafeRedirectPath(undefined, "/products"), "/products");
  });

  it("allows only empty or http/https URLs in isValidHttpUrl", () => {
    assert.equal(isValidHttpUrl(""), true);
    assert.equal(isValidHttpUrl("https://example.com/a.png"), true);
    assert.equal(isValidHttpUrl("http://localhost:3000/a.png"), true);
    assert.equal(isValidHttpUrl("javascript:alert(1)"), false);
    assert.equal(isValidHttpUrl("data:text/html,<h1>x</h1>"), false);
    assert.equal(isValidHttpUrl("not-a-url"), false);
  });

  it("validates login, register, profile, and changePassword schemas", () => {
    assert.equal(
      loginSchema.safeParse({ email: "alice@shopai.dev", password: "x" }).success,
      true
    );
    assert.equal(
      loginSchema.safeParse({ email: "bad-email", password: "" }).success,
      false
    );

    assert.equal(
      registerSchema.safeParse({
        name: "Alice",
        email: "alice@shopai.dev",
        password: "Password123!",
        confirmPassword: "Password123!",
        role: "CUSTOMER",
      }).success,
      true
    );
    assert.equal(
      registerSchema.safeParse({
        name: "Alice",
        email: "alice@shopai.dev",
        password: "Password123!",
        confirmPassword: "DifferentPassword!",
        role: "CUSTOMER",
      }).success,
      false
    );

    assert.equal(
      profileSchema.safeParse({
        name: "Alice Updated",
        avatarUrl: "javascript:alert(1)",
        shippingAddress: "42 Ave",
      }).success,
      false
    );

    assert.equal(
      changePasswordSchema.safeParse({
        currentPassword: "Password123!",
        newPassword: "Password123!",
        confirmNewPassword: "Password123!",
      }).success,
      false
    );
    assert.equal(
      changePasswordSchema.safeParse({
        currentPassword: "Password123!",
        newPassword: "NewPassword456!",
        confirmNewPassword: "NewPassword456!",
      }).success,
      true
    );
  });
});

describe("Frontend API client token refresh behavior", () => {
  beforeEach(() => {
    memoryStorage.clear();
  });

  it("deduplicates concurrent 401 refreshes and retries original requests", async () => {
    setTokens("expired-access", "valid-refresh");
    let refreshCalls = 0;

    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const auth = (init?.headers as Record<string, string> | undefined)?.Authorization;

      if (url.endsWith("/auth/refresh")) {
        refreshCalls += 1;
        await new Promise((r) => setTimeout(r, 15));
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              user: { id: "1" },
              accessToken: "fresh-access",
              refreshToken: "fresh-refresh",
            },
            message: "refreshed",
            error: null,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      if (auth === "Bearer fresh-access") {
        return new Response(
          JSON.stringify({
            success: true,
            data: { ok: true, path: url },
            message: "OK",
            error: null,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      return new Response(
        JSON.stringify({
          success: false,
          data: null,
          message: "Expired",
          error: { code: "TOKEN_EXPIRED" },
        }),
        { status: 401, headers: { "Content-Type": "application/json" } }
      );
    }) as typeof fetch;

    const [a, b] = await Promise.all([
      api.get<{ ok: boolean }>("/auth/me"),
      api.get<{ ok: boolean }>("/cart"),
    ]);

    assert.equal(a.ok, true);
    assert.equal(b.ok, true);
    assert.equal(refreshCalls, 1);
    assert.equal(getAccessToken(), "fresh-access");
    assert.equal(getRefreshToken(), "fresh-refresh");
  });

  it("clears tokens and notifies subscribers when refresh fails", async () => {
    setTokens("expired-access", "revoked-refresh");
    let notified = false;
    const unsubscribe = subscribeAuthFailure(() => {
      notified = true;
    });

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          success: false,
          data: null,
          message: "Unauthorized",
          error: { code: "INVALID_REFRESH_TOKEN" },
        }),
        { status: 401, headers: { "Content-Type": "application/json" } }
      )) as typeof fetch;

    await assert.rejects(() => api.get("/auth/me"));
    assert.equal(notified, true);
    assert.equal(getAccessToken(), null);
    assert.equal(getRefreshToken(), null);

    unsubscribe();
    clearTokens();
  });
});
