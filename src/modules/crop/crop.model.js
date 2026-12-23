import mongoose from "mongoose";

export const CROP_CATEGORIES = [
  "Fruit",
  "Vegetable",
  "Rice & Grain",
  "Fish",
  "Honey & Dairy",
  "Spice",
];

const cropSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    category: { type: String, enum: CROP_CATEGORIES, required: true, index: true },
    image: { type: String, default: "" },
    season: { type: String, default: "", trim: true },
    description: { type: String, default: "", trim: true },
    isActive: { type: Boolean, default: true, index: true },
  },
  { collection: "crops", timestamps: true, versionKey: false },
);

export const Crop = mongoose.model("Crop", cropSchema);
