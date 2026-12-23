import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { newsletterSchema } from "@/lib/validators";

export async function POST(req) {
  try {
    const body = await req.json();
    const parsed = newsletterSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid input." },
        { status: 400 }
      );
    }

    const { firstName, lastName, email, focusArea } = parsed.data;
    const normalizedEmail = email.toLowerCase();

    await prisma.newsletterSubscriber.upsert({
      where: { email: normalizedEmail },
      create: {
        firstName,
        lastName,
        email: normalizedEmail,
        focusArea: focusArea || null,
      },
      update: {
        firstName,
        lastName,
        focusArea: focusArea || null,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Thank you for subscribing to Crescent & Co. legal updates.",
    });
  } catch {
    return NextResponse.json(
      { error: "Unable to process your subscription right now." },
      { status: 500 }
    );
  }
}
