import { errorResponse, normalizeEmail } from "@/lib/api";
import { BookingError, createBooking } from "@/lib/booking";
import { getHotelById } from "@/lib/hotels";
import { calculateNights, calculatePrice } from "@/lib/pricing";
import { listReservationsByEmail } from "@/lib/reservationStore";
import { validateReservation, type ReservationFormValues } from "@/lib/validation";

export async function GET(request: Request) {
  try {
    const email = normalizeEmail(new URL(request.url).searchParams.get("email"));
    if (!email) {
      return errorResponse("The email query parameter is required.", 400);
    }

    const reservations = await listReservationsByEmail(email);
    return Response.json({ count: reservations.length, reservations });
  } catch (error) {
    console.error("GET /api/reservations failed:", error);
    return errorResponse("Something went wrong on the server.", 500);
  }
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse("Request body must be valid JSON.", 400);
  }

  const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;

  const values: ReservationFormValues = {
    guestName: String(b.guestName ?? ""),
    email: String(b.email ?? ""),
    phone: String(b.phone ?? ""),
    checkIn: String(b.checkIn ?? ""),
    checkOut: String(b.checkOut ?? ""),
    guests: Number(b.guests),
    numberOfRooms: Number(b.numberOfRooms),
  };

  try {
    const hotel = typeof b.hotelId === "string" ? await getHotelById(b.hotelId) : null;
    const room = hotel?.rooms.find((r) => r.id === b.roomId);
    if (!hotel || !room) {
      return errorResponse("Hotel or room not found.", 404);
    }

    const errors = validateReservation(values, room);
    if (Object.keys(errors).length > 0) {
      return errorResponse("Validation failed.", 400, errors);
    }

    // The price is always calculated on the server. Never trust a price from the client.
    const nights = calculateNights(values.checkIn, values.checkOut);
    const price = calculatePrice(room.pricePerNight, nights, values.numberOfRooms);

    // createBooking checks availability and saves inside one database transaction.
    const reservation = await createBooking({
      guestName: values.guestName.trim(),
      email: normalizeEmail(values.email),
      phone: values.phone.trim(),
      hotelId: hotel.id,
      roomId: room.id,
      checkIn: values.checkIn,
      checkOut: values.checkOut,
      guests: values.guests,
      numberOfRooms: values.numberOfRooms,
      totalAmount: price.total,
      bookingStatus: "confirmed",
    });

    return Response.json(reservation, { status: 201 });
  } catch (error) {
    if (error instanceof BookingError) {
      return errorResponse(error.message, error.status);
    }
    console.error("POST /api/reservations failed:", error);
    return errorResponse("Something went wrong on the server.", 500);
  }
}