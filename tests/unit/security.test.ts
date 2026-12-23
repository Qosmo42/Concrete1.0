import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
} from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT:${path}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));

vi.mock("@/lib/session", () => ({
  getSession: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn() },
    vendor: { findFirst: vi.fn() },
    product: { findFirst: vi.fn() },
  },
}));

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { requireRole, getCurrentUser } from "@/lib/auth";
import {
  requireOwnedProduct,
  requireOwnedVendor,
} from "@/lib/authorization";

import {
  createSessionToken,
  verifySessionToken,
} from "@/lib/session-token";

const userId = "11111111-1111-4111-8111-111111111111";
const productId = "22222222-2222-4222-8222-222222222222";

const user = {
  id: userId,
  name: "Test User",
  email: "security@campusmart.test",
  role: "BUYER" as const,
  createdAt: new Date(),
};

beforeEach(() => {
  vi.resetAllMocks();

  vi.stubEnv(
    "AUTH_SECRET",
    "campusmart-test-secret-not-for-production-123456"
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Session token security", () => {
  it("creates and verifies a valid token", async () => {
    const token = await createSessionToken({
      userId,
      role: "BUYER",
    });

    expect(await verifySessionToken(token)).toEqual({
      userId,
      role: "BUYER",
    });
  });

  it("rejects an invalid token", async () => {
    expect(
      await verifySessionToken("invalid-token")
    ).toBeNull();
  });

  it("rejects a tampered token", async () => {
    const token = await createSessionToken({
      userId,
      role: "BUYER",
    });

    const [header, payload, signature] = token.split(".");

    const modifiedSignature =
      (signature[0] === "A" ? "B" : "A") +
      signature.slice(1);

    expect(
      await verifySessionToken(
        `${header}.${payload}.${modifiedSignature}`
      )
    ).toBeNull();
  });

  it("rejects a token signed with another secret", async () => {
    const token = await createSessionToken({
      userId,
      role: "BUYER",
    });

    vi.stubEnv("AUTH_SECRET", "x".repeat(64));

    expect(await verifySessionToken(token)).toBeNull();
  });
});

describe("Authentication and authorization", () => {
  it("returns null for an unauthenticated user", async () => {
    vi.mocked(getSession).mockResolvedValue(null);

    expect(await getCurrentUser()).toBeNull();
  });

  it("redirects unauthenticated users to login", async () => {
    vi.mocked(getSession).mockResolvedValue(null);

    await expect(requireRole("BUYER"))
      .rejects.toThrow("REDIRECT:/login");
  });

  it("allows an authenticated buyer", async () => {
    vi.mocked(getSession).mockResolvedValue({
      userId,
      role: "BUYER",
    });

    vi.mocked(prisma.user.findUnique)
      .mockResolvedValue(user as never);

    expect(await requireRole("BUYER")).toEqual(user);
  });

  it("prevents buyers from accessing admin functions", async () => {
    vi.mocked(getSession).mockResolvedValue({
      userId,
      role: "BUYER",
    });

    vi.mocked(prisma.user.findUnique)
      .mockResolvedValue(user as never);

    await expect(requireRole("ADMIN"))
      .rejects.toThrow("REDIRECT:/account");
  });

  it("rejects a session with an outdated role", async () => {
    vi.mocked(getSession).mockResolvedValue({
      userId,
      role: "ADMIN",
    });

    vi.mocked(prisma.user.findUnique)
      .mockResolvedValue(user as never);

    expect(await getCurrentUser()).toBeNull();
  });
});

describe("Vendor ownership protection", () => {
  beforeEach(() => {
    vi.mocked(getSession).mockResolvedValue({
      userId,
      role: "VENDOR",
    });

    vi.mocked(prisma.user.findUnique)
      .mockResolvedValue({
        ...user,
        role: "VENDOR",
      } as never);
  });

  it("rejects invalid product identifiers", async () => {
    await expect(requireOwnedProduct("invalid-id"))
      .rejects.toThrow("NOT_FOUND");

    expect(prisma.product.findFirst)
      .not.toHaveBeenCalled();
  });

  it("rejects products not owned by the vendor", async () => {
    vi.mocked(prisma.product.findFirst)
      .mockResolvedValue(null);

    await expect(requireOwnedProduct(productId))
      .rejects.toThrow("NOT_FOUND");

    expect(prisma.product.findFirst)
      .toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: productId,
            vendor: { ownerId: userId },
          },
        })
      );
  });

  it("rejects stores not owned by the vendor", async () => {
    vi.mocked(prisma.vendor.findFirst)
      .mockResolvedValue(null);

    await expect(requireOwnedVendor(productId))
      .rejects.toThrow("NOT_FOUND");

    expect(prisma.vendor.findFirst)
      .toHaveBeenCalledWith({
        where: {
          id: productId,
          ownerId: userId,
        },
      });
  });
});