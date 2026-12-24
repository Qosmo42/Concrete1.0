/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { prisma } from "@openmodmail/database";
import { PERMISSIONS } from "@openmodmail/permissions";
import {
  AppError,
  WEBHOOK_EVENTS,
  audit,
  authorize,
  createApiKey,
  createRole,
  createTeam,
  createWebhook,
  deleteRole,
  deleteTeam,
  deleteWebhook,
  emitEvent,
  getCustomer,
  listApiKeys,
  listAudit,
  listCustomers,
  listNotifications,
  listRoles,
  listStaff,
  listTeams,
  listWebhookDeliveries,
  listWebhooks,
  markNotificationsRead,
  notFound,
  overview,
  removeMember,
  retryMessage,
  setMemberRole,
  setMemberTeam,
  trends,
  updateCustomer,
  updateRole,
  updateWebhook,
} from "@openmodmail/core";
import { listIntegrations } from "@openmodmail/integrations";
import { requireActor } from "../app";
import { doc, pageParams, parse } from "../lib/http";
import { hashPassword } from "../auth/passwords";
import { assertPasswordPolicy } from "../auth/passwords";

const id = z.object({ id: z.string().min(1) });
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export async function adminRoutes(app: FastifyInstance) {
  const base = app.env.APP_URL;
  const assetUrl = z
    .string()
    .url()
    .max(500)
    .refine((u) => u.startsWith(`${base}/api/v1/uploads/`), "Must be an uploaded file");

  // ---- Customers ------------------------------------------------------------------------------
  app.get("/customers", { schema: doc("Customers", "List customers") }, async (req) => {
    const q = req.query as Record<string, string | undefined>;
    const { page, pageSize } = pageParams(q);
    return listCustomers(requireActor(req), q.q?.slice(0, 100), page, pageSize);
  });
  app.get(
    "/customers/:id",
    { schema: doc("Customers", "Get a customer with ticket history") },
    async (req) => getCustomer(requireActor(req), parse(id, req.params).id),
  );
  const customerPatch = z.object({
    notes: z.string().max(5000).optional(),
    blocked: z.boolean().optional(),
  });
  app.patch(
    "/customers/:id",
    { schema: doc("Customers", "Update customer notes or blocked state", { body: customerPatch }) },
    async (req) =>
      updateCustomer(requireActor(req), parse(id, req.params).id, parse(customerPatch, req.body)),
  );

  // ---- Staff, teams, roles --------------------------------------------------------------------
  app.get("/staff", { schema: doc("Staff", "List staff members") }, async (req) =>
    listStaff(requireActor(req)),
  );

  const staffCreate = z.object({
    email: z.string().email().max(200),
    displayName: z.string().trim().min(1).max(60).optional(),
    password: z.string().max(200).optional(),
    roleId: z.string(),
  });
  app.post(
    "/staff",
    {
      schema: doc(
        "Staff",
        "Add staff: grants an existing account access, or creates one with a password",
        { body: staffCreate },
      ),
    },
    async (req, reply) => {
      const actor = requireActor(req);
      authorize(actor, "staff.manage");
      const b = parse(staffCreate, req.body);
      const role = await prisma.role.findFirst({
        where: { id: b.roleId, workspaceId: actor.workspaceId },
      });
      if (!role) throw notFound("Role");
      // Granting a role requires holding every permission in it (no privilege escalation).
      if (role.permissions.some((p) => !actor.permissions.includes(p)))
        throw new AppError("forbidden", "You cannot assign a role more powerful than your own");
      const email = b.email.toLowerCase();
      let user = await prisma.user.findUnique({ where: { email } });
      if (!user) {
        if (!b.password || !b.displayName)
          throw new AppError(
            "bad_request",
            "displayName and password are required for new accounts",
          );
        const policy = assertPasswordPolicy(b.password);
        if (policy) throw new AppError("bad_request", policy);
        user = await prisma.user.create({
          data: { email, displayName: b.displayName, passwordHash: await hashPassword(b.password) },
        });
      }
      if (
        await prisma.membership.findFirst({
          where: { userId: user.id, workspaceId: actor.workspaceId },
        })
      )
        throw new AppError("conflict", "Already a staff member");
      await prisma.membership.create({
        data: { userId: user.id, workspaceId: actor.workspaceId, roleId: role.id },
      });
      await audit(actor, "staff.added", user.id, { roleId: role.id });
      return reply.status(201).send({ id: user.id });
    },
  );

  const staffPatch = z.object({
    roleId: z.string().optional(),
    teamId: z.string().nullable().optional(),
  });
  app.patch<{ Params: { userId: string } }>(
    "/staff/:userId",
    { schema: doc("Staff", "Change a staff member's role or team", { body: staffPatch }) },
    async (req) => {
      const actor = requireActor(req);
      const b = parse(staffPatch, req.body);
      if (b.roleId) {
        const role = await prisma.role.findFirst({
          where: { id: b.roleId, workspaceId: actor.workspaceId },
        });
        if (
          role &&
          actor.kind !== "system" &&
          role.permissions.some((p) => !actor.permissions.includes(p))
        )
          throw new AppError("forbidden", "You cannot assign a role more powerful than your own");
        await setMemberRole(actor, req.params.userId, b.roleId);
      }
      if (b.teamId !== undefined) await setMemberTeam(actor, req.params.userId, b.teamId);
      return { ok: true };
    },
  );
  app.delete<{ Params: { userId: string } }>(
    "/staff/:userId",
    { schema: doc("Staff", "Remove a staff member") },
    async (req) => {
      const actor = requireActor(req);
      if (actor.userId === req.params.userId)
        throw new AppError("bad_request", "You cannot remove yourself");
      await removeMember(actor, req.params.userId);
      return { ok: true };
    },
  );

  app.get("/teams", { schema: doc("Staff", "List teams") }, async (req) =>
    listTeams(requireActor(req)),
  );
  const teamBody = z.object({
    name: z.string().trim().min(1).max(40),
    description: z.string().max(200).optional(),
  });
  app.post(
    "/teams",
    { schema: doc("Staff", "Create a team", { body: teamBody }) },
    async (req, reply) =>
      reply.status(201).send(await createTeam(requireActor(req), parse(teamBody, req.body))),
  );
  app.delete("/teams/:id", { schema: doc("Staff", "Delete a team") }, async (req) => {
    await deleteTeam(requireActor(req), parse(id, req.params).id);
    return { ok: true };
  });

  app.get("/roles", { schema: doc("Staff", "List roles") }, async (req) => ({
    roles: await listRoles(requireActor(req)),
    allPermissions: PERMISSIONS,
  }));
  const roleBody = z.object({
    name: z.string().trim().min(1).max(40),
    permissions: z.array(z.string()).max(50),
  });
  app.post(
    "/roles",
    { schema: doc("Staff", "Create a custom role", { body: roleBody }) },
    async (req, reply) =>
      reply.status(201).send(await createRole(requireActor(req), parse(roleBody, req.body))),
  );
  const rolePatch = roleBody.partial();
  app.patch(
    "/roles/:id",
    { schema: doc("Staff", "Edit a custom role", { body: rolePatch }) },
    async (req) =>
      updateRole(requireActor(req), parse(id, req.params).id, parse(rolePatch, req.body)),
  );
  app.delete("/roles/:id", { schema: doc("Staff", "Delete a custom role") }, async (req) => {
    await deleteRole(requireActor(req), parse(id, req.params).id);
    return { ok: true };
  });

  // ---- Categories -----------------------------------------------------------------------------
  app.get("/categories", { schema: doc("Settings", "List ticket categories") }, async (req) => {
    const a = requireActor(req);
    authorize(a, "tickets.read");
    return prisma.category.findMany({
      where: { workspaceId: a.workspaceId },
      orderBy: { name: "asc" },
    });
  });
  const catBody = z.object({
    name: z.string().trim().min(1).max(40),
    description: z.string().max(200).optional(),
    formFields: z
      .array(
        z.object({
          key: z.string().regex(/^[a-z0-9_]{1,30}$/),
          label: z.string().max(80),
          required: z.boolean().default(false),
        }),
      )
      .max(10)
      .optional(),
  });
  app.post(
    "/categories",
    { schema: doc("Settings", "Create a category (with optional form fields)", { body: catBody }) },
    async (req, reply) => {
      const a = requireActor(req);
      authorize(a, "settings.manage");
      const b = parse(catBody, req.body);
      return reply.status(201).send(
        await prisma.category.create({
          data: {
            workspaceId: a.workspaceId,
            name: b.name,
            description: b.description,
            formFields: b.formFields ?? [],
          },
        }),
      );
    },
  );
  app.patch(
    "/categories/:id",
    { schema: doc("Settings", "Edit a category", { body: catBody.partial() }) },
    async (req) => {
      const a = requireActor(req);
      authorize(a, "settings.manage");
      const b = parse(catBody.partial(), req.body);
      const res = await prisma.category.updateMany({
        where: { id: parse(id, req.params).id, workspaceId: a.workspaceId },
        data: b,
      });
      if (res.count === 0) throw notFound("Category");
      return { ok: true };
    },
  );
  app.delete("/categories/:id", { schema: doc("Settings", "Delete a category") }, async (req) => {
    const a = requireActor(req);
    authorize(a, "settings.manage");
    const res = await prisma.category.deleteMany({
      where: { id: parse(id, req.params).id, workspaceId: a.workspaceId },
    });
    if (res.count === 0) throw notFound("Category");
    return { ok: true };
  });

  // ---- Analytics, audit, notifications --------------------------------------------------------
  app.get(
    "/analytics/overview",
    { schema: doc("Analytics", "Dashboard overview statistics") },
    async (req) => overview(requireActor(req)),
  );
  app.get(
    "/analytics/trends",
    { schema: doc("Analytics", "Time series, workload and category breakdowns") },
    async (req) =>
      trends(requireActor(req), Number((req.query as { days?: string }).days ?? 30) || 30),
  );
  app.get("/audit", { schema: doc("Analytics", "Workspace audit log") }, async (req) => {
    const a = requireActor(req);
    authorize(a, "audit.read");
    const { page, pageSize } = pageParams(req.query as Record<string, unknown>);
    return listAudit(a.workspaceId, page, pageSize);
  });
  app.get("/notifications", { schema: doc("Notifications", "My notifications") }, async (req) => {
    const a = requireActor(req);
    if (!a.userId) throw new AppError("bad_request", "Notifications are per user");
    return listNotifications(a.userId);
  });
  app.post(
    "/notifications/read",
    { schema: doc("Notifications", "Mark all my notifications read") },
    async (req) => {
      const a = requireActor(req);
      if (!a.userId) throw new AppError("bad_request", "Notifications are per user");
      await markNotificationsRead(a.userId);
      return { ok: true };
    },
  );

  // ---- API keys & webhooks --------------------------------------------------------------------
  app.get("/api-keys", { schema: doc("Integrations", "List API keys") }, async (req) =>
    listApiKeys(requireActor(req)),
  );
  const keyBody = z.object({
    name: z.string().trim().min(1).max(60),
    scopes: z.array(z.string()).min(1).max(50),
  });
  app.post(
    "/api-keys",
    { schema: doc("Integrations", "Create an API key (shown once)", { body: keyBody }) },
    async (req, reply) =>
      reply.status(201).send(await createApiKey(requireActor(req), parse(keyBody, req.body))),
  );
  app.delete("/api-keys/:id", { schema: doc("Integrations", "Revoke an API key") }, async (req) => {
    const { revokeApiKey } = await import("@openmodmail/core");
    await revokeApiKey(requireActor(req), parse(id, req.params).id);
    return { ok: true };
  });

  app.get("/webhooks", { schema: doc("Integrations", "List webhooks") }, async (req) => ({
    webhooks: await listWebhooks(requireActor(req)),
    events: WEBHOOK_EVENTS,
  }));
  const hookBody = z.object({
    url: z.string().url().max(500),
    events: z.array(z.string()).min(1).max(20),
  });
  app.post(
    "/webhooks",
    { schema: doc("Integrations", "Create a webhook (secret shown once)", { body: hookBody }) },
    async (req, reply) => {
      const b = parse(hookBody, req.body);
      if (b.events.some((e) => e !== "*" && !(WEBHOOK_EVENTS as readonly string[]).includes(e)))
        throw new AppError("bad_request", "Unknown event");
      return reply.status(201).send(await createWebhook(requireActor(req), b));
    },
  );
  const hookPatch = z.object({
    url: z.string().url().max(500).optional(),
    events: z.array(z.string()).min(1).optional(),
    active: z.boolean().optional(),
  });
  app.patch(
    "/webhooks/:id",
    { schema: doc("Integrations", "Edit a webhook", { body: hookPatch }) },
    async (req) => {
      await updateWebhook(requireActor(req), parse(id, req.params).id, parse(hookPatch, req.body));
      return { ok: true };
    },
  );
  app.delete("/webhooks/:id", { schema: doc("Integrations", "Delete a webhook") }, async (req) => {
    await deleteWebhook(requireActor(req), parse(id, req.params).id);
    return { ok: true };
  });
  app.get(
    "/webhooks/:id/deliveries",
    { schema: doc("Integrations", "Recent deliveries") },
    async (req) => listWebhookDeliveries(requireActor(req), parse(id, req.params).id),
  );

  // ---- Settings, branding, Discord --------------------------------------------------------------
  app.get(
    "/settings",
    { schema: doc("Settings", "Workspace settings and branding") },
    async (req) => {
      const a = requireActor(req);
      const ws = await prisma.workspace.findUniqueOrThrow({
        where: { id: a.workspaceId },
        select: { id: true, name: true, slug: true, settings: true, branding: true },
      });
      return ws;
    },
  );
  const settingsBody = z.object({
    name: z.string().trim().min(1).max(60).optional(),
    settings: z
      .object({
        autoCloseDays: z.number().int().min(0).max(365).optional(),
        retentionDays: z.number().int().min(0).max(3650).optional(),
        welcomeMessage: z.string().max(1000).optional(),
        closeMessage: z.string().max(1000).optional(),
        botStatus: z
          .object({
            state: z.enum(["online", "idle", "dnd", "invisible"]),
            activity: z.enum(["custom", "playing", "watching", "listening", "competing"]),
            text: z.string().trim().max(128),
          })
          .optional(),
      })
      .optional(),
    branding: z
      .object({
        name: z.string().trim().max(60).optional(),
        accentColor: color.optional(),
        logoUrl: assetUrl.nullable().optional(),
        bannerUrl: assetUrl.nullable().optional(),
      })
      .optional(),
  });
  app.patch(
    "/settings",
    {
      schema: doc("Settings", "Update workspace settings / branding (logo, banner, accent color)", {
        body: settingsBody,
      }),
    },
    async (req) => {
      const a = requireActor(req);
      authorize(a, "settings.manage");
      const b = parse(settingsBody, req.body);
      const cur = await prisma.workspace.findUniqueOrThrow({ where: { id: a.workspaceId } });
      const ws = await prisma.workspace.update({
        where: { id: a.workspaceId },
        data: {
          ...(b.name ? { name: b.name } : {}),
          ...(b.settings ? { settings: { ...(cur.settings as object), ...b.settings } } : {}),
          ...(b.branding ? { branding: { ...(cur.branding as object), ...b.branding } } : {}),
        },
        select: { id: true, name: true, slug: true, settings: true, branding: true },
      });
      await audit(a, "settings.updated", a.workspaceId, { keys: Object.keys(b) });
      if (b.branding || b.settings?.botStatus)
        await emitEvent({
          type: "workspace.branding_updated",
          workspaceId: a.workspaceId,
          data: {},
        });
      return ws;
    },
  );

  app.get(
    "/integrations",
    { schema: doc("Integrations", "Integration status (Discord, API, webhooks)") },
    async (req) => {
      const a = requireActor(req);
      authorize(a, "integrations.manage");
      const [integrations, guilds, keys, hooks] = await Promise.all([
        prisma.integration.findMany({
          where: { workspaceId: a.workspaceId },
          select: { type: true, status: true, lastError: true, updatedAt: true },
        }),
        prisma.guildLink.findMany({ where: { workspaceId: a.workspaceId } }),
        prisma.apiKey.count({ where: { workspaceId: a.workspaceId, revokedAt: null } }),
        prisma.webhook.count({ where: { workspaceId: a.workspaceId, active: true } }),
      ]);
      return {
        integrations,
        guilds,
        catalog: listIntegrations(),
        apiKeys: keys,
        webhooks: hooks,
        discordConfigured: Boolean(app.env.DISCORD_TOKEN),
      };
    },
  );
  const guildPatch = z.object({
    ticketCategoryId: z.string().nullable().optional(),
    roleMappings: z.record(z.string(), z.string()).optional(),
  });
  app.patch(
    "/guilds/:id",
    {
      schema: doc(
        "Integrations",
        "Configure a linked Discord server (ticket category, role mapping)",
        { body: guildPatch },
      ),
    },
    async (req) => {
      const a = requireActor(req);
      authorize(a, "integrations.manage");
      const b = parse(guildPatch, req.body);
      if (b.roleMappings) {
        const roleIds = [...new Set(Object.values(b.roleMappings))];
        const roles = await prisma.role.findMany({
          where: { id: { in: roleIds }, workspaceId: a.workspaceId },
        });
        if (roles.length !== roleIds.length)
          throw new AppError("bad_request", "Unknown role in mapping");
        // Mapping a Discord role grants its permissions to everyone holding it: require that you hold them too.
        if (roles.some((r) => r.permissions.some((p) => !a.permissions.includes(p))))
          throw new AppError("forbidden", "You cannot map roles more powerful than your own");
      }
      const guildId = parse(id, req.params).id;
      const res = await prisma.guildLink.updateMany({
        where: { id: guildId, workspaceId: a.workspaceId },
        data: b,
      });
      if (res.count === 0) throw notFound("Server");
      await audit(a, "guild.updated", guildId);
      return { ok: true };
    },
  );

  app.post(
    "/messages/:id/retry",
    { schema: doc("Tickets", "Retry delivery of a failed message") },
    async (req) => {
      const a = requireActor(req);
      authorize(a, "tickets.reply");
      const m = await prisma.message.findFirst({
        where: { id: parse(id, req.params).id, ticket: { workspaceId: a.workspaceId } },
        select: { id: true },
      });
      if (!m) throw notFound("Message");
      await retryMessage(m.id);
      return { ok: true };
    },
  );
}
