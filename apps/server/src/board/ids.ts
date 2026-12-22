import { randomBytes } from "node:crypto";

const ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";

/** Random, URL-safe id with a readable prefix, e.g. `itm_k3j9x0q2m1ab`. */
export function newId(prefix: "prj" | "itm"): string {
  const bytes = randomBytes(12);
  let body = "";
  for (const byte of bytes) body += ALPHABET[byte % ALPHABET.length];
  return `${prefix}_${body}`;
}

const SHORT_ID = /^([A-Z][A-Z0-9]{1,5})-(\d+)$/;

export function parseShortId(ref: string): { key: string; seq: number } | null {
  const match = SHORT_ID.exec(ref.trim().toUpperCase());
  if (!match?.[1] || !match[2]) return null;
  return { key: match[1], seq: Number(match[2]) };
}

/** Builds a project key from a name: "Video channel" -> "VC", "website" -> "WEB". */
export function deriveProjectKey(name: string): string {
  const words = name
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  const initials = words.map((word) => word[0]).join("");
  const raw = initials.length >= 2 ? initials : (words[0] ?? "PR").slice(0, 3);
  const key = raw.toUpperCase().replace(/^[^A-Z]+/, "");
  return (key.length >= 2 ? key : `P${key}X`).slice(0, 6);
}

export const PROJECT_COLORS = [
  "#f472b6",
  "#38bdf8",
  "#fb923c",
  "#34d399",
  "#a78bfa",
  "#facc15",
  "#f87171",
  "#2dd4bf",
] as const;
