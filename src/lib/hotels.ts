import { connectToDatabase } from "@/lib/mongodb";
import { HotelModel, toHotel } from "@/models/Hotel";
import type { Hotel } from "@/types/hotel";

export async function getHotels(): Promise<Hotel[]> {
  await connectToDatabase();
  const docs = await HotelModel.find().lean();
  return docs.map(toHotel);
}

export async function getHotelById(id: string): Promise<Hotel | null> {
  await connectToDatabase();
  const doc = await HotelModel.findById(id).lean();
  return doc ? toHotel(doc) : null;
}