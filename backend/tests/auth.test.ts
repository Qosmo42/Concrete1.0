import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import type { Request, Response } from "express";
import { app } from "../src/app";
import { prisma } from "../src/config/prisma";
import { requireRole } from "../src/middleware/auth";

interface Envelope<T = unknown> {
  success: boolean;
  data: T | null;
  message: string;
  error: { code: string; details?: unknown } | null;
}

interface AuthData {
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
    avatarUrl: string | null;
    shippingAddress: string | null;
    createdAt: string;
    passwordHash?: string;
  };
  accessToken: string;
  refreshToken: string;
}

let server: http.Server;
let baseUrl: string;
const createdEmails: string[] = [];

function uniqueEmail(prefix: string): string {
  const email = `qa-auth-${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@shopai.test`;
  createdEmails.push(email);
  return email;
}

async function apiJson<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    token?: string;
  } = {}
): Promise<{ status: number; body: Envelope<T> }> {
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method ?? "GET",
    headers: {
      "Content-Type": "application/json",
      ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const body = (await res.json()) as Envelope<T>;
  return { status: res.status, body };
}

before(async () => {
  server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const { port } = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${port}/api`;
});

after(async () => {
  if (createdEmails.length > 0) {
    await prisma.user.deleteMany({
      where: { email: { in: createdEmails } },
    });
  }
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
  await prisma.$disconnect();
});

describe("Backend Auth API", () => {
  it("registers a CUSTOMER account with canonical envelope and no passwordHash leak", async () => {
    const email = uniqueEmail("cust");
    const { status, body } = await apiJson<AuthData>("/auth/register", {
      method: "POST",
      body: {
        name: "QA Customer",
        email: email.toUpperCase(),
        password: "Password123!",
        role: "CUSTOMER",
      },
    });

    assert.equal(status, 201);
    assert.equal(body.success, true);
    assert.equal(body.error, null);
    assert.ok(body.data);
    assert.equal(body.data.user.email, email);
    assert.equal(body.data.user.role, "CUSTOMER");
    assert.equal("passwordHash" in body.data.user, false);
    assert.ok(body.data.accessToken);
    assert.ok(body.data.refreshToken);
  });

  it("rejects duplicate email registration (case-insensitive) with 409 EMAIL_EXISTS", async () => {
    const email = uniqueEmail("dup");
    await apiJson("/auth/register", {
      method: "POST",
      body: { name: "First User", email, password: "Password123!" },
    });

    const dup = await apiJson("/auth/register", {
      method: "POST",
      body: { name: "Second User", email: email.toUpperCase(), password: "Password123!" },
    });

    assert.equal(dup.status, 409);
    assert.equal(dup.body.success, false);
    assert.equal(dup.body.data, null);
    assert.equal(dup.body.error?.code, "EMAIL_EXISTS");
  });

  it("blocks ADMIN role self-assignment and validates registration fields", async () => {
    const adminAttempt = await apiJson("/auth/register", {
      method: "POST",
      body: {
        name: "Evil Admin",
        email: uniqueEmail("admin"),
        password: "Password123!",
        role: "ADMIN",
      },
    });
    assert.equal(adminAttempt.status, 400);
    assert.equal(adminAttempt.body.error?.code, "VALIDATION_ERROR");

    const weakPass = await apiJson("/auth/register", {
      method: "POST",
      body: {
        name: "A",
        email: "not-an-email",
        password: "short",
      },
    });
    assert.equal(weakPass.status, 400);
    assert.equal(weakPass.body.error?.code, "VALIDATION_ERROR");
  });

  it("logs in valid credentials and rejects wrong password or unknown email", async () => {
    const email = uniqueEmail("login");
    await apiJson("/auth/register", {
      method: "POST",
      body: { name: "Login User", email, password: "Password123!", role: "SELLER" },
    });

    const ok = await apiJson<AuthData>("/auth/login", {
      method: "POST",
      body: { email: email.toUpperCase(), password: "Password123!" },
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.success, true);
    assert.equal(ok.body.data?.user.role, "SELLER");
    assert.equal("passwordHash" in (ok.body.data?.user ?? {}), false);

    const badPass = await apiJson("/auth/login", {
      method: "POST",
      body: { email, password: "WrongPassword!" },
    });
    assert.equal(badPass.status, 401);
    assert.equal(badPass.body.error?.code, "INVALID_CREDENTIALS");

    const unknownEmail = await apiJson("/auth/login", {
      method: "POST",
      body: { email: "missing-user@shopai.test", password: "Password123!" },
    });
    assert.equal(unknownEmail.status, 401);
    assert.equal(unknownEmail.body.error?.code, "INVALID_CREDENTIALS");
  });

  it("protects GET /auth/me and updates profile with PATCH /auth/me safely", async () => {
    const noHeader = await apiJson("/auth/me");
    assert.equal(noHeader.status, 401);
    assert.equal(noHeader.body.error?.code, "UNAUTHORIZED");

    const badToken = await apiJson("/auth/me", { token: "invalid.jwt.token" });
    assert.equal(badToken.status, 401);
    assert.equal(badToken.body.error?.code, "TOKEN_EXPIRED");

    const email = uniqueEmail("me");
    const reg = await apiJson<AuthData>("/auth/register", {
      method: "POST",
      body: { name: "Profile User", email, password: "Password123!" },
    });
    const token = reg.body.data!.accessToken;

    const me = await apiJson<AuthData["user"]>("/auth/me", { token });
    assert.equal(me.status, 200);
    assert.equal(me.body.data?.email, email);

    const xssAvatar = await apiJson("/auth/me", {
      method: "PATCH",
      token,
      body: { avatarUrl: "javascript:alert(1)" },
    });
    assert.equal(xssAvatar.status, 400);
    assert.equal(xssAvatar.body.error?.code, "VALIDATION_ERROR");

    const updated = await apiJson<AuthData["user"]>("/auth/me", {
      method: "PATCH",
      token,
      body: {
        name: "Updated Profile Name",
        avatarUrl: "https://example.com/avatar.png",
        shippingAddress: "99 Editorial Way",
      },
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.data?.name, "Updated Profile Name");
    assert.equal(updated.body.data?.avatarUrl, "https://example.com/avatar.png");
    assert.equal(updated.body.data?.shippingAddress, "99 Editorial Way");

    const cleared = await apiJson<AuthData["user"]>("/auth/me", {
      method: "PATCH",
      token,
      body: { avatarUrl: "", shippingAddress: "" },
    });
    assert.equal(cleared.status, 200);
    assert.equal(cleared.body.data?.avatarUrl, null);
    assert.equal(cleared.body.data?.shippingAddress, null);
  });

  it("rotates refresh tokens atomically and rejects reused or tampered tokens", async () => {
    const email = uniqueEmail("refresh");
    const reg = await apiJson<AuthData>("/auth/register", {
      method: "POST",
      body: { name: "Refresh User", email, password: "Password123!" },
    });
    const oldRefresh = reg.body.data!.refreshToken;

    // Concurrent rotation attempts with the same refresh token must allow only one winner
    const [r1, r2] = await Promise.all([
      apiJson<AuthData>("/auth/refresh", {
        method: "POST",
        body: { refreshToken: oldRefresh },
      }),
      apiJson<AuthData>("/auth/refresh", {
        method: "POST",
        body: { refreshToken: oldRefresh },
      }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    assert.deepEqual(statuses, [200, 401]);

    const winner = r1.status === 200 ? r1 : r2;
    assert.ok(winner.body.data?.refreshToken);
    assert.notEqual(winner.body.data?.refreshToken, oldRefresh);

    // Reusing old token after rotation fails
    const reused = await apiJson("/auth/refresh", {
      method: "POST",
      body: { refreshToken: oldRefresh },
    });
    assert.equal(reused.status, 401);
    assert.equal(reused.body.error?.code, "INVALID_REFRESH_TOKEN");

    // Tampered token fails
    const tampered = await apiJson("/auth/refresh", {
      method: "POST",
      body: { refreshToken: "not.a.valid.refresh.token" },
    });
    assert.equal(tampered.status, 401);
    assert.equal(tampered.body.error?.code, "INVALID_REFRESH_TOKEN");
  });

  it("revokes refresh token on logout and handles idempotent logout", async () => {
    const email = uniqueEmail("logout");
    const reg = await apiJson<AuthData>("/auth/register", {
      method: "POST",
      body: { name: "Logout User", email, password: "Password123!" },
    });

    const out = await apiJson<{ loggedOut: boolean }>("/auth/logout", {
      method: "POST",
      body: { refreshToken: reg.body.data!.refreshToken },
    });
    assert.equal(out.status, 200);
    assert.equal(out.body.data?.loggedOut, true);

    const refreshAfterLogout = await apiJson("/auth/refresh", {
      method: "POST",
      body: { refreshToken: reg.body.data!.refreshToken },
    });
    assert.equal(refreshAfterLogout.status, 401);

    const emptyLogout = await apiJson<{ loggedOut: boolean }>("/auth/logout", {
      method: "POST",
      body: {},
    });
    assert.equal(emptyLogout.status, 200);
    assert.equal(emptyLogout.body.data?.loggedOut, true);
  });

  it("changes password, revokes previous sessions, and accepts only the new password", async () => {
    const email = uniqueEmail("pw");
    const reg = await apiJson<AuthData>("/auth/register", {
      method: "POST",
      body: { name: "Password User", email, password: "Password123!" },
    });
    const token = reg.body.data!.accessToken;
    const oldRefresh = reg.body.data!.refreshToken;

    const unauth = await apiJson("/auth/change-password", {
      method: "POST",
      body: { currentPassword: "Password123!", newPassword: "NewPassword456!" },
    });
    assert.equal(unauth.status, 401);

    const wrongCurr = await apiJson("/auth/change-password", {
      method: "POST",
      token,
      body: { currentPassword: "WrongPassword!", newPassword: "NewPassword456!" },
    });
    assert.equal(wrongCurr.status, 400);
    assert.equal(wrongCurr.body.error?.code, "INVALID_CURRENT_PASSWORD");

    const samePw = await apiJson("/auth/change-password", {
      method: "POST",
      token,
      body: { currentPassword: "Password123!", newPassword: "Password123!" },
    });
    assert.equal(samePw.status, 400);
    assert.equal(samePw.body.error?.code, "SAME_PASSWORD");

    const shortPw = await apiJson("/auth/change-password", {
      method: "POST",
      token,
      body: { currentPassword: "Password123!", newPassword: "123" },
    });
    assert.equal(shortPw.status, 400);
    assert.equal(shortPw.body.error?.code, "VALIDATION_ERROR");

    const changed = await apiJson<AuthData>("/auth/change-password", {
      method: "POST",
      token,
      body: { currentPassword: "Password123!", newPassword: "NewPassword456!" },
    });
    assert.equal(changed.status, 200);
    assert.equal(changed.body.success, true);
    assert.ok(changed.body.data?.accessToken);
    assert.ok(changed.body.data?.refreshToken);

    // Previous refresh token must be revoked
    const oldRefreshAttempt = await apiJson("/auth/refresh", {
      method: "POST",
      body: { refreshToken: oldRefresh },
    });
    assert.equal(oldRefreshAttempt.status, 401);

    // Old password fails, new password succeeds
    const oldLogin = await apiJson("/auth/login", {
      method: "POST",
      body: { email, password: "Password123!" },
    });
    assert.equal(oldLogin.status, 401);

    const newLogin = await apiJson<AuthData>("/auth/login", {
      method: "POST",
      body: { email, password: "NewPassword456!" },
    });
    assert.equal(newLogin.status, 200);
  });

  it("enforces role permissions in requireRole middleware", () => {
    const middleware = requireRole("SELLER", "ADMIN");

    const run = (user?: { id: string; email: string; role: string }) => {
      let calledNext = false;
      let statusCode = 0;
      let payload: unknown = null;
      const req = { user } as unknown as Request;
      const res = {
        status(code: number) {
          statusCode = code;
          return this;
        },
        json(data: unknown) {
          payload = data;
          return this;
        },
      } as unknown as Response;

      middleware(req, res, () => {
        calledNext = true;
      });
      return { calledNext, statusCode, payload: payload as Envelope | null };
    };

    const unauth = run(undefined);
    assert.equal(unauth.calledNext, false);
    assert.equal(unauth.statusCode, 401);
    assert.equal(unauth.payload?.error?.code, "UNAUTHORIZED");

    const forbidden = run({ id: "u1", email: "c@test.dev", role: "CUSTOMER" });
    assert.equal(forbidden.calledNext, false);
    assert.equal(forbidden.statusCode, 403);
    assert.equal(forbidden.payload?.error?.code, "FORBIDDEN");

    const allowed = run({ id: "u2", email: "s@test.dev", role: "SELLER" });
    assert.equal(allowed.calledNext, true);
  });
});
