import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  checkLoginRateLimit,
  clearLoginAttempts,
  getClientIp,
  recordFailedLogin,
  setAdminSessionCookie,
  verifyPassword,
  verifySameOriginRequest,
} from "@/lib/auth";
import { loginSchema } from "@/lib/validators";

export async function POST(req) {
  try {
    const sameOrigin = await verifySameOriginRequest();
    if (!sameOrigin) {
      return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
    }

    const ip = await getClientIp();
    const rate = await checkLoginRateLimit(ip);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: `Too many failed sign-in attempts. Try again in ${rate.retryAfterMinutes} minute(s).`,
        },
        { status: 429 }
      );
    }

    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid credentials." },
        { status: 400 }
      );
    }

    const email = parsed.data.email.toLowerCase();
    const admin = await prisma.adminUser.findUnique({ where: { email } });

    if (!admin || !verifyPassword(parsed.data.password, admin.passwordHash)) {
      await recordFailedLogin(ip);
      return NextResponse.json(
        { error: "Invalid email or password." },
        { status: 401 }
      );
    }

    await clearLoginAttempts(ip);
    await prisma.adminUser.update({
      where: { id: admin.id },
      data: { lastLoginAt: new Date() },
    });

    await setAdminSessionCookie(admin.id, admin.email);

    return NextResponse.json({
      success: true,
      admin: { id: admin.id, email: admin.email, name: admin.name },
    });
  } catch {
    return NextResponse.json(
      { error: "Authentication error. Please try again." },
      { status: 500 }
    );
  }
}
