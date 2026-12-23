import { z } from "zod";
import { isValidHttpUrl } from "@/lib/auth";
import type { OrderStatus, Product, User } from "@/types/api";

export const ORDER_STATUS_FLOW: OrderStatus[] = [
  "PENDING",
  "CONFIRMED",
  "SHIPPED",
  "DELIVERED",
];

/** Returns the next status in the fulfillment flow, or null once delivered. */
export function nextOrderStatus(status: OrderStatus): OrderStatus | null {
  const index = ORDER_STATUS_FLOW.indexOf(status);
  if (index === -1 || index === ORDER_STATUS_FLOW.length - 1) return null;
  return ORDER_STATUS_FLOW[index + 1];
}

export function statusLabel(status: OrderStatus): string {
  return status.charAt(0) + status.slice(1).toLowerCase();
}

export function isSellerOrAdmin(user: Pick<User, "role"> | null | undefined): boolean {
  return user?.role === "SELLER" || user?.role === "ADMIN";
}

/** Sellers may only edit their own listings; admins may edit any (mirrors backend checks). */
export function canManageProduct(user: Pick<User, "id" | "role"> | null, product: Product): boolean {
  if (!user) return false;
  if (user.role === "ADMIN") return true;
  return user.role === "SELLER" && product.sellerId === user.id;
}

const numberField = (label: string) =>
  z.number({
    required_error: `${label} is required`,
    invalid_type_error: `${label} must be a number`,
  });

/** Mirrors backend createProductSchema limits so errors surface inline before the request. */
export const productFormSchema = z.object({
  title: z.string().trim().min(2, "Title must be at least 2 characters").max(160),
  description: z
    .string()
    .trim()
    .min(10, "Description must be at least 10 characters")
    .max(2000, "Description must be 2000 characters or fewer"),
  price: numberField("Price").positive("Price must be greater than 0").max(1_000_000),
  category: z.string().trim().min(2, "Category must be at least 2 characters").max(60),
  imageUrl: z
    .string()
    .trim()
    .refine(isValidHttpUrl, "Must be a valid http:// or https:// URL"),
  stock: numberField("Stock").int("Stock must be a whole number").min(0, "Stock cannot be negative"),
  rating: numberField("Rating").min(0, "Rating must be 0–5").max(5, "Rating must be 0–5"),
});

export type ProductFormValues = z.infer<typeof productFormSchema>;

export const EMPTY_PRODUCT_FORM: ProductFormValues = {
  title: "",
  description: "",
  price: 0,
  category: "",
  imageUrl: "",
  stock: 0,
  rating: 4.5,
};

export function productToFormValues(product: Product): ProductFormValues {
  return {
    title: product.title,
    description: product.description,
    price: product.price,
    category: product.category,
    imageUrl: product.imageUrl ?? "",
    stock: product.stock,
    rating: product.rating,
  };
}

/** Builds the request body; an empty image URL is omitted so the backend default/current value stays. */
export function toProductPayload(values: ProductFormValues) {
  const { imageUrl, ...rest } = values;
  return imageUrl ? { ...rest, imageUrl } : rest;
}

export const stockEditSchema = z.object({
  stock: numberField("Stock").int("Whole numbers only").min(0, "Cannot be negative"),
});

export type StockEditValues = z.infer<typeof stockEditSchema>;

export function shortId(id: string): string {
  return id.slice(-8).toUpperCase();
}

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

export function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : dateFormatter.format(date);
}
