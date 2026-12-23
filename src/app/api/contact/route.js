import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { contactInquirySchema } from "@/lib/validators";

export async function POST(req) {
  try {
    const body = await req.json();
    const parsed = contactInquirySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid enquiry details." },
        { status: 400 }
      );
    }

    const { name, email, phone, company, subject, practiceAreaSlug, message, website, formLoadedAt } =
      parsed.data;

    // Honeypot & instant bot-submit protection
    if (website && website.length > 0) {
      return NextResponse.json({ error: "Submission rejected." }, { status: 400 });
    }
    if (formLoadedAt && Date.now() - formLoadedAt < 1500) {
      return NextResponse.json(
        { error: "Please take a moment to review your message before submitting." },
        { status: 400 }
      );
    }

    await prisma.contactInquiry.create({
      data: {
        name,
        email: email.toLowerCase(),
        phone: phone || null,
        company: company || null,
        subject,
        practiceAreaSlug: practiceAreaSlug || null,
        message,
      },
    });

    return NextResponse.json({
      success: true,
      message:
        "Thank you for contacting Crescent & Co. Your confidential enquiry has been received by our chambers team.",
    });
  } catch {
    return NextResponse.json(
      { error: "Unable to submit your enquiry right now. Please email or call us directly." },
      { status: 500 }
    );
  }
}
