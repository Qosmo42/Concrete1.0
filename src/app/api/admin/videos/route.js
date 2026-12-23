import { NextResponse } from "next/server";
import { requireAdmin, verifySameOriginRequest } from "@/lib/auth";
import { uploadVideoAsset } from "@/lib/storage";

export async function POST(req) {
  try {
    await requireAdmin();
    if (!(await verifySameOriginRequest())) {
      return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
    }

    const formData = await req.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Video file is required." }, { status: 400 });
    }

    const uploaded = await uploadVideoAsset(file);
    return NextResponse.json({ video: uploaded }, { status: 201 });
  } catch (err) {
    if (err instanceof Error && err.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Video upload failed." },
      { status: 400 }
    );
  }
}
