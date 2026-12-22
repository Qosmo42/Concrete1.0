import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getFallbackStore, safeLoadStudioData } from "@/lib/demo-store";
import { prisma } from "@/lib/prisma";

const FamilyAuthSchema = z.object({
  action: z.enum([
    "student_send_otp",
    "student_verify_otp",
    "student_logout",
    "parent_send_otp",
    "parent_verify_otp",
    "parent_link_family",
    "parent_logout",
    "demo_login_all",
    "demo_reset_auth",
  ]),
  collegeEmail: z.string().optional(),
  phone: z.string().optional(),
  otp: z.string().optional(),
  familyCode: z.string().optional(),
});

async function fetchAccounts() {
  const data = await safeLoadStudioData();
  return { student: data.student, parent: data.parent };
}

export async function GET() {
  const accounts = await fetchAccounts();
  return NextResponse.json({ ok: true, ...accounts });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = FamilyAuthSchema.parse(body);
    const fb = getFallbackStore();

    if (parsed.action === "student_send_otp") {
      const email = parsed.collegeEmail?.trim().toLowerCase() || "aarav.sharma@nmims.edu.in";
      if (!email.includes("@")) {
        return NextResponse.json(
          { ok: false, error: "Please enter a valid college email address." },
          { status: 400 }
        );
      }
      return NextResponse.json({
        ok: true,
        otpSent: true,
        demoOtp: "1234",
        message: `4-digit OTP sent to ${parsed.phone || "+91 98765-43210"} & ${email}`,
      });
    }

    if (parsed.action === "student_verify_otp") {
      const otp = (parsed.otp || "").trim();
      if (otp.length !== 4 || !/^\d{4}$/.test(otp)) {
        return NextResponse.json(
          { ok: false, error: "Enter a valid 4-digit OTP (try 1234)." },
          { status: 400 }
        );
      }
      try {
        await prisma.studentUser.update({
          where: { id: "student-aarav" },
          data: {
            isStudentVerified: true,
            ...(parsed.collegeEmail ? { collegeEmail: parsed.collegeEmail.trim() } : {}),
            ...(parsed.phone ? { phone: parsed.phone.trim() } : {}),
          },
        });
      } catch {
        fb.student.isStudentVerified = true;
        if (parsed.collegeEmail) fb.student.collegeEmail = parsed.collegeEmail.trim();
        if (parsed.phone) fb.student.phone = parsed.phone.trim();
      }
      const accounts = await fetchAccounts();
      return NextResponse.json({ ok: true, ...accounts });
    }

    if (parsed.action === "student_logout") {
      try {
        await prisma.studentUser.update({
          where: { id: "student-aarav" },
          data: { isStudentVerified: false },
        });
      } catch {
        fb.student.isStudentVerified = false;
      }
      const accounts = await fetchAccounts();
      return NextResponse.json({ ok: true, ...accounts });
    }

    if (parsed.action === "parent_send_otp") {
      const phone = parsed.phone?.trim() || "+91 98204-55102";
      if (phone.length < 8) {
        return NextResponse.json(
          { ok: false, error: "Please enter a valid 10-digit mobile number." },
          { status: 400 }
        );
      }
      return NextResponse.json({
        ok: true,
        otpSent: true,
        demoOtp: "1234",
        message: `4-digit login OTP sent to ${phone}`,
      });
    }

    if (parsed.action === "parent_verify_otp") {
      const otp = (parsed.otp || "").trim();
      if (otp.length !== 4 || !/^\d{4}$/.test(otp)) {
        return NextResponse.json(
          { ok: false, error: "Enter a valid 4-digit OTP (try 1234)." },
          { status: 400 }
        );
      }
      try {
        await prisma.parentUser.update({
          where: { id: "parent-sunita" },
          data: {
            isPhoneVerified: true,
            ...(parsed.phone ? { phone: parsed.phone.trim() } : {}),
          },
        });
      } catch {
        fb.parent.isPhoneVerified = true;
        if (parsed.phone) fb.parent.phone = parsed.phone.trim();
      }
      const accounts = await fetchAccounts();
      return NextResponse.json({ ok: true, ...accounts });
    }

    if (parsed.action === "parent_link_family") {
      const rawCode = (parsed.familyCode || "").trim().toUpperCase();
      const normalized = rawCode === "8250" ? "FAM-8250" : rawCode;

      try {
        const student = await prisma.studentUser.findUnique({
          where: { familyCode: normalized },
        });
        if (!student) {
          return NextResponse.json(
            {
              ok: false,
              error: `No verified student found for code "${rawCode}". Try FAM-8250.`,
            },
            { status: 404 }
          );
        }
        await prisma.parentUser.update({
          where: { id: "parent-sunita" },
          data: { isPhoneVerified: true, linkedStudentId: student.id },
        });
      } catch {
        if (normalized !== fb.student.familyCode) {
          return NextResponse.json(
            {
              ok: false,
              error: `No verified student found for code "${rawCode}". Try FAM-8250.`,
            },
            { status: 404 }
          );
        }
        fb.parent.isPhoneVerified = true;
        fb.parent.linkedStudentId = fb.student.id;
        fb.parent.linkedStudent = fb.student;
      }

      const accounts = await fetchAccounts();
      return NextResponse.json({ ok: true, ...accounts });
    }

    if (parsed.action === "parent_logout") {
      try {
        await prisma.parentUser.update({
          where: { id: "parent-sunita" },
          data: { isPhoneVerified: false, linkedStudentId: null },
        });
      } catch {
        fb.parent.isPhoneVerified = false;
        fb.parent.linkedStudentId = null;
        fb.parent.linkedStudent = null;
      }
      const accounts = await fetchAccounts();
      return NextResponse.json({ ok: true, ...accounts });
    }

    if (parsed.action === "demo_login_all") {
      try {
        await Promise.all([
          prisma.studentUser.update({
            where: { id: "student-aarav" },
            data: { isStudentVerified: true },
          }),
          prisma.parentUser.update({
            where: { id: "parent-sunita" },
            data: { isPhoneVerified: true, linkedStudentId: "student-aarav" },
          }),
        ]);
      } catch {
        fb.student.isStudentVerified = true;
        fb.parent.isPhoneVerified = true;
        fb.parent.linkedStudentId = fb.student.id;
        fb.parent.linkedStudent = fb.student;
      }
      const accounts = await fetchAccounts();
      return NextResponse.json({ ok: true, ...accounts });
    }

    if (parsed.action === "demo_reset_auth") {
      try {
        await Promise.all([
          prisma.studentUser.update({
            where: { id: "student-aarav" },
            data: { isStudentVerified: false },
          }),
          prisma.parentUser.update({
            where: { id: "parent-sunita" },
            data: { isPhoneVerified: false, linkedStudentId: null },
          }),
        ]);
      } catch {
        fb.student.isStudentVerified = false;
        fb.parent.isPhoneVerified = false;
        fb.parent.linkedStudentId = null;
        fb.parent.linkedStudent = null;
      }
      const accounts = await fetchAccounts();
      return NextResponse.json({ ok: true, ...accounts });
    }

    return NextResponse.json({ ok: false, error: "Unsupported action" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Auth request failed" },
      { status: 400 }
    );
  }
}
