/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { prisma } from "@openmodmail/database";
import { AppError } from "@openmodmail/core";
import { doc, parse } from "../lib/http";
import { sendPasswordReset } from "../lib/mail";
import {
  SESSION_COOKIE,
  createSession,
  findSession,
  revokeAllSessions,
  revokeSession,
} from "../auth/sessions";
import {
  actorForUser,
  changePassword,
  createPasswordReset,
  loginWithPassword,
  registerUser,
  resetPassword,
  upsertDiscordUser,
  linkDiscord,
  unlinkDiscord,
} from "../auth/service";

const email = z.string().email().max(200);
const registerBody = z.object({
  email,
  password: z.string().min(1).max(200),
  displayName: z.string().trim().min(1).max(60),
});
const loginBody = z.object({ email, password: z.string().min(1).max(200) });

function setSessionCookie(app: FastifyInstance, reply: FastifyReply, token: string) {
  reply.setCookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: app.env.NODE_ENV === "production" && app.env.APP_URL.startsWith("https"),
    path: "/",
    maxAge: app.env.SESSION_TTL_DAYS * 86_400,
  });
}

async function me(req: FastifyRequest) {
  const s = req.session;
  if (!s) throw new AppError("unauthorized", "Authentication required");
  const { actor, membership } = await actorForUser(s.user);
  return {
    user: {
      id: s.user.id,
      email: s.user.email,
      displayName: s.user.displayName,
      avatarUrl: s.user.avatarUrl,
      discordLinked: Boolean(s.user.discordId),
      discordUsername: s.user.discordUsername,
      alias: s.user.alias,
      preferences: s.user.preferences,
    },
    workspace: membership?.workspace ?? null,
    role: membership
      ? { id: membership.role.id, name: membership.role.name, systemKey: membership.role.systemKey }
      : null,
    permissions: actor?.permissions ?? [],
    csrfToken: s.csrfToken,
    sessionId: s.id,
  };
}

