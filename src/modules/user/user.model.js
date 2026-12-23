import mongoose from "mongoose";

/**
 * This collection is owned by BetterAuth's MongoDB adapter. The Mongoose
 * schema mirrors it so the rest of the API can query and aggregate the same
 * records. It is intentionally `strict: false` to tolerate auth fields that
 * BetterAuth adds internally (account/session links, updatedAt, ...).
 */
const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    emailVerified: { type: Boolean, default: false },
    image: { type: String, default: "" },
    role: { type: String, enum: ["user", "operator", "admin"], default: "user", index: true },
    phone: { type: String, default: "", trim: true },
    district: { type: String, default: "", trim: true },
    address: { type: String, default: "", trim: true },
    farmName: { type: String, default: "", trim: true },
    isVerified: { type: Boolean, default: false },
  },
  { collection: "users", timestamps: true, strict: false, versionKey: false },
);

userSchema.virtual("id").get(function () {
  return this._id.toString();
});
userSchema.set("toJSON", { virtuals: true, transform: (_doc, ret) => { delete ret.__v; return ret; } });

export const User = mongoose.model("User", userSchema);
