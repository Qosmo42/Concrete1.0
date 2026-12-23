import { z } from "zod";
import { CROP_CATEGORIES } from "../modules/crop/crop.model.js";
import { DISTRICTS } from "./districts.js";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");
const district = z.string().refine((value) => DISTRICTS.includes(value), "Choose a valid district");
const positiveInt = z.number().int().positive();

export const registerSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters"),
  email: z.string().trim().email("Enter a valid email"),
  password: z
    .string()
    .min(6, "Password must be at least 6 characters")
    .regex(/[A-Z]/, "Password needs one uppercase letter")
    .regex(/[a-z]/, "Password needs one lowercase letter"),
  phone: z.string().trim().min(6, "Enter a valid phone number"),
  district,
  role: z.string().optional(),
  farmName: z.string().trim().optional().default(""),
});

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email"),
  password: z.string().min(1, "Password is required"),
});

export const cropSchema = z.object({
  name: z.string().trim().min(2, "Crop name is required"),
  category: z.enum(CROP_CATEGORIES),
  image: z.string().trim().default(""),
  season: z.string().trim().default(""),
  description: z.string().trim().default(""),
  isActive: z.boolean().optional(),
});

export const batchSchema = z.object({
  cropId: objectId,
  title: z.string().trim().min(5, "Title must be at least 5 characters"),
  description: z.string().trim().default(""),
  image: z.string().trim().default(""),
  district,
  harvestDate: z.coerce.date().refine((value) => value.getTime() > Date.now(), "Harvest date must be in the future"),
  totalKg: positiveInt,
  pricePerKg: positiveInt,
  minOrderKg: positiveInt,
  deliveryCharge: z.number().min(0, "Delivery charge cannot be negative"),
});

export const orderSchema = z.object({
  batchId: objectId,
  quantityKg: positiveInt,
  buyerPhone: z.string().trim().min(6, "Phone number is required"),
  deliveryDistrict: district,
  deliveryAddress: z.string().trim().min(5, "Delivery address is required"),
});

export const profileSchema = z.object({
  name: z.string().trim().min(2).optional(),
  phone: z.string().trim().optional(),
  district: district.optional(),
  address: z.string().trim().optional(),
  farmName: z.string().trim().optional(),
  image: z.string().trim().optional(),
});

export const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(500).optional().default(""),
});

export const aiSchema = z.object({
  question: z.string().trim().min(3, "Ask a short question").max(500),
});

export const descriptionSchema = z.object({
  crop: z.string().trim().min(2),
  district,
  keywords: z.string().trim().max(200).optional().default(""),
});

export const browseSchema = z.object({
  search: z.string().trim().max(100).optional().default(""),
  category: z.enum(CROP_CATEGORIES).optional(),
  district: z.string().trim().max(60).optional().default(""),
  sort: z.enum(["price-asc", "price-desc", "harvest-asc", "newest"]).optional().default("newest"),
  page: z.coerce.number().int().positive().optional().default(1),
  limit: z.coerce.number().int().positive().optional().default(9),
});

export { objectId };
