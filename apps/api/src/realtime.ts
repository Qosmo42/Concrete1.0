/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import type { FastifyInstance } from "fastify";
import { Server } from "socket.io";
import { actorFromApiKey, getEventBus, type Actor, type DomainEvent } from "@openmodmail/core";
import { prisma } from "@openmodmail/database";
import { SESSION_COOKIE, findSession } from "./auth/sessions";
import { actorForUser } from "./auth/service";

interface SocketData {
  actor: Actor;
  userId?: string;
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (header ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

/**
 * Socket.IO server. Every connection is authenticated (session cookie or API key), Origin-checked for
 * cookie auth (prevents cross-site WebSocket hijacking), and may only join rooms its permissions allow.
 */
export async function attachRealtime(app: FastifyInstance): Promise<Server> {
  const env = app.env;
  const origins = new Set([
    new URL(env.APP_URL).origin,
    ...env.ALLOWED_ORIGINS.split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    ...(env.NODE_ENV === "production" ? [] : ["http://localhost:5173", "http://127.0.0.1:5173"]),
  ]);
  const io = new Server(app.server, {
    cors: { origin: [...origins], credentials: true },
    serveClient: false,
  });
  const online = new Map<string, { name: string; count: number }>();

  io.use(async (socket, next) => {
    try {
      const auth = socket.handshake.auth as { token?: string } | undefined;
      let actor: Actor | null = null;
      let userId: string | undefined;
      if (auth?.token) {
        actor = await actorFromApiKey(auth.token);
      } else {
        const origin = socket.handshake.headers.origin;
        if (origin && !origins.has(origin)) return next(new Error("forbidden"));
        const token = parseCookies(socket.handshake.headers.cookie)[SESSION_COOKIE];
        const session = token ? await findSession(token) : null;
        if (session) {
          actor = (await actorForUser(session.user)).actor;
          userId = session.userId;
        }
      }
      if (!actor) return next(new Error("unauthorized"));
      socket.data = { actor, userId } satisfies SocketData;
      next();
    } catch {
      next(new Error("unauthorized"));
    }
  });

  const broadcastPresence = (workspaceId: string) => {
    const list = [...online.entries()].map(([userId, v]) => ({ userId, name: v.name }));
    io.to(`ws:${workspaceId}`).emit("presence", list);
  };

  io.on("connection", (socket) => {
    const { actor, userId } = socket.data as SocketData;
    if (actor.permissions.includes("tickets.read")) void socket.join(`ws:${actor.workspaceId}`);
    if (userId) {
      void socket.join(`user:${userId}`);
      const cur = online.get(userId);
      online.set(userId, { name: actor.name, count: (cur?.count ?? 0) + 1 });
      broadcastPresence(actor.workspaceId);
    }

    socket.on("ticket:subscribe", async (ticketId: unknown, ack?: (ok: boolean) => void) => {
      const ok =
        typeof ticketId === "string" &&
        actor.permissions.includes("tickets.read") &&
        Boolean(
          await prisma.ticket.findFirst({
            where: { id: ticketId, workspaceId: actor.workspaceId },
            select: { id: true },
          }),
        );
      if (ok) await socket.join(`ticket:${ticketId as string}`);
      ack?.(ok);
    });
    socket.on("ticket:unsubscribe", (ticketId: unknown) => {
      if (typeof ticketId === "string") void socket.leave(`ticket:${ticketId}`);
    });

    socket.on("disconnect", () => {
      if (!userId) return;
      const cur = online.get(userId);
      if (cur && cur.count > 1) online.set(userId, { ...cur, count: cur.count - 1 });
      else online.delete(userId);
      broadcastPresence(actor.workspaceId);
    });
  });

  await getEventBus().subscribe((e: DomainEvent) => {
    if (e.type === "notification.created") {
      const ids = (e.data.userIds as string[] | undefined) ?? [];
      for (const id of ids)
        io.to(`user:${id}`).emit("event", {
          type: e.type,
          data: { title: e.data.title, body: e.data.body },
        });
      return;
    }
    const payload = { type: e.type, ticketId: e.ticketId, data: e.data };
    io.to(`ws:${e.workspaceId}`).emit("event", payload);
    if (e.ticketId)
      io.to(`ticket:${e.ticketId}`).except(`ws:${e.workspaceId}`).emit("event", payload);
  });
  return io;
}
