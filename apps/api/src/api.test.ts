/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";

// Runs only against a dedicated database whose name ends in _test (the suite truncates all tables).
const url = process.env.TEST_DATABASE_URL ?? "";
const enabled = /_test(\?|$)/.test(url);

describe.skipIf(!enabled)("API integration", () => {
  let app: FastifyInstance;
  let core: typeof import("@openmodmail/core");
  let db: typeof import("@openmodmail/database");

  beforeAll(async () => {
    process.env.DATABASE_URL = url;
    process.env.NODE_ENV = "test";
    core = await import("@openmodmail/core");
    db = await import("@openmodmail/database");
    const { buildApp } = await import("./app");
    const { loadEnv } = await import("@openmodmail/config");
    app = await buildApp(
      loadEnv({
        ...process.env,
        NODE_ENV: "test",
        DATABASE_URL: url,
        UPLOAD_DIR: "./.local/test-uploads",
        REGISTRATION_ENABLED: "true",
        AUTH_RATE_LIMIT_MAX: "1000",
      }),
    );
  });
  afterAll(async () => {
    await app?.close();
    await db?.prisma.$disconnect();
  });
  beforeEach(async () => {
    const tables = await db.prisma.$queryRaw<
      { tablename: string }[]
    >`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations'`;
    await db.prisma.$executeRawUnsafe(
      `TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`,
    );
  });

  type Sess = { cookie: string; csrf: string };
  async function register(email: string, name = "User"): Promise<Sess> {
    const res = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      payload: { email, password: "correct-horse-battery", displayName: name },
    });
    expect(res.statusCode).toBe(201);
    const cookie = String(res.headers["set-cookie"]).split(";")[0] ?? "";
    return { cookie, csrf: res.json().csrfToken };
  }
  const call = (
    s: Sess,
    method: "GET" | "POST" | "PATCH" | "DELETE",
    url: string,
    payload?: object,
    headers: Record<string, string> = {},
  ) =>
    app.inject({
      method,
      url: `/api/v1${url}`,
      payload,
      headers: { cookie: s.cookie, "x-csrf-token": s.csrf, ...headers },
    });

  async function seedTicket(workspaceId: string) {
    const customer = await core.upsertCustomer(workspaceId, {
      discordId: "111",
      username: "alice",
    });
    const r = await core.receiveCustomerMessage({
      workspaceId,
      customerId: customer.id,
      content: "help me",
      idempotencyKey: "discord:m1",
    });
    return { customer, ...r };
  }

  it("first account becomes owner, second has no workspace access", async () => {
    const owner = await register("owner@example.com", "Owner");
    const me = await call(owner, "GET", "/auth/me");
    expect(me.json().role.systemKey).toBe("OWNER");
    const second = await register("second@example.com", "Second");
    const me2 = await call(second, "GET", "/auth/me");
    expect(me2.json().permissions).toEqual([]);
    expect((await call(second, "GET", "/tickets")).statusCode).toBe(403);
  });

  it("serves the OpenAPI docs UI and spec with project attribution, and /about", async () => {
    const entry = await app.inject({ method: "GET", url: "/api/docs" });
    const ui = await app.inject({
      method: "GET",
      url: String(entry.headers.location ?? "/api/docs/"),
    });
    expect(ui.statusCode).toBe(200);
    expect(ui.body).toContain("swagger");
    const spec = await app.inject({ method: "GET", url: "/api/docs/json" });
    expect(spec.statusCode).toBe(200);
    expect(spec.json().info.contact.name).toBe("Rathio12");
    // Request-body schemas are generated from the zod schemas (zod 4 toJSONSchema).
    const login = spec.json().paths["/api/v1/auth/login"].post;
    expect(JSON.stringify(login)).toContain("password");
    const about = await app.inject({ method: "GET", url: "/api/v1/about" });
    expect(about.statusCode).toBe(200);
    expect(about.json()).toMatchObject({ name: "OpenModmail", originalAuthor: "Rathio12" });
  });

  const redisUrl = process.env.TEST_REDIS_URL ?? process.env.REDIS_URL;
  it.skipIf(!redisUrl)(
    "rate-limit counters are shared between API replicas through Redis",
    async () => {
      const { buildApp } = await import("./app");
      const { loadEnv } = await import("@openmodmail/config");
      const make = () =>
        buildApp(
          loadEnv({
            ...process.env,
            NODE_ENV: "test",
            DATABASE_URL: url,
            REDIS_URL: redisUrl,
            UPLOAD_DIR: "./.local/test-uploads",
            AUTH_RATE_LIMIT_MAX: "4",
          }),
        );
      const [a, b] = await Promise.all([make(), make()]);
      try {
        // A unique client address keeps this test's counters apart from every other test.
        const ip = `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.7`;
        const statuses: number[] = [];
        for (let i = 0; i < 6; i++) {
          const res = await (i % 2 === 0 ? a : b).inject({
            method: "POST",
            url: "/api/v1/auth/login",
            headers: { "x-forwarded-for": ip },
            payload: { email: "nobody@example.com", password: "wrong-password" },
          });
          statuses.push(res.statusCode);
        }
        // With separate counters each replica would allow 4 requests, so none of 6 would be blocked.
        expect(statuses.slice(0, 4)).not.toContain(429);
        expect(statuses.slice(4)).toEqual([429, 429]);
      } finally {
        await Promise.all([a.close(), b.close()]);
      }
    },
  );

  it("saves a linked Discord server's category and role mapping", async () => {
    const owner = await register("owner@example.com");
    const ws = await db.prisma.workspace.findFirstOrThrow();
    const link = await db.prisma.guildLink.create({
      data: { workspaceId: ws.id, guildId: "g-100", guildName: "Test Server" },
    });
    const ok = await call(owner, "PATCH", `/guilds/${link.id}`, {
      ticketCategoryId: "1581807041574473931",
      roleMappings: {},
    });
    expect(ok.statusCode).toBe(200);
    const saved = await db.prisma.guildLink.findUniqueOrThrow({ where: { id: link.id } });
    expect(saved.ticketCategoryId).toBe("1581807041574473931");
    const cleared = await call(owner, "PATCH", `/guilds/${link.id}`, { ticketCategoryId: null });
    expect(cleared.statusCode).toBe(200);
  });

  it("requires authentication and CSRF for cookie sessions", async () => {
    expect((await app.inject({ method: "GET", url: "/api/v1/tickets" })).statusCode).toBe(401);
    const owner = await register("owner@example.com");
    const noCsrf = await app.inject({
      method: "POST",
      url: "/api/v1/auth/logout",
      headers: { cookie: owner.cookie },
    });
    expect(noCsrf.statusCode).toBe(403);
    const badOrigin = await call(owner, "POST", "/auth/logout", undefined, {
      origin: "https://evil.example",
    });
    expect(badOrigin.statusCode).toBe(403);
    expect((await call(owner, "POST", "/auth/logout")).statusCode).toBe(200);
    expect((await call(owner, "GET", "/auth/me")).statusCode).toBe(401); // session revoked
  });

  it("locks an account after repeated failed logins", async () => {
    await register("owner@example.com");
    for (let i = 0; i < 5; i++) {
      const r = await app.inject({
        method: "POST",
        url: "/api/v1/auth/login",
        payload: { email: "owner@example.com", password: "wrong-password-1" },
      });
      expect(r.statusCode).toBe(401);
    }
    const locked = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: { email: "owner@example.com", password: "correct-horse-battery" },
    });
    expect(locked.statusCode).toBe(429);
  });

  it("replies are idempotent and internal notes are never queued for delivery", async () => {
    const owner = await register("owner@example.com");
    const ws = (await call(owner, "GET", "/auth/me")).json().workspace.id as string;
    const { ticketId } = await seedTicket(ws);

    const key = { "idempotency-key": "retry-key-0001" };
    const a = await call(owner, "POST", `/tickets/${ticketId}/reply`, { content: "hello" }, key);
    const b = await call(owner, "POST", `/tickets/${ticketId}/reply`, { content: "hello" }, key);
    expect(a.statusCode).toBe(201);
    expect(b.statusCode).toBe(200);
    expect(b.json().id).toBe(a.json().id);
    expect(await db.prisma.message.count({ where: { ticketId, authorType: "STAFF" } })).toBe(1);
    expect(a.json().deliveryStatus).toBe("PENDING");

    const note = await call(owner, "POST", `/tickets/${ticketId}/reply`, {
      content: "secret",
      internal: true,
    });
    expect(note.json().deliveryStatus).toBe("NOT_APPLICABLE");
    const claimed = await core.claimPendingDeliveries(10);
    expect(claimed.map((m) => m.content)).toEqual(["hello"]);
  });

  it("hidden name: customers see the alias, staff see the real name, alias survives partial profile updates", async () => {
    const owner = await register("owner@example.com", "Real Name");
    const ws = (await call(owner, "GET", "/auth/me")).json().workspace.id as string;
    const { ticketId } = await seedTicket(ws);

    const set = await call(owner, "PATCH", "/auth/profile", {
      displayName: "Real Name",
      alias: "Support Team",
    });
    expect(set.json().user.alias).toBe("Support Team");
    // A client that omits the alias key must not clear it.
    const keep = await call(owner, "PATCH", "/auth/profile", { displayName: "Real Name" });
    expect(keep.json().user.alias).toBe("Support Team");

    const reply = await call(owner, "POST", `/tickets/${ticketId}/reply`, { content: "hi" });
    expect(reply.json().authorName).toBe("Real Name");
    expect(reply.json().publicName).toBe("Support Team");
    const [delivered] = await core.claimPendingDeliveries(10);
    expect(delivered?.publicName).toBe("Support Team");

    const cleared = await call(owner, "PATCH", "/auth/profile", {
      displayName: "Real Name",
      alias: "",
    });
    expect(cleared.json().user.alias).toBeNull();
    const after = await call(owner, "POST", `/tickets/${ticketId}/reply`, { content: "again" });
    expect(after.json().publicName).toBe("Real Name");
  });

  it("refuses to unlink Discord when it is the only sign-in", async () => {
    const owner = await register("owner@example.com");
    const me = (await call(owner, "GET", "/auth/me")).json().user.id as string;
    await db.prisma.user.update({
      where: { id: me },
      data: { discordId: "999", discordUsername: "ann" },
    });
    expect((await call(owner, "DELETE", "/auth/discord")).statusCode).toBe(200);
    expect((await call(owner, "GET", "/auth/me")).json().user.discordUsername).toBeNull();

    await db.prisma.user.update({
      where: { id: me },
      data: { discordId: "999", discordUsername: "ann", passwordHash: null },
    });
    expect((await call(owner, "DELETE", "/auth/discord")).statusCode).toBe(400);
  });

  it("deduplicates customer messages delivered twice", async () => {
    const owner = await register("owner@example.com");
    const ws = (await call(owner, "GET", "/auth/me")).json().workspace.id as string;
    const first = await seedTicket(ws);
    const again = await core.receiveCustomerMessage({
      workspaceId: ws,
      customerId: first.customer.id,
      content: "help me",
      idempotencyKey: "discord:m1",
    });
    expect(again.duplicate).toBe(true);
    expect(await db.prisma.message.count()).toBe(1);
  });

  it("viewer role is read-only and cannot escalate", async () => {
    const owner = await register("owner@example.com");
    const me = (await call(owner, "GET", "/auth/me")).json();
    const { ticketId } = await seedTicket(me.workspace.id);
    const viewerRole = await db.prisma.role.findFirstOrThrow({
      where: { workspaceId: me.workspace.id, systemKey: "VIEWER" },
    });
    const viewer = await register("viewer@example.com", "Viewer");
    const vId = (await call(viewer, "GET", "/auth/me")).json().user.id;
    await db.prisma.membership.create({
      data: { userId: vId, workspaceId: me.workspace.id, roleId: viewerRole.id },
    });

    expect((await call(viewer, "GET", `/tickets/${ticketId}`)).statusCode).toBe(200);
    expect(
      (await call(viewer, "POST", `/tickets/${ticketId}/reply`, { content: "x" })).statusCode,
    ).toBe(403);
    expect((await call(viewer, "POST", `/tickets/${ticketId}/close`)).statusCode).toBe(403);
    expect(
      (await call(viewer, "POST", "/roles", { name: "Evil", permissions: ["staff.manage"] }))
        .statusCode,
    ).toBe(403);
    expect(
      (await call(viewer, "POST", "/api-keys", { name: "k", scopes: ["tickets.read"] })).statusCode,
    ).toBe(403);
  });

  it("admins cannot demote, remove or create owners", async () => {
    const owner = await register("owner@example.com", "Owner");
    const me = (await call(owner, "GET", "/auth/me")).json();
    const roles = await db.prisma.role.findMany({ where: { workspaceId: me.workspace.id } });
    const byKey = (k: string) => roles.find((r) => r.systemKey === k)!;
    const admin = await register("admin@example.com", "Admin");
    const adminId = (await call(admin, "GET", "/auth/me")).json().user.id as string;
    await db.prisma.membership.create({
      data: { userId: adminId, workspaceId: me.workspace.id, roleId: byKey("ADMIN").id },
    });
    // A second owner so the "last owner" guard is not what blocks the admin.
    const owner2 = await register("owner2@example.com", "Owner Two");
    const owner2Id = (await call(owner2, "GET", "/auth/me")).json().user.id as string;
    await db.prisma.membership.create({
      data: { userId: owner2Id, workspaceId: me.workspace.id, roleId: byKey("OWNER").id },
    });

    expect(
      (await call(admin, "PATCH", `/staff/${owner2Id}`, { roleId: byKey("VIEWER").id })).statusCode,
    ).toBe(403);
    expect((await call(admin, "DELETE", `/staff/${owner2Id}`)).statusCode).toBe(403);
    expect(
      (await call(admin, "PATCH", `/staff/${adminId}`, { roleId: byKey("OWNER").id })).statusCode,
    ).toBe(403);
    // Owners can still manage admins.
    expect(
      (await call(owner, "PATCH", `/staff/${adminId}`, { roleId: byKey("STAFF").id })).statusCode,
    ).toBe(200);
  });

  it("does not link Discord accounts by email", async () => {
    const { upsertDiscordUser } = await import("./auth/service");
    await register("owner@example.com", "Owner");
    const victim = await register("victim@example.com", "Victim");
    const victimId = (await call(victim, "GET", "/auth/me")).json().user.id as string;
    const discordUser = await upsertDiscordUser({
      id: "d-1",
      username: "someone",
      global_name: "Someone",
    });
    expect(discordUser.id).not.toBe(victimId);
    expect(discordUser.email).toBeNull();
  });

  it("maintenance auto-closes stale tickets and enforces retention", async () => {
    const owner = await register("owner@example.com");
    const ws = (await call(owner, "GET", "/auth/me")).json().workspace.id as string;
    await db.prisma.workspace.update({
      where: { id: ws },
      data: { settings: { autoCloseDays: 2, retentionDays: 30 } },
    });
    const { ticketId } = await seedTicket(ws);
    const old = new Date(Date.now() - 3 * 86_400_000);
    await db.prisma.ticket.update({
      where: { id: ticketId },
      data: { status: "WAITING_FOR_USER", lastMessageAt: old },
    });
    const fresh = await seedTicket(ws).catch(() => null); // same customer: reuses the open ticket
    expect(fresh).not.toBeNull();
    await db.prisma.ticket.update({ where: { id: ticketId }, data: { lastMessageAt: old } });

    const r1 = await core.runMaintenance();
    expect(r1.autoClosed).toBe(1);
    const closed = await db.prisma.ticket.findUniqueOrThrow({ where: { id: ticketId } });
    expect(closed.status).toBe("CLOSED");
    const notice = await db.prisma.message.findFirst({ where: { ticketId, authorType: "SYSTEM" } });
    expect(notice?.deliveryStatus).toBe("PENDING");

    await db.prisma.ticket.update({
      where: { id: ticketId },
      data: { closedAt: new Date(Date.now() - 40 * 86_400_000) },
    });
    const r2 = await core.runMaintenance();
    expect(r2.deletedTickets).toBe(1);
  });

  it("API keys are scoped and tenant-isolated", async () => {
    const owner = await register("owner@example.com");
    const me = (await call(owner, "GET", "/auth/me")).json();
    const { ticketId } = await seedTicket(me.workspace.id);
    const created = await call(owner, "POST", "/api-keys", {
      name: "reader",
      scopes: ["tickets.read"],
    });
    expect(created.statusCode).toBe(201);
    const bearer = { authorization: `Bearer ${created.json().key}` };

    expect(
      (await app.inject({ method: "GET", url: `/api/v1/tickets/${ticketId}`, headers: bearer }))
        .statusCode,
    ).toBe(200);
    expect(
      (
        await app.inject({
          method: "POST",
          url: `/api/v1/tickets/${ticketId}/reply`,
          headers: bearer,
          payload: { content: "x" },
        })
      ).statusCode,
    ).toBe(403);
    expect(
      (
        await app.inject({
          method: "GET",
          url: "/api/v1/tickets",
          headers: { authorization: "Bearer omk_bad_key" },
        })
      ).statusCode,
    ).toBe(401);

    // A ticket in another workspace is invisible even with a valid id.
    const other = await db.prisma.workspace.create({ data: { name: "Other", slug: "other" } });
    const c2 = await core.upsertCustomer(other.id, { discordId: "222", username: "bob" });
    const t2 = await core.createTicket(other.id, { customerId: c2.id, subject: "x" });
    expect(
      (await app.inject({ method: "GET", url: `/api/v1/tickets/${t2.id}`, headers: bearer }))
        .statusCode,
    ).toBe(404);

    await call(owner, "DELETE", `/api-keys/${created.json().id}`);
    expect(
      (await app.inject({ method: "GET", url: "/api/v1/tickets", headers: bearer })).statusCode,
    ).toBe(401);
  });

  it("claim is atomic and ticket numbers are sequential", async () => {
    const owner = await register("owner@example.com");
    const ws = (await call(owner, "GET", "/auth/me")).json().workspace.id as string;
    const { ticketId } = await seedTicket(ws);
    expect((await call(owner, "POST", `/tickets/${ticketId}/claim`)).statusCode).toBe(200);
    expect((await call(owner, "POST", `/tickets/${ticketId}/claim`)).statusCode).toBe(409);
    const c = await core.upsertCustomer(ws, { discordId: "333", username: "carol" });
    const nums = await Promise.all(
      [1, 2, 3].map(() => core.createTicket(ws, { customerId: c.id, subject: "s" })),
    );
    expect(new Set(nums.map((t) => t.number)).size).toBe(3);
  });
});
