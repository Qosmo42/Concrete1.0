/** Pure formatting and tone helpers shared across pages. */

export function formatBytes(bytes: number | null | undefined): string {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(value < 10 * 1024 ? 1 : 0)} KB`;
  return `${(value / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDuration(ms: number | null | undefined): string {
  const value = Number(ms) || 0;
  if (value < 1) return "<1 ms";
  if (value < 1000) return `${Math.round(value)} ms`;
  return `${(value / 1000).toFixed(2)} s`;
}

export function parseTimestamp(value: string | null | undefined): Date | null {
  if (!value) return null;
  const normalised = /[zZ]|[+-]\d{2}:?\d{2}$/.test(value) ? value : `${value}Z`;
  const date = new Date(normalised);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDateTime(value: string | null | undefined): string {
  const date = parseTimestamp(value);
  if (!date) return "—";
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function relativeTime(value: string | null | undefined, now: Date = new Date()): string {
  const date = parseTimestamp(value);
  if (!date) return "—";
  const seconds = Math.round((now.getTime() - date.getTime()) / 1000);
  if (seconds < 45) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return formatDateTime(value);
}

export type StatusTone = "ok" | "redirect" | "client" | "server" | "error" | "idle";

export function statusTone(code: number | null | undefined): StatusTone {
  if (code === null || code === undefined) return "error";
  if (code >= 200 && code < 300) return "ok";
  if (code >= 300 && code < 400) return "redirect";
  if (code >= 400 && code < 500) return "client";
  if (code >= 500) return "server";
  return "idle";
}

export const STATUS_TONE_CLASS: Record<StatusTone, string> = {
  ok: "border-emerald-400/30 bg-emerald-400/10 text-emerald-300",
  redirect: "border-sky-400/30 bg-sky-400/10 text-sky-300",
  client: "border-amber-400/30 bg-amber-400/10 text-amber-300",
  server: "border-rose-400/30 bg-rose-400/10 text-rose-300",
  error: "border-rose-500/30 bg-rose-500/10 text-rose-300",
  idle: "border-ink-600 bg-ink-800 text-mist-300",
};

const METHOD_COLORS: Record<string, string> = {
  GET: "#6cb6ff",
  POST: "#5fd38d",
  PUT: "#f5b759",
  PATCH: "#b48cff",
  DELETE: "#ff6b7a",
  HEAD: "#8a93a6",
  OPTIONS: "#8a93a6",
};

export function methodColor(method: string): string {
  return METHOD_COLORS[(method || "").toUpperCase()] || "#a6afc0";
}

export const IMPORT_KIND_LABELS: Record<string, string> = {
  har: "HAR",
  postman: "Postman",
  openapi: "OpenAPI",
  curl: "cURL",
  json: "JSON list",
};

export function kindLabel(kind: string): string {
  return IMPORT_KIND_LABELS[(kind || "").toLowerCase()] || kind || "Unknown";
}

export const AUTH_LABELS: Record<string, string> = {
  none: "Public",
  bearer: "Bearer",
  basic: "Basic",
  api_key: "API key",
  cookie: "Cookie",
  custom: "Custom",
};

export function authLabel(scheme: string): string {
  return AUTH_LABELS[(scheme || "none").toLowerCase()] || scheme;
}

export function hostFromUrl(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    const match = /^[a-z]+:\/\/([^/?#]+)/i.exec(url || "");
    return match ? match[1] : "";
  }
}

export function truncateMiddle(value: string, max = 56): string {
  if (!value || value.length <= max) return value || "";
  const head = Math.ceil((max - 1) / 2);
  return `${value.slice(0, head)}…${value.slice(value.length - (max - 1 - head))}`;
}

export function pluralize(count: number, singular: string, plural?: string): string {
  return count === 1 ? singular : (plural ?? `${singular}s`);
}

export function errorClass(status: number | null | undefined): string {
  return STATUS_TONE_CLASS[statusTone(status)];
}
