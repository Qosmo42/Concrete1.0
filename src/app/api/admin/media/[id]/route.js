import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin, verifySameOriginRequest } from "@/lib/auth";
import { deleteImageAsset } from "@/lib/storage";

const ALLOWED_SLOTS = new Set([
  "hero",
  "about",
  "capabilities_bg",
  "sectors",
  "people_banner",
  "careers",
  "offices_banner",
]);

export async function PATCH(req, { params }) {
  try {
    await requireAdmin();
    if (!(await verifySameOriginRequest())) {
      return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
    }

    const { id } = await params;
    const existing = await prisma.media.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Media item not found" }, { status: 404 });
    }

    const body = await req.json();
    const altText =
      typeof body.altText === "string" ? body.altText.trim() : existing.altText;
    const caption =
      typeof body.caption === "string" ? body.caption.trim() || null : existing.caption;

    let slot = existing.slot;
    if (body.slot !== undefined) {
      const nextSlot = typeof body.slot === "string" ? body.slot.trim() : "";
      slot = nextSlot && ALLOWED_SLOTS.has(nextSlot) ? nextSlot : null;
      if (slot) {
        await prisma.media.updateMany({
          where: { slot, id: { not: id } },
          data: { slot: null },
        });
      }
    }

    const media = await prisma.media.update({
      where: { id },
      data: { altText, caption, slot },
    });

    revalidatePath("/");
    revalidatePath("/about");

    return NextResponse.json({ media });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to update media" }, { status: 500 });
  }
}

export async function DELETE(_req, { params }) {
  try {
    await requireAdmin();
    if (!(await verifySameOriginRequest())) {
      return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
    }

    const { id } = await params;
    const existing = await prisma.media.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Media item not found" }, { status: 404 });
    }

    await prisma.media.delete({ where: { id } });
    await deleteImageAsset(existing);

    revalidatePath("/");
    revalidatePath("/about");
    revalidatePath("/people");
    revalidatePath("/insights");

    return NextResponse.json({ success: true });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to delete media" }, { status: 500 });
  }
}
