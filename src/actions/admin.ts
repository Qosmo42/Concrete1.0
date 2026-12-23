
"use server";

import { z } from "zod";
import {
  revalidatePath,
  updateTag,
} from "next/cache";

import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/auth";

const approvalSchema = z.object({
  vendorId: z.string().uuid(),
});

type ApprovalState = {
  error?: string;
  success?: string;
};

export async function approveVendorAction(
  _previousState: ApprovalState,
  formData: FormData
): Promise<ApprovalState> {
  const admin = await requireRole("ADMIN");

  const validated = approvalSchema.safeParse({
    vendorId: formData.get("vendorId"),
  });

  if (!validated.success) {
    return {
      error: "Invalid vendor ID.",
    };
  }

  const { vendorId } = validated.data;

  try {
    const result = await prisma.vendor.updateMany({
      where: {
        id: vendorId,
        status: "PENDING",
      },

      data: {
        status: "APPROVED",
      },
    });

    if (result.count === 0) {
      return {
        error:
          "Vendor not found or no longer pending.",
      };
    }
  } catch {
    console.error(
      JSON.stringify({
        event: "vendor_approval_failed",
        adminId: admin.id,
        vendorId,
      })
    );

    return {
      error: "Unable to approve vendor.",
    };
  }

  updateTag("vendors");
  updateTag("products");
  updateTag("homepage");

  revalidatePath("/admin");
  revalidatePath("/admin/vendors");
  revalidatePath("/vendor/dashboard");

  console.info(
    JSON.stringify({
      event: "vendor_approved",
      adminId: admin.id,
      vendorId,
    })
  );

  return {
    success: "Vendor approved successfully.",
  };
}
