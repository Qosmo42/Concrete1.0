import { Schema, model, models, type Model } from "mongoose";
import type { Reservation } from "@/types/reservation";

export type ReservationDocument = Omit<Reservation, "createdAt"> & {
  createdAt?: Date;
};

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const reservationSchema = new Schema<ReservationDocument>(
  {
    bookingId: { type: String, required: true, unique: true },
    guestName: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    phone: { type: String, required: true, trim: true },
    hotelId: { type: String, required: true },
    roomId: { type: String, required: true },
    checkIn: { type: String, required: true, match: DATE_ONLY },
    checkOut: { type: String, required: true, match: DATE_ONLY },
    guests: { type: Number, required: true, min: 1 },
    numberOfRooms: { type: Number, required: true, min: 1 },
    totalAmount: { type: Number, required: true, min: 0 },
    bookingStatus: {
      type: String,
      enum: ["confirmed", "cancelled"],
      default: "confirmed",
    },
  },
  { timestamps: true }
);

// Speeds up the availability query in Stage 8 and the "my bookings" lookup.
reservationSchema.index({ hotelId: 1, roomId: 1, checkIn: 1, checkOut: 1 });
reservationSchema.index({ email: 1 });

export const ReservationModel: Model<ReservationDocument> =
  (models.Reservation as Model<ReservationDocument> | undefined) ??
  model<ReservationDocument>("Reservation", reservationSchema);

export function toReservation(doc: ReservationDocument): Reservation {
  return {
    bookingId: doc.bookingId,
    guestName: doc.guestName,
    email: doc.email,
    phone: doc.phone,
    hotelId: doc.hotelId,
    roomId: doc.roomId,
    checkIn: doc.checkIn,
    checkOut: doc.checkOut,
    guests: doc.guests,
    numberOfRooms: doc.numberOfRooms,
    totalAmount: doc.totalAmount,
    bookingStatus: doc.bookingStatus,
    createdAt: doc.createdAt ? doc.createdAt.toISOString() : "",
  };
}