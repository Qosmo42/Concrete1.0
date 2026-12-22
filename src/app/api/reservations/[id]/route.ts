import { errorResponse, normalizeEmail } from "@/lib/api";
import { BookingError, cancelBooking } from "@/lib/booking";
import { findReservation } from "@/lib/reservationStore";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    const email = normalizeEmail(new URL(request.url).searchParams.get("email"));
    if (!email) {
      return errorResponse("The email query parameter is required.", 400);
    }

    const reservation = await findReservation(id);
    if (!reservation || reservation.email !== email) {
      return errorResponse("Reservation not found.", 404);
    }
    return Response.json(reservation);
  } catch (error) {
    console.error("GET /api/reservations/[id] failed:", error);
    return errorResponse("Something went wrong on the server.", 500);
  }
}

export async function PATCH(request: Request, { params }: RouteContext) {
  const { id } = await params;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse("Request body must be valid JSON.", 400);
  }
  const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;

  if (b.bookingStatus !== "cancelled") {
    return errorResponse('Only { "bookingStatus": "cancelled" } is supported.', 400);
  }
  const email = normalizeEmail(typeof b.email === "string" ? b.email : "");
  if (!email) {
    return errorResponse("The email field is required.", 400);
  }

  try {
    const updated = await cancelBooking(id, email);
    return Response.json(updated);
  } catch (error) {
    if (error instanceof BookingError) {
      return errorResponse(error.message, error.status);
    }
    console.error("PATCH /api/reservations/[id] failed:", error);
    return errorResponse("Something went wrong on the server.", 500);
  }
}