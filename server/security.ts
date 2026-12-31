import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";

export const API_TOKEN_HEADER = "x-opensky-token";

export interface ApiSecurityOptions {
  getAuthToken: () => string;
  getAllowedOrigins: () => Set<string>;
  getAllowedHosts: () => Set<string>;
}

function timingSafeMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Strict local loopback security guard mounted BEFORE body parsers and BEFORE every `/api/*` route.
 *
 * Enforces:
 * 1. Exact Host allowlist (blocks DNS rebinding)
 * 2. Exact Origin allowlist with zero CORS headers for untrusted/null/other-port origins
 * 3. Constant-time per-launch random token authentication on every `/api/*` endpoint
 * 4. Strict `application/json` Content-Type requirement on state-changing HTTP methods (blocks simple-request CSRF)
 */
export function createApiSecurityMiddleware(options: ApiSecurityOptions) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const hostHeader = (req.headers.host || "").trim().toLowerCase();
    const allowedHosts = options.getAllowedHosts();
    if (!hostHeader || !allowedHosts.has(hostHeader)) {
      res.status(403).json({
        error: "Forbidden host header.",
        code: "invalid_host",
      });
      return;
    }

    const originHeader = typeof req.headers.origin === "string" ? req.headers.origin.trim() : "";
    const allowedOrigins = options.getAllowedOrigins();

    if (originHeader) {
      if (originHeader === "null" || !allowedOrigins.has(originHeader)) {
        res.status(403).json({
          error: "Forbidden request origin.",
          code: "invalid_origin",
        });
        return;
      }

      res.setHeader("Access-Control-Allow-Origin", originHeader);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Headers", `Content-Type, ${API_TOKEN_HEADER}`);
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
    }

    if (req.method === "OPTIONS") {
      if (!originHeader) {
        res.status(403).json({ error: "Missing origin for preflight.", code: "invalid_origin" });
        return;
      }
      res.status(204).end();
      return;
    }

    const providedToken = req.header(API_TOKEN_HEADER) || "";
    const expectedToken = options.getAuthToken();
    if (!providedToken || !expectedToken || !timingSafeMatch(providedToken, expectedToken)) {
      res.status(401).json({
        error: "Unauthorized local API request.",
        code: "unauthorized",
      });
      return;
    }

    if (["POST", "PUT", "PATCH", "DELETE"].includes(req.method.toUpperCase())) {
      const ct = (req.headers["content-type"] || "").toLowerCase();
      if (!ct.startsWith("application/json")) {
        res.status(415).json({
          error: "Content-Type must be application/json.",
          code: "unsupported_media_type",
        });
        return;
      }
    }

    next();
  };
}

export function buildCspHeader(opts: { devMode: boolean }): string {
  const scriptSrc = opts.devMode ? "'self' 'unsafe-inline'" : "'self'";
  const connectSrc = opts.devMode
    ? "'self' ws://127.0.0.1:5173 http://127.0.0.1:5173 wss://www.orgo.ai"
    : "'self' wss://www.orgo.ai";

  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "media-src 'self' blob:",
    `connect-src ${connectSrc}`,
    "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
  ].join("; ");
}
