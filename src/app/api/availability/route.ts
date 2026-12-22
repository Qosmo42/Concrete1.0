import { errorResponse } from "@/lib/api";
import { getRoomAvailability } from "@/lib/booking";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const hotelId = params.get("hotelId") ?? "";
  const roomId = params.get("roomId") ?? "";
  const checkIn = params.get("checkIn") ?? "";
  const checkOut = params.get("checkOut") ?? "";

  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  if (!hotelId || !roomId || !datePattern.test(checkIn) || !datePattern.test(checkOut)) {
    return errorResponse(
      "hotelId, roomId, checkIn and checkOut (YYYY-MM-DD) are required.",
      400
    );
  }
  if (checkOut <= checkIn) {
    return errorResponse("checkOut must be after checkIn.", 400);
  }

  try {
    const availability = await getRoomAvailability(hotelId, roomId, checkIn, checkOut);
    if (!availability) {
      return errorResponse("Hotel or room not found.", 404);
    }
    return Response.json(availability);
  } catch (error) {
    console.error("GET /api/availability failed:", error);
    return errorResponse("Something went wrong on the server.", 500);
  }
}