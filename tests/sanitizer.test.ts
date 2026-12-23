import { describe, expect, it } from "vitest";
import {
  isValidRuntimeMessage,
  redactText,
  redactUrl,
  sanitizeConsoleError,
  sanitizeNetworkError
} from "../src/core/sanitizer.js";

describe("sanitizer", () => {
  it("redacts sensitive query params and URL credentials", () => {
    const cleaned = redactUrl("https://admin:secret@app.example.com/auth?token=abc123&page=2");
    expect(cleaned).toBe("https://REDACTED:REDACTED@app.example.com/auth?token=REDACTED&page=2");
  });

  it("masks Bearer tokens, JWTs, and emails in free-form text", () => {
    const input =
      "Auth failed for user@example.com with Bearer my-secret-token and eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig";
    const cleaned = redactText(input);
    expect(cleaned).toContain("[REDACTED_EMAIL]");
    expect(cleaned).toContain("Bearer [REDACTED]");
    expect(cleaned).toContain("[REDACTED_JWT]");
    expect(cleaned).not.toContain("my-secret-token");
  });

  it("sanitizes console error messages and sources", () => {
    const sanitized = sanitizeConsoleError({
      timestamp: "2026-12-20T17:30:00.000Z",
      message: "Error for alice@example.com",
      source: "https://app.example.com/app.js?apiKey=secret123"
    });
    expect(sanitized.message).toBe("Error for [REDACTED_EMAIL]");
    expect(sanitized.source).toBe("https://app.example.com/app.js?apiKey=REDACTED");
  });

  it("validates runtime messages strictly", () => {
    expect(isValidRuntimeMessage({ type: "GET_SESSION_DATA" })).toBe(true);
    expect(
      isValidRuntimeMessage({
        type: "RECORD_STEP",
        payload: { timestamp: "2026-12-20T17:30:00.000Z", type: "click", url: "https://a.com" }
      })
    ).toBe(true);
    expect(isValidRuntimeMessage({ type: "RECORD_STEP", payload: { url: 123 } })).toBe(false);
    expect(
      isValidRuntimeMessage({
        type: "RECORD_NETWORK_ERROR",
        payload: {
          timestamp: "2026-12-20T17:30:00.000Z",
          method: "post",
          url: "https://api.example.com/pay?token=abc",
          status: 502,
          durationMs: 124.7
        }
      })
    ).toBe(true);
    expect(isValidRuntimeMessage({ type: "UNKNOWN_ACTION" })).toBe(false);
  });

  it("sanitizes failed network request entries", () => {
    const sanitized = sanitizeNetworkError({
      timestamp: "2026-12-20T17:30:00.000Z",
      method: "post",
      url: "https://api.example.com/pay?token=secret",
      status: 500,
      durationMs: 124.7
    });
    expect(sanitized.method).toBe("POST");
    expect(sanitized.url).toBe("https://api.example.com/pay?token=REDACTED");
    expect(sanitized.durationMs).toBe(125);
  });
});
