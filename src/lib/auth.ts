
import "server-only";

import { redirect } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { getSession } from "@/lib/session";
import { getDashboardPath } from "@/lib/auth-redirect";
import type { UserRole } from "@/lib/session-token";

export async function getCurrentUser() {
  const session = await getSession();

  if (!session) {
    return null;
  }

  const user = await prisma.user.findUnique({
    where: {
      id: session.userId,
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      createdAt: true,
    },
  });

  if (!user || user.role !== session.role) {
    return null;
  }

  return user;
}

export async function requireUser() {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  return user;
}

export async function requireRole(
  requiredRole: UserRole
) {
  const user = await requireUser();

  if (user.role !== requiredRole) {
    redirect(getDashboardPath(user.role));
  }

  return user;
}
