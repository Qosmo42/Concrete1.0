import { Schema, model, models, type Model } from "mongoose";
import type { Hotel, Room } from "@/types/hotel";

// How a room / hotel looks INSIDE MongoDB: the string id is stored as `_id`.
type RoomDocument = Omit<Room, "id"> & { _id: string; bookingVersion?: number };
export type HotelDocument = Omit<Hotel, "id" | "rooms"> & {
  _id: string;
  rooms: RoomDocument[];
};

const roomSchema = new Schema<RoomDocument>({
  _id: { type: String, required: true },
  roomType: { type: String, required: true, trim: true },
  capacity: { type: Number, required: true, min: 1 },
  pricePerNight: { type: Number, required: true, min: 0 },
  totalRooms: { type: Number, required: true, min: 1 },
    amenities: { type: [String], default: [] },
  // Incremented inside every booking transaction. It acts as a lock so two
  // simultaneous bookings for the same hotel cannot both pass the availability check.
  bookingVersion: { type: Number, default: 0 },
});

const hotelSchema = new Schema<HotelDocument>({
  _id: { type: String, required: true },
  name: { type: String, required: true, trim: true },
  location: { type: String, required: true, trim: true },
  description: { type: String, required: true },
  images: { type: [String], default: [] },
  starRating: { type: Number, required: true, min: 1, max: 5 },
  guestRating: { type: Number, required: true, min: 0, max: 10 },
  amenities: { type: [String], default: [] },
  pricePerNight: { type: Number, required: true, min: 0 },
  rooms: { type: [roomSchema], default: [] },
});

// `models.Hotel` already exists after a hot reload; reuse it instead of redefining.
export const HotelModel: Model<HotelDocument> =
  (models.Hotel as Model<HotelDocument> | undefined) ??
  model<HotelDocument>("Hotel", hotelSchema);

// Database shape -> the plain shape the rest of the app uses.
export function toHotel(doc: HotelDocument): Hotel {
  return {
    id: doc._id,
    name: doc.name,
    location: doc.location,
    description: doc.description,
    images: [...doc.images],
    starRating: doc.starRating,
    guestRating: doc.guestRating,
    amenities: [...doc.amenities],
    pricePerNight: doc.pricePerNight,
    rooms: doc.rooms.map((r) => ({
      id: r._id,
      roomType: r.roomType,
      capacity: r.capacity,
      pricePerNight: r.pricePerNight,
      totalRooms: r.totalRooms,
      amenities: [...r.amenities],
    })),
  };
}

// The plain shape -> database shape (used by the seed script).
export function toHotelDocument(hotel: Hotel): HotelDocument {
  const { id, rooms, ...rest } = hotel;
  return {
    ...rest,
    _id: id,
    rooms: rooms.map(({ id: roomId, ...room }) => ({ ...room, _id: roomId })),
  };
}