export async function authRoutes(app: FastifyInstance) {
  const env = app.env;
  const authLimit = { rateLimit: { max: env.AUTH_RATE_LIMIT_MAX, timeWindow: "1 minute" } };

  app.get(
    "/auth/config",
    { config: { public: true }, schema: { tags: ["Auth"], summary: "Public auth options" } },
    async () => ({
      registrationEnabled: env.REGISTRATION_ENABLED || (await prisma.user.count()) === 0,
      discordEnabled: Boolean(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET),
      setupRequired: (await prisma.user.count()) === 0,
    }),
  );

  app.post(
    "/auth/register",
    {
      config: { public: true, ...authLimit },
      schema: doc("Auth", "Register an account (first account becomes Owner)", {
        body: registerBody,
        secure: false,
      }),
    },
    async (req, reply) => {
      const body = parse(registerBody, req.body);
      const user = await registerUser(body, env.REGISTRATION_ENABLED);
      const { token } = await createSession(user.id, env.SESSION_TTL_DAYS, {
        ip: req.ip,
        userAgent: req.headers["user-agent"],
      });
      setSessionCookie(app, reply, token);
      req.session = await findSession(token);
      return reply.status(201).send(await me(req));
    },
  );

  app.post(
    "/auth/login",
    {
      config: { public: true, ...authLimit },
      schema: doc("Auth", "Log in with email and password", { body: loginBody, secure: false }),
    },
    async (req, reply) => {
      const body = parse(loginBody, req.body);
      const user = await loginWithPassword(body.email, body.password);
      const { token, session } = await createSession(user.id, env.SESSION_TTL_DAYS, {
        ip: req.ip,
        userAgent: req.headers["user-agent"],
      });
      setSessionCookie(app, reply, token);
      req.session = { ...session, user };
      return me(req);
    },
  );

  app.post(
    "/auth/logout",
    { schema: doc("Auth", "Log out and revoke the current session") },
    async (req, reply) => {
      if (req.session) await revokeSession(req.session.id, req.session.userId);
      reply.clearCookie(SESSION_COOKIE, { path: "/" });
      return { ok: true };
    },
  );

  app.get("/auth/me", { schema: doc("Auth", "Current user, role and permissions") }, async (req) =>
    me(req),
  );

  const forgotBody = z.object({ email });
  app.post(
    "/auth/forgot-password",
    {
      config: { public: true, ...authLimit },
      schema: doc("Auth", "Request a password reset link", { body: forgotBody, secure: false }),
    },
    async (req) => {
      const { email: addr } = parse(forgotBody, req.body);
      // Run in the background so response time does not reveal whether the account exists.
      void (async () => {
        try {
          const token = await createPasswordReset(addr);
          if (!token) return;
          const link = `${env.APP_URL}/reset-password?token=${token}`;
          const sent = await sendPasswordReset(env, addr, link);
          // Without SMTP the operator can copy the link from the server log.
          if (!sent) req.log.warn(`SMTP not configured. Password reset link for ${addr}: ${link}`);
        } catch (e) {
          req.log.error(e, "password reset request failed");
        }
      })();
      return { ok: true }; // identical response whether or not the account exists
    },
  );

  const resetBody = z.object({
    token: z.string().min(10).max(200),
    password: z.string().min(1).max(200),
  });
  app.post(
    "/auth/reset-password",
    {
      config: { public: true, ...authLimit },
      schema: doc("Auth", "Set a new password using a reset token", {
        body: resetBody,
        secure: false,
      }),
    },
    async (req) => {
      const b = parse(resetBody, req.body);
      await resetPassword(b.token, b.password);
      return { ok: true };
    },
  );

  const pwBody = z.object({
    currentPassword: z.string().max(200),
    newPassword: z.string().max(200),
  });
  app.post(
    "/auth/password",
    { schema: doc("Auth", "Change password (revokes other sessions)", { body: pwBody }) },
    async (req) => {
      if (!req.session) throw new AppError("unauthorized", "Session required");
      const b = parse(pwBody, req.body);
      await changePassword(req.session.userId, b.currentPassword, b.newPassword);
      await revokeAllSessions(req.session.userId, req.session.id);
      return { ok: true };
    },
  );

  app.get("/auth/sessions", { schema: doc("Auth", "List my active sessions") }, async (req) => {
    if (!req.session) throw new AppError("unauthorized", "Session required");
    const rows = await prisma.session.findMany({
      where: { userId: req.session.userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastUsedAt: "desc" },
      select: { id: true, ip: true, userAgent: true, createdAt: true, lastUsedAt: true },
    });
    return rows.map((r) => ({ ...r, current: r.id === req.session?.id }));
  });

  app.delete<{ Params: { id: string } }>(
    "/auth/sessions/:id",
    { schema: doc("Auth", "Revoke one of my sessions") },
    async (req) => {
      if (!req.session) throw new AppError("unauthorized", "Session required");
      await revokeSession(req.params.id, req.session.userId);
      return { ok: true };
    },
  );

  const profileBody = z.object({
    displayName: z.string().trim().min(1).max(60),
    /** Optional hidden name shown to customers instead of the real display name. null/empty clears it. */
    alias: z.string().trim().max(60).nullish(),
  });
  app.patch(
    "/auth/profile",
    { schema: doc("Auth", "Update my profile", { body: profileBody }) },
    async (req) => {
      if (!req.session) throw new AppError("unauthorized", "Session required");
      const b = parse(profileBody, req.body);
      // Only touch the alias when the client sent the key, so older clients don't clear it.
      const data = {
        displayName: b.displayName,
        ...(b.alias !== undefined ? { alias: b.alias ? b.alias : null } : {}),
      };
      await prisma.user.update({ where: { id: req.session.userId }, data });
      req.session = { ...req.session, user: { ...req.session.user, ...data } };
      return me(req);
    },
  );

  app.delete("/auth/discord", { schema: doc("Auth", "Unlink my Discord account") }, async (req) => {
    if (!req.session) throw new AppError("unauthorized", "Session required");
    await unlinkDiscord(req.session.userId);
    req.session = {
      ...req.session,
      user: { ...req.session.user, discordId: null, discordUsername: null },
    };
    return me(req);
  });

  const prefsBody = z.object({
    theme: z.enum(["dark", "light", "system"]).optional(),
    sidebarCollapsed: z.boolean().optional(),
    discordDm: z.boolean().optional(),
    notifications: z.record(z.string(), z.boolean()).optional(),
  });
  app.patch(
    "/auth/preferences",
    { schema: doc("Auth", "Update my preferences (theme, notifications)", { body: prefsBody }) },
    async (req) => {
      if (!req.session) throw new AppError("unauthorized", "Session required");
      const b = parse(prefsBody, req.body);
      const merged = { ...(req.session.user.preferences as object), ...b };
      const u = await prisma.user.update({
        where: { id: req.session.userId },
        data: { preferences: merged },
      });
      req.session = { ...req.session, user: u };
      return me(req);
    },
  );

  // ---- Discord OAuth2 -------------------------------------------------------------------------
  const redirectUri = `${env.APP_URL}/api/v1/auth/discord/callback`;
  app.get(
    "/auth/discord",
    {
      config: { public: true, ...authLimit },
      schema: { tags: ["Auth"], summary: "Start Discord OAuth2 login" },
    },
    async (_req, reply) => {
      if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET)
        throw new AppError("bad_request", "Discord login is not configured");
      const state = randomBytes(16).toString("base64url");
      reply.setCookie("om_oauth_state", state, {
        httpOnly: true,
        sameSite: "lax",
        signed: true,
        path: "/",
        maxAge: 600,
        secure: env.APP_URL.startsWith("https"),
      });
      const url = new URL("https://discord.com/oauth2/authorize");
      url.search = new URLSearchParams({
        client_id: env.DISCORD_CLIENT_ID,
        redirect_uri: redirectUri,
        response_type: "code",
        scope: "identify",
        state,
        prompt: "none",
      }).toString();
      return reply.redirect(url.toString());
    },
  );

  app.get<{ Querystring: { code?: string; state?: string } }>(
    "/auth/discord/callback",
    {
      config: { public: true, ...authLimit },
      schema: { tags: ["Auth"], summary: "Discord OAuth2 callback" },
    },
    async (req, reply) => {
      const fail = (reason: string) =>
        reply.redirect(`${env.APP_URL}/auth/error?reason=${encodeURIComponent(reason)}`);
      const raw = req.cookies.om_oauth_state;
      const unsigned = raw ? req.unsignCookie(raw) : null;
      reply.clearCookie("om_oauth_state", { path: "/" });
      if (
        !unsigned?.valid ||
        !req.query.state ||
        unsigned.value !== req.query.state ||
        !req.query.code
      )
        return fail("invalid_state");
      try {
        const tokenRes = await fetch("https://discord.com/api/oauth2/token", {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            client_id: env.DISCORD_CLIENT_ID ?? "",
            client_secret: env.DISCORD_CLIENT_SECRET ?? "",
            grant_type: "authorization_code",
            code: req.query.code,
            redirect_uri: redirectUri,
          }),
          signal: AbortSignal.timeout(10_000),
        });
        if (!tokenRes.ok) return fail("token_exchange_failed");
        const { access_token } = (await tokenRes.json()) as { access_token: string };
        const meRes = await fetch("https://discord.com/api/users/@me", {
          headers: { authorization: `Bearer ${access_token}` },
          signal: AbortSignal.timeout(10_000),
        });
        if (!meRes.ok) return fail("profile_fetch_failed");
        const profile = (await meRes.json()) as Parameters<typeof upsertDiscordUser>[0];
        // Already signed in? Then this is an explicit "link Discord" action, not a login.
        const sessionToken = req.cookies[SESSION_COOKIE];
        const current = sessionToken ? await findSession(sessionToken) : null;
        if (current) {
          await linkDiscord(current.userId, profile);
          return reply.redirect(`${env.APP_URL}/account/profile?discord=linked`);
        }
        const user = await upsertDiscordUser(profile);
        const { token } = await createSession(user.id, env.SESSION_TTL_DAYS, {
          ip: req.ip,
          userAgent: req.headers["user-agent"],
        });
        setSessionCookie(app, reply, token);
        return reply.redirect(env.APP_URL);
      } catch (e) {
        req.log.error(e);
        return fail("oauth_error");
      }
    },
  );
}
