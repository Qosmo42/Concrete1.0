
"use server";

import sharp from "sharp";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { revalidatePath, updateTag } from "next/cache";

import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";
import { getCloudinary } from "@/lib/cloudinary";

type ImageActionState = {
  error?: string;
  success?: string;
};

const MAX_IMAGES = 5;
const MAX_FILE_SIZE = 5 * 1024 * 1024;

function refreshProductImages(productId: string) {
  updateTag("products");
  updateTag(`product:${productId}`);
  updateTag("vendors");
  updateTag("categories");
  updateTag("homepage");

  revalidatePath("/vendor/products");
  revalidatePath(`/vendor/products/${productId}/edit`);
  revalidatePath(`/products/${productId}`);
}

export async function uploadProductImageAction(
  _previousState: ImageActionState,
  formData: FormData
): Promise<ImageActionState> {
  const user = await requireRole("VENDOR");

  const validated = z.string().uuid().safeParse(
    formData.get("productId")
  );

  if (!validated.success) {
    return { error: "Invalid product ID." };
  }

  const productId = validated.data;
  const file = formData.get("image");

  if (!(file instanceof File) || file.size === 0) {
    return { error: "Please select an image." };
  }

  if (file.size > MAX_FILE_SIZE) {
    return { error: "Image cannot exceed 5 MB." };
  }

  const allowedTypes = [
    "image/jpeg",
    "image/png",
    "image/webp",
  ];

  if (!allowedTypes.includes(file.type)) {
    return {
      error: "Only JPEG, PNG and WebP images are allowed.",
    };
  }

  const product = await prisma.product.findFirst({
    where: {
      id: productId,
      vendor: {
        ownerId: user.id,
        status: "APPROVED",
      },
    },
    select: {
      id: true,
      title: true,
      _count: {
        select: {
          images: true,
        },
      },
    },
  });

  if (!product) {
    return { error: "Product not found or access denied." };
  }

  if (product._count.images >= MAX_IMAGES) {
    return {
      error: "A product can have a maximum of five images.",
    };
  }

  let processedImage: Buffer;

  try {
    const buffer = Buffer.from(await file.arrayBuffer());

    const image = sharp(buffer, {
      limitInputPixels: 25_000_000,
      failOn: "error",
    });

    const metadata = await image.metadata();

    if (
      !metadata.format ||
      !["jpeg", "png", "webp"].includes(metadata.format)
    ) {
      return { error: "Invalid image format." };
    }

    if ((metadata.pages ?? 1) > 1) {
      return { error: "Animated images are not supported." };
    }

    processedImage = await image
      .rotate()
      .resize(1600, 1600, {
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({
        quality: 85,
      })
      .toBuffer();

    console.info("IMAGE PROCESSING SUCCESS:", {
      originalSize: file.size,
      processedSize: processedImage.length,
    });
  } catch (error) {
    console.error(
      "IMAGE PROCESSING ERROR:",
      error instanceof Error ? error.message : "Unknown error"
    );

    return {
      error: "The selected file is not a valid supported image.",
    };
  }

  const publicId =
    `campusmart/products/${productId}/${randomUUID()}`;

  let stage = "Cloudinary configuration";
  let uploadedPublicId: string | null = null;

  try {
    console.info("UPLOAD STAGE: Cloudinary configuration");

    const cloudinary = getCloudinary();

    stage = "Cloudinary upload";

    console.info("UPLOAD STAGE: Cloudinary upload");

    const uploaded = await cloudinary.uploader.upload(
      `data:image/webp;base64,${processedImage.toString("base64")}`,
      {
        public_id: publicId,
        resource_type: "image",
        overwrite: false,
      }
    );

    uploadedPublicId = uploaded.public_id;

    console.info("CLOUDINARY UPLOAD SUCCESS:", {
      publicId: uploaded.public_id,
    });

    stage = "PostgreSQL transaction";

    console.info("UPLOAD STAGE: PostgreSQL transaction");

    await prisma.$transaction(
      async (tx) => {
        const ownedProduct = await tx.product.findFirst({
          where: {
            id: productId,
            vendor: {
              ownerId: user.id,
              status: "APPROVED",
            },
          },
          select: {
            id: true,
            title: true,
            images: {
              select: {
                position: true,
              },
            },
          },
        });

        if (
          !ownedProduct ||
          ownedProduct.images.length >= MAX_IMAGES
        ) {
          throw new Error("Image limit or access restriction.");
        }

        const usedPositions = new Set(
          ownedProduct.images.map(
            (image) => image.position
          )
        );

        let position = 0;

        while (usedPositions.has(position)) {
          position++;
        }

        await tx.productImage.create({
          data: {
            productId,
            url: uploaded.secure_url,
            publicId: uploaded.public_id,
            alt: ownedProduct.title,
            position,
          },
        });
      },
      {
        isolationLevel: "Serializable",
      }
    );

    console.info("DATABASE IMAGE RECORD CREATED:", {
      productId,
      publicId: uploaded.public_id,
    });
  } catch (error) {
    const details =
      typeof error === "object" && error !== null
        ? (error as {
            message?: string;
            code?: string;
            http_code?: number;
          })
        : {};

    console.error("IMAGE UPLOAD ERROR:", {
      stage,
      message: details.message ?? "Unknown error",
      code: details.code,
      httpCode: details.http_code,
    });

    if (uploadedPublicId) {
      try {
        await getCloudinary().uploader.destroy(
          uploadedPublicId,
          {
            resource_type: "image",
          }
        );

        console.info("FAILED UPLOAD CLEANUP COMPLETED");
      } catch {
        console.error(
          JSON.stringify({
            event: "image_cleanup_failed",
            publicId: uploadedPublicId,
          })
        );
      }
    }

    console.error(
      JSON.stringify({
        event: "product_image_upload_failed",
        productId,
        userId: user.id,
        stage,
      })
    );

    return {
      error:
        "Unable to upload image. Please try again.",
    };
  }

  refreshProductImages(productId);

  return {
    success: "Image uploaded successfully.",
  };
}

export async function removeProductImageAction(
  _previousState: ImageActionState,
  formData: FormData
): Promise<ImageActionState> {
  const user = await requireRole("VENDOR");

  const validated = z.string().uuid().safeParse(
    formData.get("imageId")
  );

  if (!validated.success) {
    return { error: "Invalid image ID." };
  }

  const imageId = validated.data;

  let removedImage: {
    productId: string;
    publicId: string | null;
  } | null;

  try {
    removedImage = await prisma.$transaction(
      async (tx) => {
        const image = await tx.productImage.findFirst({
          where: {
            id: imageId,
            product: {
              vendor: {
                ownerId: user.id,
                status: "APPROVED",
              },
            },
          },
          select: {
            id: true,
            productId: true,
            publicId: true,
          },
        });

        if (!image) {
          return null;
        }

        const result = await tx.productImage.deleteMany({
          where: {
            id: image.id,
            product: {
              vendor: {
                ownerId: user.id,
                status: "APPROVED",
              },
            },
          },
        });

        return result.count === 1 ? image : null;
      },
      {
        isolationLevel: "Serializable",
      }
    );
  } catch (error) {
    console.error(
      "IMAGE DATABASE REMOVAL ERROR:",
      error instanceof Error ? error.message : "Unknown error"
    );

    return {
      error: "Unable to remove image. Please try again.",
    };
  }

  if (!removedImage) {
    return {
      error: "Image not found or access denied.",
    };
  }

  if (removedImage.publicId) {
    try {
      await getCloudinary().uploader.destroy(
        removedImage.publicId,
        {
          resource_type: "image",
          invalidate: true,
        }
      );
    } catch {
      console.error(
        JSON.stringify({
          event: "cloud_image_cleanup_failed",
          publicId: removedImage.publicId,
        })
      );

      refreshProductImages(removedImage.productId);

      return {
        success:
          "Image removed from product. Cloud cleanup requires attention.",
      };
    }
  }

  refreshProductImages(removedImage.productId);

  return {
    success: "Image removed successfully.",
  };
}
