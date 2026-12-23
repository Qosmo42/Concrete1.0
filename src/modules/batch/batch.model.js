import mongoose from "mongoose";

export const BATCH_STATUSES = ["open", "dispatched", "delivered", "cancelled"];

const batchSchema = new mongoose.Schema(
  {
    cropId: { type: mongoose.Schema.Types.ObjectId, ref: "Crop", required: true, index: true },
    cropName: { type: String, required: true },
    category: { type: String, required: true, index: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: "", trim: true },
    image: { type: String, default: "" },
    district: { type: String, required: true, trim: true, index: true },
    harvestDate: { type: Date, required: true, index: true },
    totalKg: { type: Number, required: true, min: 1 },
    availableKg: { type: Number, required: true, min: 0 },
    pricePerKg: { type: Number, required: true, min: 1 },
    minOrderKg: { type: Number, required: true, min: 1 },
    deliveryCharge: { type: Number, required: true, min: 0 },
    status: { type: String, enum: BATCH_STATUSES, default: "open", index: true },
    operatorName: { type: String, required: true },
    operatorEmail: { type: String, required: true, lowercase: true, index: true },
    farmName: { type: String, required: true },
  },
  { collection: "batches", timestamps: true, versionKey: false },
);

batchSchema.index({ status: 1, createdAt: -1 });
batchSchema.index({ status: 1, availableKg: 1 });

export const Batch = mongoose.model("Batch", batchSchema);
