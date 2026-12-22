import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  computeDropEconomics,
  FULL_CATALOG,
  GOAL_CATALOG,
  normalizeGoalType,
} from "@/lib/catalog";
import { mutateFallbackDrop, safeLoadDropById } from "@/lib/demo-store";
import { prisma } from "@/lib/prisma";

const PatchDropSchema = z.object({
  action: z
    .enum([
      "switch_goal",
      "toggle_pass",
      "add_item",
      "remove_item",
      "swap_item",
      "update_campus",
      "send_to_parent",
      "cancel_request",
      "sponsor_upi",
      "advance_fulfillment",
      "verify_gate_otp",
      "claim_pass_day",
      "reset_demo",
      "update_note",
    ])
    .optional(),
  goalType: z.string().optional(),
  isFiveDayPass: z.boolean().optional(),
  hostelGate: z.string().optional(),
  campusName: z.string().optional(),
  parentNote: z.string().optional(),
  parentName: z.string().optional(),
  itemId: z.string().optional(),
  otp: z.string().optional(),
  item: z
    .object({
      vertical: z.enum(["FOOD", "INSTAMART", "DINEOUT"]),
      title: z.string(),
      subtitle: z.string(),
      restaurantOrStore: z.string(),
      price: z.number(),
      mrp: z.number().optional(),
      proteinGrams: z.number().default(0),
      calories: z.number().default(0),
      isEatRight: z.boolean().default(true),
      icon: z.string().default("🥗"),
    })
    .optional(),
});

async function getFullDrop(dropId: string) {
  return prisma.careDrop.findUnique({
    where: { id: dropId },
    include: {
      items: true,
      fulfillmentSteps: {
        orderBy: { sortOrder: "asc" },
      },
    },
  });
}

async function recalculateDropTotals(dropId: string, overridePass?: boolean) {
  const current = await getFullDrop(dropId);
  if (!current) return null;
  const isPass = overridePass ?? current.isFiveDayPass;
  const econ = computeDropEconomics(current.items, isPass);
  return prisma.careDrop.update({
    where: { id: dropId },
    data: {
      isFiveDayPass: isPass,
      passDaysTotal: isPass ? 5 : 1,
      totalAmount: econ.finalTotal,
      dineCashBonus: econ.dineCashBonus,
    },
    include: {
      items: true,
      fulfillmentSteps: { orderBy: { sortOrder: "asc" } },
    },
  });
}

