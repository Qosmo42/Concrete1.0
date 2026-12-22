import { PrismaClient } from "@prisma/client";
import { GOAL_CATALOG } from "../src/lib/catalog";

const prisma = new PrismaClient();

function mapCatalogItems(items: typeof GOAL_CATALOG.exam_fuel.items) {
  return items.map((item) => ({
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

async function main() {
  // 1. OAuthSession
  await prisma.oAuthSession.upsert({
    where: { id: "swiggy-default" },
    update: {},
    create: {
      id: "swiggy-default",
      selectedAddressId: "addr-nmims-block-c",
      selectedAddressLabel: "Hostel Block C Main Gate • NMIMS Shirpur",
    },
  });

  // 2. Verified Student & Linked Parent
  const aarav = await prisma.studentUser.upsert({
    where: { id: "student-aarav" },
    update: {
      fullName: "Aarav Sharma",
      collegeEmail: "aarav.sharma@nmims.edu.in",
      phone: "+91 98765-43210",
      collegeName: "NMIMS Shirpur",
      hostelGate: "Hostel Block C Main Gate",
      isStudentVerified: true,
      familyCode: "FAM-8250",
    },
    create: {
      id: "student-aarav",
      fullName: "Aarav Sharma",
      collegeEmail: "aarav.sharma@nmims.edu.in",
      phone: "+91 98765-43210",
      collegeName: "NMIMS Shirpur",
      hostelGate: "Hostel Block C Main Gate",
      isStudentVerified: true,
      familyCode: "FAM-8250",
    },
  });

  await prisma.parentUser.upsert({
    where: { id: "parent-sunita" },
    update: {
      fullName: "Mrs. Sunita Sharma",
      relation: "Mother",
      phone: "+91 98204-55102",
      isPhoneVerified: true,
      linkedStudentId: aarav.id,
    },
    create: {
      id: "parent-sunita",
      fullName: "Mrs. Sunita Sharma",
      relation: "Mother",
      phone: "+91 98204-55102",
      isPhoneVerified: true,
      linkedStudentId: aarav.id,
    },
  });

  // 3. Clear & Seed CareDrops
  await prisma.fulfillmentStep.deleteMany();
  await prisma.careDropItem.deleteMany();
  await prisma.careDrop.deleteMany();

  // A. Active Builder Draft (5-Item Midnight Exam Fuel ₹499)
  await prisma.careDrop.create({
    data: {
      id: "cd-exam-8250",
      studentId: aarav.id,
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
      gateOtp: "4829",
      items: {
        create: mapCatalogItems(GOAL_CATALOG.exam_fuel.items),
      },
      fulfillmentSteps: {
        create: [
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
            label: "At Hostel Block C Gate",
            sublabel: "Share 4-digit Gate OTP 4829 with rider",
            completed: false,
            sortOrder: 3,
          },
          {
            track: "FOOD_TRACK",
            label: "OTP 4829 Verified & Delivered",
            sublabel: "Zero-leakage receipt sent to Mrs. Sunita Sharma",
            completed: false,
            sortOrder: 4,
          },
        ],
      },
    },
  });

  // B. Active 5-Day Exam Care Pass (2/5 Claimed, live order in SPLIT_DISPATCHED)
  await prisma.careDrop.create({
    data: {
      id: "cd-pass-5510",
      studentId: aarav.id,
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
      createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
      items: {
        create: mapCatalogItems(GOAL_CATALOG.exam_fuel.items),
      },
      fulfillmentSteps: {
        create: [
          {
            track: "FOOD_TRACK",
            label: "Paid via UPI (Ref #SWG7841)",
            sublabel: "5-Day Exam Pass active • Tonight's drop #2",
            timestamp: "9:30 PM",
            completed: true,
            sortOrder: 1,
          },
          {
            track: "INSTAMART_TRACK",
            label: "Split Prep: EatRight + Instamart",
            sublabel: "EatFit bowl & Instamart pod bag en route",
            timestamp: "9:36 PM",
            completed: true,
            sortOrder: 2,
          },
          {
            track: "FOOD_TRACK",
            label: "At Hostel Block C Gate",
            sublabel: "Rider approaching gate • Share OTP 4829",
            completed: false,
            sortOrder: 3,
          },
          {
            track: "FOOD_TRACK",
            label: "OTP 4829 Verified & Delivered",
            sublabel: "Confirmed handover at Hostel Block C Main Gate",
            completed: false,
            sortOrder: 4,
          },
        ],
      },
    },
  });

  // C. Past Delivered Drop #1 (STUDENT_REQUEST from last week, ₹429)
  await prisma.careDrop.create({
    data: {
      id: "cd-past-1042",
      studentId: aarav.id,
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
      createdAt: new Date(Date.now() - 6 * 24 * 60 * 60 * 1000),
      items: {
        create: mapCatalogItems(GOAL_CATALOG.recovery.items),
      },
      fulfillmentSteps: {
        create: [
          {
            track: "FOOD_TRACK",
            label: "Paid via UPI (Ref #SWG6120)",
            sublabel: "Approved by Mrs. Sunita Sharma",
            timestamp: "Dec 9, 8:15 PM",
            completed: true,
            sortOrder: 1,
          },
          {
            track: "INSTAMART_TRACK",
            label: "Split Prep: EatRight + Instamart",
            sublabel: "Khichdi & hydration pack dispatched",
            timestamp: "Dec 9, 8:22 PM",
            completed: true,
            sortOrder: 2,
          },
          {
            track: "FOOD_TRACK",
            label: "At Hostel Block C Gate",
            sublabel: "Rider arrived at main gate",
            timestamp: "Dec 9, 8:38 PM",
            completed: true,
            sortOrder: 3,
          },
          {
            track: "FOOD_TRACK",
            label: "OTP 3914 Verified & Delivered",
            sublabel: "Collected by Aarav Sharma",
            timestamp: "Dec 9, 8:41 PM",
            completed: true,
            sortOrder: 4,
          },
        ],
      },
    },
  });

  // D. Past Delivered Drop #2 (PARENT_SURPRISE from earlier this month, ₹499)
  await prisma.careDrop.create({
    data: {
      id: "cd-past-0918",
      studentId: aarav.id,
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
      createdAt: new Date(Date.now() - 12 * 24 * 60 * 60 * 1000),
      items: {
        create: mapCatalogItems(GOAL_CATALOG.exam_fuel.items),
      },
      fulfillmentSteps: {
        create: [
          {
            track: "FOOD_TRACK",
            label: "Paid via UPI (Ref #SWG5390)",
            sublabel: "Surprise Care-Drop from Mom",
            timestamp: "Dec 3, 9:02 PM",
            completed: true,
            sortOrder: 1,
          },
          {
            track: "INSTAMART_TRACK",
            label: "Split Prep: EatRight + Instamart",
            sublabel: "EatFit bowl + Instamart pod snacks dispatched",
            timestamp: "Dec 3, 9:10 PM",
            completed: true,
            sortOrder: 2,
          },
          {
            track: "FOOD_TRACK",
            label: "At Hostel Block C Gate",
            sublabel: "Rider arrived at main gate",
            timestamp: "Dec 3, 9:25 PM",
            completed: true,
            sortOrder: 3,
          },
          {
            track: "FOOD_TRACK",
            label: "OTP 7152 Verified & Delivered",
            sublabel: "Collected by Aarav Sharma",
            timestamp: "Dec 3, 9:28 PM",
            completed: true,
            sortOrder: 4,
          },
        ],
      },
    },
  });

  console.log("Seeded StudentUser, ParentUser, 1 active 5-day pass, 2 past drops, and 1 draft drop.");
}

main()
  .catch((e) => {
    console.error("Seed error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
