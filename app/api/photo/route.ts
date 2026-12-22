import { randomUUID } from "node:crypto";
import { errorResponse, withAdmin } from "@/lib/api";
import { ContentError, LIMITS, parseText } from "@/lib/content";
import { updateContent } from "@/lib/content-store";
import { detectImageType } from "@/lib/image-type";
import { writeObject } from "@/lib/storage";

const MAX_PHOTO_MB = 4;

export async function POST(request: Request) {
  return withAdmin(request, async () => {
    const form = await request.formData().catch(() => {
      throw new ContentError("Kirim foto sebagai multipart/form-data");
    });
    const file = form.get("file");
    if (!(file instanceof File)) throw new ContentError("file wajib diisi");
    if (file.size > MAX_PHOTO_MB * 1024 * 1024) return errorResponse(413, `Foto maksimal ${MAX_PHOTO_MB} MB`);
    const alt = parseText(form.get("alt"), "alt", LIMITS.alt);

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!detectImageType(bytes)) return errorResponse(415, "Foto harus JPG, PNG, atau WebP");

    const next = await updateContent(async (current) => {
      if (current.photos.length >= LIMITS.photos.max) throw new ContentError(`Foto maksimal ${LIMITS.photos.max} buah`);
      const id = randomUUID();
      await writeObject(id, bytes);
      return { ...current, photos: [...current.photos, { id, url: `/api/photo/${id}`, alt }] };
    });
    return Response.json(next);
  });
}
