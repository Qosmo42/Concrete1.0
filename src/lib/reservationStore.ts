import { connectToDatabase } from "@/lib/mongodb";
import { ReservationModel, toReservation } from "@/models/Reservation";
import type { Reservation } from "@/types/reservation";

export async function listReservationsByEmail(email: string): Promise<Reservation[]> {
  await connectToDatabase();
  const docs = await ReservationModel.find({ email }).sort({ createdAt: -1 }).lean();
  return docs.map(toReservation);
}

export async function findReservation(bookingId: string): Promise<Reservation | null> {
  await connectToDatabase();
  const doc = await ReservationModel.findOne({
    bookingId: bookingId.toUpperCase(),
  }).lean();
  return doc ? toReservation(doc) : null;
}