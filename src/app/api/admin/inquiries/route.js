import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin, verifySameOriginRequest } from "@/lib/auth";

export async function GET() {
  try {
    await requireAdmin();
    const inquiries = await prisma.contactInquiry.findMany({
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({ inquiries });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to load enquiries" }, { status: 500 });
  }
}

export async function PATCH(req) {
  try {
    await requireAdmin();
    if (!(await verifySameOriginRequest())) {
      return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
    }

    const { id, status } = await req.json();
    if (!id || !["NEW", "REVIEWED", "ARCHIVED"].includes(status)) {
      return NextResponse.json({ error: "Invalid status update" }, { status: 400 });
    }

    const inquiry = await prisma.contactInquiry.update({
      where: { id },
      data: { status },
    });
    return NextResponse.json({ inquiry });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to update enquiry" }, { status: 500 });
  }
}
