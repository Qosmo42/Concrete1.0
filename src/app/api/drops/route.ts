import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  CAMPUS_LOCATIONS,
  computeDropEconomics,
  GOAL_CATALOG,
  normalizeGoalType,
} from "@/lib/catalog";
import { createFallbackDrop, safeLoadStudioData } from "@/lib/demo-store";
import { prisma } from "@/lib/prisma";

const ItemInputSchema = z.object({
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
});

const CreateDropSchema = z.object({
  studentName: z.string().min(1).default("Aarav Sharma"),
  hostelGate: z.string().min(1).optional(),
  campusName: z.string().min(1).optional(),
  goalType: z.string().default("exam_fuel"),
  initiatedBy: z.enum(["STUDENT_REQUEST", "PARENT_SURPRISE"]).default("STUDENT_REQUEST"),
  isFiveDayPass: z.boolean().default(false),
  parentName: z.string().optional(),
  parentNote: z.string().optional(),
  items: z.array(ItemInputSchema).optional(),
});

export async function GET() {
  const { drops } = await safeLoadStudioData();
  return NextResponse.json({ ok: true, drops });
}

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const parsed = CreateDropSchema.parse(json);

    const goal = normalizeGoalType(parsed.goalType);
    const preset = GOAL_CATALOG[goal];
    const defaultCampus = CAMPUS_LOCATIONS[0];

    const hostelGate = parsed.hostelGate || defaultCampus.gate;
    const campusName = parsed.campusName || defaultCampus.campus;
    const isSurprise = parsed.initiatedBy === "PARENT_SURPRISE";
    const slugPrefix = isSurprise
      ? "surprise"
      : goal === "exam_fuel"
      ? "exam"
      : goal === "recovery"
      ? "rec"
      : goal === "protein"
      ? "pro"
      : "cel";
    const id = `cd-${slugPrefix}-${Math.floor(1000 + Math.random() * 9000)}`;

    const chosenItems =
      parsed.items && parsed.items.length > 0
        ? parsed.items.map((i) => ({ ...i, mrp: i.mrp ?? Math.round(i.price * 1.15) }))
        : preset.items;

    const econ = computeDropEconomics(chosenItems, parsed.isFiveDayPass);
    const nowTime = new Date().toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
    });
    const paymentRef = isSurprise ? `SWG${Math.floor(1000 + Math.random() * 8999)}` : null;

    try {
      const created = await prisma.careDrop.create({
        data: {
          id,
          studentId: "student-aarav",
          studentName: parsed.studentName,
          hostelGate,
          campusName,
          goalType: goal,
          initiatedBy: parsed.initiatedBy,
          isFiveDayPass: parsed.isFiveDayPass,
          passDaysTotal: parsed.isFiveDayPass ? 5 : 1,
          passDaysUsed: isSurprise ? 1 : 0,
          status: isSurprise ? "SPLIT_DISPATCHED" : "DRAFT",
          totalAmount: econ.finalTotal,
          dineCashBonus: econ.dineCashBonus,
          parentName: parsed.parentName || "Mrs. Sunita Sharma",
          parentNote:
            parsed.parentNote ||
            (isSurprise
              ? "Saw your exam timetable—eat well & don't stress! ❤️"
              : "Best of luck for exams beta! ❤️"),
          paymentRef,
          gateOtp: "4829",
          items: {
            create: chosenItems.map((item) => ({
              vertical: item.vertical,
              title: item.title,
              subtitle: item.subtitle,
              restaurantOrStore: item.restaurantOrStore,
              price: item.price,
              mrp: item.mrp,
              proteinGrams: item.proteinGrams,
              calories: item.calories,
              isEatRight: item.isEatRight,
              included: true,
              icon: item.icon,
            })),
          },
          fulfillmentSteps: {
            create: [
              {
                track: "FOOD_TRACK",
                label: isSurprise ? `Paid via UPI (Ref #${paymentRef})` : "Paid via UPI",
                sublabel: isSurprise
                  ? "Surprise Care-Drop ordered by Mom"
                  : "Purpose-locked UPI sponsorship confirmed",
                timestamp: isSurprise ? nowTime : null,
                completed: isSurprise,
                sortOrder: 1,
              },
              {
                track: "INSTAMART_TRACK",
                label: "Split Prep: EatRight + Instamart",
                sublabel: "Hot meal + campus pod essentials packed",
                timestamp: isSurprise ? nowTime : null,
                completed: isSurprise,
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
                sublabel: `Confirmed handover to ${parsed.studentName}`,
                completed: false,
                sortOrder: 4,
              },
            ],
          },
        },
        include: {
          items: true,
          fulfillmentSteps: {
            orderBy: { sortOrder: "asc" },
          },
        },
      });
      return NextResponse.json({ ok: true, drop: created }, { status: 201 });
    } catch {
      const created = createFallbackDrop(parsed);
      return NextResponse.json({ ok: true, drop: created }, { status: 201 });
    }
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Failed to create CareDrop" },
      { status: 400 }
    );
  }
}
