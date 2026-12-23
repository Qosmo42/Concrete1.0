import mongoose from "mongoose";

export const PAYMENT_RESULT_STATUSES = ["VALID", "FAILED", "CANCELLED"];

const paymentSchema = new mongoose.Schema(
  {
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true, index: true },
    batchId: { type: mongoose.Schema.Types.ObjectId, ref: "Batch", required: true, index: true },
    tranId: { type: String, required: true, index: true },
    valId: { type: String, default: "" },
    amount: { type: Number, required: true },
    currency: { type: String, default: "BDT" },
    status: { type: String, enum: PAYMENT_RESULT_STATUSES, required: true, index: true },
    cardType: { type: String, default: "" },
    buyerEmail: { type: String, lowercase: true, index: true },
    operatorEmail: { type: String, lowercase: true, index: true },
    cropName: { type: String, default: "" },
  },
  { collection: "payments", timestamps: true, versionKey: false },
);

paymentSchema.index({ buyerEmail: 1, createdAt: -1 });
paymentSchema.index({ status: 1, createdAt: -1 });

export const Payment = mongoose.model("Payment", paymentSchema);
