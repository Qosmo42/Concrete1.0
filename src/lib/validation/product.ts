
import { z } from "zod";

export const productSchema = z.object({
  vendorId: z.string().uuid("Invalid vendor."),

  categoryId: z.string().uuid("Select a valid category."),

  title: z
    .string()
    .trim()
    .min(3, "Title must contain at least 3 characters.")
    .max(150, "Title cannot exceed 150 characters."),

  description: z
    .string()
    .trim()
    .min(10, "Description must contain at least 10 characters.")
    .max(5000, "Description cannot exceed 5000 characters."),

  price: z
    .string()
    .trim()
    .regex(
      /^\d+(\.\d{1,2})?$/,
      "Enter a valid price with up to two decimal places."
    )
    .transform((value) => Math.round(Number(value) * 100))
    .pipe(
      z.number()
        .int()
        .min(1, "Price must be greater than zero.")
        .max(2147483647, "Price is too high.")
    ),

  stock: z
    .string()
    .trim()
    .regex(/^\d+$/, "Enter a valid whole number.")
    .transform(Number)
    .pipe(
      z.number()
        .int()
        .min(0)
        .max(100000, "Stock cannot exceed 100,000.")
    ),

  status: z.enum(["DRAFT", "PUBLISHED"]),
});

export const updateProductSchema = productSchema
  .omit({
    vendorId: true,
  })
  .extend({
    productId: z.string().uuid("Invalid product ID."),

    status: z.enum([
      "DRAFT",
      "PUBLISHED",
      "ARCHIVED",
    ]),

    expectedUpdatedAt: z.string().datetime(),
  });
