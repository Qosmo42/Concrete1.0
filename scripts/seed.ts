import { connectToDatabase } from "@/lib/mongodb";
import { HotelModel, toHotelDocument } from "@/models/Hotel";
import { ReservationModel } from "@/models/Reservation";
import { hotels } from "@/data/hotels";

async function seed() {
  const mongoose = await connectToDatabase();

  await HotelModel.deleteMany({});
  await HotelModel.insertMany(hotels.map(toHotelDocument));

  // Make sure the unique index on bookingId and the other indexes exist.
  await ReservationModel.syncIndexes();

  console.log(`Seeded ${hotels.length} hotels into "${mongoose.connection.name}".`);
  await mongoose.disconnect();
}

seed().catch((error) => {
  console.error("Seeding failed:", error);
  process.exit(1);
});