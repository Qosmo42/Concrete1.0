import {
  CAMPUS_LOCATIONS,
  computeDropEconomics,
  FULL_CATALOG,
  GOAL_CATALOG,
  GoalType,
  normalizeGoalType,
} from "./catalog";
import { prisma } from "./prisma";
import { CareDropDTO, ParentUserDTO, StudentUserDTO } from "./types";

interface FallbackStore {
  student: StudentUserDTO;
  parent: ParentUserDTO;
  drops: CareDropDTO[];
}

const globalForStore = globalThis as unknown as {
  __careDropFallbackStore?: FallbackStore;
};

function mapCatalogToItems(dropId: string, items: typeof GOAL_CATALOG.exam_fuel.items) {
  return items.map((item, idx) => ({
    id: `${dropId}-item-${idx + 1}`,
    dropId,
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
  }));
}

export function createInitialFallbackStore(): FallbackStore {
  const now = new Date();
  const student: StudentUserDTO = {
    id: "student-aarav",
    fullName: "Aarav Sharma",
    collegeEmail: "aarav.sharma@nmims.edu.in",
    phone: "+91 98765-43210",
    collegeName: "NMIMS Shirpur",
    hostelGate: "Hostel Block C Main Gate",
    isStudentVerified: true,
    familyCode: "FAM-8250",
  };

  const parent: ParentUserDTO = {
    id: "parent-sunita",
    fullName: "Mrs. Sunita Sharma",
    relation: "Mother",
    phone: "+91 98204-55102",
    isPhoneVerified: true,
    linkedStudentId: student.id,
    linkedStudent: student,
  };

  const drops: CareDropDTO[] = [
    {
      id: "cd-exam-8250",
      studentId: student.id,
      studentName: "Aarav Sharma",
      hostelGate: "Hostel Block C Main Gate",
      campusName: "NMIMS Shirpur",
      goalType: "exam_fuel",
      initiatedBy: "STUDENT_REQUEST",
      isFiveDayPass: false,
      passDaysTotal: 1,
      passDaysUsed: 0,
      status: "DRAFT",
      totalAmount: 499,
      dineCashBonus: 40,
      parentName: "Mrs. Sunita Sharma",
      parentNote: "Best of luck for exams beta! ❤️",
      paymentRef: null,
      gateOtp: "4829",
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
      items: mapCatalogToItems("cd-exam-8250", GOAL_CATALOG.exam_fuel.items),
      fulfillmentSteps: [
        {
          id: "cd-exam-8250-s1",
          dropId: "cd-exam-8250",
          track: "FOOD_TRACK",
          label: "Paid via UPI",
          sublabel: "Purpose-locked UPI sponsorship confirmed",
          timestamp: null,
          completed: false,
          sortOrder: 1,
        },
        {
          id: "cd-exam-8250-s2",
          dropId: "cd-exam-8250",
          track: "INSTAMART_TRACK",
          label: "Split Prep: EatRight + Instamart",
          sublabel: "Hot meal + campus pod essentials packed",
          timestamp: null,
          completed: false,
          sortOrder: 2,
        },
        {
          id: "cd-exam-8250-s3",
          dropId: "cd-exam-8250",
          track: "FOOD_TRACK",
          label: "At Hostel Block C Gate",
          sublabel: "Share 4-digit Gate OTP 4829 with rider",
          timestamp: null,
          completed: false,
          sortOrder: 3,
        },
        {
          id: "cd-exam-8250-s4",
          dropId: "cd-exam-8250",
          track: "FOOD_TRACK",
          label: "OTP 4829 Verified & Delivered",
          sublabel: "Zero-leakage receipt sent to Mrs. Sunita Sharma",
          timestamp: null,
          completed: false,
          sortOrder: 4,
        },
      ],
    },
    {
      id: "cd-pass-5510",
      studentId: student.id,
      studentName: "Aarav Sharma",
      hostelGate: "Hostel Block C Main Gate",
      campusName: "NMIMS Shirpur",
      goalType: "exam_fuel",
      initiatedBy: "PARENT_SURPRISE",
      isFiveDayPass: true,
      passDaysTotal: 5,
      passDaysUsed: 2,
      status: "SPLIT_DISPATCHED",
      totalAmount: 499,
      dineCashBonus: 100,
      parentName: "Mrs. Sunita Sharma",
      parentNote: "Saw your exam timetable—eat well & don't stress! ❤️",
      paymentRef: "SWG7841",
      gateOtp: "4829",
      createdAt: new Date(now.getTime() - 2 * 86400_000).toISOString(),
      updatedAt: now.toISOString(),
      items: mapCatalogToItems("cd-pass-5510", GOAL_CATALOG.exam_fuel.items),
      fulfillmentSteps: [
        {
          id: "cd-pass-5510-s1",
          dropId: "cd-pass-5510",
          track: "FOOD_TRACK",
          label: "Paid via UPI (Ref #SWG7841)",
          sublabel: "5-Day Exam Pass active • Tonight's drop #2",
          timestamp: "9:30 PM",
          completed: true,
          sortOrder: 1,
        },
        {
          id: "cd-pass-5510-s2",
          dropId: "cd-pass-5510",
          track: "INSTAMART_TRACK",
          label: "Split Prep: EatRight + Instamart",
          sublabel: "EatFit bowl & Instamart pod bag en route",
          timestamp: "9:36 PM",
          completed: true,
          sortOrder: 2,
        },
        {
          id: "cd-pass-5510-s3",
          dropId: "cd-pass-5510",
          track: "FOOD_TRACK",
          label: "At Hostel Block C Gate",
          sublabel: "Rider approaching gate • Share OTP 4829",
          timestamp: null,
          completed: false,
          sortOrder: 3,
        },
        {
          id: "cd-pass-5510-s4",
          dropId: "cd-pass-5510",
          track: "FOOD_TRACK",
          label: "OTP 4829 Verified & Delivered",
          sublabel: "Confirmed handover at Hostel Block C Main Gate",
          timestamp: null,
          completed: false,
          sortOrder: 4,
        },
      ],
    },
    {
      id: "cd-past-1042",
      studentId: student.id,
      studentName: "Aarav Sharma",
      hostelGate: "Hostel Block C Main Gate",
      campusName: "NMIMS Shirpur",
      goalType: "recovery",
      initiatedBy: "STUDENT_REQUEST",
      isFiveDayPass: false,
      passDaysTotal: 1,
      passDaysUsed: 1,
      status: "DELIVERED",
      totalAmount: 429,
      dineCashBonus: 35,
      parentName: "Mrs. Sunita Sharma",
      parentNote: "Get well soon beta, drink all the coconut water ❤️",
      paymentRef: "SWG6120",
      gateOtp: "3914",
      createdAt: new Date(now.getTime() - 6 * 86400_000).toISOString(),
      updatedAt: now.toISOString(),
      items: mapCatalogToItems("cd-past-1042", GOAL_CATALOG.recovery.items),
      fulfillmentSteps: [
        {
          id: "cd-past-1042-s1",
          dropId: "cd-past-1042",
          track: "FOOD_TRACK",
          label: "Paid via UPI (Ref #SWG6120)",
          sublabel: "Approved by Mrs. Sunita Sharma",
          timestamp: "Dec 9, 8:15 PM",
          completed: true,
          sortOrder: 1,
        },
        {
          id: "cd-past-1042-s2",
          dropId: "cd-past-1042",
          track: "INSTAMART_TRACK",
          label: "Split Prep: EatRight + Instamart",
          sublabel: "Khichdi & hydration pack dispatched",
          timestamp: "Dec 9, 8:22 PM",
          completed: true,
          sortOrder: 2,
        },
        {
          id: "cd-past-1042-s3",
          dropId: "cd-past-1042",
          track: "FOOD_TRACK",
          label: "At Hostel Block C Gate",
          sublabel: "Rider arrived at main gate",
          timestamp: "Dec 9, 8:38 PM",
          completed: true,
          sortOrder: 3,
        },
        {
          id: "cd-past-1042-s4",
          dropId: "cd-past-1042",
          track: "FOOD_TRACK",
          label: "OTP 3914 Verified & Delivered",
          sublabel: "Collected by Aarav Sharma",
          timestamp: "Dec 9, 8:41 PM",
          completed: true,
          sortOrder: 4,
        },
      ],
    },
    {
      id: "cd-past-0918",
      studentId: student.id,
      studentName: "Aarav Sharma",
      hostelGate: "Hostel Block C Main Gate",
      campusName: "NMIMS Shirpur",
      goalType: "exam_fuel",
      initiatedBy: "PARENT_SURPRISE",
      isFiveDayPass: false,
      passDaysTotal: 1,
      passDaysUsed: 1,
      status: "DELIVERED",
      totalAmount: 499,
      dineCashBonus: 40,
      parentName: "Mrs. Sunita Sharma",
      parentNote: "Surprise dinner for your mid-sem lab! Proud of you ✨",
      paymentRef: "SWG5390",
      gateOtp: "7152",
      createdAt: new Date(now.getTime() - 12 * 86400_000).toISOString(),
      updatedAt: now.toISOString(),
      items: mapCatalogToItems("cd-past-0918", GOAL_CATALOG.exam_fuel.items),
      fulfillmentSteps: [
        {
          id: "cd-past-0918-s1",
          dropId: "cd-past-0918",
          track: "FOOD_TRACK",
          label: "Paid via UPI (Ref #SWG5390)",
          sublabel: "Surprise Care-Drop from Mom",
          timestamp: "Dec 3, 9:02 PM",
          completed: true,
          sortOrder: 1,
        },
        {
          id: "cd-past-0918-s2",
          dropId: "cd-past-0918",
          track: "INSTAMART_TRACK",
          label: "Split Prep: EatRight + Instamart",
          sublabel: "EatFit bowl + Instamart pod snacks dispatched",
          timestamp: "Dec 3, 9:10 PM",
          completed: true,
          sortOrder: 2,
        },
        {
          id: "cd-past-0918-s3",
          dropId: "cd-past-0918",
          track: "FOOD_TRACK",
          label: "At Hostel Block C Gate",
          sublabel: "Rider arrived at main gate",
          timestamp: "Dec 3, 9:25 PM",
          completed: true,
          sortOrder: 3,
        },
        {
          id: "cd-past-0918-s4",
          dropId: "cd-past-0918",
          track: "FOOD_TRACK",
          label: "OTP 7152 Verified & Delivered",
          sublabel: "Collected by Aarav Sharma",
          timestamp: "Dec 3, 9:28 PM",
          completed: true,
          sortOrder: 4,
        },
      ],
    },
  ];

  return { student, parent, drops };
}

