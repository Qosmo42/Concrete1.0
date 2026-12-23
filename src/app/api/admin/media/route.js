import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireAdmin, verifySameOriginRequest } from "@/lib/auth";
import { uploadImageAsset } from "@/lib/storage";

const ALLOWED_SLOTS = new Set([
  "hero",
  "about",
  "capabilities_bg",
  "sectors",
  "people_banner",
  "careers",
  "offices_banner",
]);

export async function GET() {
  try {
    await requireAdmin();
    const media = await prisma.media.findMany({
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({ media });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({ error: "Failed to load media library" }, { status: 500 });
  }
}

export async function POST(req) {
  try {
    await requireAdmin();
    if (!(await verifySameOriginRequest())) {
      return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
    }

    const formData = await req.formData();
    const file = formData.get("file");
    const altText = String(formData.get("altText") || "").trim();
    const caption = String(formData.get("caption") || "").trim();
    const rawSlot = String(formData.get("slot") || "").trim();
    const slot = rawSlot && ALLOWED_SLOTS.has(rawSlot) ? rawSlot : null;

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Image file is required." }, { status: 400 });
    }

    const uploaded = await uploadImageAsset(file);

    // If assigning a homepage/section slot, clear that slot from any previous asset
    if (slot) {
      await prisma.media.updateMany({
        where: { slot },
        data: { slot: null },
      });
    }

    const media = await prisma.media.create({
      data: {
        url: uploaded.url,
        publicId: uploaded.publicId,
        storageProvider: uploaded.storageProvider,
        filename: file.name,
        mimeType: uploaded.mimeType,
        sizeBytes: uploaded.sizeBytes,
        width: uploaded.width,
        height: uploaded.height,
        altText: altText || file.name.replace(/\.[^/.]+$/, ""),
        caption: caption || null,
        slot,
      },
    });

    revalidatePath("/");
    revalidatePath("/about");

    return NextResponse.json({ media }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload failed." },
      { status: 400 }
    );
  }
}
