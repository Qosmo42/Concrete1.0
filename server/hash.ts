import { createHash } from "node:crypto";

export function revisionHash(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex").slice(0, 12);
}

export function newId(prefix: string): string {
  return `${prefix}_${createHash("sha256").update(`${prefix}:${Date.now()}:${Math.random()}`).digest("hex").slice(0, 16)}`;
}
