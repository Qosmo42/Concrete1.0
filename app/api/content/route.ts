import { withAdmin } from "@/lib/api";
import { applyPatch, ContentError } from "@/lib/content";
import { readContent, updateContent } from "@/lib/content-store";

export async function GET() {
  return Response.json(await readContent());
}

export async function PATCH(request: Request) {
  return withAdmin(request, async () => {
    const body: unknown = await request.json().catch(() => {
      throw new ContentError("Isi permintaan bukan JSON yang valid");
    });
    return Response.json(await updateContent((current) => applyPatch(current, body)));
  });
}