function buildFourSteps(hostelGate: string, studentFirstName: string) {
  return [
    {
      track: "FOOD_TRACK",
      label: "Paid via UPI",
      sublabel: "Purpose-locked UPI sponsorship confirmed",
      completed: false,
      sortOrder: 1,
    },
    {
      track: "INSTAMART_TRACK",
      label: "Split Prep: EatRight + Instamart",
      sublabel: "Hot meal + campus pod essentials packed",
      completed: false,
      sortOrder: 2,
    },
    {
      track: "FOOD_TRACK",
      label: `At ${hostelGate}`,
      sublabel: "Share 4-digit Gate OTP 4829 with rider",
      completed: false,
      sortOrder: 3,
    },
    {
      track: "FOOD_TRACK",
      label: "OTP 4829 Verified & Delivered",
      sublabel: `Confirmed handover to ${studentFirstName}`,
      completed: false,
      sortOrder: 4,
    },
  ];
}

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ dropId: string }> }
) {
  const { dropId } = await context.params;
  const drop = await safeLoadDropById(dropId);
  if (!drop) {
    return NextResponse.json({ ok: false, error: "Care-Drop not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true, drop });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ dropId: string }> }
) {
  try {
    const { dropId } = await context.params;
    const body = await req.json();
    const parsed = PatchDropSchema.parse(body);

    let existing: Awaited<ReturnType<typeof getFullDrop>> = null;
    try {
      existing = await getFullDrop(dropId);
    } catch {
      const fallbackMutated = mutateFallbackDrop(
        dropId,
        parsed.action || "update_note",
        parsed as unknown as Record<string, unknown>
      );
      if (!fallbackMutated) {
        return NextResponse.json({ ok: false, error: "Care-Drop not found" }, { status: 404 });
      }
      return NextResponse.json({ ok: true, drop: fallbackMutated });
    }

    if (!existing) {
      const fallbackMutated = mutateFallbackDrop(
        dropId,
        parsed.action || "update_note",
        parsed as unknown as Record<string, unknown>
      );
      if (!fallbackMutated) {
        return NextResponse.json({ ok: false, error: "Care-Drop not found" }, { status: 404 });
      }
      return NextResponse.json({ ok: true, drop: fallbackMutated });
    }

    if (parsed.action === "switch_goal" && parsed.goalType) {
      const goal = normalizeGoalType(parsed.goalType);
      const preset = GOAL_CATALOG[goal];
      const econ = computeDropEconomics(preset.items, existing.isFiveDayPass);

      await prisma.careDropItem.deleteMany({ where: { dropId } });
      await prisma.fulfillmentStep.deleteMany({ where: { dropId } });

      const firstName = existing.studentName.split(" ")[0];
      const updated = await prisma.careDrop.update({
        where: { id: dropId },
        data: {
          goalType: goal,
          status: "DRAFT",
          paymentRef: null,
          totalAmount: econ.finalTotal,
          dineCashBonus: econ.dineCashBonus,
          items: {
            create: preset.items.map((i) => ({
              vertical: i.vertical,
              title: i.title,
              subtitle: i.subtitle,
              restaurantOrStore: i.restaurantOrStore,
              price: i.price,
              mrp: i.mrp,
              proteinGrams: i.proteinGrams,
              calories: i.calories,
              isEatRight: i.isEatRight,
              included: true,
              icon: i.icon,
            })),
          },
          fulfillmentSteps: {
            create: buildFourSteps(existing.hostelGate, firstName),
          },
        },
        include: {
          items: true,
          fulfillmentSteps: { orderBy: { sortOrder: "asc" } },
        },
      });

      return NextResponse.json({ ok: true, drop: updated });
    }

    if (parsed.action === "swap_item" && parsed.itemId) {
      const target = existing.items.find((i) => i.id === parsed.itemId);
      if (!target) {
        return NextResponse.json({ ok: false, error: "Item not found" }, { status: 404 });
      }
      const existingTitles = new Set(existing.items.map((i) => i.title.toLowerCase()));
      const candidates = FULL_CATALOG.filter(
        (s) => s.vertical === target.vertical && !existingTitles.has(s.title.toLowerCase())
      );
      const replacement =
        candidates[0] ||
        FULL_CATALOG.find((s) => !existingTitles.has(s.title.toLowerCase())) ||
        FULL_CATALOG[0];

      if (replacement) {
        await prisma.careDropItem.update({
          where: { id: target.id },
          data: {
            vertical: replacement.vertical,
            title: replacement.title,
            subtitle: replacement.subtitle,
            restaurantOrStore: replacement.restaurantOrStore,
            price: replacement.price,
            mrp: replacement.mrp,
            proteinGrams: replacement.proteinGrams,
            calories: replacement.calories,
            isEatRight: replacement.isEatRight,
            icon: replacement.icon,
          },
        });
      }
      const updated = await recalculateDropTotals(dropId);
      return NextResponse.json({ ok: true, drop: updated });
    }

    if (parsed.action === "toggle_pass") {
      const updated = await recalculateDropTotals(
        dropId,
        parsed.isFiveDayPass ?? !existing.isFiveDayPass
      );
      return NextResponse.json({ ok: true, drop: updated });
    }

    if (parsed.action === "add_item" && parsed.item) {
      const duplicate = existing.items.find(
        (i) => i.title.toLowerCase() === parsed.item!.title.toLowerCase() && i.included
      );
      if (duplicate) {
        return NextResponse.json({ ok: true, drop: existing });
      }
      await prisma.careDropItem.create({
        data: {
          dropId,
          vertical: parsed.item.vertical,
          title: parsed.item.title,
          subtitle: parsed.item.subtitle,
          restaurantOrStore: parsed.item.restaurantOrStore,
          price: parsed.item.price,
          mrp: parsed.item.mrp ?? Math.round(parsed.item.price * 1.15),
          proteinGrams: parsed.item.proteinGrams,
          calories: parsed.item.calories,
          isEatRight: parsed.item.isEatRight,
          included: true,
          icon: parsed.item.icon,
        },
      });
      const updated = await recalculateDropTotals(dropId);
      return NextResponse.json({ ok: true, drop: updated });
    }

    if (parsed.action === "remove_item" && parsed.itemId) {
      const activeCount = existing.items.filter((i) => i.included).length;
      if (activeCount <= 1) {
        return NextResponse.json(
          { ok: false, error: "Keep at least 1 item in your Care Box" },
          { status: 400 }
        );
      }
      await prisma.careDropItem.delete({ where: { id: parsed.itemId } });
      const updated = await recalculateDropTotals(dropId);
      return NextResponse.json({ ok: true, drop: updated });
    }

    if (parsed.action === "update_campus") {
      const updated = await prisma.careDrop.update({
        where: { id: dropId },
        data: {
          hostelGate: parsed.hostelGate ?? existing.hostelGate,
          campusName: parsed.campusName ?? existing.campusName,
        },
        include: {
          items: true,
          fulfillmentSteps: { orderBy: { sortOrder: "asc" } },
        },
      });
      return NextResponse.json({ ok: true, drop: updated });
    }

    if (parsed.action === "send_to_parent") {
      const updated = await prisma.careDrop.update({
        where: { id: dropId },
        data: { status: "SENT_TO_PARENT" },
        include: {
          items: true,
          fulfillmentSteps: { orderBy: { sortOrder: "asc" } },
        },
      });
      return NextResponse.json({ ok: true, drop: updated });
    }

    if (parsed.action === "cancel_request") {
      const updated = await prisma.careDrop.update({
        where: { id: dropId },
        data: { status: "DRAFT" },
        include: {
          items: true,
          fulfillmentSteps: { orderBy: { sortOrder: "asc" } },
        },
      });
      return NextResponse.json({ ok: true, drop: updated });
    }

    if (parsed.action === "update_note") {
      const updated = await prisma.careDrop.update({
        where: { id: dropId },
        data: {
          parentNote: parsed.parentNote ?? existing.parentNote,
          parentName: parsed.parentName ?? existing.parentName,
        },
        include: {
          items: true,
          fulfillmentSteps: { orderBy: { sortOrder: "asc" } },
        },
      });
      return NextResponse.json({ ok: true, drop: updated });
    }

    if (parsed.action === "sponsor_upi") {
      const isPass = parsed.isFiveDayPass ?? existing.isFiveDayPass;
      const econ = computeDropEconomics(existing.items, isPass);
      const paymentRef = `SWG${Math.floor(1000 + Math.random() * 8999)}`;
      const nowTime = new Date().toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
      });

      const steps = existing.fulfillmentSteps;
      if (steps[0]) {
        await prisma.fulfillmentStep.update({
          where: { id: steps[0].id },
          data: {
            completed: true,
            timestamp: nowTime,
            label: `Paid via UPI (Ref #${paymentRef})`,
          },
        });
      }
      if (steps[1]) {
        await prisma.fulfillmentStep.update({
          where: { id: steps[1].id },
          data: {
            completed: true,
            timestamp: nowTime,
          },
        });
      }

      const updated = await prisma.careDrop.update({
        where: { id: dropId },
        data: {
          status: "SPLIT_DISPATCHED",
          isFiveDayPass: isPass,
          passDaysTotal: isPass ? 5 : 1,
          passDaysUsed: isPass ? Math.max(1, existing.passDaysUsed) : 1,
          totalAmount: econ.finalTotal,
          dineCashBonus: econ.dineCashBonus,
          parentNote: parsed.parentNote ?? existing.parentNote,
          parentName: parsed.parentName ?? existing.parentName,
          paymentRef,
        },
        include: {
          items: true,
          fulfillmentSteps: { orderBy: { sortOrder: "asc" } },
        },
      });

      return NextResponse.json({ ok: true, drop: updated });
    }

    if (parsed.action === "claim_pass_day") {
      if (existing.passDaysUsed >= existing.passDaysTotal) {
        return NextResponse.json(
          { ok: false, error: "All 5 daily drops in this Exam Pass have been claimed." },
          { status: 400 }
        );
      }
      const nextUsed = existing.passDaysUsed + 1;
      const nowTime = new Date().toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
      });

      const steps = existing.fulfillmentSteps;
      if (steps[0]) {
        await prisma.fulfillmentStep.update({
          where: { id: steps[0].id },
          data: { completed: true, timestamp: nowTime },
        });
      }
      if (steps[1]) {
        await prisma.fulfillmentStep.update({
          where: { id: steps[1].id },
          data: { completed: true, timestamp: nowTime },
        });
      }
      if (steps[2]) {
        await prisma.fulfillmentStep.update({
          where: { id: steps[2].id },
          data: { completed: false, timestamp: null },
        });
      }
      if (steps[3]) {
        await prisma.fulfillmentStep.update({
          where: { id: steps[3].id },
          data: { completed: false, timestamp: null },
        });
      }

      const updated = await prisma.careDrop.update({
        where: { id: dropId },
        data: {
          passDaysUsed: nextUsed,
          status: "SPLIT_DISPATCHED",
        },
        include: {
          items: true,
          fulfillmentSteps: { orderBy: { sortOrder: "asc" } },
        },
      });

      return NextResponse.json({ ok: true, drop: updated });
    }

    if (parsed.action === "advance_fulfillment") {
      const nowTime = new Date().toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
      });

      const steps = existing.fulfillmentSteps;
      let nextStatus = existing.status;

      if (existing.status === "DRAFT") {
        nextStatus = "SENT_TO_PARENT";
      } else if (existing.status === "SENT_TO_PARENT") {
        const paymentRef = `SWG${Math.floor(1000 + Math.random() * 8999)}`;
        if (steps[0]) {
          await prisma.fulfillmentStep.update({
            where: { id: steps[0].id },
            data: {
              completed: true,
              timestamp: nowTime,
              label: `Paid via UPI (Ref #${paymentRef})`,
            },
          });
        }
        const paidDrop = await prisma.careDrop.update({
          where: { id: dropId },
          data: { status: "PAID", paymentRef },
          include: { items: true, fulfillmentSteps: { orderBy: { sortOrder: "asc" } } },
        });
        return NextResponse.json({ ok: true, drop: paidDrop });
      } else if (existing.status === "PAID") {
        if (steps[1]) {
          await prisma.fulfillmentStep.update({
            where: { id: steps[1].id },
            data: { completed: true, timestamp: nowTime },
          });
        }
        nextStatus = "SPLIT_DISPATCHED";
      } else if (existing.status === "SPLIT_DISPATCHED" || existing.status === "DISPATCHED") {
        if (steps[2]) {
          await prisma.fulfillmentStep.update({
            where: { id: steps[2].id },
            data: { completed: true, timestamp: nowTime },
          });
        }
        nextStatus = "AT_GATE";
      } else if (existing.status === "AT_GATE") {
        if (steps[3]) {
          await prisma.fulfillmentStep.update({
            where: { id: steps[3].id },
            data: { completed: true, timestamp: nowTime },
          });
        }
        nextStatus = "DELIVERED";
      }

      const updated = await prisma.careDrop.update({
        where: { id: dropId },
        data: { status: nextStatus },
        include: {
          items: true,
          fulfillmentSteps: { orderBy: { sortOrder: "asc" } },
        },
      });

      return NextResponse.json({ ok: true, drop: updated });
    }

    if (parsed.action === "verify_gate_otp") {
      if (parsed.otp && parsed.otp.trim() !== existing.gateOtp) {
        return NextResponse.json(
          { ok: false, error: `Invalid Gate OTP. Expected ${existing.gateOtp}.` },
          { status: 400 }
        );
      }
      const nowTime = new Date().toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
      });
      await prisma.fulfillmentStep.updateMany({
        where: { dropId },
        data: { completed: true, timestamp: nowTime },
      });
      const updated = await prisma.careDrop.update({
        where: { id: dropId },
        data: { status: "DELIVERED" },
        include: {
          items: true,
          fulfillmentSteps: { orderBy: { sortOrder: "asc" } },
        },
      });
      return NextResponse.json({ ok: true, drop: updated });
    }

    if (parsed.action === "reset_demo") {
      await prisma.fulfillmentStep.deleteMany({ where: { dropId } });
      const firstName = existing.studentName.split(" ")[0];
      const updated = await prisma.careDrop.update({
        where: { id: dropId },
        data: {
          status: "DRAFT",
          paymentRef: null,
          fulfillmentSteps: {
            create: buildFourSteps(existing.hostelGate, firstName),
          },
        },
        include: {
          items: true,
          fulfillmentSteps: { orderBy: { sortOrder: "asc" } },
        },
      });
      return NextResponse.json({ ok: true, drop: updated });
    }

    const updated = await prisma.careDrop.update({
      where: { id: dropId },
      data: {
        parentNote: parsed.parentNote ?? existing.parentNote,
        parentName: parsed.parentName ?? existing.parentName,
        hostelGate: parsed.hostelGate ?? existing.hostelGate,
        campusName: parsed.campusName ?? existing.campusName,
        isFiveDayPass: parsed.isFiveDayPass ?? existing.isFiveDayPass,
      },
      include: {
        items: true,
        fulfillmentSteps: { orderBy: { sortOrder: "asc" } },
      },
    });
    return NextResponse.json({ ok: true, drop: updated });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to update Care-Drop" },
      { status: 400 }
    );
  }
}
