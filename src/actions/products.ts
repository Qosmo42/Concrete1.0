
"use server";

import { redirect } from "next/navigation";
import { revalidatePath, updateTag } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import {
  productSchema,
  updateProductSchema,
} from "@/lib/validation/product";

type ProductFormState = {
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
};

// ==========================================
// CREATE PRODUCT
// ==========================================

export async function createProductAction(
  _previousState: ProductFormState,
  formData: FormData
): Promise<ProductFormState> {
  const user = await requireRole("VENDOR");

  const validated = productSchema.safeParse({
    vendorId: formData.get("vendorId"),
    categoryId: formData.get("categoryId"),
    title: formData.get("title"),
    description: formData.get("description"),
    price: formData.get("price"),
    stock: formData.get("stock"),
    status: formData.get("status"),
  });

  if (!validated.success) {
    return {
      error: "Please correct the highlighted fields.",
      fieldErrors: validated.error.flatten().fieldErrors,
    };
  }

  const data = validated.data;

  try {
    const product = await prisma.$transaction(async (tx) => {
      const vendor = await tx.vendor.findFirst({
        where: {
          id: data.vendorId,
          ownerId: user.id,
          status: "APPROVED",
        },
        select: {
          id: true,
        },
      });

      if (!vendor) {
        return null;
      }

      const category = await tx.category.findUnique({
        where: {
          id: data.categoryId,
        },
        select: {
          id: true,
        },
      });

      if (!category) {
        return null;
      }

      return tx.product.create({
        data: {
          vendorId: vendor.id,
          categoryId: category.id,
          title: data.title,
          description: data.description,
          priceCents: data.price,
          stock: data.stock,
          status: data.status,
        },
      });
    });

    if (!product) {
      return {
        error: "Invalid category or unauthorized vendor.",
      };
    }

    console.info(
      JSON.stringify({
        event: "product_created",
        productId: product.id,
        userId: user.id,
        vendorId: product.vendorId,
        status: product.status,
      })
    );
  } catch {
    console.error(
      JSON.stringify({
        event: "product_creation_failed",
        userId: user.id,
      })
    );

    return {
      error: "Unable to create product. Please try again.",
    };
  }

  updateTag("products");
  updateTag("vendors");
  updateTag("categories");
  updateTag("homepage");

  revalidatePath("/vendor/products");
  revalidatePath("/vendor/dashboard");

  redirect("/vendor/products");
}

// ==========================================
// UPDATE PRODUCT
// ==========================================

export async function updateProductAction(
  _previousState: ProductFormState,
  formData: FormData
): Promise<ProductFormState> {
  const user = await requireRole("VENDOR");

  const validated = updateProductSchema.safeParse({
    productId: formData.get("productId"),
    categoryId: formData.get("categoryId"),
    title: formData.get("title"),
    description: formData.get("description"),
    price: formData.get("price"),
    stock: formData.get("stock"),
    status: formData.get("status"),
    expectedUpdatedAt: formData.get("expectedUpdatedAt"),
  });

  if (!validated.success) {
    return {
      error: "Please correct the highlighted fields.",
      fieldErrors: validated.error.flatten().fieldErrors,
    };
  }

  const data = validated.data;

  try {
    const category = await prisma.category.findUnique({
      where: {
        id: data.categoryId,
      },
      select: {
        id: true,
      },
    });

    if (!category) {
      return {
        error: "The selected category does not exist.",
      };
    }

    const result = await prisma.product.updateMany({
      where: {
        id: data.productId,

        updatedAt: new Date(data.expectedUpdatedAt),

        vendor: {
          ownerId: user.id,
          status: "APPROVED",
        },
      },

      data: {
        categoryId: data.categoryId,
        title: data.title,
        description: data.description,
        priceCents: data.price,
        stock: data.stock,
        status: data.status,
      },
    });

    if (result.count === 0) {
      return {
        error:
          "The product has changed since you opened this form, or it is no longer accessible. Refresh the page and try again.",
      };
    }

    console.info(
      JSON.stringify({
        event: "product_updated",
        productId: data.productId,
        userId: user.id,
        status: data.status,
      })
    );
  } catch {
    console.error(
      JSON.stringify({
        event: "product_update_failed",
        productId: data.productId,
        userId: user.id,
      })
    );

    return {
      error: "Unable to update product. Please try again.",
    };
  }

  updateTag("products");
  updateTag(`product:${data.productId}`);
  updateTag("vendors");
  updateTag("categories");
  updateTag("homepage");

  revalidatePath("/vendor/products");
  revalidatePath("/vendor/dashboard");
  revalidatePath(`/products/${data.productId}`);

  redirect("/vendor/products");
}

// ==========================================
// ARCHIVE PRODUCT
// ==========================================

type ArchiveProductState = {
  error?: string;
  success?: string;
};

export async function archiveProductAction(
  _previousState: ArchiveProductState,
  formData: FormData
): Promise<ArchiveProductState> {
  const user = await requireRole("VENDOR");

  const validated = z
    .string()
    .uuid()
    .safeParse(formData.get("productId"));

  if (!validated.success) {
    return {
      error: "Invalid product ID.",
    };
  }

  const productId = validated.data;

  try {
    const result = await prisma.product.updateMany({
      where: {
        id: productId,
        status: {
          not: "ARCHIVED",
        },
        vendor: {
          ownerId: user.id,
          status: "APPROVED",
        },
      },
      data: {
        status: "ARCHIVED",
      },
    });

    if (result.count === 0) {
      return {
        error:
          "Product not found, already archived, or access denied.",
      };
    }

    console.info(
      JSON.stringify({
        event: "product_archived",
        productId,
        userId: user.id,
      })
    );
  } catch {
    console.error(
      JSON.stringify({
        event: "product_archive_failed",
        productId,
        userId: user.id,
      })
    );

    return {
      error: "Unable to archive product. Please try again.",
    };
  }

  updateTag("products");
  updateTag(`product:${productId}`);
  updateTag("vendors");
  updateTag("categories");
  updateTag("homepage");

  revalidatePath("/vendor/products");
  revalidatePath("/vendor/dashboard");
  revalidatePath(`/products/${productId}`);

  return {
    success: "Product archived successfully.",
  };
}
