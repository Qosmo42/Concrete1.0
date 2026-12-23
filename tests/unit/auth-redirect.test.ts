import { describe, expect, it } from "vitest";
import {
  getDashboardPath,
  getSafeRedirect,
} from "@/lib/auth-redirect";

const fallback = "/account";

describe("Role-based dashboard routing", () => {
  it("redirects buyers to the account dashboard", () => {
    expect(getDashboardPath("BUYER")).toBe("/account");
  });

  it("redirects vendors to the vendor dashboard", () => {
    expect(getDashboardPath("VENDOR")).toBe(
      "/vendor/dashboard"
    );
  });

  it("redirects administrators to the admin dashboard", () => {
    expect(getDashboardPath("ADMIN")).toBe("/admin");
  });
});

describe("Safe internal redirects", () => {
  it("accepts a valid internal path", () => {
    expect(
      getSafeRedirect("/products", fallback)
    ).toBe("/products");
  });

  it("accepts nested internal paths", () => {
    expect(
      getSafeRedirect("/account/orders", fallback)
    ).toBe("/account/orders");
  });

  it("preserves query parameters", () => {
    expect(
      getSafeRedirect("/products?page=2", fallback)
    ).toBe("/products?page=2");
  });

  it("preserves URL fragments", () => {
    expect(
      getSafeRedirect("/help#returns", fallback)
    ).toBe("/help#returns");
  });

  it("preserves query parameters and fragments", () => {
    expect(
      getSafeRedirect(
        "/products?q=mouse&page=2#results",
        fallback
      )
    ).toBe("/products?q=mouse&page=2#results");
  });

  it("accepts the homepage", () => {
    expect(getSafeRedirect("/", fallback)).toBe("/");
  });
});

describe("Unsafe redirect protection", () => {
  it("rejects external HTTPS URLs", () => {
    expect(
      getSafeRedirect("https://malicious.com", fallback)
    ).toBe(fallback);
  });

  it("rejects external HTTP URLs", () => {
    expect(
      getSafeRedirect("http://malicious.com", fallback)
    ).toBe(fallback);
  });

  it("rejects protocol-relative URLs", () => {
    expect(
      getSafeRedirect("//malicious.com", fallback)
    ).toBe(fallback);
  });

  it("rejects JavaScript URLs", () => {
    expect(
      getSafeRedirect("javascript:alert(1)", fallback)
    ).toBe(fallback);
  });

  it("rejects backslash-based URLs", () => {
    expect(
      getSafeRedirect("/\\malicious.com", fallback)
    ).toBe(fallback);
  });

  it("rejects encoded protocol-relative URLs", () => {
    expect(
      getSafeRedirect("/%2Fmalicious.com", fallback)
    ).toBe(fallback);
  });

  it("rejects encoded backslashes", () => {
    expect(
      getSafeRedirect("/%5Cmalicious.com", fallback)
    ).toBe(fallback);
  });

  it("rejects control characters", () => {
    expect(
      getSafeRedirect("/\nmalicious.com", fallback)
    ).toBe(fallback);
  });

  it("rejects encoded control characters", () => {
    expect(
      getSafeRedirect("/%0Amalicious.com", fallback)
    ).toBe(fallback);
  });

  it("rejects malformed URL encoding", () => {
    expect(
      getSafeRedirect("/products/%ZZ", fallback)
    ).toBe(fallback);
  });

  it("rejects relative paths without a leading slash", () => {
    expect(
      getSafeRedirect("products", fallback)
    ).toBe(fallback);
  });
});

describe("Redirect fallback and loop prevention", () => {
  it("uses the fallback for an empty destination", () => {
    expect(getSafeRedirect("", fallback)).toBe(fallback);
  });

  it("uses the fallback for undefined input", () => {
    expect(
      getSafeRedirect(undefined, fallback)
    ).toBe(fallback);
  });

  it("uses the fallback for non-string input", () => {
    expect(
      getSafeRedirect(123, fallback)
    ).toBe(fallback);
  });

  it("prevents redirecting back to login", () => {
    expect(
      getSafeRedirect("/login?next=/products", fallback)
    ).toBe(fallback);
  });

  it("prevents redirecting back to registration", () => {
    expect(
      getSafeRedirect("/register", fallback)
    ).toBe(fallback);
  });
});