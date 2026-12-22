import { getHotelById } from "@/lib/hotels";
import { errorResponse } from "@/lib/api";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    const hotel = await getHotelById(id);

    if (!hotel) {
      return errorResponse("Hotel not found.", 404);
    }
    return Response.json(hotel);
  } catch (error) {
    console.error("GET /api/hotels/[id] failed:", error);
    return errorResponse("Something went wrong on the server.", 500);
  }
}