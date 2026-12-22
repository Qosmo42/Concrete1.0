import { buildOverlapFilter, remainingRooms, sumRooms } from "@/lib/availability";
import { generateBookingId } from "@/lib/bookingId";
import { getHotelById } from "@/lib/hotels";
import { connectToDatabase } from "@/lib/mongodb";
import { HotelModel } from "@/models/Hotel";
import { ReservationModel, toReservation } from "@/models/Reservation";
import type { NewReservation, Reservation } from "@/types/reservation";

export class BookingError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "BookingError";
    this.status = status;
  }
}

export type RoomAvailability = {
  totalRooms: number;
  bookedRooms: number;
  availableRooms: number;
};

export async function getRoomAvailability(
  hotelId: string,
  roomId: string,
  checkIn: string,
  checkOut: string
): Promise<RoomAvailability | null> {
  await connectToDatabase();
  const hotel = await getHotelById(hotelId);
  const room = hotel?.rooms.find((r) => r.id === roomId);
  if (!room) return null;

  const overlapping = await ReservationModel.find(
    buildOverlapFilter(hotelId, roomId, checkIn, checkOut)
  ).lean();
  const bookedRooms = sumRooms(overlapping);

  return {
    totalRooms: room.totalRooms,
    bookedRooms,
    availableRooms: remainingRooms(room.totalRooms, bookedRooms),
  };
}

const MAX_ID_ATTEMPTS = 3;

export async function createBooking(
  input: Omit<NewReservation, "bookingId">
): Promise<Reservation> {
  for (let attempt = 1; attempt <= MAX_ID_ATTEMPTS; attempt++) {
    try {
      return await createBookingOnce({ ...input, bookingId: generateBookingId() });
    } catch (error) {
      // 11000 = duplicate key. The only unique field is bookingId, so generate a new one.
      const isDuplicateId = (error as { code?: number }).code === 11000;
      if (!isDuplicateId || attempt === MAX_ID_ATTEMPTS) throw error;
    }
  }
  throw new Error("Could not create booking.");
}

async function createBookingOnce(data: NewReservation): Promise<Reservation> {
  const mongoose = await connectToDatabase();
  const session = await mongoose.startSession();
  let result = null as Reservation | null;

  try {
    // withTransaction runs the function below as ONE all-or-nothing unit and
    // automatically re-runs it if MongoDB reports a temporary conflict.
    await session.withTransaction(async () => {
      // 1. LOCK: change the hotel document. If another booking transaction has already
      //    changed it and not finished, MongoDB raises a write conflict for us and
      //    withTransaction retries after the other one commits.
      const lock = await HotelModel.updateOne(
        { _id: data.hotelId, "rooms._id": data.roomId },
        { $inc: { "rooms.$.bookingVersion": 1 } },
        { session }
      );
      if (lock.matchedCount === 0) {
        throw new BookingError("Hotel or room not found.", 404);
      }

      // 2. READ the inventory and the overlapping bookings (we now hold the lock).
      const hotel = await HotelModel.findById(data.hotelId).session(session).lean();
      const room = hotel?.rooms.find((r) => r._id === data.roomId);
      if (!room) {
        throw new BookingError("Hotel or room not found.", 404);
      }

      const overlapping = await ReservationModel.find(
        buildOverlapFilter(data.hotelId, data.roomId, data.checkIn, data.checkOut)
      )
        .session(session)
        .lean();
      const left = remainingRooms(room.totalRooms, sumRooms(overlapping));

      // 3. CHECK
      if (data.numberOfRooms > left) {
        throw new BookingError(
          left === 0
            ? "No rooms of this type are available for these dates."
            : `Only ${left} room${left === 1 ? "" : "s"} of this type left for these dates.`,
          409
        );
      }

      // 4. SAVE
      const [created] = await ReservationModel.create([data], { session });
      result = toReservation(created.toObject());
    });
  } finally {
    await session.endSession();
  }

  if (!result) {
    throw new Error("Booking was not created.");
  }
  return result;
}

export async function cancelBooking(bookingId: string, email: string): Promise<Reservation> {
  await connectToDatabase();
  const id = bookingId.toUpperCase();

  // One atomic step: only a confirmed booking of this guest can be cancelled.
  const updated = await ReservationModel.findOneAndUpdate(
    { bookingId: id, email, bookingStatus: "confirmed" },
    { bookingStatus: "cancelled" },
    { new: true }
  ).lean();
  if (updated) return toReservation(updated);

  const existing = await ReservationModel.findOne({ bookingId: id, email }).lean();
  if (!existing) {
    throw new BookingError("Reservation not found.", 404);
  }
  throw new BookingError("Reservation is already cancelled.", 409);
}