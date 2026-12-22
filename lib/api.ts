import { hasSession, hasValidToken } from "@/lib/auth";
import { ContentError } from "@/lib/content";

export const errorResponse = (status: number, error: string) => Response.json({ error }, { status });

/** Menjalankan `handler` hanya untuk pemegang token atau admin yang sudah login; ContentError menjadi respons 400. */
export async function withAdmin(request: Request, handler: () => Promise<Response>) {
  const token = process.env.ADMIN_TOKEN;
  if (!token) return errorResponse(503, "ADMIN_TOKEN belum diatur di server");
  // Sesi hanya berlaku untuk permintaan dari web ini sendiri, bukan dari halaman situs lain.
  const site = request.headers.get("sec-fetch-site") ?? "same-origin";
  const loggedIn = site === "same-origin" && (await hasSession());
  if (!loggedIn && !hasValidToken(request, token)) return errorResponse(401, "Token salah atau belum login");

  try {
    return await handler();
  } catch (err) {
    if (err instanceof ContentError) return errorResponse(400, err.message);
    throw err;
  }
}
