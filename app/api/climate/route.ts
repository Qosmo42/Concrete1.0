import type { NextRequest } from "next/server";
import { localCell } from "@/lib/climate";
import { localNormals } from "@/lib/climate-normals";

/** Rata-rata iklim 1 km untuk satu titik. Lewat server agar hasilnya bisa diingat untuk semua pengunjung. */
export async function GET(request: NextRequest) {
  const [lat, lng] = ["lat", "lng"].map((name) => Number(request.nextUrl.searchParams.get(name) || NaN));
  const cell = localCell({ lat, lng });
  if (!cell) return Response.json({ error: "Invalid coordinates" }, { status: 400 });
  try {
    return Response.json(await localNormals(cell.row, cell.column), { headers: { "Cache-Control": "public, max-age=86400" } });
  } catch (err) {
    console.error(err);
    return Response.json({ error: "Detailed data is unavailable right now" }, { status: 503 });
  }
}
