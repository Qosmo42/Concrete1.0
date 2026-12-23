import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin, verifySameOriginRequest } from "@/lib/auth";
import { websiteSettingsSchema } from "@/lib/validators";

export async function GET() {
  try {
    await requireAdmin();
    const settings = await prisma.websiteSettings.findUnique({
      where: { id: "default" },
    });
    return NextResponse.json({ settings });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to load settings" }, { status: 500 });
  }
}

export async function PUT(req) {
  try {
    await requireAdmin();
    if (!(await verifySameOriginRequest())) {
      return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
    }

    const body = await req.json();
    const parsed = websiteSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid settings payload" },
        { status: 400 }
      );
    }

    // Validate JSON fields are well-formed
    for (const jsonStr of [
      parsed.data.officesJson,
      parsed.data.aboutValues,
      parsed.data.whyChooseJson,
      parsed.data.socialLinksJson,
    ]) {
      try {
        JSON.parse(jsonStr);
      } catch {
        return NextResponse.json(
          { error: "One of the structured settings fields contains invalid JSON." },
          { status: 400 }
        );
      }
    }

    const settings = await prisma.websiteSettings.upsert({
      where: { id: "default" },
      create: { id: "default", ...parsed.data },
      update: parsed.data,
    });

    revalidatePath("/", "layout");

    return NextResponse.json({ settings });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to save settings" }, { status: 500 });
  }
}
