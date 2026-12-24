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
import { TICKET_PRIORITIES, TICKET_STATUSES } from "@openmodmail/shared";
import {
  AppError,
  assignTicket,
  claimTicket,
  closeTicket,
  deleteTicket,
  getTicket,
  listMessages,
  listTicketEvents,
  listTickets,
  markTicketRead,
  postStaffMessage,
  reopenTicket,
  unclaimTicket,
  updateTicket,
  authorize,
} from "@openmodmail/core";
import { requireActor } from "../app";
import { doc, pageParams, parse } from "../lib/http";

const attachment = z.object({
  filename: z.string().min(1).max(200),
  url: z.string().url().max(500),
  contentType: z.string().max(100).nullish(),
  size: z.number().int().nonnegative().nullish(),
});
const replyBody = z.object({
  content: z.string().max(4000).default(""),
  internal: z.boolean().optional(),
  attachments: z.array(attachment).max(10).optional(),
});
const patchBody = z.object({
  priority: z.enum(TICKET_PRIORITIES).optional(),
  status: z.enum(TICKET_STATUSES).optional(),
  subject: z.string().trim().min(1).max(200).optional(),
  tags: z.array(z.string().max(30)).max(20).optional(),
  categoryId: z.string().nullable().optional(),
});
const assignBody = z.object({
  userId: z.string().nullable().optional(),
  teamId: z.string().nullable().optional(),
});
const idParam = z.object({ id: z.string().min(1) });

export async function ticketRoutes(app: FastifyInstance) {
  const uploadPrefix = `${app.env.APP_URL}/api/v1/uploads/`;

  app.get(
    "/tickets",
    { schema: doc("Tickets", "List tickets (filter, search, paginate)") },
    async (req) => {
      const q = req.query as Record<string, string | undefined>;
      const status = q.status
        ? q.status
            .split(",")
            .filter((s): s is (typeof TICKET_STATUSES)[number] =>
              (TICKET_STATUSES as readonly string[]).includes(s),
            )
        : undefined;
      const priority = TICKET_PRIORITIES.find((p) => p === q.priority);
      return listTickets(requireActor(req), {
        status,
        priority,
        assignee: q.assignee,
        teamId: q.teamId,
        categoryId: q.categoryId,
        customerId: q.customerId,
        tag: q.tag,
        q: q.q?.slice(0, 100),
        ...pageParams(q),
      });
    },
  );

  app.get("/tickets/:id", { schema: doc("Tickets", "Get a ticket") }, async (req) =>
    getTicket(requireActor(req), parse(idParam, req.params).id),
  );

  app.patch(
    "/tickets/:id",
    {
      schema: doc("Tickets", "Update priority, status, subject, tags or category", {
        body: patchBody,
      }),
    },
    async (req) =>
      updateTicket(requireActor(req), parse(idParam, req.params).id, parse(patchBody, req.body)),
  );

  app.get(
    "/tickets/:id/messages",
    { schema: doc("Tickets", "List messages in a ticket") },
    async (req) => {
      const q = req.query as { before?: string; limit?: string };
      return listMessages(requireActor(req), parse(idParam, req.params).id, {
        before: q.before,
        limit: q.limit ? Number(q.limit) : undefined,
      });
    },
  );

  app.get("/tickets/:id/events", { schema: doc("Tickets", "Ticket audit history") }, async (req) =>
    listTicketEvents(requireActor(req), parse(idParam, req.params).id),
  );

  app.post(
    "/tickets/:id/reply",
    {
      schema: doc(
        "Tickets",
        "Reply to the customer (or add an internal note). Supports Idempotency-Key.",
        { body: replyBody },
      ),
    },
    async (req, reply) => {
      const actor = requireActor(req);
      const body = parse(replyBody, req.body);
      if (body.attachments?.some((a) => !a.url.startsWith(uploadPrefix)))
        throw new AppError(
          "bad_request",
          "Attachments must be uploaded through /api/v1/uploads first",
        );
      const key = req.headers["idempotency-key"];
      if (typeof key === "string" && (key.length < 8 || key.length > 100))
        throw new AppError("bad_request", "Idempotency-Key must be 8-100 characters");
      const { message, duplicate } = await postStaffMessage(actor, parse(idParam, req.params).id, {
        content: body.content,
        internal: body.internal,
        attachments: body.attachments,
        source: actor.kind === "apiKey" ? "API" : "DASHBOARD",
        idempotencyKey: typeof key === "string" ? key : undefined,
      });
      return reply.status(duplicate ? 200 : 201).send(message);
    },
  );

  app.post("/tickets/:id/claim", { schema: doc("Tickets", "Claim a ticket") }, async (req) =>
    claimTicket(requireActor(req), parse(idParam, req.params).id),
  );
  app.post("/tickets/:id/unclaim", { schema: doc("Tickets", "Release a ticket") }, async (req) =>
    unclaimTicket(requireActor(req), parse(idParam, req.params).id),
  );
  app.post("/tickets/:id/close", { schema: doc("Tickets", "Close a ticket") }, async (req) =>
    closeTicket(requireActor(req), parse(idParam, req.params).id),
  );
  app.post("/tickets/:id/reopen", { schema: doc("Tickets", "Reopen a ticket") }, async (req) =>
    reopenTicket(requireActor(req), parse(idParam, req.params).id),
  );
  app.post(
    "/tickets/:id/assign",
    {
      schema: doc("Tickets", "Assign or transfer to a staff member and/or team", {
        body: assignBody,
      }),
    },
    async (req) =>
      assignTicket(requireActor(req), parse(idParam, req.params).id, parse(assignBody, req.body)),
  );

  app.post(
    "/tickets/:id/read",
    { schema: doc("Tickets", "Mark a ticket as read for the current user") },
    async (req) => {
      const actor = requireActor(req);
      authorize(actor, "tickets.read");
      if (!actor.userId) throw new AppError("bad_request", "Only user sessions have read state");
      await markTicketRead(actor.userId, actor.workspaceId, parse(idParam, req.params).id);
      return { ok: true };
    },
  );

  app.delete(
    "/tickets/:id",
    { schema: doc("Tickets", "Permanently delete a ticket") },
    async (req, reply) => {
      await deleteTicket(requireActor(req), parse(idParam, req.params).id);
      return reply.status(204).send();
    },
  );
}
