import type { Express, Request, Response, NextFunction } from "express";
import express from "express";
import multer from "multer";
import { imageSize } from "image-size";
import { join } from "node:path";
import { z } from "zod";
import { ATTRIBUTES, type Attributes } from "../shared/bintruth";
import { Classifier } from "./classifier";
import { compare, decide, loadRules, municipalities, rootDirectory } from "./rules-engine";

const MAX_BYTES = 6 * 1024 * 1024;
const attributesSchema = z.record(z.string(), z.union([z.boolean(), z.enum(["clear", "green", "brown", "unknown"]), z.null()]));
const decideSchema = z.object({
  municipality: z.string().min(1).max(80),
  item: z.string().min(1).max(80),
  attributes: attributesSchema.optional(),
}).strict();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1, fields: 4 },
  fileFilter: (_req, file, callback) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      callback(new UploadError(415, "Please upload a JPEG, PNG or WebP image."));
    } else callback(null, true);
  },
});
class UploadError extends Error { constructor(public status: number, message: string) { super(message); } }
const allowedAttributes = new Set<string>(ATTRIBUTES);
function cleanAttributes(attributes: Record<string, unknown> = {}): Attributes {
  return Object.fromEntries(Object.entries(attributes).filter(([key]) => allowedAttributes.has(key))) as Attributes;
}
const requestBuckets = new Map<string, number[]>();
function limitRequests(req: Request, res: Response, next: NextFunction) {
  const now = Date.now();
  const key = req.ip ?? "local";
  const recent = (requestBuckets.get(key) ?? []).filter(time => now - time < 60_000);
  if (recent.length >= 120) {
    res.set("Retry-After", "60");
    res.status(429).json({ error: "rate_limited", detail: "Too many requests. Please wait a minute." });
    return;
  }
  recent.push(now);
  requestBuckets.set(key, recent);
  if (requestBuckets.size > 2000) for (const [ip, times] of requestBuckets) {
    if (!times.some(time => now - time < 60_000)) requestBuckets.delete(ip);
  }
  next();
}
function cors(req: Request, res: Response, next: NextFunction) {
  const origin = req.get("Origin");
  const configured = (process.env.CORS_ORIGINS ?? "").split(",").map(value => value.trim()).filter(Boolean);
  const isLocal = process.env.NODE_ENV === "development" && origin && /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.[\d.]+)(:\d+)?$/.test(origin);
  if (origin && (configured.includes(origin) || isLocal)) {
    res.set("Access-Control-Allow-Origin", origin);
    res.set("Vary", "Origin");
    res.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.set("Access-Control-Allow-Headers", "Content-Type");
  }
  if (req.method === "OPTIONS") { res.status(configured.length || isLocal ? 204 : 403).end(); return; }
  next();
}
export function registerApi(app: Express) {
  const root = rootDirectory();
  const rules = loadRules(join(root, "rules", "municipalities"));
  const classifier = new Classifier();
  app.disable("x-powered-by");
  app.set("trust proxy", process.env.TRUST_PROXY === "false" || process.env.TRUST_PROXY === "0" ? false : process.env.TRUST_PROXY || "loopback, linklocal, uniquelocal");
  app.use("/api", cors, limitRequests, (_req, res, next) => {
    res.set({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" });
    next();
  });
  app.get("/api/health", (_req, res) => res.json({
    ok: true, status: "ok", model_version: classifier.version,
    municipalities: Object.keys(rules), simulation: classifier.simulation,
    calibration: "illustrative, not fitted", temperature: classifier.temperature, tau: classifier.tau,
    rules_verified: Object.values(rules).every(rule => rule.data.verified),
    repository_url: process.env.REPOSITORY_URL ?? "",
    feedback_url: process.env.FEEDBACK_URL ?? "",
  }));
  app.get("/api/municipalities", (_req, res) => res.json(municipalities(rules)));
  app.post("/api/classify", upload.single("file"), (req, res) => {
    const file = req.file;
    if (!file) { res.status(400).json({ error: "missing_file", detail: "Please choose a photo to check." }); return; }
    try {
      const dimensions = imageSize(file.buffer);
      if (!dimensions.width || !dimensions.height) throw new Error("missing dimensions");
    } catch {
      res.status(415).json({ error: "invalid_image", detail: "We could not read this image. Try another JPEG, PNG or WebP." });
      return;
    }
    // The buffer is scoped to this request and discarded. No image is logged or persisted.
    const result = classifier.classify(file.buffer);
    res.json({ ...result, suggested_attributes: classifier.exampleAttributes(file.buffer) });
  });
  app.post("/api/decide", express.json({ limit: "32kb" }), (req, res) => {
    const parsed = decideSchema.safeParse(req.body);
    if (!parsed.success) { res.status(422).json({ error: "invalid_request", detail: "Please send a city, an item and valid attributes." }); return; }
    const { municipality, item, attributes } = parsed.data;
    if (!rules[municipality]) { res.status(404).json({ error: "unknown_municipality", detail: "This city is not in the rule book yet." }); return; }
    if (!rules[municipality].byItem[item]) { res.status(422).json({ error: "unknown_item", detail: "Please choose one of the listed item types." }); return; }
    res.json(decide(rules[municipality], item, cleanAttributes(attributes)));
  });
  app.get("/api/compare", (req, res) => {
    const item = String(req.query.item ?? "");
    if (!Object.values(rules).some(rule => rule.byItem[item])) { res.status(422).json({ error: "unknown_item", detail: "Please choose one of the listed item types." }); return; }
    const attributes: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(req.query)) {
      if (key === "item") continue;
      if (key === "soiled" || key === "has_cap_or_lid") {
        if (!["true", "false"].includes(String(value))) { res.status(422).json({ error: "invalid_attribute", detail: "Yes or no is needed for this detail." }); return; }
        attributes[key] = value === "true";
      } else if (key === "glass_color" && ["clear", "green", "brown", "unknown"].includes(String(value))) attributes[key] = value;
      else { res.status(422).json({ error: "invalid_attribute", detail: "One of the filter details is invalid." }); return; }
    }
    res.json(compare(rules, item, cleanAttributes(attributes)));
  });
  app.use("/api", (_req, res) => res.status(404).json({ error: "not_found", detail: "This API route does not exist." }));
  app.use("/api", (error: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = error instanceof UploadError ? error.status : error instanceof multer.MulterError
      ? (error.code === "LIMIT_FILE_SIZE" ? 413 : 422) : 500;
    const detail = status === 413 ? "Photo is too large. The limit is 6 MB."
      : status === 500 ? "The check could not finish. Please try again." : error instanceof Error ? error.message : "Please check the request and try again.";
    if (status >= 500) console.error("[API] Request failed without logging image data.");
    if (!res.headersSent) res.status(status).json({ error: status === 413 ? "file_too_large" : "invalid_request", detail });
  });
}
