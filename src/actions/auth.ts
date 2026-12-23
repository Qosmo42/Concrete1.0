
"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";

import { prisma } from "@/lib/prisma";
import {
  hashPassword,
  verifyPassword,
} from "@/lib/password";

import {
  createSession,
  deleteSession,
} from "@/lib/session";

import {
  registerSchema,
  loginSchema,
} from "@/lib/validation/auth";

import {
  getSafeRedirect,
  getDashboardPath,
} from "@/lib/auth-redirect";

type RegisterState = {
  error?: string;
  errors?: Record<string, string[]>;
};

export async function registerAction(
  _previousState: RegisterState,
  formData: FormData
): Promise<RegisterState> {
  const validated = registerSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    role: formData.get("role"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });

  if (!validated.success) {
    const errors: Record<string, string[]> = {};

    for (const issue of validated.error.issues) {
      const field = String(issue.path[0] ?? "form");

      if (!errors[field]) {
        errors[field] = [];
      }

      errors[field].push(issue.message);
    }

    return {
      error: "Please correct the highlighted fields.",
      errors,
    };
  }

  const { name, email, role, password } =
    validated.data;

  let user: {
    id: string;
    role: "BUYER" | "VENDOR" | "ADMIN";
  };

  try {
    const existingUser = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existingUser) {
      return {
        error: "Unable to register with this email.",
      };
    }

    const passwordHash = await hashPassword(password);

    user = await prisma.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          name,
          email,
          passwordHash,
          role,
        },
        select: {
          id: true,
          role: true,
        },
      });

      if (role === "VENDOR") {
        const baseSlug =
          name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 60)
            .replace(/-+$/, "") || "vendor";

        const slug =
          `${baseSlug}-${randomUUID()}`;

        await tx.vendor.create({
          data: {
            ownerId: newUser.id,
            name: `${name}'s Campus Store`,
            slug,
            description: "",
            status: "PENDING",
          },
        });
      }

      return newUser;
    });
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      return {
        error: "Unable to register with this email.",
      };
    }

    console.error(
      JSON.stringify({
        event: "registration_failed",
      })
    );

    return {
      error: "Registration failed. Please try again.",
    };
  }

  await createSession(user.id, user.role);

  if (user.role === "VENDOR") {
    redirect("/vendor/dashboard");
  }

  redirect("/account");
}

type LoginState = {
  error?: string;
};

export async function loginAction(
  _previousState: LoginState,
  formData: FormData
): Promise<LoginState> {
  const validated = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!validated.success) {
    return {
      error: "Enter a valid email and password.",
    };
  }

  const { email, password } = validated.data;

  let authenticatedUser: {
    id: string;
    role: "BUYER" | "VENDOR" | "ADMIN";
  };

  try {
    const user = await prisma.user.findUnique({
      where: { email },

      select: {
        id: true,
        passwordHash: true,
        role: true,
      },
    });

    if (!user) {
      await hashPassword(password);

      return {
        error: "Invalid email or password.",
      };
    }

    const passwordValid = await verifyPassword(
      password,
      user.passwordHash
    );

    if (!passwordValid) {
      return {
        error: "Invalid email or password.",
      };
    }

    authenticatedUser = {
      id: user.id,
      role: user.role,
    };
  } catch {
    console.error(
      JSON.stringify({
        event: "login_failed",
      })
    );

    return {
      error: "Unable to sign in. Please try again.",
    };
  }

  await createSession(
    authenticatedUser.id,
    authenticatedUser.role
  );

  const destination = getSafeRedirect(
  formData.get("next"),
  getDashboardPath(authenticatedUser.role)
);

  redirect(destination);
}

export async function logoutAction(): Promise<void> {
  await deleteSession();

  redirect("/login");
}

