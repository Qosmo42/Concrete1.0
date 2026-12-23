import mongoose from "mongoose";

export const ORDER_STATUSES = [
  "pending",
  "confirmed",
  "dispatched",
  "delivered",
  "failed",
  "cancelled",
];
export const PAYMENT_STATUSES = ["unpaid", "paid", "refund_pending"];

const orderSchema = new mongoose.Schema(
  {
    batchId: { type: mongoose.Schema.Types.ObjectId, ref: "Batch", required: true, index: true },
    batchTitle: String,
    cropName: String,
    image: String,
    harvestDate: Date,
    operatorEmail: { type: String, lowercase: true, index: true },
    farmName: String,
    buyerName: String,
    buyerEmail: { type: String, lowercase: true, required: true, index: true },
    buyerPhone: String,
    deliveryAddress: String,
    deliveryDistrict: String,
    quantityKg: { type: Number, required: true, min: 1 },
    pricePerKg: { type: Number, required: true },
    deliveryCharge: { type: Number, required: true },
    totalAmount: { type: Number, required: true },
    status: { type: String, enum: ORDER_STATUSES, default: "pending", index: true },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: "unpaid", index: true },
    tranId: { type: String, required: true, unique: true, index: true },
    gateway: { type: String, default: "" },
    review: {
      rating: { type: Number, min: 1, max: 5 },
      comment: { type: String, default: "" },
      createdAt: Date,
    },
  },
  { collection: "orders", timestamps: true, versionKey: false },
);

orderSchema.index({ buyerEmail: 1, createdAt: -1 });
orderSchema.index({ operatorEmail: 1, status: 1 });

export const Order = mongoose.model("Order", orderSchema);
