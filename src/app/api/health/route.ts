import { connectToDatabase } from "@/lib/mongodb";

export async function GET() {
  try {
    const mongoose = await connectToDatabase();
    return Response.json({ ok: true, database: mongoose.connection.name });
  } catch (error) {
    console.error("Database connection failed:", error);
    return Response.json({ ok: false, error: "Database connection failed." }, { status: 500 });
  }
}