import { errorResponse } from "@/lib/api";
import { readContent } from "@/lib/content-store";
import { detectImageType } from "@/lib/image-type";
import { readObject } from "@/lib/storage";

export async function GET(_request: Request, { params }: RouteContext<"/api/photo/[id]">) {
  const { id } = await params;
  const { photos } = await readContent();
  // Hanya foto yang terdaftar yang dilayani, jadi `id` tidak bisa dipakai membaca file lain.
  const bytes = photos.some((photo) => photo.id === id) ? await readObject(id) : null;
  const type = bytes && detectImageType(bytes);
  if (!type) return errorResponse(404, "Foto tidak ditemukan");

  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": type,
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
