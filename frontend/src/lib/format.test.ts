import { describe, expect, it } from "vitest";
import {
  authLabel,
  formatBytes,
  formatDuration,
  hostFromUrl,
  kindLabel,
  methodColor,
  parseTimestamp,
  pluralize,
  relativeTime,
  statusTone,
  truncateMiddle,
} from "./format";

describe("formatBytes", () => {
  it("formats bytes, kilobytes and megabytes", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(200 * 1024)).toBe("200 KB");
    expect(formatBytes(5 * 1024 * 1024)).toBe("5.00 MB");
  });

  it("treats missing values as zero", () => {
    expect(formatBytes(null)).toBe("0 B");
    expect(formatBytes(undefined)).toBe("0 B");
  });
});

describe("formatDuration", () => {
  it("formats sub-millisecond, millisecond and second durations", () => {
    expect(formatDuration(0)).toBe("<1 ms");
    expect(formatDuration(0.4)).toBe("<1 ms");
    expect(formatDuration(250.4)).toBe("250 ms");
    expect(formatDuration(1500)).toBe("1.50 s");
  });

  it("treats missing values as zero", () => {
    expect(formatDuration(null)).toBe("<1 ms");
  });
});

describe("parseTimestamp", () => {
  it("parses ISO timestamps with and without a zone", () => {
    expect(parseTimestamp("2026-01-04T10:12:00Z")?.toISOString()).toBe("2026-01-04T10:12:00.000Z");
    expect(parseTimestamp("2026-01-04T10:12:00")?.toISOString()).toBe("2026-01-04T10:12:00.000Z");
  });

  it("returns null for empty or invalid input", () => {
    expect(parseTimestamp("")).toBeNull();
    expect(parseTimestamp(null)).toBeNull();
    expect(parseTimestamp("not a date")).toBeNull();
  });
});

describe("relativeTime", () => {
  const now = new Date("2026-01-04T12:00:00Z");

  it("describes recent timestamps in plain language", () => {
    expect(relativeTime("2026-01-04T11:59:40Z", now)).toBe("just now");
    expect(relativeTime("2026-01-04T11:55:00Z", now)).toBe("5m ago");
    expect(relativeTime("2026-01-04T09:00:00Z", now)).toBe("3h ago");
    expect(relativeTime("2026-01-02T12:00:00Z", now)).toBe("2d ago");
  });

  it("returns a dash for missing timestamps", () => {
    expect(relativeTime(null, now)).toBe("—");
  });
});

describe("statusTone", () => {
  it("maps status codes to tone buckets", () => {
    expect(statusTone(204)).toBe("ok");
    expect(statusTone(302)).toBe("redirect");
    expect(statusTone(404)).toBe("client");
    expect(statusTone(503)).toBe("server");
    expect(statusTone(101)).toBe("idle");
    expect(statusTone(null)).toBe("error");
  });
});

describe("labels and colours", () => {
  it("labels import kinds and auth schemes", () => {
    expect(kindLabel("har")).toBe("HAR");
    expect(kindLabel("postman")).toBe("Postman");
    expect(kindLabel("custom-thing")).toBe("custom-thing");
    expect(kindLabel("")).toBe("Unknown");
    expect(authLabel("bearer")).toBe("Bearer");
    expect(authLabel("api_key")).toBe("API key");
    expect(authLabel("something-else")).toBe("something-else");
  });

  it("colours methods case-insensitively with a fallback", () => {
    expect(methodColor("get")).toBe("#6cb6ff");
    expect(methodColor("DELETE")).toBe("#ff6b7a");
    expect(methodColor("TRACE")).toBe("#a6afc0");
  });
});

describe("url and text helpers", () => {
  it("extracts the host, including ports", () => {
    expect(hostFromUrl("https://api.example.com:8443/v1/items?limit=1")).toBe("api.example.com:8443");
    expect(hostFromUrl("not a url")).toBe("");
  });

  it("truncates long text in the middle to stay within the limit", () => {
    const result = truncateMiddle("abcdefghijklmnopqrstuvwxyz", 10);
    expect(result).toBe("abcde…wxyz");
    expect(result.length).toBe(10);
    expect(truncateMiddle("short", 10)).toBe("short");
    expect(truncateMiddle(null as unknown as string)).toBe("");
  });

  it("pluralises words", () => {
    expect(pluralize(1, "request")).toBe("request");
    expect(pluralize(2, "request")).toBe("requests");
    expect(pluralize(0, "entry", "entries")).toBe("entries");
  });
});