export function getFallbackStore(): FallbackStore {
  if (!globalForStore.__careDropFallbackStore) {
    globalForStore.__careDropFallbackStore = createInitialFallbackStore();
  }
  return globalForStore.__careDropFallbackStore;
}

export async function safeLoadStudioData(): Promise<{
  drops: CareDropDTO[];
  student: StudentUserDTO;
  parent: ParentUserDTO;
  usingFallbackDb: boolean;
}> {
  try {
    const [rawDrops, studentRow, parentRow] = await Promise.all([
      prisma.careDrop.findMany({
        include: {
          items: true,
          fulfillmentSteps: { orderBy: { sortOrder: "asc" } },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.studentUser.findUnique({ where: { id: "student-aarav" } }),
      prisma.parentUser.findUnique({
        where: { id: "parent-sunita" },
        include: { linkedStudent: true },
      }),
    ]);

    if (rawDrops.length > 0 && studentRow && parentRow) {
      return {
        drops: rawDrops.map((d) => ({
          ...d,
          createdAt: d.createdAt.toISOString(),
          updatedAt: d.updatedAt.toISOString(),
        })),
        student: {
          id: studentRow.id,
          fullName: studentRow.fullName,
          collegeEmail: studentRow.collegeEmail,
          phone: studentRow.phone,
          collegeName: studentRow.collegeName,
          hostelGate: studentRow.hostelGate,
          isStudentVerified: studentRow.isStudentVerified,
          familyCode: studentRow.familyCode,
        },
        parent: {
          id: parentRow.id,
          fullName: parentRow.fullName,
          relation: parentRow.relation,
          phone: parentRow.phone,
          isPhoneVerified: parentRow.isPhoneVerified,
          linkedStudentId: parentRow.linkedStudentId,
          linkedStudent: parentRow.linkedStudent
            ? {
                id: parentRow.linkedStudent.id,
                fullName: parentRow.linkedStudent.fullName,
                collegeEmail: parentRow.linkedStudent.collegeEmail,
                phone: parentRow.linkedStudent.phone,
                collegeName: parentRow.linkedStudent.collegeName,
                hostelGate: parentRow.linkedStudent.hostelGate,
                isStudentVerified: parentRow.linkedStudent.isStudentVerified,
                familyCode: parentRow.linkedStudent.familyCode,
              }
            : null,
        },
        usingFallbackDb: false,
      };
    }
  } catch {
    // Fall back cleanly when SQLite file is absent/read-only (e.g., Vercel serverless without Postgres)
  }

  const fb = getFallbackStore();
  return {
    drops: fb.drops,
    student: fb.student,
    parent: fb.parent,
    usingFallbackDb: true,
  };
}

export async function safeLoadDropById(dropId: string): Promise<CareDropDTO | null> {
  try {
    const drop = await prisma.careDrop.findUnique({
      where: { id: dropId },
      include: {
        items: true,
        fulfillmentSteps: { orderBy: { sortOrder: "asc" } },
      },
    });
    if (drop) {
      return {
        ...drop,
        createdAt: drop.createdAt.toISOString(),
        updatedAt: drop.updatedAt.toISOString(),
      };
    }
  } catch {
    // Fall through to in-memory store
  }
  const fb = getFallbackStore();
  return fb.drops.find((d) => d.id === dropId) || null;
}

export function mutateFallbackDrop(
  dropId: string,
  action: string,
  payload: Record<string, unknown>
): CareDropDTO | null {
  const fb = getFallbackStore();
  const idx = fb.drops.findIndex((d) => d.id === dropId);
  if (idx === -1) return null;
  const drop = fb.drops[idx];
  const nowIso = new Date().toISOString();
  const nowTime = new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });

  const recalc = (target: CareDropDTO) => {
    const econ = computeDropEconomics(target.items, target.isFiveDayPass);
    target.totalAmount = econ.finalTotal;
    target.dineCashBonus = econ.dineCashBonus;
    target.passDaysTotal = target.isFiveDayPass ? 5 : 1;
    target.updatedAt = nowIso;
  };

  if (action === "switch_goal" && typeof payload.goalType === "string") {
    const goal = normalizeGoalType(payload.goalType);
    const preset = GOAL_CATALOG[goal];
    drop.goalType = goal;
    drop.status = "DRAFT";
    drop.paymentRef = null;
    drop.items = mapCatalogToItems(drop.id, preset.items);
    drop.fulfillmentSteps.forEach((s) => {
      s.completed = false;
      s.timestamp = null;
    });
    recalc(drop);
  } else if (action === "swap_item" && typeof payload.itemId === "string") {
    const target = drop.items.find((i) => i.id === payload.itemId);
    if (target) {
      const titles = new Set(drop.items.map((i) => i.title.toLowerCase()));
      const replacement =
        FULL_CATALOG.find((s) => s.vertical === target.vertical && !titles.has(s.title.toLowerCase())) ||
        FULL_CATALOG.find((s) => !titles.has(s.title.toLowerCase()));
      if (replacement) {
        Object.assign(target, {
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
        });
      }
      recalc(drop);
    }
  } else if (action === "add_item" && payload.item) {
    const item = payload.item as Record<string, unknown>;
    if (!drop.items.some((i) => i.title.toLowerCase() === String(item.title).toLowerCase())) {
      drop.items.push({
        id: `${drop.id}-item-${Date.now()}`,
        dropId: drop.id,
        vertical: String(item.vertical) as "FOOD" | "INSTAMART" | "DINEOUT",
        title: String(item.title),
        subtitle: String(item.subtitle),
        restaurantOrStore: String(item.restaurantOrStore),
        price: Number(item.price),
        mrp: Number(item.mrp || Number(item.price) * 1.15),
        proteinGrams: Number(item.proteinGrams || 0),
        calories: Number(item.calories || 0),
        isEatRight: Boolean(item.isEatRight ?? true),
        included: true,
        icon: String(item.icon || "🥗"),
      });
      recalc(drop);
    }
  } else if (action === "remove_item" && typeof payload.itemId === "string") {
    if (drop.items.length > 1) {
      drop.items = drop.items.filter((i) => i.id !== payload.itemId);
      recalc(drop);
    }
  } else if (action === "toggle_pass") {
    drop.isFiveDayPass =
      typeof payload.isFiveDayPass === "boolean" ? payload.isFiveDayPass : !drop.isFiveDayPass;
    recalc(drop);
  } else if (action === "send_to_parent") {
    drop.status = "SENT_TO_PARENT";
    drop.updatedAt = nowIso;
  } else if (action === "cancel_request") {
    drop.status = "DRAFT";
    drop.updatedAt = nowIso;
  } else if (action === "sponsor_upi") {
    const ref = `SWG${Math.floor(1000 + Math.random() * 8999)}`;
    drop.status = "SPLIT_DISPATCHED";
    drop.paymentRef = ref;
    if (typeof payload.parentNote === "string") drop.parentNote = payload.parentNote;
    if (drop.fulfillmentSteps[0]) {
      drop.fulfillmentSteps[0].completed = true;
      drop.fulfillmentSteps[0].timestamp = nowTime;
      drop.fulfillmentSteps[0].label = `Paid via UPI (Ref #${ref})`;
    }
    if (drop.fulfillmentSteps[1]) {
      drop.fulfillmentSteps[1].completed = true;
      drop.fulfillmentSteps[1].timestamp = nowTime;
    }
    recalc(drop);
  } else if (action === "claim_pass_day") {
    if (drop.passDaysUsed < drop.passDaysTotal) {
      drop.passDaysUsed += 1;
      drop.status = "SPLIT_DISPATCHED";
      drop.updatedAt = nowIso;
    }
  } else if (action === "advance_fulfillment") {
    if (drop.status === "DRAFT") drop.status = "SENT_TO_PARENT";
    else if (drop.status === "SENT_TO_PARENT") {
      drop.status = "PAID";
      drop.paymentRef = `SWG${Math.floor(1000 + Math.random() * 8999)}`;
      if (drop.fulfillmentSteps[0]) {
        drop.fulfillmentSteps[0].completed = true;
        drop.fulfillmentSteps[0].timestamp = nowTime;
      }
    } else if (drop.status === "PAID") {
      drop.status = "SPLIT_DISPATCHED";
      if (drop.fulfillmentSteps[1]) {
        drop.fulfillmentSteps[1].completed = true;
        drop.fulfillmentSteps[1].timestamp = nowTime;
      }
    } else if (drop.status === "SPLIT_DISPATCHED" || drop.status === "DISPATCHED") {
      drop.status = "AT_GATE";
      if (drop.fulfillmentSteps[2]) {
        drop.fulfillmentSteps[2].completed = true;
        drop.fulfillmentSteps[2].timestamp = nowTime;
      }
    } else if (drop.status === "AT_GATE") {
      drop.status = "DELIVERED";
      drop.fulfillmentSteps.forEach((s) => {
        s.completed = true;
        s.timestamp = s.timestamp || nowTime;
      });
    }
    drop.updatedAt = nowIso;
  } else if (action === "verify_gate_otp") {
    drop.status = "DELIVERED";
    drop.fulfillmentSteps.forEach((s) => {
      s.completed = true;
      s.timestamp = s.timestamp || nowTime;
    });
    drop.updatedAt = nowIso;
  } else if (action === "reset_demo") {
    drop.status = "DRAFT";
    drop.paymentRef = null;
    drop.fulfillmentSteps.forEach((s) => {
      s.completed = false;
      s.timestamp = null;
    });
    drop.updatedAt = nowIso;
  }

  return drop;
}

export function createFallbackDrop(input: {
  studentName: string;
  hostelGate?: string;
  campusName?: string;
  goalType: string;
  initiatedBy: "STUDENT_REQUEST" | "PARENT_SURPRISE";
  isFiveDayPass: boolean;
  parentName?: string;
  parentNote?: string;
  items?: Array<{
    vertical: "FOOD" | "INSTAMART" | "DINEOUT";
    title: string;
    subtitle: string;
    restaurantOrStore: string;
    price: number;
    mrp?: number;
    proteinGrams: number;
    calories: number;
    isEatRight: boolean;
    icon: string;
  }>;
}): CareDropDTO {
  const fb = getFallbackStore();
  const goal = normalizeGoalType(input.goalType);
  const preset = GOAL_CATALOG[goal];
  const loc = CAMPUS_LOCATIONS[0];
  const isSurprise = input.initiatedBy === "PARENT_SURPRISE";
  const id = `cd-${isSurprise ? "surprise" : "drop"}-${Math.floor(1000 + Math.random() * 9000)}`;
  const nowIso = new Date().toISOString();
  const nowTime = new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
  const paymentRef = isSurprise ? `SWG${Math.floor(1000 + Math.random() * 8999)}` : null;

  const chosen =
    input.items && input.items.length
      ? input.items.map((item, idx) => ({
          id: `${id}-item-${idx + 1}`,
          dropId: id,
          vertical: item.vertical,
          title: item.title,
          subtitle: item.subtitle,
          restaurantOrStore: item.restaurantOrStore,
          price: item.price,
          mrp: item.mrp ?? Math.round(item.price * 1.15),
          proteinGrams: item.proteinGrams,
          calories: item.calories,
          isEatRight: item.isEatRight,
          included: true,
          icon: item.icon,
        }))
      : mapCatalogToItems(id, preset.items);

  const econ = computeDropEconomics(chosen, input.isFiveDayPass);
  const hostelGate = input.hostelGate || loc.gate;

  const created: CareDropDTO = {
    id,
    studentId: "student-aarav",
    studentName: input.studentName || "Aarav Sharma",
    hostelGate,
    campusName: input.campusName || loc.campus,
    goalType: goal,
    initiatedBy: input.initiatedBy,
    isFiveDayPass: input.isFiveDayPass,
    passDaysTotal: input.isFiveDayPass ? 5 : 1,
    passDaysUsed: isSurprise ? 1 : 0,
    status: isSurprise ? "SPLIT_DISPATCHED" : "DRAFT",
    totalAmount: econ.finalTotal,
    dineCashBonus: econ.dineCashBonus,
    parentName: input.parentName || "Mrs. Sunita Sharma",
    parentNote:
      input.parentNote ||
      (isSurprise
        ? "Saw your exam timetable—eat well & don't stress! ❤️"
        : "Best of luck for exams beta! ❤️"),
    paymentRef,
    gateOtp: "4829",
    createdAt: nowIso,
    updatedAt: nowIso,
    items: chosen,
    fulfillmentSteps: [
      {
        id: `${id}-s1`,
        dropId: id,
        track: "FOOD_TRACK",
        label: isSurprise ? `Paid via UPI (Ref #${paymentRef})` : "Paid via UPI",
        sublabel: isSurprise ? "Surprise Care-Drop ordered by Mom" : "Purpose-locked UPI confirmed",
        timestamp: isSurprise ? nowTime : null,
        completed: isSurprise,
        sortOrder: 1,
      },
      {
        id: `${id}-s2`,
        dropId: id,
        track: "INSTAMART_TRACK",
        label: "Split Prep: EatRight + Instamart",
        sublabel: "Hot meal + campus pod essentials packed",
        timestamp: isSurprise ? nowTime : null,
        completed: isSurprise,
        sortOrder: 2,
      },
      {
        id: `${id}-s3`,
        dropId: id,
        track: "FOOD_TRACK",
        label: `At ${hostelGate}`,
        sublabel: "Share 4-digit Gate OTP 4829 with rider",
        timestamp: null,
        completed: false,
        sortOrder: 3,
      },
      {
        id: `${id}-s4`,
        dropId: id,
        track: "FOOD_TRACK",
        label: "OTP 4829 Verified & Delivered",
        sublabel: `Confirmed handover to ${input.studentName}`,
        timestamp: null,
        completed: false,
        sortOrder: 4,
      },
    ],
  };

  fb.drops.unshift(created);
  return created;
}
