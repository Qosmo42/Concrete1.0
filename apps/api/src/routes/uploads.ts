/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import { AppError, authorize } from "@openmodmail/core";
import { requireActor } from "../app";

const BLOCKED_EXT = new Set([
  ".html",
  ".htm",
  ".svg",
  ".js",
  ".mjs",
  ".xhtml",
  ".exe",
  ".bat",
  ".cmd",
  ".msi",
  ".scr",
  ".ps1",
  ".sh",
]);
const NAME_RE = /^[A-Za-z0-9_-]{20,64}(\.[a-z0-9]{1,10})?$/;

export async function uploadRoutes(app: FastifyInstance) {
  const dir = resolve(app.env.UPLOAD_DIR);
  await mkdir(dir, { recursive: true });

  app.post(
    "/uploads",
    {
      schema: {
        tags: ["Uploads"],
        summary: "Upload a file (multipart). Returns an attachment descriptor for /reply.",
        security: [{ apiKey: [] }, { cookieAuth: [] }],
      },
    },
    async (req, reply) => {
      const actor = requireActor(req);
      if (
        !actor.permissions.includes("tickets.reply") &&
        !actor.permissions.includes("settings.manage")
      )
        authorize(actor, "tickets.reply");
      const file = await req.file();
      if (!file) throw new AppError("bad_request", "No file provided");
      const ext = extname(file.filename).toLowerCase();
      if (BLOCKED_EXT.has(ext)) throw new AppError("bad_request", "This file type is not allowed");
      const buf = await file.toBuffer();
      if (file.file.truncated)
        throw new AppError("bad_request", `File exceeds ${app.env.MAX_UPLOAD_MB} MB`);
      const name = `${randomBytes(24).toString("base64url")}${ext.match(/^\.[a-z0-9]{1,10}$/) ? ext : ""}`;
      await writeFile(join(dir, name), buf);
      return reply.status(201).send({
        filename: file.filename.slice(0, 200),
        url: `${app.env.APP_URL}/api/v1/uploads/${name}`,
        contentType: file.mimetype,
        size: buf.length,
      });
    },
  );

  // Capability URL: the unguessable name is the credential, so Discord users can open attachments.
  app.get<{ Params: { name: string } }>(
    "/uploads/:name",
    {
      config: { public: true },
      schema: { tags: ["Uploads"], summary: "Download an uploaded file" },
    },
    async (req, reply) => {
      const { name } = req.params;
      if (!NAME_RE.test(name)) throw new AppError("not_found", "File not found");
      const path = join(dir, name);
      const info = await stat(path).catch(() => null);
      if (!info?.isFile()) throw new AppError("not_found", "File not found");
      return reply
        .header("content-type", "application/octet-stream")
        .header("content-disposition", "attachment")
        .header("x-content-type-options", "nosniff")
        .header("cache-control", "private, max-age=3600")
        .send(createReadStream(path));
    },
  );
}
