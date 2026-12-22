import { getHotels } from "@/lib/hotels";
import { errorResponse } from "@/lib/api";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const destination = searchParams.get("destination")?.trim().toLowerCase();

    const hotels = await getHotels();
    const result = destination
      ? hotels.filter(
          (h) =>
            h.location.toLowerCase().includes(destination) ||
            h.name.toLowerCase().includes(destination)
        )
      : hotels;

    return Response.json({ count: result.length, hotels: result });
  } catch (error) {
    console.error("GET /api/hotels failed:", error);
    return errorResponse("Something went wrong on the server.", 500);
  }
}