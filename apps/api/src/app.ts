/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { timingSafeEqual } from "node:crypto";
import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import cookie from "@fastify/cookie";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import { Redis } from "ioredis";
import { createRateLimitStore } from "./lib/rateLimitStore";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import { ZodError } from "zod";
import type { Env } from "@openmodmail/config";
import { type Actor, AppError, actorFromApiKey, forbidden } from "@openmodmail/core";
import { SESSION_COOKIE, findSession } from "./auth/sessions";
import { actorForUser } from "./auth/service";
import { authRoutes } from "./routes/auth";
import { ticketRoutes } from "./routes/tickets";
import { adminRoutes } from "./routes/admin";
import { uploadRoutes } from "./routes/uploads";

type SessionRow = NonNullable<Awaited<ReturnType<typeof findSession>>>;

declare module "fastify" {
  interface FastifyRequest {
    actor: Actor | null;
    session: SessionRow | null;
    authKind: "session" | "apiKey" | null;
  }
  interface FastifyInstance {
    env: Env;
  }
  interface FastifyContextConfig {
    public?: boolean;
  }
}

const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** The authenticated workspace actor, or a 403 for signed-in users who have not been given access. */
export function requireActor(req: FastifyRequest): Actor {
  if (!req.actor)
    throw forbidden("Your account has no workspace access yet. Ask an administrator.");
  return req.actor;
}

const APP_VERSION = "0.1.0";

export async function buildApp(env: Env): Promise<FastifyInstance> {
  const app = Fastify({
    logger:
      env.NODE_ENV === "test"
        ? false
        : { level: "info", redact: ["req.headers.authorization", "req.headers.cookie"] },
    // Trust exactly N proxy hops (nginx = 1) so clients cannot spoof their IP via X-Forwarded-For.
    trustProxy:
      env.TRUST_PROXY === 0 ? false : (_addr: string, hop: number) => hop < env.TRUST_PROXY,
    bodyLimit: 1_048_576,
  });
  app.decorate("env", env);
  app.decorateRequest("actor", null);
  app.decorateRequest("session", null);
  app.decorateRequest("authKind", null);

  await app.register(cookie, { secret: env.SESSION_SECRET });
  // With several API replicas (Kubernetes) the request counters must be shared, or every extra
  // pod would multiply the limits. Without Redis the in-memory store is used (single instance).
  // If Redis fails at runtime the store counts locally instead of disabling the limit.
  let lastLimiterWarn = 0;
  const limiterRedis = env.REDIS_URL
    ? new Redis(env.REDIS_URL, {
        connectTimeout: 500,
        commandTimeout: 300,
        maxRetriesPerRequest: 1,
      })
    : undefined;
  if (limiterRedis) {
    const warn = (e: unknown) => {
      const now = Date.now();
      if (now - lastLimiterWarn < 30_000) return; // throttled: one line per 30 s
      lastLimiterWarn = now;
      app.log.warn(
        `rate limit store unavailable, counting locally: ${e instanceof Error ? e.message : "unknown"}`,
      );
    };
    limiterRedis.on("error", warn);
    app.addHook("onClose", async () => void limiterRedis.disconnect());
    await app.register(rateLimit, {
      global: true,
      max: 600,
      timeWindow: "1 minute",
      store: createRateLimitStore(limiterRedis, warn),
    });
  } else {
    await app.register(rateLimit, { global: true, max: 600, timeWindow: "1 minute" });
  }
  await app.register(multipart, {
    limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
  });
  await app.register(swagger, {
    openapi: {
      info: {
        title: "OpenModmail API",
        version: "1.0.0",
        contact: { name: "Rathio12", url: "https://github.com/Rathio12/OpenModmail" },
        license: {
          name: "OpenModmail License (Attribution, No-Resale)",
          url: "https://github.com/Rathio12/OpenModmail/blob/main/LICENSE",
        },
        description:
          "Authenticate with `Authorization: Bearer omk_...` (API key) or the dashboard session cookie.",
      },
      components: {
        securitySchemes: {
          apiKey: {
            type: "http",
            scheme: "bearer",
            description: "API key created under Settings > API",
          },
          cookieAuth: { type: "apiKey", in: "cookie", name: SESSION_COOKIE },
        },
      },
    },
  });
  await app.register(swaggerUi, { routePrefix: "/api/docs" });

  const appOrigin = new URL(env.APP_URL).origin;
  const allowedOrigins = new Set([
    appOrigin,
    ...env.ALLOWED_ORIGINS.split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    ...(env.NODE_ENV === "production" ? [] : ["http://localhost:5173", "http://127.0.0.1:5173"]),
  ]);

  // Authentication runs for every /api/v1 request; routes opt out with config.public.
  app.addHook("preHandler", async (req) => {
    if (!req.url.startsWith("/api/v1") || req.routeOptions.config.public) return;
    const header = req.headers.authorization;
    if (header?.startsWith("Bearer ")) {
      const actor = await actorFromApiKey(header.slice(7).trim());
      if (!actor) throw new AppError("unauthorized", "Invalid API key");
      req.actor = actor;
      req.authKind = "apiKey";
      return;
    }
    const token = req.cookies[SESSION_COOKIE];
    const session = token ? await findSession(token) : null;
    if (!session) throw new AppError("unauthorized", "Authentication required");
    // CSRF: cookie-authenticated, state-changing requests need the per-session token and a trusted Origin.
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      const sent = req.headers["x-csrf-token"];
      if (typeof sent !== "string" || !safeEqual(sent, session.csrfToken))
        throw forbidden("Missing or invalid CSRF token");
      const origin = req.headers.origin;
      if (origin && !allowedOrigins.has(origin)) throw forbidden("Untrusted origin");
    }
    req.session = session;
    req.authKind = "session";
    req.actor = (await actorForUser(session.user)).actor;
  });

  app.setErrorHandler((err: unknown, req, reply) => {
    if (err instanceof AppError) {
      return reply.status(err.status).send({
        error: {
          code: err.code,
          message: err.message,
          ...(err.details ? { details: err.details } : {}),
        },
      });
    }
    if (err instanceof ZodError) {
      return reply.status(400).send({ error: { code: "bad_request", message: "Invalid request" } });
    }
    const e = err as { statusCode?: number; message?: string; code?: string };
    if (e.statusCode && e.statusCode < 500) {
      return reply.status(e.statusCode).send({
        error: {
          code: e.statusCode === 429 ? "rate_limited" : "bad_request",
          message: e.message ?? "Request failed",
        },
      });
    }
    req.log.error(err);
    return reply
      .status(500)
      .send({ error: { code: "internal", message: "Internal server error" } });
  });
  app.setNotFoundHandler((_req, reply) =>
    reply.status(404).send({ error: { code: "not_found", message: "Route not found" } }),
  );

  await app.register(
    async (v1) => {
      v1.get(
        "/health",
        { config: { public: true }, schema: { tags: ["System"], summary: "Health check" } },
        async () => ({ status: "ok" }),
      );
      v1.get(
        "/about",
        {
          config: { public: true },
          schema: { tags: ["System"], summary: "Project and version information" },
        },
        async () => ({
          name: "OpenModmail",
          version: APP_VERSION,
          originalAuthor: "Rathio12",
          repository: "https://github.com/Rathio12/OpenModmail",
          license: "OpenModmail License (Attribution, No-Resale)",
        }),
      );
      await v1.register(authRoutes);
      await v1.register(ticketRoutes);
      await v1.register(adminRoutes);
      await v1.register(uploadRoutes);
    },
    { prefix: "/api/v1" },
  );
  return app;
}
