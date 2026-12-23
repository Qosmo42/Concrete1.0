import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../config/prisma";
import { requireAuth } from "../middleware/auth";
import { validateBody } from "../middleware/errorHandler";
import {
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from "../utils/jwt";
import { AppError, sendSuccess } from "../utils/response";

const router = Router();

const registerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(80),
  email: z.string().trim().email("Invalid email address").toLowerCase(),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .max(100),
  role: z.enum(["CUSTOMER", "SELLER"]).optional().default("CUSTOMER"),
});

const loginSchema = z.object({
  email: z.string().trim().email("Invalid email address").toLowerCase(),
  password: z.string().min(1, "Password is required"),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(1, "Refresh token is required"),
});

const updateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  avatarUrl: z
    .string()
    .trim()
    .refine(
      (val) => {
        if (val === "") return true;
        try {
          const parsed = new URL(val);
          return parsed.protocol === "http:" || parsed.protocol === "https:";
        } catch {
          return false;
        }
      },
      { message: "Avatar URL must be a valid http:// or https:// URL" }
    )
    .nullable()
    .optional(),
  shippingAddress: z.string().trim().max(300).nullable().optional(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: z
    .string()
    .min(8, "New password must be at least 8 characters")
    .max(100),
});

function sanitizeUser(user: {
  id: string;
  name: string;
  email: string;
  role: string;
  avatarUrl: string | null;
  shippingAddress: string | null;
  createdAt: Date;
}) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    avatarUrl: user.avatarUrl,
    shippingAddress: user.shippingAddress,
    createdAt: user.createdAt,
  };
}

async function issueTokenPair(user: { id: string; email: string; role: string }) {
  const accessToken = signAccessToken({
    sub: user.id,
    email: user.email,
    role: user.role,
  });
  const { token: refreshToken, expiresAt } = signRefreshToken(user.id);

  await prisma.refreshToken.create({
    data: {
      tokenHash: hashToken(refreshToken),
      userId: user.id,
      expiresAt,
    },
  });

  return { accessToken, refreshToken };
}

router.post("/register", validateBody(registerSchema), async (req, res, next) => {
  try {
    const { name, email, password, role } = req.body as z.infer<typeof registerSchema>;

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new AppError("An account with this email already exists", 409, "EMAIL_EXISTS");
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: { name, email, passwordHash, role },
    });

    const tokens = await issueTokenPair(user);
    return sendSuccess(
      res,
      { user: sanitizeUser(user), ...tokens },
      "Account registered successfully",
      201
    );
  } catch (err) {
    return next(err);
  }
});

router.post("/login", validateBody(loginSchema), async (req, res, next) => {
  try {
    const { email, password } = req.body as z.infer<typeof loginSchema>;

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      throw new AppError("Invalid email or password", 401, "INVALID_CREDENTIALS");
    }

    const isValid = await bcrypt.compare(password, user.passwordHash);
    if (!isValid) {
      throw new AppError("Invalid email or password", 401, "INVALID_CREDENTIALS");
    }

    const tokens = await issueTokenPair(user);
    return sendSuccess(
      res,
      { user: sanitizeUser(user), ...tokens },
      "Signed in successfully"
    );
  } catch (err) {
    return next(err);
  }
});

router.post("/refresh", validateBody(refreshSchema), async (req, res, next) => {
  try {
    const { refreshToken } = req.body as z.infer<typeof refreshSchema>;

    let payload;
    try {
      payload = verifyRefreshToken(refreshToken);
    } catch {
      throw new AppError("Invalid or expired refresh token", 401, "INVALID_REFRESH_TOKEN");
    }

    const tokenHash = hashToken(refreshToken);
    const stored = await prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!stored || stored.revokedAt || stored.expiresAt < new Date() || stored.userId !== payload.sub) {
      throw new AppError("Refresh token revoked or expired", 401, "INVALID_REFRESH_TOKEN");
    }

    const revokeResult = await prisma.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    if (revokeResult.count === 0) {
      throw new AppError("Refresh token revoked or expired", 401, "INVALID_REFRESH_TOKEN");
    }

    const tokens = await issueTokenPair(stored.user);
    return sendSuccess(
      res,
      { user: sanitizeUser(stored.user), ...tokens },
      "Token refreshed"
    );
  } catch (err) {
    return next(err);
  }
});

router.post("/logout", async (req, res, next) => {
  try {
    const refreshToken =
      typeof req.body?.refreshToken === "string" ? req.body.refreshToken : null;

    if (refreshToken) {
      const tokenHash = hashToken(refreshToken);
      await prisma.refreshToken.updateMany({
        where: { tokenHash, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    return sendSuccess(res, { loggedOut: true }, "Signed out successfully");
  } catch (err) {
    return next(err);
  }
});

router.get("/me", requireAuth, async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.id },
    });
    if (!user) {
      throw new AppError("User not found", 404, "USER_NOT_FOUND");
    }
    return sendSuccess(res, sanitizeUser(user), "Profile retrieved");
  } catch (err) {
    return next(err);
  }
});

router.patch(
  "/me",
  requireAuth,
  validateBody(updateProfileSchema),
  async (req, res, next) => {
    try {
      const data = req.body as z.infer<typeof updateProfileSchema>;
      const updated = await prisma.user.update({
        where: { id: req.user!.id },
        data: {
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.avatarUrl !== undefined
            ? { avatarUrl: data.avatarUrl || null }
            : {}),
          ...(data.shippingAddress !== undefined
            ? { shippingAddress: data.shippingAddress || null }
            : {}),
        },
      });
      return sendSuccess(res, sanitizeUser(updated), "Profile updated");
    } catch (err) {
      return next(err);
    }
  }
);

router.post(
  "/change-password",
  requireAuth,
  validateBody(changePasswordSchema),
  async (req, res, next) => {
    try {
      const { currentPassword, newPassword } = req.body as z.infer<
        typeof changePasswordSchema
      >;

      const user = await prisma.user.findUnique({
        where: { id: req.user!.id },
      });
      if (!user) {
        throw new AppError("User not found", 404, "USER_NOT_FOUND");
      }

      const isCurrentValid = await bcrypt.compare(currentPassword, user.passwordHash);
      if (!isCurrentValid) {
        throw new AppError(
          "Current password is incorrect",
          400,
          "INVALID_CURRENT_PASSWORD"
        );
      }

      if (currentPassword === newPassword) {
        throw new AppError(
          "New password must be different from your current password",
          400,
          "SAME_PASSWORD"
        );
      }

      const newPasswordHash = await bcrypt.hash(newPassword, 10);
      const accessToken = signAccessToken({
        sub: user.id,
        email: user.email,
        role: user.role,
      });
      const { token: refreshToken, expiresAt } = signRefreshToken(user.id);

      const updated = await prisma.$transaction(async (tx) => {
        const updatedUser = await tx.user.update({
          where: { id: user.id },
          data: { passwordHash: newPasswordHash },
        });
        await tx.refreshToken.updateMany({
          where: { userId: user.id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await tx.refreshToken.create({
          data: {
            tokenHash: hashToken(refreshToken),
            userId: user.id,
            expiresAt,
          },
        });
        return updatedUser;
      });

      return sendSuccess(
        res,
        { user: sanitizeUser(updated), accessToken, refreshToken },
        "Password updated successfully"
      );
    } catch (err) {
      return next(err);
    }
  }
);

export default router;
